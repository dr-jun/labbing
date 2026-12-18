// 0.24.0 고침 11(공동연구자 의견): 근무 현황 · 시약 사용 보고서 · 유효기간 임박 · 실험노트 · 사람에게 남긴 말 · 과제별 진행
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path'; import os from 'node:os'; import { mkdtemp, rm } from 'node:fs/promises';
import { seedLab } from '../server/seed.mjs';
import { scopeFor } from '../server/scope.mjs';
import { routeByRules, reply } from '../server/chat.mjs';
import { presenceView, presenceAction } from '../server/daily.mjs';
import { notebookList, notebookEntry, notebookNews, notebookAction, deliverNotices } from '../server/notebook.mjs';
import { relaysView, relayAction, waiting } from '../server/relay.mjs';
import { createApp } from '../server/index.mjs';
import { view } from '../shared/graph.mjs';
import { usageReport, usageCsv, isSoon, usesOf, lastLine } from '../shared/usage.mjs';
import { countsOf } from '../shared/whereabouts.mjs';
import { progressOf, PART_OF } from '../shared/progress.mjs';
import { GROUPS } from '../shared/schema.mjs';
import { josa } from '../shared/text.mjs';

const TODAY = '2026-11-12', lab = () => { const w = seedLab(); w.demo = true; return w; };
const E = (w, name) => w.onto.entities.find(e => e.name === name);
const as = (w, name) => { const m = w.members[0].id; w.viewAs = { [m]: w.onto.entities.find(e => e.type === 'person' && e.name === name).id }; return scopeFor(w, m, 'owner'); };
const said = (w, sc, q) => { const r = routeByRules(q, sc.onto); return { r, a: reply({ ...sc.ws }, w.members[0].id, { ...r, router: 'rule' }, q, TODAY) }; };

test('의견에 나온 말: 출근 · 시약 정리 · 유효기간 · 실험노트를 물으면 새 기록으로 받지 않고 세어서 답합니다', () => {
  const w = lab(), sc = as(w, '김 교수');
  for (const [q, intent, card] of [['애들 다 출근했냐', 'presence', 'presence'], ['누가 어디에서 뭐하고 있나', 'presence', 'presence'], ['자주 사용하는 시약과 그렇지 않은 시약을 월별 프로젝트 단위로 정리해줘', 'usage', 'usage'], ['유효기간 임박한 시약 있어?', 'expiring', 'expiring'], ['새로 낸 실험노트 있어?', 'notes', 'notes']]) {
    const { r, a } = said(w, sc, q); assert.equal(r.intent, intent, q); assert.equal(a.card.kind, card, q); assert.doesNotMatch(a.text, /반영했|출근 기록은 아직 없/);
  }
  assert.match(said(w, sc, '애들 다 출근했냐').a.text, /18명 가운데 14명이 출근/);
  for (const q of ['R-1181이랑 R-1181-2 비교해 줘', 'Anti-CD4 두 Lot 비교 실험 준비해 줘', '지금 점검할 문제 있어?']) assert.ok(!['presence', 'usage', 'expiring', 'notes'].includes(routeByRules(q, sc.onto).intent), q);
});

test('방을 짚어 물으면 그 방에 있는 사람만 답합니다', () => {
  const w = lab(), sc = as(w, '김 교수');
  for (const q of ['지금 동물실험실에 누구 있어?', '동물실험실에 누구 있어', '누가 동물실험실에 있어?', '동물실험실에 몇 명 있어?']) { const { r, a } = said(w, sc, q); assert.equal(r.intent, 'presence', q); assert.match(a.text, /지금 동물실험실에는 .*임현우/, q); assert.ok(a.card.room, q); assert.doesNotMatch(a.text, /18명/); }
  for (const q of ['누가 동물실험실에 들어갈 수 있어?', '동물실험실 장비 보여줘', '동물실험실에 들어갈 수 있는 사람 누구야']) assert.ok(!routeByRules(q, sc.onto).room, q);
});

test('근무 현황: 모두를 한 번씩 세고, 상태는 본인 것만 바꿉니다', () => {
  const w = lab(), sc = as(w, '김 교수'), list = presenceView(w, sc), n = countsOf(list), people = w.onto.entities.filter(e => e.type === 'person' && e.status === 'confirmed');
  assert.equal(new Set(list.map(x => x.id)).size, list.length); assert.ok(list.length <= people.length); assert.equal(Object.values(n).reduce((a, b) => a + b, 0), list.length);
  const kim = list.find(x => x.name === '최민재'); assert.deepEqual([kim.state, kim.from], ['in', 'booking']); assert.match(kim.room.name, /유세포분석실/);
  const intern = as(w, '신가은'); presenceAction(w, intern, w.members[0].id, 'presence.set', { state: 'in', note: '염색 준비' });
  const after = presenceView(w, as(w, '김 교수')); assert.equal(after.find(x => x.name === '신가은').state, 'in'); assert.equal(after.filter(x => x.state !== list.find(y => y.id === x.id).state).length, 1, '다른 사람은 그대로입니다');
  assert.throws(() => presenceAction(w, intern, w.members[0].id, 'presence.set', { state: '순간이동' }));
});

test('시약 사용 보고서: 달마다 · 과제마다 나눈 수를 더하면 합계와 같습니다', () => {
  const w = lab(), g = view(w.onto), r = usageReport(g, TODAY, { months: 6 });
  assert.equal(r.months.length, 6); assert.equal(r.months.at(-1), '2026-11');
  for (const x of r.rows) assert.equal(Object.values(x.months).reduce((a, b) => a + b, 0), x.total, x.name);
  for (const p of r.projects) { assert.equal(Object.values(p.months).reduce((a, b) => a + b, 0), p.total); for (const [id, n] of Object.entries(p.reagents)) assert.equal(Object.values(p.detail[id]).reduce((a, b) => a + b, 0), n); }
  const top = r.rows.find(x => x.id === r.often[0]), lots = new Set(g.nodes.filter(n => n.type === 'lot' && n.name.startsWith(top.name + ' lot')).map(n => n.id));
  const runs = new Set(w.onto.relations.filter(x => x.type === 'uses' && lots.has(x.to)).map(x => x.from).filter(id => { const e = g.byId.get(id); return e?.type === 'run' && e.attrs.date >= '2026-06-01' && e.attrs.date <= TODAY && e.attrs.status !== '계획'; }));
  assert.equal(top.total, runs.size, '원 기록을 따로 센 값과 같습니다');
  for (const id of r.rare) assert.ok(r.rows.find(x => x.id === id).stock > 0, '재고가 없는 것은 넣지 않습니다');
  const pid = E(w, 'P-12 · 항-TSLP 항체 후보 비임상 효능 평가').id, one = usageReport(g, TODAY, { months: 6, project: pid }); assert.ok(one.runs < r.runs); assert.equal(one.projects.length, 1);
  assert.ok(usageCsv(r).includes('MC903'));
});

test('유효기간: 일주일 전부터 알리고, 마지막으로 쓴 사람을 함께 보입니다', () => {
  const w = lab(), g = view(w.onto), lot = { attrs: { expiry: '2026-11-19', quantity: '3' } };
  assert.equal(isSoon(lot, '2026-11-12'), true); assert.equal(isSoon(lot, '2026-11-11'), false); assert.equal(isSoon(lot, '2026-11-19'), true); assert.equal(isSoon(lot, '2026-11-20'), false, '지난 것은 임박이 아닙니다'); assert.equal(isSoon({ attrs: { ...lot.attrs, quantity: '0' } }, '2026-11-12'), false);
  const soon = w.onto.entities.filter(e => e.type === 'lot' && isSoon(e, TODAY)); assert.equal(soon.length, 4);
  assert.equal(lastLine(usesOf(g, E(w, 'Anti-CD207 AF488 lot A27-3817').id, TODAY)), '마지막으로 쓴 사람은 강태윤(11/5, R-1358)');
  assert.equal(view(w.onto).nodes.length, g.nodes.length);
});

test('실험노트: 작성자가 쓰고 내면 책임자에게 알리고, 작성자가 아닌 사람이 확인하면 잠깁니다', () => {
  const w = lab(), m = w.members[0].id, run = E(w, 'R-1345').id, before = notebookNews(w, as(w, '김 교수'));
  const lead = () => as(w, '김 교수'), me = () => as(w, '박지민'), act = (sc, type, p) => notebookAction(w, sc, m, 'notebook.' + type, p);
  assert.equal(notebookEntry(w, me(), run).status, 'draft');
  assert.throws(() => act(lead(), 'save', { id: run, conclusion: '대신 씀' }), /작성자만/);
  act(me(), 'save', { id: run, observations: '9일째 귀가 붉고 각질이 보였다.', conclusion: '모델이 만들어졌다.' });
  assert.throws(() => act(lead(), 'witness', { id: run }), /제출된 노트만/);
  act(me(), 'submit', { id: run });
  assert.throws(() => act(me(), 'save', { id: run, results: '바꿈' }), /이미 제출한/); assert.throws(() => act(me(), 'witness', { id: run }), /작성자가 아닌/);
  const news = notebookNews(w, lead()); assert.equal(news.news[0].id, run); assert.equal(news.todo, before.todo + 1); assert.notEqual(news.rev, before.rev);
  const sc = lead(); deliverNotices(w, sc); deliverNotices(w, sc); const mail = w.chats[sc.chatKey].filter(x => x.intent === 'notebook'); assert.equal(mail.length, 1, '한 번만 알립니다'); assert.match(mail[0].text, /박지민 님이 실험노트를 냈어요/); assert.deepEqual(mail[0].card, { kind: 'note', id: run });
  act(lead(), 'witness', { id: run, comment: '대조군 값도 적어 주세요.' });
  const done = notebookEntry(w, me(), run); assert.equal(done.status, 'locked'); assert.equal(done.witnessName, '김 교수'); assert.throws(() => act(me(), 'save', { id: run }), /잠긴 기록/);
  const back = me(); deliverNotices(w, back); assert.match(w.chats[back.chatKey].at(-1).text, /확인하고 잠갔어요[\s\S]*대조군 값도/);
  assert.ok(notebookList(w, lead()).entries.length > 1000);
});

test('남긴 말: 보고 · 답하고 · 할 일로 받은 때가 차례로 남고, 예시로 넣은 말은 다시 전하지 않습니다', () => {
  const w = lab(), m = w.members[0].id, hs = as(w, '김 교수'), old = relaysView(w, hs); assert.equal(old.length, 4); assert.equal(waiting(w, as(w, '이수아')).length, 0); assert.equal(relaysView(w, as(w, '신가은')).length, 0, '주고받은 두 사람에게만 보입니다');
  for (const r of old) { assert.equal(r.log[0].kind, 'sent'); for (let i = 1; i < r.log.length; i++) assert.ok(r.log[i].at > r.log[i - 1].at); }
  const to = E(w, '김하늘').id, id = relayAction(w, hs, m, 'relay.send', { to, text: '내일 발표 자료를 올려 주세요.' }), kim = as(w, '김하늘');
  relayAction(w, kim, m, 'relay.ack', { id }); relayAction(w, kim, m, 'relay.answer', { id, text: '저녁까지 올리겠습니다.' }); relayAction(w, kim, m, 'relay.task', { id, due: '2026-11-13' }); relayAction(w, kim, m, 'relay.done', { id });
  const r = relaysView(w, as(w, '김 교수')).find(x => x.id === id); assert.deepEqual(r.log.map(x => x.kind), ['sent', 'seen', 'answered', 'task', 'done']); assert.equal(r.log[2].text, '저녁까지 올리겠습니다.'); assert.equal(r.log[3].who, '김하늘');
});

test('과제별 진행: 원고 섹션 · Figure가 빠짐없이 한 번씩 제 과제 아래에 놓입니다', () => {
  const w = lab(), g = view(w.onto), ps = progressOf(g, TODAY), items = ps.flatMap(p => p.works.flatMap(x => x.groups.flatMap(k => k.items)));
  assert.equal(new Set(items.map(x => x.id)).size, items.length);
  for (const t of ['manuscript_section', 'proposal_section']) { const n = w.onto.entities.filter(e => e.type === t && e.status === 'confirmed').length; assert.ok(n > 0); assert.equal(items.filter(x => x.type === t).length, n, t); }
  const tslp = ps.find(p => p.code === 'P-07'); assert.ok(tslp.works.some(x => x.name === 'TSLP 원고')); for (const x of ps.flatMap(p => p.works)) assert.ok(x.done <= x.total);
  assert.ok(Object.keys(PART_OF).length > 0);
  assert.deepEqual(GROUPS.map(x => x.label), ['사람과 과제', '시료 · 시약 · 장비', '실험과 결과', '논문 · 발표 · 특허']);
  assert.deepEqual([josa('RT-qPCR', '으로/로'), josa('ELISA', '을/를'), josa('Aurora', '이/가')], ['RT-qPCR로', 'ELISA를', 'Aurora이(가)']);
});

test('길: 화면이 받는 연구실에 근무 현황과 노트 소식이 들고, 노트 주소는 볼 수 있는 사람에게만 열립니다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-daily-')), app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + app.server.address().port; let cookie = '';
  const req = async (m, route, data) => { const r = await fetch(base + '/api' + route, { method: m, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data === undefined ? undefined : JSON.stringify(data) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, data: await r.json() }; };
  try {
    await req('POST', '/auth/guest', {}); const id = (await req('GET', '/workspaces')).data[0].id, at = '/workspaces/' + id, who = (await req('GET', at)).data.personas, enter = n => req('POST', at + '/persona', { personId: who.find(p => p.name === n).id });
    let w = (await enter('김 교수')).data; assert.equal(w.presence.length, 18); assert.ok(w.notebook.todo > 0 && w.notebook.news.length > 0); assert.equal(w.relays.length, 4);
    const run = w.onto.entities.find(e => e.name === 'R-1345').id, list = (await req('GET', at + '/notebook')).data; assert.ok(list.entries.length > 1000);
    w = (await enter('박지민')).data; assert.equal((await req('POST', at + '/actions', { type: 'notebook.save', payload: { id: run, observations: '귀가 붉었다.' } })).status, 200);
    const j = await req('POST', at + '/notebook/' + run + '/judge', {}); assert.equal(j.status, 200); assert.equal(j.data.judged.engine, 'rule', '판정 모델이 없으면 규칙으로 셉니다');
    assert.equal((await req('POST', at + '/actions', { type: 'notebook.submit', payload: { id: run } })).status, 200);
    w = (await enter('김 교수')).data; assert.ok(w.chat.some(m => m.intent === 'notebook' && m.card?.id === run), '들어오면 개인 Bot이 알려 줍니다'); assert.equal(w.notebook.news[0].id, run);
    assert.equal((await req('GET', at + '/notebook/' + run)).data.status, 'submitted');
    await enter('노은정'); assert.notEqual((await req('GET', at + '/notebook/' + run)).status, 200, '실험 기록을 볼 수 없는 사람에게는 열리지 않습니다');
    assert.equal((await req('POST', at + '/chat', { message: '나 지금 외근이야' })).status, 200); assert.equal((await req('GET', at)).data.presence.find(x => x.name === '노은정').state, 'out');
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});
