// 도면 → 배치 초안(0.17.0). 도면(이미지 · PDF)이나 방 사진을 AI로 읽어, 이 연구실의 방 · 장비에 맞춘 한 판 배치 초안을 만듭니다.
//
// 흐름
// 1) 시작(POST …/floorplan): 그림을 받아 작업을 만들고 바로 작업 번호를 돌려줍니다. 읽는 일은 수십 초 걸리므로 요청과 따로 돕니다.
// 2) 진행(GET …/floorplan/<작업>): 단계(도면 읽는 중 → 방 맞추는 중 → 장비 맞추는 중)와 끝난 뒤의 읽은 결과를 돌려줍니다.
// 3) 취소(POST …/floorplan/<작업>/cancel): AI 호출을 끊고 작업을 지웁니다.
// 4) 적용: 화면이 고른 값(choices)과 함께 lab.floorplan 작업을 보냅니다(server/layout.mjs). 되돌리기 한 번에 이전 배치로 돌아갑니다.
// 메신저에 그림을 던지면(POST …/floorplan/offer) 개인 Bot이 "배치 초안을 만들까요?" 카드를 냅니다. 그림은 서버로 보내지 않고 브라우저에 둡니다.
//
// 그림은 작업이 끝나면(성공 · 실패 · 취소) 메모리에서 버리고 디스크에 저장하지 않습니다. 읽은 결과(방 · 기호의 사각형과 글자)만 30분 동안 메모리에 둡니다.
// 키 값은 출력하거나 기록하지 않습니다.
import { readFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError, check, uid, stamp, audit } from './domain.mjs';

import { entityKey } from '../shared/schema.mjs';
import { planDraft } from '../shared/floorplan.mjs';
import { guard } from './scope.mjs';
import { ensureLayout } from './layout.mjs';
import { msg, pushChat, roomKey, roomOf } from './chat.mjs';
import { myAide } from '../shared/bots.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 예시 도면 그림: 로컬에서는 public/samples, 배포 컨테이너에는 public이 없고 빌드된 dist/samples에 같은 그림이 있습니다(Dockerfile은 server · shared · dist만 담습니다).
export const SAMPLE_PNG = ['public/samples/floorplan-sample.png', 'dist/samples/floorplan-sample.png'].map(f => path.join(root, f)).find(f => existsSync(f)) || path.join(root, 'public/samples/floorplan-sample.png');
export const SAMPLE_READ = path.join(root, 'server/samples/floorplan-sample.read.json');
export const MAX_BYTES = 8 * 1024 * 1024;
// 시간 제한: 올린 도면은 150초까지 기다립니다(예시 도면을 강한 모델이 읽는 데 실제로 걸린 시간의 약 두 배, CHANGELOG 참고).
// 예시 도면은 체험이라 90초가 지나면 미리 읽어 둔 결과로 대신합니다(그 사실을 화면에 밝힙니다).
export const TIMEOUT_MS = 150000, SAMPLE_TIMEOUT_MS = 90000;
const KEEP_MS = 30 * 60 * 1000;
const FLOORPLAN_EFFORT = process.env.FLOORPLAN_EFFORT || 'low';

// ── AI에게 받을 모양(JSON 스키마)과 물음 ──────────────────────────────────────
// 한 번에 다 물으면 모델이 앞의 몇 개만 적고 멈춥니다(0.18.0 시험: 장비 14/43). 그래서 셋(방 · 장비 · 가구)으로 나눠 함께 묻고,
// 좌표는 모델이 가장 잘 재는 그림의 픽셀로 받아 축척(치수선 · 축척 막대)으로 m로 바꿉니다(같은 그림에서 방 16/16 · 장비 43/43).
// Open Core: Vision floorplan recognition prompts/schemas are part of Labbing Commercial / Hosted.
// Deterministic image validation, metric normalization, sample floorplan, and atomic layout commit remain in Open Core.
export const FURNITURE = ['bench', 'sink', 'hood', 'fridge', 'cabinet', 'desk', 'table', 'board', 'cage', 'shelf', 'ln2', 'other'];
export const SPACES = ['lab', 'office', 'meeting', 'storage', 'server', 'animal', 'core', 'service', 'unknown'];
export const WALLS = ['back', 'left', 'right', 'front', 'middle'];

export function imageSize(buf, mime) {
  try {
    if (mime === 'image/png') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (mime === 'image/jpeg') for (let i = 2; i < buf.length - 9;) { if (buf[i] !== 0xff) { i++; continue; } const m = buf[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) }; i += 2 + (m >= 0xd0 && m <= 0xd9 || m === 1 ? 0 : buf.readUInt16BE(i + 2)); }
    if (mime === 'image/webp' && buf.toString('latin1', 12, 16) === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  } catch {}
  return null;
}
// 픽셀로 받은 세 답을 하나로 모읍니다. 축척을 알면 바깥벽 왼쪽 위를 0으로 하는 m로, 모르면 픽셀 그대로 둡니다.
export function assemble(a, eq, fu) {
  const rect = r => ({ x: Math.min(r.x1, r.x2), y: Math.min(r.y1, r.y2), w: Math.abs(r.x2 - r.x1), h: Math.abs(r.y2 - r.y1) });
  const rooms = (a.rooms || []).map(r => ({ ...r, ...rect(r) }));
  const symbols = [...(eq?.symbols || []).map(x => ({ ...x, ...rect(x), category: 'equipment', furniture: 'other' })), ...(fu?.symbols || []).map(x => ({ ...x, ...rect(x), category: 'furniture', furniture: x.kind }))];
  const base = { kind: a.kind, photo: a.photo, scale: { basis: a.scale?.basis || 'none', note: a.scale?.note || '' }, rooms, symbols, doors: a.doors || [], corridors: (a.corridors || []).map(rect) };
  const s = a.scale || {}, dx = Math.abs(s.x2 - s.x1), dy = Math.abs(s.y2 - s.y1), len = Math.hypot(dx, dy);
  const mpp = s.basis === 'none' || !(s.meters > 0) ? 0 : s.basis === 'area' ? (dx * dy > 0 ? Math.sqrt(s.meters / (dx * dy)) : 0) : len > 0 ? s.meters / len : 0;
  if (a.kind !== 'floorplan') return { ...base, units: 'm' };
  if (!(mpp > 0.0005 && mpp < 1) || !rooms.length) return { ...base, units: 'px' };
  const ox = Math.min(...rooms.map(r => r.x)), oy = Math.min(...rooms.map(r => r.y)), at = (v, o) => (v - o) * mpp;
  const to = b => ({ ...b, x: at(b.x, ox), y: at(b.y, oy), w: b.w * mpp, h: b.h * mpp });
  return { ...base, units: 'm', rooms: rooms.map(to), symbols: symbols.map(to), corridors: base.corridors.map(to), doors: base.doors.map(d => ({ ...d, x: at(d.x, ox), y: at(d.y, oy) })) };
}

// ── Sonnet 호출(server/models.mjs) ─────────────────────────────────────────
// 방을 읽은 답이 도면이 아니라고 하면(방 사진 등) 나머지 두 물음은 기다리지 않습니다.
const finite = v => typeof v === 'number' && Number.isFinite(v);
const boxOk = b => b && finite(b.x) && finite(b.y) && finite(b.w) && finite(b.h) && b.w > 0 && b.h > 0;
const str = (v, n = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const conf = v => finite(v) ? Math.max(0, Math.min(1, v)) : 0.7;
const median = list => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

// 좌표가 m가 아니라 픽셀(또는 0–1000 정규화 값)로 보이는지. 연구동 한 층은 길어야 150 m 안쪽이고, 방의 짧은 변이 25 m를 넘는 일은 드뭅니다.
// 반대로 건물 전체가 2 m도 안 되면(0–1 비율 같은 값) 그것도 m가 아닙니다.
export function looksLikePixels(raw) {
  const rooms = (raw?.rooms || []).filter(boxOk);
  if (raw?.units === 'px') return true;
  if (!rooms.length) return false;
  const extent = Math.max(...rooms.map(r => Math.max(r.x + r.w, r.y + r.h)));
  return extent > 150 || extent < 2 || median(rooms.map(r => Math.min(r.w, r.h))) > 25;
}
const scaleAll = (raw, k) => {
  const s = b => ({ ...b, x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k });
  return { ...raw, units: 'm', rooms: (raw.rooms || []).filter(boxOk).map(s), symbols: (raw.symbols || []).filter(boxOk).map(s), doors: (raw.doors || []).filter(d => finite(d?.x) && finite(d?.y)).map(d => ({ ...d, x: d.x * k, y: d.y * k })), corridors: (raw.corridors || []).filter(boxOk).map(s) };
};

// 모델의 답을 검사하고 m 단위의 '읽은 결과'로 고릅니다. 픽셀로 보이면 축척(meters_per_pixel)으로 바꾸고, 축척도 없으면 { retry: true }로 다시 묻게 합니다.
// assume이 참이면(다시 물어도 픽셀이면) 방의 짧은 변 중앙값을 6 m로 가정해 맞춥니다(연구실 한 칸의 흔한 깊이). 가정했다는 것을 결과에 남깁니다.
export function normalizeReading(raw, { assume = false } = {}) {
  check(raw && typeof raw === 'object', 'AI의 답을 읽지 못했어요.', 502);
  const kind = ['floorplan', 'room_photo', 'other'].includes(raw.kind) ? raw.kind : 'other';
  const scale = { basis: ['scale_bar', 'dimension', 'area', 'assumed', 'none'].includes(raw.scale?.basis) ? raw.scale.basis : 'none', note: str(raw.scale?.note, 160), fixed: '' };
  if (kind === 'room_photo') {
    const p = raw.photo || {}, items = (p.items || []).filter(boxOk).slice(0, 80).map((it, i) => ({ key: 'p' + i, label: str(it.label), category: it.category === 'furniture' ? 'furniture' : 'equipment', furniture: FURNITURE.includes(it.furniture) ? it.furniture : 'other', wall: WALLS.includes(it.wall) ? it.wall : 'middle', x: it.x, y: it.y, w: it.w, h: it.h, confidence: conf(it.confidence) }));
    return { kind, units: 'm', scale, photo: { width_m: finite(p.width_m) && p.width_m > 0 ? p.width_m : 0, depth_m: finite(p.depth_m) && p.depth_m > 0 ? p.depth_m : 0, items }, rooms: [], symbols: [], doors: [], corridors: [] };
  }
  if (kind !== 'floorplan') return { kind, units: 'm', scale, rooms: [], symbols: [], doors: [], corridors: [] };
  let r = { ...raw, rooms: (raw.rooms || []).filter(boxOk), symbols: (raw.symbols || []).filter(boxOk), doors: raw.doors || [], corridors: (raw.corridors || []).filter(boxOk) };
  if (looksLikePixels(r)) {
    const mpp = raw.scale?.meters_per_pixel;
    if (finite(mpp) && mpp > 0.0005 && mpp < 1 && !looksLikePixels({ ...scaleAll(r, mpp), units: 'm' })) { r = scaleAll(r, mpp); scale.fixed = 'pixels'; }
    else if (!assume) return { retry: true };
    else {
      const k = 6 / (median(r.rooms.map(b => Math.min(b.w, b.h))) || 1);
      r = scaleAll(r, k); scale.fixed = 'assumed'; scale.basis = 'assumed';
    }
  }
  return {
    kind, units: 'm', scale,
    rooms: r.rooms.slice(0, 80).map((b, i) => ({ key: 'r' + i, name: str(b.name, 40), code: str(b.code, 16), space: SPACES.includes(b.space) ? b.space : 'unknown', x: b.x, y: b.y, w: b.w, h: b.h, confidence: conf(b.confidence) })),
    symbols: r.symbols.slice(0, 400).map((b, i) => ({ key: 's' + i, label: str(b.label), category: b.category === 'furniture' ? 'furniture' : 'equipment', furniture: FURNITURE.includes(b.furniture) ? b.furniture : 'other', room: str(b.room, 40), x: b.x, y: b.y, w: b.w, h: b.h, confidence: conf(b.confidence) })),
    doors: r.doors.filter(d => finite(d?.x) && finite(d?.y)).slice(0, 120).map(d => ({ room: str(d.room, 40), x: d.x, y: d.y })),
    corridors: r.corridors.slice(0, 30).map(b => ({ x: b.x, y: b.y, w: b.w, h: b.h }))
  };
}

// 그림 한 장을 읽습니다. 축척을 못 찾으면 방과 축척만 한 번 다시 묻고, 그래도 없으면 가정해서 맞춥니다.
// stub: 시험용 가짜 응답(객체 · JSON 파일 경로 · 'fail')입니다. 환경 변수 FLOORPLAN_STUB로도 줄 수 있습니다.
export async function readImage({ data, mime, ai = {}, signal, stub, onStep = () => {} }) {
  const started = Date.now();
  stub ??= process.env.FLOORPLAN_STUB || '';
  if (stub) {
    const file = typeof stub === 'object' ? stub : JSON.parse(readFileSync(stub, 'utf8'));
    const raw = file.reading || file.raw || file;
    const first = normalizeReading(raw);
    return { reading: first.retry ? normalizeReading(raw, { assume: true }) : first, model: 'stub', ms: Date.now() - started, asked: 1 };
  }
  if (typeof ai?.floorplanAdapter === 'function') {
    onStep('reading');
    const raw = await ai.floorplanAdapter({ data, mime, signal });
    return { reading: normalizeReading(raw, { assume: false }), model: 'custom-floorplan', ms: Date.now() - started, asked: 1 };
  }
  throw new ApiError('Vision floorplan recognition is available in Labbing Hosted/Commercial or via a custom floorplanAdapter. Use the built-in sample floorplan or edit rooms directly on the map.', 501);
}

// File magic-byte sniffer 앞머리 바이트로 봅니다(이름이나 브라우저가 붙인 형식만 믿지 않습니다).
export function sniff(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length > 5 && buf.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return '';
}

// ── 작업(시작 · 진행 · 취소) ────────────────────────────────────────────────
// 작업은 이 서버 프로세스의 메모리에만 있습니다. 그림(data)은 읽기가 끝나는 즉시 버리고, 읽은 결과만 30분 동안 둡니다.
const jobs = new Map();
const sweep = () => { const now = Date.now(); for (const [id, j] of jobs) if (now - (j.endedAt || j.startedAt) > KEEP_MS) jobs.delete(id); };
export const jobOf = (wid, id) => { sweep(); const j = jobs.get(id); return j && j.wid === wid ? j : null; };
// 적용(lab.floorplan)이 쓰는 읽은 결과입니다. 작업이 없거나 끝나지 않았으면 이유를 말합니다.
export function readingFor(wid, id) {
  const j = jobOf(wid, id);
  check(j, '도면 초안이 만료됐어요. 도면을 다시 올려 주세요.', 410);
  check(j.state === 'done' && j.reading, '도면을 아직 읽는 중이에요.', 409);
  return j.reading;
}
const view = j => ({ id: j.id, state: j.state, step: j.step, name: j.name, sample: j.sample, startedAt: j.startedAt, elapsed: (j.endedAt || Date.now()) - j.startedAt,
  model: j.model || '', asked: j.asked || 0, ms: j.ms || 0, fallback: j.fallback || null, progress: j.progress, error: j.error || '', kind: j.reading?.kind || '',
  reading: j.state === 'done' || j.state === 'need_room' ? j.reading : undefined, summary: j.summary || null });

/**
 * 도면 하나를 읽는 작업을 시작합니다. 결과를 기다리지 않고 작업을 바로 돌려줍니다.
 * @param {{ wid: string, user: string, name: string, sample: boolean, data: Buffer, mime: string, ai: any, load: () => { entities: any[], layout: any } }} o
 *   load: 읽은 뒤 방 · 장비를 맞출 때 그 순간의 연구실(볼 수 있는 객체와 배치)을 돌려줍니다.
 */
export function startJob(o) {
  sweep();
  // 한 사람은 한 번에 하나만 읽습니다. 새로 올리면 앞선 작업을 멈춥니다.
  for (const j of jobs.values()) if (j.user === o.user && j.wid === o.wid && !j.endedAt) cancelJob(j);
  const job = { id: randomUUID(), wid: o.wid, user: o.user, name: o.name, sample: o.sample, mime: o.mime, data: o.data, state: 'running', step: 'read', startedAt: Date.now(), ctl: new AbortController(), progress: {}, o: { ...o, data: null } };
  jobs.set(job.id, job);
  runJob(job, o).catch(() => {});
  return view(job);
}
export function cancelJob(job) {
  if (job.endedAt) return view(job);
  job.ctl.abort('cancel'); job.data = null; job.state = 'canceled'; job.endedAt = Date.now();
  return view(job);
}
export const jobView = view;
const pause = ms => new Promise(ok => setTimeout(ok, ms));

async function runJob(job, o) {
  const fail = message => { job.data = null; job.state = 'failed'; job.error = message; job.endedAt = Date.now(); };
  try {
    const signal = AbortSignal.any([job.ctl.signal, AbortSignal.timeout(job.sample ? SAMPLE_TIMEOUT_MS : TIMEOUT_MS)]);
    let r;
    try { r = await readImage({ data: job.data, mime: job.mime, ai: o.ai, signal, stub: o.ai?.floorplanStub, onStep: () => { job.step = 'again'; } }); }
    catch (e) {
      if (job.ctl.signal.aborted) return;
      // 예시 도면은 미리 읽어 둔 결과로 대신합니다(왜 대신했는지 화면에 밝힙니다). 올린 도면은 실패를 그대로 알립니다.
      if (!job.sample || !existsSync(SAMPLE_READ)) return fail(e instanceof ApiError ? e.message : 'AI가 도면을 읽지 못했어요.');
      const saved = JSON.parse(readFileSync(SAMPLE_READ, 'utf8'));
      r = { reading: saved.reading, model: saved.model, ms: saved.ms, asked: 1, fallback: { reason: e instanceof ApiError ? e.message : 'AI가 도면을 읽지 못했어요.', model: saved.model, ms: saved.ms, at: saved.at } };
    }
    job.data = null;                                              // 그림은 여기서 버립니다(디스크에 쓰지 않습니다)
    if (job.ctl.signal.aborted) return;
    Object.assign(job, { reading: r.reading, model: r.model, ms: r.ms, asked: r.asked, fallback: r.fallback || null });
    if (r.reading.kind === 'other') return fail('도면이나 방 사진으로 보이지 않아요. 평면도 이미지나 PDF를 올려 주세요.');
    if (r.reading.kind === 'floorplan' && !r.reading.rooms.length) return fail('도면에서 방을 찾지 못했어요.');
    // 방 사진인데 어느 방인지 모르면 물어봅니다.
    if (r.reading.kind === 'room_photo' && !o.room) { job.state = 'need_room'; job.step = 'room'; job.endedAt = Date.now(); return; }
    await settle(job, o, o.room);
  } catch (e) { if (!job.ctl.signal.aborted) fail(e instanceof ApiError ? e.message : '도면 초안을 만들지 못했어요.'); }
}
// 읽은 결과를 이 연구실에 맞춥니다: 방 → 장비 순서로 한 번씩 계산해 단계마다 센 수를 남깁니다(화면은 고른 값과 함께 같은 계산을 다시 합니다).
async function settle(job, o, room) {
  job.state = 'running'; job.step = 'rooms';
  const { entities, layout } = o.load(), reading = job.reading, rooms = { ...reading, symbols: [] };
  const a = planDraft(rooms, entities, layout, {}, { room });
  job.progress = { rooms: a.counts.rooms, roomsSure: a.groups.sure.length };
  await pause(250);
  if (job.ctl.signal.aborted) return;
  job.step = 'equip';
  const d = planDraft(reading, entities, layout, {}, { room });
  job.progress = { ...job.progress, equip: d.counts.equip, equipSure: d.groups.sure.filter(x => x.kind === 'equip').length };
  job.summary = d.counts; job.room = room || null;
  await pause(250);
  if (job.ctl.signal.aborted) return;
  job.state = 'done'; job.step = 'done'; job.endedAt = Date.now();
}
// 방 사진: 어느 방인지 고른 뒤 이어서 맞춥니다.
export async function chooseRoom(job, room) {
  check(job.state === 'need_room' || (job.state === 'done' && job.reading?.kind === 'room_photo'), '방을 고를 수 있는 상태가 아니에요.', 409);
  job.endedAt = 0;
  await settle(job, job.o, room);
  return view(job);
}
export const roomOfJob = job => job?.room || null;

// ── 경로(server/index.mjs가 /api/workspaces/<id>/floorplan… 요청을 넘깁니다) ─────────────────
// 바꾸는 일(장비 · 시설 영역)을 할 수 있는 사람만 씁니다. 공개 모드에서는 AI 하루 상한(live)과 요청 제한(limit)을 그대로 따릅니다.
export async function floorplanRoute({ req, res, parts, wid, w, user, sc, access, store, scopeOf, viewOf, body, json, limit, live }) {
  const sub = parts[4], verb = parts[5], post = req.method === 'POST';
  const canEdit = () => { check(access.role !== 'viewer', '열람 권한으로는 배치를 바꿀 수 없어요.', 403); guard(w, sc, 'lab.floorplan'); };
  // 그 순간의 연구실: 맞추기에 쓰는 객체(이 사람이 볼 수 있는 것)와 배치.
  const load = () => { const fresh = store.load(wid), s2 = scopeOf(fresh, user); return { entities: s2.onto.entities, layout: ensureLayout(fresh) }; };
  if (sub === 'offer' && post) {
    // 메신저에 던진 그림: 그림은 받지 않고(브라우저에 둡니다) 이름과 짐작(도면 · 방 사진)만 받아 카드를 냅니다.
    const p = await body(req), name = String(p.name || '그림').slice(0, 120), look = ['plan', 'photo', 'pdf'].includes(p.look) ? p.look : 'plan', ref = String(p.ref || '').slice(0, 64);
    check(/^[A-Za-z0-9-]{6,64}$/.test(ref), '요청 형식이 올바르지 않습니다.');
    const room = roomOf(sc, p.room);
    const r = store.update(wid, current => {
      const s2 = scopeOf(current, user), key = roomKey(s2.chatKey, room.id), aide = myAide(s2.person.id);
      const user0 = msg('user', name, { intent: 'floorplan', attachment: { title: name, chars: 0, kind: look === 'pdf' ? 'PDF' : '이미지' } });
      // 0.24.0 글자가 적힌 사진 · 스캔본이면 '글자 읽기'로 기록에 넣을 수 있습니다(실험 영역을 바꿀 수 있는 사람).
      const plan = s2.see.equipment === 'edit' && access.role !== 'viewer', read = s2.see.experiment === 'edit' && access.role !== 'viewer', hint = '글자가 적힌 사진 · 스캔본이면 \'글자 읽기\'를 눌러 기록으로 읽어요.';
      if (!plan && !read) return pushChat(current, key, user0, msg('agent', '연구실 배치는 장비 · 시설 영역을 바꿀 수 있는 사람만 고칠 수 있어요. 그림은 받지 않았어요.', { intent: 'denied', speaker: aide }));
      const text = !plan ? hint + ' 연구실 배치는 장비 · 시설 영역을 바꿀 수 있는 사람만 고칠 수 있어요.' : (look === 'photo' ? '방 사진으로 보여요. 어느 방인지 고르면 장비 자리 초안을 만들어요.' : '도면으로 보여요. 배치 초안을 만들까요?') + (read ? ' ' + hint : '');
      pushChat(current, key, user0, msg('agent', text, { intent: 'floorplan', speaker: aide, card: { kind: 'floorplan', ref, name, look } }));
    });
    return json(res, 200, viewOf(r.workspace, user));
  }
  if (!sub && post) {
    canEdit(); limit({ id: 'plan:' + user.id }, 12);
    const p = await body(req, 12 * 1024 * 1024), sample = p.sample === true;
    let data, mime, name;
    if (sample) { data = readFileSync(SAMPLE_PNG); mime = 'image/png'; name = '예시 도면'; }
    else {
      check(typeof p.data === 'string' && p.data.length > 0, '도면 파일을 보내 주세요.');
      data = Buffer.from(p.data, 'base64');
      check(data.length <= MAX_BYTES, '8MB보다 큰 파일은 읽지 못해요.', 413);
      mime = sniff(data);
      check(mime, '이미지(png · jpg · webp)나 PDF만 읽어요.', 415);
      name = String(p.name || '도면').replace(/[\r\n]/g, ' ').slice(0, 120);
    }
    const room = typeof p.room === 'string' && p.room ? p.room : null;
    if (room) check(sc.onto.entities.some(e => e.id === room && e.type === 'room' && e.status === 'confirmed'), '방을 찾을 수 없습니다.', 404);
    return json(res, 202, startJob({ wid, user: user.id, name, sample, data, mime, ai: live(), load, room }));
  }
  const job = sub ? jobOf(wid, sub) : null;
  check(job && job.user === user.id, '도면 작업을 찾을 수 없어요. 다시 올려 주세요.', 404);
  if (!verb && req.method === 'GET') return json(res, 200, jobView(job));
  if (verb === 'cancel' && post) return json(res, 200, cancelJob(job));
  if (verb === 'room' && post) {
    canEdit();
    const p = await body(req);
    check(sc.onto.entities.some(e => e.id === p.room && e.type === 'room' && e.status === 'confirmed'), '방을 찾을 수 없습니다.', 404);
    return json(res, 200, await chooseRoom(job, p.room));
  }
  throw new ApiError('요청 경로를 찾을 수 없습니다.', 404);
}

// ── 적용(lab.floorplan) ─────────────────────────────────────────────────────
// 화면이 고른 값과 함께 보낸 작업을 최신 연구실로 다시 계산해 한 번에 바꿉니다: 새 방 · 새 장비(객체 + 위치 관계), 다른 방에 그린 장비의 위치,
// 보관할 방 · 장비, 그리고 방 · 장비 · 가구 · 사람의 자리와 복도. 되돌리기에는 바꾸기 직전의 모습을 한 건으로 쌓아(server/layout.mjs의 lab.undo),
// 되돌리기 한 번에 이전 배치와 온톨로지로 돌아갑니다(새로 만든 객체는 지우지 않고 거절 상태로).
const UNDO_MAX = 30;
const clone = x => JSON.parse(JSON.stringify(x));
export function applyFloorplan(w, actor, p = {}) {
  const reading = readingFor(w.id, String(p.job || ''));
  const choices = p.choices && typeof p.choices === 'object' && !Array.isArray(p.choices) ? Object.fromEntries(Object.entries(p.choices).filter(([k, v]) => k.length <= 120 && typeof v === 'string' && v.length <= 120).slice(0, 600)) : {};
  const o = w.onto, L = ensureLayout(w), photo = reading.kind === 'room_photo', room = photo ? String(p.room || '') : undefined;
  if (photo) check(L.rooms[room], '어느 방 사진인지 골라 주세요.');
  const d = planDraft(reading, o.entities, L, choices, { room });
  const ent = id => o.entities.find(e => e.id === id && e.status === 'confirmed');
  const undo = { label: '도면으로 배치', at: stamp(), by: actor, rooms: {}, spots: {}, items: clone(L.items), halls: L.halls ? clone(L.halls) : null, ents: [], rels: [], made: { ents: [], rels: [] } };
  const keepEnt = e => { if (!undo.ents.some(b => b.id === e.id)) undo.ents.push({ id: e.id, name: e.name, attrs: { ...e.attrs }, status: e.status }); };
  const newEntity = (type, name, attrs) => { const e = { id: uid(), type, name, key: entityKey(type, name), attrs, status: 'confirmed', sources: [], createdAt: stamp(), createdBy: actor, confirmedBy: actor, history: [] }; o.entities.push(e); undo.made.ents.push(e.id); return e; };
  const relOf = e => o.relations.find(r => r.type === 'located_in' && r.from === e.id && r.status === 'confirmed');
  const locate = (e, roomE) => {
    keepEnt(e); e.history.push({ at: stamp(), by: actor, attrs: e.attrs }); e.attrs = { ...e.attrs, location: roomE.name };
    const rel = relOf(e);
    if (rel) { undo.rels.push({ id: rel.id, to: rel.to, status: rel.status }); rel.to = roomE.id; }
    else { const r = { id: uid(), type: 'located_in', from: e.id, to: roomE.id, status: 'confirmed', sources: [], createdAt: stamp(), createdBy: actor, confirmedBy: actor }; o.relations.push(r); undo.made.rels.push(r.id); }
  };
  const names = new Set(o.entities.filter(e => e.status === 'confirmed').map(e => e.name)), unique = n => { let k = 2, out = n; while (names.has(out)) out = n + ' ' + k++; names.add(out); return out; };
  const idMap = new Map(), real = id => idMap.get(id) || id;
  for (const a of d.add.filter(a => a.type === 'room')) idMap.set(a.id, newEntity('room', unique(a.name), { ...a.attrs }).id);
  for (const a of d.add.filter(a => a.type !== 'room')) {
    const roomE = ent(real(a.room)); if (!roomE) continue;
    const e = newEntity(a.type, unique(a.name), { ...a.attrs, location: roomE.name });
    const r = { id: uid(), type: 'located_in', from: e.id, to: roomE.id, status: 'confirmed', sources: [], createdAt: stamp(), createdBy: actor, confirmedBy: actor };
    o.relations.push(r); undo.made.rels.push(r.id); idMap.set(a.id, e.id);
  }
  for (const m of d.moves) { const e = ent(m.id), roomE = ent(real(m.room)); if (e && roomE && e.attrs?.location !== roomE.name) locate(e, roomE); }
  for (const id of d.store.equip) {
    const e = ent(id); if (!e) continue;
    keepEnt(e); e.history.push({ at: stamp(), by: actor, attrs: e.attrs }); const { location, ...rest } = e.attrs || {}; e.attrs = rest;
    const rel = relOf(e); if (rel) { undo.rels.push({ id: rel.id, to: rel.to, status: rel.status }); rel.status = 'rejected'; }
  }
  for (const id of d.store.rooms) { const e = ent(id); if (e) { keepEnt(e); e.status = 'rejected'; } }
  // 배치: 임시 번호(new:…)를 새 객체의 번호로 바꿔 넣습니다. 되돌리기에는 바뀌기 전후의 모든 방 · 자리를 담습니다.
  const rooms = Object.fromEntries(Object.entries(d.layout.rooms).map(([id, r]) => [real(id), r]));
  const spots = Object.fromEntries(Object.entries(d.layout.spots).map(([id, s]) => [real(id), { ...s, room: real(s.room) }]));
  for (const id of new Set([...Object.keys(L.rooms), ...Object.keys(rooms)])) undo.rooms[id] = L.rooms[id] ? { ...L.rooms[id] } : null;
  for (const id of new Set([...Object.keys(L.spots), ...Object.keys(spots)])) undo.spots[id] = L.spots[id] ? { ...L.spots[id] } : null;
  L.rooms = rooms; L.spots = spots; L.items = d.layout.items.map(it => ({ ...it, room: real(it.room) })); L.seq = Math.max(L.seq || 0, d.layout.seq || 0);
  if (d.layout.halls) L.halls = d.layout.halls; else delete L.halls;
  (L.undo ||= []).push(undo); if (L.undo.length > UNDO_MAX) L.undo.splice(0, L.undo.length - UNDO_MAX);
  const c = d.counts;
  audit(w, actor, null, '도면으로 배치', (photo ? '방 사진 · ' + (ent(room)?.name || '') + ' · ' : '방 ' + Object.keys(rooms).length + ' · ') + '장비 ' + c.equip + ' · 새로 ' + d.add.length + ' · 옮김 ' + d.moves.length + ' · 보관 ' + (d.store.rooms.length + d.store.equip.length));
  return String(p.job);
}
