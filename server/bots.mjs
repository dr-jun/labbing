// Bot마다 서버가 맡아 두는 자료(0.18.0): 대화 목록의 구성 · 메모리 · 파일 · 정기 작업 · 사용량 · 올린 그림 · 게시.
// 연구실 작업공간(JSON 한 덩어리, 약 18 MB)과 따로 둡니다. 설정을 고칠 때마다 작업공간을 다시 쓰지 않게 하기 위해서입니다.
// 열쇠의 주인(who)은 '계정이 고른 구성원'입니다(대화와 같은 단위). 게시한 Bot만 같은 연구실의 다른 사람이 봅니다.
import { randomUUID } from 'node:crypto';
import { ApiError } from './domain.mjs';
import { LIMITS, FILE_TYPES, cleanRoster, EMPTY_ROSTER, nextRun, validTime, validZone } from '../shared/roster.mjs';

const rid = p => p + randomUUID().replace(/-/g, '').slice(0, 10);
const clean = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const refuse = (message, status = 400) => { throw new ApiError(message, status); };

export function openBots(db) {
  db.exec('CREATE TABLE IF NOT EXISTS botkv (ws TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (ws, k))');
  const q = {
    get: db.prepare('SELECT v FROM botkv WHERE ws=? AND k=?'), put: db.prepare('INSERT INTO botkv(ws,k,v) VALUES(?,?,?) ON CONFLICT(ws,k) DO UPDATE SET v=excluded.v'),
    del: db.prepare('DELETE FROM botkv WHERE ws=? AND k=?'), keys: db.prepare("SELECT k FROM botkv WHERE ws=? AND substr(k,1,length(?))=?"), size: db.prepare('SELECT COALESCE(SUM(length(v)),0) AS n FROM botkv WHERE ws=?'), drop: db.prepare('DELETE FROM botkv WHERE ws=?')
  };
  // 한 연구실의 Bot 자료를 다룹니다.
  const of = ws => {
    const get = k => { const r = q.get.get(ws, k); return r ? JSON.parse(r.v) : undefined; };
    // 파일 · 그림이 서버를 채우지 못하게 연구실마다 총량을 둡니다.
    const put = (k, v) => { const s = JSON.stringify(v), old = q.get.get(ws, k)?.v.length || 0; if (Number(q.size.get(ws).n) - old + s.length > LIMITS.labBytes) refuse('이 연구실에 저장할 수 있는 Bot 자료의 양을 넘었습니다. 쓰지 않는 파일을 지워 주세요.', 413); q.put.run(ws, k, s); };
    const del = k => q.del.run(ws, k), keys = prefix => q.keys.all(ws, prefix, prefix).map(r => r.k);
    const K = { roster: w => 'roster|' + w, mem: (w, b) => 'mem|' + w + '|' + b, fmeta: (w, b) => 'fmeta|' + w + '|' + b, fdata: (w, b, id) => 'fdata|' + w + '|' + b + '|' + id, rt: w => 'rt|' + w, use: (w, b) => 'use|' + w + '|' + b, img: (w, b) => 'img|' + w + '|' + b };
    const self = {
      roster: who => cleanRoster(get(K.roster(who)) || EMPTY_ROSTER),
      saveRoster(who, value) { const r = cleanRoster(value); if (JSON.stringify(r).length > LIMITS.rosterBytes) refuse('설정이 너무 많습니다. 쓰지 않는 Bot이나 스킬을 지워 주세요.', 413); put(K.roster(who), r); self.sweep(who, id => !/^b_/.test(id) || r.bots.some(b => b.id === id)); return r; },

      memories: (who, bot) => get(K.mem(who, bot)) || [],
      addMemory(who, bot, value, by) {
        const t = clean(value, LIMITS.memoryText).replace(/\n+/g, ' '), list = self.memories(who, bot), same = list.find(m => m.text === t);
        if (!t) refuse('적을 내용이 없습니다.');
        if (same) return same;
        if (list.length >= LIMITS.memory) refuse('메모리는 ' + LIMITS.memory + '개까지 저장합니다. 쓰지 않는 것을 지워 주세요.');
        const m = { id: rid('m'), text: t, at: Date.now(), by };
        put(K.mem(who, bot), [...list, m]); return m;
      },
      editMemory(who, bot, id, value) { const t = clean(value, LIMITS.memoryText).replace(/\n+/g, ' '), list = self.memories(who, bot); if (!t) refuse('적을 내용이 없습니다.'); if (!list.some(m => m.id === id)) refuse('없는 메모리입니다.', 404); put(K.mem(who, bot), list.map(m => m.id === id ? { ...m, text: t } : m)); },
      dropMemory: (who, bot, id) => put(K.mem(who, bot), self.memories(who, bot).filter(m => m.id !== id)),

      files: (who, bot) => get(K.fmeta(who, bot)) || [],
      addFile(who, bot, name, value) {
        const n = clean(name, 80).replace(/[\\/]/g, '_').replace(/\n/g, ' ');
        if (!n || !FILE_TYPES.includes(n.split('.').pop().toLowerCase())) refuse('글자로 된 파일만 받습니다(' + FILE_TYPES.join(', ') + ').');
        if (typeof value !== 'string' || !value.trim()) refuse('빈 파일입니다.');
        if (value.length > LIMITS.fileChars) refuse('파일 하나는 ' + LIMITS.fileChars / 10000 + '만 자까지 받습니다.', 413);
        if (value.includes('\u0000')) refuse('글자로 된 파일이 아닙니다.');
        const list = self.files(who, bot), rest = list.filter(x => x.name !== n);
        if (rest.length >= LIMITS.files) refuse('파일은 Bot마다 ' + LIMITS.files + '개까지 넣습니다.');
        const f = { id: rid('f'), name: n, size: Buffer.byteLength(value), at: Date.now() };
        for (const old of list.filter(x => x.name === n)) del(K.fdata(who, bot, old.id));
        put(K.fdata(who, bot, f.id), value); put(K.fmeta(who, bot), [...rest, f]); return f;
      },
      readFile(who, bot, name) { const f = self.files(who, bot).find(x => x.name === name || x.id === name); return f ? get(K.fdata(who, bot, f.id)) : undefined; },
      dropFile(who, bot, id) { del(K.fdata(who, bot, id)); put(K.fmeta(who, bot), self.files(who, bot).filter(f => f.id !== id)); },

      routines: who => get(K.rt(who)) || [],
      putRoutines: (who, list) => put(K.rt(who), list),
      saveRoutine(who, bot, body, id) {
        const list = self.routines(who), prev = id ? list.find(r => r.id === id && r.bot === bot) : undefined;
        if (id && !prev) refuse('없는 정기 작업입니다.', 404);
        if (!id && list.length >= LIMITS.routines) refuse('정기 작업은 모든 Bot을 합해 ' + LIMITS.routines + '개까지 만듭니다.');
        const name = clean(body.name, LIMITS.name) || '정기 작업', prompt = clean(body.prompt, LIMITS.routineText), days = [...new Set((Array.isArray(body.days) ? body.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
        if (!prompt) refuse('보낼 말을 적어 주세요.');
        if (!validTime(body.time)) refuse('시각은 08:30처럼 적어 주세요.');
        if (!days.length) refuse('요일을 하나 이상 골라 주세요.');
        if (!validZone(body.tz)) refuse('시간대를 알 수 없습니다.');
        const r = { ...prev, id: prev?.id ?? rid('r'), bot, name, prompt, time: body.time, days, tz: body.tz, on: body.on !== false };
        r.nextAt = r.on ? nextRun(r, Date.now()) : undefined;
        self.putRoutines(who, prev ? list.map(x => x.id === r.id ? r : x) : [...list, r]); return r;
      },
      dropRoutine: (who, id) => self.putRoutines(who, self.routines(who).filter(r => r.id !== id)),

      countUse(who, bot, u) {
        const list = get(K.use(who, bot)) || [], day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }), cur = list.find(x => x.day === day) || { day, n: 0, in: 0, out: 0, act: 0 };
        put(K.use(who, bot), [...list.filter(x => x.day !== day), { day, n: cur.n + (u.n ?? 1), in: cur.in + (u.in || 0), out: cur.out + (u.out || 0), act: cur.act + (u.act || 0) }].slice(-30));
      },

      putImage(who, bot, buf) {
        if (buf.length > LIMITS.imageBytes) refuse('그림이 너무 큽니다.', 413);
        const type = buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG' ? 'image/png' : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? 'image/jpeg' : buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : '';
        if (!type) refuse('PNG, JPEG, WebP 그림만 받습니다.');
        put(K.img(who, bot), { type, data: buf.toString('base64') }); return Date.now();
      },
      getImage(who, bot) { const v = get(K.img(who, bot)); return v && { type: v.type, buf: Buffer.from(v.data, 'base64') }; },
      dropImage: (who, bot) => del(K.img(who, bot)),
      // 구성원의 아바타 그림(server/faces.mjs)
      putFace: (person, type, buf) => put('face|' + person, { type, data: buf.toString('base64') }),
      getFace(person) { const v = get('face|' + person); return v && { type: v.type, buf: Buffer.from(v.data, 'base64') }; },
      dropFace: person => del('face|' + person),

      published: () => get('pub') || [],
      publish(who, byName, bot, cfg, on) {
        const rest = self.published().filter(x => !(x.bot === bot.id && x.by === who));
        if (on && rest.length >= 40) refuse('이 연구실에 게시할 수 있는 Bot 수를 넘었습니다.');
        // 이름 · 직함 · 설명 · 지침 · 모습만 나눕니다. 메모리 · 파일 · 정기 작업 · 대화 · 올린 그림은 나누지 않습니다.
        const { image, ...look } = bot.look;
        put('pub', on ? [...rest, { id: rid('p'), bot: bot.id, by: who, byName, at: Date.now(), name: bot.name, title: bot.title, purpose: bot.purpose, instructions: cfg?.instructions, look }] : rest);
      },
      data: (who, bot) => ({ memory: self.memories(who, bot), files: self.files(who, bot), routines: self.routines(who).filter(r => r.bot === bot), usage: get(K.use(who, bot)) || [], published: self.published().some(x => x.bot === bot && x.by === who) }),
      // 지운 Bot의 자료를 모두 치웁니다.
      sweep(who, alive) {
        for (const p of ['mem', 'fmeta', 'fdata', 'use', 'img']) for (const k of keys(p + '|' + who + '|')) if (!alive(k.split('|')[2])) del(k);
        const rs = self.routines(who), keep = rs.filter(r => alive(r.bot));
        if (keep.length !== rs.length) self.putRoutines(who, keep);
        const pub = self.published(), left = pub.filter(x => x.by !== who || alive(x.bot));
        if (left.length !== pub.length) put('pub', left);
      }
    };
    return self;
  };
  return { of, drop: ws => q.drop.run(ws) };
}
