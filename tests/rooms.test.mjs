// 0.15.0 시험: 대화방. 대화는 방마다 따로 쌓입니다. 개인 Bot 방에서는 알맞은 Bot이 받아 답하고, 특정 Bot의 방에는 그 Bot에게 건 말과 답만 모입니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import { seedLab } from '../server/seed.mjs';
import { createApp } from '../server/index.mjs';
import { scopeFor } from '../server/scope.mjs';
import { roomOf, roomKey, roomsOf, pushChat, msg } from '../server/chat.mjs';
import { enter } from './enter.mjs';

const person = (w, name) => w.onto.entities.find(e => e.type === 'person' && e.name === name);
const as = (w, name) => { const me = w.members[0].id; w.viewAs = { [me]: person(w, name).id }; return scopeFor(w, me, 'owner'); };
const ent = (w, name) => w.onto.entities.find(e => e.name === name);

test('방 번호: 개인 Bot · 역할 Bot · 시약 묶음 · 대상 객체. 볼 수 없는 객체의 방과 Bot이 없는 객체의 방은 받지 않습니다', () => {
  const w = seedLab(), lead = as(w, '김 교수');
  assert.deepEqual([roomOf(lead, undefined), roomOf(lead, 'me'), roomOf(lead, '')], [{ id: 'me', base: 'me' }, { id: 'me', base: 'me' }, { id: 'me', base: 'me' }]);
  assert.deepEqual(roomOf(lead, 'check'), { id: 'check', base: 'check', role: 'check' }); assert.deepEqual(roomOf(lead, 'stock:항체'), { id: 'stock:항체', base: 'stock:항체', group: '항체' });
  const sp8 = ent(w, 'Leica SP8'), room = ent(w, '세포배양실(B112)'), jimin = person(w, '박지민');
  for (const e of [sp8, room, jimin]) assert.deepEqual(roomOf(lead, e.id), { id: e.id, base: e.id, about: e });
  // 내 기록의 방은 곧 개인 Bot 방입니다.
  assert.deepEqual(roomOf(lead, person(w, '김 교수').id), { id: 'me', base: 'me' });
  assert.throws(() => roomOf(lead, 'stock:없는묶음'), /없는 대화방/); assert.throws(() => roomOf(lead, 'no-such-id'), /없는 대화방/);
  assert.throws(() => roomOf(lead, ent(w, 'TSLP 원고 Figure 2B').id), /Bot이 없습니다/);
  // 행정에게는 현미경이 보이지 않으므로 그 방도 없습니다. 시료 · 시약 묶음의 방은 재고를 볼 수 있을 때만 있습니다.
  const admin = as(w, '노은정');
  assert.throws(() => roomOf(admin, sp8.id), /볼 권한이 없거나 없는 대화방/); assert.deepEqual(roomOf(admin, 'stock:항체').group, '항체');
  // 방의 열쇠: 개인 Bot 방은 0.14.0까지의 기록 그대로이고, 그 밖의 방은 뒤에 방 번호가 붙습니다.
  assert.equal(roomKey('m~p', 'me'), 'm~p'); assert.equal(roomKey('m~p', undefined), 'm~p'); assert.equal(roomKey('m~p', 'check'), 'm~p#check');
  // 다른 사람으로 본 방이나, 대상이 더는 보이지 않는 방은 보내지 않습니다.
  const s = as(w, '김 교수');
  pushChat(w, roomKey(s.chatKey, sp8.id), msg('user', '문제 있어?')); pushChat(w, roomKey(s.chatKey, 'check'), msg('user', '점검'));
  assert.deepEqual(Object.keys(roomsOf(w, as(w, '김 교수'))).sort(), [sp8.id, 'check'].sort());
  assert.deepEqual(roomsOf(w, as(w, '박지민')), {});
  w.chats[roomKey(as(w, '노은정').chatKey, sp8.id)] = [msg('user', '예전에 한 말')];
  assert.deepEqual(roomsOf(w, as(w, '노은정')), {}, '볼 수 없게 된 대상의 방은 보내지 않습니다');
});

test('대화 API: 방마다 따로 쌓이고, 특정 Bot의 방에서는 그 Bot이 답하고, 카드의 버튼은 누른 방에 이어서 말합니다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-0150-'));
  const app = createApp({ dataDir: dir, seed: true, ai: { apiKey: '' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (route, data, cookie = '') => { const r = await fetch(base + '/api' + route, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  try {
    const a = await req('/auth/register', { email: 'pi@test.org', name: 'PI', password: 'Synthetic-test-password-2026!' });
    const id = (await req('/workspaces', undefined, a.cookie)).data.find(w => w.demo).id, chat = body => req('/workspaces/' + id + '/chat', body, a.cookie);
    const w0 = await enter(req, id, a.cookie);
    assert.equal(w0.chat.length, 1); assert.deepEqual(Object.keys(w0.rooms), [], '처음에는 개인 Bot 방에 인사만 있습니다');
    const of = (w, name) => w.onto.entities.find(e => e.name === name), sp8 = of(w0, 'Leica SP8'), cell = of(w0, '세포배양실(B112)'), jimin = of(w0, '박지민');

    // 개인 Bot 방: 말하면 알맞은 Bot이 받아 답합니다(다른 Bot의 답도 이 방에 나옵니다).
    const me = (await chat({ message: 'CD45 항체 다 썼네' })).data;
    assert.equal(me.chat.length, 5); assert.deepEqual(me.chat.slice(-3).map(m => m.speaker.name || m.speaker.id), ['개인 Bot', '개인 Bot', '개인 Bot'], '개인 Bot의 방에서는 개인 Bot만 말합니다'); assert.deepEqual(Object.keys(me.rooms), []);

    // 장비 Bot의 방: 그 장비에게 건 말로 읽고, 그 장비 Bot이 답하고, 그 방에만 쌓입니다.
    const r1 = (await chat({ room: sp8.id, message: '문제 있어?' })).data;
    assert.equal(r1.chat.length, 5, '개인 Bot 방은 그대로입니다'); assert.deepEqual(Object.keys(r1.rooms), [sp8.id]);
    assert.deepEqual(r1.rooms[sp8.id].map(m => m.role), ['user', 'agent']); assert.equal(r1.rooms[sp8.id][1].speaker.name, 'Leica SP8 Bot'); assert.equal(r1.rooms[sp8.id][0].about.name, 'Leica SP8');
    // 그 방에서 알린 사실은 그 장비에 반영됩니다.
    const r2 = (await chat({ room: sp8.id, message: '레이저가 이상해' })).data;
    assert.match(of(r2, 'Leica SP8').flags.state, /점검 필요/); assert.equal(r2.rooms[sp8.id].length, 5); assert.equal(r2.rooms[sp8.id][3].speaker.name, 'Leica SP8 Bot'); assert.equal(r2.chat.length, 5);
    // 카드의 버튼(되돌리기)은 누른 방에 이어서 말합니다.
    const undo = await req('/workspaces/' + id + '/actions', { type: 'capture.undo', payload: { id: r2.captures[0].id }, chat: true, room: sp8.id }, a.cookie);
    assert.equal(undo.data.workspace.rooms[sp8.id].length, 6); assert.match(undo.data.workspace.rooms[sp8.id].at(-1).text, /되돌렸어요/); assert.equal(undo.data.workspace.chat.length, 5);
    // 방을 적지 않은 버튼(본문에서 누른 것)은 개인 Bot 방에 이어집니다.
    const undo2 = await req('/workspaces/' + id + '/actions', { type: 'capture.undo', payload: { id: me.captures[0].id }, chat: true }, a.cookie);
    assert.equal(undo2.data.workspace.chat.length, 6);

    // 시설 Bot · 개인 Bot의 방
    const r3 = (await chat({ room: cell.id, message: '여기 뭐가 있어?' })).data.rooms[cell.id];
    assert.equal(r3.at(-1).speaker.name, '세포배양실 Bot'); assert.match(r3.at(-1).text, /^세포배양실에는 장비 4대가 있어요/);
    const r4 = (await chat({ room: jimin.id, message: '최근에 뭐 했어?' })).data.rooms[jimin.id];
    assert.equal(r4.at(-1).speaker.name, '박지민 개인 Bot'); assert.equal(r4.at(-1).card.answer.tool, 'handover');
    // 시약 Bot의 방: 대상 없이 재고를 물으면 그 묶음의 재고로 답합니다. 로트를 두고 물을 수도 있습니다.
    const r5 = (await chat({ room: 'stock:항체', message: '재고 알려 줘' })).data.rooms['stock:항체'];
    assert.equal(r5.at(-1).speaker.name, '항체 시약 Bot'); assert.match(r5.at(-1).text, /^항체 23종/);
    const lot = of(w0, 'Anti-CD4 APC lot A04-1718');
    const r6 = (await chat({ room: 'stock:항체', about: lot.id, message: '얼마나 남았어?' })).data.rooms['stock:항체'];
    assert.match(r6.at(-1).text, /Anti-CD4 APC 재고는 Lot 2개/); assert.ok(r6.at(-1).card.lots.includes(lot.id));   // 고침 9: 새 Lot A04-1796이 함께 남아 있습니다
    // 역할 Bot의 방: 그 방에 쌓이고, 말의 뜻에 맞는 Bot이 답합니다.
    const r7 = (await chat({ room: 'check', message: '지금 점검할 문제 있어?' })).data;
    assert.equal(r7.rooms.check.at(-1).speaker.id, 'check'); assert.equal(r7.rooms.check.at(-1).card.kind, 'issues');
    assert.deepEqual(Object.keys(r7.rooms).sort(), [sp8.id, cell.id, jimin.id, 'stock:항체', 'check'].sort());
    // 없는 방, Bot이 없는 객체의 방은 받지 않습니다.
    assert.equal((await chat({ room: 'nope', message: '안녕' })).status, 403); assert.equal((await chat({ room: of(w0, 'TSLP 원고 Figure 2B').id, message: '안녕' })).status, 404);
    // 내 기록의 방으로 보낸 말은 개인 Bot 방에 쌓입니다.
    const mine = (await chat({ room: w0.persona.id, message: '다가오는 마감 알려 줘' })).data;
    assert.equal(mine.chat.at(-1).card.kind, 'deadlines'); assert.equal(mine.rooms[w0.persona.id], undefined);

    // 다른 사람으로 들어가면 방도 그 사람의 것입니다. 인턴은 장비를 볼 수만 있어, 장비 Bot의 방에서 알린 사실은 반영하지 않습니다.
    const intern = await enter(req, id, a.cookie, '신가은');
    assert.deepEqual(Object.keys(intern.rooms), []); assert.equal(intern.chat.length, 1);
    const no = (await chat({ room: sp8.id, message: '레이저가 이상해' })).data;
    assert.match(no.rooms[sp8.id].at(-1).text, /^이미징은 볼 수만 있어요/); assert.equal(of(no, 'Leica SP8').flags?.state, undefined);
    // 다시 책임자로 들어오면 책임자의 방이 그대로 있습니다. 어느 방에서 물었든 해 본 것으로 칩니다(온보딩의 '연구실 점검해 보기').
    const back = await enter(req, id, a.cookie, '김 교수');
    assert.equal(Object.keys(back.rooms).length, 5); assert.ok(back.onboarding.find(s => s.key === 'look').done);
  } finally { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); }
});
