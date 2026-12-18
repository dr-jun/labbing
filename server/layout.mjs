// 연구실 배치를 바꾸는 작업입니다(0.17.0). 방을 놓고 · 옮기고 · 키우고, 기기를 들이고, 장비 · 가구 · 사람의 자리를 옮깁니다.
// 방은 모두 한 층 건물 안에 있습니다(층 구분 없음). 겹침은 건물 전체에서 보고, 0.17.0부터 방끼리 벽을 나눠 붙는 것은 됩니다(겹치면 거절).
// - 방과 장비는 온톨로지 객체라서 여기서 객체 · 관계도 함께 고칩니다(방 이름을 바꾸면 그 방에 있던 장비의 '위치'도 따라 바뀝니다).
// - 모든 작업은 감사 기록을 남기고, 되돌리기를 위해 바꾸기 직전의 모습을 배치에 쌓아 둡니다(최근 30번).
// - 지우는 작업은 객체를 없애지 않습니다. 방 · 기기를 되돌리거나 치우면 객체는 '거절' 상태로 남습니다.
// 권한(장비 · 시설 영역을 바꿀 수 있는가)은 server/scope.mjs의 guard가 먼저 확인합니다.
import { check, textField, enumField, uid, stamp, audit } from './domain.mjs';
import { PLACED_TYPES, CLASSES, entityKey } from '../shared/schema.mjs';
import { ROOM_KINDS, ROOM_KIND_IDS, ITEMS, ITEM_IDS, SHAPES, ROOM_MIN, ROOM_MAX, spanOf, roomsClash, fits, freeCell, freeSeat, syncLayout } from '../shared/lab-layout.mjs';

export const LAB_ACTIONS = ['lab.addroom', 'lab.editroom', 'lab.droproom', 'lab.place', 'lab.addequip', 'lab.additem', 'lab.dropitem', 'lab.undo'];
const UNDO_MAX = 30;
const int = (v, label, lo, hi) => { check(Number.isInteger(v) && v >= lo && v <= hi, label + ' 값이 올바르지 않습니다.'); return v; };
const clone = x => JSON.parse(JSON.stringify(x));

// 저장된 배치를 온톨로지와 맞춰 돌려줍니다(없으면 처음 배치를 만듭니다). 바뀌었으면 연구실에 적어 둡니다.
export function ensureLayout(w) {
  const { layout, changed } = syncLayout(w.layout || null, w.onto.entities);
  if (changed) w.layout = layout;
  return w.layout;
}
// 화면에 보내는 배치입니다. 볼 수 있는 방 · 장비 · 사람의 자리만 보내고, 되돌리기는 마지막 한 건의 이름만 보냅니다.
// 저장하지 않고 계산만 하므로(읽는 길) 연구실을 고치지 않습니다.
export function layoutView(w, visible) {
  const { layout } = syncLayout(w.layout || null, w.onto.entities), sees = id => !visible || visible.has(id);
  const rooms = Object.fromEntries(Object.entries(layout.rooms).filter(([id]) => sees(id)));
  return {
    rooms,
    spots: Object.fromEntries(Object.entries(layout.spots).filter(([id, s]) => sees(id) && rooms[s.room])),
    items: layout.items.filter(it => rooms[it.room]),
    undo: (layout.undo || []).length, last: layout.undo?.[layout.undo.length - 1]?.label || '',
    // 0.17.0 도면으로 배치하면 도면에서 읽은 복도를 함께 둡니다(없으면 화면이 처음 배치의 HALLS를 씁니다).
    ...(layout.halls ? { halls: layout.halls } : {})
  };
}

export function labAction(w, actor, type, p = {}) {
  const o = w.onto, L = ensureLayout(w);
  const ent = id => o.entities.find(e => e.id === id && e.status === 'confirmed');
  const roomOf = id => { const e = ent(id); check(e?.type === 'room' && L.rooms[id], '방을 찾을 수 없습니다.', 404); return e; };
  const clashes = (rect, skip) => Object.entries(L.rooms).some(([id, r]) => id !== skip && roomsClash(rect, r));
  const inRoom = id => ({ things: Object.entries(L.spots).filter(([, s]) => s.room === id), items: L.items.filter(it => it.room === id) });

  if (type === 'lab.undo') {
    const u = (L.undo || []).pop();
    check(u, '되돌릴 편집이 없습니다.', 409);
    // 바꾸기 직전의 모습으로 돌립니다. 그때 새로 만든 객체 · 관계는 지우지 않고 '거절'로 둡니다.
    for (const [id, r] of Object.entries(u.rooms || {})) { if (r) L.rooms[id] = r; else delete L.rooms[id]; }
    for (const [id, s] of Object.entries(u.spots || {})) { if (s) L.spots[id] = s; else delete L.spots[id]; }
    if (u.items) L.items = u.items;
    if ('halls' in u) { if (u.halls) L.halls = u.halls; else delete L.halls; }      // 0.17.0 도면으로 배치를 되돌릴 때의 복도
    for (const b of u.ents || []) { const e = o.entities.find(x => x.id === b.id); if (e) { e.name = b.name; e.key = entityKey(e.type, b.name); e.attrs = b.attrs; e.status = b.status; } }
    for (const b of u.rels || []) { const r = o.relations.find(x => x.id === b.id); if (r) { r.to = b.to; r.status = b.status; } }
    for (const id of u.made?.ents || []) { const e = o.entities.find(x => x.id === id); if (e) e.status = 'rejected'; }
    for (const id of u.made?.rels || []) { const r = o.relations.find(x => x.id === id); if (r) r.status = 'rejected'; }
    audit(w, actor, null, '연구실 편집 되돌림', u.label);
    return u.label;
  }

  // 되돌리기에 쌓을 '직전의 모습'. 작업이 건드리는 것만 담습니다.
  const undo = { label: '', at: stamp(), by: actor, rooms: {}, spots: {}, ents: [], rels: [], made: { ents: [], rels: [] } };
  const keepRoom = id => { if (!(id in undo.rooms)) undo.rooms[id] = L.rooms[id] ? { ...L.rooms[id] } : null; };
  const keepSpot = id => { if (!(id in undo.spots)) undo.spots[id] = L.spots[id] ? { ...L.spots[id] } : null; };
  const keepItems = () => { undo.items ||= clone(L.items); };
  const keepEnt = e => { if (!undo.ents.some(b => b.id === e.id)) undo.ents.push({ id: e.id, name: e.name, attrs: { ...e.attrs }, status: e.status }); };
  const done = (label, target, detail, result) => {
    undo.label = label; (L.undo ||= []).push(undo); if (L.undo.length > UNDO_MAX) L.undo.splice(0, L.undo.length - UNDO_MAX);
    audit(w, actor, target, label, detail); return result;
  };
  const newEntity = (type, name, attrs) => {
    const e = { id: uid(), type, name, key: entityKey(type, name), attrs, status: 'confirmed', sources: [], createdAt: stamp(), createdBy: actor, confirmedBy: actor, history: [] };
    o.entities.push(e); undo.made.ents.push(e.id); return e;
  };
  // 장비를 그 방에 둡니다: 위치 문자열과 '위치' 관계를 함께 맞춥니다.
  const locate = (e, room) => {
    keepEnt(e); e.history.push({ at: stamp(), by: actor, attrs: e.attrs }); e.attrs = { ...e.attrs, location: room.name };
    const rel = o.relations.find(r => r.type === 'located_in' && r.from === e.id && r.status === 'confirmed');
    if (rel) { undo.rels.push({ id: rel.id, to: rel.to, status: rel.status }); rel.to = room.id; }
    else { const r = { id: uid(), type: 'located_in', from: e.id, to: room.id, status: 'confirmed', sources: [], createdAt: stamp(), createdBy: actor, confirmedBy: actor }; o.relations.push(r); undo.made.rels.push(r.id); }
  };

  if (type === 'lab.addroom') {
    const kind = enumField(p.kind, ROOM_KIND_IDS, '방 종류'), def = ROOM_KINDS[kind];
    const rect = { x: int(p.x, '자리', -60, 120), y: int(p.y, '자리', -60, 120), w: int(p.w ?? def.size[0], '크기', ROOM_MIN, ROOM_MAX), h: int(p.h ?? def.size[1], '크기', ROOM_MIN, ROOM_MAX) };
    check(!clashes(rect), '다른 방과 겹칩니다. 벽을 맞대는 자리까지만 옮겨 주세요.', 409);
    // 이름을 주지 않으면 "실험실 2"처럼 붙입니다. 같은 이름의 방은 둘 수 없습니다.
    const names = new Set(o.entities.filter(e => e.type === 'room' && e.status === 'confirmed').map(e => e.name));
    let name = p.name === undefined ? '' : textField(p.name, '방 이름', 40);
    if (!name) { let n = 1; do { name = '새 ' + def.label + (n > 1 ? ' ' + n : ''); n++; } while (names.has(name)); }
    check(!names.has(name), '같은 이름의 방이 이미 있습니다.', 409);
    const room = newEntity('room', name, { use: def.use });
    undo.rooms[room.id] = null; keepItems();
    L.rooms[room.id] = { ...rect, kind };
    // 종류마다 기본 가구가 함께 놓입니다(크기를 줄여 놓았다면 들어가는 것만).
    for (const [k, x, y, turn] of def.items) { const it = { id: 'it' + (++L.seq), room: room.id, kind: k, x, y, ...(turn ? { turn: 1 } : {}) }, [iw, ih] = spanOf(it); if (x + iw <= rect.w && y + ih <= rect.h) L.items.push(it); }
    return done('방 추가', room.id, name + ' · ' + def.label, room.id);
  }

  if (type === 'lab.editroom') {
    const room = roomOf(p.id), cur = L.rooms[room.id];
    const next = { ...cur, x: int(p.x ?? cur.x, '자리', -60, 120), y: int(p.y ?? cur.y, '자리', -60, 120), w: int(p.w ?? cur.w, '크기', ROOM_MIN, ROOM_MAX), h: int(p.h ?? cur.h, '크기', ROOM_MIN, ROOM_MAX), kind: p.kind === undefined ? cur.kind : enumField(p.kind, ROOM_KIND_IDS, '방 종류') };
    // 줄일 때는 안에 있는 것이 모두 들어가야 합니다.
    const { things, items } = inRoom(room.id);
    const need = [Math.max(0, ...things.map(([, s]) => s.x + 1), ...items.map(it => it.x + spanOf(it)[0])), Math.max(0, ...things.map(([, s]) => s.y + 1), ...items.map(it => it.y + spanOf(it)[1]))];
    check(next.w >= need[0] && next.h >= need[1], '안에 있는 것이 방 밖으로 나갑니다. 먼저 안쪽으로 옮겨 주세요.', 409);
    check(!clashes(next, room.id), '다른 방과 겹칩니다. 벽을 맞대는 자리까지만 옮겨 주세요.', 409);
    keepRoom(room.id); keepEnt(room);
    const what = [];
    if (p.name !== undefined) {
      const name = textField(p.name, '방 이름', 40);
      if (name !== room.name) {
        check(!o.entities.some(e => e.type === 'room' && e.status === 'confirmed' && e.id !== room.id && e.name === name), '같은 이름의 방이 이미 있습니다.', 409);
        // 이 방에 있던 장비의 위치 글자도 새 이름으로 바꿉니다(다른 화면과 Bot이 이 글자를 읽습니다).
        for (const e of o.entities) if (PLACED_TYPES.includes(e.type) && e.status === 'confirmed' && e.attrs?.location === room.name) { keepEnt(e); e.attrs = { ...e.attrs, location: name }; }
        room.history.push({ at: stamp(), by: actor, name: room.name }); what.push('이름 ' + room.name + ' → ' + name); room.name = name; room.key = entityKey('room', name);
      }
    }
    if (next.x !== cur.x || next.y !== cur.y) what.push('자리 옮김');
    if (next.w !== cur.w || next.h !== cur.h) what.push('크기 ' + cur.w + '×' + cur.h + ' → ' + next.w + '×' + next.h);
    if (next.kind !== cur.kind) what.push('종류 ' + ROOM_KINDS[next.kind].label);
    L.rooms[room.id] = next;
    return done('방 고침', room.id, room.name + (what.length ? ' · ' + what.join(' · ') : ''), room.id);
  }

  if (type === 'lab.droproom') {
    const room = roomOf(p.id), { things } = inRoom(room.id);
    check(!things.length, '안에 장비나 사람이 있습니다. 먼저 다른 방으로 옮겨 주세요.', 409);
    keepRoom(room.id); keepItems(); keepEnt(room);
    delete L.rooms[room.id]; L.items = L.items.filter(it => it.room !== room.id);
    room.status = 'rejected';
    return done('방 치움', room.id, room.name, room.id);
  }

  if (type === 'lab.additem') {
    const room = roomOf(p.room), kind = enumField(p.kind, ITEM_IDS, '가구'), it = { id: 'it' + (L.seq + 1), room: room.id, kind, x: p.x, y: p.y, ...(p.turn ? { turn: 1 } : {}) }, [w0, h0] = spanOf(it);
    check(fits(L, L.rooms[room.id], room.id, p.x, p.y, w0, h0), '그 자리에는 놓을 수 없습니다.', 409);
    keepItems(); L.seq++; L.items.push(it);
    return done('가구 추가', room.id, room.name + ' · ' + ITEMS[kind].label, it.id);
  }

  if (type === 'lab.dropitem') {
    const it = L.items.find(x => x.id === p.id);
    check(it, '가구를 찾을 수 없습니다.', 404);
    keepItems(); L.items = L.items.filter(x => x.id !== it.id);
    return done('가구 치움', it.room, (ent(it.room)?.name || '') + ' · ' + ITEMS[it.kind].label, it.id);
  }

  if (type === 'lab.addequip') {
    const room = roomOf(p.room), shape = SHAPES.find(s => s.sprite === p.sprite);
    check(shape, '기기 모양이 올바르지 않습니다.');
    const name = textField(p.name, '기기 이름', 60);
    check(!o.entities.some(e => PLACED_TYPES.includes(e.type) && e.status === 'confirmed' && e.key === entityKey(e.type, name)), '같은 이름의 장비가 이미 있습니다.', 409);
    check(fits(L, L.rooms[room.id], room.id, p.x, p.y), '그 자리에는 놓을 수 없습니다.', 409);
    const attrs = shape.type === 'equipment' ? { class: p.class === undefined ? shape.class : enumField(p.class, CLASSES.equipment, '분류'), location: room.name, sprite: shape.sprite } : { location: room.name, kind: shape.label, sprite: shape.sprite };
    const e = newEntity(shape.type, name, attrs);
    const r = { id: uid(), type: 'located_in', from: e.id, to: room.id, status: 'confirmed', sources: [], createdAt: stamp(), createdBy: actor, confirmedBy: actor };
    o.relations.push(r); undo.made.rels.push(r.id);
    undo.spots[e.id] = null; L.spots[e.id] = { room: room.id, x: p.x, y: p.y };
    return done('기기 추가', e.id, name + ' · ' + room.name, e.id);
  }

  if (type === 'lab.place') {
    const room = roomOf(p.room), R = L.rooms[room.id];
    const it = L.items.find(x => x.id === p.id);
    if (it) {
      // 가구: 자리를 옮기거나 돌립니다.
      const next = { ...it, room: room.id, x: p.x, y: p.y }; if (p.turn === undefined ? it.turn : p.turn) next.turn = 1; else delete next.turn;
      const [w0, h0] = spanOf(next);
      check(fits(L, R, room.id, p.x, p.y, w0, h0, { skip: it.id }), '그 자리에는 놓을 수 없습니다.', 409);
      keepItems(); L.items = L.items.map(x => x.id === it.id ? next : x);
      return done('가구 옮김', room.id, room.name + ' · ' + ITEMS[it.kind].label, it.id);
    }
    const e = ent(p.id);
    check(e && (e.type === 'person' || PLACED_TYPES.includes(e.type)), '옮길 것을 찾을 수 없습니다.', 404);
    const who = e.type === 'person', prev = L.spots[e.id], was = prev && ent(prev.room);
    // 자리를 주지 않으면(카드에서 방만 골라 보낼 때) 그 방의 빈칸을 찾아 줍니다. 사람은 빈 책상부터.
    if (p.x === undefined) { const c = who ? freeSeat(L, R, room.id) : freeCell(L, R, room.id); check(c, '그 방에 빈자리가 없습니다. 방을 키우거나 다른 것을 옮겨 주세요.', 409); p = { ...p, x: c[0], y: c[1] }; }
    check(fits(L, R, room.id, p.x, p.y, 1, 1, { who, skip: e.id }), '그 자리에는 놓을 수 없습니다.', 409);
    keepSpot(e.id);
    L.spots[e.id] = { room: room.id, x: p.x, y: p.y, ...(who ? { who: 1 } : {}) };
    // 장비가 다른 방으로 가면 온톨로지의 위치도 함께 바뀝니다. 사람의 자리는 배치에만 둡니다.
    if (!who && (!was || was.id !== room.id || e.attrs?.location !== room.name)) locate(e, room);
    const moved = was && was.id !== room.id ? was.name + ' → ' + room.name : room.name + ' 안에서';
    return done(who ? '자리 옮김' : '장비 옮김', e.id, e.name + ' · ' + moved, e.id);
  }
  check(false, '지원하지 않는 작업입니다.');
}
