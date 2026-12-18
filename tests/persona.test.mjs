import { enter } from './enter.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { seedLab } from '../server/seed.mjs';
import { reply, routeByRules, withAbout, AGENTS } from '../server/chat.mjs';
import { createApp } from '../server/index.mjs';
import { dayOf, findIssues } from '../shared/graph.mjs';

const TODAY = '2026-11-12';
const byName = (o, n) => o.entities.find(e => e.name === n);

test('each reply names the role Bot that answered', () => {
  const w = seedLab(), me = w.members[0].id, o = w.onto, s = w.story;
  const who = (intent, target, text = '') => reply(w, me, { intent, target, router: 'rule' }, text, TODAY).speaker;
  assert.deepEqual(who('issues', null), { kind: 'agent', id: 'check' });
  assert.equal(who('lineage', byName(o, s.figure).id, s.figure).id, 'bit');
  assert.equal(who('learn', null, 'Skin digestion protocol 처음 배워요').id, 'tutor');
  assert.equal(who('deploy', null).id, 'setup');
  assert.deepEqual(Object.keys(AGENTS), ['onto', 'prep', 'check', 'bit', 'memo', 'tutor', 'buy', 'setup']);
  assert.ok(Object.values(AGENTS).every(a => / Bot$/.test(a.name)), '화면의 이름은 모두 ○○ Bot');
});

test('talking to an object: the Bot in charge of it answers, scoped to that object, and a person is never impersonated', () => {
  const w = seedLab(), me = w.members[0].id, o = w.onto;
  const talk = (name, message) => { const e = byName(o, name); return reply(w, me, withAbout({ ...routeByRules(message + ' (' + e.name + ')', o), router: 'rule' }, e, message), message, TODAY); };
  const hi = talk('김하늘', '안녕');
  assert.equal(hi.card.kind, 'profile'); assert.deepEqual([hi.speaker.kind, hi.speaker.bot, hi.speaker.name], ['bot', 'aide', '김하늘 개인 Bot']); assert.match(hi.text, /본인이 아니라 기록에서 답해요/);
  const used = talk('Cytek Aurora', '요즘 누가 썼어?');
  assert.equal(used.card.answer.tool, 'impact'); assert.match(used.card.answer.lines.join('\n'), /주로 쓴 사람: /); assert.deepEqual([used.speaker.bot, used.speaker.name], ['equip', 'Cytek Aurora Bot']);
  const trouble = talk('Cytek Aurora', '문제 있어?');
  assert.equal(trouble.card.kind, 'issues'); assert.equal(trouble.card.about, byName(o, 'Cytek Aurora').id); assert.match(trouble.text, /이어진 문제 \d+건/);
  assert.equal(talk(w.story.figure, '어떻게 나왔어?').card.answer.tool, 'lineage');
  assert.equal(talk('박지민', '최근에 뭐 했어?').card.answer.tool, 'handover');
});

test('chat API carries the object and the speaker; avatars and equipment sprites are assigned', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-080-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + (route.startsWith('/sprites') ? '' : '/api') + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, type: r.headers.get('content-type'), data: route.startsWith('/sprites') ? null : await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  try {
    const a = await req('/auth/register', { email: 'pi@test.org', name: 'PI', password: 'Synthetic-test-password-2026!' });
    const id = (await req('/workspaces', undefined, a.cookie)).data.find(w => w.demo).id;
    await enter(req, id, a.cookie);
    const w = (await req('/workspaces/' + id, undefined, a.cookie)).data;
    assert.deepEqual(w.chat[0].speaker, { kind: 'bot', bot: 'aide', id: 'me', name: '개인 Bot', target: w.persona.id }); assert.equal(w.persona.name, '김 교수');
    // 로컬(공개 모드가 아닐 때)에서는 바깥 스크립트를 허용하지 않습니다.
    assert.match((await fetch(base + '/api/health')).headers.get('content-security-policy'), /script-src 'self';/);
    const aurora = w.onto.entities.find(e => e.name === 'Cytek Aurora');
    assert.equal(aurora.attrs.sprite, 'e01'); assert.equal(w.onto.entities.find(e => e.name === '김 교수').attrs.avatar, 'me');
    const r = await req('/workspaces/' + id + '/chat', { message: '요즘 누가 썼어?', about: aurora.id }, a.cookie);
    const [mine, answer] = r.data.chat.slice(-2);
    assert.equal(mine.about.name, 'Cytek Aurora'); assert.equal(answer.speaker.name, '개인 Bot', '개인 Bot의 방에서는 대상을 두고 물어도 개인 Bot이 답합니다'); assert.equal(answer.card.answer.target, aurora.id);
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});

test('a vague follow-up to a record gets the default answer for that kind of object, not the intro again', () => {
  const w = seedLab(), o = w.onto, e = byName(o, '박지민');
  assert.equal(withAbout({ intent: 'profile', target: null }, e, '최근에 뭐 했어?').intent, 'handover');
  assert.equal(withAbout({ intent: 'search', target: null }, e, '소개해 줘').intent, 'profile');
  assert.equal(withAbout({ intent: 'profile', target: null }, byName(o, 'Cytek Aurora'), '어때?').intent, 'impact');
});

test('the example lab keeps its own today, so the scene does not age with the calendar', () => {
  const w = seedLab();
  assert.equal(dayOf(w.onto), '2026-11-12');
  assert.match(dayOf({}), /^\d{4}-\d{2}-\d{2}$/);
  // 기준일로 보면 Cytek Aurora 예약 겹침이 '오늘'의 문제로 잡힙니다.
  assert.ok(findIssues(w.onto, dayOf(w.onto)).some(i => i.kind === 'reservation_overlap'));
});

test('a record only answers what fits its kind, and never calls a schema word an unknown concept', () => {
  const w = seedLab(), o = w.onto, eq = byName(o, 'Cytek Aurora');
  // 장비에게 '최근에 뭐 했어?'가 실행 상태 변경으로 읽혀도 장비의 기본 질의(누가 · 무엇에 썼나)로 돌립니다.
  const r = withAbout({ intent: 'run_status', target: null, missing: ['person'] }, eq, '최근에 뭐 했어?');
  assert.equal(r.intent, 'impact'); assert.equal(r.target, eq.id); assert.deepEqual(r.missing, []);
  const a = reply(w, w.members[0].id, withAbout({ intent: 'impact', target: null, missing: ['person'] }, eq, '요즘 누가 썼어?'), '요즘 누가 썼어?', TODAY);
  assert.notEqual(a.card?.kind, 'unknown');
  // 사람의 기록에 '누가 썼어?'가 출처 추적으로 읽혀도 인수인계 목록으로 답합니다.
  assert.equal(withAbout({ intent: 'lineage', target: null }, byName(o, '박지민'), '요즘 누가 썼어?').intent, 'handover');
  // 말에서 다른 실행을 분명히 가리키면 그 뜻을 따릅니다.
  const run = byName(o, w.story.runB);
  assert.equal(withAbout({ intent: 'run_status', target: run.id }, eq, w.story.runB + ' 검토 끝났어').target, run.id);
});

// ── 0.9.0: 영역과 새 종류 ──
import { TYPES, RELATIONS, CATEGORIES, GROUPS, CLASSES, UNCLASSED, relationAllowed, subcatOf, subcatsOf, classOf } from '../shared/schema.mjs';
import { dossier } from '../shared/dossier.mjs';
import { agenda } from '../shared/agenda.mjs';
import { view } from '../shared/graph.mjs';

test('the classification is MECE: every kind has one home, every object falls in exactly one subcategory, and none is empty or unclassified', () => {
  const w = seedLab(), o = w.onto, byId = new Map(o.entities.map(e => [e.id, e]));
  // 겹치지 않음: 종류 하나는 한 영역의 한 묶음에만 나오고, 영역 하나는 한 대분류에만 속합니다.
  const home = {};
  for (const c of CATEGORIES) { assert.ok(GROUPS.some(g => g.id === c.group), c.id); for (const [, types] of c.bands) for (const t of types) { assert.equal(home[t], undefined, '두 곳에 속한 종류: ' + t); home[t] = c.id; } }
  assert.deepEqual(Object.keys(home).sort(), Object.keys(TYPES).sort(), '어느 영역에도 없는 종류가 있습니다');
  for (const g of GROUPS) assert.ok(CATEGORIES.some(c => c.group === g.id), g.id);
  // 빠지지 않음: 모든 객체가 정확히 한 하위 카테고리에 들어가고, 분류가 있는 종류에 '미분류'가 없습니다.
  const all = CATEGORIES.flatMap(c => subcatsOf(c.id)), keys = new Set(all.map(x => x.key)), filled = new Set();
  assert.equal(keys.size, all.length, '하위 카테고리 열쇠가 겹칩니다');
  for (const e of o.entities) { const k = subcatOf(e); assert.ok(keys.has(k), '자리 없는 객체: ' + e.name); assert.notEqual(classOf(e), UNCLASSED, '미분류: ' + e.type + ' ' + e.name); filled.add(k); }
  // 비어 있는 하위 카테고리가 없습니다(예시 연구실이 분류 체계 전체를 채웁니다).
  for (const x of all) if (x.class !== UNCLASSED) assert.ok(filled.has(x.key), '비어 있는 하위 카테고리: ' + x.label);
  for (const r of o.relations) assert.ok(relationAllowed(r.type, byId.get(r.from).type, byId.get(r.to).type), r.type + ' ' + byId.get(r.from).type + '→' + byId.get(r.to).type);
  for (const r of Object.keys(RELATIONS)) assert.ok(o.relations.some(x => x.type === r), '예시에 쓰이지 않은 관계: ' + r);
  // 구성원은 직군으로 나뉩니다.
  const people = o.entities.filter(e => e.type === 'person'), by = k => people.filter(e => classOf(e) === k).length;
  assert.deepEqual(CLASSES.person.map(by), [1, 3, 5, 2, 3, 2, 2]);
});

test('a figure shows what went into it: paper, people, protocol versions, samples, reagent lots, instrument, code and statistics', () => {
  const w = seedLab(), o = w.onto, g = view(o), f = byName(o, w.story.figure);
  const d = dossier(o, f.id, g, 20), part = l => (d.sections.find(s => s.label === l)?.ids || []).map(id => g.byId.get(id).name);
  assert.deepEqual(part('들어가는 논문'), ['TSLP 원고']);
  assert.deepEqual(part('수행한 사람').sort(), ['박지민', '최민재']);
  assert.deepEqual(part('프로토콜 버전').sort(), ['Skin digestion protocol v2', 'Skin digestion protocol v3', 'T cell staining panel protocol v2']);
  assert.deepEqual(part('시약 로트').sort(), [w.story.lotExpired, w.story.lotLow, 'Anti-CD4 APC lot A04-1718'].sort());   // 고침 9: R-1181의 염색(패널 · Anti-CD4 로트)도 적습니다(평가 미션 이야기)
  assert.deepEqual(part('시료').sort(), [w.story.sampleA, w.story.sampleB].sort());
  assert.deepEqual(part('장비 · 현미경'), ['Cytek Aurora']);
  for (const l of ['분석 결과', '데이터', '실행', '과제', '시약', '코드 버전', '통계 검정', '원자료 표', '그림 버전', '윤리 승인']) assert.ok(part(l).length, l);
  // 원고는 저자 · 섹션 · 그림에서 시약 · 장비 · 계산 환경까지 내려갑니다.
  const m = dossier(o, byName(o, '아토피 아틀라스 원고').id, g, 20), labels = m.sections.map(s => s.label);
  for (const l of ['저자', '목표 학술지', '근거 과제', '원고 버전', '섹션', '그림', '실행', '분석 순서', '실행 환경', '참조 데이터', '데이터 공개 등록', '윤리 승인', '인용 문헌']) assert.ok(labels.includes(l), l);
});

test('checks cover the new areas, and upcoming deadlines can be asked for', () => {
  const w = seedLab(), o = w.onto, kinds = new Set(findIssues(o, TODAY).map(i => i.kind));
  for (const k of ['storage_full', 'backup_stale', 'server_warranty', 'compute_mixed', 'imaging_mixed', 'deadline_proposal', 'deadline_report', 'deadline_manuscript', 'deadline_abstract', 'conference_prep', 'ethics_expiring', 'action_overdue', 'deposit_missing', 'training_expired', 'license_expiring', 'agreement_expiring', 'fund_low_rate', 'fund_exhausted', 'patent_after_disclosure', 'degree_soon']) assert.ok(kinds.has(k), k);
  // 재고가 부족하면 구매 요청이 있는지까지 알려 줍니다.
  const low = findIssues(o, TODAY).filter(i => i.kind === 'lot_low');
  assert.ok(low.some(i => /구매 요청 PO-/.test(i.detail)) && low.some(i => /구매 요청이 아직 없습니다/.test(i.detail)));
  const list = agenda(o, TODAY, 45), due = list.filter(x => x.kind === 'deadline');
  assert.ok(due.some(x => x.title.startsWith('PR-2027-02') && x.left === 15));
  assert.ok(list.some(x => x.kind === 'event' && x.title.startsWith('대한피부연구학회')));
  assert.equal(routeByRules('다가오는 마감 알려 줘', o).intent, 'deadlines');
  assert.equal(reply(w, w.members[0].id, { intent: 'deadlines' }, '다가오는 마감 알려 줘', TODAY).card.kind, 'deadlines');
  // 그림에 무엇이 들어갔는지 물으면 구성으로, 어떻게 나왔는지 물으면 출처 추적으로 답합니다.
  assert.equal(routeByRules(w.story.figure + '에 뭐가 들어갔어?', o).intent, 'profile');
  assert.equal(routeByRules(w.story.figure + '는 어떻게 나왔어?', o).intent, 'lineage');
  const pr = routeByRules('PR-2027-02 남은 일 알려 줘', o);
  assert.equal(pr.intent, 'profile'); assert.ok(o.entities.find(e => e.id === pr.target).name.startsWith('PR-2027-02'));
});
