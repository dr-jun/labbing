import test from 'node:test';
import assert from 'node:assert/strict';
import { seedLab } from '../server/seed.mjs';
import { ontologyAction, saveExtraction } from '../server/ontology.mjs';
import { extract } from '../server/extract.mjs';
import { routeByRules, reply } from '../server/chat.mjs';
import { findIssues, view, certification } from '../shared/graph.mjs';
import { deployPlan, tutorial, methodsDraft, handoverReport } from '../shared/lab.mjs';

const TODAY = '2026-11-12';
const byName = (o, n) => o.entities.find(e => e.name === n && e.status !== 'rejected');
const known = (o, text) => view(o, { includeProposed: true }).nodes.filter(n => text.includes(n.name) || ['person', 'equipment'].includes(n.type)).map(n => ({ type: n.type, name: n.name }));

test('learning loop: a rejected proposal is not proposed again, and certification is aggregated', async () => {
  const w = seedLab(), o = w.onto, me = w.members[0].id, doc = o.documents.find(d => !d.structured);
  const ex1 = saveExtraction(w, me, doc.id, doc.version, await extract(doc.text, known(o, doc.text), { apiKey: '' }));
  const p = w.story.pending, m14 = byName(o, p.mouse);
  assert.equal(certification(o, m14.id), 'pending');
  ontologyAction(w, me, 'review.entity', { id: m14.id, decision: 'reject' }, 'owner');
  assert.equal(o.corrections.filter(c => c.kind === 'reject').length, 1);
  // 같은 자료를 다시 구조화해도 거절한 마우스는 다시 제안되지 않습니다.
  const exId = saveExtraction(w, me, doc.id, doc.version, await extract(doc.text, known(o, doc.text), { apiKey: '' }));
  const ex = o.extractions.find(x => x.id === exId);
  assert.ok(ex.learned >= 1);
  assert.equal(o.entities.filter(e => e.name === p.mouse && e.status === 'proposed').length, 0);
  ontologyAction(w, me, 'review.extraction', { id: ex1 }, 'owner');
  assert.equal(certification(o, byName(o, p.run).id), 'certified');
});

test('retiring a bad lot marks data, results and the figure for review without invalidating them', () => {
  const w = seedLab(), o = w.onto, me = w.members[0].id;
  const s = w.story, issue = findIssues(o, TODAY).find(i => i.kind === 'lot_expired' && i.title.startsWith(s.lotExpired));
  const id = ontologyAction(w, me, 'action.propose', { issueId: issue.id }, 'owner');
  ontologyAction(w, me, 'action.approve', { id }, 'owner'); ontologyAction(w, me, 'action.execute', { id }, 'owner');
  const flagged = o.entities.filter(e => e.flags?.review).map(e => e.name).sort();
  assert.deepEqual(flagged, [s.resultA, s.dataA, s.figure].sort());
  assert.equal(byName(o, s.resultA).status, 'confirmed', 'not invalidated');
  ontologyAction(w, me, 'entity.review', { id: byName(o, w.story.figure).id, verdict: '재분석 필요' }, 'owner');
  assert.match(byName(o, w.story.figure).flags.review, /검토 완료 · 재분석 필요/);
});

test('deployment plan profiles the lab and replays history; config is versioned', () => {
  const w = seedLab(), me = w.members[0].id, plan = deployPlan(w.onto, TODAY);
  assert.equal(plan.profile.people.length, 18); assert.equal(plan.profile.projects.length, 30); assert.ok(plan.profile.protocols.length >= 100);
  assert.ok(plan.checks.every(c => c.on), 'all checks have data in the example lab'); assert.ok(plan.modules.length <= 8);
  const kinds = plan.replay.map(r => r.kind);
  for (const k of ['protocol_mismatch', 'calibration_overdue', 'lot_expired']) assert.ok(kinds.includes(k), k);
  assert.equal(plan.replay.find(r => r.kind === 'protocol_mismatch').date, '2026-11-04');
  assert.equal(ontologyAction(w, me, 'config.approve', { checks: plan.checks.map(c => c.key), modules: plan.modules }, 'owner'), '1');
  assert.throws(() => ontologyAction(w, me, 'config.approve', {}, 'editor'), /관리자/);
});

test('tutorial, methods draft and handover report come from the records and expose gaps', () => {
  const w = seedLab(), o = w.onto;
  const t = tutorial(o, byName(o, 'Skin digestion protocol').id, TODAY);
  assert.equal(t.protocol.name, 'Skin digestion protocol');
  const text = t.steps.map(s => s.lines.join(' ')).join('\n');
  assert.match(text, /v3/); assert.match(text, /Collagenase IV lot C4-2310/); assert.match(text, /교정 후 사용/); assert.match(text, /김하늘/); assert.ok(t.totalRuns > 100);
  const m = methodsDraft(o, byName(o, w.story.figure).id);
  assert.match(m.markdown, /서로 다른 프로토콜 버전/); assert.ok(m.gaps.includes(w.story.resultB + ' 코드 버전'));
  assert.match(handoverReport(o, byName(o, '박지민').id).markdown, /P-02 · MC903/);
});

test('training records separate reading from doing; QC and scientific review are separate states', () => {
  const w = seedLab(), o = w.onto, me = w.members[0].id, proto = byName(o, 'Skin digestion protocol');
  ontologyAction(w, me, 'training.set', { protocolId: proto.id, level: '읽음' }, 'owner');
  assert.throws(() => ontologyAction(w, me, 'training.set', { protocolId: proto.id, level: '독립 수행' }, 'owner', 2), /다른 담당자/);
  const r15 = byName(o, w.story.runB);
  ontologyAction(w, me, 'run.qc', { id: r15.id, value: '통과' }, 'owner');
  assert.equal(r15.attrs.qc, '통과'); assert.equal(r15.attrs.status, '검토'); assert.equal(r15.attrs.review, undefined);
});

test('agent routes the new requests and refuses to answer about things not in the records', () => {
  const w = seedLab(), o = w.onto, me = w.members[0].id;
  assert.equal(routeByRules('우리 랩에 맞게 설정해 줘', o).intent, 'deploy');
  assert.equal(routeByRules('Skin digestion protocol 처음 배워요', o).intent, 'learn');
  assert.equal(routeByRules(w.story.figure + ' Methods 초안 만들어 줘', o).intent, 'report');
  assert.equal(routeByRules(w.story.figure + '는 어떻게 나왔어?', o).intent, 'lineage');
  const r = reply(w, me, { intent: 'lineage', target: null, router: 'rule' }, 'R-9999는 어떻게 나왔어?', TODAY);
  assert.equal(r.card.kind, 'unknown'); assert.match(r.text, /R-9999/);
  assert.equal(reply(w, me, { intent: 'report', target: byName(o, w.story.figure).id, router: 'rule' }, 'Methods', TODAY).card.kind, 'report');
});
