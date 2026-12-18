// 도면 → 배치 초안의 계획기(0.17.0). 서버(적용)와 화면(미리보기)이 같은 것을 씁니다.
// 입력: AI가 읽은 결과(reading, m 단위) · 이 연구실의 객체(볼 수 있는 것) · 지금 배치 · 사람이 고른 값(choices)
// 출력: 묶음(① 그대로 · ② 확인할 것 · ③ 도면에 없는 것), 새 배치(칸 단위), 새로 만들 객체 · 위치가 바뀌는 장비 · 보관할 것.
// 같은 입력이면 언제나 같은 결과입니다(서버는 적용할 때 최신 온톨로지로 다시 계산합니다).
//
// ── 1칸 = 1.2 m(CELL_M) ─────────────────────────────────────────────────────
// - 처음 배치(PLAN)의 방은 대부분 6 × 4칸, 연구원실 12 × 6칸입니다. 1.2 m면 7.2 × 4.8 m · 14.4 × 7.2 m로 실제 실험실 한 칸(모듈)과 책상 15개 사무실 크기에 맞습니다.
// - 기본 배치는 장비 줄 사이에 한 칸을 통로로 비웁니다. 실험실 통로는 보통 1.2–1.5 m라 한 칸 1.2 m가 통로 폭과 같습니다.
// - 장비 하나가 한 칸입니다. 장비의 바닥 크기는 0.6 m(세포 계수기) ~ 1.8 m(세포 분리기)라 1.2 m가 그 가운데입니다.
// - 방 한 변 3~14칸은 3.6~16.8 m로, 작은 사무실부터 큰 공동 실험실까지 들어갑니다(넘치면 줄이거나 늘리고 알려 줍니다).
//
// ── 판에 옮기는 방법 ─────────────────────────────────────────────────────────
// 0.17.0부터 판의 방은 도면처럼 벽을 나눠 붙어 섭니다(lab-layout.mjs의 GAP = 0). 그래서 도면의 모양을 그대로 칸으로 옮깁니다.
// 1) 방의 네 변을 각각 가까운 칸으로 반올림합니다(변을 반올림하므로 맞닿은 방은 맞닿은 채로 남고 겹치지 않습니다). 3칸보다 작거나 14칸보다 크면 맞춥니다.
// 2) 그래도 겹치는 방(도면에서 겹쳤거나, 3칸으로 늘린 작은 방)은 가로 · 세로로 밀어 겹치지 않게 하고(뒤의 방도 같은 만큼 함께 밀어 사이는 그대로),
//    '겹쳐서 옮긴 것'으로 묻습니다. GAP이 있는 판이라면 같은 계산이 방 사이를 GAP만큼 벌립니다.
// 3) 복도는 도면에서 읽은 복도를 같은 원점 · 같은 반올림으로 옮깁니다. 읽은 복도가 없으면 방 줄 사이의 빈 띠(두 칸 이상)에 양쪽 줄이 함께 걸치는 폭만큼 둡니다.
import { ROOM_MIN, ROOM_MAX, GAP, ROOM_KINDS, ITEMS, SHAPES, LAYOUT_V, spanOf, roomsClash, freeRoomSpot, guessKind } from './lab-layout.mjs';
import { PLACED_TYPES } from './schema.mjs';

export const CELL_M = 1.2;
const clampSide = n => Math.min(ROOM_MAX, Math.max(ROOM_MIN, n));
export const mToCells = m => Math.round(m / CELL_M + 1e-9);

// ── 이름 · 호실 ───────────────────────────────────────────────────────────
export const norm = s => String(s ?? '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
export const plainName = n => String(n ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
// 호실: 영문자 한두 개 + 숫자 2–4자리(B112, B-305, R12A). '1층' 같은 글자는 호실이 아닙니다.
export const codeIn = s => (String(s ?? '').match(/(?:^|[^A-Za-z0-9])([A-Za-z]{1,2})-?(\d{2,4}[A-Za-z]?)(?![0-9])/) || []).slice(1, 3).join('').toUpperCase();
const codeOfEntity = e => codeIn(e.name.match(/\(([^)]*)\)\s*$/)?.[1] || '');
// 두 이름이 얼마나 비슷한지(글자 두 개씩 묶은 조각의 겹침, 0–1).
export function similarity(a, b) {
  const A = norm(a), B = norm(b);
  if (!A || !B) return 0;
  if (A === B) return 1;
  const grams = t => { const out = new Map(); for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) || 0) + 1); return out; };
  const ga = grams(A), gb = grams(B); let n = 0, total = 0;
  for (const [g, k] of ga) { n += Math.min(k, gb.get(g) || 0); total += k; }
  for (const k of gb.values()) total += k;
  return total ? 2 * n / total : 0;
}
// 도면의 방 하나와 연구실의 방 객체가 같은 방일 가능성. 호실이 같으면 가장 강하고, 호실이 서로 다르면 같은 방으로 보지 않습니다.
// 호실은 같은데 이름이 전혀 다르면(AI가 호실을 잘못 붙인 경우 등) 확실하다고 보지 않습니다.
export function roomScore(read, e) {
  const ce = codeOfEntity(e), pe = plainName(e.name), sim = read.name ? similarity(read.name, pe) : 0;
  if (read.code && ce && read.code === ce) return read.name && sim < 0.3 ? 0.75 : 1 + sim * 0.05;
  if (read.code && ce) return sim === 1 ? 0.7 : 0;                             // 이름은 같은데 호실이 다르면 묻습니다
  if (!read.name) return 0;
  if (sim === 1) return 0.98;
  return sim >= 0.5 ? sim * 0.85 : 0;
}
// 계단 · 화장실 같은 건물 공용 공간은 연구실 방으로 넣지 않습니다.
const SERVICE = /화장실|계단|엘리베이터|승강기|샤프트|덕트|로비|탕비|^EV$|^EPS$|^TPS$|^PS$|toilet|restroom|stair|elevator|lift|shaft|lobby/i;

// ── 장비 종류 ─────────────────────────────────────────────────────────────
// 도면의 글자(BSC · -80 · FACS …)와 연구실 장비의 이름을 같은 '종류'로 묶습니다. 순서가 중요합니다(앞의 것이 먼저 맞습니다).
// sprite는 목록에 없는 장비를 새로 들일 때 쓰는 그림입니다(lab-layout.mjs의 SHAPES).
export const KINDS = [
  ['workstation', /workstation|워크스테이션|\bws-?\d/i, 'e30'],
  ['server', /server|서버|\brack\b|랙|\bcpu\d*|\bgpu\d*|\bnas\d*|login\d*|\bsvc\d*|\bdgx\b|스토리지|storage/i, 'server'],
  ['bsc', /\bbsc\b|biosafety|bio-?safety|생물\s*안전|안전\s*작업대|클린\s*벤치|clean\s*bench/i, 'e27'],
  ['co2', /co2|co₂|인큐베이터|incubator/i, 'e26'],
  ['ult', /-\s?80|−\s?80|\bult\b|deep\s*freez|초저온|냉동고|freezer/i, 'e28'],
  ['counter', /countess|cell\s*count|세포\s*계수/i, 'e21'],
  ['dissoc', /gentle\s*macs|dissociat|조직\s*분쇄/i, 'e20'],
  ['flow', /facs|flow\s*cyto|cytomet|aurora|fortessa|유세포|sorter|세포\s*분리/i, 'e03'],
  ['qpcr', /qpcr|real[-\s]?time|quantstudio|실시간/i, 'e10'],
  ['pcr', /\bpcr\b|thermal\s*cycler|\bt100\b|써멀/i, 'e19'],
  ['reader', /plate\s*reader|synergy|플레이트/i, 'e11'],
  ['multiplex', /luminex|multiplex|멀티플렉스/i, 'e12'],
  ['electro', /tapestation|bioanalyzer|전기영동/i, 'e16'],
  ['spectro', /nanodrop|spectrophotometer|분광/i, 'e17'],
  ['tenx', /\b10x\b|chromium|단일세포/i, 'e04'],
  ['cryostat', /cryostat|cm\s?1950|크라이오/i, 'e14'],
  ['microtome', /microtome|rm\s?2255|마이크로톰/i, 'e15'],
  ['stereo', /stereo|m205|실체/i, 'm_stereo'],
  ['confocal', /confocal|\bsp8\b|\blsm\b|airyscan|공초점/i, 'e07'],
  ['scanner', /axioscan|slide\s*scan|슬라이드\s*스캐너/i, 'e08'],
  ['widefield', /thunder|widefield|광시야|inverted|도립/i, 'm_inverted'],
  ['multiphoton', /fvmpe|two-?photon|multiphoton|이광자/i, 'm_box'],
  ['lightsheet', /light-?sheet|광시트/i, 'm_box'],
  ['boximager', /keyence|bz-?x|일체형/i, 'm_box'],
  ['gel', /chemidoc|gel\s*doc|겔\s*이미저/i, 'e18'],
  ['spatial', /xenium|공간\s*분석/i, 'e05'],
  ['phenocycler', /phenocycler|다중\s*이미징/i, 'e09'],
  ['proteomics', /olink|단백질\s*분석/i, 'e13'],
  ['sequencer', /novaseq|nextseq|miseq|sequencer|시퀀서/i, 'e06'],
  ['uv', /\buv\b|waldmann|자외선/i, 'e25'],
  ['skin', /tewameter|피부\s*측정/i, 'e22'],
  ['thickness', /mitutoyo|caliper|두께/i, 'e23'],
  ['camera', /camera|카메라|bh-?\d/i, 'e24'],
  ['microscope', /microscope|현미경/i, 'microscope']
];
const KIND_SPRITE = Object.fromEntries(KINDS.map(([k, , s]) => [k, s]));
export const kindOfText = text => KINDS.find(([, re]) => re.test(String(text ?? '')))?.[0] || '';
export function kindOfEntity(e) {
  const k = kindOfText(e.name + ' ' + (e.attrs?.kind || ''));
  if (k) return k;
  const bySprite = KINDS.find(([, , s]) => s === e.attrs?.sprite)?.[0];
  return bySprite || (e.type === 'server' ? 'server' : e.type === 'microscope' ? 'microscope' : '');
}
// 종류를 가리킬 뿐 어느 장비인지는 알려 주지 않는 낱말입니다(이것만으로는 이름이 맞았다고 보지 않습니다).
const GENERIC = new Set(['facs', 'flow', 'bsc', 'pcr', 'qpcr', 'inc', 'ref', 'hood', 'sink', 'rack', 'server', 'freezer', 'incubator', 'microscope', 'confocal', 'cabinet', 'bench', 'desk', 'table', 'shelf', 'ln2', 'cab', 'equip', 'unit', 'imager', 'analyzer', 'leica', 'zeiss', 'olympus', 'biotek', 'cytek', 'thermo', 'scope', 'camera', 'reader', 'sorter', '현미경', '냉동고', '인큐베이터', '장비', '기기', '작업대', '측정기', '카메라', '서버']);
const tokensOf = label => { const whole = norm(label), parts = String(label ?? '').toLowerCase().split(/[\s\-_/.,()·]+/).map(norm).filter(Boolean); return [...new Set([whole, ...parts])]; };
// 이름이 맞았는지: 도면 글자의 낱말(세 글자 이상, 종류 낱말이나 숫자만인 것은 빼고)이 장비 이름 안에 있으면 맞은 것으로 봅니다. 긴 낱말일수록 조금 더 높게.
export function nameScore(label, e) {
  const n = norm(e.name); let best = 0;
  for (const t of tokensOf(label)) if (t.length >= 3 && !GENERIC.has(t) && !/^\d+$/.test(t) && n.includes(t)) best = Math.max(best, 0.9 + Math.min(t.length, 10) / 100);
  return best;
}

// ── 가구 ─────────────────────────────────────────────────────────────────
const FURN = { bench: 'f_bench', sink: 'f_sink', hood: 'f_hood', fridge: 'f_fridge', cabinet: 'f_cabinet', desk: 'f_desk', table: 'f_table', board: 'f_board', cage: 'f_cage', shelf: 'f_shelf', ln2: 'f_ln2' };
// AI가 냉장고 · 싱크 같은 것을 '장비'로 돌려줄 때가 있습니다(실제 PDF 시험에서 냉장고 6개). 이 연구실의 모델에서 그것들은 가구라서,
// 장비 종류로 맞지 않는 글자가 가구 낱말이면 가구로 받습니다.
const FURN_WORDS = [['fridge', /냉장|refrigerator|fridge|4\s*°\s*c|\bref\b/i], ['sink', /싱크|개수대|sink/i], ['hood', /후드|fume|\bhood\b/i], ['ln2', /\bln2\b|액체\s*질소|liquid\s*nitrogen|dewar/i],
  ['cabinet', /시약장|캐비닛|cabinet/i], ['bench', /실험대|bench/i], ['desk', /책상|desk/i], ['table', /테이블|table/i], ['board', /화이트\s*보드|whiteboard/i], ['cage', /케이지|cage/i], ['shelf', /선반|shelf|shelving/i]];
export const furnitureOf = label => FURN_WORDS.find(([, re]) => re.test(String(label ?? '')))?.[0] || '';
const SPACE_KIND = { office: 'office', meeting: 'meeting', storage: 'storage', server: 'server', animal: 'animal', core: 'core' };

// ── 방 안의 칸 ───────────────────────────────────────────────────────────
function roomGrid(w, h) {
  const used = new Map(), seats = new Set(), people = new Set(), k = (x, y) => x + ',' + y;
  const inside = (x, y, sw, sh) => x >= 0 && y >= 0 && x + sw <= w && y + sh <= h;
  const free = (x, y, sw = 1, sh = 1, who = false) => {
    if (!inside(x, y, sw, sh)) return false;
    for (let dx = 0; dx < sw; dx++) for (let dy = 0; dy < sh; dy++) { const c = k(x + dx, y + dy); if (people.has(c) || (used.has(c) && !(who && seats.has(c)))) return false; }
    return true;
  };
  const take = (x, y, sw, sh, seat) => { for (let dx = 0; dx < sw; dx++) for (let dy = 0; dy < sh; dy++) { used.set(k(x + dx, y + dy), 1); if (seat) seats.add(k(x + dx, y + dy)); } };
  // 가장 가까운 빈자리(같은 줄을 먼저). 돌려주는 d는 옮긴 칸 수(체비셰프 거리)입니다.
  const near = (x, y, sw = 1, sh = 1, who = false) => {
    x = Math.min(Math.max(0, x), Math.max(0, w - sw)); y = Math.min(Math.max(0, y), Math.max(0, h - sh));
    for (let d = 0; d <= Math.max(w, h); d++) {
      const ring = [];
      for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === d) ring.push([x + dx, y + dy, Math.abs(dx) + Math.abs(dy) * 1.01]);
      ring.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
      for (const [cx, cy] of ring) if (free(cx, cy, sw, sh, who)) return [cx, cy, d];
    }
    return null;
  };
  return { free, take, near, sit: (x, y) => people.add(k(x, y)), seatAt: (x, y) => seats.has(k(x, y)) };
}

const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const distBox = (b, x, y) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
const live = e => e.status === 'confirmed';
const uniqueName = (base, taken) => { if (!taken.has(base)) return base; for (let n = 2; n < 99; n++) if (!taken.has(base + ' ' + n)) return base + ' ' + n; return base + ' ' + Date.now(); };
const nextLetter = (base, taken) => { for (const L of 'ABCDEFGHJKLMNPQRSTUVWXYZ') if (!taken.has(base + ' ' + L)) return base + ' ' + L; return uniqueName(base, taken); };

export const WHY = {
  many: '후보가 여럿이에요', unsure: '이름이 조금 달라요', noname: '이름을 못 읽은 방', new: '목록에 없는 방', unknown: '목록에 없는 장비',
  moved: '다른 방에 그려져 있어요', pushed: '겹쳐서 옮겼어요', taken: '다른 줄이 이 이름을 골랐어요'
};

/**
 * 초안을 계산합니다.
 * @param {any} reading  server/floorplan.mjs의 normalizeReading 결과(m 단위). kind가 room_photo이면 opts.room의 방 하나만 다시 놓습니다.
 * @param {any[]} entities 연구실의 객체(볼 수 있는 것)
 * @param {any} layout 지금 배치({ rooms, spots, items, halls?, seq? })
 * @param {Record<string, string>} [choices] 사람이 고른 값. 키는 줄 번호(r0 · s12 · m:<객체 id>), 값은 객체 id · 'new' · 'skip' · 'keep' · 'store'
 * @param {{ room?: string }} [opts]
 */
export function planDraft(reading, entities, layout, choices = {}, opts = {}) {
  const C = CELL_M, L0 = { rooms: {}, spots: {}, items: [], ...(layout || {}) };
  const ents = entities.filter(live), byId = new Map(ents.map(e => [e.id, e]));
  const roomEnts = ents.filter(e => e.type === 'room'), placed = ents.filter(e => PLACED_TYPES.includes(e.type));
  const photo = reading.kind === 'room_photo', photoRoom = photo ? opts.room : null;
  const pick = (key, allowed) => { const v = choices[key]; return typeof v === 'string' && allowed.includes(v) ? v : undefined; };
  const notes = [];

  // ── 읽은 방 · 기호를 줄로 ──
  let readRooms = reading.rooms || [], symbols = reading.symbols || [];
  if (photo) {
    const R = L0.rooms[photoRoom], e = byId.get(photoRoom);
    if (!R || !e) throw new Error('사진의 방을 찾을 수 없습니다.');
    const pw = reading.photo?.width_m || R.w * C, pd = reading.photo?.depth_m || R.h * C, kx = R.w * C / pw, ky = R.h * C / pd;
    readRooms = [{ key: 'r0', name: plainName(e.name), code: codeOfEntity(e), space: 'unknown', x: 0, y: 0, w: R.w * C, h: R.h * C, confidence: 1 }];
    symbols = (reading.photo?.items || []).map(it => ({ ...it, room: 'r0', x: it.x * kx, y: it.y * ky, w: it.w * kx, h: it.h * ky }));
  }
  const rows = readRooms.map(r => {
    const code = codeIn(r.code) || codeIn(r.name), name = plainName(String(r.name || '').replace(code ? new RegExp('\\(?' + code.replace(/(\D+)(\d)/, '$1-?$2') + '\\)?', 'i') : /$^/, '')).replace(/\s+/g, ' ').trim();
    return { key: r.key, kind: 'room', name, code, label: name || code || '이름 없는 방', m: { x: r.x, y: r.y, w: r.w, h: r.h }, space: r.space, service: !photo && (r.space === 'service' || SERVICE.test(name)) };
  });
  const service = rows.filter(r => r.service);
  if (service.length) notes.push('계단 · 화장실 같은 공용 공간 ' + service.length + '곳은 넣지 않았어요');
  const roomRows = rows.filter(r => !r.service);

  // ── 방 맞추기 ──
  for (const row of roomRows) row.cands = photo ? [[1, byId.get(photoRoom)]] : roomEnts.map(e => [roomScore(row, e), e]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]);
  // 확실한 것: 가장 높은 후보가 0.9 이상이고 둘째와 충분히 떨어져 있으며, 다른 줄도 같은 방을 확실하다고 하지 않을 때.
  const sureOf = row => { const [a, b] = row.cands; return a && a[0] >= 0.9 && (!b || b[0] < a[0] - 0.05) ? a[1].id : null; };
  const sureRoom = new Map();
  for (const row of roomRows) { const id = sureOf(row); if (id) sureRoom.set(id, sureRoom.has(id) ? null : row.key); }
  const roomTaken = new Map();
  for (const row of roomRows) { const id = sureOf(row); if (id && sureRoom.get(id) === row.key) { row.sure = id; row.target = id; roomTaken.set(id, row.key); } }
  for (const row of roomRows) {
    if (row.sure) { row.why = ''; row.options = []; continue; }
    const c = row.cands.filter(([, e]) => !roomTaken.has(e.id) || roomTaken.get(e.id) === row.key);
    row.why = !row.name && !c.length ? 'noname' : !c.length ? 'new' : c.length > 1 ? 'many' : c[0][0] >= 0.9 ? 'taken' : 'unsure';
  }
  // 사람이 고른 값을 먼저, 그다음 점수 순으로(한 방 객체는 한 줄에만).
  const roomPairs = [];
  for (const row of roomRows) if (!row.sure) for (const [s, e] of row.cands) if (!roomTaken.has(e.id)) roomPairs.push([s, row, e]);
  for (const row of roomRows) {
    if (row.sure) { const v = pick(row.key, ['skip']); if (v) { row.target = 'skip'; row.why = 'pushed'; roomTaken.delete(row.sure); } continue; }
    const v = pick(row.key, [...row.cands.map(([, e]) => e.id), 'new', 'skip']);
    if (v && (v === 'new' || v === 'skip' || !roomTaken.has(v))) { row.target = v; row.chosen = true; if (v !== 'new' && v !== 'skip') roomTaken.set(v, row.key); }
  }
  roomPairs.sort((a, b) => b[0] - a[0]);
  for (const [, row, e] of roomPairs) if (!row.target && !roomTaken.has(e.id)) { row.target = e.id; roomTaken.set(e.id, row.key); }
  for (const row of roomRows) if (!row.target) row.target = row.why === 'new' ? 'new' : 'skip';
  // 이름을 못 읽은 방은 아직 아무 줄과도 맞지 않은 방을 후보로 보여 줍니다.
  const unmatched = roomEnts.filter(e => !roomTaken.has(e.id));
  for (const row of roomRows) {
    if (row.sure && row.why !== 'pushed') continue;
    const cands = row.why === 'noname' ? unmatched.map(e => [0, e]) : row.cands.filter(([, e]) => !sureRoom.get(e.id) || sureRoom.get(e.id) === row.key);
    row.options = row.why === 'pushed' ? [{ v: row.sure, label: '옮긴 자리에 두기' }, { v: 'skip', label: '빼기' }]
      : [...cands.slice(0, 6).map(([, e]) => ({ v: e.id, label: e.name })), { v: 'new', label: '새 방으로 들이기' }, { v: 'skip', label: '빼기' }];
    if (row.why === 'noname' && row.target !== 'skip' && row.target !== 'new' && !row.chosen) row.target = 'skip';
  }

  // ── 장비 맞추기 ──
  const roomOfRow = new Map(roomRows.map(r => [r.key, r]));
  const placeRow = s => {
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
    return roomRows.find(r => inBox(r.m, cx, cy)) || roomRows.map(r => [distBox(r.m, cx, cy), r]).filter(([d]) => d <= 1).sort((a, b) => a[0] - b[0])[0]?.[1]
      || roomRows.find(r => s.room && ((r.name && norm(r.name) === norm(s.room)) || (r.code && r.code === codeIn(s.room)))) || null;
  };
  const roomName = row => row && row.target !== 'skip' && row.target !== 'new' ? byId.get(row.target)?.name : null;
  const eqRows = [], furn = [];
  let outside = 0;
  for (const s of symbols) {
    const room = placeRow(s);
    if (!room) { outside++; continue; }
    const asFurn = s.category === 'furniture' || (!kindOfText(s.label) && furnitureOf(s.label));
    if (asFurn) { const f = FURN[s.furniture] ? s.furniture : furnitureOf(s.label); if (FURN[f]) furn.push({ s: { ...s, furniture: f }, room }); continue; }
    eqRows.push({ key: s.key, kind: 'equip', label: s.label || '?', s, room, type: kindOfText(s.label) });
  }
  if (outside) notes.push('방 밖에 그려진 기호 ' + outside + '개는 넣지 않았어요');
  for (const r of eqRows) {
    // 종류가 같으면 0.6. '현미경'처럼 묶음 이름만 적혔으면 그 묶음(현미경 객체 모두)과 0.55로 맞춥니다.
    r.cands = placed.map(e => { const n = nameScore(r.label, e), k = n ? 0 : r.type && kindOfEntity(e) === r.type ? 0.6 : r.type === 'microscope' && e.type === 'microscope' ? 0.55 : 0; return [n || k ? (n || k) + (roomName(r.room) === e.attrs?.location ? 0.05 : 0) : 0, e, !!n]; }).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]);
  }
  // 확실한 것: 이름이 하나로 맞았거나, 종류로만 맞았는데 그 종류의 장비가 연구실에 하나뿐일 때.
  // 같은 종류의 기호가 여럿인데 장비가 하나뿐이면(-80 냉동고 둘, 기록은 하나) 기호끼리는 구별할 수 없으므로 같은 방 · 앞쪽 기호를 그 장비로 보고,
  // 나머지는 '목록에 없는 장비'로 묻습니다.
  const eqSureOf = r => { const [a, b] = r.cands; return a && a[2] && (!b || !b[2] || b[0] < a[0] - 0.02) ? a[1].id : a && !a[2] && r.cands.length === 1 ? a[1].id : null; };
  const eqTaken = new Map(), claim = new Map();
  for (const r of eqRows) { const id = eqSureOf(r); if (id) (claim.get(id) || claim.set(id, []).get(id)).push(r); }
  for (const [id, list] of claim) {
    const strong = list.filter(r => r.cands[0][2]);
    if (strong.length > 1) continue;                                            // 이름으로 둘이 같은 장비를 가리키면 사람에게 묻습니다
    const home = byId.get(id)?.attrs?.location, r = strong[0] || [...list].sort((a, b) => (roomName(b.room) === home) - (roomName(a.room) === home) || a.s.y - b.s.y || a.s.x - b.s.x)[0];
    r.sure = id; r.target = id; eqTaken.set(id, r.key);
  }
  // 후보 목록은 확실한 것만 빼고 정합니다(다른 줄에서 고른 값에 따라 바뀌지 않게). 고른 값은 그다음에 key 순서로 반영합니다.
  for (const r of eqRows) {
    if (r.sure) continue;
    const c = r.cands.filter(([, e]) => !eqTaken.has(e.id));
    r.why = c.length ? 'many' : 'unknown';
    r.options = [...c.slice(0, 6).map(([, e]) => ({ v: e.id, label: e.name, sub: e.attrs?.location || '' })), { v: 'new', label: '새로 들이기' }, { v: 'skip', label: '빼기' }];
  }
  for (const r of eqRows) {
    if (r.sure) continue;
    const v = pick(r.key, r.options.map(o => o.v));
    if (v && (v === 'new' || v === 'skip' || !eqTaken.has(v))) { r.target = v; r.chosen = true; if (v !== 'new' && v !== 'skip') eqTaken.set(v, r.key); }
  }
  const eqPairs = [];
  for (const r of eqRows) if (!r.target) for (const [s, e] of r.cands) eqPairs.push([s, r, e]);
  eqPairs.sort((a, b) => b[0] - a[0] || (a[1].s.y - b[1].s.y) || (a[1].s.x - b[1].s.x));
  for (const [, r, e] of eqPairs) if (!r.target && !eqTaken.has(e.id)) { r.target = e.id; eqTaken.set(e.id, r.key); }
  for (const r of eqRows) if (!r.target) r.target = KIND_SPRITE[r.type] ? 'new' : 'skip';
  // 다른 방에 그려진 장비: 도면대로 옮길지, 있던 방에 둘지.
  for (const r of eqRows) {
    if (!r.sure) continue;
    const e = byId.get(r.sure), to = roomName(r.room);
    r.why = ''; r.options = [];
    if (r.room.target === 'new' || (to && e.attrs?.location && to !== e.attrs.location)) {
      r.why = 'moved'; r.options = [{ v: r.sure, label: '도면대로 옮기기', sub: (r.room.target === 'new' ? r.room.label : to) }, { v: 'keep', label: '있던 방에 두기', sub: e.attrs?.location || '' }];
    }
    const v = pick(r.key, [r.sure, 'keep']);
    if (v === 'keep') { r.target = 'keep'; if (!r.why) r.why = 'pushed'; }
    if (v && !r.options.length) r.options = [{ v: r.sure, label: '옮긴 자리에 두기' }, { v: 'keep', label: '있던 자리에 두기' }];
  }
  // 빠진 방 안의 기호는 넣지 않습니다(그 장비는 '도면에 없는 것'이 됩니다).
  const activeEq = eqRows.filter(r => r.room.target !== 'skip');

  // ── 도면에 없는 것(③) ──
  const missing = [];
  const roomGone = new Set();
  if (!photo) for (const e of roomEnts) if (![...roomRows].some(r => r.target === e.id)) {
    const key = 'm:' + e.id, v = pick(key, ['keep', 'store']) || 'keep';
    missing.push({ key, kind: 'room', id: e.id, label: e.name, sub: '판의 빈자리에 그대로', value: v, options: [{ v: 'keep', label: '그대로 두기' }, { v: 'store', label: '보관' }] });
    if (v === 'store') roomGone.add(e.id);
  }
  const drawnEq = new Set(activeEq.filter(r => r.target !== 'new' && r.target !== 'skip' && r.target !== 'keep').map(r => r.target));
  const roomOfEnt = e => roomEnts.find(x => x.name === e.attrs?.location);
  for (const e of placed) {
    if (drawnEq.has(e.id)) continue;
    const home = roomOfEnt(e);
    if (photo && home?.id !== photoRoom) continue;
    if (activeEq.some(r => r.target === 'keep' && r.sure === e.id)) continue;      // '있던 방에 두기'를 고른 것은 ②에 남습니다
    if (!L0.spots[e.id] && !home) continue;                                        // 이미 판에 없는 것(보관 중)은 묻지 않습니다
    const key = 'm:' + e.id, gone = home && roomGone.has(home.id), v = gone ? 'store' : pick(key, ['keep', 'store']) || 'keep';
    missing.push({ key, kind: 'equip', id: e.id, label: e.name, sub: home ? home.name : '', value: v, options: [{ v: 'keep', label: '있던 자리에' }, { v: 'store', label: '보관' }], locked: gone || undefined });
  }

  // ── 방을 칸으로 ──
  const out = { v: LAYOUT_V, rooms: {}, spots: {}, items: [], halls: L0.halls, undo: L0.undo || [], seq: L0.seq || 0 };
  const roomIdOf = row => row.target === 'new' ? 'new:' + row.key : row.target;
  const kept = roomRows.filter(r => r.target !== 'skip');
  const resized = [];
  if (photo) {
    for (const [id, r] of Object.entries(L0.rooms)) out.rooms[id] = { ...r };
  } else if (kept.length) {
    const ox = Math.min(...kept.map(r => r.m.x)), oy = Math.min(...kept.map(r => r.m.y));
    const cr = kept.map(row => {
      const x = mToCells(row.m.x - ox), y = mToCells(row.m.y - oy), w0 = mToCells(row.m.x + row.m.w - ox) - x, h0 = mToCells(row.m.y + row.m.h - oy) - y, w = clampSide(w0), h = clampSide(h0);
      if (w !== w0 || h !== h0) resized.push(row.label);
      return { row, x, y, w, h };
    });
    const yOver = (a, b) => a.y < b.y + b.h && b.y < a.y + a.h, xOver = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w;
    for (const a of cr) for (const b of cr) if (a !== b && xOver(a, b) && yOver(a, b) && (a.y > b.y || (a.y === b.y && a.x > b.x))) a.row.overlap = true;
    const byX = [...cr].sort((a, b) => a.x - b.x || a.y - b.y);
    byX.forEach((r, i) => { r.nx = r.x; for (const q of byX.slice(0, i)) if (yOver(q, r)) r.nx = Math.max(r.nx, q.nx + Math.max(r.x - q.x, q.w + GAP)); });
    const byY = [...cr].sort((a, b) => a.y - b.y || a.x - b.x);
    byY.forEach((r, i) => { r.ny = r.y; for (const q of byY.slice(0, i)) if (q.nx < r.nx + r.w + GAP && r.nx < q.nx + q.w + GAP && !(yOver(q, r) && q.y === r.y)) r.ny = Math.max(r.ny, q.ny + Math.max(r.y - q.y, q.h + GAP)); });
    // 그래도 겹치면 오른쪽으로 비켜 놓습니다.
    const placedRects = [];
    for (const r of [...cr].sort((a, b) => a.ny - b.ny || a.nx - b.nx)) {
      let rect = { x: r.nx, y: r.ny, w: r.w, h: r.h }, moved = false;
      while (placedRects.some(q => roomsClash(q, rect)) && rect.x < r.nx + 80) { rect = { ...rect, x: rect.x + 1 }; moved = true; }
      if (moved || r.row.overlap) r.row.pushed = true;
      placedRects.push(rect);
      const id = roomIdOf(r.row), cur = L0.rooms[id], e = byId.get(id);
      out.rooms[id] = { ...rect, kind: cur?.kind || SPACE_KIND[r.row.space] || guessKind(e ? e.name : r.row.label, e?.attrs?.use || '') };
    }
    // 복도: 읽은 복도를 같은 원점 · 반올림으로. 없으면 방 줄 사이의 빈 띠로.
    out.halls = (reading.corridors || []).map(c => { const x = mToCells(c.x - ox), y = mToCells(c.y - oy); return { name: '복도', x, y, w: mToCells(c.x + c.w - ox) - x, h: mToCells(c.y + c.h - oy) - y }; }).filter(h => h.w >= 1 && h.h >= 1);
    if (!out.halls.length) {
      const bands = [];
      for (const r of placedRects.sort((a, b) => a.y - b.y)) { const b = bands.find(b => r.y < b.y1 && r.y + r.h > b.y0); if (b) { b.y0 = Math.min(b.y0, r.y); b.y1 = Math.max(b.y1, r.y + r.h); b.x0 = Math.min(b.x0, r.x); b.x1 = Math.max(b.x1, r.x + r.w); } else bands.push({ y0: r.y, y1: r.y + r.h, x0: r.x, x1: r.x + r.w }); }
      for (let i = 0; i + 1 < bands.length; i++) {
        const a = bands[i], b = bands[i + 1], gap = b.y0 - a.y1, x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1);
        if (gap >= 2 && x1 - x0 >= 3) out.halls.push({ name: '복도', x: x0, y: a.y1, w: x1 - x0, h: gap });
      }
    }
  }
  if (resized.length) notes.push('3칸(3.6 m)보다 작거나 14칸(16.8 m)보다 큰 방은 크기를 맞췄어요: ' + resized.slice(0, 3).join(' · ') + (resized.length > 3 ? ' 외 ' + (resized.length - 3) : ''));
  // 판에서 빠지지 않은 '도면에 없는 방'은 빈자리에 같은 크기로 둡니다.
  for (const m of missing.filter(x => x.kind === 'room' && x.value === 'keep')) {
    const cur = L0.rooms[m.id] || { w: 5, h: 4, kind: 'wet' }, [x, y] = freeRoomSpot(out, cur.w, cur.h);
    out.rooms[m.id] = { ...cur, x, y };
  }
  for (const row of roomRows) if (row.pushed && row.sure && row.target !== 'skip') { row.why = 'pushed'; row.options = [{ v: row.sure, label: '옮긴 자리에 두기' }, { v: 'skip', label: '빼기' }]; }

  // ── 방 안: 그린 장비 → 그린 가구 → 시약장(시약 Bot) → 그대로 둘 장비 → 그 밖의 가구 → 사람 ──
  const grids = new Map(), gridOf = id => { if (!grids.has(id)) { const r = out.rooms[id]; grids.set(id, roomGrid(r.w, r.h)); } return grids.get(id); };
  const relCell = (row, mx, my, sw = 1, sh = 1) => [Math.round((mx - row.m.x) / C - sw / 2), Math.round((my - row.m.y) / C - sh / 2)];
  const add = [], moves = [], store = { rooms: [...roomGone], equip: [] }, marks = {};
  const takenNames = new Set(ents.map(e => e.name));
  const editedRooms = photo ? new Set([photoRoom]) : new Set(Object.keys(out.rooms));
  // 다시 짓지 않는 방(사진 모드의 다른 방)은 안의 것을 그대로 옮겨 둡니다.
  if (photo) {
    for (const it of L0.items) if (it.room !== photoRoom) out.items.push({ ...it });
    for (const [id, s] of Object.entries(L0.spots)) if (s.room !== photoRoom) out.spots[id] = { ...s };
  }
  for (const r of activeEq.filter(r => ['new', 'skip', 'keep'].includes(r.target) ? r.target === 'new' : true).sort((a, b) => (a.sure ? 0 : 1) - (b.sure ? 0 : 1))) {
    const roomId = roomIdOf(r.room); if (!out.rooms[roomId]) continue;
    const g = gridOf(roomId), [dx, dy] = relCell(r.room, r.s.x + r.s.w / 2, r.s.y + r.s.h / 2), spot = g.near(dx, dy);
    if (!spot) { r.nospace = true; continue; }
    g.take(spot[0], spot[1], 1, 1); r.cell = spot;
    if (spot[2] >= 2 && r.sure && !r.why) { r.why = 'pushed'; r.options = [{ v: r.sure, label: '옮긴 자리에 두기' }, { v: 'keep', label: '있던 자리에 두기' }]; }
    const id = r.target === 'new' ? 'new:' + r.key : r.target;
    out.spots[id] = { room: roomId, x: spot[0], y: spot[1] };
    if (r.target === 'new') {
      const sprite = KIND_SPRITE[r.type], shape = sprite && SHAPES.find(x => x.sprite === sprite), generic = !nameScore(r.label, { name: r.label }) || tokensOf(r.label).every(t => GENERIC.has(t) || t.length < 3 || /^\d+$/.test(t));
      const name = shape && generic ? nextLetter(shape.label, takenNames) : uniqueName(r.label, takenNames);
      takenNames.add(name);
      const type = shape?.type || 'equipment';
      add.push({ id, type, name, room: roomId, attrs: type === 'equipment' ? { ...(shape?.class ? { class: shape.class } : {}), ...(sprite ? { sprite } : {}) } : { kind: shape.label, sprite } });
      marks[id] = 'new';
    } else {
      const e = byId.get(id), roomName = roomId.startsWith('new:') ? null : byId.get(roomId)?.name;
      if (roomId.startsWith('new:') || roomName !== e.attrs?.location) { moves.push({ id, room: roomId }); marks[id] = 'moved'; }
    }
    if (r.why && r.why !== '') marks[id] = marks[id] === 'new' ? 'new' : 'check';
  }
  for (const r of activeEq) if (r.nospace && r.target !== 'skip') { r.why = 'pushed'; r.target = r.sure ? 'keep' : 'skip'; r.options = r.sure ? [{ v: 'keep', label: '있던 자리에 두기' }] : [{ v: 'skip', label: '빼기' }]; }
  // 그린 가구. 시약장(시약 Bot이 맡은 것)은 그린 시약장 자리로 옮기고, 남는 것은 그 근처에 둡니다.
  let seq = out.seq, droppedFurn = 0;
  const bound = new Map();
  for (const it of L0.items) if (it.bind && editedRooms.has(it.room)) (bound.get(it.room) || bound.set(it.room, []).get(it.room)).push(it);
  const furnByRoom = new Map();
  for (const f of furn) { if (f.room.target === 'skip') continue; const id = roomIdOf(f.room); if (out.rooms[id]) (furnByRoom.get(id) || furnByRoom.set(id, []).get(id)).push(f); }
  for (const [roomId, list] of furnByRoom) {
    const g = gridOf(roomId), binds = [...(bound.get(roomId) || [])].sort((a, b) => a.y - b.y || a.x - b.x);
    for (const { s, room } of list.sort((a, b) => a.s.y - b.s.y || a.s.x - b.s.x)) {
      const kind = FURN[s.furniture], def = ITEMS[kind], turn = def.w !== def.h && s.h > s.w * 1.4, [sw, sh] = turn ? [def.h, def.w] : [def.w, def.h];
      const [dx, dy] = relCell(room, s.x + s.w / 2, s.y + s.h / 2, sw, sh), spot = g.near(dx, dy, sw, sh);
      if (!spot) { droppedFurn++; continue; }
      g.take(spot[0], spot[1], sw, sh, ITEMS[kind].seat);
      const reuse = kind === 'f_cabinet' && binds.shift();
      out.items.push(reuse ? { ...reuse, x: spot[0], y: spot[1], ...(turn ? { turn: 1 } : {}) } : { id: 'it' + (++seq), room: roomId, kind, x: spot[0], y: spot[1], ...(turn ? { turn: 1 } : {}) });
      if (reuse && !turn) delete out.items[out.items.length - 1].turn;
    }
    bound.set(roomId, binds);
  }
  // 그대로 두는 것: 남은 시약장, '있던 자리에' 둘 장비, 볼 수 없는 것의 자리, 그리고 가구를 그리지 않은 방의 가구.
  const keepAt = (roomId, x, y, sw = 1, sh = 1) => { const g = gridOf(roomId), r = out.rooms[roomId]; return g.near(Math.min(x, r.w - sw), Math.min(y, r.h - sh), sw, sh); };
  for (const [roomId, binds] of bound) for (const it of binds) {
    if (!out.rooms[roomId]) continue;
    const [sw, sh] = spanOf(it), spot = keepAt(roomId, it.x, it.y, sw, sh);
    if (spot) { gridOf(roomId).take(spot[0], spot[1], sw, sh, false); out.items.push({ ...it, x: spot[0], y: spot[1] }); }
  }
  const keepIds = new Set([...missing.filter(m => m.kind === 'equip' && m.value === 'keep').map(m => m.id), ...activeEq.filter(r => r.target === 'keep').map(r => r.sure)]);
  for (const [id, s] of Object.entries(L0.spots)) {
    if (s.who || out.spots[id] || !editedRooms.has(s.room)) continue;
    const e = byId.get(id), visible = !!e;
    if (visible && !keepIds.has(id)) continue;                         // 보이는 장비는 위에서 정했습니다(그렸거나 보관)
    if (!out.rooms[s.room]) { if (visible) store.equip.push(id); continue; }
    const spot = keepAt(s.room, s.x, s.y);
    if (!spot) { if (visible) store.equip.push(id); continue; }
    gridOf(s.room).take(spot[0], spot[1], 1, 1); out.spots[id] = { room: s.room, x: spot[0], y: spot[1] };
    if (visible) marks[id] = 'missing';
  }
  for (const m of missing) if (m.kind === 'equip' && m.value === 'store' && !store.equip.includes(m.id)) store.equip.push(m.id);
  // 장비가 '있던 방'에 남았는데 그 방이 빠졌다면(보관한 방) 장비도 보관합니다.
  for (const id of [...keepIds]) if (!out.spots[id] && !store.equip.includes(id)) { const e = byId.get(id); if (e && L0.spots[id]) store.equip.push(id); }
  for (const roomId of editedRooms) {
    if (!out.rooms[roomId] || furnByRoom.has(roomId)) continue;
    const old = L0.items.filter(it => it.room === roomId && !it.bind), r = out.rooms[roomId];
    const list = old.length || L0.rooms[roomId] ? old : (ROOM_KINDS[r.kind]?.items || []).map(([kind, x, y, turn]) => ({ id: 'it' + (++seq), room: roomId, kind, x, y, ...(turn ? { turn: 1 } : {}) }));
    for (const it of list) {
      const [sw, sh] = spanOf(it), spot = keepAt(roomId, it.x, it.y, sw, sh);
      if (!spot || spot[2] > 2) { droppedFurn++; continue; }
      gridOf(roomId).take(spot[0], spot[1], sw, sh, ITEMS[it.kind]?.seat); out.items.push({ ...it, x: spot[0], y: spot[1] });
    }
  }
  if (droppedFurn) notes.push('자리가 모자란 가구 ' + droppedFurn + '개는 놓지 않았어요');
  out.seq = seq;
  // 사람: 있던 방이 판에 남았으면 같은 칸(앉을 수 있으면)이나 빈 책상으로, 아니면 서버가 직군의 방으로 다시 앉힙니다.
  for (const [id, s] of Object.entries(L0.spots)) {
    if (!s.who) continue;
    if (!editedRooms.has(s.room)) { out.spots[id] = { ...s }; continue; }
    if (!out.rooms[s.room]) continue;
    const g = gridOf(s.room), r = out.rooms[s.room];
    let spot = g.free(s.x, s.y, 1, 1, true) && g.seatAt(s.x, s.y) ? [s.x, s.y] : null;
    if (!spot) for (const it of out.items) if (it.room === s.room && ITEMS[it.kind]?.seat && g.free(it.x, it.y, 1, 1, true)) { spot = [it.x, it.y]; break; }
    if (!spot) spot = g.near(Math.min(s.x, r.w - 1), Math.min(s.y, r.h - 1), 1, 1, true);
    if (spot) { g.sit(spot[0], spot[1]); out.spots[id] = { room: s.room, x: spot[0], y: spot[1], who: 1 }; }
  }

  // ── 새 방 객체 · 묶음 ──
  for (const row of roomRows) {
    if (row.target !== 'new') continue;
    const id = 'new:' + row.key, base = row.name ? (row.code ? row.name + '(' + row.code + ')' : row.name) : (row.code ? '새 방(' + row.code + ')' : '새 방'), name = uniqueName(base, takenNames);
    takenNames.add(name);
    add.unshift({ id, type: 'room', name, attrs: { use: ROOM_KINDS[out.rooms[id]?.kind]?.use || '' } });
    marks[id] = 'new';
  }
  for (const row of roomRows) if (row.why && row.target !== 'skip' && out.rooms[roomIdOf(row)]) marks[roomIdOf(row)] = marks[roomIdOf(row)] || 'check';
  for (const m of missing) if (m.kind === 'room' && m.value === 'keep') marks[m.id] = 'missing';
  // 새로 들이는 장비의 이름 · 방 이름(위치)은 적용할 때 서버가 정합니다.
  const view = row => {
    const target = row.target, ent = byId.get(target), addOf = add.find(a => a.id === 'new:' + row.key);
    return { key: row.key, kind: row.kind, label: row.label, why: row.why || '', whyText: WHY[row.why] || '', value: target, target: ent ? ent.name : target === 'new' ? addOf?.name || '새로' : target === 'keep' ? '있던 자리' : '빼기',
      options: row.options || [], room: row.kind === 'equip' ? row.room.label : undefined, id: ent?.id || (target === 'new' ? 'new:' + row.key : undefined) };
  };
  const all = [...roomRows, ...activeEq];
  const sure = all.filter(r => !r.why).map(view), check = all.filter(r => r.why).map(view);
  return {
    kind: reading.kind, cell: C, notes,
    groups: { sure, check, missing },
    counts: { rooms: roomRows.length, equip: activeEq.length, sure: sure.length, check: check.length, missing: missing.length, furniture: out.items.length, service: service.length },
    layout: out, add, moves, store, marks
  };
}
