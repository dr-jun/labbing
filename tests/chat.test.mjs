import { enter } from './enter.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { seedLab } from '../server/seed.mjs';
import { ontologyAction } from '../server/ontology.mjs';
import { routeByRules, reply, parseDate, onboarding } from '../server/chat.mjs';
import { planRun } from '../shared/plan.mjs';
import { view } from '../shared/graph.mjs';
import { createApp } from '../server/index.mjs';

const TODAY = '2026-11-12';
const byName = (o, n) => o.entities.find(e => e.name === n && e.status !== 'rejected');

test('rules route every kind of lab request to one intent', () => {
  const w = seedLab(), o = w.onto, s = w.story;
  const cases = { '사용법 알려 줘': 'onboarding', '지금 점검할 문제 있어?': 'issues', [s.resultA + '는 어떻게 나왔어?']: 'lineage', [s.figure + '는 어떻게 나왔어?']: 'lineage', 'lot C4-2291을 쓴 실험 알려줘': 'impact', '김하늘 인수인계 정리해 줘': 'handover',
    '내일 P-07 다음 실험 준비해 줘': 'plan_run', [s.runB + ' 완료했어']: 'run_status', ['기록: ' + s.runB + ' 시료 추가 채취']: 'record', [s.pending.run + ' 연구노트 구조화해 줘']: 'structure', '승인할 조치 보여 줘': 'approvals', '검토할 제안 보여 줘': 'review', '동료 초대하고 싶어': 'invite',
    '우리 랩에 맞게 설정해 줘': 'deploy', 'Skin digestion protocol 처음 배워요': 'learn', [s.figure + ' Methods 초안 만들어 줘']: 'report' };
  for (const [q, intent] of Object.entries(cases)) assert.equal(routeByRules(q, o).intent, intent, q);
  assert.equal(parseDate('11/14에 실험', TODAY), '2026-11-14');
  assert.equal(parseDate('내일 실험', TODAY), '2026-11-13');
});

test('experiment plan comes from the graph: latest protocol, usable lot, calibration and booking checks', () => {
  const w = seedLab(), o = w.onto, s = w.story, plan = planRun(o, { projectId: byName(o, s.project).id, date: '2026-11-13', today: TODAY });
  assert.equal(plan.runName, s.nextRun, 'next free run number, counting unstructured notes');
  assert.equal(plan.protocolVersion.name, 'Skin digestion protocol v3');
  assert.equal(plan.lot.name, s.lotLow);
  assert.equal(plan.person.name, '박지민'); assert.equal(plan.compareWith.name, s.runB);
  assert.equal(plan.ready, false);
  const text = plan.checks.map(c => c.level + ':' + c.text).join('\n');
  assert.match(text, /block:Cytek Aurora 교정 기한/); assert.match(text, /warn:.*이전 버전이라/); assert.match(text, /C4-2291은 유효기간이 지나 제외/); assert.match(text, /warn:Collagenase IV lot C4-2310을 씁니다/);
});

test('registering a plan and moving its status keeps provenance and order', () => {
  const w = seedLab(), o = w.onto, me = w.members[0].id, plan = planRun(o, { projectId: byName(o, w.story.project).id, date: '2026-11-13', today: TODAY });
  const id = ontologyAction(w, me, 'run.plan', { runName: plan.runName, date: plan.date, projectId: plan.project.id, personId: plan.person.id, protocolVersionId: plan.protocolVersion.id, lotId: plan.lot.id, equipmentId: plan.equipment.id }, 'owner');
  const run = o.entities.find(e => e.id === id), doc = o.documents.find(d => d.id === run.sources[0].docId);
  assert.equal(run.attrs.status, '계획');
  for (const r of o.relations.filter(r => r.from === id || r.to === id)) assert.equal(doc.text.slice(r.sources[0].start, r.sources[0].end), r.sources[0].quote);
  assert.equal(view(o).out(id).length, 4);
  assert.throws(() => ontologyAction(w, me, 'run.plan', { runName: plan.runName, date: plan.date, projectId: plan.project.id }, 'owner'), /이미/);
  ontologyAction(w, me, 'run.status', { id, status: '실행' }, 'owner');
  assert.throws(() => ontologyAction(w, me, 'run.status', { id, status: '계획' }, 'owner'), /순서/);
  assert.ok(onboarding(w, me).find(s => s.key === 'plan').done);
});

test('replies carry cards computed from the ontology', () => {
  const w = seedLab(), me = w.members[0].id, o = w.onto, s = w.story;
  const r = reply(w, me, { intent: 'plan_run', target: byName(o, s.project).id, router: 'rule' }, '11/13 실험 준비', TODAY);
  assert.equal(r.card.kind, 'plan'); assert.equal(r.card.plan.date, '2026-11-13');
  assert.equal(reply(w, me, { intent: 'lineage', target: byName(o, s.resultA).id, router: 'rule' }, s.resultA, TODAY).card.answer.tool, 'lineage');
  assert.equal(reply(w, me, { intent: 'run_status', target: byName(o, s.runB).id, router: 'rule' }, s.runB + ' 완료했어', TODAY).card.status, '완료');
  const steps = onboarding(w, me);
  assert.match(steps.find(x => x.key === 'record').say, new RegExp(s.pending.run)); assert.match(steps.find(x => x.key === 'trace').say, /TSLP 원고 Figure 2B/);
});

test('chat API: greeting, record through structuring, follow-up after confirming', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-070-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  try {
    const a = await req('/auth/register', { email: 'pi@test.org', name: 'PI', password: 'Synthetic-test-password-2026!' });
    const id = (await req('/workspaces', undefined, a.cookie)).data.find(w => w.demo).id;
    await enter(req, id, a.cookie);
    const w0 = (await req('/workspaces/' + id, undefined, a.cookie)).data;
    assert.ok(!w0.chat[0].handoffs?.length); assert.equal(w0.rooms.setup, undefined, '예시 연구실에는 시작 안내 Bot이 없습니다(새 연구실에만 있습니다)'); assert.equal(w0.onboarding.length, 10);
    const rec = await req('/workspaces/' + id + '/chat', { message: '기록: 2026-11-11 실행 ' + w0.story.runB + ' 추가 측정. 시료 S-9001을 Cytek Aurora로 측정했고 원자료는 D-9001에 저장했다.' }, a.cookie);
    assert.equal(rec.status, 201);
    const last = rec.data.chat.at(-1); assert.equal(last.card.kind, 'review');
    assert.ok(rec.data.onto.entities.some(e => e.name === 'D-9001' && e.status === 'proposed'));
    const done = await req('/workspaces/' + id + '/actions', { type: 'review.extraction', payload: { id: last.card.extractionId }, chat: true }, a.cookie);
    assert.match(done.data.workspace.chat.at(-1).text, /반영/);
    const ask = await req('/workspaces/' + id + '/chat', { message: '지금 점검할 문제 있어?' }, a.cookie);
    assert.equal(ask.data.chat.at(-1).card.kind, 'issues');
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});
