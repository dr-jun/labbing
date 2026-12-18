// 0.20.0 구성원 개인 Bot: 개인 Bot 방에서 받을 사람 없이 전하기.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { createApp } from '../server/index.mjs';
import { seedLab } from '../server/seed.mjs';
import { view } from '../shared/graph.mjs';
import { listBots } from '../shared/bots.mjs';

test('구성원마다 개인 Bot이 하나씩 있습니다', () => {
  const o = seedLab().onto, g = view(o), bots = listBots(g), aide = bots.groups.find(x => x.kind === 'aide');
  const people = o.entities.filter(e => e.type === 'person' && e.status === 'confirmed');
  assert.equal(aide.bots.length, people.length); assert.ok(aide.bots.every(b => b.name.endsWith(' 개인 Bot') && people.some(p => p.id === b.target)));
});

test('개인 Bot 방: 받을 사람을 말하지 않고 전해 달라고 하면 그 사람에게 전하고, 묻는 말은 전하지 않습니다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-people-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + app.server.address().port; let cookie = '';
  const req = async (m, route, data) => { const r = await fetch(base + '/api' + route, { method: m, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data === undefined ? undefined : JSON.stringify(data) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return (await r.json()); };
  try {
    await req('POST', '/auth/guest', {}); const id = (await req('GET', '/workspaces'))[0].id, at = '/workspaces/' + id; let w = await req('GET', at); const who = n => w.personas.find(p => p.name === n).id, hs = who('김 교수'), sj = who('서지안');
    w = await req('POST', at + '/persona', { personId: hs });
    w = await req('POST', at + '/chat', { message: '내일 랩미팅 10시라고 전해 줘', room: sj });
    assert.equal(w.relays.filter(r => !r.past).length, 1); assert.deepEqual([w.relays[0].to.name, w.relays[0].text], ['서지안', '내일 랩미팅 10시라고 전해 줘']); assert.equal(w.rooms[sj].at(-1).card.kind, 'relay');
    w = await req('POST', at + '/chat', { message: '최근에 뭐 했는지 알려 줘', room: sj }); assert.equal(w.relays.filter(r => !r.past).length, 1, '묻는 말은 전하지 않습니다');
    w = await req('POST', at + '/chat', { message: '박지민에게 회의 11시라고 전해 줘', room: sj }); assert.equal(w.relays.find(r => r.text.includes('11시')).to.name, '박지민', '이름을 말하면 그 사람에게');
    // 장비 Bot 방에서는 받을 사람이 있어야 합니다.
    const eq = w.onto.entities.find(e => e.name === 'Cytek Aurora'); w = await req('POST', at + '/chat', { message: '교정 잡으라고 전해 줘', room: eq.id }); assert.equal(w.relays.filter(r => !r.past).length, 2);
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});

