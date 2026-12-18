// 연구실 단위 기능입니다: 배치 시연(⑩), 신입 교육(온보딩 · 튜토리얼), 결과 문서.
// 모두 온톨로지에서 정해진 규칙으로 계산합니다. 기록에 없는 것은 '기록 없음'으로 남기고 지어내지 않습니다.
import { TYPES } from './schema.mjs';
import { view, findIssues, lineage, handover, dayOf } from './graph.mjs';
import { isInstrument } from './schema.mjs';

const day = s => { const t = Date.parse(String(s || '').slice(0, 10)); return Number.isNaN(t) ? null : t; };
const ver = v => Number(String(v?.attrs?.version || v?.name.match(/v(\d+)/i)?.[1] || '0').replace(/\D/g, '')) || 0;

// ── 배치 시연 ──
// 연구실 자료에서 업무를 파악해 구성안을 만들고, 과거 기록에 다시 돌려 '그때 Labbing이 있었다면' 무엇을 알렸을지 보여 줍니다.
export const CHECK_LABELS = {
  protocol_mismatch: '한 그림에 섞인 프로토콜 버전', protocol_changed: '최근 바뀐 프로토콜', missing_protocol: '프로토콜 버전이 없는 실행', result_no_code: '코드 버전이 없는 분석 결과',
  dataset_orphan: '출처를 모르는 데이터', lot_low: '재고 부족', lot_expired: '유효기간 지난 로트', lot_expiring: '유효기간이 한 주 안에 끝나는 로트', calibration_overdue: '장비 교정 만료', reservation_overlap: '장비 예약 충돌'
};

export function deployPlan(o, today) {
  const g = view(o), of = t => g.nodes.filter(n => n.type === t);
  const has = t => of(t).length > 0;
  const needs = { protocol_mismatch: ['protocol_version', 'figure'], protocol_changed: ['protocol_version', 'run'], missing_protocol: ['run'], result_no_code: ['result'], dataset_orphan: ['dataset'], lot_low: ['lot'], lot_expired: ['lot'], lot_expiring: ['lot'], calibration_overdue: ['equipment'], reservation_overlap: ['reservation'] };
  const issues = findIssues(o, today);
  const checks = Object.entries(CHECK_LABELS).map(([k, label]) => {
    const on = needs[k].every(has);
    const found = issues.filter(i => i.kind === k).length;
    return { key: k, label, on, reason: on ? (found ? '지금 ' + found + '건이 보입니다' : '관련 기록이 있어 켭니다') : '관련 기록이 아직 없어 꺼 둡니다' };
  });
  const protocols = of('protocol').map(p => {
    const versions = g.inn(p.id).filter(e => e.type === 'version_of').map(e => g.byId.get(e.from)).filter(Boolean);
    const runs = versions.flatMap(v => g.inn(v.id).filter(e => e.type === 'uses').map(e => e.from));
    return { id: p.id, name: p.name, versions: versions.length, runs: runs.length };
  });
  const profile = {
    people: of('person').map(n => n.name), projects: of('project').map(n => n.name), equipment: [...of('equipment'), ...of('microscope'), ...of('server')].map(n => n.name),
    protocols, documents: o.documents.length, objects: g.nodes.length, relations: g.edges.length
  };
  // 교육 과정은 실행이 많은 프로토콜부터 제안합니다.
  const top = [...protocols].sort((a, b) => b.runs - a.runs).slice(0, 8);
  profile.protocols = protocols.map(p => ({ id: p.id, name: p.name, versions: p.versions, runs: p.runs }));
  return { profile, checks, modules: top.map(p => p.name + ' 신입 교육'), replay: replay(o, issues).slice(0, 8) };
}

// 과거 재현: 지금 보이는 문제마다 '처음 알 수 있었던 날'과 그때 막을 수 있었던 일을 기록에서 찾습니다.
export function replay(o, issues) {
  const g = view(o), nm = id => g.byId.get(id)?.name || id, at = id => g.byId.get(id)?.attrs || {};
  const out = [];
  for (const i of issues) {
    if (i.kind === 'protocol_mismatch') {
      const runs = i.nodes.filter(id => g.byId.get(id)?.type === 'run').sort((a, b) => (day(at(a).date) || 0) - (day(at(b).date) || 0));
      const later = runs[runs.length - 1];
      if (later) out.push({ date: at(later).date, kind: i.kind, text: nm(later) + '을(를) 준비할 때 이전 실행과 프로토콜 버전이 다르다고 알렸을 것입니다', prevented: '버전이 다른 결과를 한 그림(' + nm(i.nodes[0]) + ')에서 비교하는 일', nodes: runs });
    } else if (i.kind === 'calibration_overdue') {
      const eq = g.byId.get(i.nodes[0]);
      out.push({ date: eq?.attrs?.calibration_due, kind: i.kind, text: eq?.name + ' 교정 만료일에 알리고, 그 뒤 예약을 확인하게 했을 것입니다', prevented: '교정이 끝난 장비로 측정하는 일', nodes: i.nodes });
    } else if (i.kind === 'lot_expired') {
      const lot = g.byId.get(i.nodes[0]);
      if (i.nodes.length > 1) out.push({ date: lot?.attrs?.expiry, kind: i.kind, text: lot?.name + ' 유효기간이 끝나는 날 사용 중지를 제안했을 것입니다', prevented: '유효기간 지난 로트로 실험하는 일(' + i.nodes.slice(1, 3).map(nm).join(', ') + ')', nodes: i.nodes });
    } else if (i.kind === 'reservation_overlap') {
      const rs = i.nodes.slice(1).map(id => g.byId.get(id)).filter(Boolean);
      out.push({ date: rs.map(r => String(r.attrs?.start || '').slice(0, 10)).sort()[0], kind: i.kind, text: '두 번째 예약을 잡는 순간 겹친다고 알렸을 것입니다', prevented: '장비 앞에서 시간이 겹치는 일', nodes: i.nodes });
    } else if (i.kind === 'result_no_code' && i.severity === 'high') {
      out.push({ date: null, kind: i.kind, text: nm(i.nodes[0]) + '을(를) 기록할 때 코드 버전을 함께 물었을 것입니다', prevented: '다시 만들 수 없는 결과가 그림에 쓰이는 일', nodes: i.nodes });
    }
  }
  return out.sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));
}

// ── 신입 교육 ──
// 한 프로토콜을 처음 하는 사람에게 필요한 것을 연구실 기록에서 모읍니다: 지금 버전과 바뀐 점, 준비물, 장비, 전에 생긴 문제, 분석 재현 방법, 물어볼 사람.
export function tutorial(o, protocolId, today) {
  const g = view(o), get = id => g.byId.get(id);
  const protocols = g.nodes.filter(n => n.type === 'protocol');
  const usage = p => g.inn(p.id).filter(e => e.type === 'version_of').flatMap(e => g.inn(e.from).filter(x => x.type === 'uses')).length;
  const proto = (protocolId && get(protocolId)?.type === 'protocol' ? get(protocolId) : null) || protocols.sort((a, b) => usage(b) - usage(a))[0];
  if (!proto) return null;
  const versions = g.inn(proto.id).filter(e => e.type === 'version_of').map(e => get(e.from)).filter(Boolean).sort((a, b) => ver(a) - ver(b));
  const latest = versions[versions.length - 1];
  const runs = versions.flatMap(v => g.inn(v.id).filter(e => e.type === 'uses').map(e => get(e.from))).filter(Boolean).sort((a, b) => (day(a.attrs?.date) || 0) - (day(b.attrs?.date) || 0));
  const outs = (id, t) => g.out(id).filter(e => e.type === t).map(e => get(e.to)).filter(Boolean);
  const recentRuns = runs.slice(-12);
  // 이 프로토콜을 쓴 최근 실행에서 가장 자주 함께 쓴 로트부터 보여 줍니다(다 쓴 로트는 뺍니다).
  const lotCount = new Map(); for (const r of runs.slice(-40)) for (const l of outs(r.id, 'uses').filter(x => x.type === 'lot')) lotCount.set(l.id, (lotCount.get(l.id) || 0) + 1);
  const lots = [...lotCount].sort((a, b) => b[1] - a[1]).map(([id]) => get(id)).filter(l => l.attrs?.quantity !== '0').slice(0, 4);
  const equipment = [...new Map(recentRuns.flatMap(r => outs(r.id, 'uses').filter(x => isInstrument(x.type))).map(l => [l.id, l])).values()].slice(0, 4);
  const count = new Map(); for (const r of runs) for (const p of outs(r.id, 'performed_by')) count.set(p.id, (count.get(p.id) || 0) + 1);
  const people = [...count].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => get(id));
  const runIds = new Set(recentRuns.map(r => r.id));
  const verIds = new Set(versions.map(v => v.id));
  const issues = findIssues(o, today).filter(i => i.nodes.some(id => runIds.has(id) || verIds.has(id) || lots.some(l => l.id === id) || equipment.some(e => e.id === id))).slice(0, 5);
  const analysis = runs.slice(-60).flatMap(r => outs(r.id, 'generates')).flatMap(d => outs(d.id, 'analyzed_into').map(a => ({ data: d.name, result: a.name, code: outs(a.id, 'reproduced_by')[0]?.name || null }))).slice(-4);
  const steps = [
    { key: 'version', title: '지금 쓰는 버전', lines: [latest ? latest.name + (latest.attrs?.date ? ' (' + latest.attrs.date + '부터)' : '') : '버전 기록 없음', ...versions.filter(v => v.attrs?.change).map(v => v.attrs.change + (v.attrs.date ? ' (' + v.attrs.date + ')' : ''))], nodes: versions.map(v => v.id) },
    { key: 'prep', title: '준비물', lines: lots.length ? lots.map(l => l.name + (l.flags?.usage ? ' — 사용 중지' : l.attrs?.expiry && day(l.attrs.expiry) < day(today) ? ' — 유효기간 지남, 쓰지 마세요' : l.attrs?.quantity ? ' — 남은 수량 ' + l.attrs.quantity + ' ' + (l.attrs.unit || '') : '')) : ['시약 기록 없음'], nodes: lots.map(l => l.id) },
    { key: 'equipment', title: '장비', lines: equipment.length ? equipment.map(e => e.name + (e.attrs?.calibration_due ? ' — 교정 만료일 ' + e.attrs.calibration_due + (day(e.attrs.calibration_due) < day(today) ? ' (지남, 교정 후 사용)' : '') : '')) : ['장비 기록 없음'], nodes: equipment.map(e => e.id) },
    { key: 'pitfalls', title: '전에 생긴 문제', lines: issues.length ? issues.map(i => i.title) : ['기록된 문제 없음'], nodes: [...new Set(issues.flatMap(i => i.nodes))] },
    { key: 'analysis', title: '분석 재현(Drylab)', lines: analysis.length ? analysis.map(a => a.data + ' → ' + a.result + ': ' + (a.code ? a.code + '로 다시 돌릴 수 있습니다' : '코드 기록이 없어 따라 하지 마세요')) : ['분석 기록 없음'], nodes: [] },
    { key: 'ask', title: '물어볼 사람', lines: people.length ? people.map(p => p.name + (p.attrs?.role ? '(' + p.attrs.role + ')' : '') + ' — ' + count.get(p.id) + '회 수행') : ['수행자 기록 없음'], nodes: people.map(p => p.id) }
  ];
  return { protocol: { id: proto.id, name: proto.name }, latest: latest && { id: latest.id, name: latest.name }, runs: recentRuns.map(r => r.name), totalRuns: runs.length, steps, others: protocols.filter(p => p.id !== proto.id).slice(0, 6).map(p => ({ id: p.id, name: p.name })) };
}

// ── 결과 문서 ──
// 실제 기록으로 쓴 문서입니다. 문장마다 근거 자료를 달고, 비어 있는 곳은 '기록 없음'으로 드러냅니다.
const docOf = (o, e) => o.documents.find(d => d.id === e?.sources?.[0]?.docId)?.title;
const cite = (o, e) => e ? ' [근거: ' + (docOf(o, e) || '기록') + ']' : '';

export function methodsDraft(o, targetId) {
  const g = view(o), t = g.byId.get(targetId);
  if (!t || !['result', 'figure', 'dataset'].includes(t.type)) return null;
  const ids = lineage(o, t.id).nodeIds.map(id => g.byId.get(id)).filter(Boolean), of = type => ids.filter(n => n.type === type);
  const gaps = [], lines = ['# Methods 초안 · ' + t.name, '', '> 실제 수행 기록에서 만든 초안입니다. 제출 전에 연구자가 확인해야 합니다.', ''];
  const runs = of('run'), versions = of('protocol_version'), lots = of('lot'), eq = [...of('equipment'), ...of('microscope')], samples = of('sample'), code = of('code_version');
  const setups = of('imaging_setup'), images = of('image_set'), sessions = of('imaging_session'), pipes = of('pipeline'), envs = of('environment'), refs = of('reference');
  lines.push('## 시료');
  if (samples.length) samples.forEach(s => lines.push('- ' + s.name + (s.attrs?.kind ? ' (' + s.attrs.kind + ')' : '') + cite(o, s))); else { lines.push('- 기록 없음'); gaps.push('시료'); }
  lines.push('', '## 조직 처리');
  if (versions.length) versions.forEach(v => lines.push('- ' + v.name + (v.attrs?.change ? ': ' + v.attrs.change : '') + cite(o, v))); else { lines.push('- 기록 없음'); gaps.push('프로토콜 버전'); }
  if (lots.length) lots.forEach(l => lines.push('- 시약: ' + l.name + (l.flags?.usage ? ' (이후 사용 중지됨)' : '') + cite(o, l)));
  if (versions.length > 1) { lines.push('- 주의: 서로 다른 프로토콜 버전(' + versions.map(v => v.name.match(/v\d+/)?.[0] || v.name).join(', ') + ')을 쓴 실행이 함께 들어 있습니다.'); gaps.push('프로토콜 버전 통일 여부'); }
  lines.push('', '## 측정');
  if (eq.length) eq.forEach(e => lines.push('- ' + e.name + cite(o, e))); else { lines.push('- 기록 없음'); gaps.push('장비'); }
  lines.push('- 실행: ' + (runs.map(r => r.name + (r.attrs?.date ? '(' + r.attrs.date + ')' : '')).join(', ') || '기록 없음'));
  // 이미지에서 나온 결과면 촬영 조건을, 계산 분석이면 파이프라인 · 환경 · 참조 데이터 판을 밝힙니다(심사에서 가장 자주 묻는 것입니다).
  if (sessions.length) {
    lines.push('', '## 촬영');
    if (setups.length) setups.forEach(s => lines.push('- ' + s.name + ': z ' + (s.attrs?.zstep || '기록 없음') + ', 타일 ' + (s.attrs?.tiling || '기록 없음') + ', 화소 ' + (s.attrs?.pixel || '기록 없음') + cite(o, s))); else { lines.push('- 촬영 설정 기록 없음'); gaps.push('촬영 설정'); }
    const bare = sessions.filter(s => !g.out(s.id).some(e => e.type === 'uses' && g.byId.get(e.to)?.type === 'imaging_setup'));
    if (bare.length) { lines.push('- 주의: 촬영 설정을 적지 않은 세션 ' + bare.map(s => s.name).join(', ')); gaps.push('촬영 설정(' + bare.map(s => s.name).join(', ') + ')'); }
    if (setups.length > 1) { lines.push('- 주의: 서로 다른 촬영 설정으로 찍은 이미지가 함께 들어 있습니다.'); gaps.push('촬영 설정 통일 여부'); }
    if (images.length) lines.push('- 이미지 데이터: ' + images.map(i => i.name + '(' + [i.attrs?.format, i.attrs?.channels && i.attrs.channels + '채널'].filter(Boolean).join(', ') + ')').join(', '));
  }
  if (pipes.length || envs.length || refs.length) {
    lines.push('', '## 계산 환경');
    pipes.forEach(p => lines.push('- 분석 순서: ' + p.name + (p.attrs?.steps ? ' (' + p.attrs.steps + ')' : '') + cite(o, p)));
    envs.forEach(e => lines.push('- 실행 환경: ' + e.name + cite(o, e)));
    refs.forEach(r => lines.push('- 참조 데이터: ' + r.name + cite(o, r)));
    if (refs.length > 1) { lines.push('- 주의: 서로 다른 참조 데이터 판을 쓴 실행이 함께 들어 있습니다.'); gaps.push('참조 데이터 판 통일 여부'); }
    if (envs.length > 1) { lines.push('- 주의: 서로 다른 실행 환경을 쓴 실행이 함께 들어 있습니다.'); gaps.push('실행 환경 통일 여부'); }
  }
  lines.push('', '## 분석');
  const results = of('result');
  results.forEach(r => { const c = g.out(r.id).find(e => e.type === 'reproduced_by'); lines.push('- ' + r.name + ': ' + (c ? g.byId.get(c.to).name + '로 분석' : '코드 버전 기록 없음') + cite(o, r)); if (!c) gaps.push(r.name + ' 코드 버전'); });
  if (!results.length && !code.length) { lines.push('- 기록 없음'); gaps.push('분석'); }
  const review = ids.filter(n => n.flags?.review && !String(n.flags.review).startsWith('검토 완료'));
  if (review.length) { lines.push('', '## 검토 필요'); review.forEach(n => lines.push('- ' + n.name + ': ' + n.flags.review)); }
  if (gaps.length) lines.push('', '## 비어 있는 곳', ...gaps.map(x => '- ' + x));
  return { kind: 'methods', title: 'Methods 초안 · ' + t.name, markdown: lines.join('\n'), gaps };
}

export function handoverReport(o, personId) {
  const g = view(o), p = g.byId.get(personId);
  if (!p || p.type !== 'person') return null;
  const h = handover(o, personId), of = t => h.nodeIds.map(id => g.byId.get(id)).filter(n => n?.type === t);
  const lines = ['# 인수인계 보고서 · ' + p.name, '', '> 연구실 기록에서 만든 보고서입니다. 실물 위치와 숙련도는 직접 확인해 주세요.', ''];
  lines.push('## 책임 과제'); (h.projects.length ? h.projects : [null]).forEach(id => lines.push(id ? '- ' + g.byId.get(id).name : '- 없음'));
  lines.push('', '## 담당 장비 · 절차'); (h.duties.length ? h.duties : [null]).forEach(id => lines.push(id ? '- ' + g.byId.get(id).name : '- 없음'));
  lines.push('', '## 최근 실행' + (h.totalRuns > h.runs.length ? '(전체 ' + h.totalRuns + '건 중 ' + h.runs.length + '건)' : ''));
  h.runs.map(id => g.byId.get(id)).forEach(r => lines.push('- ' + r.name + ' · ' + (r.attrs?.date || '날짜 없음') + ' · 상태 ' + (r.attrs?.status || '기록 없음') + (r.attrs?.qc ? ' · QC ' + r.attrs.qc : '') + cite(o, r)));
  lines.push('', '## 시료'); (of('sample').length ? of('sample').slice(0, 10) : [null]).forEach(s => lines.push(s ? '- ' + s.name + (s.attrs?.kind ? ' (' + s.attrs.kind + ')' : '') + ' — 보관 위치 기록 없음' : '- 기록 없음'));
  lines.push('', '## 데이터와 결과'); [...of('dataset'), ...of('result')].slice(0, 14).forEach(d => lines.push('- ' + d.name + (d.flags?.review ? ' — ' + d.flags.review : '')));
  lines.push('', '## 장비 예약'); (h.reservations.length ? h.reservations : [null]).forEach(id => lines.push(id ? '- ' + g.byId.get(id).name : '- 없음'));
  // 원고 섹션 · 계획서 항목 · 보고서 · 심사 의견 · 후속 조치처럼 이 사람 이름으로 열려 있는 일입니다.
  lines.push('', '## 끝나지 않은 일'); (h.tasks.length ? h.tasks : [null]).forEach(id => { const n = id && g.byId.get(id); lines.push(n ? '- ' + n.name + ' — ' + n.attrs.status + (n.attrs.due ? ', 기한 ' + n.attrs.due : '') : '- 없음'); });
  const open = findIssues(o, dayOf(o)).filter(i => !i.handled && i.nodes.some(id => h.nodeIds.includes(id)));
  lines.push('', '## 남은 문제'); (open.length ? open : [null]).forEach(i => lines.push(i ? '- ' + i.title : '- 없음'));
  return { kind: 'handover', title: '인수인계 보고서 · ' + p.name, markdown: lines.join('\n'), gaps: ['시료 보관 위치'] };
}

export function prepDoc(o, runId) {
  const g = view(o), r = g.byId.get(runId);
  if (!r || r.type !== 'run') return null;
  const outs = t => g.out(r.id).filter(e => e.type === t).map(e => g.byId.get(e.to)).filter(Boolean);
  const proj = g.inn(r.id).find(e => e.type === 'contains');
  const lines = ['# 실험 준비 문서 · ' + r.name, '', '- 프로젝트: ' + (proj ? g.byId.get(proj.from).name : '기록 없음'), '- 날짜: ' + (r.attrs?.date || '기록 없음'), '- 담당: ' + (outs('performed_by').map(p => p.name).join(', ') || '기록 없음'), ''];
  lines.push('## 사용할 것');
  outs('uses').forEach(u => lines.push('- ' + TYPES[u.type].label + ': ' + u.name + (u.flags ? ' — ' + Object.values(u.flags).join(', ') : '')));
  lines.push('', '## 확인할 문제');
  const ids = new Set([r.id, ...outs('uses').map(u => u.id)]);
  const open = findIssues(o, dayOf(o)).filter(i => i.nodes.some(id => ids.has(id)));
  (open.length ? open : [null]).forEach(i => lines.push(i ? '- ' + i.title : '- 없음'));
  lines.push('', '## 실물 확인(기록상 준비와 실물 준비는 다릅니다)', '- [ ] 시약 실물 수량 확인', '- [ ] 장비 예약 확정', '- [ ] 시료 위치 확인');
  return { kind: 'prep', title: '실험 준비 문서 · ' + r.name, markdown: lines.join('\n'), gaps: [] };
}
