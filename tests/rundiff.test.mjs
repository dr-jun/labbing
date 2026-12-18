// 0.24.0 뒤 고침 9 시험: 평가 미션 이야기('같은 실험, 다른 숫자')의 예시 데이터와, 두 실험 견주기 · 두 Lot 비교 실험 준비입니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { seedWorkspace } from '../server/seed.mjs';
import { routeByRules, reply } from '../server/chat.mjs';
import { ontologyAction } from '../server/ontology.mjs';
import { nextRunName } from '../shared/plan.mjs';
import { findIssues } from '../shared/graph.mjs';

const TODAY = '2026-11-12', by = (o, n) => o.entities.find(e => e.name === n);
const lab = () => { const w = seedWorkspace(); return { w, o: w.onto, me: w.members[0].id }; };

test('이야기 데이터: 2B 때 얼려 둔 같은 세포를 새 Anti-CD4 로트로 다시 찍었고, 다른 번호와 점검 건수는 그대로입니다', () => {
  const { w, o } = lab(), s = w.story;
  assert.deepEqual([s.runA, s.resultA, s.runA2, s.resultA2], ['R-1181', 'A-0615', 'R-1181-2', 'A-0615-2']);
  assert.equal(nextRunName(o), 'R-1391'); assert.equal(findIssues(o, TODAY).length, 98);
  assert.match(by(o, 'A-0615').attrs.value, /41\.2%/); assert.match(by(o, 'A-0615-2').attrs.value, /17\.8%/);
  // 교정 기한(11/10)은 두 실험 날보다 뒤입니다.
  const due = by(o, 'Cytek Aurora').attrs.calibration_due; assert.ok([s.runA, s.runA2].every(r => by(o, r).attrs.date < due) && due < TODAY);
  assert.ok(!o.entities.some(e => e.name === 'FBS lot FB2-3695'));
});

test('두 실험 견주기: 다른 것은 Anti-CD4 로트 하나이고, 나머지는 같거나 한쪽에만 적혀 있습니다', () => {
  const { w, o, me } = lab();
  for (const q of ['R-1181이랑 R-1181-2 비교해 줘', 'R-1181-2랑 R-1181 뭐가 달라?', 'A-0615와 A-0615-2 차이 알려 줘']) assert.equal(routeByRules(q, o).intent, 'diff', q);
  // 번호 하나만 말한 질문은 그 실험만 가리킵니다(R-1181-2를 말하면 R-1181은 아닙니다).
  const one = routeByRules('R-1181-2 어떻게 나왔어?', o); assert.equal(one.intent, 'lineage'); assert.equal(one.target, by(o, 'R-1181-2').id);
  assert.notEqual(routeByRules('R-1181 비교해 줘', o).intent, 'diff');
  const m = reply(w, me, { ...routeByRules('R-1181이랑 R-1181-2 비교해 줘', o), router: 'rule' }, 'R-1181이랑 R-1181-2 비교해 줘', TODAY), t = m.card.answer.lines.join('\n');
  assert.equal(m.speaker.id, 'bit'); assert.match(m.text, /다른 것은 하나예요/);
  assert.match(t, /다른 것: Anti-CD4 APC 항체 Lot: A04-1718 → A04-1796/); assert.match(t, /같은 것: .*S-1853.*T cell staining panel protocol v2.*Cytek Aurora.*flow-gating 3f9a1c2/);
  assert.match(t, /R-1181에만 적힌 것: .*Collagenase IV lot C4-2291.*같은 시료라/); assert.match(t, /41\.2%.*→.*17\.8%/); assert.match(t, /2026-11-02 → 2026-11-09/);
  // 다변수 대조표와 비기록 변수 안내가 함께 내려옵니다(항체 Lot 외 수행자 · 장비 교정 · 현장 변수를 함께 표시).
  const checks = m.card.answer.checks || [];
  assert.equal(checks[0].state, 'diff'); assert.match(checks[0].label, /Anti-CD4/);
  assert.ok(checks.some(c => c.label === '수행자' && c.state === 'same'));
  assert.ok(checks.some(c => c.label === '장비 교정' && c.state === 'same'));
  assert.ok((m.card.answer.caveats || []).length >= 3);
});

test('두 Lot 비교 실험 준비: 같은 시료를 두 로트로 나누고, 교정부터 하라고 막으며, 등록하면 두 로트를 모두 씁니다', () => {
  const { w, o, me } = lab(), q = 'Anti-CD4 두 Lot 비교 실험 준비해 줘', r = routeByRules(q, o);
  assert.equal(r.intent, 'plan_run'); assert.equal(r.reagent, by(o, 'Anti-CD4 APC').id);
  const m = reply(w, me, { ...r, router: 'rule' }, q, TODAY), p = m.card.plan, text = p.checks.map(c => c.level + ':' + c.text).join('\n');
  assert.equal(m.speaker.id, 'prep'); assert.deepEqual(p.lots.map(l => l.name), ['Anti-CD4 APC lot A04-1718', 'Anti-CD4 APC lot A04-1796']); assert.equal(p.person.name, '최민재');
  assert.match(text, /같은 시료 S-1853을 둘로 나눠/); assert.match(text, /block:Cytek Aurora 교정 기한/); assert.match(text, /warn:lot A04-1718 남은 수량 25/);
  ontologyAction(w, me, 'run.plan', { runName: p.runName, date: p.date, projectId: p.project.id, personId: p.person.id, protocolVersionId: p.protocolVersion.id, lotId: p.lot.id, lotIds: p.lots.map(l => l.id), equipmentId: p.equipment.id }, 'owner');
  const run = by(o, p.runName), uses = o.relations.filter(x => x.from === run.id && x.type === 'uses').map(x => o.entities.find(e => e.id === x.to).name);
  assert.ok(p.lots.every(l => uses.includes(l.name)) && uses.includes('Cytek Aurora'));
  // 미션 7에서 예전 Lot 주문 요청을 올린 뒤에는 다시 요청하라고 하지 않습니다.
  const g2 = lab(); ontologyAction(g2.w, g2.me, 'purchase.request', { lotId: by(g2.o, 'Anti-CD4 APC lot A04-1718').id }, 'owner');
  const p2 = reply(g2.w, g2.me, { ...routeByRules(q, g2.o), router: 'rule' }, q, TODAY).card.plan, t2 = p2.checks.map(c => c.text).join('\n');
  assert.match(t2, /A04-1718 .*주문 요청은 승인을 기다리고 있어요/); assert.doesNotMatch(t2, /보충을 요청해 주세요/);
  // 평소의 실험 준비는 그대로입니다(다시 찍은 실험을 다음 실험의 기준으로 삼지 않음).
  const f = lab(), usual = reply(f.w, f.me, { ...routeByRules('내일 P-07 다음 실험 준비해 줘', f.o), router: 'rule' }, '내일 P-07 다음 실험 준비해 줘', TODAY).card.plan;
  assert.equal(usual.protocolVersion.name, 'Skin digestion protocol v3');
});
