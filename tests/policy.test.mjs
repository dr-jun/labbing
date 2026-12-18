import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTION_POLICY } from '../server/policy.mjs';
import { ontologyAction } from '../server/ontology.mjs';
import { seedLab } from '../server/seed.mjs';

test('every ontology action is classified in the policy table, and unclassified ones are refused', () => {
  const src = ['ontology', 'relay', 'facility', 'notebook', 'daily'].map(f => readFileSync(new URL('../server/' + f + '.mjs', import.meta.url), 'utf8')).join('\n');
  const types = [...new Set([...src.matchAll(/type === '([a-z]+\.[a-z]+)'/g)].map(m => m[1]))];
  assert.ok(types.length >= 16);
  for (const t of types) assert.ok(ACTION_POLICY[t], '분류 누락: ' + t);
  for (const t of Object.keys(ACTION_POLICY)) assert.ok(types.includes(t), '구현 없는 분류: ' + t);
  for (const v of Object.values(ACTION_POLICY)) { assert.ok(['human', 'peer', 'owner', 'said'].includes(v.gate)); assert.ok(v.undo); }
  const w = seedLab();
  assert.throws(() => ontologyAction(w, w.members[0].id, 'entity.delete', { id: 'x' }, 'owner'), /분류되지 않은/);
});
