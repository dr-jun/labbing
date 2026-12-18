// 연구실 작업공간 저장소입니다. 작업공간은 두 덩어리로 나눠 gzip으로 눌러 저장합니다(고침 15).
//   기록(온톨로지, 예시 연구실은 약 18 MB): 내용의 꼬리표(sha1)로 ontos 표에 한 번만 둡니다. 같은 기록을 쓰는 연구실은 한 줄을 함께 씁니다.
//   나머지(대화 · 권한 · 배치 · 감사 기록, 수십 KB): 연구실마다 workspaces 표에 둡니다.
// 대화처럼 기록을 바꾸지 않는 일은 작은 덩어리만 다시 씁니다. 전에는 말 한마디마다 18 MB를 풀고 다시 눌렀습니다.
// 목록 · 권한 확인처럼 자주 쓰는 정보는 요약 열(meta)에 따로 두어, 그때마다 큰 덩어리를 풀지 않습니다.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { seedWorkspace } from './seed.mjs';
import { ApiError } from './domain.mjs';
import { openBots } from './bots.mjs';
import { settle } from '../shared/memo.mjs';

// 시험에서만: 읽은 것을 얼려, 읽는 길이 연구실을 고치지 않는지 봅니다(LABBING_FREEZE=1).
const freeze = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); for (const v of Object.values(x)) freeze(v); } return x; };
const guard = process.env.LABBING_FREEZE === '1' ? freeze : x => x;

// 굳은 온톨로지: 저장된 것과 같고 더는 고치지 않습니다. 꼬리표와 글자를 함께 들고 있습니다.
const known = new WeakMap(), sha = text => createHash('sha1').update(text).digest('hex');
const harden = (onto, text = JSON.stringify(onto), hash = sha(text)) => { known.set(onto, { hash, text }); settle(guard(onto)); return onto; };
// 온톨로지가 그대로인지 아는 꼬리표(0.19.0). 화면이 같은 것을 이미 가지고 있으면 답에서 온톨로지(8 MB 남짓)를 빼고 보냅니다.
export const ontoTag = onto => (known.get(onto)?.hash || sha(JSON.stringify(onto))).slice(0, 16);

const pack = x => gzipSync(typeof x === 'string' ? x : JSON.stringify(x), { level: 1 });
// 이전 판이 글자로 저장한 작업공간도 그대로 읽습니다.
const unpack = state => JSON.parse(typeof state === 'string' ? state : gunzipSync(state).toString());
const metaOf = w => JSON.stringify({ kind: w.kind, demo: !!w.demo, blank: !!w.blank, hasEvidence: !!w.evidence?.projects?.length, users: (w.access || []).map(a => a.userId) });

export function openStore(dataDir, seed = true) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  mkdirSync(path.join(dataDir, 'uploads'), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataDir, 'flylabs.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, state BLOB NOT NULL, revision INTEGER NOT NULL DEFAULT 0, meta TEXT); CREATE TABLE IF NOT EXISTS ontos (hash TEXT PRIMARY KEY, data BLOB NOT NULL);');
  const cols = db.prepare('PRAGMA table_info(workspaces)').all().map(c => c.name);
  if (!cols.includes('meta')) db.exec('ALTER TABLE workspaces ADD COLUMN meta TEXT');
  if (!cols.includes('onto')) db.exec('ALTER TABLE workspaces ADD COLUMN onto TEXT');
  for (const r of db.prepare('SELECT id,state FROM workspaces WHERE meta IS NULL').all()) db.prepare('UPDATE workspaces SET meta=? WHERE id=?').run(metaOf(unpack(r.state)), r.id);

  // ── 기록(온톨로지) ── 풀어 놓은 것을 몇 개만 들고 있습니다. 하나가 60 MB 남짓입니다.
  const ontos = new Map(), KEEP_ONTO = 6;
  const hold = onto => { const { hash } = known.get(onto); ontos.delete(hash); ontos.set(hash, onto); while (ontos.size > KEEP_ONTO) ontos.delete(ontos.keys().next().value); return onto; };
  const settleOnto = onto => known.has(onto) ? onto : harden(onto);
  const readOnto = hash => {
    const hit = ontos.get(hash); if (hit) return hold(hit);
    const row = db.prepare('SELECT data FROM ontos WHERE hash=?').get(hash);
    if (!row) throw new ApiError('연구실 기록을 찾을 수 없습니다.', 500);
    const text = gunzipSync(row.data).toString(); return hold(harden(JSON.parse(text), text, hash));
  };
  const writeOnto = onto => { const { hash, text } = known.get(settleOnto(onto)); if (!db.prepare('SELECT 1 FROM ontos WHERE hash=?').get(hash)) db.prepare('INSERT INTO ontos VALUES(?,?)').run(hash, pack(text)); hold(onto); return hash; };
  const dropOnto = hash => { if (hash && !db.prepare('SELECT 1 FROM workspaces WHERE onto=? LIMIT 1').get(hash)) db.prepare('DELETE FROM ontos WHERE hash=?').run(hash); };

  const insert = w => { const { onto, ...rest } = w, hash = onto ? writeOnto(onto) : null; return db.prepare('INSERT INTO workspaces(id,name,state,revision,meta,onto) VALUES(?,?,?,0,?,?)').run(w.id, w.name, pack(rest), metaOf(w), hash); };
  if (seed && Number(db.prepare('SELECT COUNT(*) AS n FROM workspaces').get().n) === 0) { insert(seedWorkspace()); }

  // ── 나머지 ── 읽는 쪽은 고치지 않고, 바꾸는 쪽(update)은 늘 새로 풀어 고친 뒤 통째로 바꿔 넣습니다.
  const cache = new Map(), KEEP = 60;
  const keep = (id, x) => { cache.delete(id); cache.set(id, x); while (cache.size > KEEP) cache.delete(cache.keys().next().value); return x; };
  const row = id => { const r = db.prepare('SELECT state,revision,onto FROM workspaces WHERE id=?').get(id); if (!r) { cache.delete(id); throw new ApiError('연구실 공간을 찾을 수 없습니다.', 404); } return r; };
  // 이전 판이 저장한 것(기록까지 한 덩어리)은 처음 읽을 때 나눕니다.
  const split = r => { const rest = unpack(r.state); if (r.onto) return { rest, hash: r.onto }; const { onto, ...left } = rest; return { rest: left, hash: null, onto: onto ? harden(onto) : undefined }; };
  const load = id => {
    const now = db.prepare('SELECT revision FROM workspaces WHERE id=?').get(id), hit = cache.get(id);
    if (now && hit?.revision === now.revision) { keep(id, hit); return { ...hit.rest, revision: hit.revision, onto: hit.hash ? readOnto(hit.hash) : hit.onto }; }
    const r = row(id), s = split(r); keep(id, { rest: guard(s.rest), revision: r.revision, hash: s.hash, onto: s.onto });
    return { ...s.rest, revision: r.revision, onto: s.hash ? readOnto(s.hash) : s.onto };
  };
  const list = () => db.prepare('SELECT id,name,meta FROM workspaces ORDER BY rowid').all().map(r => ({ id: r.id, name: r.name, ...JSON.parse(r.meta) }));
  const bots = openBots(db);
  return {
    db, load, insert, list, bots, settleOnto,
    // 체험 자리 수(예시 연구실 사본). 빈 연구실은 작아서 자리로 세지 않습니다(사람마다 하나).
    count: () => list().filter(x => !x.blank).length,
    remove: id => { const hash = db.prepare('SELECT onto FROM workspaces WHERE id=?').get(id)?.onto; cache.delete(id); bots.drop(id); const r = db.prepare('DELETE FROM workspaces WHERE id=?').run(id); dropOnto(hash); return r; },
    // light: 기록(온톨로지)을 고치지 않는 일(대화 · 사람 고르기 · 전하기 · 근무 상태). 사본을 만들지 않고 얼려 둔 기록을 그대로 보여 줍니다.
    // 그런데도 고치려 하면 얼려 둔 것이라 멈추고, 처음부터 사본으로 다시 합니다(fn은 다시 불러도 되는 것이어야 합니다).
    light(id, fn) {
      try { return this.update(id, fn, true); }
      catch (e) { if (!(e instanceof TypeError)) throw e; console.warn('기록을 고치는 일이라 사본으로 다시 합니다:', e.message); return this.update(id, fn); }
    },
    update(id, fn, light = false) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const r = row(id), s = split(r), was = s.hash ? readOnto(s.hash) : s.onto, text = was && known.get(was).text;
        // 고치는 쪽에는 자기 사본을 줍니다. 다 고친 뒤 기록이 그대로면 사본은 버리고 전의 것을 씁니다.
        const w = { ...s.rest, revision: r.revision, onto: light ? was && freeze(was) : was && JSON.parse(text) }, result = fn(w);
        w.revision++;
        const { onto, ...rest } = w, after = onto && (onto === was ? text : JSON.stringify(onto)); let hash = s.hash;
        if (onto && after === text) { w.onto = was; hash ||= writeOnto(was); }
        else if (onto) { harden(onto, after); hash = writeOnto(onto); }
        const body = JSON.stringify(rest);
        db.prepare('UPDATE workspaces SET name=?,state=?,revision=?,meta=?,onto=? WHERE id=?').run(w.name, pack(body), w.revision, metaOf(w), hash, id);
        if (s.hash && s.hash !== hash) dropOnto(s.hash);
        db.exec('COMMIT');
        // 들고 있는 것은 돌려주는 것과 나눕니다(받은 쪽이 한 겹 고쳐도 다음 읽기에 섞이지 않게).
        keep(id, { rest: guard(JSON.parse(body)), revision: w.revision, hash }); return { workspace: { ...w }, result };
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    close: () => db.close(),
  };
}
