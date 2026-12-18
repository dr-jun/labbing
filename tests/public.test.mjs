// 공개 데모용 예시 연구실 시험입니다. 이 파일은 별도 프로세스에서 돌므로 공개 모드를 켜고 시드를 불러옵니다.
import { enter } from './enter.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.LABBING_PUBLIC = '1';
const { seedLab } = await import('../server/seed.mjs');
const { FORBIDDEN } = await import('../server/seed-public.mjs');
const { TYPES, CATEGORIES, UNCLASSED, relationAllowed, subcatOf, subcatsOf, classOf } = await import('../shared/schema.mjs');
const { findIssues } = await import('../shared/graph.mjs');

test('the public example lab carries no word from the real research topics', () => {
  const w = seedLab(), text = JSON.stringify(w);
  for (const word of FORBIDDEN) { const at = text.indexOf(word); assert.equal(at, -1, '남아 있는 낱말: ' + word + ' … ' + text.slice(Math.max(0, at - 40), at + 40)); }
  // 과제 번호와 규모는 그대로입니다.
  const projects = w.onto.entities.filter(e => e.type === 'project');
  assert.equal(projects.length, 30);
  assert.ok(projects.some(p => p.name.startsWith('P-28 · 피부 혈관주위세포')));
});

test('the public example lab is still complete: every kind is filled, relations fit the schema, nothing is unclassified, and the story holds', () => {
  const w = seedLab(), o = w.onto, byId = new Map(o.entities.map(e => [e.id, e]));
  for (const t of Object.keys(TYPES)) assert.ok(o.entities.some(e => e.type === t), t);
  for (const r of o.relations) assert.ok(relationAllowed(r.type, byId.get(r.from).type, byId.get(r.to).type), r.type);
  const keys = new Set(CATEGORIES.flatMap(c => subcatsOf(c.id)).map(x => x.key));
  for (const e of o.entities) { assert.ok(keys.has(subcatOf(e))); assert.notEqual(classOf(e), UNCLASSED, e.type + ' ' + e.name); }
  assert.ok(o.entities.length > 9000 && o.documents.length > 2300);
  const kinds = new Set(findIssues(o, '2026-11-12').map(i => i.kind));
  for (const k of ['protocol_mismatch', 'lot_low', 'backup_stale', 'deadline_proposal', 'compute_mixed', 'agreement_expiring']) assert.ok(kinds.has(k), k);
  assert.equal(w.story.figure, 'TSLP 원고 Figure 2B');
});

// 공개 데모 서버: 가입 없이 둘러보기, 체험 자리 상한, 앞단을 거치지 않은 접근 차단
const { mkdtemp, rm } = await import('node:fs/promises');
const os = await import('node:os'), path = await import('node:path');

test('the public server lets a visitor look around without signing up, caps the seats, and refuses direct access when an edge secret is set', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-public-'));
  process.env.LABBING_MAX_LABS = '2'; process.env.LABBING_EDGE_SECRET = 'edge-test-secret';
  const { createApp } = await import('../server/index.mjs');
  const app = createApp({ dataDir: dir, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const call = async (route, data, cookie = '', edge = 'edge-test-secret') => {
    const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(edge ? { 'x-labbing-edge': edge } : {}) }, body: data ? JSON.stringify(data) : undefined });
    return { status: r.status, data: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  try {
    assert.equal((await call('/auth/me', undefined, '', '')).status, 403, '앞단을 거치지 않은 접근');
    assert.equal((await call('/health', undefined, '', '')).data.public, true);
    assert.equal((await call('/auth/me')).data.public, true);
    // 방문 통계 스크립트만 바깥 것으로 허용합니다.
    const csp = (await fetch(base + '/api/health')).headers.get('content-security-policy');
    assert.match(csp, /script-src 'self' https:\/\/static\.cloudflareinsights\.com;/); assert.match(csp, /connect-src 'self' https:\/\/cloudflareinsights\.com;/);
    const a = await call('/auth/guest', {});
    assert.equal(a.status, 200); assert.equal(a.data.user.name, '둘러보는 분');
    assert.equal((await call('/auth/me', undefined, a.cookie)).data.guest, true);
    const labs = (await call('/workspaces', undefined, a.cookie)).data;
    assert.equal(labs.length, 1); assert.equal(labs[0].demo, true); assert.equal(labs[0].users, undefined, '다른 사람의 사용자 번호를 내보내지 않습니다');
    // 누구로 볼지 고르기 전에는 연구실의 내용을 보내지 않습니다.
    const before = (await call('/workspaces/' + labs[0].id, undefined, a.cookie)).data;
    assert.equal(before.needPersona, true); assert.equal(before.onto, undefined); assert.ok(before.personas.length >= 5);
    const w = await enter(call, labs[0].id, a.cookie);
    assert.ok(w.onto.entities.some(e => e.name.startsWith('P-28 · 피부 혈관주위세포')));
    const r = await call('/workspaces/' + labs[0].id + '/chat', { message: '다가오는 마감 알려 줘' }, a.cookie);
    assert.equal(r.data.chat.at(-1).card.kind, 'deadlines');
    // 둘러보는 사람은 연구실을 새로 만들 수 없고, 게스트 계정으로는 로그인할 수 없습니다.
    assert.equal((await call('/workspaces', { name: '내 연구실' }, a.cookie)).status, 403);
    assert.equal((await call('/auth/login', { email: a.data.user.email, password: '' })).status, 401);
    // 자리 상한: 두 자리가 차면 세 번째 사람은 안내를 받습니다.
    assert.equal((await call('/auth/guest', {})).status, 200);
    const full = await call('/auth/guest', {});
    assert.equal(full.status, 503); assert.match(full.data.error, /체험 자리/);
    // 다른 사람의 연구실은 열 수 없습니다.
    const b = await call('/auth/register', { email: 'x@test.org', name: 'X', password: 'Synthetic-test-password-2026!' });
    assert.equal(b.status, 503);
    // '처음 상태로': 게스트가 나가면 그 사본이 바로 지워져 자리가 나고, 다음 사람이 들어올 수 있습니다.
    assert.equal((await call('/auth/logout', {}, a.cookie)).status, 200);
    assert.equal((await call('/auth/me', undefined, a.cookie)).data.user, null);
    assert.equal((await call('/auth/guest', {})).status, 200);
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); delete process.env.LABBING_EDGE_SECRET; delete process.env.LABBING_MAX_LABS; }
});

test('0.24.0 뒤 고침 12: 책임자는 이름을 밝히지 않은 김 교수이고, 2B의 두 실험은 최민재가 했습니다', async () => {
  const { nim } = await import('../shared/text.mjs'), w = seedLab(), o = w.onto, byId = new Map(o.entities.map(e => [e.id, e]));
  assert.equal(nim('김 교수'), '김 교수님'); assert.equal(nim('최민재'), '최민재 님');
  assert.ok(!JSON.stringify(w).includes('한서진'));
  for (const name of ['R-1181', 'R-1181-2']) {
    const run = o.entities.find(e => e.type === 'run' && e.name === name), people = o.relations.filter(r => r.from === run.id || r.to === run.id).map(r => byId.get(r.from === run.id ? r.to : r.from)).filter(e => e?.type === 'person').map(e => e.name);
    assert.ok(people.includes('최민재') && !people.includes('김하늘'), name + ': ' + people);
  }
});
