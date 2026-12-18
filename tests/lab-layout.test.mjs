// 0.15.0 · 0.16.0 · 0.17.0 시험: 연구실 배치와 편집. 처음 배치가 한 층 건물로 온전한지(방이 벽을 나눠 줄지어 서고, 모든 방에 복도로 난 문 자리가 있는지),
// 방 · 기기 · 가구 · 사람을 놓고 옮기는 작업이 온톨로지와 어긋나지 않는지, 권한 없는 편집을 서버가 거절하는지, 되돌리기가 직전부터 차례로 돌아가는지,
// 새로 읽어도 그대로인지, 옛 배치(0.15.0 층별 · 0.16.0 한 판)를 새 건물로 옮기는지, 그리고 화면의 등각 투영(src/lab/iso.ts)이 칸 ↔ 화면을 어긋남 없이 오가는지 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { seedLab } from '../server/seed.mjs';
import { createApp } from '../server/index.mjs';
import { ontologyAction } from '../server/ontology.mjs';
import { ensureLayout, layoutView, LAB_ACTIONS } from '../server/layout.mjs';
import { scopeFor, guard } from '../server/scope.mjs';
import { ACTION_POLICY } from '../server/policy.mjs';
import { PLACED_TYPES } from '../shared/schema.mjs';
import { ROOM_KINDS, ROOM_KIND_IDS, ITEMS, ITEM_IDS, SHAPES, PLAN, HALLS, GAP, LAYOUT_V, spanOf, roomsClash, fits, freeCell, cellsOf, syncLayout } from '../shared/lab-layout.mjs';
import { projector, unproject, depthSort, subtract, U } from '../src/lab/iso.ts';
import { view } from '../shared/graph.mjs';
import { listBots, botFor } from '../shared/bots.mjs';
import { enter } from './enter.mjs';

const lab = () => { const w = seedLab(); return { w, o: w.onto, me: w.members[0].id, L: ensureLayout(w) }; };
const live = (o, type) => o.entities.filter(e => (Array.isArray(type) ? type.includes(e.type) : e.type === type) && e.status === 'confirmed');
const byName = (o, name) => o.entities.find(e => e.name === name && e.status === 'confirmed');
const roomNamed = (o, part) => live(o, 'room').find(e => e.name.includes(part));
const act = (x, type, payload) => ontologyAction(x.w, x.me, type, payload, 'owner');
const person = (w, name) => w.onto.entities.find(e => e.type === 'person' && e.name === name);
const as = (w, name) => { const me = w.members[0].id; w.viewAs = { [me]: person(w, name).id }; return scopeFor(w, me, 'owner'); };
const locatedIn = (o, id) => o.relations.filter(r => r.type === 'located_in' && r.from === id && r.status === 'confirmed').map(r => r.to);
// 방 안에서 겹친 칸이 있는지: 장비 · 가구가 차지한 칸을 모두 모아 같은 칸이 두 번 나오면 겹친 것입니다(사람은 책상 칸에 앉으므로 따로 봅니다).
function overlaps(L, roomId) {
  const seen = new Set(), out = [];
  const put = (x, y, w0 = 1, h0 = 1) => { for (let dx = 0; dx < w0; dx++) for (let dy = 0; dy < h0; dy++) { const k = (x + dx) + ',' + (y + dy); if (seen.has(k)) out.push(k); seen.add(k); } };
  for (const it of L.items.filter(i => i.room === roomId)) put(it.x, it.y, ...spanOf(it));
  for (const s of Object.values(L.spots).filter(s => s.room === roomId && !s.who)) put(s.x, s.y);
  return out;
}

test('처음 배치: 방 15곳이 한 층 건물에 겹치지 않게 줄지어 서고, 장비 43대와 사람 18명이 모두 자리를 가지며 장비의 방은 온톨로지의 위치와 같습니다', () => {
  const { o, L } = lab(), rooms = live(o, 'room'), placed = live(o, PLACED_TYPES), people = live(o, 'person');
  assert.deepEqual([rooms.length, placed.length, people.length], [15, 43, 18]);
  assert.equal(L.v, LAYOUT_V); assert.equal(LAYOUT_V, 3); assert.equal(GAP, 0);
  assert.deepEqual(Object.keys(L.rooms).sort(), rooms.map(r => r.id).sort(), '방마다 배치가 있습니다');
  assert.equal(PLAN.length, 15); for (const p of PLAN) assert.ok(byName(o, p.name), '처음 배치의 방 이름: ' + p.name);
  // 한 층 건물: 어느 두 방도 겹치지 않고(벽을 나눠 맞붙는 것은 됩니다), 복도 위에는 방이 없으며, 방과 복도가 28 × 22칸 네모를 빈틈없이 채웁니다.
  for (const a of rooms) for (const b of rooms) if (a.id < b.id) assert.equal(roomsClash(L.rooms[a.id], L.rooms[b.id]), false, a.name + ' × ' + b.name);
  for (const h of HALLS) for (const r of rooms) assert.equal(roomsClash(h, L.rooms[r.id], 0), false, h.name + ' × ' + r.name);
  const all = [...rooms.map(r => L.rooms[r.id]), ...HALLS], area = all.reduce((n, r) => n + r.w * r.h, 0);
  assert.deepEqual([Math.min(...all.map(r => r.x)), Math.min(...all.map(r => r.y)), Math.max(...all.map(r => r.x + r.w)), Math.max(...all.map(r => r.y + r.h)), area], [0, 0, 28, 22, 28 * 22]);
  const touching = rooms.filter(a => rooms.some(b => b !== a && (L.rooms[a.id].x + L.rooms[a.id].w === L.rooms[b.id].x || L.rooms[a.id].y + L.rooms[a.id].h === L.rooms[b.id].y)));
  assert.ok(touching.length >= 12, '방은 벽을 나눠 줄지어 섭니다');
  // 문 자리: 모든 방에 복도로 난 변이 있고, 그 변 안쪽에 비어 있는 칸이 하나 이상 있습니다(화면이 그 칸 앞에 문을 냅니다).
  const inHall = (cx, cy) => HALLS.some(h => cx >= h.x && cx < h.x + h.w && cy >= h.y && cy < h.y + h.h);
  for (const r of rooms) {
    const R = L.rooms[r.id], taken = cellsOf(L, r.id).taken, cand = [];
    for (let i = 0; i < R.w; i++) { if (inHall(R.x + i, R.y + R.h)) cand.push([i, R.h - 1]); if (inHall(R.x + i, R.y - 1)) cand.push([i, 0]); }
    for (let j = 0; j < R.h; j++) { if (inHall(R.x - 1, R.y + j)) cand.push([0, j]); if (inHall(R.x + R.w, R.y + j)) cand.push([R.w - 1, j]); }
    assert.ok(cand.some(([x, y]) => !taken.has(x + ',' + y)), r.name + ' 문 자리');
  }
  // 쓰임이 가까운 방끼리 같은 복도에 붙어 있습니다(복도의 위나 아래 변에 맞닿고, 가로로 복도와 겹칩니다).
  const onHall = (part, hall) => { const r = L.rooms[roomNamed(o, part).id], h = HALLS.find(x => x.name === hall); return (r.y + r.h === h.y || r.y === h.y + h.h) && r.x < h.x + h.w && h.x < r.x + r.w; };
  for (const part of ['세포배양실', '시료보관실', '분자실험실', '유세포분석실', '조직실', '영상실', '공동기기실', '유전체 핵심시설']) assert.ok(onHall(part, '실험 복도'), part + ' → 실험 복도');
  for (const part of ['연구원실', '교수실', '행정실', '세미나실', '동물실험실', '행동분석실', '서버실']) assert.ok(onHall(part, '사무 복도'), part + ' → 사무 복도');
  // 정면 시점이라 처음 배치에는 돌려 놓은 가구가 없습니다.
  assert.equal(L.items.filter(it => it.turn).length, 0);
  // 장비: 모두 자리가 있고, 그 방은 위치 글자 · 위치 관계와 같습니다.
  for (const e of placed) {
    const s = L.spots[e.id]; assert.ok(s, e.name + ' 자리');
    const room = rooms.find(r => r.id === s.room);
    assert.equal(room.name, e.attrs.location, e.name); assert.deepEqual(locatedIn(o, e.id), [room.id], e.name);
  }
  // 사람: 모두 자리가 있고, 책상 칸에 앉아 있습니다(한 책상에 한 사람).
  const desks = new Set();
  for (const p of people) {
    const s = L.spots[p.id]; assert.ok(s?.who, p.name + ' 자리');
    const desk = L.items.find(it => it.room === s.room && ITEMS[it.kind].seat && s.x >= it.x && s.x < it.x + spanOf(it)[0] && s.y >= it.y && s.y < it.y + spanOf(it)[1]);
    assert.ok(desk, p.name + ' 책상'); assert.ok(!desks.has(desk.id), '한 책상에 한 사람'); desks.add(desk.id);
  }
  assert.equal(L.spots[person({ onto: o }, '김 교수').id].room, roomNamed(o, '교수실').id, '교수는 교수실에');
  // 방 안: 모든 것이 방 안쪽에 있고, 장비와 가구가 같은 칸을 쓰지 않습니다.
  for (const r of rooms) {
    const R = L.rooms[r.id];
    assert.ok(ROOM_KIND_IDS.includes(R.kind), r.name);
    for (const it of L.items.filter(i => i.room === r.id)) { const [w0, h0] = spanOf(it); assert.ok(ITEM_IDS.includes(it.kind) && it.x >= 0 && it.y >= 0 && it.x + w0 <= R.w && it.y + h0 <= R.h, r.name + ' ' + it.kind); }
    for (const [id, s] of Object.entries(L.spots)) if (s.room === r.id) assert.ok(s.x >= 0 && s.y >= 0 && s.x < R.w && s.y < R.h, r.name + ' ' + id);
    assert.deepEqual(overlaps(L, r.id), [], r.name + ' 안에서 겹친 칸');
  }
  // 시약장 다섯은 시약 Bot의 묶음(분류)마다 하나씩입니다.
  const cabs = L.items.filter(it => it.bind);
  assert.equal(cabs.length, 5); assert.equal(new Set(cabs.map(c => c.bind)).size, 5); assert.ok(cabs.every(c => c.room === roomNamed(o, '시료보관실').id));
  // 다시 맞춰도 바뀌지 않고(같은 자료면 같은 배치), 화면에 보내는 배치는 저장본을 고치지 않습니다.
  assert.equal(syncLayout(L, o.entities).changed, false);
  const v = layoutView({ onto: o, layout: L }, null);
  assert.deepEqual([Object.keys(v.rooms).length, Object.keys(v.spots).length, v.items.length, v.undo, v.last], [15, 61, L.items.length, 0, '']);
});

test('방 추가 · 이동 · 크기 · 삭제: 판 전체에서 겹치면 거절하고, 방은 온톨로지의 방 객체이며 시설 Bot이 함께 생깁니다', () => {
  const x = lab(), { w, o, L } = x, before0 = live(o, 'room').length;
  // 겹침: 분자실험실 자리에 걸치면 거절합니다. 0.17.0부터 벽을 맞대는 자리(겹치지 않고 맞붙은 자리)는 됩니다.
  const mol = roomNamed(o, '분자실험실'), M = L.rooms[mol.id];
  assert.throws(() => act(x, 'lab.addroom', { kind: 'wet', x: M.x + 1, y: M.y + 1 }), /겹칩니다/);
  assert.throws(() => act(x, 'lab.addroom', { kind: 'office', x: M.x + M.w - 1, y: M.y }), /겹칩니다/, '한 칸만 걸쳐도 겹침');
  const flowR = L.rooms[roomNamed(o, '유세포분석실').id], beside = act(x, 'lab.addroom', { kind: 'office', x: flowR.x + flowR.w, y: flowR.y, name: '맞붙은 방' });
  assert.deepEqual([L.rooms[beside].x, L.rooms[beside].y], [flowR.x + flowR.w, flowR.y], '벽을 맞대고 붙은 방');
  act(x, 'lab.undo', {});
  const animal = L.rooms[roomNamed(o, '동물실험실').id];
  assert.throws(() => act(x, 'lab.addroom', { kind: 'office', x: animal.x, y: animal.y }), /겹칩니다/, '0.15.0에서 다른 층이던 방의 자리도 겹침');
  assert.throws(() => act(x, 'lab.addroom', { kind: 'pool', x: 0, y: 40 }), /방 종류/);
  assert.equal(live(o, 'room').length, before0, '거절된 작업은 아무것도 남기지 않습니다');
  // 빈자리(판 오른쪽)에는 놓입니다. 이름을 주지 않으면 '새 사무실'처럼 붙고, 층 속성은 두지 않습니다.
  const id = act(x, 'lab.addroom', { kind: 'office', x: 40, y: 0 });
  const room = o.entities.find(e => e.id === id);
  assert.deepEqual([room.type, room.status, room.name, room.attrs.floor, room.attrs.use], ['room', 'confirmed', '새 사무실', undefined, ROOM_KINDS.office.use]);
  assert.deepEqual({ ...L.rooms[id] }, { x: 40, y: 0, w: ROOM_KINDS.office.size[0], h: ROOM_KINDS.office.size[1], kind: 'office' });
  assert.equal(L.items.filter(it => it.room === id).length, ROOM_KINDS.office.items.length, '기본 가구가 함께 놓입니다');
  assert.deepEqual(overlaps(L, id), []);
  assert.ok(listBots(view(o)).groups.find(g => g.kind === 'room').bots.some(b => b.target === id), '새 방의 시설 Bot');
  assert.equal(act(x, 'lab.addroom', { kind: 'office', x: 40, y: 40 }) !== id && byName(o, '새 사무실 2').type, 'room', '두 번째는 번호가 붙습니다');
  // 종류마다의 기본 가구는 모두 방 안에 들어가고 돌려 놓은 것이 없습니다(정면 시점).
  for (const k of ROOM_KIND_IDS) for (const [it, ix, iy, turn] of ROOM_KINDS[k].items) { const [iw, ih] = spanOf({ kind: it, turn }); assert.ok(!turn && ix + iw <= ROOM_KINDS[k].size[0] && iy + ih <= ROOM_KINDS[k].size[1], k + ' ' + it); }
  // 이름
  act(x, 'lab.editroom', { id, name: '분석실(B212)' });
  assert.equal(room.name, '분석실(B212)'); assert.equal(room.history.at(-1).name, '새 사무실');
  assert.throws(() => act(x, 'lab.editroom', { id, name: mol.name }), /같은 이름/);
  // 이동: 다른 방 위로는 못 가고, 빈 곳으로는 갑니다.
  assert.throws(() => act(x, 'lab.editroom', { id, x: M.x + 2, y: M.y + 2 }), /겹칩니다/);
  act(x, 'lab.editroom', { id, x: 48, y: 2 });
  assert.deepEqual([L.rooms[id].x, L.rooms[id].y], [48, 2]);
  // 크기: 키우고, 안에 있는 가구가 나갈 만큼은 줄이지 못합니다.
  act(x, 'lab.editroom', { id, w: 8, h: 7 });
  assert.deepEqual([L.rooms[id].w, L.rooms[id].h], [8, 7]);
  assert.throws(() => act(x, 'lab.editroom', { id, w: 3, h: 3 }), /방 밖으로/);
  assert.throws(() => act(x, 'lab.editroom', { id, w: 99 }), /크기/);
  // 층은 더 이상 편집하지 않습니다: floor를 보내도 방의 속성 · 자리는 그대로입니다.
  act(x, 'lab.editroom', { id, floor: '3층' });
  assert.equal(room.attrs.floor, undefined); assert.deepEqual([L.rooms[id].x, L.rooms[id].y], [48, 2]);
  // 삭제: 장비나 사람이 있으면 거절하고, 비어 있으면 방 객체를 지우지 않고 거절 상태로 둡니다.
  assert.throws(() => act(x, 'lab.droproom', { id: mol.id }), /장비나 사람/);
  assert.throws(() => act(x, 'lab.droproom', { id: roomNamed(o, '교수실').id }), /장비나 사람/);
  act(x, 'lab.droproom', { id });
  assert.equal(room.status, 'rejected'); assert.equal(L.rooms[id], undefined); assert.equal(L.items.filter(it => it.room === id).length, 0);
  assert.throws(() => act(x, 'lab.editroom', { id, x: 50 }), /방을 찾을 수 없습니다/);
  assert.ok(w.audit.some(a => a.action === '방 추가') && w.audit.some(a => a.action === '방 치움'), '감사 기록');
});

test('옛 배치(0.15.0 층별 · 0.16.0 한 판)를 읽으면 한 층 건물로 옮깁니다: 처음 배치표의 방은 새 자리로, 직접 만든 방은 크기 · 안의 것을 그대로 둔 채 빈자리로', () => {
  const x = lab(), { w, o, L } = x;
  // 직접 만든 방 하나에 기기 · 가구 · 사람을 들입니다.
  const mine = act(x, 'lab.addroom', { kind: 'instrument', x: 40, y: 0, name: '분석 기기실(B016)' });
  act(x, 'lab.editroom', { id: mine, w: 6, h: 5 });
  const c = freeCell(L, L.rooms[mine], mine), dev = act(x, 'lab.addequip', { room: mine, x: c[0], y: c[1], sprite: SHAPES[0].sprite, name: 'Qubit 4 Fluorometer' });
  const who = person(w, '박지민'); act(x, 'lab.place', { id: who.id, room: mine });
  const inside = { items: L.items.filter(it => it.room === mine).map(({ kind, x, y, turn }) => ({ kind, x, y, turn })), dev: { ...L.spots[dev] }, who: { ...L.spots[who.id] } };
  // 0.15.0처럼 만듭니다: v1, 층마다 따로 놓아 서로 겹치는 좌표, 그 좌표로 된 되돌리기 기록.
  const old = JSON.parse(JSON.stringify(L)); old.v = 1;
  for (const [i, id] of Object.keys(old.rooms).entries()) Object.assign(old.rooms[id], { x: (i % 2) * 8, y: 0 });
  // 처음 배치표의 방 하나는 0.15.0에서 안을 고쳐 두었다고 칩니다(다시 놓으면 새 배치표대로 돌아옵니다).
  const cell = roomNamed(o, '세포배양실'); old.items = old.items.map(it => it.room === cell.id ? { ...it, turn: 1 } : it);
  const { layout: N, changed } = syncLayout(old, o.entities);
  assert.equal(changed, true); assert.equal(N.v, LAYOUT_V); assert.deepEqual(N.undo, [], '옛 좌표의 되돌리기 기록은 가져오지 않습니다');
  // 처음 배치표의 방은 새 자리 · 크기로, 안도 새 배치표대로(돌린 가구 없음).
  for (const p of PLAN) { const r = N.rooms[byName(o, p.name).id]; assert.deepEqual([r.x, r.y, r.w, r.h, r.kind], [...p.at, ...p.size, p.kind], p.name); }
  assert.equal(N.items.filter(it => it.room === cell.id && it.turn).length, 0);
  // 0.16.0의 한 판 배치(v2)도 같은 길로 새 건물에 옮깁니다.
  const { layout: N2 } = syncLayout({ ...JSON.parse(JSON.stringify(old)), v: 2 }, o.entities);
  for (const p of PLAN) { const r = N2.rooms[byName(o, p.name).id]; assert.deepEqual([r.x, r.y], p.at, '0.16.0 배치도 옮깁니다: ' + p.name); }
  // 직접 만든 방: 크기 · 종류 · 가구 · 기기 · 사람의 방 안 자리는 그대로, 판에서는 어느 방과도 겹치지 않는 자리.
  const R = N.rooms[mine];
  assert.deepEqual([R.w, R.h, R.kind], [6, 5, 'instrument']);
  assert.ok(R.x >= 28 || R.y >= 22, '건물 안에 빈자리가 없으면 가장자리에 덧붙습니다: ' + [R.x, R.y]);
  assert.deepEqual(N.items.filter(it => it.room === mine).map(({ kind, x, y, turn }) => ({ kind, x, y, turn })), inside.items);
  assert.deepEqual({ ...N.spots[dev] }, inside.dev); assert.deepEqual({ ...N.spots[who.id] }, inside.who);
  const ids = Object.keys(N.rooms);
  for (const a of ids) for (const b of ids) if (a < b) assert.equal(roomsClash(N.rooms[a], N.rooms[b]), false, a + ' × ' + b);
  // 장비와 사람: 모두 자리가 있고, 장비의 방은 위치와 같으며, 가구 id는 겹치지 않습니다.
  for (const e of live(o, PLACED_TYPES)) assert.equal(live(o, 'room').find(r => r.id === N.spots[e.id]?.room)?.name, e.attrs.location, e.name);
  for (const p of live(o, 'person')) assert.ok(N.spots[p.id]?.who, p.name);
  assert.equal(new Set(N.items.map(it => it.id)).size, N.items.length);
  for (const id of ids) assert.deepEqual(overlaps(N, id), [], id + ' 안에서 겹친 칸');
  // 옮긴 배치를 다시 맞춰도 바뀌지 않고, 서버는 다음 편집 때 옮긴 배치를 저장합니다.
  assert.equal(syncLayout(N, o.entities).changed, false);
  w.layout = old; act(x, 'lab.place', { id: who.id, room: roomNamed(o, '연구원실').id });
  assert.equal(w.layout.v, LAYOUT_V); assert.equal(w.layout.undo.length, 1);
});

test('투영: 칸 → 화면 → 바닥이 어긋나지 않고(등각 · 평면 · 그 사이), 등각에서 두 바닥축은 30°로 기울며, 뒤에 있는 것부터 그립니다', () => {
  // 변환과 역변환이 서로 맞습니다(정수 · 소수 칸, 건물 밖의 음수 칸까지). 평면(t = 0)과 기울어지는 도중(t = 0.4)도 같습니다.
  for (const t of [1, 0, 0.4]) {
    const p = projector(t);
    for (const [gx, gy] of [[0, 0], [1, 0], [0, 1], [3.5, 2.25], [-1.15, 24.7], [36, 30], [12.62, 18.98]]) {
      const [sx, sy] = p.P(gx * U, gy * U), [ux, uy] = unproject(p, sx, sy);
      assert.ok(Math.abs(ux / U - gx) < 1e-9 && Math.abs(uy / U - gy) < 1e-9, t + ' · ' + gx + ', ' + gy);
    }
  }
  // 등각: 동쪽(x)과 남쪽(y) 한 단위는 화면에서 같은 길이로 아래 오른쪽 · 아래 왼쪽 30°, 높이 한 단위는 바로 위로 한 단위입니다.
  const iso = projector(1), deg = ([x, y]) => Math.round(Math.atan2(y, x) * 1800 / Math.PI) / 10, len = ([x, y]) => Math.hypot(x, y);
  assert.equal(deg(iso.P(1, 0)), 30); assert.equal(deg(iso.P(0, 1)), 150);
  assert.ok(Math.abs(len(iso.P(1, 0)) - len(iso.P(0, 1))) < 1e-12);
  assert.deepEqual(iso.P(0, 0, 1).map(v => Math.round(v * 1e9) / 1e9), [0, -1]);
  // 평면: 칸이 그대로 화면입니다(높이는 납작해집니다).
  assert.deepEqual(projector(0).P(2, 3, 5), [2, 3]);
  // 그리는 순서: 뒤(북 · 서)에 있는 것이 먼저. 두 칸 걸친 테이블과 그 옆 · 앞의 장비도 물리지 않습니다.
  const back = { x: 0, y: 0, w: 3, h: 3 }, front = { x: 0, y: 6, w: 3, h: 3 }, left = { x: 0, y: 3, w: 3, h: 3 }, right = { x: 3, y: 3, w: 3, h: 3 }, table = { x: 3, y: 6, w: 6, h: 6 };
  const order = depthSort([table, front, right, back, left], v => v), at = v => order.indexOf(v);
  for (const [a, b] of [[back, left], [back, right], [left, front], [left, right], [right, table], [front, table]]) assert.ok(at(a) < at(b), JSON.stringify(a) + ' → ' + JSON.stringify(b));
  // 벽 구간에서 문 자리 빼기
  assert.deepEqual(subtract(0, 10, [[2, 3], [9, 12]]), [[0, 2], [3, 9]]);
});

test('기기 추가: 온톨로지에 장비 객체와 위치 관계가 생기고 장비 Bot이 함께 생깁니다', () => {
  const x = lab(), { o, L } = x, room = roomNamed(o, '분자실험실'), R = L.rooms[room.id];
  const bots = () => listBots(view(o)).groups.find(g => g.kind === 'equip').bots, n0 = bots().length;
  assert.equal(n0, 34); assert.ok(SHAPES.length >= 30 && SHAPES.every(s => ['equipment', 'microscope'].includes(s.type)));
  const free = freeCell(L, R, room.id), shape = SHAPES.find(s => s.type === 'equipment');
  const id = act(x, 'lab.addequip', { room: room.id, x: free[0], y: free[1], sprite: shape.sprite, name: 'Qubit 4 Fluorometer' });
  const e = o.entities.find(v => v.id === id);
  assert.deepEqual([e.type, e.status, e.attrs.location, e.attrs.class, e.attrs.sprite], ['equipment', 'confirmed', room.name, shape.class, shape.sprite]);
  assert.deepEqual(locatedIn(o, id), [room.id]); assert.deepEqual({ ...L.spots[id] }, { room: room.id, x: free[0], y: free[1] });
  assert.equal(bots().length, n0 + 1); assert.ok(bots().some(b => b.target === id), '새 기기의 장비 Bot');
  assert.equal(botFor(e, view(o)).id, id, '그 기기를 누르면 그 Bot과 말합니다');
  // 현미경 모양은 현미경 객체가 됩니다.
  const scope = SHAPES.find(s => s.type === 'microscope'), c2 = freeCell(L, R, room.id);
  const mid = act(x, 'lab.addequip', { room: room.id, x: c2[0], y: c2[1], sprite: scope.sprite, name: '시험용 현미경' });
  assert.equal(o.entities.find(v => v.id === mid).type, 'microscope'); assert.equal(bots().length, n0 + 2);
  // 거절: 찬 칸, 방 밖, 같은 이름, 없는 모양, 빈 이름.
  assert.throws(() => act(x, 'lab.addequip', { room: room.id, x: free[0], y: free[1], sprite: shape.sprite, name: '다른 기기' }), /놓을 수 없습니다/);
  assert.throws(() => act(x, 'lab.addequip', { room: room.id, x: R.w, y: 0, sprite: shape.sprite, name: '다른 기기' }), /놓을 수 없습니다/);
  assert.throws(() => act(x, 'lab.addequip', { room: room.id, x: 4, y: 5, sprite: shape.sprite, name: 'Qubit 4 Fluorometer' }), /같은 이름/);
  assert.throws(() => act(x, 'lab.addequip', { room: room.id, x: 4, y: 5, sprite: 'no_such', name: '다른 기기' }), /모양/);
  assert.throws(() => act(x, 'lab.addequip', { room: room.id, x: 4, y: 5, sprite: shape.sprite, name: '  ' }));
  assert.equal(bots().length, n0 + 2);
});

test('장비 · 사람 · 가구 옮기기: 장비를 다른 방으로 옮기면 위치 글자와 위치 관계가 따라 바뀌고, 방 이름을 바꾸면 그 방 장비의 위치도 바뀝니다', () => {
  const x = lab(), { o, L } = x, mol = roomNamed(o, '분자실험실'), flow = roomNamed(o, '유세포분석실');
  const eq = live(o, 'equipment').find(e => e.attrs.location === mol.name), was = { ...L.spots[eq.id] };
  // 같은 방 안에서: 자리만 바뀌고 위치는 그대로입니다.
  const c = freeCell(L, L.rooms[mol.id], mol.id);
  act(x, 'lab.place', { id: eq.id, room: mol.id, x: c[0], y: c[1] });
  assert.deepEqual({ ...L.spots[eq.id] }, { room: mol.id, x: c[0], y: c[1] }); assert.equal(eq.attrs.location, mol.name); assert.deepEqual(locatedIn(o, eq.id), [mol.id]);
  // 찬 칸 · 방 밖은 거절합니다.
  const other = Object.entries(L.spots).find(([id, s]) => s.room === mol.id && id !== eq.id && !s.who)[1];
  assert.throws(() => act(x, 'lab.place', { id: eq.id, room: mol.id, x: other.x, y: other.y }), /놓을 수 없습니다/);
  assert.throws(() => act(x, 'lab.place', { id: eq.id, room: mol.id, x: -1, y: 0 }), /놓을 수 없습니다/);
  // 다른 방으로(자리를 주지 않으면 빈칸을 찾아 줍니다): 위치 글자 · 관계가 함께 바뀌고 이전 값은 이력에 남습니다.
  act(x, 'lab.place', { id: eq.id, room: flow.id });
  assert.equal(L.spots[eq.id].room, flow.id); assert.equal(eq.attrs.location, flow.name); assert.deepEqual(locatedIn(o, eq.id), [flow.id]);
  assert.equal(eq.history.at(-1).attrs.location, mol.name);
  assert.ok(fits(L, L.rooms[flow.id], flow.id, L.spots[eq.id].x, L.spots[eq.id].y, 1, 1, { skip: eq.id }));
  assert.deepEqual(overlaps(L, flow.id), []);
  // 방 이름을 바꾸면 그 방의 장비 위치 글자도 모두 따라 바뀝니다(다른 화면과 Bot이 이 글자를 읽습니다).
  const inFlow = live(o, PLACED_TYPES).filter(e => e.attrs.location === flow.name).map(e => e.id);
  act(x, 'lab.editroom', { id: flow.id, name: '세포분석실(B204)' });
  assert.ok(inFlow.length >= 5 && inFlow.every(id => o.entities.find(e => e.id === id).attrs.location === '세포분석실(B204)'));
  assert.equal(live(o, PLACED_TYPES).filter(e => e.attrs.location === '유세포분석실(B204)').length, 0);
  for (const e of live(o, PLACED_TYPES)) assert.equal(live(o, 'room').find(r => r.id === L.spots[e.id].room).name, e.attrs.location, e.name);
  // 사람: 자리(배치)만 바뀌고 온톨로지의 사람 객체는 그대로입니다.
  const who = person(x.w, '박지민'), snap = JSON.stringify(who), seminar = roomNamed(o, '세미나실');
  act(x, 'lab.place', { id: who.id, room: seminar.id });
  assert.equal(L.spots[who.id].room, seminar.id); assert.equal(L.spots[who.id].who, 1); assert.equal(JSON.stringify(who), snap);
  // 사람은 책상 칸에는 앉을 수 있지만, 다른 사람이 있는 칸 · 장비 칸에는 못 갑니다.
  const prof = L.spots[person(x.w, '김 교수').id];
  assert.throws(() => act(x, 'lab.place', { id: who.id, room: prof.room, x: prof.x, y: prof.y }), /놓을 수 없습니다/);
  const eqSpot = L.spots[eq.id];
  assert.throws(() => act(x, 'lab.place', { id: who.id, room: eqSpot.room, x: eqSpot.x, y: eqSpot.y }), /놓을 수 없습니다/);
  // 가구: 놓고 · 돌리고 · 옮기고 · 치웁니다.
  const S = L.rooms[seminar.id], n = L.items.length, spot = freeCell(L, S, seminar.id);
  const item = act(x, 'lab.additem', { room: seminar.id, kind: 'f_shelf', x: spot[0], y: spot[1] });
  assert.equal(L.items.length, n + 1); assert.deepEqual(overlaps(L, seminar.id), []);
  assert.throws(() => act(x, 'lab.additem', { room: seminar.id, kind: 'f_shelf', x: spot[0], y: spot[1] }), /놓을 수 없습니다/);
  assert.throws(() => act(x, 'lab.additem', { room: seminar.id, kind: 'f_sofa', x: 0, y: 0 }), /가구/);
  act(x, 'lab.place', { id: item, room: seminar.id, x: spot[0], y: spot[1], turn: true });
  assert.equal(L.items.find(it => it.id === item).turn, 1);
  act(x, 'lab.dropitem', { id: item });
  assert.equal(L.items.length, n); assert.throws(() => act(x, 'lab.dropitem', { id: item }), /찾을 수 없습니다/);
  // 옮길 수 없는 것(시약 · 방)은 거절합니다.
  assert.throws(() => act(x, 'lab.place', { id: live(o, 'reagent')[0].id, room: mol.id }), /옮길 것/);
  assert.equal(L.spots[eq.id].room !== was.room, true);
});

test('되돌리기: 직전 편집부터 차례로 돌아가고, 그때 만든 방 · 기기는 지우지 않고 거절 상태로 남습니다', () => {
  const x = lab(), { w, o, L } = x, mol = roomNamed(o, '분자실험실'), flow = roomNamed(o, '유세포분석실');
  const snap = () => JSON.stringify({ rooms: L.rooms, spots: L.spots, items: L.items, names: live(o, ['room', ...PLACED_TYPES]).map(e => [e.id, e.name, e.attrs.location || '', e.attrs.floor || '']).sort(), rels: o.relations.filter(r => r.type === 'located_in' && r.status === 'confirmed').map(r => [r.from, r.to]).sort() });
  const s0 = snap();
  assert.throws(() => act(x, 'lab.undo', {}), /되돌릴 편집이 없습니다/);
  // 다섯 가지를 차례로 합니다.
  const eq = live(o, 'equipment').find(e => e.attrs.location === mol.name);
  const room = act(x, 'lab.addroom', { kind: 'instrument', x: 40, y: 0, name: '새 기기실' }); const s1 = snap();
  const c = freeCell(L, L.rooms[room], room);
  const made = act(x, 'lab.addequip', { room, x: c[0], y: c[1], sprite: SHAPES[0].sprite, name: '되돌릴 기기' }); const s2 = snap();
  act(x, 'lab.place', { id: eq.id, room }); const s3 = snap();
  act(x, 'lab.editroom', { id: flow.id, name: '세포분석실(B204)', x: 30 }); const s4 = snap();
  act(x, 'lab.place', { id: person(w, '이수아').id, room: roomNamed(o, '세미나실').id });
  assert.equal(L.undo.length, 5); assert.deepEqual(layoutView(w, null).undo, 5); assert.equal(layoutView(w, null).last, '자리 옮김');
  // 하나씩 되돌리면 그 직전의 모습과 글자 하나까지 같습니다.
  assert.equal(act(x, 'lab.undo', {}), '자리 옮김'); assert.equal(snap(), s4);
  assert.equal(act(x, 'lab.undo', {}), '방 고침'); assert.equal(snap(), s3);
  assert.equal(byName(o, '유세포분석실(B204)').id, flow.id); assert.ok(live(o, PLACED_TYPES).some(e => e.attrs.location === '유세포분석실(B204)'), '방 이름과 함께 장비의 위치 글자도 돌아옵니다');
  assert.equal(act(x, 'lab.undo', {}), '장비 옮김'); assert.equal(snap(), s2);
  assert.equal(eq.attrs.location, mol.name); assert.deepEqual(locatedIn(o, eq.id), [mol.id]);
  assert.equal(act(x, 'lab.undo', {}), '기기 추가'); assert.equal(snap(), s1);
  assert.equal(o.entities.find(e => e.id === made).status, 'rejected', '만든 기기는 지우지 않고 거절로 둡니다'); assert.deepEqual(locatedIn(o, made), []);
  assert.ok(!listBots(view(o)).groups.find(g => g.kind === 'equip').bots.some(b => b.target === made), '그 기기의 Bot도 사라집니다');
  assert.equal(act(x, 'lab.undo', {}), '방 추가'); assert.equal(snap(), s0);
  assert.equal(o.entities.find(e => e.id === room).status, 'rejected');
  assert.throws(() => act(x, 'lab.undo', {}), /되돌릴 편집이 없습니다/);
  assert.equal(w.audit.filter(a => a.action === '연구실 편집 되돌림').length, 5, '되돌린 것도 감사 기록에 남습니다');
  // 방을 치운 것도 가구와 함께 돌아옵니다.
  const empty = act(x, 'lab.addroom', { kind: 'storage', x: 30, y: 30 }), items = L.items.filter(it => it.room === empty).length;
  act(x, 'lab.droproom', { id: empty }); act(x, 'lab.undo', {});
  assert.equal(o.entities.find(e => e.id === empty).status, 'confirmed'); assert.equal(L.items.filter(it => it.room === empty).length, items); assert.ok(items > 0);
  // 되돌리기는 최근 30번까지만 쌓습니다.
  const it = L.items.find(i => i.room === empty);
  for (let i = 0; i < 34; i++) act(x, 'lab.place', { id: it.id, room: empty, x: it.x, y: it.y, turn: i % 2 === 0 });
  assert.equal(L.undo.length, 30);
});

test('권한: 편집 작업은 모두 분류표에 있고 장비 · 시설 영역을 바꿀 수 있는 사람만 합니다. 서버가 거절하고, 새로 읽어도 편집은 그대로입니다', async () => {
  for (const t of LAB_ACTIONS) assert.equal(ACTION_POLICY[t]?.gate, 'human', t);
  const w = seedLab(), o = w.onto; ensureLayout(w);
  const room = roomNamed(o, '분자실험실').id, payload = { 'lab.addroom': { kind: 'wet', x: 40, y: 40 }, 'lab.editroom': { id: room, x: 1 }, 'lab.droproom': { id: room }, 'lab.place': { id: live(o, 'equipment')[0].id, room }, 'lab.addequip': { room, x: 4, y: 5, sprite: SHAPES[0].sprite, name: 'x' }, 'lab.additem': { room, kind: 'f_shelf', x: 4, y: 5 }, 'lab.dropitem': { id: 'it1' }, 'lab.undo': {} };
  // 책임자 · 박사후연구원 · 박사과정 · 연구원은 바꿀 수 있고, 석사과정 · 인턴 · 행정은 볼 수만 있습니다.
  for (const name of ['김 교수', '김하늘', '박지민', '송미경']) { const s = as(w, name); assert.equal(s.see.equipment, 'edit', name); for (const t of LAB_ACTIONS) assert.doesNotThrow(() => guard(w, s, t, payload[t]), name + ' ' + t); }
  for (const name of ['문예린', '신가은', '노은정']) { const s = as(w, name); assert.equal(s.see.equipment, 'view', name); for (const t of LAB_ACTIONS) assert.throws(() => guard(w, s, t, payload[t]), /바꿀 권한이 없습니다/, name + ' ' + t); }

  // 서버 응답으로 확인합니다.
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-0150-lab-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  try {
    const a = await req('/auth/register', { email: 'lab@test.org', name: 'PI', password: 'Synthetic-test-password-2026!' });
    const id = (await req('/workspaces', undefined, a.cookie)).data.find(v => v.demo).id, send = (type, p) => req('/workspaces/' + id + '/actions', { type, payload: p, chat: true }, a.cookie);
    // 인턴: 배치는 받지만(보기) 편집은 403입니다.
    const intern = await enter(req, id, a.cookie, '신가은');
    assert.equal(intern.access.equipment, 'view'); assert.equal(Object.keys(intern.layout.rooms).length, 15); assert.equal(intern.layout.undo, 0);
    const mol = intern.onto.entities.find(e => e.type === 'room' && e.name.includes('분자실험실')), eq = intern.onto.entities.find(e => e.type === 'equipment' && e.attrs.location === mol.name);
    const flow = intern.onto.entities.find(e => e.type === 'room' && e.name.includes('유세포분석실'));
    for (const [t, p] of [['lab.addroom', { kind: 'wet', x: 40, y: 40 }], ['lab.place', { id: eq.id, room: flow.id }], ['lab.addequip', { room: mol.id, x: 4, y: 5, sprite: SHAPES[0].sprite, name: '몰래 넣은 기기' }], ['lab.undo', {}]]) {
      const r = await send(t, p); assert.equal(r.status, 403, t); assert.match(r.data.error, /장비 · 시설 영역은 볼 수만 있습니다/);
    }
    // 책임자: 방을 놓고, 이름을 붙이고, 기기를 들이고, 장비와 사람을 옮깁니다.
    const lead = await enter(req, id, a.cookie, '김 교수');
    assert.equal(lead.access.equipment, 'edit'); assert.equal(lead.layout.undo, 0, '인턴의 시도는 아무것도 바꾸지 못했습니다');
    const chats = lead.chat.length;
    const made = await send('lab.addroom', { kind: 'instrument', x: 40, y: 0 });
    assert.equal(made.status, 200); const rid = made.data.result;
    assert.ok(made.data.workspace.layout.rooms[rid] && made.data.workspace.onto.entities.some(e => e.id === rid && e.type === 'room'));
    assert.equal((await send('lab.addroom', { kind: 'instrument', x: 41, y: 1 })).status, 409, '겹치면 409');
    assert.equal((await send('lab.editroom', { id: rid, name: '분석 기기실(B214)' })).status, 200);
    const cell = freeCell(made.data.workspace.layout, made.data.workspace.layout.rooms[rid], rid);
    const dev = await send('lab.addequip', { room: rid, x: cell[0], y: cell[1], sprite: SHAPES[2].sprite, name: 'Qubit 4 Fluorometer' });
    assert.equal(dev.status, 200); assert.equal(listBots(view(dev.data.workspace.onto)).groups.find(g => g.kind === 'equip').bots.some(b => b.target === dev.data.result), true, '응답의 온톨로지로 만든 Bot 목록에 새 장비 Bot');
    assert.equal((await send('lab.place', { id: eq.id, room: rid })).status, 200);
    const who = lead.onto.entities.find(e => e.type === 'person' && e.name === '박지민');
    const moved = await send('lab.place', { id: who.id, room: rid });
    assert.equal(moved.status, 200); assert.equal(moved.data.workspace.layout.undo, 5); assert.equal(moved.data.workspace.chat.length, chats, '편집은 대화방에 말을 쌓지 않습니다');
    // 새로 읽어도 그대로입니다(저장됨).
    const again = (await req('/workspaces/' + id, undefined, a.cookie)).data;
    assert.equal(again.layout.spots[eq.id].room, rid); assert.equal(again.layout.spots[who.id].room, rid); assert.equal(again.layout.spots[dev.data.result].room, rid);
    assert.equal(again.onto.entities.find(e => e.id === eq.id).attrs.location, '분석 기기실(B214)'); assert.equal(again.onto.entities.find(e => e.id === dev.data.result).attrs.location, '분석 기기실(B214)');
    assert.ok(again.audit.some(x => x.action === '기기 추가') && again.audit.some(x => x.action === '장비 옮김'), '감사 기록');
    // 안에 장비 · 사람이 있는 방은 치울 수 없고, 되돌리면 직전 것부터 돌아갑니다.
    assert.equal((await send('lab.droproom', { id: rid })).status, 409);
    const back = await send('lab.undo', {});
    assert.equal(back.data.result, '자리 옮김'); assert.notEqual(back.data.workspace.layout.spots[who.id].room, rid); assert.equal(back.data.workspace.layout.undo, 4);
    // 행정(실험 영역이 안 보이는 사람)에게도 볼 수 있는 방과 장비의 자리만 갑니다.
    const admin = await enter(req, id, a.cookie, '노은정'), seen = new Set(admin.onto.entities.map(e => e.id));
    assert.ok(Object.keys(admin.layout.rooms).every(k => seen.has(k)) && Object.keys(admin.layout.spots).every(k => seen.has(k)));
    assert.equal((await send('lab.undo', {})).status, 403);
  } finally { await new Promise(r => app.server.close(r)); await rm(dir, { recursive: true, force: true }); }
});
