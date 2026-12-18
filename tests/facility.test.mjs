// 0.23.0 지도에서 하는 시설 일: 출입(교육) · 방 · 장비 예약과 취소 · 마우스 주문 요청 · 수리 연락처.
import test from 'node:test';
import assert from 'node:assert/strict';
import { seedLab } from '../server/seed.mjs';
import { scopeFor, guard } from '../server/scope.mjs';
import { ontologyAction } from '../server/ontology.mjs';
import { facilityAction, entryView, bookingsOf } from '../server/facility.mjs';
import { syncLayout } from '../shared/lab-layout.mjs';

const as = (w, name) => { const p = w.onto.entities.find(e => e.type === 'person' && e.name === name); w.viewAs = { ...(w.viewAs || {}), ['m-' + name]: p.id }; return scopeFor(w, 'm-' + name, 'owner'); };
const E = (w, type, name) => w.onto.entities.find(e => e.type === type && e.name === name && e.status === 'confirmed');
const throwsMsg = (fn, re) => assert.throws(fn, e => re.test(e.message));

test('출입: 교수는 동물실에 들어갈 수 있고(교육 이수), 교육이 끝난 사람과 받지 않은 사람은 이유가 다릅니다', () => {
  const w = seedLab(), animal = E(w, 'room', '동물실험실(B012)');
  const pi = entryView(w, as(w, '김 교수'))[animal.id];
  assert.equal(pi.ok, true); assert.equal(pi.need, '동물실험 윤리교육'); assert.ok(pi.until > w.onto.today);
  const late = entryView(w, as(w, '배준호'))[animal.id];
  assert.deepEqual([late.ok, late.expired], [false, '2026-10-31']);
  const admin = entryView(w, as(w, '노은정'))[animal.id];
  assert.ok(!admin || (admin.ok === false && !admin.expired), '행정은 교육 기록이 없습니다(방이 보이면 막힘으로)');
  // 생물안전 2등급 방도 교수는 들어갑니다.
  const bsl = Object.entries(entryView(w, as(w, '김 교수'))).filter(([, x]) => x.need === '생물안전 2등급 교육');
  assert.ok(bsl.length >= 1 && bsl.every(([, x]) => x.ok));
});

test('예약: 방 · 장비를 30분 단위로 잡고, 겹치면 막고, 교육이 없으면 동물실 장비도 막고, 내 예약만 취소합니다', () => {
  const w = seedLab(), today = w.onto.today, pi = as(w, '김 교수'), animal = E(w, 'room', '동물실험실(B012)');
  const id = facilityAction(w, pi, 'm-김 교수', 'booking.add', { target: animal.id, date: '2026-11-13', start: '10:00', end: '11:30', purpose: '행동 실험' });
  const rv = w.onto.entities.find(e => e.id === id);
  assert.deepEqual([rv.type, rv.attrs.start, rv.attrs.end, rv.attrs.purpose], ['reservation', '2026-11-13 10:00', '2026-11-13 11:30', '행동 실험']);
  assert.ok(w.onto.relations.some(r => r.type === 'reserves' && r.from === id && r.to === animal.id));
  assert.ok(w.onto.relations.some(r => r.type === 'reserved_by' && r.from === id && r.to === pi.person.id));
  assert.ok(w.onto.documents[0].text.includes('2026-11-13 10:00–11:30'), '예약도 근거 기록이 있습니다');
  throwsMsg(() => facilityAction(w, as(w, '김하늘'), 'm-김하늘', 'booking.add', { target: animal.id, date: '2026-11-13', start: '11:00', end: '12:00' }), /김 교수님의 예약\(10:00–11:30\)과 겹쳐요/);
  throwsMsg(() => facilityAction(w, pi, 'm-김 교수', 'booking.add', { target: animal.id, date: '2026-11-13', start: '10:10', end: '11:00' }), /30분 단위/);
  throwsMsg(() => facilityAction(w, pi, 'm-김 교수', 'booking.add', { target: animal.id, date: '2026-11-11', start: '10:00', end: '11:00' }), /지난 날짜/);
  // 동물실에 놓인 장비: 교육이 끝난 사람은 예약하지 못합니다.
  const L = syncLayout(w.layout || null, w.onto.entities).layout, uv = E(w, 'equipment', 'Waldmann UV 801');
  assert.equal(L.spots[uv.id].room, animal.id);
  throwsMsg(() => facilityAction(w, as(w, '배준호'), 'm-배준호', 'booking.add', { target: uv.id, date: today, start: '14:00', end: '15:00' }), /2026-10-31에 끝났어요/);
  // 일반 장비: 시드의 예약(이수아 11/18 13:00–17:00)과 겹치면 막고, 비면 잡힙니다.
  const sp8 = E(w, 'microscope', 'Leica SP8');
  throwsMsg(() => facilityAction(w, as(w, '김하늘'), 'm-김하늘', 'booking.add', { target: sp8.id, date: '2026-11-18', start: '12:00', end: '14:00' }), /이수아 님의 예약/);
  const mine = facilityAction(w, as(w, '김하늘'), 'm-김하늘', 'booking.add', { target: sp8.id, date: '2026-11-18', start: '08:00', end: '09:30' });
  assert.ok(bookingsOf(w.onto, sp8.id).some(b => b.e.id === mine));
  // 사무실은 예약을 받지 않습니다.
  const office = w.onto.entities.find(e => e.type === 'room' && /교수실/.test(e.name));
  throwsMsg(() => facilityAction(w, pi, 'm-김 교수', 'booking.add', { target: office.id, date: '2026-11-13', start: '10:00', end: '11:00' }), /예약을 받지 않아요/);
  // 취소: 남의 예약은 못 하고(책임자는 됨), 취소해도 지우지 않고 거절 상태로 남습니다.
  throwsMsg(() => facilityAction(w, as(w, '박지민'), 'm-박지민', 'booking.cancel', { id: mine }), /예약한 사람이나 책임자만/);
  facilityAction(w, as(w, '김하늘'), 'm-김하늘', 'booking.cancel', { id: mine });
  const gone = w.onto.entities.find(e => e.id === mine);
  assert.equal(gone.status, 'rejected'); assert.equal(gone.history.at(-1).status, 'confirmed');
  assert.ok(!bookingsOf(w.onto, sp8.id).some(b => b.e.id === mine));
  assert.ok(w.audit.some(a => a.action === '예약 취소'));
});

test('마우스 주문: 유효한 동물실험 승인이 입고일까지 있어야 하고, 요청 → 승인 → 실행해도 대신 주문하지 않습니다', () => {
  const w = seedLab(), pi = as(w, '김 교수'), strain = E(w, 'strain', 'C57BL/6J 야생형');
  const old = w.onto.entities.find(e => e.type === 'ethics' && e.attrs.number === '2025-031'), cur = w.onto.entities.find(e => e.type === 'ethics' && e.attrs.number === '2026-008');
  const base = { strainId: strain.id, sex: '수컷', age: 8, count: 10 };
  throwsMsg(() => facilityAction(w, pi, 'm-김 교수', 'purchase.animal', { ...base, date: '2026-12-20', ethicsId: old.id }), /2026-12-05에 끝나서 입고일/);
  throwsMsg(() => facilityAction(w, pi, 'm-김 교수', 'purchase.animal', { ...base, count: 0, date: '2026-11-20', ethicsId: cur.id }), /마릿수/);
  const id = facilityAction(w, pi, 'm-김 교수', 'purchase.animal', { ...base, date: '2026-11-26', ethicsId: cur.id, note: '케이지 2개' });
  const a = w.onto.actions.find(x => x.id === id);
  assert.deepEqual([a.kind, a.status, a.target], ['order_animal', 'pending', strain.id]);
  assert.match(a.reason, /김 교수 · C57BL\/6J 야생형 수컷 8주령 10마리 · 입고 희망 2026-11-26 · IACUC 2026-008 · 케이지 2개/);
  throwsMsg(() => facilityAction(w, pi, 'm-김 교수', 'purchase.animal', { ...base, date: '2026-11-26', ethicsId: cur.id, note: '케이지 2개' }), /이미 승인을 기다려요/);
  ontologyAction(w, w.members[0].id, 'action.approve', { id }, 'owner', 1);
  ontologyAction(w, w.members[0].id, 'action.execute', { id }, 'owner', 1);
  assert.match(strain.flags.order, /^주문 요청됨 · 2026-11-12/); assert.equal(a.receipt.externalCalls, 0);
  // 시료 · 생물자원을 볼 수만 있는 사람은 요청하지 못합니다(인턴).
  throwsMsg(() => guard(w, as(w, '신가은'), 'purchase.animal', {}), /볼 수만 있습니다|볼 권한이 없습니다/);
});

test('수리 연락처: 모든 장비 · 현미경에 수리 업체 · 기사 · 전화 · 메일이 근거 문서와 함께 있습니다', () => {
  const w = seedLab(), doc = w.onto.documents.find(d => d.title.startsWith('장비 수리 · 점검 연락처'));
  const all = w.onto.entities.filter(e => (e.type === 'equipment' || e.type === 'microscope') && e.status === 'confirmed');
  assert.ok(all.length > 30);
  for (const e of all) { assert.ok(e.attrs.service_phone && e.attrs.service_email && e.attrs.service_company, e.name); assert.ok(doc.text.includes(e.name + ' 수리 · 점검: ')); }
  assert.equal(E(w, 'microscope', 'Leica SP8').attrs.service_company, '정비 업체 바(현미경 · 영상 장비)');
  assert.ok(all.every(e => /@example\.com$/.test(e.attrs.service_email) && /^02-0000-/.test(e.attrs.service_phone)), '모두 가상 연락처입니다');
});
