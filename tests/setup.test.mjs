// 0.18.0 빈 연구실에서 시작: 만들기 · 하나만 · 진행 계산 · 다음 안내 · 예시 추천 말 거르기. AI 없이 표와 규칙으로 되는 것만 봅니다(실제 모델로 끝까지 가는 것은 scripts/sim-setup.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { createApp } from '../server/index.mjs';
import { blankLab, seedLab } from '../server/seed.mjs';
import { resolveEntity, saveExtraction } from '../server/ontology.mjs';
import { setupSteps, setupState, fitTips, knowsIn } from '../shared/setup.mjs';
import { findIssues } from '../shared/graph.mjs';
import { parseTable, detectTable } from '../shared/table.mjs';

test('안내: 열 단계에 모두 이유가 있고, 예시 표는 종류를 알아볼 수 있으며, 예시 날짜는 오늘을 따릅니다', () => {
  const steps = setupSteps('2026-11-24', '정하윤');
  assert.deepEqual(steps.map(s => s.key), ['people', 'rooms', 'equipment', 'stock', 'project', 'protocol', 'record', 'plan', 'check', 'bot']);
  for (const s of steps) { assert.ok(s.why.length > 10 && s.need && s.target >= 1, s.key); if (s.key !== 'bot') assert.ok(s.say.length > 5); }
  const kinds = { people: 'people', equipment: 'equipment', stock: 'stock', project: 'project' };
  for (const s of steps.filter(s => s.mode === '표')) { const t = parseTable(s.say.split('\n').slice(1).join('\n')); assert.equal(detectTable(t.headers).kind, kinds[s.key]); assert.ok(t.rows.length >= s.target - (s.key === 'people' ? 1 : 0)); }
  const stock = parseTable(steps.find(s => s.key === 'stock').say.split('\n').slice(1).join('\n'));
  for (const r of stock.rows) { assert.ok(Number(r.cells[2]) > Number(r.cells[4]), '예시 재고는 최소 보유량보다 많습니다'); assert.ok(r.cells[5] > '2027-01-01', '예시 유효기간은 지나지 않습니다'); }
  assert.ok(steps.find(s => s.key === 'project').say.includes('정하윤'));
});

test('빈 연구실에는 책임자 한 사람만 있고, 진행은 확인된 기록에서만 셉니다', () => {
  const w = blankLab({ name: '작은 연구실', pi: '정하윤', topic: '장벽' }), o = w.onto;
  assert.equal(o.entities.length, 1); assert.equal(o.entities[0].attrs.class, '교수'); assert.equal(w.demo, false); assert.deepEqual(findIssues(o, '2026-11-24'), []);
  assert.deepEqual(setupState(w), { ...setupState(w), done: 0, total: 10, next: 'people' });
  const add = (type, name, attrs = {}, status = 'confirmed') => { const e = { id: type + name, type, name, key: name, attrs, status, sources: [], history: [] }; o.entities.push(e); return e; };
  const link = (type, a, b) => o.relations.push({ id: type + a.id + b.id, type, from: a.id, to: b.id, status: 'confirmed', sources: [] });
  for (const n of ['가', '나', '다']) add('person', n);
  add('room', '세포배양실(B101)'); add('room', '방2', {}, 'proposed');
  add('equipment', '배양기', { location: '세포배양실(B101)' }); add('equipment', '떠도는 장비');
  add('lot', 'A lot 1', { quantity: '3', minimum: '1' }); add('lot', 'B lot 2', { quantity: '3' });
  const st = setupState(w), of = k => st.steps.find(s => s.key === k);
  assert.equal(of('people').done, true); assert.deepEqual([of('rooms').have, of('equipment').have, of('stock').have], [1, 1, 1]);
  assert.deepEqual(of('equipment').missing, ['떠도는 장비']); assert.deepEqual(of('stock').missing, ['B lot 2']); assert.equal(st.next, 'rooms');
  const run = add('run', 'R-001', {}); assert.deepEqual(setupState(w).steps.find(s => s.key === 'record').missing, ['R-001']);
  link('performed_by', run, o.entities[0]); link('uses', run, add('protocol_version', 'p v1')); assert.equal(setupState(w).steps.find(s => s.key === 'record').done, true);
  assert.equal(setupState(w, { asked: true, bots: 2 }).steps.filter(s => ['check', 'bot'].includes(s.key) && s.done).length, 2);
  // 방은 호실을 빼고 불러도 같은 방입니다.
  assert.equal(resolveEntity(o, 'room', '세포배양실').name, '세포배양실(B101)'); assert.equal(resolveEntity(o, 'room', '없는방'), null);
  // 예시 연구실의 이름이 든 추천 말은 그 이름이 없으면 보이지 않습니다.
  assert.deepEqual(fitTips(['내일 P-07 다음 실험 준비해 줘', '지금 점검할 문제 있어?', 'TSLP 원고 Figure 2B 어떻게 나왔어?', '예시 재고표 넣어 줘'], knowsIn(o)), ['지금 점검할 문제 있어?']);
  assert.ok(fitTips(['내일 P-07 다음 실험 준비해 줘'], knowsIn(seedLab().onto)).length);
});

test('읽은 것은 연구실이 쓰는 모양으로 맞춥니다: 직군 · 분류 · 있는 방 이름 · 날짜', () => {
  const w = blankLab({ name: 'x', pi: 'y' }), o = w.onto; o.entities.push({ id: 'r1', type: 'room', name: '분자실험실(B102)', key: 'r', attrs: {}, status: 'confirmed', sources: [], history: [] });
  o.documents.push({ id: 'd', title: 't', text: 'q', version: 1 });
  const q = { quote: 'q', start: 0, end: 1 };
  saveExtraction(w, 'me', 'd', 1, { model: 'm', dropped: 0, relations: [], doubt: { b: 0.1 }, judged: 4, entities: [{ ref: 'a', type: 'person', name: '이서연', attrs: { role: '박사과정 2년차', since: '2024년 3월' }, ...q }, { ref: 'b', type: 'equipment', name: 'PCR', attrs: { location: '분자실험실' }, ...q }, { ref: 'c', type: 'reagent', name: 'Anti-CD3', attrs: {}, ...q }, { ref: 'd', type: 'room', name: '분자실험실', attrs: {}, ...q }] });
  const e = n => o.entities.find(x => x.name === n);
  assert.deepEqual(e('이서연').attrs, { role: '박사과정 2년차', since: '2024-03', class: '박사과정' }); assert.deepEqual(e('PCR').attrs, { location: '분자실험실(B102)', class: '분자 · 생화학' }); assert.equal(e('Anti-CD3').attrs.class, '항체');
  assert.equal(o.entities.filter(x => x.type === 'room').length, 1); assert.deepEqual(o.extractions[0].doubt, { [e('PCR').id]: 0.1 });
});

test('길: 빈 연구실 만들기 → 표 붙여 넣기 → 다음 안내. 예시 연구실은 그대로이고, 빈 연구실은 사람마다 하나입니다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-0180-setup-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port; let cookie = '';
  const req = async (method, route, data) => { const r = await fetch(base + '/api' + route, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data === undefined ? undefined : JSON.stringify(data) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, data: await r.json() }; };
  try {
    await req('POST', '/auth/guest', {});
    const demo = (await req('GET', '/workspaces')).data[0];
    assert.equal((await req('POST', '/workspaces/blank', { name: '', pi: '정하윤' })).status, 400);
    const made = await req('POST', '/workspaces/blank', { name: '작은 연구실', pi: '정하윤', topic: '장벽' }); let w = made.data;
    assert.equal(made.status, 201); assert.equal(w.needPersona, undefined); assert.equal(w.blank, true); assert.equal(w.lead, true); assert.equal(w.persona.name, '정하윤'); assert.equal(w.setup.next, 'people'); assert.equal(w.rooms.setup[0].card.kind, 'onboarding'); assert.deepEqual(w.chat[0].handoffs, [{ room: 'setup', name: '시작 안내 Bot' }]);
    assert.equal((await req('POST', '/workspaces/blank', { name: '둘째', pi: '정하윤' })).status, 409);
    assert.deepEqual((await req('GET', '/workspaces')).data.map(x => [x.id, x.demo, x.blank]).sort(), [[demo.id, true, false], [w.id, false, true]].sort());
    const at = '/workspaces/' + w.id, steps = setupSteps(w.today, '정하윤');
    for (const key of ['people', 'equipment', 'stock', 'project']) {
      w = (await req('POST', at + '/chat', { message: steps.find(s => s.key === key).say })).data;
      assert.equal(w.chat.at(-1).card.kind, 'import', key); assert.match(w.chat.at(-2).attachment.title, /구성원|장비|시약|과제/);
      w = (await req('POST', at + '/actions', { type: 'import.apply', payload: { id: w.chat.at(-1).card.id }, chat: true })).data.workspace;
      const imp = w.imports[0]; assert.deepEqual([imp.counts.check, imp.counts.skipped], [0, 0], key);
      if (key !== 'equipment') assert.equal(w.chat.at(-1).intent, 'setup');       // 장비는 방이 없어 아직 끝나지 않습니다
    }
    assert.deepEqual(w.issues, []); assert.deepEqual(w.setup.steps.filter(s => s.done).map(s => s.key), ['people', 'stock', 'project']); assert.equal(w.setup.steps.find(s => s.key === 'equipment').missing.length, 5);
    // 방을 나중에 만들어도 위치가 이어져 지도에 놓입니다.
    for (const r of [['세포배양실(B101)', 'wet'], ['분자실험실(B102)', 'wet'], ['시료보관실(B103)', 'storage']]) await req('POST', at + '/actions', { type: 'lab.addroom', payload: { name: r[0], kind: r[1], x: 0, y: 0, w: 4, h: 4 } });
    w = (await req('POST', at + '/chat', { message: '온보딩 어디까지 했지?' })).data; assert.equal(w.chat.at(-1).card.kind, 'onboarding');
    for (const m of w.chat) for (const s of m.suggestions || []) assert.ok(!/P-07|R-016|TSLP/.test(s), s);
    // 첫 Bot을 만들면 마지막 안내가 이어집니다.
    const r = (await req('PUT', at + '/bots/roster', { roster: { bots: [{ id: 'b_first', name: '지킴이', purpose: '', look: { shape: 'circle', color: 'teal', eyes: 'pill' } }] } })).data;
    assert.equal(r.workspace.setup.steps.find(s => s.key === 'bot').done, true); assert.equal(r.workspace.chat.at(-1).intent, 'setup');
    // 다시 만들면 앞의 것은 사라지고 예시는 남습니다.
    const again = (await req('POST', '/workspaces/blank', { name: '둘째', pi: '정하윤', replace: true })).data; assert.equal(again.setup.done, 0);
    assert.equal((await req('GET', at)).status, 404); assert.equal((await req('GET', '/workspaces')).data.length, 2);
    await req('POST', '/auth/logout', {}); assert.equal(app.store.list().length, 1, '처음 상태로 돌리면 예시 사본과 빈 연구실을 모두 지웁니다(주인 없는 예시 하나는 남습니다)');
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});
