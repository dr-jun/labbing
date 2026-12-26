// 2026-12-22 시험: 프로젝트별 기간 · 단계 · 담당자 · 마감 임박 확인 · 기간 재설정 · 권한 · 대화 처리
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.mjs';
import { duePhases, spanLabel, addDays, addMonths } from '../shared/phases.mjs';

async function startTestApp() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-phases-'));
  const app = createApp({ dataDir: dir, seed: true, ai: {} });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port + '/api';
  const req = async (method, p, body, cookie) => {
    const res = await fetch(base + p, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const set = res.headers.get('set-cookie')?.split(';')[0] || cookie;
    return { status: res.status, data: await res.json(), cookie: set };
  };
  const close = async () => { await new Promise(r => app.server.close(r)); app.store.close(); await rm(dir, { recursive: true, force: true }); };
  return { req, close };
}

test('shared/phases 날짜 계산과 마감 임박 필터', () => {
  assert.equal(addDays('2026-11-15', 14), '2026-11-29');
  assert.equal(addMonths('2026-11-30', 1), '2026-12-30');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(spanLabel('2026-10-15', '2026-11-15'), '약 1개월');
  assert.equal(spanLabel('2026-09-01', '2026-12-01'), '약 3개월');
  const due = duePhases([
    { id: '1', status: '완료', end: '2026-11-10' },
    { id: '2', status: '진행 중', end: '2026-11-10' },
    { id: '3', status: '진행 중', end: '2026-11-15' },
    { id: '4', status: '예정', end: '2026-12-20' }
  ], '2026-11-12');
  assert.deepEqual(due.map(x => [x.id, x.left]), [['2', -2], ['3', 3]]);
});

test('예시 연구실에 프로젝트 단계가 포함되고, 추가 · 기간 연장 · 완료 · 삭제 및 권한 검사가 동작합니다', async () => {
  const { req, close } = await startTestApp();
  try {
    const g = await req('POST', '/auth/guest', {});
    const cookie = g.cookie;
    const wid = (await req('GET', '/workspaces', null, cookie)).data[0].id;
    const peek = (await req('GET', '/workspaces/' + wid, null, cookie)).data;
    const pi = peek.personas.find(p => p.class === '교수');
    const intern = peek.personas.find(p => p.class === '연구인턴');
    const ws = (await req('POST', '/workspaces/' + wid + '/persona', { personId: pi.id }, cookie)).data;

    assert.ok(Array.isArray(ws.phases) && ws.phases.length >= 8, '예시 프로젝트 단계가 시드되어 있어야 합니다');
    const due = duePhases(ws.phases, ws.today);
    assert.ok(due.length >= 2, '마감 임박·지난 단계가 기본으로 2건 이상 있어야 합니다');

    const p07 = ws.onto.entities.find(e => e.type === 'project' && e.name.startsWith('P-07'));
    const minjae = ws.onto.entities.find(e => e.type === 'person' && e.name === '최민재');

    // 단계 추가
    const added = await req('POST', '/workspaces/' + wid + '/actions', {
      type: 'phase.add',
      payload: { projectId: p07.id, title: '세포주 교차 검증', start: '2026-11-12', end: '2027-01-12', ownerId: minjae.id, status: '진행 중', note: '독립 배치 2회 반복' }
    }, cookie);
    assert.equal(added.status, 200);
    const created = added.data.workspace.phases.find(x => x.id === added.data.result);
    assert.equal(created.title, '세포주 교차 검증');
    assert.equal(created.ownerName, '최민재');

    // 기간 +2주 연장 및 이력 기록
    const ext = await req('POST', '/workspaces/' + wid + '/actions', {
      type: 'phase.update',
      payload: { id: created.id, extendDays: 14 }
    }, cookie);
    assert.equal(ext.status, 200);
    const afterExt = ext.data.workspace.phases.find(x => x.id === created.id);
    assert.equal(afterExt.end, '2027-01-26');
    assert.equal(afterExt.history.length, 1);

    // 완료 처리
    const done = await req('POST', '/workspaces/' + wid + '/actions', {
      type: 'phase.update',
      payload: { id: created.id, status: '완료' }
    }, cookie);
    assert.equal(done.status, 200);
    assert.equal(done.data.workspace.phases.find(x => x.id === created.id).status, '완료');

    // 삭제
    const del = await req('POST', '/workspaces/' + wid + '/actions', {
      type: 'phase.delete',
      payload: { id: created.id }
    }, cookie);
    assert.equal(del.status, 200);
    assert.equal(del.data.workspace.phases.find(x => x.id === created.id), undefined);

    // 권한 검사: 연구인턴은 단계 수정 불가(403)
    await req('POST', '/workspaces/' + wid + '/persona', { personId: intern.id }, cookie);
    const denied = await req('POST', '/workspaces/' + wid + '/actions', {
      type: 'phase.add',
      payload: { projectId: p07.id, title: '권한 테스트', start: '2026-11-12', end: '2026-12-12' }
    }, cookie);
    assert.equal(denied.status, 403);
  } finally {
    await close();
  }
});

test('Bot 대화로 프로젝트 단계 조회 · 추가 · 기간 연장 · 완료 처리가 됩니다', async () => {
  const { req, close } = await startTestApp();
  try {
    const g = await req('POST', '/auth/guest', {});
    const cookie = g.cookie;
    const wid = (await req('GET', '/workspaces', null, cookie)).data[0].id;
    const peek = (await req('GET', '/workspaces/' + wid, null, cookie)).data;
    const pi = peek.personas.find(p => p.class === '교수');
    await req('POST', '/workspaces/' + wid + '/persona', { personId: pi.id }, cookie);

    // 조회
    const q1 = await req('POST', '/workspaces/' + wid + '/chat', { message: '마감 다가오는 단계 알려 줘' }, cookie);
    assert.equal(q1.status, 200);
    assert.match(q1.data.chat.at(-1).text, /마감이 다가오거나 지난 단계/);

    // 추가
    const q2 = await req('POST', '/workspaces/' + wid + '/chat', { message: "P-07 과제 '세포주 안정성 검증' 단계 11월~1월, 담당 최민재로 잡아 줘" }, cookie);
    assert.equal(q2.status, 200);
    const ph = q2.data.phases.find(x => x.title === '세포주 안정성 검증');
    assert.ok(ph, '대화로 추가된 단계가 phases에 저장되어야 합니다');
    assert.equal(ph.start, '2026-11-01');
    assert.equal(ph.end, '2027-01-31');
    assert.equal(ph.ownerName, '최민재');

    // 연장
    const q3 = await req('POST', '/workspaces/' + wid + '/chat', { message: '세포주 안정성 검증 단계 2주 연장해 줘' }, cookie);
    assert.equal(q3.status, 200);
    assert.equal(q3.data.phases.find(x => x.id === ph.id).end, '2027-02-14');

    // 완료
    const q4 = await req('POST', '/workspaces/' + wid + '/chat', { message: '세포주 안정성 검증 단계 완료 처리해 줘' }, cookie);
    assert.equal(q4.status, 200);
    assert.equal(q4.data.phases.find(x => x.id === ph.id).status, '완료');
  } finally {
    await close();
  }
});
