// 고침 15: 기록(온톨로지)과 나머지를 나눠 저장합니다. 나누기 전과 같은 것이 읽히는지, 사본끼리 섞이지 않는지, 이전 판 자료도 열리는지 봅니다.
import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { gunzipSync, gzipSync } from 'node:zlib';
import { openStore, ontoTag } from '../server/store.mjs'; import { seedLab, uid } from '../server/seed.mjs'; import { splice, ontoPart } from '../server/index.mjs'; import { view, stats, findIssues } from '../shared/graph.mjs';
const box = fn => { const dir = mkdtempSync(path.join(tmpdir(), 'labbing-store-')); let s = openStore(dir, false); const again = () => { s.close(); return s = openStore(dir, false); }; try { return fn(s, again); } finally { s.close(); rmSync(dir, { recursive: true, force: true }); } };
const base = seedLab(), J = x => JSON.stringify(x);
const copy = (s, at) => { const { onto, ...rest } = base, w = { ...structuredClone(rest), id: uid(), onto: s.settleOnto(onto), access: [] }; s.insert(w); return w.id; };

test('연구실 둘이 같은 기록을 함께 쓰고, 한쪽이 고치면 그쪽만 바뀐다', () => box((s, again) => {
  const a = copy(s), b = copy(s), n = () => Number(s.db.prepare('SELECT COUNT(*) n FROM ontos').get().n);
  assert.equal(n(), 1); assert.equal(ontoTag(s.load(a).onto), ontoTag(s.load(b).onto)); assert.equal(J(s.load(a).onto), J(base.onto));
  s.update(a, w => { w.chats = { me: [{ text: '안녕' }] }; }); assert.equal(n(), 1); assert.equal(s.load(a).onto, s.load(b).onto); assert.equal(s.load(a).chats.me.length, 1); assert.equal(s.load(b).chats, undefined);
  const r = s.update(a, w => { w.onto.entities[0].name = '바꾼 이름'; return 7; }); assert.equal(r.result, 7); assert.equal(n(), 2);
  assert.equal(s.load(a).onto.entities[0].name, '바꾼 이름'); assert.equal(s.load(b).onto.entities[0].name, base.onto.entities[0].name); assert.notEqual(ontoTag(s.load(a).onto), ontoTag(s.load(b).onto));
  s = again(); assert.equal(s.load(a).onto.entities[0].name, '바꾼 이름'); assert.equal(s.load(a).revision, 2); assert.equal(s.load(b).onto.entities[0].name, base.onto.entities[0].name);
  s.remove(a); assert.equal(Number(s.db.prepare('SELECT COUNT(*) n FROM ontos').get().n), 1); s.remove(b); assert.equal(Number(s.db.prepare('SELECT COUNT(*) n FROM ontos').get().n), 0);
}));

test('고치다 멈추면 아무것도 바뀌지 않는다', () => box(s => {
  const a = copy(s), before = J(s.load(a)); assert.throws(() => s.update(a, w => { w.onto.entities.length = 3; w.name = '틀림'; throw new Error('멈춤'); }), /멈춤/); assert.equal(J(s.load(a)), before);
}));

test('고친 뒤에는 셈도 새로 한다(기억해 둔 것을 쓰지 않는다)', () => box(s => {
  const a = copy(s), o = s.load(a).onto, v = view(o), k = stats(o).entities; assert.equal(view(o), v);
  s.update(a, w => { const e = w.onto.entities.find(x => x.type === 'run' && x.status === 'confirmed'); const n = view(w.onto).nodes.length; e.status = 'rejected'; assert.equal(view(w.onto).nodes.length, n - 1); });
  assert.equal(stats(s.load(a).onto).entities, k - 1); assert.equal(stats(o).entities, k); assert.ok(Array.isArray(findIssues(s.load(a).onto, '2026-11-12')));
}));

test('기록까지 한 덩어리로 저장한 이전 판 자료도 열리고, 고치면 나눠 저장한다', () => box((s, again) => {
  const a = copy(s); s.db.prepare('UPDATE workspaces SET state=?, onto=NULL WHERE id=?').run(gzipSync(J({ ...base, id: a })), a); s = again();
  assert.equal(J(s.load(a).onto), J(base.onto)); assert.equal(s.load(a).name, base.name); s.update(a, w => { w.name = '새 이름'; }); s = again();
  assert.ok(s.db.prepare('SELECT onto FROM workspaces WHERE id=?').get(a).onto); assert.equal(s.load(a).name, '새 이름'); assert.equal(J(s.load(a).onto), J(base.onto));
}));

test('이어 붙인 gzip은 한 덩어리로 누른 것과 같게 풀린다', () => {
  const part = ontoPart(base.onto), text = J({ workspace: { name: '“따옴표” \\ 한글', onto: '@@onto@@', more: ['끝'] } }), out = JSON.parse(gunzipSync(splice(text, part)).toString());
  assert.equal(out.workspace.name, '“따옴표” \\ 한글'); assert.equal(out.workspace.onto.entities.length, base.onto.entities.length); assert.deepEqual(out.workspace.more, ['끝']);
});
