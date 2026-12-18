// 0.14.0 시험: 누가 무엇을 보는가. 직군의 기본 표, 사람마다의 예외, 다듬는 중, 서버가 거르는지, 권한 밖 질문의 답, 권한 없는 반영 거절.
// 화면이 아니라 서버 응답을 봅니다(화면에서만 숨기는 것이 아니라 서버가 보내지 않는지).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { seedLab } from '../server/seed.mjs';
import { createApp } from '../server/index.mjs';
import { ontologyAction } from '../server/ontology.mjs';
import { scopeFor, guard, personas, permView } from '../server/scope.mjs';
import { deniedBy } from '../server/chat.mjs';
import { ACTION_POLICY } from '../server/policy.mjs';
import { accessOf, DEFAULT_ACCESS, AREAS, ROLES, areasIn } from '../shared/access.mjs';
import { TYPES } from '../shared/schema.mjs';
import { view, findIssues } from '../shared/graph.mjs';
import { listBots } from '../shared/bots.mjs';
import { enter } from './enter.mjs';

const TODAY = '2026-11-12';
const person = (w, name) => w.onto.entities.find(e => e.type === 'person' && e.name === name);
const as = (w, name) => { const me = w.members[0].id; w.viewAs = { [me]: person(w, name).id }; return scopeFor(w, me, 'owner'); };
const hiddenOf = see => AREAS.filter(a => see[a] === 'none');

test('직군의 기본 표: 책임자는 전부, 인턴은 구매 · 연구비 · 정부과제 · 논문 · 지식재산이 안 보이고 보기만, 행정은 실험 · 이미징 · 데이터가 안 보입니다', () => {
  assert.deepEqual(Object.keys(DEFAULT_ACCESS), ROLES);
  for (const r of ROLES) assert.deepEqual(Object.keys(DEFAULT_ACCESS[r]), AREAS, r);
  assert.ok(AREAS.every(a => DEFAULT_ACCESS['교수'][a] === 'edit'));
  assert.deepEqual(hiddenOf(DEFAULT_ACCESS['연구인턴']), ['grant', 'finance', 'paper', 'ip']);
  assert.ok(AREAS.every(a => DEFAULT_ACCESS['연구인턴'][a] !== 'edit'), '인턴은 기본으로는 보기만 합니다');
  assert.deepEqual(hiddenOf(DEFAULT_ACCESS['행정']), ['sample', 'experiment', 'imaging', 'compute', 'data', 'paper']);
  assert.deepEqual(['people', 'project', 'grant', 'finance'].map(a => DEFAULT_ACCESS['행정'][a]), ['view', 'view', 'edit', 'edit']);
  assert.deepEqual(hiddenOf(DEFAULT_ACCESS['박사과정']), ['ip']); assert.deepEqual(hiddenOf(DEFAULT_ACCESS['석사과정']), ['grant', 'finance', 'ip']);
  assert.deepEqual(hiddenOf(DEFAULT_ACCESS['박사후연구원']), []); assert.deepEqual(hiddenOf(DEFAULT_ACCESS['연구원']), ['ip']);
});

test('서버가 거릅니다: 볼 수 없는 영역의 객체 · 관계 · 기록 · 문제는 걸러 낸 온톨로지에 없고, 개수와 Bot도 보이는 것만 셉니다', () => {
  const w = seedLab(), lead = as(w, '김 교수'), intern = as(w, '신가은'), admin = as(w, '노은정');
  assert.deepEqual([lead.onto.entities.length, intern.onto.entities.length, admin.onto.entities.length], [9667, 9251, 1261]);
  const types = s => new Set(s.onto.entities.map(e => e.type));
  for (const t of ['purchase', 'fund', 'vendor', 'proposal', 'grant_report', 'manuscript', 'patent', 'agreement']) assert.ok(types(lead).has(t) && !types(intern).has(t), t);
  for (const t of ['run', 'sample', 'dataset', 'figure', 'microscope', 'server', 'manuscript']) assert.ok(!types(admin).has(t), t);
  for (const t of ['person', 'project', 'purchase', 'fund', 'proposal', 'lot', 'equipment', 'conference']) assert.ok(types(admin).has(t), t);
  // 관계는 양쪽이 모두 보일 때만 남습니다.
  for (const s of [intern, admin]) assert.ok(s.onto.relations.every(r => s.visible.has(r.from) && s.visible.has(r.to)));
  assert.ok(intern.onto.relations.length < lead.onto.relations.length);
  // 기록: 거기서 나온 객체 가운데 볼 수 있는 것이 있어야 보입니다.
  assert.ok(admin.onto.documents.length < intern.onto.documents.length && intern.onto.documents.length < lead.onto.documents.length);
  const financeDoc = w.onto.documents.find(d => w.onto.entities.some(e => e.type === 'purchase' && e.sources.some(s => s.docId === d.id)) && !w.onto.entities.some(e => !['purchase', 'fund', 'vendor'].includes(e.type) && e.sources.some(s => s.docId === d.id)));
  if (financeDoc) assert.ok(!intern.onto.documents.some(d => d.id === financeDoc.id));
  // 문제: 영역이 안 보이면 문제도 없고, 곁가지만 안 보이면 그 문장만 뺍니다("구매 요청 PO-…").
  const li = findIssues(lead.onto, TODAY), ii = findIssues(intern.onto, TODAY);
  assert.equal(li.length, 98); assert.ok(ii.length < li.length);
  assert.ok(!ii.some(i => ['finance', 'grant', 'paper', 'ip'].includes(i.area)));
  const low = k => k.find(i => i.kind === 'lot_low' && /C4-2310/.test(i.title));
  assert.match(low(li).detail, /구매 요청 PO-2026-029/); assert.doesNotMatch(low(ii).detail, /구매 요청|PO-/); assert.match(low(ii).detail, /남은 수량 1 vial/);
  assert.ok(low(ii).nodes.every(id => intern.visible.has(id))); assert.equal(low(ii).id, low(li).id, '문제의 번호는 그대로여서 조치 요청이 이어집니다');
  // 개수와 Bot
  const servers = lead.onto.entities.filter(e => e.type === 'server' && e.status === 'confirmed').length; assert.equal(listBots(view(lead.onto)).total, 80 + servers);
  assert.ok(listBots(view(admin.onto)).total < 80 + servers); assert.equal(listBots(view(admin.onto)).groups.find(x => x.kind === 'equip').bots.length, 26, '행정에게는 이미징의 현미경 Bot이 없습니다');
});

test('사람마다 조정: 직군 값 위에 그 사람에게만 준 예외가 얹히고, 책임자만 바꿉니다', () => {
  const w = seedLab(), me = w.members[0].id, act = (type, p) => { const s = scopeFor(w, me, 'owner'); guard(w, s, type, p); return ontologyAction(w, me, type, p, 'owner', 1); };
  // 예시 연구실의 처음 예외: 랩매니저는 구매 · 연구비를 바꾸고, 인턴 한 사람은 실험 기록을 남깁니다.
  assert.equal(as(w, '송미경').see.finance, 'edit'); assert.equal(as(w, '임현우').see.finance, 'view');
  assert.equal(as(w, '홍지후').see.experiment, 'edit'); assert.equal(as(w, '신가은').see.experiment, 'view');
  assert.deepEqual(personas(w).filter(p => p.featured).map(p => p.name + ' ' + p.class), ['김 교수 교수', '박지민 박사과정', '신가은 연구인턴', '노은정 행정', '송미경 연구원']);
  assert.equal(personas(w).find(p => p.name === '송미경').exceptions, 1);
  // 책임자가 인턴 한 사람에게 논문을 열어 줍니다. 같은 직군의 다른 사람은 그대로입니다.
  const gaeun = person(w, '신가은');
  as(w, '김 교수'); act('perm.person', { personId: gaeun.id, area: 'paper', level: 'view' });
  assert.equal(as(w, '신가은').see.paper, 'view'); assert.ok(as(w, '신가은').onto.entities.some(e => e.type === 'manuscript'));
  assert.equal(as(w, '홍지후').see.paper, 'none'); assert.ok(!as(w, '홍지후').onto.entities.some(e => e.type === 'manuscript'));
  as(w, '김 교수'); assert.deepEqual(permView(w).people[gaeun.id].exceptions, [{ area: 'paper', level: 'view', base: 'none' }]);
  // 직군 값으로 되돌리면 예외가 사라집니다.
  act('perm.person', { personId: gaeun.id, area: 'paper', level: null });
  assert.equal(as(w, '신가은').see.paper, 'none'); as(w, '김 교수'); assert.equal(w.perm.people[gaeun.id], undefined);
  // 직군 전체를 바꾸면 그 직군 모두에게, 기본 표와 같아지면 고친 값이 지워집니다.
  act('perm.role', { role: '연구인턴', area: 'finance', level: 'view' });
  assert.deepEqual([as(w, '신가은').see.finance, as(w, '홍지후').see.finance], ['view', 'view']);
  as(w, '김 교수'); act('perm.role', { role: '연구인턴', area: 'finance', level: 'none' }); assert.deepEqual(w.perm.roles['연구인턴'], {});
  // 책임자의 권한은 줄일 수 없고, 책임자가 아니면 권한을 바꿀 수 없습니다.
  assert.throws(() => act('perm.person', { personId: person(w, '김 교수').id, area: 'paper', level: 'none' }), /책임자의 권한은 줄일 수 없습니다/);
  assert.throws(() => act('perm.role', { role: '교수', area: 'paper', level: 'view' }), /직군 값이 올바르지 않습니다/);
  as(w, '박지민'); assert.throws(() => act('perm.role', { role: '연구인턴', area: 'finance', level: 'view' }), /책임자만 할 수 있는 일입니다/);
  assert.throws(() => act('perm.draft', { area: 'paper', on: true }), /책임자만/);
  for (const t of ['perm.role', 'perm.person', 'perm.draft']) assert.equal(ACTION_POLICY[t].gate, 'owner');
  assert.ok(w.audit.some(a => a.action === '사람 권한 변경') && w.audit.some(a => a.action === '직군 권한 변경'));
  // 계정이 열람 전용이면 바꿀 수 있는 영역도 보기만 합니다.
  w.viewAs[me] = person(w, '박지민').id; assert.ok(Object.values(scopeFor(w, me, 'viewer').see).every(l => l !== 'edit'));
  assert.deepEqual(accessOf(w.perm, { id: 'x', attrs: {} }), DEFAULT_ACCESS['연구인턴'], '직군을 모르는 사람은 가장 좁은 표를 따릅니다');
});

test('다듬는 중: 켜면 그 영역을 바꿀 수 있는 사람에게만 보이고, 끄면 다시 보입니다', () => {
  const w = seedLab(), me = w.members[0].id, n = (name, type) => as(w, name).onto.entities.filter(e => e.type === type).length;
  const draft = on => { as(w, '김 교수'); guard(w, scopeFor(w, me, 'owner'), 'perm.draft', { area: 'paper', on }); ontologyAction(w, me, 'perm.draft', { area: 'paper', on }, 'owner', 1); };
  const all = n('김 교수', 'manuscript');
  assert.deepEqual([n('박지민', 'manuscript'), n('문예린', 'manuscript'), n('송미경', 'manuscript')], [all, all, all], '평소에는 박사과정(바꿈) · 석사과정(봄) · 연구원(봄) 모두 봅니다');
  draft(true);
  assert.deepEqual([n('김 교수', 'manuscript'), n('박지민', 'manuscript'), n('문예린', 'manuscript'), n('송미경', 'manuscript')], [all, all, 0, 0]);
  assert.equal(as(w, '문예린').see.paper, 'none'); assert.equal(as(w, '박지민').see.paper, 'edit');
  // 볼 수 없는 사람이 물으면 다듬는 중이라고 답합니다.
  assert.deepEqual(deniedBy('TSLP 원고 진행 상황 알려 줘', w.onto, as(w, '문예린')), ['paper']);
  draft(false);
  assert.equal(n('문예린', 'manuscript'), all); assert.equal(deniedBy('TSLP 원고 진행 상황 알려 줘', w.onto, as(w, '문예린')), null);
});

test('권한 밖을 가리킨 말을 알아봅니다: 볼 수 없는 대상이나 영역만 말했을 때만 막고, 볼 수 있는 것이 걸리면 답하게 둡니다', () => {
  const w = seedLab(), intern = as(w, '신가은'), admin = as(w, '노은정'), lead = as(w, '김 교수');
  assert.deepEqual(deniedBy('연구비 얼마 남았어?', w.onto, intern), ['finance']);
  assert.deepEqual(deniedBy('PO-2026-029 어떻게 됐어?', w.onto, intern), ['finance']);
  // 0.18.0: 보이는 대상을 들어 닫힌 영역을 물어도 그 영역을 볼 수 없다고 답합니다.
  assert.deepEqual(deniedBy('P-07 연구비 얼마 남았어?', w.onto, intern), ['finance']); assert.equal(deniedBy('P-07 진행 상황 정리해 줘', w.onto, intern), null);
  assert.deepEqual(deniedBy('TSLP 원고 진행 상황 알려 줘', w.onto, intern), ['paper']);
  assert.deepEqual(deniedBy('PR-2027-02 남은 일 알려 줘', w.onto, intern), ['grant']);
  assert.deepEqual(deniedBy('Figure 2B 어떻게 나왔어?', w.onto, admin), ['data']);
  assert.deepEqual(deniedBy('SP8 요즘 누가 썼어?', w.onto, admin), ['imaging']);
  for (const m of ['지금 점검할 문제 있어?', '다가오는 마감 알려 줘', '사용법 알려 줘', 'Cytek Aurora 요즘 누가 썼어?', 'Figure 2B 어떻게 나왔어?', 'CD45 항체 다 썼네']) assert.equal(deniedBy(m, w.onto, intern), null, m);
  for (const m of ['연구비 얼마 남았어?', 'PO-2026-029 어떻게 됐어?', 'TSLP 원고 진행 상황 알려 줘', 'Figure 2B 어떻게 나왔어?']) assert.equal(deniedBy(m, w.onto, lead), null, m);
  assert.deepEqual(areasIn('연구비 얼마 남았어?'), ['finance']); assert.ok(areasIn('특허 출원 어디까지 됐어?').includes('ip'));
  assert.ok(Object.keys(TYPES).every(t => AREAS.includes(TYPES[t].cat)), '모든 종류는 영역이 있어 빠짐없이 걸러집니다');
});

test('대화 API: 인턴으로 들어가면 응답에 구매 · 연구비가 없고, 권한 밖을 물으면 볼 권한이 없다고 답하고, 권한 없는 반영은 거절합니다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-0140-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  try {
    const a = await req('/auth/register', { email: 'pi@test.org', name: 'PI', password: 'Synthetic-test-password-2026!' });
    const id = (await req('/workspaces', undefined, a.cookie)).data.find(w => w.demo).id, chat = body => req('/workspaces/' + id + '/chat', body, a.cookie), act = (type, payload) => req('/workspaces/' + id + '/actions', { type, payload, chat: true }, a.cookie);
    // 고르기 전: 고를 수 있는 사람만 받고, 대화도 할 수 없습니다.
    const before = (await req('/workspaces/' + id, undefined, a.cookie)).data;
    assert.equal(before.needPersona, true); assert.equal(before.onto, undefined); assert.equal(before.personas.length, 18);
    assert.equal((await chat({ message: '지금 점검할 문제 있어?' })).status, 409);

    // 책임자: 전부 보이고, 권한 표를 받습니다.
    const lead = await enter(req, id, a.cookie, '김 교수');
    assert.deepEqual([lead.persona.name, lead.persona.class, lead.lead], ['김 교수', '교수', true]); assert.equal(lead.onto.entities.length, 9667);
    assert.ok(lead.perm.roles['연구인턴'] && lead.perm.defaults && Object.keys(lead.perm.people).length === 18);
    assert.equal(lead.chat[0].speaker.target, lead.persona.id, '개인 Bot은 그 사람의 개인 Bot입니다'); assert.equal(lead.onboarding.length, 10);
    await chat({ message: '연구비 얼마 남았어?' });

    // 인턴: 구매 · 연구비 · 정부과제 · 논문 · 지식재산이 응답에 없습니다.
    const intern = await enter(req, id, a.cookie, '신가은');
    assert.deepEqual([intern.persona.class, intern.lead, intern.perm], ['연구인턴', false, undefined]);
    assert.equal(intern.onto.entities.length, 9251); assert.equal(intern.stats.entities, 9251, '개수도 보이는 것만 셉니다');
    for (const t of ['purchase', 'fund', 'vendor', 'proposal', 'manuscript', 'patent']) assert.ok(!intern.onto.entities.some(e => e.type === t), t);
    assert.ok(!JSON.stringify(intern.onto).includes('PO-2026-029'), '구매 요청 번호가 응답 어디에도 없습니다');
    assert.ok(!JSON.stringify(intern.issues).includes('PO-2026-029')); assert.ok(!intern.issues.some(i => i.area === 'finance'));
    assert.deepEqual(Object.entries(intern.access).filter(([, l]) => l === 'none').map(([k]) => k), ['grant', 'finance', 'paper', 'ip']);
    assert.equal(intern.chat.length, 1, '대화는 누구로 보는지마다 따로입니다(책임자로 한 대화가 보이지 않습니다)');
    assert.deepEqual(intern.onboarding.map(s => s.key), ['look', 'trace', 'approve', 'learn'].filter(k => k !== 'approve'), '권한이 없는 단계는 보여 주지 않습니다');
    assert.ok(!intern.audit.some(x => !x.target), '대상 없는 감사 기록(권한 · 초대)은 책임자만 봅니다');

    // 권한 밖 질문
    const denied = (await chat({ message: '연구비 얼마 남았어?' })).data.chat.at(-1);
    assert.equal(denied.text, '구매 · 연구비는 지금 연구인턴 권한으로는 볼 수 없어요. 책임자가 열어 주면 답할 수 있어요.');
    assert.deepEqual(denied.card, { kind: 'unknown', items: [{ name: '구매 · 연구비', state: '볼 권한 없음' }] }); assert.equal(denied.speaker.name, '개인 Bot');
    assert.match((await chat({ message: 'PO-2026-029 어떻게 됐어?' })).data.chat.at(-1).text, /^구매 · 연구비는 지금 연구인턴 권한으로는 볼 수 없어요/);
    assert.match((await chat({ message: 'TSLP 원고 진행 상황 알려 줘' })).data.chat.at(-1).text, /^논문은 지금 연구인턴 권한으로는 볼 수 없어요/);
    // 볼 수 있는 것은 그대로 답합니다.
    assert.equal((await chat({ message: 'TSLP 원고 Figure 2B 어떻게 나왔어?' })).data.chat.at(-1).card.answer.tool, 'lineage');
    const issues = (await chat({ message: '지금 점검할 문제 있어?' })).data;
    assert.match(issues.chat.at(-1).text, new RegExp('확인할 문제 ' + intern.issues.filter(i => !i.handled).length + '건'));

    // 권한 없는 반영: 인턴은 시약 · 재고를 볼 수만 있어 "다 썼네"를 반영하지 않습니다.
    const said = (await chat({ message: 'CD45 항체 다 썼네' })).data, lot = w => w.onto.entities.find(e => e.name === 'Anti-CD45 BV510 lot A45-2730').attrs.quantity;
    assert.equal(said.chat.at(-1).text, '시약 · 재고는 볼 수만 있어요. 바꿀 권한이 없어 반영하지 않았어요. 담당자나 책임자에게 알려 주세요.');
    assert.equal(lot(said), '225'); assert.equal(said.captures.length, 0);
    assert.match((await chat({ message: 'Cytek Aurora 레이저가 이상해' })).data.chat.at(-1).text, /^장비 · 시설은 볼 수만 있어요/);
    assert.match((await chat({ message: '예시 재고표 넣어 줘' })).data.chat.at(-1).text, /시약 · 재고 표는 그 영역을 바꿀 수 있는 사람만 넣을 수 있어요/);
    assert.match((await chat({ message: '기록: 2026-11-12 실행 R-9400 진행. 시료 S-9400을 Cytek Aurora로 측정했다.' })).data.chat.at(-1).text, /실험 영역을 바꿀 수 있는 사람만 남길 수 있어요/);
    // 버튼으로 하는 일도 서버가 막습니다.
    const lotId = said.onto.entities.find(e => e.name === 'Anti-CD45 BV510 lot A45-2730').id;
    const no = await act('purchase.request', { lotId });
    assert.deepEqual([no.status, no.data.error], [403, '시약 · 재고 영역은 볼 수만 있습니다. 바꿀 권한이 없습니다.']);
    assert.equal((await act('perm.role', { role: '연구인턴', area: 'finance', level: 'view' })).status, 403);
    const hiddenId = lead.onto.entities.find(e => e.type === 'purchase').id;
    assert.equal((await chat({ message: '소개해 줘', about: hiddenId })).status, 403);

    // 박사과정: 시약을 바꿀 수 있어 그대로 반영됩니다. 지식재산 · 계약만 안 보입니다.
    const phd = await enter(req, id, a.cookie, '박지민');
    assert.equal(phd.onto.entities.length, 9657);
    const ok = (await chat({ message: 'CD45 항체 다 썼네' })).data;
    assert.equal(lot(ok), '0'); assert.equal(ok.chat.at(-3).speaker.name, '개인 Bot', '개인 Bot의 방에서는 개인 Bot이 말합니다');
    assert.equal((await act('capture.undo', { id: ok.captures[0].id })).status, 200);

    // 행정: 실험 · 이미징 · 데이터가 안 보이고, 구매 · 연구비는 다룹니다.
    const admin = await enter(req, id, a.cookie, '노은정');
    assert.equal(admin.onto.entities.length, 1261); assert.ok(admin.onto.entities.some(e => e.type === 'purchase') && !admin.onto.entities.some(e => e.type === 'run'));
    assert.match((await chat({ message: 'Figure 2B 어떻게 나왔어?' })).data.chat.at(-1).text, /^데이터 · 결과 · Figure은\(는\) 지금 행정 권한으로는 볼 수 없어요/);
    assert.match((await chat({ message: '다음 실험 준비해 줘' })).data.chat.at(-1).text, /^실험은 지금 행정 권한으로는 볼 수 없어요/);

    // 책임자가 다듬는 중을 켜면 석사과정에게 논문이 감춰지고, 물으면 다듬는 중이라고 답합니다. 사람에게 예외를 주면 그 사람만 달라집니다.
    await enter(req, id, a.cookie, '김 교수');
    assert.equal((await act('perm.draft', { area: 'paper', on: true })).status, 200);
    const gaeun = lead.personas.find(p => p.name === '신가은').id;
    assert.equal((await act('perm.person', { personId: gaeun, area: 'finance', level: 'view' })).data.workspace.perm.people[gaeun].exceptions.length, 1);
    const ms = await enter(req, id, a.cookie, '문예린');
    assert.ok(!ms.onto.entities.some(e => e.type === 'manuscript')); assert.deepEqual(ms.drafts, []);
    assert.equal((await chat({ message: 'TSLP 원고 진행 상황 알려 줘' })).data.chat.at(-1).text, '논문은 다듬는 중이라 아직 볼 수 없어요. 공개되면 답할 수 있어요.');
    const phd2 = await enter(req, id, a.cookie, '박지민');
    assert.ok(phd2.onto.entities.some(e => e.type === 'manuscript')); assert.deepEqual(phd2.drafts, ['paper'], '바꿀 수 있는 사람에게는 보이고, 다듬는 중이라고 알려 줍니다');
    const again = await enter(req, id, a.cookie, '신가은');
    assert.ok(again.onto.entities.some(e => e.type === 'purchase'), '예외를 받은 인턴은 구매 · 연구비를 봅니다'); assert.equal(again.chat.length > 1, true, '그 사람으로 한 대화는 다시 들어와도 남아 있습니다');
    assert.ok(!(await enter(req, id, a.cookie, '홍지후')).onto.entities.some(e => e.type === 'purchase'), '같은 직군의 다른 인턴은 그대로입니다');
    // 다시 고르기
    const cleared = (await req('/workspaces/' + id + '/persona', { personId: null }, a.cookie)).data;
    assert.equal(cleared.needPersona, true);
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});
