// 화면 파일은 누구나 읽을 수 있게 저장돼 있어야 합니다(소유자만 읽는 파일은 올린 뒤에 404가 납니다).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../public');
test('화면 파일은 모두 읽기 권한이 열려 있다', () => {
  const shut = readdirSync(root, { recursive: true }).filter((f) => !(statSync(path.join(root, f)).mode & 0o004));
  assert.deepEqual(shut, []);
});
