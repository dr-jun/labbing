// Bot 설정의 길(0.18.0): 대화 목록의 구성 · 메모리 · 파일 · 정기 작업 · 그림 · 게시. /api/workspaces/<연구실>/bots/… 아래에 있습니다.
// 모두 그 사람(계정이 고른 구성원)의 것만 다룹니다. 게시한 Bot의 이름 · 설명 · 지침 · 모습만 같은 연구실 사람이 함께 봅니다.
import { ApiError, check } from './domain.mjs';
import { msg, pushChat, roomKey, roomOf } from './chat.mjs';
import { talk, talkMessages, handedMessages, botOf, narrow, historyOf } from './talk.mjs';
import { view, dayOf } from '../shared/graph.mjs';
import { LIMITS, nextRun, parseRoom, roomAlive, isCustom, isChannel } from '../shared/roster.mjs';

const publicList = (bots, who) => bots.published().map(({ by, ...x }) => ({ ...x, mine: by === who }));
export const botsView = (bots, who) => ({ roster: bots.roster(who), published: publicList(bots, who), routineAt: Math.min(...bots.routines(who).filter(r => r.on && r.nextAt).map(r => r.nextAt)) });

// 정기 작업 하나를 실행해 그 Bot의 방에 남깁니다. 사람이 보고 있지 않은 말이라 바꾸는 카드와 기억은 쓰지 않습니다.
export async function runRoutine({ store, wid, who, bots, r, scopeNow, ai, spend }) {
  const w = store.load(wid), sc0 = scopeNow(w), roster = bots.roster(who), g = view(sc0.onto), bot = isChannel(r.bot) ? null : botOf(r.bot, g, roster);
  if (!bot) return '지운 Bot의 정기 작업입니다.';
  const cfg = { ...(roster.config[r.bot] || {}), mode: 'read' }, sc = narrow(w, sc0, cfg), room = roomOf(sc0, r.bot, roster), key = roomKey(sc0.chatKey, room.id);
  const out = await talk({ w, sc, today: dayOf(w.onto), bot, roster, cfg, memory: bots.memories(who, r.bot), files: bots.files(who, r.bot).map(f => f.name), readFile: n => bots.readFile(who, r.bot, n), history: historyOf(w.chats?.[key]), message: r.prompt, unattended: true, ai, spend, base: sc0, kit: id => ({ cfg: roster.config[id] || {}, memory: bots.memories(who, id), files: bots.files(who, id).map(f => f.name), readFile: n => bots.readFile(who, id, n) }) });
  // 정기 작업도 1:1 방의 일입니다: 다른 Bot에게 넘긴 말과 그 답은 그 Bot의 방에 남깁니다.
  store.update(wid, current => {
    pushChat(current, key, msg('user', r.prompt, { intent: 'routine', routine: r.name }), ...talkMessages(out, bot, sc0.person.id, r.prompt, cfg, [], { inline: false }));
    for (const x of out.exchanges || []) if (x.relay === undefined) { const rk = roomKey(sc0.chatKey, x.to.id === sc0.person.id ? 'me' : x.to.id); if (rk !== key) pushChat(current, rk, ...handedMessages(x, sc0.person.id, out.model)); }
  });
  bots.countUse(who, r.bot, { in: out.usage?.in, out: out.usage?.out });
  return out.failed ? '답하지 못함 · ' + out.failed : '답함';
}

export async function botRoute({ req, res, parts, wid, w, user, sc, store, bots, viewOf, scopeOf, body, raw, json, limit, live, spend, stepBefore, nextStep }) {
  const who = sc.chatKey, method = req.method, [, , , , id, part, sub, act] = parts;
  const reply = (data, code = 200) => json(res, code, data);
  if (id === 'roster' && method === 'PUT') {
    limit({ id: user.id + ':roster' }, 300);
    const p = await body(req), before = stepBefore(w, user), roster = bots.saveRoster(who, p.roster);
    // 지운 Bot · 채널 · 스레드의 대화를 치웁니다(없으면 작업공간을 다시 쓰지 않습니다).
    const prefix = who + '#', dead = Object.keys(w.chats || {}).filter(k => k.startsWith(prefix) && !roomAlive(roster, k.slice(prefix.length)));
    // 빈 연구실에서 첫 Bot을 만들었으면 온보딩의 다음 안내를 잇습니다.
    const made = before && !before.steps.find(x => x.key === 'bot').done && roster.bots.length > 0;
    const r = dead.length || made ? store.update(wid, current => { for (const k of dead) delete current.chats?.[k]; if (made) nextStep(current, user, who, before); }) : null;
    return reply({ ...botsView(bots, who), cleared: dead.map(k => k.slice(prefix.length)), ...(made ? { workspace: viewOf(r.workspace, user) } : {}) });
  }
  if (id === 'room' && part && method === 'DELETE') {
    const roster = bots.roster(who), room = roomOf(sc, decodeURIComponent(part), roster);
    const r = store.update(wid, current => { if (current.chats) delete current.chats[roomKey(who, room.id)]; });
    return reply(viewOf(r.workspace, user));
  }
  if (id === 'tick' && method === 'POST') {
    // 화면이 열려 있는 동안 정한 때가 되면 화면이 부릅니다. 그사이 지난 것은 한 번만 실행합니다.
    const now = Date.now(), due = bots.routines(who).filter(r => r.on && r.nextAt && r.nextAt <= now).slice(0, 2);
    for (const r of due) {
      // 먼저 다음 시각을 잡아 두어, 같은 화면이 두 번 열려 있어도 한 번만 실행합니다.
      bots.putRoutines(who, bots.routines(who).map(x => x.id === r.id ? { ...x, lastAt: now, nextAt: nextRun(x, now), lastNote: '실행 중' } : x));
      const note = await runRoutine({ store, wid, who, bots, r, scopeNow: current => scopeOf(current, user), ai: live(), spend });
      bots.putRoutines(who, bots.routines(who).map(x => x.id === r.id ? { ...x, lastNote: note } : x));
    }
    return reply({ ran: due.length, workspace: due.length ? viewOf(store.load(wid), user) : null, routineAt: botsView(bots, who).routineAt });
  }
  check(id, '요청 경로를 찾을 수 없습니다.', 404);
  const bot = decodeURIComponent(id), roster = bots.roster(who);
  // 없는 Bot이나 볼 수 없는 대상의 Bot은 다루지 않습니다.
  check(parseRoom(bot).thread === undefined && !isChannel(bot) && botOf(bot, view(sc.onto), roster), '없는 Bot입니다.', 404);
  roomOf(sc, bot, roster);
  if (!part && method === 'GET') return reply(bots.data(who, bot));
  if (part === 'image') {
    if (method === 'GET') { const img = bots.getImage(who, bot); check(img, '올린 그림이 없습니다.', 404); res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=31536000, immutable' }); return res.end(img.buf); }
    if (method === 'PUT') { limit({ id: user.id + ':image' }, 30); return reply({ image: bots.putImage(who, bot, await raw(req, LIMITS.imageBytes + 1024)) }); }
    if (method === 'DELETE') { bots.dropImage(who, bot); return reply({ ok: true }); }
  }
  if (part === 'memory') {
    if (method === 'POST') bots.addMemory(who, bot, (await body(req)).text, 'user');
    else if (method === 'PUT' && sub) bots.editMemory(who, bot, sub, (await body(req)).text);
    else if (method === 'DELETE' && sub) bots.dropMemory(who, bot, sub);
    else throw new ApiError('지원하지 않는 요청입니다.', 405);
    return reply(bots.data(who, bot));
  }
  if (part === 'files') {
    if (method === 'GET' && sub) { const text = bots.readFile(who, bot, sub); check(text !== undefined, '없는 파일입니다.', 404); return reply({ text }); }
    if (method === 'POST') { const p = await body(req, 600 * 1024); bots.addFile(who, bot, p.name, p.text); } else if (method === 'DELETE' && sub) bots.dropFile(who, bot, sub); else throw new ApiError('지원하지 않는 요청입니다.', 405);
    return reply(bots.data(who, bot));
  }
  if (part === 'routines') {
    if (method === 'POST' && !sub) bots.saveRoutine(who, bot, await body(req));
    else if (method === 'PUT' && sub) bots.saveRoutine(who, bot, await body(req), sub);
    else if (method === 'DELETE' && sub) bots.dropRoutine(who, sub);
    else if (method === 'POST' && sub && act === 'run') {
      limit({ id: user.id + ':routine' }, 10);
      const r = bots.routines(who).find(x => x.id === sub && x.bot === bot); check(r, '없는 정기 작업입니다.', 404);
      const note = await runRoutine({ store, wid, who, bots, r, scopeNow: current => scopeOf(current, user), ai: live(), spend });
      bots.putRoutines(who, bots.routines(who).map(x => x.id === r.id ? { ...x, lastAt: Date.now(), lastNote: note } : x));
      return reply({ ...bots.data(who, bot), workspace: viewOf(store.load(wid), user) });
    } else throw new ApiError('지원하지 않는 요청입니다.', 405);
    return reply({ ...bots.data(who, bot), routineAt: botsView(bots, who).routineAt });
  }
  if (part === 'publish' && method === 'POST') {
    check(isCustom(bot), '만든 Bot만 게시할 수 있습니다.');
    bots.publish(who, sc.person.name, roster.bots.find(b => b.id === bot), roster.config[bot], (await body(req)).on === true);
    return reply({ ...bots.data(who, bot), list: publicList(bots, who) });
  }
  throw new ApiError('요청 경로를 찾을 수 없습니다.', 404);
}
