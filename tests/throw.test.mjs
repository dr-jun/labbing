// 0.13.0 시험: Bot 체계, 그냥 던지기(말로 알린 사실 반영 · 되돌리기 · 주문 초안), 표 가져오기(묶음 확인 · 되돌리기).
// 모두 규칙만으로 돕니다(AI 키 없음). 이름은 예시 연구실 자료에 실제로 있는 것을 씁니다.
import { enter } from './enter.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { seedLab } from '../server/seed.mjs';
import { ontologyAction } from '../server/ontology.mjs';
import { routeByRules, captureTurn, reply, followUp, josa } from '../server/chat.mjs';
import { parseTable, detectTable, proposeImport, importView, toDate, toQuantity, SAMPLE_TABLE } from '../server/import.mjs';
import { ACTION_POLICY } from '../server/policy.mjs';
import { createApp } from '../server/index.mjs';
import { view, findIssues } from '../shared/graph.mjs';
import { planRun } from '../shared/plan.mjs';
import { listBots, botFor, ROLE_BOTS, myAide, botName } from '../shared/bots.mjs';
import { readFact, readCapture } from '../shared/capture.mjs';

const TODAY = '2026-11-12';
const byName = (o, n) => o.entities.find(e => e.name === n && e.status !== 'rejected');
// 말 한마디를 서버가 하는 대로 처리합니다: 규칙으로 읽고, 사실 보고이면 반영합니다.
function lab() {
  const w = seedLab(), me = w.members[0].id, o = w.onto;
  const apply = (t, p) => ontologyAction(w, me, t, p, 'owner', 1);
  const say = (m, pick) => {
    const r = pick ? { intent: 'capture', capture: readCapture(m, view(o), pick) } : routeByRules(m, o);
    return r.intent === 'capture' ? captureTurn(w, 'owner', r.capture, m, TODAY, apply) : [reply(w, me, { ...r, router: 'rule' }, m, TODAY)];
  };
  return { w, me, o, apply, say };
}
const who = m => m.speaker.name || ROLE_BOTS[m.speaker.id].name;

test('Bot 체계: 역할 Bot 일곱, 대상마다 하나씩인 대상 Bot, 이름은 모두 ○○ Bot', () => {
  const { o } = lab(), g = view(o), bots = listBots(g);
  assert.deepEqual(bots.roles.map(r => r.name), ['관계도 Bot', '준비 Bot', '점검 Bot', '데이터 Bot', '기록 Bot', '교육 Bot', '구매 Bot', '시작 안내 Bot']);
  assert.deepEqual(Object.fromEntries(bots.groups.map(x => [x.label, x.bots.length])), { '개인 Bot': 18, '장비 Bot': 34, '서버 Bot': 9, '시설 Bot': 15, '시약 Bot': 5 });
  assert.equal(bots.total, 89);
  const names = [...bots.roles, ...bots.groups.flatMap(x => x.bots)].map(b => b.name);
  assert.ok(names.every(n => / Bot$/.test(n)) && !names.some(n => /\b(Onto|Prep|Check|Bit|Memo|Tutor)\b/.test(n)));
  assert.equal(new Set(names).size, names.length, '같은 종류의 Bot도 이름표로 구분됩니다');
  assert.equal(botFor(byName(o, '김하늘'), g).name, '김하늘 개인 Bot');
  // 0.17.0: '비서 Bot' → '개인 Bot'. 0.16.0까지 저장된 대화의 화자 이름도 지금 이름으로 읽습니다.
  assert.equal(myAide().name, '개인 Bot'); assert.equal(botName('내 비서 Bot'), '개인 Bot'); assert.equal(botName('김하늘 비서 Bot'), '김하늘 개인 Bot'); assert.equal(botName('Leica SP8 Bot'), 'Leica SP8 Bot');
  assert.equal(botFor(byName(o, 'Leica SP8'), g).name, 'Leica SP8 Bot');
  assert.equal(botFor(byName(o, '유세포분석실(B204)'), g).name, '유세포분석실 Bot');
  assert.deepEqual([botFor(byName(o, 'Anti-CD45 BV510 lot A45-2730'), g).name, botFor(byName(o, 'MC903'), g).name], ['항체 시약 Bot', '화합물 · 염색 시약 Bot']);
  assert.equal(botFor(byName(o, 'P-01 · 건선 모델에서 IL-17A 생성 γδ T 세포 동역학'), g), null, '맡은 Bot이 없는 종류는 역할 Bot이 답합니다');
});

test('사실 읽기: 사실을 알린 말만 읽고, 질문과 상관없는 말은 읽지 않습니다', () => {
  const g = view(seedLab().onto), kind = m => readCapture(m, g)?.fact.kind || null;
  assert.equal(kind('CD45 항체 다 썼네'), 'stock_out');
  assert.deepEqual([readFact('DNase I 한 병 남았어').quantity, readFact('CD4 항체 두 개밖에 안 남았어').quantity, readFact('TRIzol 25 ml 남았어').quantity], [1, 2, 25]);
  assert.equal(kind('Cytek Aurora 레이저가 이상해'), 'equip_down'); assert.equal(kind('Aurora 고쳤어'), 'equip_ok');
  for (const m of ['CD45 얼마나 남았어?', '지금 점검할 문제 있어?', '기분이 이상해', '시간 다 썼네', '내일 P-07 다음 실험 준비해 줘', 'R-1385 완료했어', 'Cytek Aurora 문제 있어?']) assert.equal(kind(m), null, m);
  assert.equal(routeByRules('항체 재고 알려 줘', seedLab().onto).intent, 'stock');
  assert.deepEqual([josa(0, '으로/로'), josa(1, '으로/로'), josa('원심분리기', '은/는'), josa('DNase I', '은/는')], ['0으로', '1로', '원심분리기는', 'DNase I은(는)']);
});

test('장면 a: "다 썼네" → 재고 0 반영 → 쓰기로 한 실험 → 주문 요청 초안(승인 필요) → 되돌리기', () => {
  const { w, me, o, apply, say } = lab(), lot = () => byName(o, 'Anti-CD45 BV510 lot A45-2730');
  assert.equal(lot().attrs.quantity, '225');
  const out = say('CD45 항체 다 썼네');
  assert.deepEqual(out.map(who), ['항체 시약 Bot', '점검 Bot', '구매 Bot'], '일한 Bot이 차례로 한 줄씩 말합니다');
  assert.equal(lot().attrs.quantity, '0'); assert.match(out[0].text, /남은 수량을 0으로 고쳤어요/); assert.equal(out[0].card.kind, 'capture');
  assert.deepEqual(out[1].card.items.map(i => i.title), ['R-1385']); assert.match(out[1].text, /실험이 1건/);
  assert.match(out[2].text, /주문 요청을 만들까요\?/); assert.deepEqual(out[2].card, { kind: 'order', lotId: lot().id });
  // 주문은 스스로 넣지 않습니다. 사람이 초안을 요청으로 올리고, 그 뒤에도 승인이 필요합니다.
  assert.ok(!o.actions.some(x => x.target === lot().id));
  const before = o.actions.length, aid = apply('purchase.request', { lotId: lot().id }), a = o.actions.find(x => x.id === aid);
  assert.equal(o.actions.length, before + 1);
  assert.deepEqual([a.kind, a.status, a.target], ['reorder', 'pending', lot().id]);
  assert.throws(() => apply('purchase.request', { lotId: lot().id }), /이미 승인을 기다리는/);
  assert.match(followUp(w, 'purchase.request', a.id).text, /주문을 대신 넣지는 않아요/);
  // 같은 말을 또 하면 다시 바꾸지 않습니다.
  assert.match(say('CD45 항체 다 썼네')[0].text, /이미 0으로 적혀 있어요/);
  // 되돌리기: 이전 값으로 돌아가고, 두 번 되돌릴 수 없습니다.
  const cap = w.captures[0];
  apply('capture.undo', { id: cap.id });
  assert.equal(lot().attrs.quantity, '225'); assert.match(followUp(w, 'capture.undo', cap.id).text, /다시 225 test/);
  assert.throws(() => apply('capture.undo', { id: cap.id }), /이미 되돌렸습니다/);
  assert.ok(w.audit.some(x => x.action === '말로 재고 반영') && w.audit.some(x => x.action === '말로 반영한 것 되돌림'));
  assert.equal(ACTION_POLICY['capture.apply'].gate, 'said');
  assert.equal(me, cap.by);
});

test('장면 b: "한 병 남았어" → 수량 반영 → 기준보다 적으면 주문해야 한다고 알림. 단위가 다르면 넣지 않고 되묻습니다', () => {
  const { o, say } = lab();
  const out = say('DNase I 한 병 남았어');
  assert.equal(byName(o, 'DNase I lot DN-5295').attrs.quantity, '1');
  assert.deepEqual(out.map(who), ['효소 · 단백질 시약 Bot', '점검 Bot', '구매 Bot']);
  assert.match(out[2].text, /최소 보유량 2 vial보다 적어요\. 주문해야 합니다/);
  // 기준보다 넉넉하면 주문 이야기를 하지 않습니다.
  assert.deepEqual(say('Zombie NIR 5개 남았어').map(who), ['키트 · 패널 시약 Bot']);
  // test 단위로 적힌 로트에 "한 병"을 그대로 넣지 않습니다.
  const ask = say('CD45 항체 한 병 남았어');
  assert.equal(byName(o, 'Anti-CD45 BV510 lot A45-2730').attrs.quantity, '225'); assert.match(ask[0].text, /test 단위로 적혀 있어요\. 몇 test 남았나요/);
  // 이미 주문이 들어가 있으면 또 만들자고 하지 않습니다.
  const tz = say('TRIzol 10 ml 남았어');
  assert.match(tz.at(-1).text, /이미 주문이 들어가 있어요/); assert.match(tz.at(-1).card.items[0].title, /PO-2026-028/);
});

test('장면 c: 장비 이상 → 장비 Bot이 점검 필요로 표시 → 7일 안 예약자에게 미치는 영향. 애매하면 고르게 하고, 없는 장비는 지어내지 않습니다', () => {
  const { w, o, apply, say } = lab(), sp8 = () => byName(o, 'Leica SP8');
  const ask = say('공초점 레이저가 이상해');
  assert.equal(ask.length, 1); assert.equal(who(ask[0]), '개인 Bot'); assert.deepEqual(ask[0].card.options.map(x => x.name), ['Leica SP8', 'Zeiss LSM 980 Airyscan']);
  assert.equal(sp8().flags?.state, undefined, '고르기 전에는 아무것도 바꾸지 않습니다');
  const out = say('공초점 레이저가 이상해', sp8().id);
  assert.deepEqual(out.map(who), ['Leica SP8 Bot', '점검 Bot']);
  assert.match(sp8().flags.state, /^점검 필요 · 2026-11-12/); assert.match(out[1].text, /예약 3건/);
  assert.deepEqual(out[1].card.items.slice(0, 3).map(i => i.title + ' ' + i.sub), ['이수아 예약 11/18 10:00', '이수아 예약 11/18 13:00', '강태윤 예약 11/18 16:00']);
  assert.match(say('SP8 또 멈췄어')[0].text, /이미 점검 필요로 표시돼 있어요/);
  // 장비 상태 표시는 '조치가 끝났다'는 뜻이 아니어서, 교정 만료 문제를 처리됨으로 바꾸지 않습니다.
  say('Cytek Aurora 레이저가 이상해');
  const cal = findIssues(o, TODAY).find(i => i.kind === 'calibration_overdue' && i.nodes[0] === byName(o, 'Cytek Aurora').id);
  assert.equal(cal.handled, '');
  // 점검이 필요한 장비는 다음 실험 준비에서 막습니다.
  const plan = planRun(o, { projectId: byName(o, w.story.project).id, date: '2026-11-13', today: TODAY });
  assert.match(plan.checks.map(c => c.level + ':' + c.text).join('\n'), /block:Cytek Aurora이\(가\) 점검 필요/);
  // 고쳤다고 하면 정상으로 돌리고, 되돌리기도 됩니다.
  assert.match(say('Aurora 고쳤어')[0].text, /정상으로 돌려놨어요/); assert.equal(byName(o, 'Cytek Aurora').flags?.state, undefined);
  apply('capture.undo', { id: w.captures[0].id }); assert.match(byName(o, 'Cytek Aurora').flags.state, /^점검 필요/);
  // 기록에 없는 장비
  const before = JSON.stringify(o.entities.map(e => [e.attrs, e.flags])), none = say('원심분리기 고장났어');
  assert.match(none[0].text, /원심분리기는 아직 연구실 기록에 없어요\. 지어내지 않을게요/); assert.equal(JSON.stringify(o.entities.map(e => [e.attrs, e.flags])), before);
});

test('대상이 애매하면 추측하지 않고 후보를 보여 한 번만 고르게 합니다. 열람 권한은 바꾸지 못합니다', () => {
  const { w, me, o, say } = lab();
  const ask = say('Collagenase IV 다 썼어');
  assert.equal(ask[0].card.kind, 'choose'); assert.equal(ask[0].card.options.length, 2); assert.match(ask[0].card.options[1].sub, /유효기간 지남/);
  assert.deepEqual(['C4-2310', 'C4-2291'].map(n => byName(o, 'Collagenase IV lot ' + n).attrs.quantity), ['1', '1']);
  const out = say('Collagenase IV 다 썼어', byName(o, 'Collagenase IV lot C4-2310').id);
  assert.equal(byName(o, 'Collagenase IV lot C4-2310').attrs.quantity, '0'); assert.match(out.at(-1).text, /이미 주문이 들어가 있어요/);
  const r = routeByRules('Liberase TL 다 썼어', o);
  const viewer = captureTurn(w, 'viewer', r.capture, 'Liberase TL 다 썼어', TODAY, () => { throw new Error('바꾸면 안 됩니다'); });
  assert.match(viewer[0].text, /열람 권한으로는/); assert.equal(byName(o, 'Liberase TL lot LB-5475').attrs.quantity, '8');
  assert.equal(me, w.members[0].id);
});

test('장면 e: 표 가져오기 — 어떤 표인지 판단, 열 대응, 묶음 확인, 되돌리기', () => {
  const { w, me, o, apply } = lab(), before = o.entities.length;
  const imp = proposeImport(w, me, SAMPLE_TABLE.title, SAMPLE_TABLE.text);
  assert.equal(imp.kind, 'stock'); assert.deepEqual(imp.mapping, { name: 0, lot: 1, quantity: 2, unit: 3, minimum: 4, expiry: 5 });
  assert.equal(o.entities.length, before, '제안만으로는 아무것도 바꾸지 않습니다');
  apply('import.apply', { id: imp.id });
  assert.deepEqual(imp.counts, { added: 10, updated: 3, same: 3, skipped: 0, check: 4 });
  assert.equal(followUp(w, 'import.apply', imp.id).text, '20건 중 16건은 그대로 넣었고 4건만 봐 주세요.');
  const v = importView(w, imp);
  assert.deepEqual(v.groups.map(x => [x.group, x.n]), [['nolot', 2], ['baddate', 1], ['conflict', 1]]);
  assert.equal(byName(o, 'Anti-CD3 BUV395 lot A03-3847').attrs.quantity, '150');
  const cd64 = byName(o, 'Anti-CD64 PE lot A64-1002');
  assert.deepEqual([cd64.status, cd64.attrs.quantity, cd64.attrs.expiry, cd64.sources[0].quote], ['confirmed', '100', '2027-10-31', 'Anti-CD64 PE,A64-1002,100,test,50,2027-10-31']);
  assert.equal(byName(o, 'Anti-CD64 PE').attrs.class, '항체'); assert.ok(o.relations.some(r => r.type === 'lot_of' && r.from === cd64.id && r.to === byName(o, 'Anti-CD64 PE').id));
  // 기록과 다른 유효기간은 덮어쓰지 않고 묻습니다. 읽지 못한 날짜가 있는 줄은 넣지 않습니다.
  assert.equal(byName(o, 'DAPI lot DA-6081').attrs.expiry, '2027-11-26'); assert.equal(byName(o, 'Anti-CD44 BV785'), undefined);
  // 묶음 단위로 한 번에 정합니다.
  apply('import.resolve', { id: imp.id, group: 'nolot', decision: 'apply' }); assert.ok(byName(o, 'HBSS') && byName(o, 'PBS 10X'));
  apply('import.resolve', { id: imp.id, group: 'baddate', decision: 'skip' }); assert.equal(byName(o, 'Anti-CD44 BV785'), undefined);
  apply('import.resolve', { id: imp.id, group: 'conflict', decision: 'apply' }); assert.equal(byName(o, 'DAPI lot DA-6081').attrs.expiry, '2026-12-31');
  assert.deepEqual(imp.counts, { added: 12, updated: 4, same: 3, skipped: 1, check: 0 });
  assert.throws(() => apply('import.resolve', { id: imp.id, group: 'nolot', decision: 'apply' }), /정할 묶음이 없습니다/);
  // 되돌리기: 새로 넣은 것은 지우지 않고 빼고, 바꾼 값은 이전 값으로 돌립니다.
  apply('import.undo', { id: imp.id });
  assert.equal(o.entities.filter(e => e.importId === imp.id && e.status === 'confirmed').length, 0); assert.equal(byName(o, 'Anti-CD64 PE'), undefined);
  assert.deepEqual([byName(o, 'Anti-CD3 BUV395 lot A03-3847').attrs.quantity, byName(o, 'DAPI lot DA-6081').attrs.expiry], ['200', '2027-11-26']);
  assert.throws(() => apply('import.apply', { id: imp.id }), /이미 처리한 표/);
});

test('표 읽기: 구성원 · 장비 · 과제 표를 가려내고, 탭 · 세로줄 표와 엑셀 날짜를 읽고, 글은 표로 보지 않습니다', () => {
  const kind = t => detectTable(parseTable(t).headers).kind;
  assert.equal(kind('이름\t과정\t입학\n한가람\t석사과정 1년차\t2026-09-01'), 'people');
  assert.equal(kind('장비명,위치,교정 만료일,담당자\nCentrifuge 5425,분자실험실,2027-03-01,송미경'), 'equipment');
  assert.equal(kind('| 과제번호 | 과제명 | 지원기관 | 연구기간 |\n|---|---|---|---|\n| P-31 | 피부 장벽 회복 | 한국연구재단 | 2027-03~2030-02 |'), 'project');
  assert.equal(kind('이름,비고\n가,나'), null, '가리지 못하면 사람에게 묻습니다');
  assert.equal(parseTable('2026-11-11 실행 R-1380 진행. 시료 S-9001을 Cytek Aurora로 측정했고, 원자료는 D-9001에 저장했다.\n특이 사항 없음.'), null);
  assert.deepEqual(parseTable('시약명,Lot,수량\n"Tris, pH 8.0",T-1,3').rows[0].cells, ['Tris, pH 8.0', 'T-1', '3']);
  assert.deepEqual([toDate('2026.11.30'), toDate('26/11/30'), toDate('46356'), toDate('다음 달'), toDate('')], ['2026-11-30', '2026-11-30', '2026-11-30', null, '']);
  assert.deepEqual([toQuantity('3 vial'), toQuantity('25mL'), toQuantity('넉넉함')], [{ n: '3', unit: 'vial' }, { n: '25', unit: 'mL' }, null]);
  // 구성원 · 장비 표도 같은 길로 들어갑니다.
  const w = seedLab(), me = w.members[0].id, o = w.onto, apply = (t, p) => ontologyAction(w, me, t, p, 'owner', 1);
  const people = proposeImport(w, me, '신입 명부', '이름,과정,입학\n한가람,석사과정 1년차,2026-09-01\n김하늘,박사후연구원,2023-03-01');
  apply('import.apply', { id: people.id });
  assert.equal(byName(o, '한가람').attrs.class, '석사과정'); assert.equal(people.counts.added, 1);
  const eq = proposeImport(w, me, '장비 목록', '장비명,위치,교정 만료일,담당자\nCentrifuge 5425,분자실험실,2027-03-01,송미경\nVortex Genie 2,분자실험실,,없는사람');
  apply('import.apply', { id: eq.id });
  const c = byName(o, 'Centrifuge 5425');
  assert.equal(c.attrs.calibration_due, '2027-03-01'); assert.ok(o.relations.some(r => r.type === 'located_in' && r.from === c.id && r.to === byName(o, '분자실험실(B210)').id) && o.relations.some(r => r.type === 'managed_by' && r.from === c.id));
  assert.deepEqual(importView(w, eq).groups.map(x => x.group), ['noperson']);
  // 새로 들어온 장비에는 곧바로 장비 Bot이 붙습니다.
  assert.equal(listBots(view(o)).groups.find(x => x.kind === 'equip').bots.length, 35);
});

test('대화 API: 말 한마디가 반영되고, 고른 뒤 다시 보내고, 표를 던지면 가져오기 카드가 옵니다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-0130-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  try {
    const a = await req('/auth/register', { email: 'pi@test.org', name: 'PI', password: 'Synthetic-test-password-2026!' });
    const id = (await req('/workspaces', undefined, a.cookie)).data.find(w => w.demo).id, chat = (body) => req('/workspaces/' + id + '/chat', body, a.cookie);
    await enter(req, id, a.cookie);
    const w0 = (await req('/workspaces/' + id, undefined, a.cookie)).data;
    assert.deepEqual(w0.onboarding.slice(0, 2).map(s => s.key), ['say', 'table']);
    // 장면 a
    const said = (await chat({ message: w0.onboarding[0].say })).data, tail = said.chat.slice(-4);
    assert.deepEqual(tail.map(m => m.role), ['user', 'agent', 'agent', 'agent']); assert.deepEqual(tail.slice(1).map(m => m.speaker.name), ['개인 Bot', '개인 Bot', '개인 Bot'], '개인 Bot의 방에서는 개인 Bot만 말합니다');
    assert.equal(said.onto.entities.find(e => e.name === 'Anti-CD45 BV510 lot A45-2730').attrs.quantity, '0');
    assert.equal(said.captures[0].to, '0'); assert.equal(said.captures[0].before, undefined, '이전 값은 화면에 보내지 않습니다'); assert.ok(said.onboarding[0].done);
    const order = await req('/workspaces/' + id + '/actions', { type: 'purchase.request', payload: { lotId: tail[3].card.lotId }, chat: true }, a.cookie);
    assert.equal(order.data.workspace.chat.at(-1).speaker.id, 'me'); assert.equal(order.data.workspace.onto.actions[0].status, 'pending');
    const undo = await req('/workspaces/' + id + '/actions', { type: 'capture.undo', payload: { id: said.captures[0].id }, chat: true }, a.cookie);
    assert.equal(undo.data.workspace.chat.at(-1).speaker.name, '개인 Bot'); assert.ok(undo.data.workspace.captures[0].undone);
    // 장면 c: 고른 뒤 다시 보내기
    const ask = (await chat({ message: '공초점 레이저가 이상해' })).data.chat.at(-1);
    assert.equal(ask.card.kind, 'choose');
    const picked = (await chat({ message: ask.card.say, pick: ask.card.options[0].id })).data;
    assert.equal(picked.chat.at(-3).text, 'Leica SP8'); assert.equal(picked.chat.at(-2).speaker.name, '개인 Bot'); assert.match(picked.onto.entities.find(e => e.name === 'Leica SP8').flags.state, /점검 필요/);
    // 객체에 말 걸기: 그 장비의 Bot에게 한 말도 같은 길로 반영됩니다.
    const aurora = picked.onto.entities.find(e => e.name === 'Cytek Aurora');
    const told = (await chat({ message: '레이저가 이상해', about: aurora.id })).data;
    assert.equal(told.chat.at(-2).speaker.name, '개인 Bot'); assert.match(told.onto.entities.find(e => e.id === aurora.id).flags.state, /점검 필요/);
    // 장면 e: 예시 표, 그리고 던진 표 파일
    const sample = (await chat({ message: '예시 재고표 넣어 줘' })).data;
    assert.equal(sample.chat.at(-1).card.kind, 'import'); assert.equal(sample.imports[0].state, 'proposed'); assert.equal(sample.imports[0].sample.length, 3);
    const put = await req('/workspaces/' + id + '/actions', { type: 'import.apply', payload: { id: sample.imports[0].id }, chat: true }, a.cookie);
    assert.match(put.data.workspace.chat.at(-1).text, /20건 중 1\d건은 그대로 넣었고 4건만 봐 주세요/); assert.ok(put.data.workspace.onboarding[1].done);
    const file = await chat({ attachment: { title: '신입 명부.csv', text: '이름,과정,입학\n한가람,석사과정 1년차,2026-09-01', table: true } });
    assert.equal(file.status, 201); assert.match(file.data.chat.at(-1).text, /구성원 명부 표로 읽었어요\. 1명/);
    // 종류를 가리지 못한 표는 사람이 고릅니다.
    const vague = (await chat({ attachment: { title: '목록.csv', text: '이름,비고\n한가람,신입', table: true } })).data;
    assert.match(vague.chat.at(-1).text, /어떤 표인지 골라 주세요/);
    const chosen = await req('/workspaces/' + id + '/actions', { type: 'import.apply', payload: { id: vague.imports[0].id, kind: 'people', mapping: { name: 0 } }, chat: true }, a.cookie);
    assert.equal(chosen.status, 200);
    // 글은 여전히 기록으로 읽습니다(장면 d).
    const note = await chat({ attachment: { title: 'R-9100 연구노트', text: '2026-11-11 실행 R-9100 진행. 시료 S-9100을 Cytek Aurora로 측정했고, 원자료는 D-9100에 저장했다.' } });
    assert.equal(note.data.chat.at(-1).card.kind, 'review');
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});

