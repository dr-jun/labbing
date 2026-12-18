// 0.15.0 시험: 연결 그래프의 방향 배치. 들어오는 묶음은 왼쪽, 나가는 묶음은 오른쪽이고, 모든 선은 왼쪽 열에서 바로 오른쪽 열로 갑니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { seedLab } from '../server/seed.mjs';
import { view } from '../shared/graph.mjs';
import { dossier } from '../shared/dossier.mjs';
import { flowLayout, FLOW } from '../shared/flow.mjs';

const w = seedLab(), g = view(w.onto);
const secsOf = name => dossier(w.onto, g.nodes.find(n => n.name === name || n.name.startsWith(name + ' ')).id, g, 200).sections;
const idx = (secs, label) => secs.findIndex(s => s.label === label);
// 어느 배치든 지켜야 하는 것: 선은 왼쪽 열 → 바로 오른쪽 열, 같은 열의 상자끼리 겹치지 않음, 가운데 객체와도 겹치지 않음
function sound(lay) {
  for (const l of lay.links) assert.equal(l.to.col - l.from.col, 1, '선은 왼쪽 열에서 바로 오른쪽 열로 갑니다');
  for (const l of lay.links) { const [, x1] = l.d.match(/^M([\d.-]+),/), xs = [...l.d.matchAll(/H([\d.-]+)/g)].map(m => +m[1]); assert.ok(xs.every(x => x >= +x1), '선이 왼쪽으로 되돌아가지 않습니다'); }
  for (const l of lay.links) for (const h of l.heads) assert.match(h, /l-7,-4 v8z$/, '화살표는 모두 오른쪽을 향합니다');
  const byCol = new Map();
  for (const b of lay.shown) { if (!byCol.has(b.col)) byCol.set(b.col, []); byCol.get(b.col).push([b.y, b.y + b.h, b.s.label]); }
  byCol.set(0, [...(byCol.get(0) || []), [lay.root.y - FLOW.RH / 2, lay.root.y + FLOW.RH / 2, '가운데 객체']]);
  for (const list of byCol.values()) { list.sort((a, b) => a[0] - b[0]); for (let k = 1; k < list.length; k++) assert.ok(list[k][0] >= list[k - 1][1] - 0.01, list[k - 1][2] + ' · ' + list[k][2] + ' 겹침'); }
  assert.ok(lay.shown.every(b => b.y >= -0.01 && b.y + b.h <= lay.H + 0.01 && b.x >= 0 && b.x + FLOW.BW <= lay.W + 0.01));
}

test('들어오는 묶음은 왼쪽, 나가는 묶음은 오른쪽: 사람처럼 한쪽으로 몰려도 한 화면에 들어옵니다', () => {
  const secs = secsOf('박지민'), lay = flowLayout(secs);
  sound(lay);
  assert.deepEqual([lay.left, lay.right], [14, 3]);
  for (const b of lay.shown) assert.equal(b.col, b.s.rel.out ? 1 : -1, b.s.label);
  assert.deepEqual(lay.shown.filter(b => b.col === 1).map(b => b.s.label), ['지도하는 사람', '참여 과제', '접근 권한이 있는 서버']);
  // 왼쪽이 열 가지를 넘으면 촘촘한 줄로 놓습니다. 열네 가지가 480px 안에 들어옵니다(1440×900에서 그래프 칸은 약 590px).
  assert.ok(lay.shown.filter(b => b.col === -1).every(b => b.slim && b.h === FLOW.SLIM)); assert.ok(lay.shown.filter(b => b.col === 1).every(b => !b.slim));
  assert.ok(lay.H <= 480, '높이 ' + lay.H);
  assert.equal(lay.W, 3 * FLOW.BW + 2 * FLOW.GX);
  // 가운데 객체는 긴 쪽의 한가운데에 있고, 짧은 쪽은 그 높이에 맞춰 놓입니다.
  const mid = list => (Math.min(...list.map(b => b.y)) + Math.max(...list.map(b => b.y + b.h))) / 2;
  assert.ok(Math.abs(lay.root.y - lay.H / 2) < 1); assert.ok(Math.abs(mid(lay.shown.filter(b => b.col === 1)) - lay.root.y) < 1);
  // 가장 많이 몰린 사람(들어오는 묶음 17)도 600px 안쪽입니다.
  const most = flowLayout(secsOf('오세린'));
  sound(most); assert.deepEqual([most.left, most.right], [17, 3]); assert.ok(most.H <= 580, '높이 ' + most.H);
  // 과제: 들어오는 묶음 9 · 나가는 묶음 4, 보통 줄로 한 화면
  const p = flowLayout(secsOf('P-01'));
  sound(p); assert.deepEqual([p.left, p.right], [9, 4]); assert.ok(p.shown.every(b => !b.slim)); assert.ok(p.H <= 460);
});

test('가지를 펼쳐도 같은 원칙: 열은 앞 묶음의 열 ± 1이고, 안쪽으로 되돌아오는 묶음은 빈자리로 비켜 놓습니다', () => {
  const secs = secsOf('TSLP 원고 Figure 2B'), at = l => idx(secs, l);
  // 분석 결과(←) → 데이터(←) → 실행(←)을 차례로 펼칩니다. 실행에서 나가는 것(수행한 사람 · 시료 · 시약 로트)은 실행의 오른쪽 열, 곧 데이터와 같은 열입니다.
  const open = new Set([at('분석 결과'), at('데이터'), at('실행')]), lay = flowLayout(secs, open);
  sound(lay);
  const col = l => lay.boxes[at(l)].col;
  assert.deepEqual(['분석 결과', '데이터', '실행', '과제', '수행한 사람', '시료', '시약 로트', '코드 버전', '들어가는 논문'].map(col), [-1, -2, -3, -4, -2, -2, -2, 0, 1]);
  // 선의 방향이 실제 관계와 같습니다: 실행 → 수행한 사람, 과제 → 실행, 실행 → 데이터 → 분석 결과 → (가운데 객체)
  const link = l => lay.links.find(x => x.box.i === at(l)), name = b => b.root ? '가운데' : b.s.label;
  assert.deepEqual(['수행한 사람', '과제', '실행', '데이터', '분석 결과', '코드 버전', '들어가는 논문'].map(l => name(link(l).from) + ' → ' + name(link(l).to)),
    ['실행 → 수행한 사람', '과제 → 실행', '실행 → 데이터', '데이터 → 분석 결과', '분석 결과 → 가운데', '분석 결과 → 코드 버전', '가운데 → 들어가는 논문']);
  // 닫힌 가지의 아래 묶음은 보이지 않습니다.
  assert.ok(!lay.shown.some(b => b.s.label === '대상(동물 · 공여자 · 배치)'));
  // 시료까지 펼치면 대상은 시료의 오른쪽(−1열)에, 그 계통은 다시 오른쪽(0열, 가운데 객체와 같은 열)에 놓입니다. 그래도 겹치지 않습니다.
  const deep = flowLayout(secs, new Set([...open, at('시료'), at('대상(동물 · 공여자 · 배치)')]));
  sound(deep);
  assert.deepEqual(['시료', '대상(동물 · 공여자 · 배치)', '계통 · 세포주'].map(l => deep.boxes[at(l)].col), [-2, -1, 0]);
  // 시약 로트: 쓴 실행(←)에서 나가는 쓴 사람 · 나온 데이터는 가운데 열에, 나온 그림은 오른쪽 열에 놓입니다.
  const lot = secsOf('Collagenase IV lot C4-2291'), lo = l => idx(lot, l), ll = flowLayout(lot, new Set([lo('쓴 실행'), lo('나온 데이터')]));
  sound(ll);
  assert.deepEqual(['시약', '쓴 실행', '쓴 과제', '쓴 사람', '나온 데이터', '나온 그림'].map(l => ll.boxes[lo(l)].col), [1, -1, -2, 0, 0, 1]);
});

test('어느 객체를 열어도, 무엇을 펼쳐도 방향과 겹침의 원칙이 지켜집니다', () => {
  // 종류마다 묶음이 가장 많은 객체 하나씩을 골라, 닫힌 모습과 가지를 모두 펼친 모습을 봅니다.
  const pick = new Map();
  for (const n of g.nodes) { const d = dossier(w.onto, n.id, g, 3); if (d && (!pick.has(n.type) || d.sections.length > pick.get(n.type).n)) pick.set(n.type, { id: n.id, n: d.sections.length }); }
  let seen = 0;
  for (const { id } of pick.values()) {
    const secs = dossier(w.onto, id, g, 200).sections;
    if (!secs.length) continue;
    const closed = flowLayout(secs);
    sound(closed); assert.equal(closed.shown.length, secs.filter(s => s.parent < 0).length);
    assert.ok(closed.shown.every(b => b.col === (b.s.rel.out ? 1 : -1)));
    sound(flowLayout(secs, new Set(secs.map((_, i) => i)), new Set([0])));
    seen++;
  }
  assert.ok(seen >= 70, '본 종류 ' + seen);
});
