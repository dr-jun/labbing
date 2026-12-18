// 2026-12-10 시험: 미션 1 · 3 · 4를 Bot이 온톨로지에서 찾아 답합니다(그림의 숫자가 나온 실험 · 장비가 있는 방 · 교정 기한).
// 사용자 의견: "내 확인 지시에 따라 온톨로지에서 봇이 검색해서 알려주는 식 … 미션도 내가 찾는 게 아니고 봇이 찾아 주는 느낌".
import test from 'node:test';
import assert from 'node:assert/strict';
import { seedWorkspace } from '../server/seed.mjs';
import { routeByRules, reply } from '../server/chat.mjs';

const TODAY = '2026-11-12', by = (o, n) => o.entities.find(e => e.name === n);
const lab = () => { const w = seedWorkspace(); return { w, o: w.onto, me: w.members[0].id }; };
const ask = (w, me, q) => reply(w, me, { ...routeByRules(q, w.onto), router: 'rule' }, q, TODAY);

test('그림의 숫자를 짚어 물으면 그 값이 적힌 결과 하나를 실행까지 따라갑니다', () => {
  const { w, o, me } = lab(), q = 'TSLP 원고 Figure 2B의 41%는 어느 실험에서 나왔어?';
  assert.equal(routeByRules(q, o).intent, 'lineage');
  const m = ask(w, me, q), a = m.card.answer;
  assert.match(m.text, /41%는 R-1181\(2026-11-02\) 실험에서/);
  assert.match(a.lines[0], /^41%: A-0615 · MC903군 CD4\+ 41\.2%/);
  assert.ok(a.lines.some(l => /^실행: R-1181 · 2026-11-02 · 최민재/.test(l)));
  assert.equal(a.target, by(o, 'A-0615').id);
  assert.ok(!a.nodeIds.includes(by(o, 'A-0634').id), '같은 그림의 다른 결과는 따라가지 않습니다');
  // 숫자를 말하지 않으면 예전처럼 그림 전체의 출처입니다.
  assert.match(ask(w, me, 'TSLP 원고 Figure 2B 어떻게 나왔어?').card.answer.lines[0], /A-0615, A-0634/);
});

test('장비가 어디 있는지 물으면 방과 교정 상태를 답하고 지도로 이어 줍니다', () => {
  const { w, o, me } = lab(), q = 'Cytek Aurora 어디 있어?';
  assert.deepEqual(routeByRules(q, o), { intent: 'locate', target: by(o, 'Cytek Aurora').id });
  const m = ask(w, me, q);
  assert.equal(m.card.kind, 'locate'); assert.equal(m.speaker.id, 'check');
  assert.match(m.text, /유세포분석실\(B204\)에 있어요\. 그런데 교정 기한\(11월 10일\)이 2일 지났어요/);
  assert.equal(o.entities.find(e => e.id === m.card.room)?.name, '유세포분석실(B204)');
});

test('교정 기한을 물으면 말한 실행이 기한 안에 쟀는지 맞춰 봅니다(계획만 된 실행은 빼고)', () => {
  const { w, o, me } = lab();
  const m = ask(w, me, 'R-1181이랑 R-1181-2 잰 날 Cytek Aurora 교정 기한 안이었어?');
  assert.equal(m.card.kind, 'calib');
  assert.deepEqual(m.card.runs.map(r => [r.name, r.date, r.ok]), [['R-1181', '2026-11-02', true], ['R-1181-2', '2026-11-09', true]]);
  assert.match(m.text, /R-1181\(11월 2일\) · R-1181-2\(11월 9일\) 모두 기한 안에 쟀어요/);
  const all = ask(w, me, 'Cytek Aurora 교정 기한 언제야?');
  assert.ok(all.card.runs.length > 0 && all.card.runs.every(r => r.date <= TODAY), '앞으로 할 실행은 넣지 않습니다');
  // 2026-12-11: 교정 기한을 11/10으로 옮겨(이야기 날짜를 11월 앞쪽으로) 기한 뒤에 잰 실행은 없습니다.
  assert.match(all.text, /교정 기한은 11월 10일이에요\(오늘로 2일 지남\)\. .*모두 기한 안에 쟀어요/);
  // 장비를 말하지 않은 마감 질문은 예전처럼 마감 목록입니다.
  assert.equal(routeByRules('다가오는 마감 알려 줘', o).intent, 'deadlines');
});
