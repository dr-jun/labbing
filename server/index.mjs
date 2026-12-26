// Labbing 0.14.0 서버: 연구실 온톨로지 위의 대화형 Bot(그냥 던지기, 표 가져오기, 온보딩, 구조화, 질문·점검, 실험 준비, 승인).
// 0.14.0: 누구로 들어왔는지(페르소나)에 따라 서버가 객체 · 관계 · 기록 · 문제 · 대화 답을 걸러 보냅니다(server/scope.mjs).
// 0.18.0: 판정은 Jev, 읽기와 정해진 답이 없는 질문은 Sonnet이 맡습니다(server/models.mjs).
import './config.mjs';
import http from 'node:http';
import { gzipSync, deflateRawSync, crc32, constants as Z } from 'node:zlib';
import { memoOn } from '../shared/memo.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { openStore, ontoTag } from './store.mjs';
import { createAuth } from './auth.mjs';
import { ApiError, check, textField, enumField } from './domain.mjs';
import { emptyWorkspace, blankLab } from './seed.mjs';
import { setupState, setupSteps } from '../shared/setup.mjs';
import { onto, ontologyAction, saveExtraction } from './ontology.mjs';
import { extract } from './extract.mjs';
import { ask } from './agent.mjs';
import { route, routeByRules, asksRelay, reply, followUp, pushChat, greeting, setupGreeting, onboarding, msg, withAbout, speakerFor, captureTurn, importOffer, deniedBy, deniedReply, roomKey, roomOf, roomsOf } from './chat.mjs';
import { ROLE_BOTS } from '../shared/bots.mjs';
import { scopeFor, personas, permView, guard } from './scope.mjs';
import { createBridges } from './bridge.mjs';
import { talk, talkMessages, handedMessages, botOf, speakerOf, narrow, pickSpeaker, historyOf, ontoBrief } from './talk.mjs';
import { botRoute, botsView } from './botroutes.mjs';
import { addRelay, deliver, waiting, relaysView, relayAction } from './relay.mjs';
import { layoutView } from './layout.mjs';
import { facilityAction, entryView, FACILITY_ACTIONS } from './facility.mjs';
import { presenceView, presenceAction, DAILY } from './daily.mjs';
import { PHASE_ACTIONS, phasesView, phaseAction, readPhase, phaseTurn } from './phases.mjs';
import { NOTE_ACTIONS, notebookAction, notebookList, notebookEntry, notebookNews, judgeNote, saveJudge, noticesWaiting, deliverNotices } from './notebook.mjs';
import { floorplanRoute } from './floorplan.mjs';
import { faceImage, faceRoute } from './faces.mjs';
import { createUsability, cleanResponse } from './usability.mjs';
import { asksCompare, compareTurn } from './compare.mjs';
import { readImage } from './ocr.mjs';
import { privacyStats } from './privacy.mjs';
import { sniff, MAX_BYTES } from './floorplan.mjs';
import { analysisOn, analysesView, gateway, cardOf, runRecord, verifyRecord, runText, verifyText, runsToday, DAILY_RUNS, ASKS_ANALYSIS } from './analysis.mjs';
import { AREA_LABEL } from '../shared/access.mjs';
import { parseTable, detectTable, proposeImport, importView, SAMPLE_TABLE } from './import.mjs';
import { readCapture } from '../shared/capture.mjs';
import { INSTRUMENT_TYPES } from '../shared/schema.mjs';
import { findIssues, stats, view, dayOf } from '../shared/graph.mjs';
import { VERSION, PUBLIC } from './config.mjs';
import { models, modelName, askJev, noul, jevNoul } from './models.mjs';
import { nim } from '../shared/text.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

async function body(req, max = 256 * 1024) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; check(size <= max, '보낸 내용이 너무 큽니다.', 413); chunks.push(c); }
  let p; try { p = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new ApiError('요청 형식이 올바르지 않습니다.'); }
  check(p && typeof p === 'object' && !Array.isArray(p), '요청 객체가 필요합니다.'); return p;
}
async function raw(req, max) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; check(size <= max, '보낸 내용이 너무 큽니다.', 413); chunks.push(c); }
  return Buffer.concat(chunks);
}
// 말 속에 붙여 넣은 표를 찾습니다(앞에 적은 문장은 뺍니다). 어떤 표인지 머리글로 알아볼 수 있을 때만 표로 봅니다.
function pastedTable(message) {
  const lines = String(message).split(/\r?\n/), sep = l => /\t/.test(l) || (l.match(/,/g) || []).length >= 2 || (l.match(/\|/g) || []).length >= 2;
  for (let i = 0; i < Math.min(lines.length - 1, 4); i++) {
    if (!sep(lines[i]) || !sep(lines[i + 1])) continue;
    const text = lines.slice(i).filter(l => l.trim() && !/^\s*\|?\s*:?-{2,}/.test(l)).map(l => /\|/.test(l) && !/\t/.test(l) ? l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()).join('\t') : l).join('\n'), t = parseTable(text);
    if (t && detectTable(t.headers).kind) return { title: lines.slice(0, i).join(' ').replace(/[:：]\s*$/, '').trim().slice(0, 60) || '붙여 넣은 표', text };
    return null;
  }
  return null;
}
// 큰 응답(연구실 전체)은 압축해서 보냅니다.
// 화면이 이미 가진 온톨로지(x-onto 꼬리표)면 빼고 보냅니다. 화면은 가지고 있던 것을 그대로 씁니다(src/api.ts).
const lean = (res, d) => { if (d?.ontoTag && d.ontoTag === res.req?.headers['x-onto']) Object.defineProperty(d, 'onto', { value: undefined, enumerable: true, configurable: true }); };
// 받을 사람을 말하지 않은 전하기(개인 Bot 방에서만 씁니다). 묻는 말("뭐 했는지 알려 줘")은 전하기가 아닙니다.
const tellsHere = message => !/\?\s*$/.test(message) && (/(라고|다고|달라고|자고|냐고|으라고)\s*(좀\s*)?(알려|전해|전달|말해|말씀|얘기|이야기|부탁|시켜|요청)/.test(message) || /(전해|전달해)\s*(줘|주|드려)/.test(message));
// 처음 받을 때의 온톨로지(8 MB 남짓)는 글자와 누른 것을 기억해 두고 이어 붙입니다(고침 15). 앞뒤의 작은 부분만 새로 누릅니다.
// 누른 조각을 바이트 경계에서 끊어(Z_FULL_FLUSH) 이으면 보통의 gzip 한 덩어리가 됩니다.
const press = buf => deflateRawSync(buf, { level: 1, finishFlush: Z.Z_FULL_FLUSH }), GZ_HEAD = Buffer.from([31, 139, 8, 0, 0, 0, 0, 0, 0, 3]);
export const ontoPart = o => memoOn(o, 'wire', () => { const buf = Buffer.from(JSON.stringify(slim(o))); return { buf, z: press(buf) }; });
export function splice(text, part) {
  const at = text.indexOf('"@@onto@@"'), a = Buffer.from(text.slice(0, at)), b = Buffer.from(text.slice(at + 10)), tail = Buffer.alloc(8);
  tail.writeUInt32LE(crc32(b, crc32(part.buf, crc32(a))), 0); tail.writeUInt32LE((a.length + part.buf.length + b.length) >>> 0, 4);
  return Buffer.concat([GZ_HEAD, press(a), part.z, deflateRawSync(b, { level: 1 }), tail]);
}
function json(res, code, data) {
  lean(res, data); lean(res, data?.workspace);
  const big = [data, data?.workspace].find(d => d?.wire && Object.getOwnPropertyDescriptor(d, 'onto')?.get);
  if (big) {
    const part = big.wire(); Object.defineProperty(big, 'onto', { value: '@@onto@@', enumerable: true, configurable: true });
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Encoding': 'gzip' }); return res.end(splice(JSON.stringify(data), part));
  }
  const text = JSON.stringify(data), head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (text.length < 20000) { res.writeHead(code, head); return res.end(text); }
  res.writeHead(code, { ...head, 'Content-Encoding': 'gzip' }); res.end(gzipSync(text, { level: 1 }));
}
// 화면에 보내는 온톨로지 요약입니다. 원문 본문과 이력은 빼고, 근거 문장은 객체마다 세 개까지만 보냅니다.
function slim(o) {
  return {
    documents: o.documents.map(d => ({ id: d.id, title: d.title, kind: d.kind, synthetic: d.synthetic, version: d.version, createdAt: d.createdAt, structured: d.structured })),
    entities: o.entities.map(e => ({ id: e.id, type: e.type, name: e.name, attrs: e.attrs, flags: e.flags, conflicts: e.conflicts, status: e.status, createdBy: e.createdBy, extractionId: e.extractionId, sources: e.sources.slice(0, 3).map(s => ({ docId: s.docId, quote: s.quote })), history: [] })),
    relations: o.relations.map(r => ({ id: r.id, type: r.type, from: r.from, to: r.to, status: r.status, extractionId: r.extractionId, sources: r.status === 'proposed' ? r.sources.slice(0, 1).map(s => ({ docId: s.docId, quote: s.quote })) : [] })),
    extractions: o.extractions, actions: o.actions
  };
}
// 구조화할 때 모델에 알려 줄 '이미 아는 객체'는 그 문서에 이름이나 ID가 나오는 것만 고릅니다(객체가 수천 개라 전부 보낼 수 없습니다).
function knownFor(text, nodes) {
  const low = text.toLowerCase(), tok = n => n.name.match(/\b[A-Z][A-Z0-9]{0,3}-\d{2,5}(?:-\d{1,3})?\b/)?.[0]?.toLowerCase();
  return nodes.filter(n => low.includes(n.name.toLowerCase()) || (tok(n) && low.includes(tok(n))) || ['person', 'equipment', 'microscope', 'server'].includes(n.type)).slice(0, 200).map(n => ({ type: n.type, name: n.name }));
}
function cookie(res, token) { res.setHeader('Set-Cookie', 'labbing_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + (token ? 604800 : 0) + (process.env.PUBLIC_ORIGIN?.startsWith('https://') ? '; Secure' : '')); }

export function createApp({ dataDir = process.env.LABBING_DATA_DIR || path.join(root, '.data'), seed = true, ai = {} } = {}) {
  // 공개 데모에서는 처음부터 주인 없는 예시 연구실을 만들어 두지 않습니다(사람마다 사본을 받습니다).
  const pub = PUBLIC, store = openStore(dataDir, seed && !pub), auth = createAuth(store, { pub, maxLabs: Number(process.env.LABBING_MAX_LABS || 30) }), busy = new Set(), rates = new Map();
  // AI 호출 하루 상한(공개 데모). 넘으면 그날은 규칙으로만 답합니다.
  const aiCap = Number(process.env.LABBING_AI_DAILY || 400), aiUse = { day: '', n: 0 };
  const liveAll = () => { if (!pub) return ai; const day = new Date().toISOString().slice(0, 10); if (aiUse.day !== day) { aiUse.day = day; aiUse.n = 0; } return ++aiUse.n > aiCap ? { ...ai, apiKey: '', claudeKey: '', jevKey: '' } : ai; };
  // 한 번의 답에 모델을 더 부르면 그만큼 상한에서 뺍니다. 남은 것이 없으면 거짓입니다.
  const spendAll = () => !pub || ++aiUse.n <= aiCap;
  // 0.21.0 구독 연결: 그 사람의 컴퓨터가 글을 쓰면 서버의 AI 상한에서 빼지 않습니다(판정 모델은 그대로 서버가 부릅니다).
  const bridges = createBridges();
  // 0.22.0 사용성 평가 응답(server/usability.mjs). 이름 · 계정은 남기지 않습니다.
  const usability = createUsability(dataDir);
  const ipOf = req => String(req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
  const allowedHosts = String(process.env.LABBING_ALLOWED_HOSTS || '').split(',').map(x => x.trim()).filter(Boolean), edgeSecret = process.env.LABBING_EDGE_SECRET || '';
  const writers = w => (w.access || []).filter(a => a.role !== 'viewer').length;
  // 화면에 보내는 연구실 상태입니다. 누구로 들어왔는지에 따라 걸러 낸 온톨로지와, 그 위에서 계산한 점검 결과 · 요약 숫자를 보냅니다.
  // 아직 누구로 볼지 고르지 않았으면 고를 수 있는 사람만 보내고, 연구실의 내용은 보내지 않습니다.
  const scopeOf = (w, user) => { const a = auth.permission(w, user); return scopeFor(w, a.memberId, a.role); };
  const IMPORT_AREA = { stock: 'stock', people: 'people', equipment: 'equipment', project: 'project' };
  // 빈 연구실의 온보딩 진행입니다. 확인된 기록에서 셉니다.
  const setupOf = (w, sc) => {
    const prefix = sc.chatKey, asked = Object.entries(w.chats || {}).some(([k, list]) => (k === prefix || k.startsWith(prefix + '#')) && list.some(m => m.intent === 'issues' || m.card?.kind === 'issues'));
    return setupState(w, { asked, bots: store.bots.of(w.id).roster(sc.chatKey).bots.length });
  };
  // 한 단계가 끝나면 온보딩 Bot이 자기 방에서 다음 단계를 알려 줍니다(빈 연구실에서만). 다른 방에서 한 일이면 그 방에는 한 줄만 남깁니다.
  const nextStep = (w, user, key, before) => {
    if (!w.blank) return;
    const sc = scopeOf(w, user), after = setupOf(w, sc), steps = setupSteps('2026-01-01');
    const ended = after.steps.filter(x => x.done && !before.steps.find(b => b.key === x.key).done).map(x => steps.find(t => t.key === x.key).title);
    if (!ended.length) return;
    const next = steps.find(t => t.key === after.next);
    const home = roomKey(sc.chatKey, 'setup'), text = next ? ended.join(' · ') + ' 단계가 끝났어요. 다음은 ' + next.title + ' 단계예요.' : '열 단계를 모두 마쳤어요. 이제 편하게 말하고 던져 주세요.';
    pushChat(w, home, msg('agent', text, { intent: 'setup', speaker: { kind: 'agent', id: 'setup' }, card: next ? { kind: 'setup', key: next.key } : undefined, suggestions: next ? [] : ['지금 점검할 문제 있어?', '다가오는 마감 알려 줘'] }));
    if (key !== home) pushChat(w, key, msg('agent', text, { intent: 'setup', handoffs: next ? [{ room: 'setup', name: ROLE_BOTS.setup.name }] : undefined }));
  };
  const stepBefore = (w, user) => w.blank ? setupOf(w, scopeOf(w, user)) : null;
  // 온보딩 Bot에게 알려 주는 이 사람의 진행 상태입니다(서버가 기록에서 센 것). 빈 연구실은 열 단계, 예시 연구실은 해 볼 것 목록입니다.
  const setupBrief = (w, sc, actor) => {
    const head = '- 당신은 처음 시작하는 사람을 한 번에 한 단계씩 안내합니다. 아래는 이 사람의 진행 상태입니다(서버가 기록에서 센 것이므로 그대로 믿으십시오). 다음에 할 단계 하나와, 이 방에 그대로 보낼 수 있는 말을 알려 주십시오. 끝나지 않은 단계를 끝났다고 말하지 마십시오. 기록을 넣는 일은 이 방에 말이나 표를 그대로 보내면 됩니다.\n';
    if (!w.blank) return head + onboarding(sc.ws, actor).map((s, i) => (i + 1) + '. [' + (s.done ? '해 봄' : '아직') + '] ' + s.label + ' — 보낼 말: "' + s.say + '"').join('\n');
    const st = setupOf(w, sc);
    return head + setupSteps(dayOf(onto(w)), sc.person.name).map((s, i) => {
      const x = st.steps.find(t => t.key === s.key), state = x.done ? '끝남' : st.next === s.key ? '할 차례' : '아직';
      return (i + 1) + '. [' + state + ' ' + x.have + '/' + x.target + '] ' + s.title + ' — ' + s.why + ' 필요: ' + s.need + '. 보내는 방법: ' + s.mode + (s.mode === '말' ? '("' + s.say.split('\n')[0].slice(0, 90) + '")' : '') + (x.missing.length ? ' 빠진 것: ' + x.missing.join(', ') : '');
    }).join('\n');
  };
  const viewOf = (w, user) => {
    const a = auth.permission(w, user), sc = scopeFor(w, a.memberId, a.role), base = { id: w.id, rev: w.revision || 0, name: w.name, demo: w.demo, blank: !!w.blank, topic: w.topic || undefined, today: dayOf(onto(w)), myRole: a.role, actorId: a.memberId, personas: personas(w) };
    if (!sc) return { ...base, needPersona: true };
    const o = sc.onto, sees = id => sc.visible.has(id), docs = new Set(o.documents.map(d => d.id));
    const out = { ...base, members: w.members, persona: { id: sc.person.id, name: sc.person.name, class: sc.person.attrs?.class || '', role: sc.person.attrs?.role || '' }, lead: sc.lead, access: sc.see,
      // 다듬는 중인 영역은 볼 수 있는 사람에게만 알립니다. 권한 표 전체는 책임자에게만 보냅니다.
      drafts: Object.keys(w.perm?.drafts || {}).filter(x => sc.see[x] !== 'none'), perm: sc.lead ? permView(w) : undefined,
      // 0.15.0 연구실 배치(방의 칸 자리 · 장비와 사람의 자리 · 가구). 볼 수 있는 것만 보냅니다.
      layout: layoutView(w, sc.all ? null : sc.visible),
      // 0.23.0 이 사람의 출입 상태(동물실 · 생물안전 2등급 방마다 교육을 받았는지)
      entry: entryView(w, sc),
      // 고침 11: 누가 어디에서 무엇을 하는지(각자 알린 것 · 예약 · 실행)와 실험노트의 새 소식
      presence: presenceView(w, sc), notebook: notebookNews(w, sc), phases: phasesView(w, sc),
      // 보낼 때만 만듭니다(빼고 보낼 때는 만들지 않습니다).
      ontoTag: ontoTag(onto(w)) + '.' + createHash('sha1').update(JSON.stringify(sc.see)).digest('hex').slice(0, 10), get onto() { return slim(o); }, story: w.story || null, issues: findIssues(o, base.today), stats: stats(o), writers: writers(w),
      // 감사 기록은 볼 수 있는 대상의 것만 보냅니다. 대상이 없는 기록(초대 · 구성 · 권한 변경)은 책임자만 봅니다.
      audit: (w.audit || []).filter(x => x.target ? sees(x.target) || docs.has(x.target) : sc.lead).slice(0, 80),
      // chat은 개인 Bot 방이고, rooms는 그 밖의 방(특정 Bot에게 건 말과 답)입니다.
      chat: w.chats?.[sc.chatKey] || [], rooms: roomsOf(w, sc, store.bots.of(w.id).roster(sc.chatKey)), bots: botsView(store.bots.of(w.id), sc.chatKey), setup: w.blank ? setupOf(w, sc) : undefined, relays: relaysView(w, sc), onboarding: onboarding(sc.ws, a.memberId), configs: w.configs || [], training: w.training?.[a.memberId] || {}, corrections: (onto(w).corrections || []).length,
      // 말로 반영한 기록(되돌리기용)과 표 가져오기 요약입니다. 이전 값과 표 원문은 보내지 않습니다.
      captures: (w.captures || []).filter(c => sees(c.target)).slice(0, 40).map(({ before, ...c }) => c), imports: (w.imports || []).filter(i => !i.kind || sc.see[IMPORT_AREA[i.kind]] !== 'none').slice(0, 8).map(i => importView(w, i)),
      // 0.22.0 격리 분석 실행 기록(이 사람이 한 것 가운데 그 데이터를 지금도 볼 수 있는 것)과 분석 실행 환경이 연결됐는지
      analyses: analysesView(w, sc), analysis: analysisOn() && sc.see.data !== 'none' };
    return Object.defineProperty(out, 'wire', { value: () => ontoPart(o), enumerable: false });
  };
  const limit = (user, n = 30) => { const now = Date.now(); if (rates.size > 5000) rates.clear(); const list = (rates.get(user.id) || []).filter(t => now - t < 600000); check(list.length < n, '요청이 많습니다. 10분 뒤 다시 시도해 주세요.', 429); rates.set(user.id, [...list, now]); };

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('X-Frame-Options', 'DENY');
    // 공개 데모에서는 Cloudflare 방문 통계(쿠키를 쓰지 않는 집계)만 바깥 스크립트로 허용합니다. 로컬에서는 바깥 것을 하나도 허용하지 않습니다.
    const stats = pub ? ' https://static.cloudflareinsights.com' : '', beacon = pub ? ' https://cloudflareinsights.com' : '';
    // 시작 인트로(/intro/)만 이 사이트의 화면 안에 담을 수 있습니다. 다른 사이트는 어느 화면도 담지 못합니다.
    const framed = /^\/intro\/index\.html(\?|$)/.test(req.url); if (framed) res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'" + stats + "; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'" + beacon + "; frame-ancestors " + (framed ? "'self'" : "'none'") + "; base-uri 'self'; form-action 'self'");
    try {
      const host = req.headers.host || '', publicOrigin = process.env.PUBLIC_ORIGIN;
      check(/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host) || (publicOrigin && new URL(publicOrigin).host === host) || allowedHosts.includes(host), '허용되지 않은 서버 주소입니다.', 403);
      if (req.headers.origin) { let ok = false; try { const o = new URL(req.headers.origin); ok = (o.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(o.hostname) && [String(server.address()?.port), '4310'].includes(o.port)) || o.origin === publicOrigin; } catch {} check(ok, '다른 사이트의 요청은 허용하지 않습니다.', 403); }
      const url = new URL(req.url, 'http://' + host), parts = url.pathname.split('/').filter(Boolean);
      // 공개 주소 앞단(프록시)을 거치지 않은 직접 접근은 받지 않습니다.
      if (edgeSecret && url.pathname !== '/api/health') check(req.headers['x-labbing-edge'] === edgeSecret, '허용되지 않은 접근입니다.', 403);
      // 0.17.0: 위쪽 바의 엔진 점이 이 값을 그대로 보여 줍니다. 공개 모드면 오늘 남은 AI 호출 수(서버 전체 기준)를 함께 보냅니다.
      // 0.21.0: 구독 연결을 켠 사람에게는 '읽기 · 대화'를 그 사람의 구독으로 보여 줍니다(writer). 남은 횟수는 서버의 API를 쓸 때의 것입니다.
      if (url.pathname === '/api/health') { const day = new Date().toISOString().slice(0, 10), u = auth.getUser(req), b = u && bridges.active(u.id); return json(res, 200, { ok: true, version: VERSION, public: pub, ai: !!(b || models(ai).claudeKey), jev: !!models(ai).jevKey, model: modelName(b ? (b.provider === 'codex' ? 'codex-subscription' : 'claude-code-subscription') : models(ai).claudeModel), writer: b ? b.provider : 'api', base: modelName(models(ai).claudeModel), judge: modelName(models(ai).jevModel), privacy: { mask: true, today: privacyStats.day === day ? privacyStats.masked : 0 }, ...(pub ? { aiCap, aiLeft: Math.max(0, aiCap - (aiUse.day === day ? aiUse.n : 0)) } : {}) }); }
      const user = auth.getUser(req);
      // 0.21.0 구독 연결(server/bridge.mjs). poll · ack · done은 그 사람의 컴퓨터에서 도는 연결 프로그램이 연결 코드로 부르고, 나머지는 화면이 부릅니다.
      if (parts[0] === 'api' && parts[1] === 'bridge') {
        if (parts[2] === 'poll' || parts[2] === 'done' || parts[2] === 'ack') {
          check(req.method === 'POST', '없는 주소입니다.', 404);
          // 코드를 맞히려는 시도는 주소(IP)로, 한 연결의 요청은 코드로 셉니다.
          const code = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim(); limit({ id: 'bridge-ip:' + ipOf(req) }, 1500); limit({ id: 'bridge:' + (code || ipOf(req)) }, 900);
          const p = await body(req, 2 * 1024 * 1024);
          if (parts[2] === 'done') return json(res, 200, { ok: bridges.done(code, p) });
          if (parts[2] === 'ack') return json(res, 200, { ok: bridges.ack(code, p) });
          // 기다리던 연결 프로그램이 꺼지면(연결이 닫히면) 바로 꺼진 것으로 봅니다.
          const gone = new AbortController(); res.on('close', () => { if (!res.writableEnded) gone.abort(); });
          return json(res, 200, { job: await bridges.poll(code, p, { signal: gone.signal }) });
        }
        check(user, '로그인이 필요합니다.', 401);
        if (req.method === 'GET') return json(res, 200, bridges.state(user.id));
        if (parts[2] === 'pair' && req.method === 'POST') { limit({ id: user.id + ':pair' }, 20); bridges.pair(user.id); return json(res, 200, bridges.state(user.id)); }
        if (parts[2] === 'pair' && req.method === 'DELETE') { bridges.unpair(user.id); return json(res, 200, bridges.state(user.id)); }
        if (parts[2] === 'provider' && req.method === 'PUT') { bridges.setProvider(user.id, (await body(req)).provider); return json(res, 200, bridges.state(user.id)); }
        check(false, '없는 주소입니다.', 404);
      }
      if (url.pathname === '/api/auth/me') return json(res, 200, { user, public: pub, guest: !!(user && auth.isGuest(user)) });
      if (parts[0] === 'api' && parts[1] === 'auth' && req.method === 'POST') {
        // 강의실처럼 여러 사람이 한 주소로 들어올 수 있어 주소마다 넉넉히 받습니다(10분에 150명).
        if (parts[2] === 'guest') { limit({ id: 'guest:' + ipOf(req) }, 150); const r = auth.guest(); cookie(res, r.token); return json(res, 200, { user: r.user, guest: true }); }
        if (parts[2] === 'register' || parts[2] === 'login') { limit({ id: parts[2] + ':' + ipOf(req) }, parts[2] === 'register' ? 5 : 20); const r = await auth[parts[2]](await body(req)); cookie(res, r.token); return json(res, 200, { user: r.user }); }
        check(user, '로그인이 필요합니다.', 401);
        if (parts[2] === 'logout') { bridges.unpair(user.id); auth.logout(req); cookie(res, ''); return json(res, 200, { ok: true }); }
      }
      // 0.22.0 사용성 평가 요약은 모은 수만 보내므로 로그인 없이 봅니다. 응답은 체험 계정(로그인)으로 보냅니다.
      if (url.pathname === '/api/usability/summary' && req.method === 'GET') return json(res, 200, await usability.summary());
      if (parts[0] === 'api') check(user, '로그인이 필요합니다.', 401);
      if (url.pathname === '/api/usability' && req.method === 'POST') {
        // 0.24.0 뒤 고침 4: 한 장소(같은 와이파이)에서 여럿이 함께 참여할 수 있게 IP당 상한을 6 → 30으로 올렸습니다.
        limit({ id: user.id + ':usability' }, 3); limit({ id: 'usability:' + ipOf(req) }, 150);
        const r = cleanResponse(await body(req, 16 * 1024), VERSION), where = await usability.save(r);
        return json(res, 201, { ok: true, id: r.id, stored: where, sus: r.susScore, summary: await usability.summary(), ticket: usability.ticket() });
      }
      // 경품 추첨 응모(고르기): 설문을 보낸 뒤 받은 응모권으로 한 번만 받습니다. 이름 · 번호는 설문 답과 따로 남깁니다.
      if (url.pathname === '/api/usability/raffle' && req.method === 'POST') {
        limit({ id: user.id + ':raffle' }, 8); limit({ id: 'raffle:' + ipOf(req) }, 150);
        return json(res, 201, { ok: true, stored: await usability.raffle(await body(req, 4 * 1024)) });
      }
      if (url.pathname === '/api/workspaces') {
        if (req.method === 'GET') return json(res, 200, store.list().filter(s => s.users.includes(user.id)).map(({ users, ...s }) => s));
        if (req.method === 'POST') { check(!pub, '체험용 서버에서는 연구실을 새로 만들 수 없습니다.', 403); const p = await body(req), w = emptyWorkspace(textField(p.name, '연구실 이름', 80), 'academic', user.name); w.members = []; auth.grant(w, user, 'owner'); store.insert(w); return json(res, 201, { id: w.id }); }
      }
      if (url.pathname === '/api/workspaces/blank' && req.method === 'POST') {
        // 빈 연구실에서 시작(0.18.0). 사람마다 하나이고, 다시 만들면 앞의 것을 지웁니다(화면이 먼저 묻습니다). 예시 연구실은 그대로 둡니다.
        limit({ id: user.id + ':blank' }, 10);
        const p = await body(req), name = textField(p.name, '연구실 이름', 60), pi = textField(p.pi, '책임자 이름', 30), topic = textField(p.topic ?? '', '연구 주제', 200, false);
        const mine = store.list().filter(x => x.blank && x.users.length === 1 && x.users[0] === user.id);
        check(!mine.length || p.replace === true, '이미 만든 빈 연구실이 있습니다.', 409);
        for (const x of mine) store.remove(x.id);
        const w = blankLab({ name, pi, topic }); auth.grant(w, user, 'owner');
        const a = auth.permission(w, user), person = w.onto.entities[0];
        w.viewAs = { [a.memberId]: person.id };
        const sc = scopeFor(w, a.memberId, a.role); pushChat(w, sc.chatKey, greeting(sc.ws, a.memberId)); pushChat(w, roomKey(sc.chatKey, 'setup'), setupGreeting(sc.ws, a.memberId));
        store.insert(w);
        return json(res, 201, viewOf(store.load(w.id), user));
      }
      if (url.pathname === '/api/invitations/accept' && req.method === 'POST') return json(res, 200, { workspaceId: auth.accept(user, (await body(req)).token) });
      if (parts[0] === 'api' && parts[1] === 'workspaces' && parts[2]) {
        const wid = parts[2], w = store.load(wid), access = auth.permission(w, user, req.method !== 'GET'), actor = access.memberId;
        // 구독 연결이 이 요청에서 실패해 서버의 API가 이어 쓰면 그때부터는 서버의 횟수에서 뺍니다.
        let lent; const live = () => { const base = liveAll(); return lent = bridges.wrap(user.id, base, models(base).claudeKey); }, spend = () => bridges.active(user.id) && !lent?.turn?.failed ? true : spendAll();
        // 그 사람의 눈으로 처음 들어왔으면 개인 Bot이 먼저 인사하고, 온보딩 Bot이 자기 방에 안내를 올립니다(0.21.0).
        const greet = current => { const a = auth.permission(current, user), sc = scopeFor(current, a.memberId, a.role); if (sc && !current.chats?.[sc.chatKey]?.length) { pushChat(current, sc.chatKey, greeting(sc.ws, a.memberId)); const sk = roomKey(sc.chatKey, 'setup'); if (!current.demo && !current.chats?.[sk]?.length) pushChat(current, sk, setupGreeting(sc.ws, a.memberId)); } if (sc) { deliver(current, sc); deliverNotices(current, sc); } };
        if (parts.length === 3 && req.method === 'GET') {
          const sc = scopeOf(w, user);
          if (sc && (!w.chats?.[sc.chatKey]?.length || waiting(w, sc).length || noticesWaiting(w, sc).length)) return json(res, 200, viewOf(store.light(wid, greet).workspace, user));
          return json(res, 200, viewOf(w, user));
        }
        // 고침 14 인물 아바타(server/faces.mjs): 그림은 누구로 볼지 고르기 전에도 보입니다.
        if (parts[3] === 'faces' && parts.length === 5 && req.method === 'GET') return faceImage({ res, w, bots: store.bots.of(wid), id: parts[4] });
        if (parts[3] === 'persona' && req.method === 'POST') {
          // 누구로 볼지 고릅니다(체험 방식: 예시 연구실의 구성원 가운데 한 사람). 비우면 다시 고르는 화면으로 돌아갑니다.
          const p = await body(req);
          const r = store.light(wid, current => {
            const a = auth.permission(current, user);
            current.viewAs ||= {};
            if (!p.personId) { delete current.viewAs[a.memberId]; return; }
            check(onto(current).entities.some(e => e.id === p.personId && e.type === 'person' && e.status === 'confirmed'), '구성원을 찾을 수 없습니다.', 404);
            current.viewAs[a.memberId] = p.personId; greet(current);
          });
          return json(res, 200, viewOf(r.workspace, user));
        }
        // 여기부터는 누구로 볼지 고른 뒤에만 쓸 수 있습니다.
        const sc = scopeOf(w, user);
        check(sc || parts[3] === 'invitations', '누구로 볼지 먼저 골라 주세요.', 409);
        if (parts[3] === 'faces' && parts[4] && (parts.length === 5 || parts[5] === 'look')) return await faceRoute({ req, res, parts, wid, w, user, sc, access, store, viewOf, body, json, limit });
        // 0.17.0 도면 → 배치 초안: 시작 · 진행 · 취소 · 방 고르기 · 메신저 카드(server/floorplan.mjs). 적용은 /actions의 lab.floorplan입니다.
        if (parts[3] === 'floorplan') return await floorplanRoute({ req, res, parts, wid, w, user, sc, access, store, scopeOf, viewOf, body, json, limit, live: () => { spendAll(); spendAll(); return liveAll(); } });   // 도면은 Sonnet을 세 번 부릅니다. 그림은 구독 연결로 보낼 수 없어 늘 서버의 API로 읽습니다.
        // 0.24.0 사진 · 스캔 PDF의 글자 읽기: 옮겨 적은 글만 돌려주고, 브라우저가 그 글을 자료로 다시 보냅니다(그림은 저장하지 않습니다).
        if (parts[3] === 'readimage' && req.method === 'POST') {
          check(access.role !== 'viewer', '열람 권한으로는 자료를 넣을 수 없습니다.', 403);
          limit({ id: 'ocr:' + user.id }, 12);
          const p = await body(req, 12 * 1024 * 1024);
          check(typeof p.data === 'string' && p.data.length > 0, '읽을 파일을 보내 주세요.');
          const data = Buffer.from(p.data, 'base64'), mime = sniff(data);
          check(data.length <= MAX_BYTES, '8MB보다 큰 파일은 읽지 못해요.', 413);
          check(mime, '이미지(png · jpg · webp)나 PDF만 읽어요.', 415);
          const ai = liveAll();
          check(models(ai).claudeKey, '지금은 AI를 쓸 수 없어 글자를 읽지 못해요. 잠시 뒤 다시 해 주세요.', 503);
          check(!busy.has(user.id), '앞선 일이 끝난 뒤 다시 해 주세요.', 429);
          busy.add(user.id);
          try { return json(res, 200, await readImage(data, mime, ai)); } finally { busy.delete(user.id); }
        }
        // 고침 11 실험노트(server/notebook.mjs): 목록 · 한 장 · AI 검수. 쓰기 · 제출 · 확인은 /actions의 notebook.*입니다.
        if (parts[3] === 'notebook' && req.method === 'GET') return json(res, 200, parts[4] ? notebookEntry(w, sc, parts[4]) : notebookList(w, sc));
        if (parts[3] === 'notebook' && parts[5] === 'judge' && req.method === 'POST') {
          limit({ id: user.id + ':judge' }, 30);
          const entry = notebookEntry(w, sc, parts[4]), out = await judgeNote(entry, models(live()).jevKey ? liveAll() : { apiKey: '' });
          let saved = false;
          if (entry.status !== 'locked' && access.role !== 'viewer') saved = store.update(wid, current => saveJudge(current, scopeOf(current, user), parts[4], out)).result;
          return json(res, 200, { judged: out, saved, workspace: viewOf(store.load(wid), user) });
        }
        if (parts[3] === 'bots') return await botRoute({ req, res, parts, wid, w, user, sc, store, bots: store.bots.of(wid), viewOf, scopeOf, body, raw, json, limit, live, spend, stepBefore, nextStep });
        if (parts[3] === 'invitations' && req.method === 'POST') return json(res, 201, auth.invite(w, user, await body(req)));
        if (parts[3] === 'analysis' && req.method === 'POST') {
          // 0.22.0 격리 분석: 실행 카드의 [실행]과 실행 기록의 [다시 실행해 재현 확인](server/analysis.mjs).
          // 코드는 카드에 실린 것(Bot이 제안하고 사람이 본 것)만 씁니다. 게이트웨이 호출은 트랜잭션 밖에서 하고, 답만 기록합니다.
          const p = await body(req, 8 * 1024), op = enumField(p.op, ['run', 'verify'], '분석 작업');
          check(analysisOn(), '분석 실행 환경이 연결되어 있지 않아요.', 503);
          check(access.role !== 'viewer', '열람 권한으로는 분석을 실행할 수 없습니다.', 403);
          check(sc.see.data !== 'none', AREA_LABEL.data + ' 영역은 볼 권한이 없습니다.', 403);
          check(runsToday(w, actor) < DAILY_RUNS, '오늘 실행할 수 있는 분석 ' + DAILY_RUNS + '번을 다 썼어요. 내일 다시 해 주세요.', 429);
          check(!busy.has(user.id), '앞선 일이 끝난 뒤 다시 해 주세요.', 429); limit({ id: user.id + ':analysis' }, 12);
          let card, run, room;
          if (op === 'run') { const hit = cardOf(w, sc.chatKey, String(p.ref || '')); check(hit, '실행 카드를 찾을 수 없습니다.', 404); card = hit.card; room = hit.room; }
          else { run = (w.analyses || []).find(a => a.id === p.id && a.chatKey === sc.chatKey); check(run, '실행 기록을 찾을 수 없습니다.', 404); check(run.ok, '실패한 실행은 재현을 확인할 수 없어요.', 409); card = run; }
          check(sc.visible.has(card.record), '이 데이터는 볼 권한이 없습니다.', 403);
          busy.add(user.id);
          let out;
          try {
            out = card.pipeline ? await gateway('run_pipeline', { name: card.pipeline, purpose: op === 'run' ? card.purpose : '재현 확인' })
              : op === 'run' ? await gateway('run_analysis', { dataset_id: card.dataset, code: card.code, purpose: card.purpose, params: {}, seed: 0 })
              : await gateway('verify_analysis', { dataset_id: run.dataset, code: run.code, expected: run.fingerprint.result, purpose: '재현 확인', params: {}, seed: run.fingerprint.seed || 0 });
          } finally { busy.delete(user.id); }
          const r = store.update(wid, current => {
            const a = auth.permission(current, user, true), s2 = scopeFor(current, a.memberId, a.role);
            const key = op === 'run' ? room : roomKey(s2.chatKey, roomOf(s2, p.room, store.bots.of(wid).roster(s2.chatKey)).id);
            if (op === 'run') {
              const rec = runRecord({ card, out, by: a.memberId, chatKey: s2.chatKey, sc: s2 });
              const id = ontologyAction(current, a.memberId, 'analysis.run', { record: rec }, a.role, writers(current));
              pushChat(current, key, msg('agent', runText(rec), { intent: 'analysis', card: { kind: 'analysis_run', id } }));
              return id;
            }
            const v = verifyRecord({ run, out, by: a.memberId });
            const id = ontologyAction(current, a.memberId, 'analysis.verify', { id: run.id, verify: v }, a.role, writers(current));
            pushChat(current, key, msg('agent', verifyText(v, run), { intent: 'analysis' }));
            return id;
          });
          return json(res, 200, { result: r.result, workspace: viewOf(r.workspace, user) });
        }
        if (parts[3] === 'actions' && req.method === 'POST') {
          const p = await body(req);
          // 분석 실행 · 재현 확인은 게이트웨이의 답을 받는 /analysis 길로만 기록합니다(여기서 결과를 지어 보낼 수 없게).
          check(p.type !== 'analysis.run' && p.type !== 'analysis.verify', '분석 실행은 실행 카드에서 해 주세요.', 400);
          const r = store[/^(relay|presence|phase)\./.test(String(p.type)) ? 'light' : 'update'](wid, current => {
            // 그 영역을 바꿀 수 있는 사람인지 먼저 확인합니다(책임자만 하는 일은 책임자인지).
            const a = auth.permission(current, user, true), s2 = scopeFor(current, a.memberId, a.role);
            if (String(p.type).startsWith('relay.')) { check(s2, '누구로 볼지 먼저 골라 주세요.', 409); return relayAction(current, s2, a.memberId, p.type, p.payload || {}); }
            if (PHASE_ACTIONS.includes(p.type)) { check(s2, '누구로 볼지 먼저 골라 주세요.', 409); return phaseAction(current, s2, a.memberId, p.type, p.payload || {}); }
            // 고침 11: 내 근무 상태와 실험노트도 지금 고른 사람의 이름으로 합니다.
            if (String(p.type).startsWith('presence.') || NOTE_ACTIONS.includes(p.type)) { check(s2, '누구로 볼지 먼저 골라 주세요.', 409); return (NOTE_ACTIONS.includes(p.type) ? notebookAction : presenceAction)(current, s2, a.memberId, p.type, p.payload || {}); }
            // 0.23.0 지도에서 하는 시설 일(예약 · 마우스 주문 요청)은 지금 고른 사람의 이름으로 합니다.
            if (FACILITY_ACTIONS.includes(p.type)) { guard(current, s2, p.type, p.payload || {}); return facilityAction(current, s2, a.memberId, p.type, p.payload || {}); }
            guard(current, s2, p.type, p.payload || {});
            const before = stepBefore(current, user);
            const id = ontologyAction(current, a.memberId, p.type, p.payload || {}, a.role, writers(current));
            // 카드의 버튼을 누른 방에 이어서 말합니다.
            if (p.chat) { const key = roomKey(s2.chatKey, roomOf(s2, p.room, store.bots.of(wid).roster(s2.chatKey)).id); pushChat(current, key, followUp(current, p.type, id)); if (before) nextStep(current, user, key, before); }
            return id;
          });
          return json(res, 200, { result: r.result, workspace: viewOf(r.workspace, user) });
        }
        if (parts[3] === 'extract' && req.method === 'POST') {
          // 자료 한 건을 AI로 구조화해 제안으로 저장합니다. AI 호출은 트랜잭션 밖에서 하고, 그사이 자료가 바뀌면 저장하지 않습니다.
          const p = await body(req), doc = sc.onto.documents.find(d => d.id === p.docId);
          check(doc, '자료를 찾을 수 없습니다.', 404); guard(w, sc, 'doc.add'); check(!busy.has(user.id), '앞선 구조화가 끝난 뒤 다시 시도해 주세요.', 429); limit(user);
          busy.add(user.id);
          let result;
          try { result = await extract(doc.text, knownFor(doc.text, view(onto(w), { includeProposed: true }).nodes), live()); } finally { busy.delete(user.id); }
          const r = store.update(wid, current => { const a = auth.permission(current, user, true); return saveExtraction(current, a.memberId, doc.id, doc.version, result); });
          return json(res, 201, { result: r.result, workspace: viewOf(r.workspace, user) });
        }
        if (parts[3] === 'chat' && req.method === 'POST') {
          // 대화 한 번: 의도를 고르고, 자료를 읽어야 하면 구조화하고, 나머지는 온톨로지에서 답을 계산합니다.
          // 정해진 계산이 없는 말과 사람이 만든 Bot의 방에서는 Sonnet이 도구로 기록을 찾아 답합니다(server/talk.mjs).
          const p = await body(req); limit(user, 120);
          const bots = store.bots.of(wid), roster = bots.roster(sc.chatKey);
          // 어느 방에서 한 말인지 봅니다(0.15.0). 그 방의 대상이 있으면(장비 Bot · 개인 Bot · 시설 Bot의 방) 그 객체에게 건 말입니다.
          const room = roomOf(sc, p.room, roster), keyOf = current => roomKey(scopeOf(current, user).chatKey, room.id);
          // 0.22.0 PDF에서 뽑은 글은 'PDF · 3쪽'처럼 파일 설명을 함께 보냅니다(말풍선에만 씁니다).
          let attachKind = p.attachment && typeof p.attachment.kind === 'string' && /^(PDF · \d{1,4}쪽( · 앞부분)?|한글 문서|워드 문서|엑셀 시트 [^\n]{1,40}|그림에서 읽은 글)$/.test(p.attachment.kind) ? p.attachment.kind : '';
          let attachment = p.attachment && typeof p.attachment === 'object' ? { title: textField(p.attachment.title, '자료 이름', 200), text: textField(p.attachment.text, '자료 내용', 60000) } : null;
          const message = attachment ? (typeof p.message === 'string' && p.message.trim() ? textField(p.message, '메시지', 8000) : attachment.title + ' 첨부') : textField(p.message, '메시지', 8000);
          // 말 속에 표를 붙여 넣었으면 표를 던진 것과 같습니다(0.18.0).
          const pasted = !attachment && message.includes('\n') ? pastedTable(message) : null;
          if (pasted) attachment = pasted;
          // 이 요청에서 쓸 AI입니다. 하루 상한은 처음 쓸 때 한 번 셉니다.
          let ai0; const aiOnce = () => ai0 ||= live();
          // 이 방에서 답하는 Bot과 그 설정입니다. 설정은 사람의 권한을 좁히기만 합니다(narrow).
          const full = view(sc.onto), members = room.channel ? room.channel.members.map(m => botOf(m, full, roster)).filter(Boolean) : null;
          check(!room.channel || members.length, '이 단체방에 답할 Bot이 없습니다.', 409);
          const bot = members ? await pickSpeaker(message, members, aiOnce()) : botOf(room.base, full, roster) || botOf('me', full, roster);
          const cfg = roster.config[bot.id] || {}, se = narrow(w, sc, cfg), inCustom = !!bot.custom;
          // 던진 파일이 표이면(표 파일이거나, 머리글로 어떤 표인지 알아볼 수 있으면) 표 가져오기로 받고, 글이면 기록으로 읽습니다.
          const table = attachment && parseTable(attachment.text), asTable = !!table && (p.attachment?.table === true || !!detectTable(table.headers).kind);
          // 0.24.0 논문 파일을 던지며 비교해 달라고 했으면(말에 '비교' 등) 논문과 우리 기록을 맞춰 봅니다. 논문은 60,000자까지 받습니다.
          const paperFile = !!attachment && !asTable && typeof p.message === 'string' && asksCompare(p.message, true) && !asksRelay(p.message);
          // 기록으로 읽는 글은 앞 20,000자만 씁니다(PDF는 브라우저가 60,000자까지 보냅니다).
          if (attachment && !asTable && !paperFile && attachment.text.length > 20000) { attachment = { ...attachment, text: attachment.text.slice(0, 20000), title: attachment.title.replace(/\s*\(앞 [\d,]+자\)$/, '') + ' (앞 20,000자)' }; if (attachKind && !attachKind.endsWith('앞부분')) attachKind += ' · 앞부분'; }
          // 객체를 지정해 말을 걸었으면(about) 그 객체의 기록이 답합니다. 의도를 고를 때는 객체 이름을 붙여서 보냅니다.
          // 0.14.0: 읽는 것은 모두 그 사람의 눈으로 걸러 낸 온톨로지(se.onto)에서 합니다.
          const aboutSaid = room.about || (typeof p.about === 'string' ? se.onto.entities.find(e => e.id === p.about && e.status !== 'rejected') : null);
          check(room.about || typeof p.about !== 'string' || aboutSaid, '볼 권한이 없거나 없는 객체입니다.', 403);
          // 후보 가운데 하나를 골라 다시 보낸 말이면(pick) 그 대상으로 읽습니다.
          // AI가 읽은 사실을 사람이 확인하고 보낸 것이면(fact) 그 사실을 그대로 씁니다. 종류와 수량은 다시 검사합니다.
          const fact = p.fact && typeof p.fact === 'object' && ['stock_out', 'stock_left', 'equip_down', 'equip_ok'].includes(p.fact.kind) ? { kind: p.fact.kind, quantity: p.fact.kind === 'stock_out' ? 0 : Number(p.fact.quantity), said: '', confirmed: true } : null;
          const pickEnt = typeof p.pick === 'string' && !attachment ? view(se.onto).byId.get(p.pick) : null;
          const picked = !pickEnt ? null : fact && (fact.kind.startsWith('stock') ? pickEnt.type === 'lot' && fact.quantity >= 0 : INSTRUMENT_TYPES.includes(pickEnt.type)) ? { fact, target: fact.kind.startsWith('stock') ? 'stock' : 'equipment', options: [pickEnt], spent: [], reagents: [] } : readCapture(message, view(se.onto), p.pick);
          // 후보에서 고른 것이 사실 보고가 아니면(질문이면) 그 대상에게 말을 건 것으로 봅니다.
          const aboutEnt = aboutSaid || (pickEnt && !picked ? pickEnt : null);
          // 권한 밖을 물었으면 지어내지도 "기록에 없다"고 하지도 않고, 볼 권한이 없다고 답합니다.
          const closed = !attachment && !pickEnt && !aboutEnt ? deniedBy(message, onto(w), se) : null;
          if (closed) {
            // Bot의 설정 때문에만 안 보이는 것이면 그렇게 말합니다.
            const mine = se.narrowed && !deniedBy(message, onto(w), sc);
            const r = store.update(wid, current => { const s2 = scopeOf(current, user); pushChat(current, keyOf(current), msg('user', message, { intent: 'denied' }), mine ? msg('agent', '이 Bot은 설정에서 ' + closed.map(a => AREA_LABEL[a]).join(', ') + ' 영역을 보지 않게 되어 있어요. 설정을 바꾸거나 다른 Bot에게 물어봐 주세요.', { intent: 'denied', router: 'rule', speaker: speakerOf(bot, s2.person.id) }) : deniedReply(s2.ws, closed)); });
            return json(res, 200, viewOf(r.workspace, user));
          }
          let routed;
          if (attachment) routed = { intent: asTable ? 'import' : paperFile ? 'compare' : 'record', router: 'rule' };
          else if (picked) routed = { intent: 'capture', capture: picked, router: fact ? 'confirmed' : 'rule' };
          else if (inCustom) { const first = routeByRules(message, se.onto); routed = ['capture', 'record', 'add', 'sample_table', 'compare'].includes(first.intent) ? { ...first, router: 'rule' } : { intent: 'talk', router: 'bot' }; }
          // 0.24.0 논문과 우리 기록의 조건 비교(PMID · PMCID · DOI · 제목, 또는 '논문'과 '비교'가 함께 나온 말).
          else if (!room.channel && asksCompare(message) && !asksRelay(message)) routed = { intent: 'compare', router: 'rule' };
          // 2026-12-22 Project multi-month phase rule handler
          else if (!room.channel && !asksRelay(message)) {
            const ph = readPhase(message, view(se.onto), phasesView(w, se), dayOf(onto(w)));
            if (ph) routed = { ...ph, router: 'rule' };
            else if (analysisOn() && se.see.data !== 'none' && !(cfg.off || []).includes('analysis') && cfg.mode !== 'read' && ASKS_ANALYSIS.test(message)) routed = { intent: 'talk', router: 'rule' };
            else routed = await route(aboutEnt ? message + ' (' + aboutEnt.name + ')' : message, se.onto, aiOnce());
          }
          else routed = await route(aboutEnt ? message + ' (' + aboutEnt.name + ')' : message, se.onto, aiOnce());

          // 판정 모델만 비교라고 본 말(논문을 가리키지 않은 말)은 이야기로 답합니다.
          if (routed.intent === 'compare' && !attachment && !asksCompare(message)) routed = { intent: 'talk', router: routed.router };
          if (aboutEnt && !attachment && !['capture', 'talk', 'add', 'relay', 'compare', 'phase', ...DAILY].includes(routed.intent)) routed = withAbout(routed, aboutEnt, message);
          // 0.20.0 다른 사람의 개인 Bot 방에서 받을 사람 없이 전해 달라고 하면 그 사람에게 전합니다("내일 랩미팅 10시라고 전해 줘").
          const owner = room.about?.type === 'person' ? room.about : null;
          if (owner && !attachment && !picked && tellsHere(message)) routed = { intent: 'relay', router: 'rule' };
          if (routed.intent === 'sample_table') { attachment = { ...SAMPLE_TABLE }; routed = { intent: 'import', router: 'rule' }; }
          // 시약 Bot의 방에서 대상 없이 재고를 물으면 그 묶음의 재고로 답합니다.
          if (room.group && routed.intent === 'stock' && !routed.reagents?.length && !routed.group) routed = { ...routed, group: room.group };
          // '실행 전에 확인'으로 둔 Bot에서는 규칙이 분명히 알아본 사실도 한 번 확인받습니다.
          if (routed.intent === 'capture' && cfg.mode === 'ask' && routed.router === 'rule') routed = { ...routed, router: 'ask' };
          const userMsg = msg('user', picked ? picked.options[0].name : pasted ? pasted.title : message, { intent: routed.intent, about: aboutEnt ? { id: aboutEnt.id, name: aboutEnt.name, type: aboutEnt.type } : undefined, attachment: attachment ? { title: attachment.title, chars: attachment.text.length, ...(attachKind ? { kind: attachKind } : {}) } : undefined });
          const done = r => { bots.countUse(sc.chatKey, bot.id, { n: 1 }); return r; };
          if (cfg.mode === 'read' && ['capture', 'record', 'structure', 'add', 'import'].includes(routed.intent)) {
            const r = store.update(wid, current => pushChat(current, keyOf(current), userMsg, msg('agent', '이 Bot은 보기만 하도록 설정돼 있어요. 반영하지 않았어요.', { intent: 'denied', router: 'rule', speaker: speakerOf(bot, sc.person.id) })));
            return json(res, 200, viewOf(r.workspace, user));
          }
          // AI 없이: 말에 이름이 나온 사람에게 한 말 그대로 전합니다.
          const plainRelay = why => {
            const named = full.nodes.filter(n => n.type === 'person' && n.id !== sc.person.id && new RegExp(n.name + '\\s*(님|씨)?\\s*(에게|한테|께)').test(message)).slice(0, 5), to = named.length ? named : owner ? [owner] : [];
            return store.light(wid, current => {
              const s2 = scopeOf(current, user);
              if (!to.length) return pushChat(current, keyOf(current), userMsg, reply(s2.ws, '', { ...routed, intent: 'relay' }, message, dayOf(onto(current))));
              const made = to.map(p2 => addRelay(current, s2, { to: p2.id, text: message, about: aboutEnt ? [aboutEnt.id] : [] }));
              pushChat(current, keyOf(current), userMsg, ...made.map((x, i) => msg('agent', (i ? nim(x.to.name) + '에게도 전했어요.' : nim(x.to.name) + '에게 하신 말 그대로 전했어요. 아직 보지 않았어요.') + (why && !i ? '\n(' + why + ')' : ''), { intent: 'relay', router: 'rule', speaker: speakerOf(bot, sc.person.id), card: { kind: 'relay', id: x.id } })));
            });
          };
          if (routed.intent === 'relay' && !models(aiOnce()).claudeKey) return json(res, 200, viewOf(plainRelay().workspace, user));
          if (routed.intent === 'compare') {
            // 0.24.0 논문 · 실험 기록 조건 비교: 논문(Europe PMC 공개 전문 또는 첨부 파일)의 Methods와 우리 프로토콜 기록을 맞춰 봅니다. 기록은 바꾸지 않습니다.
            const say = (text, extra = {}) => store.light(wid, current => { pushChat(current, keyOf(current), userMsg, msg('agent', text, { intent: 'compare', router: 'rule', speaker: speakerOf(bot, sc.person.id), ...extra })); });
            if (!models(aiOnce()).claudeKey) return json(res, 200, viewOf(say('지금은 AI를 쓸 수 없어 논문과 기록을 비교하지 못해요. 잠시 뒤 다시 해 주세요.').workspace, user));
            check(!busy.has(user.id), '앞선 답이 끝난 뒤 다시 보내 주세요.', 429); limit({ id: user.id + ':compare' }, 12);
            busy.add(user.id);
            let made;
            // 프로토콜에게 건 말이면(그 객체의 방 · 지정) 그 프로토콜과 맞춰 봅니다.
            const toProto = aboutEnt && ['protocol', 'protocol_version'].includes(aboutEnt.type) ? ' (' + aboutEnt.name + ')' : '';
            try { made = await compareTurn({ message: (attachment ? (p.message || '') : message) + toProto, attachment: paperFile ? attachment : null, onto: se.onto, ai: aiOnce(), today: dayOf(onto(w)) }); }
            catch (e) { if (!(e instanceof ApiError)) console.error('compare', e); made = { text: e instanceof ApiError ? e.message : '논문과 기록을 비교하지 못했어요. 잠시 뒤 다시 해 주세요.' }; }
            finally { busy.delete(user.id); }
            const r = say(made.text, made.compare ? { router: made.compare.model, card: { kind: 'compare', compare: made.compare } } : {});
            return json(res, 200, done(viewOf(r.workspace, user)));
          }
          if (routed.intent === 'talk' || routed.intent === 'relay' || (room.channel && !attachment && !picked && !['capture', 'record', 'structure', 'add', 'import', 'sample_table'].includes(routed.intent))) {
            check(!busy.has(user.id), '앞선 답이 끝난 뒤 다시 보내 주세요.', 429); limit({ id: user.id + ':talk' }, 40);
            busy.add(user.id);
            const kit = id => ({ cfg: roster.config[id] || {}, memory: bots.memories(sc.chatKey, id), files: bots.files(sc.chatKey, id).map(f => f.name), readFile: n => bots.readFile(sc.chatKey, id, n) });
            const turns = [];       // [답한 Bot, 설정, 답]
            try {
              // 전해 달라는 말인지: 규칙이나 판정 모델이 분명히 본 것만 바로 전합니다(그 밖에는 확인 카드).
              const mayTell = routed.intent === 'relay' || asksRelay(message);
              const talkAs = async (b, history, text, first) => {
                const c = roster.config[b.id] || {}, k = kit(b.id), s1 = narrow(w, sc, c);
                const out = await talk({ lang: p.lang === 'en' ? 'en' : undefined, w, sc: s1, base: sc, today: dayOf(onto(w)), bot: b, roster, cfg: c, memory: k.memory, files: k.files, readFile: k.readFile, remember: c.off?.includes('memory') ? undefined : t => bots.addMemory(sc.chatKey, b.id, t, 'bot'), history, message: text, channel: room.channel ? { name: room.channel.name, members } : undefined, ai: aiOnce(), spend, kit, mayTell: mayTell && first, brief: owner && b.id === owner.id ? '- 이 방은 ' + nim(owner.name) + '의 개인 Bot 방입니다. 받을 사람을 말하지 않고 전해 달라고 하면 ' + nim(owner.name) + '에게 전하십시오.' : b.id === 'setup' ? setupBrief(w, sc, access.memberId) : b.id === 'onto' ? ontoBrief(s1) : undefined,
                  // 채널에서는 장비 · 서버 · 방 Bot마다 자기가 맡은 기록을 미리 폅니다.
                  about: aboutEnt || (room.channel && b.target ? s1.onto.entities.find(e => e.id === b.target) : undefined) });
                turns.push([b, c, out]); return out;
              };
              const past = historyOf(w.chats?.[keyOf(w)], !!room.channel);
              if (!room.channel) {
                const out = await talkAs(bot, past, message, true);
                // Sonnet이 답하지 못하면(크레딧 · 붐빔) 전하는 말은 그대로 전하고, 그 밖에는 규칙과 정해진 계산으로 답합니다.
                if (out.failed && !(out.relays || []).length && !inCustom && cfg.backup !== 'ask') {
                  if (routed.intent === 'relay' || asksRelay(message)) return json(res, 200, viewOf(plainRelay(out.failed).workspace, user));
                  let plain = await route(aboutEnt ? message + ' (' + aboutEnt.name + ')' : message, se.onto, { apiKey: '' });
                  if (aboutEnt && !['capture', 'talk', 'add', 'relay'].includes(plain.intent)) plain = withAbout(plain, aboutEnt, message);
                  if (!['talk', 'relay', 'capture', 'record', 'structure', 'add', 'import', 'sample_table', 'onboarding', 'compare'].includes(plain.intent)) {
                    const r = store.update(wid, current => {
                      const a = auth.permission(current, user), s2 = narrow(current, scopeFor(current, a.memberId, a.role), cfg), m = reply(s2.ws, a.memberId, { ...plain, router: 'rule' }, message, dayOf(onto(current)));
                      pushChat(current, keyOf(current), userMsg, { ...m, text: '지금은 AI가 답하지 못해 정해진 계산으로 답해요(' + out.failed + ').\n' + m.text });
                    });
                    return json(res, 200, viewOf(r.workspace, user));
                  }
                }
              }
              else {
                // 채널: 부른 Bot이 차례로, 부르지 않았으면 알맞은 Bot이 답하고, 앞의 Bot이 @로 부르거나 보탤 것이 있는 Bot이 이어서 말합니다(네 번까지).
                const called = members.filter(m => message.includes('@' + m.name)).sort((x, y) => message.indexOf('@' + x.name) - message.indexOf('@' + y.name)), queue = called.length ? [...called] : [bot], spoke = [];
                const everyone = /모두|다들|다 같이|각자|함께|상의|의논|회의|돌아가며/.test(message);
                if (!called.length && everyone) for (const m of members) if (!queue.includes(m)) queue.push(m);
                while (queue.length && turns.length < 4) {
                  const b = queue.shift(), list = [...past, { role: 'user', content: message }, ...turns.filter(t => !t[2].failed).map(t => ({ role: 'assistant', content: '[' + t[0].name + '] ' + t[2].text }))];
                  const out = turns.length ? await talkAs(b, list, '(단체방의 사람이 위의 말을 했고, 앞의 Bot이 답했습니다. 이제 당신 차례입니다. 앞의 답에 빠진 것이나 다르게 보는 것만 보태십시오. 보탤 것이 없으면 "보탤 것 없음"이라고만 쓰십시오.)', false) : await talkAs(b, past, message + (queue.length ? '\n\n(단체방의 다른 Bot도 차례로 답합니다. 당신이 맡은 것만 말하고, 다른 Bot의 몫은 말하지 마십시오.)' : ''), true);
                  spoke.push(b.id);
                  if (out.failed) break;
                  for (const m of members) if (out.text.includes('@' + m.name) && !spoke.includes(m.id) && !queue.includes(m)) queue.push(m);
                  if (!queue.length && turns.length === 1 && !called.length) {
                    const rest = members.filter(m => !spoke.includes(m.id)), j = null;
                    const best = rest.map((m, i) => [m, jevNoul(j, 'q' + i) || 0]).sort((x, y) => y[1] - x[1])[0];
                    if (best && best[1] > 0.6) queue.push(best[0]);
                  }
                }
                // '보탤 것 없음'이라고만 한 차례는 보이지 않습니다.
                for (let i = turns.length - 1; i > 0; i--) if (/^\W*보탤 것(이)? 없/.test(turns[i][2].text || '')) turns.splice(i, 1);
              }
            } finally { busy.delete(user.id); }
            const r = store.light(wid, current => {
              // 0.21.0 채널에서만 Bot끼리 나눈 말을 그 자리에 보입니다. 1:1 방에서 넘긴 말과 그 답은 넘겨받은 Bot의 방에 남깁니다.
              const s2 = scopeOf(current, user), key = keyOf(current), out = [], inline = !!room.channel;
              for (const [b, c, o2] of turns) {
                const made = (o2.relays || []).map(x => addRelay(current, s2, x));
                out.push(...talkMessages(o2, b, sc.person.id, message, c, made.map(x => x.id), { inline }));
                if (!inline) for (const x of o2.exchanges || []) if (x.relay === undefined) { const rk = roomKey(s2.chatKey, x.to.id === s2.person.id ? 'me' : x.to.id); if (rk !== key) pushChat(current, rk, ...handedMessages(x, sc.person.id, o2.model)); }
                // 그 사람의 개인 Bot 방에도 전한 말을 남깁니다(방을 열면 무엇을 전했는지 보입니다).
                for (const x of made) { const rk = roomKey(s2.chatKey, x.to.id); if (rk !== key && s2.visible.has(x.to.id)) pushChat(current, rk, msg('agent', x.text, { intent: 'bots', speaker: speakerOf(b, sc.person.id), to: x.to.name + ' 개인 Bot' }), msg('agent', x.reply || '받았어요.', { intent: 'bots', speaker: { kind: 'bot', bot: 'aide', id: x.to.id, name: x.to.name + ' 개인 Bot', target: x.to.id }, to: b.name, card: { kind: 'relay', id: x.id } })); }
              }
              pushChat(current, key, userMsg, ...out);
            });
            for (const [b, , o2] of turns) bots.countUse(sc.chatKey, b.id, { in: o2.usage?.in, out: o2.usage?.out });
            return json(res, 200, viewOf(r.workspace, user));
          }
          if (routed.intent === 'import') {
            // 표 가져오기: 표를 자료로 남기고 열 대응을 제안합니다. 아직 아무것도 바꾸지 않습니다.
            check(access.role !== 'viewer', '열람 권한으로는 자료를 넣을 수 없습니다.', 403);
            // 어떤 표인지 알아봤으면 그 영역을 바꿀 수 있는 사람인지 봅니다(가리지 못한 표는 넣을 때 다시 확인합니다).
            const kind = detectTable(parseTable(attachment.text).headers).kind;
            if (kind && se.see[IMPORT_AREA[kind]] !== 'edit') {
              const r = store.update(wid, current => { const s2 = scopeOf(current, user); pushChat(current, keyOf(current), userMsg, msg('agent', AREA_LABEL[IMPORT_AREA[kind]] + ' 표는 그 영역을 바꿀 수 있는 사람만 넣을 수 있어요. 넣지 않았어요.', { intent: 'denied', speaker: { kind: 'agent', id: 'onto' } })); });
              return json(res, 200, viewOf(r.workspace, user));
            }
            const r = store.update(wid, current => { const a = auth.permission(current, user, true), imp = proposeImport(current, a.memberId, attachment.title, attachment.text); pushChat(current, keyOf(current), userMsg, importOffer(current, imp)); });
            return json(res, 201, viewOf(r.workspace, user));
          }
          if (routed.intent === 'capture') {
            // 그냥 던지기: 말로 알린 사실을 바로 반영합니다. 저장된 최신 상태에서 대상을 다시 찾아, 그사이 바뀐 값 위에 덮어쓰지 않게 합니다.
            const r = store.update(wid, current => {
              const a = auth.permission(current, user), s2 = narrow(current, scopeFor(current, a.memberId, a.role), cfg), g = view(s2.onto), bind = list => (list || []).map(e => g.byId.get(e.id)).filter(Boolean), c = routed.capture;
              const cap = { ...c, router: routed.router, options: bind(c.options), spent: bind(c.spent), reagents: bind(c.reagents) };
              // 바꾸는 일은 원본에 하되, 그 영역을 바꿀 수 있는지 한 번 더 확인합니다.
              const apply = (type, payload) => { guard(current, s2, type, payload); return ontologyAction(current, a.memberId, type, payload, a.role, writers(current)); };
              pushChat(current, keyOf(current), userMsg, ...captureTurn(s2.ws, a.role, cap, message, dayOf(onto(current)), apply));
            });
            return json(res, 200, viewOf(r.workspace, user));
          }
          if (routed.intent === 'record' || routed.intent === 'structure' || routed.intent === 'add') {
            // 자료를 읽는 일은 편집 권한이 필요합니다. AI 호출은 트랜잭션 밖에서 합니다.
            check(access.role !== 'viewer', '열람 권한으로는 자료를 넣을 수 없습니다.', 403);
            // 기록을 남기고 구조화하는 일은 실험 영역을 바꿀 수 있는 사람이 합니다.
            if (se.see.experiment !== 'edit') {
              const r = store.update(wid, current => { const s2 = scopeOf(current, user); pushChat(current, keyOf(current), userMsg, msg('agent', '실험 기록은 실험 영역을 바꿀 수 있는 사람만 남길 수 있어요. 저장하지 않았어요.', { intent: 'denied', speaker: speakerFor('record') })); });
              return json(res, 200, viewOf(r.workspace, user));
            }
            let docId;
            if (routed.intent !== 'structure') {
              const text = attachment ? attachment.text : message.replace(/^(기록|메모)\s*[:：]\s*/, '');
              const token = text.match(/\b[A-Z]-\d{2,4}\b/)?.[0];
              const title = attachment ? attachment.title : (routed.intent === 'add' ? '말로 추가' : '대화 기록') + (token ? ' · ' + token : '') + ' · ' + dayOf(onto(w));
              const r0 = store.update(wid, current => ontologyAction(current, auth.permission(current, user, true).memberId, 'doc.add', { title, text }, auth.permission(current, user, true).role));
              docId = r0.result;
            } else {
              const docs = se.onto.documents.filter(d => !d.structured), q = message.toLowerCase();
              const doc = docs.find(d => q.includes(d.title.toLowerCase()) || (d.title.match(/\b[A-Z]-\d{2,4}\b/)?.[0] && q.includes(d.title.match(/\b[A-Z]-\d{2,4}\b/)[0].toLowerCase()))) || docs[0];
              if (!doc) { const r = store.update(wid, current => pushChat(current, keyOf(current), userMsg, msg('agent', '정리할 자료가 없어요. 새 자료를 첨부해 주세요.', { intent: 'structure' }))); return json(res, 200, viewOf(r.workspace, user)); }
              docId = doc.id;
            }
            const fresh = store.load(wid), doc = onto(fresh).documents.find(d => d.id === docId);
            check(!busy.has(user.id), '앞선 구조화가 끝난 뒤 다시 시도해 주세요.', 429); limit(user);
            busy.add(user.id);
            let result;
            try { result = await extract(doc.text, knownFor(doc.text, view(onto(fresh), { includeProposed: true }).nodes), aiOnce()); } finally { busy.delete(user.id); }
            const r = store.update(wid, current => {
              const a = auth.permission(current, user, true), exId = saveExtraction(current, a.memberId, doc.id, doc.version, result), ex = onto(current).extractions.find(x => x.id === exId);
              const n = ex.created.entities + ex.created.relations, doubt = Object.keys(ex.doubt || {}).length, text = (n ? '읽었어요. 새로 찾은 ' + n + '건을 확인해 주세요.' + (doubt ? ' 근거 기록과 다를 수 있는 ' + doubt + '건은 다시 볼 것으로 표시했어요.' : '') : '읽었어요. 새로 찾은 것은 없어요.') + (ex.injection ? ' 이 글에는 AI에게 시키는 말처럼 보이는 문장이 있어요. 따르지 않았지만 어디서 온 글인지 봐 주세요.' : '');
              pushChat(current, keyOf(current), userMsg, msg('agent', text, { intent: routed.intent, router: result.model, speaker: speakerFor(routed.intent), card: ex.created.entities + ex.created.relations ? { kind: 'review', extractionId: exId } : undefined }));
              return exId;
            });
            return json(res, 201, viewOf(r.workspace, user));
          }
          if (routed.intent === 'phase') {
            if (cfg.mode === 'read' && routed.op !== 'list') {
              const r = store.light(wid, current => pushChat(current, keyOf(current), userMsg, msg('agent', 'This Bot is set to read-only mode. No changes were applied.', { intent: 'denied', router: 'rule', speaker: speakerOf(bot, sc.person.id) })));
              return json(res, 200, viewOf(r.workspace, user));
            }
            const r = store.light(wid, current => {
              const a = auth.permission(current, user), s2 = narrow(current, scopeFor(current, a.memberId, a.role), cfg);
              const out = phaseTurn(current, s2, a.memberId, routed, dayOf(onto(current)));
              pushChat(current, keyOf(current), userMsg, msg('agent', out.text, { intent: 'phase', router: 'rule', speaker: speakerOf(bot, s2.person.id), ...(out.suggestions ? { suggestions: out.suggestions } : {}) }));
            });
            return json(res, 200, done(viewOf(r.workspace, user)));
          }
          const r = store.light(wid, current => { const a = auth.permission(current, user), s2 = narrow(current, scopeFor(current, a.memberId, a.role), cfg), before = stepBefore(current, user); if (routed.intent === 'presence' && routed.set) { presenceAction(current, s2, a.memberId, 'presence.set', routed.set); s2.ws.presence = current.presence; } pushChat(current, keyOf(current), userMsg, reply(s2.ws, a.memberId, routed, message, dayOf(onto(current)))); if (before) nextStep(current, user, keyOf(current), before); });
          return json(res, 200, done(viewOf(r.workspace, user)));
        }
        if (parts[3] === 'ask' && req.method === 'POST') {
          const p = await body(req); limit(user, 60);
          return json(res, 200, await ask(sc.onto, p.question, live()));
        }
      }
      if (parts[0] === 'api') throw new ApiError('요청 경로를 찾을 수 없습니다.', 404);
      check(req.method === 'GET' || req.method === 'HEAD', '지원하지 않는 요청입니다.', 405);
      const dist = path.resolve(root, process.env.LABBING_DIST || 'dist'), rel = decodeURIComponent(url.pathname), file0 = path.resolve(dist, '.' + rel);
      check(file0 === dist || file0.startsWith(dist + path.sep), '잘못된 경로입니다.', 403);
      let file = file0, data;
      try { data = await readFile(file); } catch { if (path.extname(rel)) throw new ApiError('파일을 찾을 수 없습니다.', 404); file = path.join(dist, 'index.html'); try { data = await readFile(file); } catch { throw new ApiError('npm run build 후 실행해 주세요.', 503); } }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...(rel === '/labbing-bridge.mjs' ? { 'Content-Disposition': 'attachment; filename="labbing-bridge.mjs"' } : {}) }); res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (error instanceof ApiError) return json(res, error.status, { error: error.message });
      console.error('Labbing request failed:', error?.message);
      json(res, 500, { error: '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' });
    }
  });
  // 첫 손님이 기다리지 않게, 예시 연구실과 책임자의 첫 화면을 미리 한 번 만들어 둡니다(고침 15).
  const warm = () => { const w = auth.copyLab(), lead = personas(w).find(p => p.class === '교수'); if (!lead) return; const sc = scopeFor({ ...w, viewAs: { warm: lead.id } }, 'warm', 'owner'); view(sc.onto); stats(sc.onto); findIssues(sc.onto, dayOf(w.onto)); notebookNews(w, sc); ontoPart(sc.onto); };
  return { server, store, warm };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server, store, warm } = createApp(), port = Number(process.env.PORT || 4311);
  // 앞단(Cloud Run)이 쥐고 있는 연결을 서버가 먼저 끊지 않게 합니다(먼저 끊으면 그 순간의 요청이 실패합니다).
  server.keepAliveTimeout = 620_000; server.headersTimeout = 625_000;
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log('Labbing v' + VERSION + (PUBLIC ? ' · 공개 데모 모드' : '') + ' · http://127.0.0.1:' + port));
  if (PUBLIC) setTimeout(() => { try { warm(); } catch (e) { console.error('미리 만들기', e.message); } }, 50);
  const stop = () => server.close(() => { store.close(); process.exit(0); });
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
