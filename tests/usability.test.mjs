// 0.22.0 시험: 사용성 평가 응답(server/usability.mjs). 숫자만 받고, 요약에는 사람마다의 기록과 남긴 말을 넣지 않습니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { createApp } from '../server/index.mjs';
import { cleanResponse, susScore, summarize, umuxScore, susFromUmux, TASKS } from '../server/usability.mjs';

const answer = (over = {}) => ({
  tasks: [{ key: 'say', done: true, ms: 41000, hints: 0, seq: 6 }, { key: 'ask', done: true, ms: 63000, hints: 1, seq: 5 }, { key: 'order', done: false, skipped: true, ms: 300000, hints: 2 }, { key: 'rerun', done: true, ms: 52000, hints: 1, seq: 6 }, { key: 'map', done: true, ms: 15000, hints: 0, seq: 7 }],
  sus: [5, 1, 5, 2, 4, 1, 5, 1, 4, 2], quiz: { order: 'none', run: 'press', said: 'approve' }, role: 'lab', device: 'desktop', comment: '좋아요', ...over
});

test('SUS 점수와 응답 정리: 정해진 모양만 받고, 계정 · 이름은 남기지 않습니다', () => {
  assert.equal(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100); assert.equal(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 50);
  const r = cleanResponse({ ...answer(), email: 'x@y.z', name: '홍길동', tasks: [...answer().tasks, { key: 'hack', done: true }] }, '0.22.0');
  assert.equal(r.susScore, 90); assert.equal(r.quizRight, 2); assert.equal(r.tasks.length, 5);
  assert.ok(!('email' in r) && !('name' in r) && !JSON.stringify(r).includes('홍길동'));
  assert.throws(() => cleanResponse({ ...answer(), sus: [5, 5] }, 'x'), /사용성/);
  assert.throws(() => cleanResponse({ ...answer(), tasks: [] }, 'x'), /과업/);
  const s = summarize([r, cleanResponse(answer({ sus: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3], device: 'mobile' }), '0.22.0')]);
  assert.equal(s.n, 2); assert.equal(s.sus.mean, 70); assert.equal(s.tasks.say.rate, 100); assert.equal(s.tasks.order.rate, 0); assert.equal(s.tasks.ask.medianSec, 63);
  assert.equal(s.quiz.order, 100); assert.equal(s.quiz.said, 0); assert.deepEqual(s.devices, { desktop: 1, mobile: 1 });
  assert.ok(!JSON.stringify(s).includes('좋아요'), '요약에는 남긴 말이 없습니다');
});

test('0.24.0 반복 사용 의향 · 지불 의사: 정해진 값만 받고, 요약에 건수로 모읍니다', () => {
  const a = cleanResponse(answer({ reuse: 'yes', wtp: '10k' }), '0.24.0'), b = cleanResponse(answer({ reuse: 'drop table', wtp: 99999 }), '0.24.0'), c = cleanResponse(answer(), '0.24.0');
  assert.equal(a.reuse, 'yes'); assert.equal(a.wtp, '10k'); assert.equal(b.reuse, ''); assert.equal(b.wtp, ''); assert.equal(c.reuse, '');
  const s = summarize([a, b, c]);
  assert.equal(s.reuse.yes, 1); assert.equal(s.reuse.none, 2); assert.equal(s.wtp['10k'], 1); assert.equal(s.wtp.none, 2); assert.equal(s.roles.lab, 3);
});

test('0.24.0 뒤 고침 연구실 불편 네 문항: 정해진 값만 받고, 요약에 문항마다 건수로 모읍니다', () => {
  const a = cleanResponse(answer({ lab: { onboard: '3to6', stockout: 'week2', reorder: '15to30', aiblock: 'often', extra: 'x' } }), '0.24.0');
  const b = cleanResponse(answer({ lab: { onboard: 'forever', stockout: 1 } }), '0.24.0'), c = cleanResponse(answer(), '0.24.0');
  assert.deepEqual(a.lab, { onboard: '3to6', stockout: 'week2', reorder: '15to30', aiblock: 'often' });
  assert.deepEqual(b.lab, { onboard: '', stockout: '', reorder: '', aiblock: '' }); assert.deepEqual(c.lab, b.lab);
  const s = summarize([a, b, c]);
  assert.equal(s.lab.onboard['3to6'], 1); assert.equal(s.lab.onboard.none, 2); assert.equal(s.lab.stockout.week2, 1); assert.equal(s.lab.aiblock.often, 1); assert.equal(s.lab.reorder.none, 2);
});

test('응답은 체험 계정으로 보내고(로컬은 파일), 요약은 로그인 없이 봅니다', async () => {
  delete process.env.USABILITY_BUCKET;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-usability-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] || cookie }; };
  try {
    assert.equal((await req('/usability', answer())).status, 401);
    const a = await req('/auth/register', { email: 'ev@test.org', name: 'EV', password: 'Synthetic-test-password-2026!' });
    const r = await req('/usability', answer(), a.cookie);
    assert.equal(r.status, 201); assert.equal(r.data.stored, 'local'); assert.equal(r.data.sus, 90); assert.equal(r.data.summary.n, 1);
    const saved = (await readFile(path.join(dir, 'usability.jsonl'), 'utf8')).trim().split('\n').map(l => JSON.parse(l));
    assert.equal(saved.length, 1); assert.ok(!JSON.stringify(saved).includes('ev@test.org'), '계정은 남기지 않습니다');
    const s = await req('/usability/summary');
    assert.equal(s.status, 200); assert.equal(s.data.n, 1); assert.equal(s.data.sus.grade, '최상(Excellent)');
    assert.equal((await req('/usability', { ...answer(), sus: [1] }, a.cookie)).status, 400);
  } finally { app.server.close(); await rm(dir, { recursive: true, force: true }); }
});

test('0.24.0 뒤 고침 줄인 설문: UMUX-Lite 두 문항을 SUS로 환산하고, 새 과업 · 이해 문항은 답한 사람만으로 셉니다', () => {
  assert.equal(umuxScore([7, 7]), 100); assert.equal(susFromUmux([7, 7]), 87.9); assert.equal(umuxScore([4, 4]), 50); assert.equal(susFromUmux([4, 4]), 55.4);
  const tasks = ['say', 'ask', 'order', 'rerun', 'schedule', 'graph', 'bot', 'map'].map((key, i) => ({ key, done: i !== 5, skipped: i === 5, ms: 30000 + i * 1000, hints: i % 2, seq: i === 5 ? null : 6 }));
  const now = cleanResponse({ tasks, umux: [6, 7], quiz: { order: 'none', view: 'paper' }, lab: { onboard: '1to3' }, device: 'mobile' }, '0.24.0');
  assert.equal(now.tasks.length, 8); assert.equal(now.sus, null); assert.deepEqual(now.umux, [6, 7]); assert.equal(now.umuxScore, 91.7); assert.equal(now.susScore, 82.5); assert.equal(now.susFrom, 'umux');
  assert.equal(now.quizAsked, 2); assert.equal(now.quizRight, 2);
  assert.throws(() => cleanResponse({ tasks, umux: [6, 9], quiz: {} }, 'x'), /사용성/);
  assert.throws(() => cleanResponse({ tasks, umux: [6], quiz: {} }, 'x'), /사용성/);
  const old = cleanResponse(answer(), '0.22.0'), wrong = cleanResponse({ tasks, umux: [4, 4], quiz: { order: 'placed', view: 'stock' } }, '0.24.0');
  const s = summarize([old, now, wrong]);
  assert.equal(s.n, 3); assert.equal(s.tasks.graph.tried, 2); assert.equal(s.tasks.graph.rate, 0); assert.equal(s.tasks.bot.rate, 100);
  assert.equal(s.quiz.order, 66.7); assert.equal(s.quiz.view, 50); assert.equal(s.quizAsked.view, 2); assert.equal(s.quiz.run, 100);
  assert.deepEqual(s.susFrom, { sus: 1, umux: 2 }); assert.equal(s.umux.n, 2); assert.equal(s.umux.mean, 70.9);
});

test('0.24.0 뒤 고침 4 경품 응모: 설문을 보낸 사람만 한 번, 동의 · 이름 · 휴대폰 번호만 받고 설문 답과 따로 남깁니다', async () => {
  delete process.env.USABILITY_BUCKET;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-raffle-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] || cookie }; };
  try {
    const a = await req('/auth/register', { email: 'raffle@test.org', name: 'RF', password: 'Synthetic-test-password-2026!' });
    const r = await req('/usability', answer(), a.cookie);
    assert.equal(r.status, 201); assert.ok(r.data.ticket);
    const entry = { ticket: r.data.ticket, name: '시험 참가', phone: '010-1234-5678', agree: true };
    assert.equal((await req('/usability/raffle', { ...entry, agree: false }, a.cookie)).status, 400);
    assert.equal((await req('/usability/raffle', { ...entry, phone: '02-123-4567' }, a.cookie)).status, 400);
    assert.equal((await req('/usability/raffle', { ...entry, ticket: 'made-up' }, a.cookie)).status, 410);
    assert.equal((await req('/usability/raffle', entry, a.cookie)).status, 201);
    assert.equal((await req('/usability/raffle', entry, a.cookie)).status, 410, '응모권은 한 번만 씁니다');
    const saved = (await readFile(path.join(dir, 'raffle.jsonl'), 'utf8')).trim().split('\n').map(l => JSON.parse(l));
    assert.equal(saved.length, 1); assert.equal(saved[0].phone, '01012345678'); assert.equal(saved[0].name, '시험 참가');
    assert.deepEqual(Object.keys(saved[0]).sort(), ['at', 'id', 'name', 'phone'], '응모권 · 응답 번호는 남기지 않습니다');
    assert.notEqual(saved[0].id, r.data.id);
    const answers = await readFile(path.join(dir, 'usability.jsonl'), 'utf8');
    assert.ok(!answers.includes('01012345678') && !answers.includes('시험 참가'), '설문 답에는 이름 · 번호가 없습니다');
    assert.equal((await req('/usability/summary')).data.n, 1);
  } finally { app.server.close(); await rm(dir, { recursive: true, force: true }); }
});

test('0.24.0 뒤 고침 5 · 6 과업 map(가상 실험실에서 방 찾기)을 받고 요약에 셉니다(첫 과업 아님)', () => {
  const tasks = ['map', 'say', 'ask'].map(key => ({ key, done: true, ms: 20000, hints: 0, seq: 7 }));
  const r = cleanResponse({ tasks, umux: [7, 7], quiz: {} }, '0.24.0');
  assert.deepEqual(r.tasks.map(t => t.key), ['map', 'say', 'ask']);
  assert.equal(summarize([r]).tasks.map.rate, 100);
  assert.notEqual(TASKS[0], 'map');
  // 고침 9: '같은 실험, 다른 숫자' 열 미션이 앞에 오고, 예전 응답에만 있는 과업은 뒤에 남습니다.
  assert.deepEqual(TASKS.slice(0, 10), ['graph', 'rerun', 'map', 'schedule', 'diff', 'stock', 'order', 'approve', 'prep', 'bot']); assert.deepEqual(TASKS.slice(10), ['say', 'ask']);
});

test('0.24.0 뒤 고침 9 · 13 미션 열 개를 모두 받고, 화면의 미션 순서와 서버의 이름이 같습니다', async () => {
  const keys = TASKS.slice(0, 10), r = cleanResponse({ tasks: keys.map(key => ({ key, done: true, ms: 20000, hints: 0, seq: 6 })), umux: [6, 6], quiz: { order: 'none' } }, '0.24.0');
  assert.deepEqual(r.tasks.map(t => t.key), keys); assert.equal(summarize([r]).tasks.diff.rate, 100);
  const ui = await readFile(new URL('../src/Usability.tsx', import.meta.url), 'utf8');
  assert.deepEqual([...ui.matchAll(/\{ key: '(\w+)', by: '/g)].map(m => m[1]), keys);
  // 사람이 보고하고 Bot에게 맡기는 이야기라서 '의뢰'라고 쓰지 않습니다.
  assert.ok(!ui.slice(ui.indexOf('const TASKS'), ui.indexOf('const UMUX')).includes('의뢰'));
});

test('0.24.0 뒤 고침 7 연구인턴 미션(view)은 뺐습니다: 새 응답의 view 과업은 버리고, 예전 응답의 view 이해 답은 그대로 셉니다', () => {
  assert.equal(TASKS.includes('view'), false);
  const r = cleanResponse({ tasks: ['say', 'order', 'bot', 'view'].map(key => ({ key, done: true, ms: 9000, hints: 0, seq: 6 })), umux: [6, 6], quiz: { order: 'none', view: 'paper' } }, '0.24.0');
  assert.deepEqual(r.tasks.map(t => t.key), ['say', 'order', 'bot']);
  assert.equal(summarize([r]).quiz.view, 100);
});

test('0.24.0 뒤 고침 12 시작 인트로: 네 단추가 있고, 인트로 문서만 이 사이트 안에 담기며, 미션에는 최민재 · 송미경 · 김 교수만 나옵니다', async () => {
  const src = async f => readFile(new URL('../' + f, import.meta.url), 'utf8');
  const html = await src('intro/index.html'), ui = await src('src/Usability.tsx');
  assert.deepEqual([...html.matchAll(/data-action="(\w+)"/g)].map(m => m[1]).sort(), ['browse', 'other', 'own', 'start']);
  assert.ok(!html.includes('class="note"') && !/<script(?![^>]*\bsrc=)[^>]*>/.test(html)); // 시안 줄은 빼고, 안쪽 스크립트는 막혀 있으니 파일로만
  assert.ok(!/한서진|김하늘/.test(ui + html)); assert.ok(ui.includes('최민재') && ui.includes('김 교수'));
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-intro-')), app = await createApp({ dataDir: dir });
  await new Promise(ok => app.server.listen(0, '127.0.0.1', ok));
  try {
    const at = async p => { const r = await fetch('http://127.0.0.1:' + app.server.address().port + p, { headers: { accept: 'text/html' } }); await r.arrayBuffer(); return [r.headers.get('x-frame-options'), /frame-ancestors ([^;]+)/.exec(r.headers.get('content-security-policy'))[1]]; };
    assert.deepEqual(await at('/intro/index.html'), ['SAMEORIGIN', "'self'"]);
    for (const p of ['/', '/intro/index.html/..', '/api/health']) assert.deepEqual(await at(p), ['DENY', "'none'"], p);
  } finally { await new Promise(ok => app.server.close(ok)); await rm(dir, { recursive: true, force: true }); }
});

test('고침 13 단계별 안내를 펼쳐 둔 응답: 안내를 연 횟수는 비우고, 예전 응답과 나눠 셉니다', () => {
  const open = cleanResponse(answer({ guide: 'open', tasks: ['graph', 'rerun', 'map'].map(key => ({ key, done: true, ms: 20000, seq: 6 })) }), '0.24.0'), old = cleanResponse(answer({ tasks: ['graph', 'rerun', 'map'].map(key => ({ key, done: true, ms: 20000, hints: 2, seq: 6 })) }), '0.24.0');
  assert.equal(open.guide, 'open'); assert.equal(open.tasks[0].hints, null); assert.equal(old.guide, 'folded'); assert.equal(old.tasks[0].hints, 2);
  const s = summarize([open, old]);
  assert.deepEqual(s.guides, { open: 1, folded: 1 }); assert.equal(s.tasks.graph.hints, 2, '횟수가 없는 응답은 평균에 넣지 않습니다');
});

test('고침 13 1–10 점수: 0–100과 SUS로 환산하고, 1–7로 받은 예전 응답은 1–10으로 펴서 셉니다', () => {
  const tasks = seq => ['graph', 'rerun', 'map'].map(key => ({ key, done: true, ms: 20000, seq }));
  const r = cleanResponse(answer({ sus: undefined, scale: 10, umux: [10, 10], tasks: tasks(10) }), '0.24.0'), old = cleanResponse(answer({ sus: undefined, umux: [7, 7], tasks: tasks(7) }), '0.24.0');
  assert.equal(r.scale, 10); assert.equal(r.tasks[0].seq, 10); assert.equal(r.umuxScore, 100); assert.equal(r.susScore, 87.9); assert.equal(old.scale, 7); assert.equal(old.umuxScore, 100);
  assert.equal(umuxScore([1, 1], 10), 0); assert.equal(umuxScore([10, 1], 10), 50);
  assert.equal(summarize([r, old]).tasks.graph.seq, 10);
  assert.throws(() => cleanResponse(answer({ sus: undefined, scale: 10, umux: [11, 10] }), '0.24.0'), /사용성/); assert.throws(() => cleanResponse(answer({ sus: undefined, umux: [8, 7] }), '0.24.0'), /사용성/);
});
