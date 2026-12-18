// 연구실 화면에 그릴 것을 계산합니다(0.17.0): 한 층 건물 → 방(문 · 벽) → 그 안의 장비 · 가구 · 사람, 그리고 확인할 것의 수.
// 자리는 배치(w.layout)에서, 상태(교정 · 재고 · 사용률 · 오늘 예약)는 온톨로지에서 읽습니다. 장식이 아니라 현황판이기 때문입니다.
// 장비 · 가구마다 SVG 도형(./shapes.tsx)을 하나씩 고르고, 사람은 앉은 의자나 쓰는 장비 앞의 바닥 자리에 섭니다.
import { statusOf, spriteOf, today } from '../sprites';
import { INSTRUMENT_TYPES, PLACED_TYPES } from '../../shared/schema.mjs';
import { ITEMS, HALLS, spanOf, cellsOf } from '../../shared/lab-layout.mjs';
import { subtract as sub } from './iso';
import type { Entity, LabItem, LabLayout, LabRoom, Workspace } from '../types';

export type Level = '' | 'ok' | 'warn' | 'bad';
export type Tone = 'ok' | 'busy' | 'warn' | 'bad' | 'none';
export type Edge = 'N' | 'S' | 'E' | 'W';
export type Layer = 'people' | 'bots' | 'equipment' | 'storage' | 'bookings';
export type Thing = {
  key: string;                        // 화면에서 쓰는 이름(객체 id나 가구 id)
  kind: 'equip' | 'person' | 'item' | 'cab';
  room: string; x: number; y: number; w: number; h: number; turn: boolean;   // 방 안의 칸
  shape: string; sub: string; facing: Edge;                                  // SVG 도형과 앞면의 방향
  sprite: string; name: string; level: Level; tone: Tone; label: string;
  e?: Entity; item?: LabItem;
  badge?: string;                     // 짧은 수(부족 3 · 93%)
  talk?: string;                      // 누르면 말을 걸 객체
  bot?: string;                       // 알릴 것이 있을 때 그것을 맡은 Bot의 얼굴(equip · stock · check)
  store: boolean;                     // 보관 가구 · 장비(냉장고 · 냉동고 · 시약장 · 액체질소)
  user?: string;                      // 장비: 오늘 쓰는 사람
  doing?: string;                     // 사람: 지금 하는 일
  using?: string;                     // 사람: 쓰는 장비
  pos?: { x: number; y: number };     // 사람: 바닥 위 자리(건물의 칸 좌표, 소수)
  seated?: boolean;
  lit?: boolean;                      // 책상: 누가 앉아 있어 모니터가 켜짐
  lots?: { low: number; bad: number; total: number; soon?: number };
};
export type Seg = { edge: Edge; a: number; b: number };      // 방의 한 변 위의 구간(칸, 건물 좌표)
export type RoomView = {
  id: string; e: Entity; name: string; code: string; use: string; r: LabRoom; things: Thing[];
  issues: number; equip: number; people: number; volumes: Entity[]; badge: string; manager?: Entity;
  doors: Seg[]; walls: Seg[]; curbs: Seg[];
};
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Scene = {
  issues: number; present: number; booked: number; busy: number; reservations: number; bots: number; total: { people: number; equip: number };
  things: Map<string, Thing>; rooms: Map<string, RoomView>;
  box: Box;                                                   // 건물(방과 복도를 담는 바닥판)의 칸 범위
  outside: { walls: (Seg & { at: number })[]; curbs: (Seg & { at: number })[]; door?: Seg & { at: number } };   // 복도 쪽 바깥벽과 입구
  halls: { name: string; x: number; y: number; w: number; h: number }[];   // 이름을 적을 복도(방이 덮지 않은 것)
};

const plain = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, '');
const codeOf = (name: string) => name.match(/\(([^)]*)\)\s*$/)?.[1] || '';
const bad = (l: Level) => l === 'bad' || l === 'warn';

// 장비 그림 번호(시드 · 기기 추가 모양) → SVG 도형. 그림이 없으면 이름 · 분류로 짐작합니다.
const BY_SPRITE: Record<string, string> = {
  e01: 'cytometer', e02: 'sorter', e03: 'cytometer', e04: 'chromium', e05: 'analyzer', e06: 'sequencer', e07: 'confocal', e08: 'scanner',
  e09: 'analyzer', e10: 'qpcr', e11: 'reader', e12: 'benchtop', e13: 'analyzer', e14: 'cryostat', e15: 'microtome', e16: 'benchtop',
  e17: 'nanodrop', e18: 'imager', e19: 'qpcr', e20: 'benchtop', e21: 'small', e22: 'small', e23: 'small', e24: 'behavior', e25: 'uv',
  e26: 'incubator', e27: 'bsc', e28: 'freezer', e29: 'spark', e30: 'tower',
  microscope: 'confocal', m_inverted: 'widefield', m_box: 'boxscope', m_stereo: 'stereo',
  server: 'rack', s_gpu: 'rack', s_mini: 'rack', storage: 'rack'
};
const RACK_SUB: Record<string, string> = { server: 'cpu', s_gpu: 'gpu', s_mini: 'mini', storage: 'nas' };
export function shapeOf(e: { type: string; name: string; attrs?: Record<string, string> }): { shape: string; sub: string } {
  const sprite = e.attrs?.sprite || '', text = e.name + ' ' + (e.attrs?.class || '') + ' ' + (e.attrs?.kind || '');
  if (sprite === 'm_box' || (e.type === 'microscope' && !BY_SPRITE[sprite])) {
    if (/light ?sheet|광시트/i.test(text)) return { shape: 'lightsheet', sub: '' };
    if (/FVMPE|이광자|two.?photon|multiphoton/i.test(text)) return { shape: 'twophoton', sub: '' };
  }
  if (BY_SPRITE[sprite]) return { shape: BY_SPRITE[sprite], sub: RACK_SUB[sprite] || sprite };
  if (e.type === 'server') return { shape: /워크스테이션|workstation/i.test(text) ? 'tower' : 'rack', sub: 'cpu' };
  if (e.type === 'microscope') return { shape: /실체|stereo/i.test(text) ? 'stereo' : /스캐너|scanner/i.test(text) ? 'scanner' : 'widefield', sub: '' };
  if (/냉동|freezer/i.test(text)) return { shape: 'freezer', sub: '' };
  if (/인큐베이터|incubator/i.test(text)) return { shape: 'incubator', sub: '' };
  if (/안전작업대|biosafety|BSC/i.test(text)) return { shape: 'bsc', sub: '' };
  if (/원심|centrifuge/i.test(text)) return { shape: 'centrifuge', sub: '' };
  if (/시퀀서|sequencer|NovaSeq|NextSeq/i.test(text)) return { shape: 'sequencer', sub: '' };
  if (/유세포|cytomet|flow/i.test(text)) return { shape: 'cytometer', sub: '' };
  if (/PCR|cycler/i.test(text)) return { shape: 'qpcr', sub: '' };
  return { shape: 'benchtop', sub: '' };
}
// 가구 → SVG 도형.
export const ITEM_SHAPE: Record<string, string> = {
  f_bench: 'bench', f_bench_shelf: 'benchshelf', f_desk: 'desk', f_cabinet: 'cabinet', f_hood: 'fumehood', f_sink: 'sink',
  f_fridge: 'fridge', f_ln2: 'ln2', f_cage: 'cagerack', f_table: 'meetingtable', f_board: 'board', f_shelf: 'shelving'
};
const STORE_ITEMS = new Set(['f_cabinet', 'f_fridge', 'f_ln2']), STORE_SHAPES = new Set(['freezer']);
// 방의 쓰임에서 읽는 출입 표시입니다. 생물안전 2등급은 늘 'BSL-2', 동물실은 지금 보는 사람이 들어갈 교육을 받지 않았을 때만 '제한'(0.23.0).
const badgeOf = (r: LabRoom, use: string, ok?: boolean) => /생물안전\s*2|BSL-?2/i.test(use) ? 'BSL-2' : r.kind === 'animal' && !ok ? '제한' : '';

// editing이 참이면 사람을 '지금 있는 곳'이 아니라 자기 자리에 둡니다(끌어 옮길 수 있게).
// 도면에서 만든 배치 초안을 미리 그릴 때는 draft로 아직 온톨로지에 없는 방의 이름(names) · 새 방과 장비(extra) · 그 초안의 복도(halls)를 받습니다.
export type Draft = { names?: Record<string, string>; extra?: Entity[]; halls?: { name: string; x: number; y: number; w: number; h: number }[] };
export function buildScene(w: Workspace, layout: LabLayout, editing: boolean, draft: Draft = {}): Scene {
  const names = draft.names || {}, ents = [...w.onto.entities, ...(draft.extra || [])].filter(e => e.status === 'confirmed'), byId = new Map(ents.map(e => [e.id, e]));
  const rels = w.onto.relations.filter(r => r.status === 'confirmed');
  const outOf = new Map<string, { type: string; to: string }[]>(), inOf = new Map<string, { type: string; from: string }[]>();
  for (const r of rels) { (outOf.get(r.from) || outOf.set(r.from, []).get(r.from)!).push(r); (inOf.get(r.to) || inOf.set(r.to, []).get(r.to)!).push(r); }
  const out = (id: string, type: string) => (outOf.get(id) || []).filter(r => r.type === type).map(r => byId.get(r.to)).filter(Boolean) as Entity[];
  const inn = (id: string, type: string) => (inOf.get(id) || []).filter(r => r.type === type).map(r => byId.get(r.from)).filter(Boolean) as Entity[];

  // 오늘 누가 어느 장비 앞에 있는가: 예약이 먼저, 그다음 오늘 날짜의 실행(0.8.0부터의 규칙 그대로).
  const t = today(), using = new Map<string, { at: string; doing: string }>();
  const todays = ents.filter(e => e.type === 'reservation' && String(e.attrs?.start || '').startsWith(t));
  for (const rv of todays) {
    const eq = out(rv.id, 'reserves')[0], who = out(rv.id, 'reserved_by')[0];
    if (eq && who && !using.has(who.id)) using.set(who.id, { at: eq.id, doing: eq.name + ' 예약 ' + rv.attrs.start.slice(11) + '–' + String(rv.attrs.end).slice(11) });
  }
  for (const run of ents.filter(e => e.type === 'run' && e.attrs?.date === t)) {
    const eq = out(run.id, 'uses').find(x => INSTRUMENT_TYPES.includes(x.type)) || inn(run.id, 'job_of').flatMap(j => out(j.id, 'runs_on'))[0], who = out(run.id, 'performed_by')[0];
    if (eq && who && !using.has(who.id)) using.set(who.id, { at: eq.id, doing: run.name + ' · ' + (run.attrs.status || '계획') });
  }

  // 시약 분류마다의 재고(시약장 하나가 시약 Bot 하나를 맡습니다).
  const stock = new Map<string, { low: number; bad: number; soon: number; total: number; first?: string }>();
  for (const lot of ents.filter(e => e.type === 'lot' && e.attrs?.quantity !== '0')) {
    const reagent = out(lot.id, 'lot_of')[0], cls = reagent?.attrs?.class;
    if (!cls) continue;
    const s = stock.get(cls) || stock.set(cls, { low: 0, bad: 0, soon: 0, total: 0 }).get(cls)!, st = statusOf(lot) as { level: string; soon?: boolean }, lv = st.level;
    s.total++; if (st.soon) s.soon++; else if (lv === 'warn') s.low++; if (lv === 'bad') s.bad++; s.first ||= reagent.id;
  }
  const volumes = ents.filter(e => e.type === 'storage' && !e.attrs?.location);

  const things = new Map<string, Thing>(), rooms = new Map<string, RoomView>();
  for (const [id, r] of Object.entries(layout.rooms)) {
    const e = byId.get(id) || (names[id] ? { id, type: 'room', name: names[id], attrs: {}, status: 'confirmed', sources: [], createdBy: '', history: [] } as Entity : undefined);
    if (!e) continue;
    const use = e.attrs?.use || '';
    rooms.set(id, { id, e, name: plain(e.name), code: codeOf(e.name), use, r, things: [], issues: 0, equip: 0, people: 0, volumes: [], badge: badgeOf(r, use, w.entry?.[id]?.ok), manager: out(id, 'managed_by')[0], doors: [], walls: [], curbs: [] });
  }
  const add = (th: Thing) => { const room = rooms.get(th.room); if (!room) return; room.things.push(th); things.set(th.key, th); };

  for (const it of layout.items) {
    const [iw, ih] = spanOf(it) as [number, number], def = (ITEMS as Record<string, { label: string }>)[it.kind];
    const base = { key: it.id, room: it.room, x: it.x, y: it.y, w: iw, h: ih, turn: !!it.turn, shape: ITEM_SHAPE[it.kind] || 'shelving', sub: it.kind, facing: (it.turn ? 'E' : 'S') as Edge, sprite: it.kind, item: it, store: STORE_ITEMS.has(it.kind) };
    if (it.bind) {
      const s = stock.get(it.bind) || { low: 0, bad: 0, soon: 0, total: 0 }, level: Level = s.bad ? 'bad' : s.low || s.soon ? 'warn' : '', n = s.bad + s.low + s.soon;
      add({ ...base, kind: 'cab', sub: 'reagent', name: it.bind + ' 시약', level, tone: level || 'none',
        label: n ? [s.bad && '유효기간 지남 ' + s.bad, s.soon && '유효기간 임박 ' + s.soon, s.low && '재고 부족 ' + s.low].filter(Boolean).join(' · ') : 'Lot ' + s.total + '개',
        badge: n ? String(n) : undefined, talk: s.first, lots: s, bot: n ? 'stock' : undefined });
    } else add({ ...base, kind: 'item', name: def?.label || '가구', level: '', tone: 'none', label: '' });
  }
  // 고침 11: 사람은 지금 연구실에 있는 사람만 세웁니다(각자 알린 것 · 예약 · 실행에서 셈한 w.presence). 편집할 때는 모두 자기 자리에 둡니다.
  const where = new Map((editing ? [] : w.presence || []).map(x => [x.id, x]));
  const people: Thing[] = [];
  for (const [id, s] of Object.entries(layout.spots)) {
    const e = byId.get(id);
    if (!e) continue;
    if (e.type === 'person') {
      const th: Thing = { key: id, kind: 'person', room: s.room, x: s.x, y: s.y, w: 1, h: 1, turn: false, shape: 'person', sub: '', facing: 'S', sprite: spriteOf(e), name: e.name, level: '', tone: 'none', label: e.attrs?.role || '', e, talk: id, store: false };
      const x = where.get(id), u = editing ? undefined : using.get(id);
      if (x && x.state !== 'in') continue;
      if (x) { th.doing = x.doing + (x.from === 'booking' ? ' 예약' : ''); if (x.using) th.using = x.using; else if (x.room && !x.desk && layout.rooms[x.room.id]) { th.room = x.room.id; th.x = -1; } }
      else if (u) { th.doing = u.doing; th.using = u.at; }
      people.push(th); continue;
    }
    if (!PLACED_TYPES.includes(e.type)) continue;
    const st = statusOf(e), { shape, sub } = shapeOf(e), level = st.level as Level;
    add({ key: id, kind: 'equip', room: s.room, x: s.x, y: s.y, w: 1, h: 1, turn: false, shape, sub, facing: 'S', sprite: spriteOf(e), name: e.name, level, tone: bad(level) ? level as Tone : 'ok', label: st.label, e, talk: id, store: STORE_SHAPES.has(shape),
      bot: bad(level) ? (INSTRUMENT_TYPES.includes(e.type) ? 'equip' : e.type === 'server' ? 'server' : 'check') : undefined });
  }

  // 사람의 바닥 자리: 오늘 장비를 쓰는 사람은 그 장비 앞(통로 줄)에, 책상 칸에 있는 사람은 그 책상의 의자에, 나머지는 칸 가운데에 섭니다.
  const deskAt = (room: string, x: number, y: number) => layout.items.find(it => it.room === room && (ITEMS as Record<string, { seat?: boolean }>)[it.kind]?.seat && (() => { const [dw, dh] = spanOf(it) as [number, number]; return x >= it.x && x < it.x + dw && y >= it.y && y < it.y + dh; })());
  const beside = new Map<string, Thing[]>(), atDesk = new Map<LabItem, Thing[]>();
  // 자기 자리가 아닌 방에 있다고 알린 사람은 그 방의 빈 바닥에 세웁니다(문에서 먼 앞쪽부터, 서로 떨어지게).
  for (const p of people) if (p.x < 0) {
    const R = layout.rooms[p.room], full = new Set<string>(), put = (x: number, y: number, w0: number, h0: number) => { for (let i = 0; i < w0; i++) for (let j = 0; j < h0; j++) full.add((x + i) + ',' + (y + j)); };
    for (const th of things.values()) if (th.room === p.room) put(th.x, th.y, th.w, th.h);
    for (const o of people) if (o !== p && o.room === p.room && o.x >= 0) put(o.x, o.y, 1, 1);
    const cells: { x: number; y: number; d: number }[] = [];
    for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) if (!full.has(x + ',' + y)) cells.push({ x, y, d: Math.abs(x + 0.5 - R.w / 2) + Math.abs(y + 0.5 - R.h * 0.62) });
    const c = cells.sort((a, b) => a.d - b.d)[0] || { x: Math.floor(R.w / 2), y: Math.floor(R.h / 2) };
    p.x = c.x; p.y = c.y;
  }
  for (const p of people) {
    const eq = p.using ? things.get(p.using) : undefined, R = layout.rooms[eq ? eq.room : p.room];
    if (!R) continue;
    const desk = eq ? undefined : deskAt(p.room, p.x, p.y);
    if (eq) { p.room = eq.room; p.pos = { x: R.x + eq.x + 0.5, y: R.y + eq.y + 1.3 }; (beside.get(eq.key) || beside.set(eq.key, []).get(eq.key)!).push(p); }
    else if (desk) { p.seated = true; (atDesk.get(desk) || atDesk.set(desk, []).get(desk)!).push(p); }
    else p.pos = { x: R.x + p.x + 0.5, y: R.y + p.y + 0.55 };
    add(p);
  }
  // 책상의 의자는 책상 앞(돌려 놓았으면 오른쪽) 가운데에 하나 있습니다. 한 책상에 둘이 앉으면 각자 자기 칸 앞에 앉습니다.
  for (const [desk, list] of atDesk) {
    const R = layout.rooms[desk.room], [dw, dh] = spanOf(desk) as [number, number], one = list.length === 1, th = things.get(desk.id);
    if (th) th.lit = true;
    for (const p of list) p.pos = desk.turn ? { x: R.x + desk.x + dw + 0.34, y: R.y + (one ? desk.y + dh / 2 : p.y + 0.5) } : { x: R.x + (one ? desk.x + dw / 2 : p.x + 0.5), y: R.y + desk.y + dh + 0.34 };
  }
  // 같은 장비 앞에 둘 이상 서 있으면 옆으로 벌립니다. 장비에는 쓰는 사람의 이름을 적어 둡니다.
  for (const [key, list] of beside) {
    list.forEach((p, i) => { p.pos = { x: p.pos!.x + (i - (list.length - 1) / 2) * 0.62, y: p.pos!.y }; });
    const eq = things.get(key)!; eq.user = list.map(p => p.name).join(' · ');
    if (eq.tone === 'ok') eq.tone = 'busy';
  }

  // 서버실: 자리가 정해지지 않은 스토리지 볼륨은 서버실이 맡습니다(가장 찬 볼륨의 사용률을 스토리지 서버에 붙입니다).
  const serverRoom = [...rooms.values()].find(r => r.r.kind === 'server');
  if (serverRoom && volumes.length) {
    serverRoom.volumes = volumes;
    const worst = volumes.map(v => statusOf(v)).sort((a, b) => (b.fill || 0) - (a.fill || 0))[0];
    const nas = serverRoom.things.find(th => th.kind === 'equip' && th.sub === 'nas') || serverRoom.things.find(th => th.kind === 'equip');
    if (nas && worst?.fill !== undefined) {
      nas.badge = Math.round(worst.fill * 100) + '%';
      if (bad(worst.level as Level) && !bad(nas.level)) { nas.level = worst.level as Level; nas.tone = nas.level as Tone; nas.label = '데이터 서버 ' + worst.label; nas.bot = 'server'; }
    }
  }
  for (const room of rooms.values()) {
    room.equip = room.things.filter(th => th.kind === 'equip').length;
    room.people = room.things.filter(th => th.kind === 'person').length;
    room.issues = room.things.reduce((n, th) => n + (th.kind === 'cab' ? (th.lots!.low + th.lots!.bad + (th.lots!.soon || 0)) : th.kind === 'equip' && bad(th.level) ? 1 : 0), 0);
  }

  // 복도: 미리보기 중이면 초안의 복도, 도면으로 배치했으면 저장된 복도(layout.halls), 아니면 처음 배치의 복도입니다.
  const shell = buildShell(layout, rooms, draft.halls || layout.halls || HALLS);
  const all = [...things.values()];
  return {
    issues: [...rooms.values()].reduce((n, r) => n + r.issues, 0), present: w.presence ? w.presence.filter(x => x.state === 'in').length : people.length, booked: people.filter(p => p.using).length, busy: all.filter(th => th.kind === 'equip' && th.user).length,
    reservations: todays.length, bots: all.filter(th => th.bot).length, total: { people: w.presence?.length || people.length, equip: all.filter(th => th.kind === 'equip').length },
    things, rooms, ...shell
  };
}

// 건물의 껍데기: 바닥판의 범위, 방마다의 문 · 벽, 복도 쪽 바깥벽과 입구.
// - 건물은 방과 처음 배치의 복도를 모두 담는 네모입니다. 방이 덮지 않은 칸은 복도 · 홀입니다.
// - 문은 복도 · 홀로 난 변 가운데, 안쪽 칸이 비어 있는 곳에 하나 냅니다(복도 쪽 변이 여럿이면 열린 칸이 많은 변).
// - 벽은 북쪽 · 서쪽 변에 높게, 남쪽 · 동쪽 변에 낮은 턱으로 그립니다(안을 들여다보도록 앞쪽을 잘라 낸 모습). 이웃한 방이 높은 벽을 세우는 변은 비웁니다.
function buildShell(layout: LabLayout, rooms: Map<string, RoomView>, corridors: NonNullable<Draft['halls']>) {
  const R = [...rooms.values()].map(v => v.r), list = [...R, ...corridors];
  const box: Box = list.length ? { x0: Math.min(...list.map(r => r.x)), y0: Math.min(...list.map(r => r.y)), x1: Math.max(...list.map(r => r.x + r.w)), y1: Math.max(...list.map(r => r.y + r.h)) } : { x0: 0, y0: 0, x1: 10, y1: 8 };
  const inRoom = (cx: number, cy: number) => R.some(r => cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h);
  const open = (cx: number, cy: number) => cx >= box.x0 && cx < box.x1 && cy >= box.y0 && cy < box.y1 && !inRoom(cx, cy);
  const ORDER: Edge[] = ['S', 'N', 'W', 'E'];
  for (const room of rooms.values()) {
    const r = room.r, taken = cellsOf(layout, room.id).taken as Set<string>;
    const cand: Record<Edge, { at: number; free: boolean }[]> = { N: [], S: [], W: [], E: [] };
    for (let i = 0; i < r.w; i++) {
      if (open(r.x + i, r.y + r.h)) cand.S.push({ at: r.x + i, free: !taken.has(i + ',' + (r.h - 1)) });
      if (open(r.x + i, r.y - 1)) cand.N.push({ at: r.x + i, free: !taken.has(i + ',0') });
    }
    for (let j = 0; j < r.h; j++) {
      if (open(r.x - 1, r.y + j)) cand.W.push({ at: r.y + j, free: !taken.has('0,' + j) });
      if (open(r.x + r.w, r.y + j)) cand.E.push({ at: r.y + j, free: !taken.has((r.w - 1) + ',' + j) });
    }
    const edge = [...ORDER].sort((a, b) => cand[b].length - cand[a].length || ORDER.indexOf(a) - ORDER.indexOf(b))[0];
    if (cand[edge].length) {
      const c = cand[edge], mid = (c[0].at + c[c.length - 1].at) / 2, pool = c.some(v => v.free) ? c.filter(v => v.free) : c;
      const at = pool.reduce((m, v) => Math.abs(v.at - mid) < Math.abs(m.at - mid) - 1e-6 ? v : m).at;
      room.doors.push({ edge, a: at + 0.12, b: at + 0.88 });
    }
    const cut = (e: Edge) => room.doors.filter(d => d.edge === e).map(d => [d.a, d.b] as [number, number]);
    const below = R.filter(o => o !== r && o.y === r.y + r.h).map(o => [o.x, o.x + o.w] as [number, number]);
    const right = R.filter(o => o !== r && o.x === r.x + r.w).map(o => [o.y, o.y + o.h] as [number, number]);
    for (const [a, b] of sub(r.x, r.x + r.w, cut('N'))) room.walls.push({ edge: 'N', a, b });
    for (const [a, b] of sub(r.y, r.y + r.h, cut('W'))) room.walls.push({ edge: 'W', a, b });
    for (const [a, b] of sub(r.x, r.x + r.w, [...below, ...cut('S')])) room.curbs.push({ edge: 'S', a, b });
    for (const [a, b] of sub(r.y, r.y + r.h, [...right, ...cut('E')])) room.curbs.push({ edge: 'E', a, b });
  }
  // 바깥벽: 건물 가장자리 가운데 방이 서지 않은 곳(복도 끝). 서쪽 바깥벽의 가장 긴 구간 가운데에 입구를 냅니다.
  const edgeOf = (e: Edge) => e === 'N' ? R.filter(r => r.y === box.y0).map(r => [r.x, r.x + r.w] as [number, number]) : e === 'S' ? R.filter(r => r.y + r.h === box.y1).map(r => [r.x, r.x + r.w] as [number, number])
    : e === 'W' ? R.filter(r => r.x === box.x0).map(r => [r.y, r.y + r.h] as [number, number]) : R.filter(r => r.x + r.w === box.x1).map(r => [r.y, r.y + r.h] as [number, number]);
  const outside: Scene['outside'] = { walls: [], curbs: [] };
  const west = sub(box.y0, box.y1, edgeOf('W')).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
  if (west && west[1] - west[0] >= 3) { const m = (west[0] + west[1]) / 2; outside.door = { edge: 'W', at: box.x0, a: m - 1, b: m + 1 }; }
  for (const [a, b] of sub(box.x0, box.x1, edgeOf('N'))) outside.walls.push({ edge: 'N', at: box.y0, a, b });
  for (const [a, b] of sub(box.y0, box.y1, [...edgeOf('W'), ...(outside.door ? [[outside.door.a, outside.door.b] as [number, number]] : [])])) outside.walls.push({ edge: 'W', at: box.x0, a, b });
  for (const [a, b] of sub(box.x0, box.x1, edgeOf('S'))) outside.curbs.push({ edge: 'S', at: box.y1, a, b });
  for (const [a, b] of sub(box.y0, box.y1, edgeOf('E'))) outside.curbs.push({ edge: 'E', at: box.x1, a, b });
  const halls = corridors.filter(h => !R.some(r => r.x < h.x + h.w && h.x < r.x + r.w && r.y < h.y + h.h && h.y < r.y + r.h));
  return { box, outside, halls };
}
