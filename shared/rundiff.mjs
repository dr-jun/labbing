// 0.24.0 뒤 고침 9: 두 실험(실행)의 조건 견주기입니다. "R-1181이랑 R-1181-2 비교해 줘"처럼 실행 · 데이터 · 결과를 둘 말하면,
// 시료 · 절차 · 시약 로트 · 장비 · 분석 코드를 맞춰 보고 다른 것과 같은 것을 나눠 보여 줍니다.
// AI는 쓰지 않습니다. 기록에 적힌 것만 견주고, 한쪽에만 적힌 것은 따로 알립니다(원인을 단정하지 않습니다).
import { view } from './graph.mjs';
import { josa } from './text.mjs';

const DIFFISH = /비교|차이|견주|견줘|대조|맞춰\s*(보|봐)|달라|다른\s*(점|게|것|조건|부분|시약)|다른지|같은지/;
const uniq = list => [...new Map(list.filter(Boolean).map(x => [x.id, x])).values()];

// 실행 · 데이터 · 결과를 실행으로 바꿉니다.
export function runOf(g, e) {
  if (!e) return null;
  if (e.type === 'run') return e;
  if (e.type === 'dataset') return g.byId.get(g.inn(e.id).find(x => x.type === 'generates')?.from) || null;
  if (e.type === 'result') return runOf(g, g.byId.get(g.inn(e.id).find(x => x.type === 'analyzed_into')?.from));
  return null;
}
// 말이 두 실행을 견주라는 뜻이면 그 둘의 번호를 줍니다.
export function asksRunDiff(message, g, mentioned) {
  if (!DIFFISH.test(message)) return null;
  const runs = uniq(mentioned.filter(n => ['run', 'dataset', 'result'].includes(n.type)).map(n => runOf(g, n)));
  return runs.length === 2 ? runs.map(r => r.id) : null;
}

const facts = (g, run) => {
  const outs = t => g.out(run.id).filter(e => e.type === t).map(e => g.byId.get(e.to)).filter(Boolean), uses = outs('uses');
  const parent = (x, t) => g.byId.get(g.out(x.id).find(e => e.type === t)?.to);
  const data = outs('generates'), results = uniq(data.flatMap(d => g.out(d.id).filter(e => e.type === 'analyzed_into').map(e => g.byId.get(e.to))));
  const people = outs('performed_by'), equips = uses.filter(x => ['equipment', 'microscope'].includes(x.type));
  // 같은 종류끼리 맞춥니다: 시약은 시약마다, 절차는 프로토콜마다.
  const rows = [
    ...outs('processes').map(s => ({ key: '시료', kind: '시료', x: s })),
    ...uses.filter(x => x.type === 'protocol_version').map(v => ({ key: 'p:' + (parent(v, 'version_of')?.id || v.id), kind: '절차', x: v })),
    ...uses.filter(x => x.type === 'lot').map(l => ({ key: 'l:' + (parent(l, 'lot_of')?.id || l.id), kind: (parent(l, 'lot_of')?.name || '시약') + (parent(l, 'lot_of')?.attrs?.class === '항체' ? ' 항체' : '') + ' Lot', x: l })),
    ...equips.map(e => ({ key: '장비', kind: '장비', x: e })),
    ...results.flatMap(r => g.out(r.id).filter(e => e.type === 'reproduced_by').map(e => ({ key: '분석 코드', kind: '분석 코드', x: g.byId.get(e.to) })))
  ];
  return { rows, results, data, people, equips };
};
const lotNo = n => n.split(' lot ')[1] || n;

// 실제 연구실에서 기록만으로는 단정할 수 없는 현장 변수(과장하지 않고 함께 확인하게 안내합니다).
export const UNRECORDED_FACTORS = [
  '해동 뒤 세포 생존율 · 계대 상태',
  '배양 조건 · 염색 시간 · 온도 편차',
  '작업자 피펫팅 · 유세포 게이팅 기준'
];

export function compareRuns(o, ids) {
  const g = view(o), runs = ids.map(id => g.byId.get(id)).filter(Boolean).sort((a, b) => String(a.attrs?.date || '').localeCompare(String(b.attrs?.date || '')));
  if (runs.length !== 2) return null;
  const [a, b] = runs, A = facts(g, a), B = facts(g, b), keys = [...new Set([...A.rows, ...B.rows].map(r => r.key))];
  const same = [], diff = [], only = [], checks = [];
  const sameSample = A.rows.some(r => r.key === '시료' && B.rows.some(q => q.key === '시료' && q.x.id === r.x.id));
  for (const k of keys) {
    const x = A.rows.filter(r => r.key === k), y = B.rows.filter(r => r.key === k), kind = (x[0] || y[0]).kind;
    const xs = x.map(r => r.x.name).sort(), ys = y.map(r => r.x.name).sort();
    const refIds = uniq([...x.map(r => r.x), ...y.map(r => r.x)]).map(r => r.id);
    if (!xs.length || !ys.length) {
      const side = xs.length ? a.name : b.name, vals = (xs.length ? xs : ys).join(', ');
      only.push([side, vals]);
      checks.push({ label: kind, state: 'only', value: side + '에만 기록: ' + vals + (sameSample ? ' (같은 시료라 생략된 단계)' : ''), refIds });
    } else if (xs.join('|') === ys.join('|')) {
      same.push(xs.join(', '));
      checks.push({ label: kind, state: 'same', value: xs.join(', '), refIds });
    } else {
      const val = xs.map(lotNo).join(', ') + ' → ' + ys.map(lotNo).join(', ');
      diff.push(kind + ': ' + val);
      checks.push({ label: kind, state: 'diff', value: val, refIds });
    }
  }
  // 수행자(담당자) 비교
  const pa = A.people.map(x => x.name).sort(), pb = B.people.map(x => x.name).sort();
  if (pa.length || pb.length) {
    const refIds = uniq([...A.people, ...B.people]).map(x => x.id);
    if (pa.join('|') === pb.join('|')) checks.push({ label: '수행자', state: 'same', value: pa.join(', '), refIds });
    else if (pa.length && pb.length) checks.push({ label: '수행자', state: 'diff', value: pa.join(', ') + ' → ' + pb.join(', '), refIds });
    else checks.push({ label: '수행자', state: 'only', value: (pa.length ? a.name + ': ' + pa.join(', ') : b.name + ': ' + pb.join(', ')) + ' (한쪽만 기록)', refIds });
  } else {
    checks.push({ label: '수행자', state: 'check', value: '기록 없음 · 현장 확인 필요', refIds: [] });
  }
  // 장비 교정 기한 대조 (각 실험 날짜가 장비 교정 기한 안이었는지)
  const da = String(a.attrs?.date || ''), db = String(b.attrs?.date || '');
  const sharedEquips = A.equips.filter(e => B.equips.some(q => q.id === e.id));
  for (const eq of sharedEquips) {
    const due = String(eq.attrs?.calibration_due || '');
    if (!due || !da || !db) continue;
    const okA = da <= due, okB = db <= due;
    if (okA && okB) checks.push({ label: '장비 교정', state: 'same', value: eq.name + ' · 두 실험 모두 교정 기한(' + due + ') 안', refIds: [eq.id] });
    else checks.push({ label: '장비 교정', state: 'diff', value: eq.name + ' · 교정 기한(' + due + ') ' + (!okA && !okB ? '모두 초과' : !okA ? a.name + ' 초과' : b.name + ' 초과'), refIds: [eq.id] });
  }
  // 다른 항목을 맨 위에 올려 한눈에 들어오게 정렬합니다.
  const rank = { diff: 0, check: 1, only: 2, same: 3 };
  checks.sort((x, y) => rank[x.state] - rank[y.state]);

  const value = F => F.results.map(r => r.name + (r.attrs?.value ? '(' + r.attrs.value + ')' : '')).join(', ');
  const lines = [
    diff.length ? '다른 것: ' + diff.join(' / ') : '적힌 시약 · 절차 · 장비는 모두 같아요',
    same.length && '같은 것: ' + same.join(', '),
    ...[...new Set(only.map(x => x[0]))].map(n => n + '에만 적힌 것: ' + only.filter(x => x[0] === n).map(x => x[1]).join(', ') + (sameSample ? ' (같은 시료라 다시 하지 않은 단계예요)' : '')),
    (a.attrs?.date || b.attrs?.date) && '실험한 날: ' + [a, b].map(r => r.attrs?.date || '기록 없음').join(' → '),
    (value(A) || value(B)) && '결과: ' + (value(A) || '없음') + ' → ' + (value(B) || '없음')
  ].filter(Boolean);
  const ids2 = uniq([a, b, ...A.rows.map(r => r.x), ...B.rows.map(r => r.x), ...A.people, ...B.people, ...A.data, ...B.data, ...A.results, ...B.results]).map(x => x.id), keep = new Set(ids2);
  const title = josa(a.name, '과/와') + ' ' + josa(b.name, '을/를') + ' 견줘 봤어요. ' + (diff.length === 1 ? '다른 것은 하나예요' : diff.length ? '다른 것은 ' + diff.length + '가지예요' : '적힌 조건은 모두 같아요');
  return { title, lines, nodeIds: ids2, edges: o.relations.filter(r => r.status === 'confirmed' && keep.has(r.from) && keep.has(r.to)), diff, same, checks, caveats: UNRECORDED_FACTORS, pair: [a.name, b.name] };
}
