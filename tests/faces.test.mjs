// 고침 14 인물 아바타: 받은 값 다듬기, 시작 모습과 섞기, 저장 · 되돌리기, 누가 바꿀 수 있는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createApp } from '../server/index.mjs';
import * as F from '../shared/face.mjs';

const root = path.resolve(import.meta.dirname, '..');
// 1 × 1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('받은 값은 아는 것만 남기고, 막대는 -10에서 10까지, 색은 #rrggbb만 받습니다', () => {
  const x = F.cleanFace({ g: 'f', hair: 'no-such', eye: 'cat', eyeS: 99, browR: -42.4, noseS: 'x', skin: 'red', hairC: '#ABCDEF', tipC: '', wearC: '', marks: ['dimple', 'freckles', 'dimple', 'evil'], flip: 'yes', lid: true, script: '<b>' });
  assert.equal(x.hair, 'kim-leaf'); assert.equal(x.eye, 'cat'); assert.equal(x.eyeS, 10); assert.equal(x.browR, -10); assert.equal(x.noseS, 0);
  assert.equal(x.skin, F.BLANK.skin); assert.equal(x.hairC, '#abcdef'); assert.equal(x.tipC, ''); assert.equal(x.wearC, F.BLANK.wearC);
  assert.deepEqual(x.marks, ['freckles', 'dimple']); assert.equal(x.flip, false); assert.equal(x.lid, true); assert.ok(!('script' in x));
  assert.deepEqual(F.cleanFace(null), { ...F.BLANK, marks: [] }); assert.deepEqual(F.cleanFace(x), x);
});

test('시작 모습 · 지금 그림에 가까운 모습 · 섞은 얼굴은 다듬어도 그대로입니다', () => {
  for (const [g] of F.GENDERS) { assert.equal(F.STARTS[g].length, 4); for (const s of F.STARTS[g]) { const x = F.faceOf({ ...s, g }); for (const k of Object.keys(s)) assert.deepEqual(x[k], s[k], g + ' ' + k + ' ' + s[k]); } }
  assert.equal(Object.keys(F.NEAR).length, 19);
  for (const [k, s] of Object.entries(F.NEAR)) { const x = F.nearFace(k); for (const j of Object.keys(s)) assert.deepEqual(x[j], s[j], k + ' ' + j); }
  let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) { const g = 'fmn'[i % 3], x = F.shuffleFace(g, rnd, (group, id) => !(group === 'hair' && id === 'afro')); assert.equal(x.g, g); assert.notEqual(x.hair, 'afro'); assert.deepEqual(F.cleanFace(x), x); }
});

test('부품 목록의 그림이 모두 있고, 이름은 고를 수 있는 것과 같습니다', () => {
  const list = JSON.parse(readFileSync(path.join(root, 'public/face/parts.json'), 'utf8')), known = { head: F.HEADS, hair: F.HAIRS, wear: F.WEARS, glasses: F.GLASSES, sunglasses: F.SUNGLASSES, hat: F.HATS };
  assert.ok(list.length >= 12);
  for (const p of list) { assert.ok(known[p.group]?.some(x => x[0] === p.id), p.group + ' ' + p.id); for (const f of Object.values(p.files)) assert.ok(existsSync(path.join(root, 'public/face', f)), f); }
});

test('아바타 저장 · 보기 · 되돌리기: 내 것은 내가, 다른 사람 것은 책임자만', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-face-')), prev = process.env.LABBING_PUBLIC; process.env.LABBING_PUBLIC = '1';
  const app = createApp({ dataDir: dir }); await new Promise(ok => app.server.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + app.server.address().port + '/api'; let cookie = '';
  const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r; };
  try {
    await call('POST', '/auth/guest', {});
    const id = (await (await call('GET', '/workspaces')).json())[0].id, at = '/workspaces/' + id;
    let w = await (await call('GET', at)).json(); const lead = w.personas.find(p => p.name === '김 교수'), min = w.personas.find(p => p.name === '최민재'), song = w.personas.find(p => p.name === '송미경');
    await call('POST', at + '/persona', { personId: min.id });
    const look = { ...F.STARTS.m[0], g: 'm', eye: 'wink', junk: 1 };
    assert.deepEqual(await (await call('GET', at + '/faces/' + min.id + '/look')).json(), { look: null, made: false, may: true, base: 'p07' });
    assert.equal((await call('GET', at + '/faces/' + min.id)).status, 404);
    // 박사과정은 자기 것만
    assert.equal((await call('POST', at + '/faces/' + song.id, { look, image: PNG })).status, 403);
    let r = await call('POST', at + '/faces/' + min.id, { look, image: PNG }); assert.equal(r.status, 200); w = (await r.json()).workspace;
    const own = w.personas.find(p => p.id === min.id).avatar; assert.ok(F.isFacePath(own), own); assert.equal(F.faceSrc(own), own); assert.equal(F.faceSrc('p07'), '/sprites/p07.webp?v=' + F.FACE_V);
    assert.equal(w.onto.entities.find(e => e.id === min.id).attrs.avatar, own);
    const img = await fetch(base.replace('/api', '') + own, { headers: { cookie } }); assert.equal(img.headers.get('content-type'), 'image/png'); assert.equal(Buffer.from(await img.arrayBuffer()).toString('base64'), PNG);
    const back = await (await call('GET', at + '/faces/' + min.id + '/look')).json(); assert.equal(back.look.eye, 'wink'); assert.ok(!('junk' in back.look)); assert.equal(back.base, 'p07'); assert.equal(back.made, true);
    // 그림이 아닌 것 · 너무 큰 것 · 빈 것
    assert.equal((await call('POST', at + '/faces/' + min.id, { look, image: Buffer.from('<svg onload=1>').toString('base64') })).status, 415);
    assert.equal((await call('POST', at + '/faces/' + min.id, { look, image: Buffer.concat([Buffer.from(PNG, 'base64'), Buffer.alloc(F.FACE_BYTES)]).toString('base64') })).status, 413);
    assert.equal((await call('POST', at + '/faces/' + min.id, { look })).status, 400); assert.equal((await call('POST', at + '/faces/none', { look, image: PNG })).status, 404);
    // 책임자는 다른 사람 것도, 사진만으로도. 두 번 바꿔도 처음 그림을 기억합니다.
    await call('POST', at + '/persona', { personId: lead.id });
    w = (await (await call('POST', at + '/faces/' + min.id, { look: null, image: PNG })).json()).workspace; assert.notEqual(w.personas.find(p => p.id === min.id).avatar, own);
    assert.equal((await (await call('GET', at + '/faces/' + min.id + '/look')).json()).look, null); assert.ok(w.audit.some(a => a.action === '아바타 바꿈' && /최민재/.test(a.detail)));
    w = (await (await call('POST', at + '/faces/' + min.id, { clear: true })).json()).workspace; assert.equal(w.personas.find(p => p.id === min.id).avatar, 'p07'); assert.equal((await call('GET', at + '/faces/' + min.id)).status, 404);
    // 다른 사람의 연구실 그림은 볼 수 없습니다.
    await call('POST', at + '/faces/' + lead.id, { look, image: PNG }); cookie = ''; await call('POST', '/auth/guest', {}); assert.notEqual((await call('GET', at + '/faces/' + lead.id)).status, 200);
  } finally { await app.close?.(); app.server.close(); app.server.closeAllConnections?.(); if (prev === undefined) delete process.env.LABBING_PUBLIC; else process.env.LABBING_PUBLIC = prev; await rm(dir, { recursive: true, force: true }); }
});
