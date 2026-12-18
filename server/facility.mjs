// 지도에서 하는 시설 일(0.23.0): 방 · 장비의 시간 예약과 취소, 동물실에서 마우스 주문 요청.
// - 예약은 지금 고른 사람(sc.person)의 이름으로 잡습니다. 같은 대상의 예약과 겹치면 받지 않고, 동물실 · 생물안전 2등급 방(그 방에 놓인 장비 포함)은
//   들어갈 교육을 받고 만료 전인 사람만 잡습니다. 예약은 온톨로지의 예약 객체(reservation)이고, 취소해도 지우지 않고 거절 상태와 이력으로 남깁니다.
// - 마우스 주문은 요청만 올립니다(승인 → 실행해도 주문을 대신 넣지 않고 '주문 요청됨' 표시만 남깁니다). 유효한 동물실험 승인(IACUC)이 입고일까지 있어야 합니다.
// 바깥(업체 · 메일)으로는 아무것도 보내지 않습니다.
import { check, textField, enumField, uid, stamp, audit } from './domain.mjs';
import { entityKey, INSTRUMENT_TYPES } from '../shared/schema.mjs';
import { syncLayout } from '../shared/lab-layout.mjs';
import { dayOf } from '../shared/graph.mjs';
import { courseFor, entryOf, entryText, BOOKABLE_ROOMS, onGrid, overlaps } from '../shared/facility.mjs';
import { ACTION_POLICY } from './policy.mjs';
import { nim } from '../shared/text.mjs';

export const FACILITY_ACTIONS = ['booking.add', 'booking.cancel', 'purchase.animal'];
export const SEXES = ['수컷', '암컷', '무관'];
const DAY = 86400000, addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d + 'T00:00:00Z'));
const md = d => Number(d.slice(5, 7)) + '/' + Number(d.slice(8));
const layoutOf = w => syncLayout(w.layout || null, w.onto.entities).layout;

// 그 대상(방이나 장비)이 있는 방과 들어가는 데 필요한 교육입니다.
function placeOf(w, target) {
  const L = layoutOf(w), roomId = target.type === 'room' ? target.id : L.spots?.[target.id]?.room;
  const room = roomId && w.onto.entities.find(e => e.id === roomId), kind = L.rooms?.[roomId]?.kind;
  return { roomId, room, kind, course: room ? courseFor(kind, room.attrs?.use) : null };
}
// 이 사람이 볼 수 있는 방마다의 출입 상태(교육이 필요한 방만). 화면의 지도 카드와 이름표가 씁니다.
export function entryView(w, sc) {
  const L = layoutOf(w), o = w.onto, today = dayOf(o), out = {};
  for (const [id, r] of Object.entries(L.rooms || {})) {
    const e = o.entities.find(x => x.id === id && x.status === 'confirmed'), c = e && courseFor(r.kind, e.attrs?.use);
    if (c && (sc.all || sc.visible.has(id))) out[id] = entryOf(o, sc.person.id, c, today);
  }
  return out;
}
// 그 대상의 살아 있는 예약(시작 · 끝 · 예약자)입니다.
export function bookingsOf(o, targetId) {
  const live = new Map(o.entities.filter(e => e.type === 'reservation' && e.status === 'confirmed').map(e => [e.id, e]));
  return o.relations.filter(r => r.type === 'reserves' && r.to === targetId && r.status === 'confirmed' && live.has(r.from)).map(r => {
    const e = live.get(r.from), by = o.relations.find(x => x.type === 'reserved_by' && x.from === e.id && x.status === 'confirmed');
    return { e, start: String(e.attrs.start || ''), end: String(e.attrs.end || ''), by: by && o.entities.find(p => p.id === by.to) };
  });
}

export function facilityAction(w, sc, actor, type, p = {}) {
  check(ACTION_POLICY[type], '분류되지 않은 작업입니다.', 403);
  const o = w.onto, today = dayOf(o);
  if (type === 'booking.add') {
    const target = o.entities.find(e => e.id === p.target && e.status === 'confirmed');
    check(target, '예약할 방이나 장비를 찾을 수 없습니다.', 404);
    check(sc.all || sc.visible.has(target.id), '볼 수 없는 방이나 장비입니다.', 403);
    const at = placeOf(w, target);
    if (target.type === 'room') check(BOOKABLE_ROOMS.includes(at.kind), '이 방은 시간 예약을 받지 않아요.');
    else check(INSTRUMENT_TYPES.includes(target.type), '방이나 장비만 예약할 수 있어요.');
    check(isDay(p.date), '날짜가 올바르지 않습니다.'); check(p.date >= today, '지난 날짜는 예약할 수 없어요.'); check(p.date <= addDays(today, 60), '두 달 안의 날짜만 예약할 수 있어요.');
    check(onGrid(p.start) && onGrid(p.end) && p.start < p.end, '시간은 08:00–22:00 사이 30분 단위로 골라 주세요.');
    const start = p.date + ' ' + p.start, end = p.date + ' ' + p.end;
    const clash = bookingsOf(o, target.id).find(b => overlaps(start, end, b.start, b.end));
    check(!clash, clash && `${nim(clash.by?.name || '다른 사람')}의 예약(${clash.start.slice(11)}–${clash.end.slice(11)})과 겹쳐요.`, 409);
    if (at.course) { const x = entryOf(o, sc.person.id, at.course, today); check(x.ok, (at.room ? at.room.name.replace(/\s*\(.*\)$/, '') + ': ' : '') + entryText(x) + '.', 403); }
    const purpose = textField(p.purpose || '', '용도', 80, false);
    let name = `${target.name.replace(/\s*\(.*\)$/, '')} 예약 · ${sc.person.name} ${md(p.date)} ${p.start}`;
    for (let i = 2; o.entities.some(e => e.key === entityKey('reservation', name)); i++) name = name.replace(/ #\d+$/, '') + ' #' + i;
    const line = `${target.name} 예약: ${sc.person.name} ${p.date} ${p.start}–${p.end}${purpose ? ', 용도 ' + purpose : ''}.`;
    const doc = { id: uid(), title: '예약 · ' + name, kind: 'operations', text: line, synthetic: false, version: 1, createdAt: stamp(), authorId: actor, structured: true }, src = { docId: doc.id, quote: line, start: 0, end: line.length };
    o.documents.unshift(doc);
    const e = { id: uid(), type: 'reservation', name, key: entityKey('reservation', name), attrs: { start, end, ...(purpose ? { purpose } : {}) }, status: 'confirmed', sources: [src], createdAt: stamp(), createdBy: actor, confirmedBy: actor, history: [] };
    o.entities.push(e);
    for (const [t, to] of [['reserves', target.id], ['reserved_by', sc.person.id]]) o.relations.push({ id: uid(), type: t, from: e.id, to, status: 'confirmed', sources: [src], createdAt: stamp(), createdBy: actor, confirmedBy: actor });
    audit(w, actor, e.id, '예약', line);
    return e.id;
  }
  if (type === 'booking.cancel') {
    const e = o.entities.find(x => x.id === p.id && x.type === 'reservation');
    check(e && e.status === 'confirmed', '예약을 찾을 수 없습니다.', 404);
    const by = o.relations.find(r => r.type === 'reserved_by' && r.from === e.id && r.status === 'confirmed')?.to;
    check(by === sc.person.id || sc.lead, '예약한 사람이나 책임자만 취소할 수 있어요.', 403);
    check(String(e.attrs.end || '') > today + ' 00:00', '지난 예약은 취소할 수 없어요.', 409);
    e.history.push({ at: stamp(), by: actor, status: e.status, attrs: { ...e.attrs } }); e.status = 'rejected';
    audit(w, actor, e.id, '예약 취소', e.name + ' · ' + sc.person.name);
    return e.id;
  }
  if (type === 'purchase.animal') {
    const strain = o.entities.find(e => e.id === p.strainId && e.type === 'strain' && e.status === 'confirmed');
    check(strain, '동물 계통을 골라 주세요.', 404);
    const count = Number(p.count), age = Number(p.age);
    check(Number.isInteger(count) && count >= 1 && count <= 100, '마릿수는 1–100 사이로 적어 주세요.');
    check(Number.isInteger(age) && age >= 3 && age <= 30, '주령은 3–30주 사이로 적어 주세요.');
    const sex = enumField(p.sex, SEXES, '성별');
    check(isDay(p.date) && p.date >= today, '입고 희망일은 오늘이나 그 뒤로 골라 주세요.'); check(p.date <= addDays(today, 180), '여섯 달 안의 날짜만 고를 수 있어요.');
    const ethics = o.entities.find(e => e.id === p.ethicsId && e.type === 'ethics' && e.status === 'confirmed');
    check(ethics && /IACUC/.test(ethics.attrs?.class || ethics.name), '동물실험 승인(IACUC)을 골라 주세요.');
    check(!ethics.attrs.expiry || ethics.attrs.expiry >= today, ethics.name + ' 승인은 ' + ethics.attrs.expiry + '에 끝났어요.', 409);
    check(!ethics.attrs.expiry || ethics.attrs.expiry >= p.date, ethics.name + ' 승인이 ' + ethics.attrs.expiry + '에 끝나서 입고일(' + p.date + ')을 덮지 못해요. 승인을 연장하거나 다른 승인을 골라 주세요.', 409);
    const note = textField(p.note || '', '메모', 120, false);
    const reason = `${sc.person.name} · ${strain.name} ${sex} ${age}주령 ${count}마리 · 입고 희망 ${p.date} · ${ethics.attrs.number ? 'IACUC ' + ethics.attrs.number : ethics.name}${note ? ' · ' + note : ''}`;
    check(!o.actions.some(a => a.kind === 'order_animal' && a.reason === reason && ['pending', 'approved'].includes(a.status)), '같은 주문 요청이 이미 승인을 기다려요.', 409);
    const a = { id: uid(), issueId: 'said:' + strain.id + ':' + uid().slice(0, 8), kind: 'order_animal', label: '마우스 주문 요청', target: strain.id, reason, ethics: ethics.id, status: 'pending', requestedBy: actor, requestedAt: stamp() };
    o.actions.unshift(a); audit(w, actor, strain.id, '마우스 주문 요청', reason);
    return a.id;
  }
  check(false, '지원하지 않는 작업입니다.');
}
