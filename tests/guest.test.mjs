// 0.17.0: 가입 · 로그인 단계가 없습니다. 로컬 서버(공개 모드가 아님)에서도 처음 온 사람은 체험용 계정을 받아 예시 연구실 사본으로 들어갑니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { createApp } from '../server/index.mjs';
import { enter } from './enter.mjs';

test('without signing up, a visitor gets a one-day lab copy on a local server too, and "start over" removes that copy', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-017-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const call = async (route, data, cookie = '') => {
    const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined });
    return { status: r.status, data: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  try {
    // 처음 온 사람: 아직 아무도 아니고, 공개 모드도 아닙니다.
    const me = (await call('/auth/me')).data;
    assert.equal(me.user, null); assert.equal(me.public, false);
    // 체험용 계정을 받으면 바로 예시 연구실 사본이 하나 생깁니다.
    const a = await call('/auth/guest', {});
    assert.equal(a.status, 200); assert.equal(a.data.guest, true); assert.ok(a.cookie.startsWith('labbing_session='));
    assert.equal((await call('/auth/me', undefined, a.cookie)).data.guest, true);
    const labs = (await call('/workspaces', undefined, a.cookie)).data;
    assert.equal(labs.length, 1); assert.equal(labs[0].demo, true);
    // 누구로 볼지 고르면 그대로 들어갑니다(이 단계는 권한을 보여 주는 화면이라 남겨 둡니다).
    const w = await enter(call, labs[0].id, a.cookie);
    assert.ok(w.onto.entities.length > 9000);
    // 두 번째 사람은 따로 사본을 받습니다. 첫 사람의 확인 · 승인과 섞이지 않습니다.
    const b = await call('/auth/guest', {});
    const labsB = (await call('/workspaces', undefined, b.cookie)).data;
    assert.equal(labsB.length, 1); assert.notEqual(labsB[0].id, labs[0].id);
    // '처음 상태로': 나가면 그 사람의 사본이 지워지고, 그 쿠키로는 더 들어갈 수 없습니다.
    const count = app.store.count();
    assert.equal((await call('/auth/logout', {}, a.cookie)).status, 200);
    assert.equal(app.store.count(), count - 1);
    assert.equal((await call('/auth/me', undefined, a.cookie)).data.user, null);
    assert.equal((await call('/workspaces/' + labs[0].id, undefined, a.cookie)).status, 401);
    // 다른 사람의 사본은 그대로입니다.
    assert.equal((await call('/workspaces', undefined, b.cookie)).data.length, 1);
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});
