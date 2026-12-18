// 연구실 배치(0.17.0)입니다. 연구실 화면은 한 층짜리 건물 하나를 칸 위에 그리고, 방 안에 장비 · 가구 · 사람을 세웁니다.
// 0.17.0부터 방은 서로 벽을 나눠 붙어 설 수 있습니다(겹치지만 않으면 됩니다). 건물은 방과 복도를 모두 담는 바닥판이고,
// 방이 덮지 않은 바닥은 복도 · 홀입니다(화면은 그쪽으로 난 변에 문을 냅니다).
// 여기에는 서버와 화면이 함께 쓰는 것만 둡니다: 방 · 가구 · 장비 종류의 표, 칸 계산, 그리고 배치를 온톨로지와 맞추는 일.
//
// 무엇이 진실인가
// - 방은 온톨로지의 room 객체입니다(이름 · 쓰임. 층 속성이 있어도 화면에서는 층으로 나누지 않습니다). 배치에는 그 방의 칸 위치 · 크기 · 종류만 둡니다.
// - 장비가 어느 방에 있는지는 온톨로지의 '위치'(location 속성과 located_in 관계)가 정합니다. 배치에는 방 안의 칸만 둡니다.
//   다른 화면이나 표 가져오기가 위치를 바꾸면, syncLayout이 그 방의 빈칸으로 옮겨 맞춥니다.
// - 사람의 자리와 가구는 배치에만 있습니다(온톨로지 객체가 아닙니다).
//
// 칸 좌표: x는 오른쪽(동), y는 앞(남, 보는 사람 쪽)으로 갑니다. 방 안에서 y = 0은 뒤 벽 줄, x = 0은 왼쪽 벽 줄입니다. 칸 하나는 약 1.2m입니다.
// 장비 · 가구는 앞(남)을 보고 서고, 돌려 놓은 가구는 오른쪽(동)을 봅니다. 기본 배치는 뒤 벽 줄과 가운데 줄에 놓고, 그 사이 줄은 통로로 비웁니다.
import { PLACED_TYPES, CLASSES } from './schema.mjs';

export const LAYOUT_V = 3;                                                // 0.15.0 층별(1) → 0.16.0 한 판(2) → 0.17.0 한 층 건물(3)
export const ROOM_MIN = 3, ROOM_MAX = 14, GAP = 0;                        // 방의 한 변 칸 수, 방 사이에 비우는 칸(0: 벽을 나눠 붙을 수 있음)

// 방 종류. tone은 바닥 색조(화면의 lab.css), size는 새로 놓을 때의 크기, items는 함께 놓이는 기본 가구입니다([가구, x, y, 돌림]).
export const ROOM_KINDS = {
  wet:        { label: '실험실',   use: '실험',            size: [6, 4], items: [['f_fridge', 0, 0], ['f_bench', 1, 0], ['f_sink', 3, 0], ['f_bench_shelf', 0, 2]] },
  instrument: { label: '기기실',   use: '기기 측정',        size: [5, 4], items: [['f_bench', 0, 0], ['f_desk', 3, 2]] },
  storage:    { label: '보관실',   use: '시료 · 시약 보관', size: [5, 4], items: [['f_cabinet', 0, 0], ['f_cabinet', 1, 0], ['f_fridge', 3, 0], ['f_shelf', 4, 2]] },
  office:     { label: '사무실',   use: '자리',            size: [5, 4], items: [['f_desk', 0, 0], ['f_desk', 3, 0], ['f_shelf', 4, 2]] },
  meeting:    { label: '회의실',   use: '회의',            size: [5, 4], items: [['f_board', 1, 0], ['f_table', 1, 2]] },
  server:     { label: '서버실',   use: '계산 서버 · 데이터 서버',  size: [5, 4], items: [['f_shelf', 4, 0]] },
  animal:     { label: '동물실',   use: '동물 실험',        size: [5, 4], items: [['f_cage', 0, 0], ['f_cage', 2, 0], ['f_bench', 0, 2]] },
  core:       { label: '공동 시설', use: '공동 장비',        size: [6, 4], items: [['f_bench', 0, 0], ['f_desk', 0, 2]] }
};
export const ROOM_KIND_IDS = Object.keys(ROOM_KINDS);

// 가구. w × h는 차지하는 칸(돌리면 뒤바뀝니다). seat가 참이면 사람이 그 칸에 앉을 수 있습니다.
export const ITEMS = {
  f_bench:       { label: '실험대',       w: 2, h: 1 },
  f_bench_shelf: { label: '선반 실험대',   w: 2, h: 1 },
  f_desk:        { label: '책상',         w: 2, h: 1, seat: true },
  f_cabinet:     { label: '시약장',       w: 1, h: 1 },
  f_hood:        { label: '흄 후드',      w: 2, h: 1 },
  f_sink:        { label: '싱크',         w: 1, h: 1 },
  f_fridge:      { label: '냉장고',       w: 1, h: 1 },
  f_ln2:         { label: '액체질소 탱크', w: 1, h: 1 },
  f_cage:        { label: '케이지 랙',     w: 2, h: 1 },
  f_table:       { label: '회의 테이블',   w: 2, h: 2 },
  f_board:       { label: '화이트보드',    w: 2, h: 1 },
  f_shelf:       { label: '선반',         w: 1, h: 1 }
};
export const ITEM_IDS = Object.keys(ITEMS);

// 새 기기를 놓을 때 고르는 모양입니다. [그림, 이름, 객체 종류, 분류]
export const SHAPES = [
  ['e01', '스펙트럼 유세포분석기', 'equipment', '유세포분석'], ['e02', '세포 분리기', 'equipment', '유세포분석'], ['e03', '유세포분석기', 'equipment', '유세포분석'],
  ['e20', '조직 분쇄기', 'equipment', '유세포분석'],
  ['e04', '단일세포 컨트롤러', 'equipment', '분자 · 생화학'], ['e10', '실시간 PCR', 'equipment', '분자 · 생화학'], ['e19', 'PCR 기기', 'equipment', '분자 · 생화학'],
  ['e11', '플레이트 리더', 'equipment', '분자 · 생화학'], ['e12', '멀티플렉스 분석기', 'equipment', '분자 · 생화학'], ['e16', '전기영동 분석기', 'equipment', '분자 · 생화학'],
  ['e17', '미량 분광광도계', 'equipment', '분자 · 생화학'], ['e18', '겔 이미저', 'equipment', '분자 · 생화학'],
  ['e14', '크라이오스탯', 'equipment', '조직 · 병리'], ['e15', '마이크로톰', 'equipment', '조직 · 병리'],
  ['e22', '피부 측정기', 'equipment', '동물 실험'], ['e23', '두께 측정기', 'equipment', '동물 실험'], ['e24', '행동 기록 카메라', 'equipment', '동물 실험'], ['e25', 'UV 조사기', 'equipment', '동물 실험'],
  ['e21', '세포 계수기', 'equipment', '세포 배양 · 보관'], ['e26', 'CO2 인큐베이터', 'equipment', '세포 배양 · 보관'], ['e27', '생물안전작업대', 'equipment', '세포 배양 · 보관'], ['e28', '초저온 냉동고', 'equipment', '세포 배양 · 보관'],
  ['e05', '공간 분석기', 'equipment', '공용 · 핵심시설'], ['e06', '시퀀서', 'equipment', '공용 · 핵심시설'], ['e09', '다중 이미징 장비', 'equipment', '공용 · 핵심시설'], ['e13', '단백질 분석기', 'equipment', '공용 · 핵심시설'],
  ['e07', '공초점 현미경', 'microscope', ''], ['microscope', '형광 현미경', 'microscope', ''], ['m_inverted', '도립 현미경', 'microscope', ''],
  ['m_stereo', '실체 현미경', 'microscope', ''], ['e08', '슬라이드 스캐너', 'microscope', ''], ['m_box', '박스형 이미저', 'microscope', '']
].map(([sprite, label, type, cls]) => ({ sprite, label, type, class: cls }));

// ── 칸 계산 ─────────────────────────────────────────────────────────────
export const spanOf = it => { const d = ITEMS[it.kind] || { w: 1, h: 1 }; return it.turn ? [d.h, d.w] : [d.w, d.h]; };
const key = (x, y) => x + ',' + y;
// 두 방이 겹치는지(사이에 gap칸을 비워야 합니다).
export const roomsClash = (a, b, gap = GAP) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
// 방 안의 칸 쓰임새: taken = 가구와 장비가 차지한 칸, seats = 사람이 앉을 수 있는 가구 칸, people = 사람이 있는 칸.
export function cellsOf(layout, roomId, skip) {
  const taken = new Set(), seats = new Set(), people = new Set();
  for (const it of layout.items) {
    if (it.room !== roomId || it.id === skip) continue;
    const [w, h] = spanOf(it);
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) { taken.add(key(it.x + dx, it.y + dy)); if (ITEMS[it.kind]?.seat) seats.add(key(it.x + dx, it.y + dy)); }
  }
  for (const [id, s] of Object.entries(layout.spots)) {
    if (s.room !== roomId || id === skip) continue;
    if (s.who) people.add(key(s.x, s.y)); else taken.add(key(s.x, s.y));
  }
  return { taken, seats, people };
}
// 이 자리에 놓을 수 있는지. who: 사람(책상 칸에는 앉을 수 있고, 다른 사람 · 장비 · 다른 가구와는 겹치지 않습니다).
/** @param {{ who?: boolean, skip?: string }} [opts] */
export function fits(layout, room, roomId, x, y, w = 1, h = 1, opts = {}) {
  const { who = false, skip } = opts;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + w > room.w || y + h > room.h) return false;
  const c = cellsOf(layout, roomId, skip);
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) {
    const k = key(x + dx, y + dy);
    if (c.people.has(k)) return false;
    if (c.taken.has(k) && !(who && c.seats.has(k))) return false;
  }
  return true;
}
// 방 안의 빈칸을 찾습니다. 뒤 벽 줄부터, 그다음 한 줄 건너 가운데 줄(그 사이 줄은 통로), 마지막에 통로 순서입니다(정면으로 줄지어 서야 방이 정돈돼 보입니다).
/** @param {{ who?: boolean, skip?: string }} [opts] */
export function freeCell(layout, room, roomId, opts = {}) {
  const order = [];
  for (let y = 0; y < room.h; y += 2) for (let x = 0; x < room.w; x++) order.push([x, y]);
  for (let y = 1; y < room.h; y += 2) for (let x = 0; x < room.w; x++) order.push([x, y]);
  return order.find(([x, y]) => fits(layout, room, roomId, x, y, 1, 1, opts)) || null;
}
// 사람이 앉을 빈 책상 칸(없으면 빈칸).
export function freeSeat(layout, room, roomId) {
  for (const it of layout.items) {
    if (it.room !== roomId || !ITEMS[it.kind]?.seat) continue;
    if (fits(layout, room, roomId, it.x, it.y, 1, 1, { who: true })) return [it.x, it.y];
  }
  return freeCell(layout, room, roomId, { who: true });
}
// 건물에서 w × h 방이 들어갈 빈자리를 찾습니다. 건물이 가장 덜 넓어지는 자리를 고르고(한 줄로 길게 늘어서지 않게),
// 다른 방과는 벽을 나눠 붙어도 되지만 복도(도면으로 배치했으면 그 복도 layout.halls, 아니면 처음 배치의 HALLS)는 막지 않습니다. 건물 안에 빈자리가 없으면 건물 가장자리에 덧붙입니다.
export function freeRoomSpot(layout, w, h, skip) {
  const rooms = Object.entries(layout.rooms).filter(([id]) => id !== skip).map(([, r]) => r);
  if (!rooms.length) return [0, 0];
  const others = [...rooms, ...(layout.halls || HALLS)];
  const x0 = Math.min(...others.map(o => o.x)), y0 = Math.min(...others.map(o => o.y)), x1 = Math.max(...others.map(o => o.x + o.w)), y1 = Math.max(...others.map(o => o.y + o.h));
  let best = null;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (others.some(o => roomsClash({ x, y, w, h }, o, GAP))) continue;
    const span = Math.max(Math.max(x1, x + w) - x0, Math.max(y1, y + h) - y0), cost = span * 100 + x + y;
    if (!best || cost < best.cost) best = { x, y, cost };
  }
  return best ? [best.x, best.y] : [x1, y0];
}

// ── 예시 연구실의 처음 배치 ───────────────────────────────────────────────
// 28 × 22칸(약 34 × 26m) 한 층 건물입니다. 방은 벽을 나눠 줄지어 붙고, 복도 둘이 방 줄 사이를 가로지르며, 서쪽 끝의 연결 복도가 둘을 잇습니다.
//   y 0–3   세포배양실 · 시료보관실 · 분자실험실 · 유세포분석실(문은 남쪽 실험 복도로)
//   y 4–5   ─ 실험 복도 ─
//   y 6–9   조직실 · 영상실 · 공동기기실 · 유전체 핵심시설(문은 북쪽 실험 복도로. 조직 → 촬영 → 공동 장비 → 시퀀싱 순서로 이어집니다)
//   y 10–13 동물실험실 · 행동분석실 · 서버실 · 세미나실(위 줄과 등을 맞대고, 문은 남쪽 사무 복도로)
//   y 14–15 ─ 사무 복도 ─
//   y 16–21 연구원실 · 교수실 · 행정실(문은 북쪽 사무 복도로)
//   x 0–1, y 6–13 ─ 연결 복도(두 복도를 잇고, 건물 입구가 서쪽 벽에 있습니다) ─
// 방 크기는 안에 든 것에 맞췄고 줄마다 폭을 맞춰 건물이 네모나게 섭니다. 문은 화면이 복도 쪽 변의 빈칸에 냅니다:
// 북쪽 변에 문이 나는 방(가운데 위 줄 · 사무실 줄)은 뒤 벽 줄에 한 칸을 비워 두었습니다.
// 방마다 '@이름'은 그 방의 장비(이름의 일부로 찾습니다), 그 밖은 가구입니다. 넷째 값 1은 돌려 놓기, 다섯째 값은 시약장이 맡는 시약 분류(시약 Bot)입니다.
const R = CLASSES.reagent;
export const PLAN = [
  { name: '세포배양실(B112)', kind: 'wet', at: [0, 0], size: [7, 4], put: [['@생물안전', 0, 0], ['@CO2', 1, 0], ['f_fridge', 2, 0], ['f_sink', 3, 0], ['f_bench', 4, 0], ['f_shelf', 6, 0], ['@Keyence', 0, 2], ['@Countess', 2, 2], ['f_bench_shelf', 4, 2]] },
  { name: '시료보관실(B110)', kind: 'storage', at: [7, 0], size: [6, 4], put: [['f_cabinet', 0, 0, 0, R[0]], ['f_cabinet', 1, 0, 0, R[1]], ['f_cabinet', 2, 0, 0, R[2]], ['f_cabinet', 3, 0, 0, R[3]], ['f_cabinet', 4, 0, 0, R[4]], ['@초저온', 5, 0], ['f_fridge', 0, 2], ['f_ln2', 1, 2], ['f_shelf', 4, 2], ['f_shelf', 5, 2]] },
  { name: '분자실험실(B210)', kind: 'wet', at: [13, 0], size: [8, 4], put: [['@10x', 0, 0], ['@QuantStudio', 1, 0], ['@Synergy', 2, 0], ['@Luminex', 3, 0], ['f_fridge', 4, 0], ['f_sink', 5, 0], ['f_shelf', 6, 0], ['f_shelf', 7, 0], ['@T100', 0, 2], ['@TapeStation', 1, 2], ['@NanoDrop', 2, 2], ['@ChemiDoc', 3, 2], ['f_bench_shelf', 5, 2]] },
  { name: '유세포분석실(B204)', kind: 'instrument', at: [21, 0], size: [7, 4], put: [['@Aurora', 0, 0], ['@FACSAria', 1, 0], ['@Fortessa', 2, 0], ['f_fridge', 3, 0], ['f_sink', 4, 0], ['f_shelf', 6, 0], ['@gentleMACS', 0, 2], ['f_bench', 2, 2], ['f_desk', 5, 2]] },
  { name: '조직실(B108)', kind: 'wet', at: [2, 6], size: [6, 4], put: [['f_hood', 0, 0], ['@CM1950', 2, 0], ['@RM2255', 3, 0], ['f_sink', 4, 0], ['f_bench', 0, 2], ['@M205', 3, 2], ['f_shelf', 5, 2]] },
  { name: '영상실(B106)', kind: 'instrument', at: [8, 6], size: [7, 4], put: [['@SP8', 0, 0], ['@LSM', 1, 0], ['@Axioscan', 2, 0], ['@THUNDER', 3, 0], ['f_shelf', 6, 0], ['f_desk', 0, 2], ['f_desk', 4, 2]] },
  { name: '공동기기실(1층)', kind: 'core', at: [15, 6], size: [7, 4], put: [['@Xenium', 0, 0], ['@PhenoCycler', 1, 0], ['@Olink', 2, 0], ['f_fridge', 3, 0], ['f_bench', 5, 0], ['@FVMPE', 0, 2], ['@Lightsheet', 1, 2], ['f_desk', 4, 2]] },
  { name: '유전체 핵심시설', kind: 'core', at: [22, 6], size: [6, 4], put: [['f_bench', 0, 0], ['@NovaSeq', 2, 0], ['f_fridge', 3, 0], ['f_shelf', 5, 0], ['f_desk', 0, 2]] },
  { name: '동물실험실(B012)', kind: 'animal', at: [2, 10], size: [7, 4], put: [['f_cage', 0, 0], ['f_cage', 2, 0], ['@Waldmann', 5, 0], ['f_shelf', 6, 0], ['f_bench', 0, 2], ['@Tewameter', 3, 2], ['@Mitutoyo', 4, 2]] },
  { name: '행동분석실(B014)', kind: 'instrument', at: [9, 10], size: [5, 4], put: [['f_desk', 0, 0], ['f_shelf', 4, 0], ['@행동', 2, 2]] },
  { name: '서버실(B301)', kind: 'server', at: [14, 10], size: [6, 4], put: [['@cpu01', 0, 0], ['@cpu02', 1, 0], ['@gpu01', 2, 0], ['@gpu02', 3, 0], ['@nas01', 4, 0], ['f_shelf', 5, 0], ['@login01', 0, 2], ['@svc01', 1, 2], ['@DGX', 3, 2], ['f_shelf', 5, 2]] },
  { name: '세미나실(B304)', kind: 'meeting', at: [20, 10], size: [8, 4], put: [['f_board', 3, 0], ['f_table', 1, 2], ['f_table', 5, 2]] },
  // 연구원실: 책상 열다섯을 세 줄로(뒤 벽 줄에는 화이트보드와 분석용 워크스테이션, 끝의 한 칸은 문), 줄 사이는 통로입니다.
  { name: '연구원실(B305)', kind: 'office', at: [0, 16], size: [14, 6], put: [['f_board', 0, 0], ['@WS-01', 2, 0], ...[[4, 0], [6, 0], [8, 0], [10, 0], [0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [0, 4], [2, 4], [4, 4], [6, 4]].map(([x, y]) => ['f_desk', x, y]), ['f_table', 10, 4]] },
  { name: '교수실(B303)', kind: 'office', at: [14, 16], size: [6, 6], put: [['f_desk', 0, 0], ['f_shelf', 4, 0], ['f_shelf', 5, 0], ['f_table', 2, 3]] },
  { name: '행정실(B302)', kind: 'office', at: [20, 16], size: [8, 6], put: [['f_desk', 0, 0], ['f_desk', 2, 0], ['f_shelf', 7, 0], ['f_cabinet', 0, 3], ['f_shelf', 1, 3], ['f_table', 5, 3]] }
];
// 복도입니다. 처음 배치의 방 줄 사이에 있고, 화면은 이 위에 복도 이름을 옅게 적습니다(방이 덮으면 적지 않습니다). 방은 그 위에도 놓을 수 있습니다.
export const HALLS = [
  { name: '실험 복도', x: 0, y: 4, w: 28, h: 2 },
  { name: '사무 복도', x: 0, y: 14, w: 28, h: 2 },
  { name: '연결 복도', x: 0, y: 6, w: 2, h: 8 }
];
// 이름으로 방 종류를 짐작합니다(표 가져오기 등으로 생긴, 배치표에 없는 방).
export function guessKind(name, use = '') {
  const s = name + ' ' + use;
  if (/동물|행동|사육/.test(s)) return 'animal';
  if (/서버|전산/.test(s)) return 'server';
  if (/보관|저장|창고|냉동/.test(s)) return 'storage';
  if (/교수|행정|연구원실|사무|자리/.test(s)) return 'office';
  if (/세미나|회의/.test(s)) return 'meeting';
  if (/공동|핵심시설|코어/.test(s)) return 'core';
  if (/영상|현미경|분석실|기기/.test(s)) return 'instrument';
  return 'wet';
}
// 직군에 따른 처음 자리(방 이름). 그 방이 없으면 사무실 종류의 첫 방으로 갑니다.
const HOME = cls => cls === '교수' ? '교수실(B303)' : cls === '행정' ? '행정실(B302)' : '연구원실(B305)';

const live = e => e.status === 'confirmed';
export const emptyLayout = () => ({ v: LAYOUT_V, rooms: {}, spots: {}, items: [], undo: [], seq: 0 });

// 처음 배치(또는 옛 배치에서 옮겨 올 때)의 바탕입니다. 처음 배치표(PLAN)에 있는 방은 표대로 놓고 안의 것을 채웁니다.
// prev가 옛 배치(0.15.0의 층별 v1, 0.16.0의 한 판 v2)이면, 표에 없는 방(직접 만든 방 · 이름을 바꾼 방)은 크기 · 종류 · 안의 것을 그대로 둔 채 건물의 빈자리로 옮깁니다.
// 옛 되돌리기 기록은 층마다의 좌표라서 가져오지 않습니다.
function startLayout(prev, entities) {
  const L = emptyLayout();
  const rooms = entities.filter(e => e.type === 'room' && live(e)), placed = entities.filter(e => PLACED_TYPES.includes(e.type) && live(e));
  const addItem = (room, kind, x, y, turn, bind) => { L.items.push({ id: 'it' + (++L.seq), room, kind, x, y, ...(turn ? { turn: 1 } : {}), ...(bind ? { bind } : {}) }); };
  for (const r of rooms) {
    const plan = PLAN.find(p => p.name === r.name);
    if (!plan) continue;
    L.rooms[r.id] = { x: plan.at[0], y: plan.at[1], w: plan.size[0], h: plan.size[1], kind: plan.kind };
    const here = placed.filter(e => e.attrs?.location === r.name);
    for (const [what, x, y, turn, bind] of plan.put) {
      if (what[0] !== '@') { addItem(r.id, what, x, y, turn, bind); continue; }
      const e = here.find(e => e.name.includes(what.slice(1)) && !L.spots[e.id]);
      if (e) L.spots[e.id] = { room: r.id, x, y };
    }
  }
  if (prev) {
    for (const r of rooms) {
      const old = prev.rooms?.[r.id];
      if (L.rooms[r.id] || !old) continue;
      const [x, y] = freeRoomSpot(L, old.w, old.h);
      L.rooms[r.id] = { x, y, w: old.w, h: old.h, kind: old.kind };
      for (const it of prev.items || []) if (it.room === r.id) L.items.push({ ...it, id: 'it' + (++L.seq) });
      for (const [id, s] of Object.entries(prev.spots || {})) if (s.room === r.id) L.spots[id] = { ...s };
    }
  }
  return L;
}

// 배치를 온톨로지와 맞춥니다. 배치가 없으면 처음 배치(PLAN)를 만들고, 옛 배치(v1 · v2)면 한 층 건물로 옮기고, 있으면 달라진 것만 고칩니다.
// - 새로 생긴 방 · 장비 · 사람에게 자리를 줍니다. 사라진(거절된) 것의 자리는 지웁니다.
// - 장비의 위치(location)가 다른 방을 가리키면 그 방의 빈칸으로 옮깁니다.
// 돌려주는 값은 { layout, changed }이고, 받은 배치는 고치지 않습니다(바뀐 것이 없으면 같은 것을 돌려줍니다).
export function syncLayout(prev, entities) {
  if (!prev || prev.v !== LAYOUT_V) return { layout: syncLayout(startLayout(prev, entities), entities).layout, changed: true };
  const L = { ...prev, rooms: { ...prev.rooms }, spots: { ...prev.spots }, items: prev.items.slice() };
  let changed = false;
  const rooms = entities.filter(e => e.type === 'room' && live(e)), byName = new Map(rooms.map(r => [r.name, r])), roomIds = new Set(rooms.map(r => r.id));
  const addItem = (room, kind, x, y, turn) => { L.items.push({ id: 'it' + (++L.seq), room, kind, x, y, ...(turn ? { turn: 1 } : {}) }); };

  // 1) 방: 사라진 방은 지우고, 배치에 없는 방은 판의 빈자리에 종류의 기본 크기 · 가구로 놓습니다.
  for (const id of Object.keys(L.rooms)) if (!roomIds.has(id)) { delete L.rooms[id]; changed = true; }
  for (const r of rooms) {
    if (L.rooms[r.id]) continue;
    changed = true;
    const kind = guessKind(r.name, r.attrs?.use), [w, h] = ROOM_KINDS[kind].size, [x, y] = freeRoomSpot(L, w, h);
    L.rooms[r.id] = { x, y, w, h, kind };
    for (const [k, ix, iy, turn] of ROOM_KINDS[kind].items) addItem(r.id, k, ix, iy, turn);
  }
  if (L.items.some(it => !L.rooms[it.room])) { L.items = L.items.filter(it => L.rooms[it.room]); changed = true; }

  // 2) 장비: 위치가 가리키는 방 안에 있어야 합니다.
  const alive = new Set();
  for (const e of entities.filter(e => PLACED_TYPES.includes(e.type) && live(e))) {
    alive.add(e.id);
    const room = byName.get(e.attrs?.location), s = L.spots[e.id];
    if (!room) { if (s) { delete L.spots[e.id]; changed = true; } continue; }
    if (s && s.room === room.id) continue;
    delete L.spots[e.id];
    const c = freeCell(L, L.rooms[room.id], room.id);
    if (c) L.spots[e.id] = { room: room.id, x: c[0], y: c[1] };
    changed = true;
  }
  // 3) 사람: 자리가 없거나 방이 사라졌으면 직군의 방으로.
  const offices = rooms.filter(r => L.rooms[r.id]?.kind === 'office');
  for (const p of entities.filter(e => e.type === 'person' && live(e))) {
    alive.add(p.id);
    const s = L.spots[p.id];
    if (s && L.rooms[s.room]) continue;
    const home = HOME(p.attrs?.class), room = byName.get(home) || rooms.find(r => r.name.startsWith(home.split('(')[0])) || offices[0] || rooms[0];
    delete L.spots[p.id];
    if (room) { const c = freeSeat(L, L.rooms[room.id], room.id); if (c) L.spots[p.id] = { room: room.id, x: c[0], y: c[1], who: 1 }; }
    changed = true;
  }
  for (const id of Object.keys(L.spots)) if (!alive.has(id)) { delete L.spots[id]; changed = true; }
  return { layout: changed ? L : prev, changed };
}
