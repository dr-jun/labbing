// 온톨로지 위에서 도는 질의와 점검입니다. 확인된 객체·관계만 씁니다(AI 제안은 확인 전까지 빼고 봅니다).
// 서버(에이전트 답변)와 화면이 함께 씁니다. 결과에는 항상 근거가 된 객체 ID를 담아 원문까지 따라갈 수 있게 합니다.
import { isSoon, daysLeft, usesOf, lastLine } from './usage.mjs';
import { TYPES, RELATIONS, INSTRUMENT_TYPES } from './schema.mjs';
import { memoOn } from './memo.mjs';

export const view = (onto, { includeProposed = false } = {}) => memoOn(onto, includeProposed ? 'view+' : 'view', () => build(onto, includeProposed));
function build(onto, includeProposed) {
  const ok = x => x.status === 'confirmed' || (includeProposed && x.status === 'proposed');
  const nodes = onto.entities.filter(ok);
  const byId = new Map(nodes.map(n => [n.id, n]));
  const edges = onto.relations.filter(r => ok(r) && byId.has(r.from) && byId.has(r.to));
  const out = new Map(), inn = new Map();
  for (const e of edges) {
    if (!out.has(e.from)) out.set(e.from, []);
    if (!inn.has(e.to)) inn.set(e.to, []);
    out.get(e.from).push(e); inn.get(e.to).push(e);
  }
  return { nodes, edges, byId, out: id => out.get(id) || [], inn: id => inn.get(id) || [] };
}

const name = (g, id) => g.byId.get(id)?.name || id;
const ofType = (g, ids, type) => ids.map(id => g.byId.get(id)).filter(n => n && n.type === type);

// 같은 방향 규칙으로 그래프를 따라갑니다. steps: [[방향, 관계]] 중 하나라도 맞으면 이어 갑니다.
function walk(g, start, steps, depth = 8) {
  const seen = new Set([start]), edges = [];
  let frontier = [start];
  for (let d = 0; d < depth && frontier.length; d++) {
    const next = [];
    for (const id of frontier) {
      for (const [dir, rel] of steps) {
        for (const e of (dir === 'out' ? g.out(id) : g.inn(id)).filter(e => e.type === rel)) {
          const other = dir === 'out' ? e.to : e.from;
          edges.push(e);
          if (!seen.has(other)) { seen.add(other); next.push(other); }
        }
      }
    }
    frontier = next;
  }
  return { nodeIds: [...seen], edges: [...new Map(edges.map(e => [e.id, e])).values()] };
}

// 출처 추적: 이 결과·데이터·시료가 어떤 실행, 시료, 프로토콜 버전, 로트, 장비, 사람, 코드에서 왔는지.
const UPSTREAM = [['in', 'shown_in'], ['in', 'analyzed_into'], ['in', 'generates'], ['out', 'inputs'], ['out', 'uses'], ['out', 'processes'], ['out', 'performed_by'], ['in', 'contains'], ['out', 'derived_from'], ['out', 'reproduced_by'], ['out', 'version_of'], ['out', 'lot_of']];
export function lineage(onto, id) {
  const g = view(onto);
  if (!g.byId.has(id)) return null;
  return walk(g, id, UPSTREAM);
}

// 영향 범위: 이 로트·장비·프로토콜 버전·시료를 쓴 실행과, 그 실행에서 나온 데이터·결과.
const DOWNSTREAM = [['in', 'uses'], ['in', 'processes'], ['out', 'generates'], ['in', 'inputs'], ['out', 'analyzed_into'], ['out', 'shown_in'], ['in', 'derived_from'], ['in', 'version_of'], ['in', 'lot_of'], ['in', 'reproduced_by'], ['in', 'implemented_in'], ['in', 'images']];
export function impact(onto, id) {
  const g = view(onto);
  if (!g.byId.has(id)) return null;
  // 그림 · 원고의 '버전'은 영향받은 것이 아니라 그 객체의 이력이므로 뺍니다.
  const w = walk(g, id, DOWNSTREAM), skip = x => x !== id && ['figure_version', 'manuscript_version'].includes(g.byId.get(x)?.type);
  return { nodeIds: w.nodeIds.filter(x => !skip(x)), edges: w.edges.filter(e => !skip(e.from) && !skip(e.to)) };
}

// 맡아서 관리하는 자산(인수인계의 '담당')과, 끝나지 않은 일로 치는 상태입니다.
const DUTY_TYPES = ['equipment', 'microscope', 'sop', 'server', 'storage', 'service', 'repository', 'pipeline', 'environment', 'reference', 'ai_model', 'ethics', 'course', 'public_dataset'];
const CLOSED = ['완료', '제출 완료', '채택', '발표 완료', '공개', '비공개 등록 완료', '정산 완료', '승인'];

// 인수인계: 이 사람이 수행한 실행과 그 시료·데이터·결과, 장비 예약, 맡은 자산, 그리고 끝나지 않은 일(원고 섹션 · 계획서 항목 · 보고서 · 심사 의견 · 후속 조치 · 초록 · 강의 · 출장).
export function handover(onto, personId) {
  const g = view(onto);
  if (g.byId.get(personId)?.type !== 'person') return null;
  const dateOf = id => String(g.byId.get(id)?.attrs?.date || '');
  const allRuns = g.inn(personId).filter(e => e.type === 'performed_by').map(e => e.from).sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  const runs = allRuns.slice(0, 12);                 // 최근 실행부터 12건까지 자세히 따라갑니다
  const reservations = g.inn(personId).filter(e => e.type === 'reserved_by').map(e => e.from);
  const projects = g.inn(personId).filter(e => e.type === 'led_by').map(e => e.from);
  const duties = g.inn(personId).filter(e => e.type === 'managed_by').map(e => e.from).filter(id => DUTY_TYPES.includes(g.byId.get(id)?.type));
  const mine = (rel, types) => g.inn(personId).filter(e => e.type === rel).map(e => g.byId.get(e.from)).filter(n => n && types.includes(n.type));
  const tasks = [...mine('authored_by', ['manuscript_section', 'proposal_section', 'grant_report']), ...mine('managed_by', ['review_comment', 'action_item', 'data_deposit']), ...mine('authored_by', ['abstract']).filter(n => ['작성 중', '미제출'].includes(n.attrs?.status)),
    ...mine('presented_by', ['lecture']).filter(n => n.attrs?.status === '예정'), ...mine('attendee', ['trip', 'registration']).filter(n => ['신청 전', '미등록'].includes(n.attrs?.status))]
    .filter(n => n.attrs?.status && !CLOSED.includes(n.attrs.status)).map(n => n.id);
  const ids = new Set([personId, ...runs, ...reservations, ...projects, ...duties]);
  const edges = [...g.inn(personId).filter(e => ids.has(e.from))];
  for (const r of runs) {
    const w = walk(g, r, [['out', 'processes'], ['out', 'generates'], ['out', 'analyzed_into'], ['in', 'contains']], 3);
    w.nodeIds.forEach(x => ids.add(x)); edges.push(...w.edges);
  }
  for (const r of reservations) for (const e of g.out(r)) { ids.add(e.to); edges.push(e); }
  return { nodeIds: [...ids], edges: [...new Map(edges.map(e => [e.id, e])).values()], runs, totalRuns: allRuns.length, reservations, projects, duties, tasks };
}

export function search(onto, text) {
  const q = String(text || '').toLowerCase();
  const g = view(onto);
  return g.nodes.filter(n => q.includes(n.name.toLowerCase()) || n.name.toLowerCase().includes(q.trim()) && q.trim().length >= 2);
}

// ── 점검 ──
const num = v => { const m = String(v ?? '').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
const date = v => { const m = String(v ?? '').match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; };

// 연구실의 '오늘'입니다. 예시 연구실은 기록이 멈춘 기준일(onto.today)을 오늘로 삼아, 언제 열어도 같은 장면이 나옵니다.
export const dayOf = onto => onto?.today || new Date().toLocaleDateString('sv-SE');

// 점검이 속한 영역입니다(화면에서 영역별로 묶어 보여 줍니다).
export const ISSUE_AREA = {
  protocol_mismatch: 'data', protocol_changed: 'experiment', missing_protocol: 'experiment', result_no_code: 'data', dataset_orphan: 'data', lot_low: 'stock', lot_expired: 'stock', lot_expiring: 'stock', calibration_overdue: 'equipment', reservation_overlap: 'equipment',
  storage_full: 'compute', backup_stale: 'compute', server_warranty: 'compute', job_failed: 'compute', compute_mixed: 'paper', imaging_mixed: 'imaging', imaging_no_setup: 'imaging',
  deadline_proposal: 'grant', deadline_report: 'grant', deadline_manuscript: 'paper', deadline_abstract: 'conference', conference_prep: 'conference', ethics_expiring: 'compliance', action_overdue: 'talk', deposit_missing: 'paper',
  training_expired: 'people', degree_soon: 'people', license_expiring: 'compute', agreement_expiring: 'ip', patent_after_disclosure: 'ip', fund_low_rate: 'finance', fund_exhausted: 'finance'
};

// 연구실의 누락·충돌을 찾습니다. today는 'YYYY-MM-DD'입니다.
export function findIssues(onto, today) {
  // 권한으로 걸러 낸 온톨로지(shared/access.mjs의 scopeOnto)는 전체에서 찾은 문제 가운데 볼 수 있는 것만 돌려줍니다.
  if (typeof onto.issuesView === 'function') return onto.issuesView(today);
  const g = view(onto), now = date(today), issues = [];
  const add = (kind, severity, title, detail, nodes, action) => issues.push({ id: kind + ':' + nodes.join(','), kind, severity, title, detail, nodes, action: action || null });
  const versionOf = v => g.out(v).find(e => e.type === 'version_of')?.to;
  const runVersions = r => ofType(g, g.out(r).filter(e => e.type === 'uses').map(e => e.to), 'protocol_version');

  // 1) 한 그림에 서로 다른 프로토콜 버전의 결과가 함께 쓰인 경우. 버전이 바뀌는 것 자체는 정상이고, 섞어서 비교할 때가 문제입니다.
  const runOfResult = a => g.inn(a).filter(e => e.type === 'analyzed_into').flatMap(e => g.inn(e.from).filter(x => x.type === 'generates').map(x => x.from));
  const projectOf = r => g.inn(r).find(e => e.type === 'contains')?.from;
  for (const f of g.nodes.filter(n => n.type === 'figure')) {
    const res = g.inn(f.id).filter(e => e.type === 'shown_in').map(e => e.from), runs = [...new Set(res.flatMap(runOfResult))];
    const byProtocol = new Map();
    for (const r of runs) for (const v of runVersions(r)) {
      const key = versionOf(v.id) || v.id;
      if (!byProtocol.has(key)) byProtocol.set(key, new Map());
      const m = byProtocol.get(key); if (!m.has(v.id)) m.set(v.id, []); m.get(v.id).push(r);
    }
    for (const [proto, versions] of byProtocol) if (versions.size > 1) {
      const parts = [...versions].map(([v, rs]) => rs.map(r => name(g, r)).join('·') + '는 ' + name(g, v));
      const changes = [...versions.keys()].map(v => g.byId.get(v)?.attrs?.change).filter(Boolean);
      const project = projectOf(runs[0]);
      add('protocol_mismatch', 'high', f.name + '에 서로 다른 프로토콜 버전의 결과가 함께 쓰였습니다',
        parts.join(', ') + '를 썼습니다.' + (changes.length ? ' 버전 차이: ' + changes.join(' / ') + '.' : '') + ' 결과를 그대로 비교하기 어렵습니다.',
        [f.id, ...res, ...[...versions.values()].flat(), ...versions.keys(), proto, ...(project ? [project] : [])]);
    }
  }
  // 1-2) 최근 45일 안에 바뀐 프로토콜. 프로토콜마다 한 건으로 묶고, 바뀐 뒤에도 옛 버전을 쓴 실행이 있으면 알려 줍니다.
  for (const v of g.nodes.filter(n => n.type === 'protocol_version')) {
    const d = date(v.attrs?.date);
    if (d === null || now === null || d > now || now - d > 45 * 86400000) continue;
    const proto = versionOf(v.id), olds = proto ? g.inn(proto).filter(e => e.type === 'version_of').map(e => e.from).filter(x => x !== v.id) : [];
    if (!olds.length) continue;
    const late = olds.flatMap(x => g.inn(x).filter(e => e.type === 'uses').map(e => e.from)).filter(r => (date(g.byId.get(r)?.attrs?.date) ?? 0) >= d);
    const projects = new Set(g.inn(v.id).filter(e => e.type === 'uses').map(e => projectOf(e.from)).filter(Boolean));
    add('protocol_changed', 'medium', v.name + '으로 바뀌었습니다(' + v.attrs.date + ')',
      (v.attrs.change || '') + '. 새 버전을 쓴 과제 ' + projects.size + '개.' + (late.length ? ' 바뀐 뒤에도 이전 버전을 쓴 실행 ' + late.length + '건: ' + late.slice(0, 4).map(r => name(g, r)).join(', ') + '.' : ''), [v.id, ...(proto ? [proto] : []), ...late.slice(0, 6)]);
  }
  // 2) 프로토콜 버전이 연결되지 않은 실행
  for (const r of g.nodes.filter(n => n.type === 'run')) if (!runVersions(r.id).length)
    add('missing_protocol', 'medium', r.name + '에 프로토콜 버전이 없습니다', '어떤 절차로 수행했는지 기록되지 않아 재현할 수 없습니다.', [r.id]);
  // 3) 재현 근거(코드 버전)가 없는 분석 결과
  for (const a of g.nodes.filter(n => n.type === 'result')) if (!g.out(a.id).some(e => e.type === 'reproduced_by')) {
    const figs = g.out(a.id).filter(e => e.type === 'shown_in').map(e => e.to);
    add('result_no_code', figs.length ? 'high' : 'medium', a.name + '의 재현 근거(코드 버전)가 없습니다', '어떤 코드로 분석했는지 기록되지 않아 같은 결과를 다시 만들 수 없습니다.' + (figs.length ? ' 이 결과가 쓰인 그림: ' + figs.map(x => name(g, x)).join(', ') + '.' : ''), [a.id, ...figs]);
  }
  // 4) 어느 실행에서 나왔는지 모르는 데이터
  for (const d of g.nodes.filter(n => n.type === 'dataset')) if (!g.inn(d.id).some(e => e.type === 'generates'))
    add('dataset_orphan', 'medium', d.name + '가 어느 실행에서 나왔는지 모릅니다', '생성한 실행이나 시료가 연결되지 않았습니다.', [d.id]);
  // 5) 재고 부족과 6) 유효기간 지난 로트
  for (const l of g.nodes.filter(n => n.type === 'lot')) {
    const q = num(l.attrs?.quantity), min = num(l.attrs?.minimum), unit = l.attrs?.unit || '';
    {
      const reagent = g.out(l.id).find(e => e.type === 'lot_of')?.to;
      const orders = reagent ? g.inn(reagent).filter(e => e.type === 'orders').map(e => g.byId.get(e.from)).filter(p => p && p.attrs?.status !== '입고 완료') : [];
      var buying = orders.length ? ' 구매 요청 ' + orders.map(p => p.name.split(' · ')[0] + '(' + p.attrs.status + (p.attrs.due ? ', 입고 예정 ' + p.attrs.due : '') + ')').join(', ') + '.' : reagent ? ' 구매 요청이 아직 없습니다.' : '';
      var buyNodes = orders.map(p => p.id);
    }
    if (q !== null && min !== null && q < min)
      add('lot_low', 'high', l.name + ' 재고가 부족합니다', '남은 수량 ' + q + ' ' + unit + ', 최소 보유량 ' + min + ' ' + unit + '입니다.' + buying, [l.id, ...buyNodes],
        { kind: 'reorder', label: '재고 보충 요청 만들기', target: l.id });
    const exp = date(l.attrs?.expiry);
    if (exp !== null && now !== null && exp < now && q !== 0) {   // 이미 다 쓴 로트는 빼고, 재고가 남은 것만 봅니다
      // 만료 전에 쓴 것은 문제가 아닙니다. 만료 뒤에 쓴 실행만 봅니다.
      const runs = g.inn(l.id).filter(e => e.type === 'uses').map(e => e.from).filter(r => (date(g.byId.get(r)?.attrs?.date) ?? 0) > exp);
      add('lot_expired', 'high', l.name + '의 유효기간이 지났습니다', '유효기간 ' + l.attrs.expiry + '. 재고가 남아 있습니다.' + (runs.length ? ' 만료 뒤 이 로트를 쓴 실행: ' + runs.slice(0, 5).map(r => name(g, r)).join(', ') + (runs.length > 5 ? ' 외 ' + (runs.length - 5) + '건' : '') + '.' : ' 만료 뒤 쓴 실행은 없습니다.'), [l.id, ...runs.slice(0, 6)],
        { kind: 'retire', label: '사용 중지 · 영향받은 결과를 검토 대상으로 표시', target: l.id });
    }
    // 유효기간이 한 주 안으로 다가온 로트는 미리 알립니다(고침 11). 마지막으로 쓴 사람과, 기한 뒤에 쓰기로 잡힌 실행을 함께 말합니다.
    else if (now !== null && isSoon(l, today)) {
      const left = daysLeft(l.attrs.expiry, today), u = usesOf(g, l.id, today), over = u.ahead.filter(x => x.date > l.attrs.expiry);
      add('lot_expiring', 'medium', l.name + ' 유효기간이 ' + (left === 0 ? '오늘까지입니다' : left + '일 남았습니다'), '유효기간 ' + l.attrs.expiry + ', 남은 수량 ' + q + ' ' + unit + '. ' + lastLine(u) + '.' + (over.length ? ' 기한 뒤에 쓰기로 잡힌 실행: ' + over.slice(0, 3).map(x => x.run.name + '(' + x.date + ')').join(', ') + '.' : ''), [l.id, ...over.slice(0, 3).map(x => x.run.id)]);
    }
  }
  // 7) 교정 만료 장비와 그 뒤의 예약
  for (const eq of g.nodes.filter(n => INSTRUMENT_TYPES.includes(n.type))) {
    const due = date(eq.attrs?.calibration_due);
    if (due === null || now === null || due >= now) continue;
    const later = g.inn(eq.id).filter(e => e.type === 'reserves').map(e => e.from).filter(r => (date(g.byId.get(r)?.attrs?.start) ?? 0) >= due);
    const used = g.inn(eq.id).filter(e => e.type === 'uses').map(e => e.from).filter(r => (date(g.byId.get(r)?.attrs?.date) ?? 0) > due);
    // 아직 하지 않은 계획은 측정한 것으로 세지 않습니다.
    const ahead = used.filter(r => g.byId.get(r)?.attrs?.status === '계획'), done = used.filter(r => !ahead.includes(r));
    add('calibration_overdue', 'high', eq.name + ' 교정 기한이 지났습니다', '교정 만료일 ' + eq.attrs.calibration_due + '.' + (done.length ? ' 만료 뒤 이 장비로 측정한 실행 ' + done.length + '건: ' + done.slice(0, 4).map(r => name(g, r)).join(', ') + '.' : '') + (ahead.length ? ' 교정 없이 계획된 실행 ' + ahead.length + '건: ' + ahead.slice(0, 4).map(r => name(g, r)).join(', ') + '.' : '') + (later.length ? ' 그 뒤로 잡힌 예약 ' + later.length + '건이 있습니다.' : ''), [eq.id, ...later, ...used.slice(0, 6)],
      { kind: 'flag_calibration', label: '교정 필요로 표시하기', target: eq.id });
  }
  // 8) 같은 장비의 겹치는 예약
  for (const eq of g.nodes.filter(n => INSTRUMENT_TYPES.includes(n.type))) {
    const rs = g.inn(eq.id).filter(e => e.type === 'reserves').map(e => g.byId.get(e.from)).filter(Boolean)
      .map(r => ({ r, s: date(r.attrs?.start), e: date(r.attrs?.end) })).filter(x => x.s !== null && x.e !== null).sort((a, b) => a.s - b.s);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (rs[j].s < rs[i].e) {
      const who = x => { const p = g.out(x.r.id).find(e => e.type === 'reserved_by'); return p ? name(g, p.to) : x.r.name; };
      add('reservation_overlap', 'medium', eq.name + ' 예약이 겹칩니다', who(rs[i]) + ' ' + rs[i].r.attrs.start + '–' + rs[i].r.attrs.end.slice(-5) + ', ' + who(rs[j]) + ' ' + rs[j].r.attrs.start + '–' + rs[j].r.attrs.end.slice(-5) + '.',
        [eq.id, rs[i].r.id, rs[j].r.id], { kind: 'flag_overlap', label: '예약 조정 필요로 표시하기', target: rs[j].r.id });
    }
  }
  // ── 0.9.0에서 더한 영역의 점검 ──
  const DAYMS = 86400000, left = v => { const d = date(v); return d === null || now === null ? null : Math.round((d - now) / DAYMS); };
  // 'D-23'처럼 쓰면 데이터 ID(D-0023)와 헷갈리므로 글로 적습니다.
  const dd = n => n === 0 ? '오늘' : n > 0 ? n + '일 남음' : Math.abs(n) + '일 지남';
  const ins = (id, rel, type) => g.inn(id).filter(e => e.type === rel).map(e => g.byId.get(e.from)).filter(n => n && (!type || n.type === type));
  const outs = (id, rel, type) => g.out(id).filter(e => e.type === rel).map(e => g.byId.get(e.to)).filter(n => n && (!type || n.type === type));
  const names = (list, n = 4) => list.slice(0, n).map(x => x.name).join(', ') + (list.length > n ? ' 외 ' + (list.length - n) + '건' : '');
  const runsOfFigure = f => [...new Set(ins(f.id, 'shown_in').flatMap(a => runOfResult(a.id)))];

  // 9) 스토리지 사용률과 10) 백업. 최근 성공한 백업이 2주보다 오래됐으면 원자료를 잃을 수 있습니다.
  for (const st of g.nodes.filter(n => n.type === 'storage')) {
    const cap = num(st.attrs?.capacity_tb), used = num(st.attrs?.used_tb);
    if (cap && used !== null && used / cap >= 0.9 && st.attrs?.kind !== '백업')
      add('storage_full', used / cap >= 0.95 ? 'high' : 'medium', st.name + '이 거의 찼습니다', '용량 ' + cap + ' TB 중 ' + used + ' TB(' + Math.round(used / cap * 100) + '%)를 쓰고 있습니다. 저장된 데이터 ' + ins(st.id, 'stored_on').length.toLocaleString() + '건.', [st.id]);
    const bks = ins(st.id, 'backs_up', 'backup').sort((a, b) => String(b.attrs?.date).localeCompare(String(a.attrs?.date)));
    if (!bks.length) continue;
    const ok = bks.find(b => b.attrs?.status === '성공'), age = ok ? -left(ok.attrs.date) : null, failed = bks.filter(b => b.attrs?.status === '실패' && (!ok || b.attrs.date > ok.attrs.date));
    if (age === null || age > 14)
      add('backup_stale', 'high', st.name + ' 백업이 ' + (age === null ? '한 번도 성공하지 않았습니다' : age + '일째 멈춰 있습니다'), (ok ? '마지막으로 성공한 백업은 ' + ok.attrs.date + '입니다. ' : '') + '그 뒤 실패 ' + failed.length + '회. 그 사이 쓴 데이터는 사본이 없습니다.', [st.id, ...failed.slice(0, 4).map(b => b.id)]);
  }
  // 11) 보증이 끝났거나 곧 끝나는 서버
  for (const sv of g.nodes.filter(n => n.type === 'server')) {
    const n = left(sv.attrs?.warranty);
    if (n !== null && n <= 45) add('server_warranty', 'medium', sv.name + ' 보증이 ' + (n < 0 ? '끝났습니다' : '곧 끝납니다'), '보증 만료일 ' + sv.attrs.warranty + '(' + dd(n) + '). 이 서버에서 도는 서비스 ' + ins(sv.id, 'runs_on', 'service').length + '개, 지금까지 돌린 작업 ' + ins(sv.id, 'runs_on', 'job').length + '건.', [sv.id]);
  }
  // 12) 마지막 계산 작업이 실패한 채 남은 실행
  for (const r of g.nodes.filter(n => n.type === 'run')) {
    const jobs = ins(r.id, 'job_of', 'job').sort((a, b) => a.name.localeCompare(b.name));
    if (jobs.length && jobs.at(-1).attrs?.status === '실패') add('job_failed', 'medium', r.name + '의 계산 작업이 실패한 채 남아 있습니다', jobs.at(-1).name + ' 실패. 다시 돌린 기록이 없어 산출 데이터가 완전하지 않을 수 있습니다.', [r.id, jobs.at(-1).id]);
  }
  // 13) 한 원고의 그림들에 같은 파이프라인의 서로 다른 참조 데이터 · 환경 판이 섞인 경우
  for (const ms of g.nodes.filter(n => n.type === 'manuscript')) {
    const runs = [...new Set(ins(ms.id, 'part_of', 'figure').flatMap(runsOfFigure))], byPipe = new Map();
    for (const r of runs) for (const pipe of outs(r, 'uses', 'pipeline')) for (const kind of ['reference', 'environment']) for (const x of outs(r, 'uses', kind)) {
      const k = pipe.id + '|' + kind; if (!byPipe.has(k)) byPipe.set(k, { pipe, kind, by: new Map() });
      const m = byPipe.get(k).by; if (!m.has(x.id)) m.set(x.id, []); m.get(x.id).push(r);
    }
    for (const { pipe, kind, by } of byPipe.values()) if (by.size > 1)
      add('compute_mixed', 'medium', ms.name + '의 그림에 서로 다른 ' + (kind === 'reference' ? '참조 데이터 판' : '실행 환경') + '이 섞였습니다',
        pipe.name + ' — ' + [...by].map(([x, rs]) => name(g, x) + ': ' + rs.slice(0, 3).map(r => name(g, r)).join(' · ') + (rs.length > 3 ? ' 외 ' + (rs.length - 3) + '건' : '')).join(' / ') + '. 같은 조건으로 다시 돌리거나 Methods에 밝혀야 합니다.', [ms.id, pipe.id, ...by.keys(), ...[...by.values()].flat().slice(0, 6)]);
  }
  // 14) 한 그림에 쓰인 이미지의 촬영 설정이 서로 다르거나, 설정을 적지 않은 경우
  for (const f of g.nodes.filter(n => n.type === 'figure')) {
    const sessions = [...new Set(runsOfFigure(f).flatMap(r => ins(r, 'session_of').map(s => s.id)))].map(id => g.byId.get(id)), setups = new Map(), none = [];
    for (const s of sessions) { const st = outs(s.id, 'uses', 'imaging_setup'); if (!st.length) none.push(s); for (const x of st) { if (!setups.has(x.id)) setups.set(x.id, []); setups.get(x.id).push(s); } }
    if (setups.size > 1) add('imaging_mixed', 'medium', f.name + '에 서로 다른 촬영 설정의 이미지가 함께 쓰였습니다', [...setups].map(([x, ss]) => name(g, x) + ': ' + ss.map(s => s.name).join(' · ')).join(' / ') + '. 배율과 z 간격이 다르면 정량값을 그대로 비교하기 어렵습니다.', [f.id, ...setups.keys(), ...sessions.map(s => s.id)]);
    if (none.length) add('imaging_no_setup', 'medium', f.name + '에 쓰인 촬영의 설정 기록이 없습니다', names(none) + '의 촬영 설정을 적지 않았습니다. 같은 조건으로 다시 찍을 수 없습니다.', [f.id, ...none.map(s => s.id)]);
  }
  // 15) 마감: 계획서 · 보고서 · 원고 · 초록 · 학회 등록과 출장 · 윤리 승인 · 후속 조치
  for (const p of g.nodes.filter(n => n.type === 'proposal' && ['작성 중', '준비'].includes(n.attrs?.status))) {
    const n = left(p.attrs?.due); if (n === null || n < 0 || n > 35) continue;
    const open = ins(p.id, 'part_of', 'proposal_section').filter(x => x.attrs?.status !== '완료'), blank = open.filter(x => x.attrs?.status === '미작성');
    add('deadline_proposal', n <= 21 && blank.length ? 'high' : 'medium', p.name.split(' · ')[0] + ' 계획서 접수 마감까지 ' + dd(n), '접수 마감 ' + p.attrs.due + '. 끝나지 않은 항목 ' + open.length + '개' + (blank.length ? ', 그중 손대지 않은 것: ' + blank.map(x => x.name.replace(p.name.split(' · ')[0] + ' ', '')).join(', ') : '') + '.', [p.id, ...open.map(x => x.id)]);
  }
  for (const x of g.nodes.filter(n => n.type === 'grant_report' && n.attrs?.status !== '제출 완료')) {
    const n = left(x.attrs?.due); if (n === null || n > 35) continue;
    add('deadline_report', n <= 14 ? 'high' : 'medium', x.name + ' 마감까지 ' + dd(n), '마감 ' + x.attrs.due + ', 지금 상태 ' + x.attrs.status + '. 작성 ' + names(outs(x.id, 'authored_by')) + '.', [x.id, ...outs(x.id, 'report_of').map(y => y.id)]);
  }
  for (const ms of g.nodes.filter(n => n.type === 'manuscript' && n.attrs?.due)) {
    const n = left(ms.attrs.due); if (n === null || n > 40) continue;
    const open = ins(ms.id, 'part_of', 'manuscript_section').filter(x => x.attrs?.status !== '완료');
    const comments = ins(ms.id, 'covers', 'review_comment').filter(x => x.attrs?.status !== '완료'), untouched = comments.filter(x => x.attrs?.status === '미대응');
    add('deadline_manuscript', n <= 21 && (untouched.length || open.some(x => x.attrs?.status === '초안')) ? 'high' : 'medium', ms.name + ' ' + (ms.attrs.status === '수정 중' ? '수정본' : ms.attrs.status === '투고 준비' ? '투고' : '') + ' 기한까지 ' + dd(n),
      '기한 ' + ms.attrs.due + '.' + (open.length ? ' 끝나지 않은 섹션: ' + open.map(x => x.name.replace(ms.name + ' ', '') + '(' + x.attrs.status + ')').join(', ') + '.' : '') + (comments.length ? ' 남은 심사 의견 ' + comments.length + '건(손대지 않은 것 ' + untouched.length + '건).' : ''), [ms.id, ...open.map(x => x.id), ...untouched.map(x => x.id)]);
  }
  for (const a of g.nodes.filter(n => n.type === 'abstract' && ['작성 중', '미제출'].includes(n.attrs?.status))) {
    const n = left(a.attrs?.due); if (n === null || n < 0 || n > 30) continue;
    add('deadline_abstract', n <= 10 ? 'high' : 'medium', names(outs(a.id, 'submitted_to')) + ' 초록 마감까지 ' + dd(n), a.name + ' — 상태 ' + a.attrs.status + ', 초록 마감 ' + a.attrs.due + '.', [a.id, ...outs(a.id, 'submitted_to').map(x => x.id)]);
  }
  for (const cf of g.nodes.filter(n => n.type === 'conference')) {
    const n = left(cf.attrs?.start); if (n === null || n < 0 || n > 30) continue;
    const reg = ins(cf.id, 'attends', 'registration').filter(x => x.attrs?.status === '미등록'), trip = ins(cf.id, 'attends', 'trip').filter(x => x.attrs?.status === '신청 전');
    if (!reg.length && !trip.length) continue;
    const people = list => [...new Set(list.flatMap(x => outs(x.id, 'attendee').map(p => p.name)))].join(', ');
    add('conference_prep', n <= 10 ? 'high' : 'medium', cf.name + '까지 ' + dd(n) + ', 준비가 덜 됐습니다', (reg.length ? '등록 안 한 사람: ' + people(reg) + (left(cf.attrs.early_due) < 0 ? '(사전등록 마감 ' + cf.attrs.early_due + ' 지남)' : '') + '. ' : '') + (trip.length ? '출장 신청 전: ' + people(trip) + '.' : ''), [cf.id, ...reg.map(x => x.id), ...trip.map(x => x.id)]);
  }
  for (const e of g.nodes.filter(n => n.type === 'ethics')) {
    const n = left(e.attrs?.expiry); if (n === null || n > 45) continue;
    const projects = ins(e.id, 'approved_under', 'project');
    add('ethics_expiring', n <= 30 ? 'high' : 'medium', e.name + ' 승인이 ' + (n < 0 ? '끝났습니다' : '곧 끝납니다(' + dd(n) + ')'), '만료일 ' + e.attrs.expiry + '. 이 승인으로 수행하는 과제 ' + projects.length + '개: ' + names(projects.map(p => ({ name: p.name.split(' · ')[0] })), 12) + '. 갱신 전에는 해당 실험을 할 수 없습니다.', [e.id, ...projects.map(p => p.id)]);
  }
  const overdue = g.nodes.filter(n => n.type === 'action_item' && n.attrs?.status === '열림' && (left(n.attrs?.due) ?? 0) < 0);
  if (overdue.length) add('action_overdue', 'medium', '기한이 지난 랩미팅 후속 조치 ' + overdue.length + '건', overdue.slice(0, 4).map(x => x.name.split(' · ')[1] + '(' + names(outs(x.id, 'managed_by')) + ', 기한 ' + x.attrs.due + ')').join(' / ') + (overdue.length > 4 ? ' 외 ' + (overdue.length - 4) + '건' : '') + '.', overdue.slice(0, 8).map(x => x.id));
  // 16) 투고했거나 투고를 앞둔 원고의 데이터 공개 등록
  for (const d of g.nodes.filter(n => n.type === 'data_deposit' && n.attrs?.status === '미등록')) {
    const ms = outs(d.id, 'part_of', 'manuscript')[0];
    if (ms && ['투고 준비', '심사 중', '수정 중'].includes(ms.attrs?.status)) add('deposit_missing', 'medium', ms.name + '의 데이터를 아직 공개 저장소에 등록하지 않았습니다', '원고 상태 ' + ms.attrs.status + ', 등록할 곳 ' + d.attrs.archive + '. 대상 데이터 ' + names(outs(d.id, 'deposit_of')) + '.', [d.id, ms.id]);
  }

  // ── 0.10.0에서 더한 점검 ──
  // 17) 만료된 교육. 만료 뒤에도 그 사람이 한 실행이 있으면 함께 알립니다.
  for (const tr of g.nodes.filter(n => n.type === 'training' && n.attrs?.expiry)) {
    const n = left(tr.attrs.expiry); if (n === null || n > 21) continue;
    const p = outs(tr.id, 'belongs_to')[0], exp = date(tr.attrs.expiry);
    const after = p && n < 0 ? ins(p.id, 'performed_by', 'run').filter(r => (date(r.attrs?.date) ?? 0) > exp) : [];
    add('training_expired', n < 0 && after.length ? 'high' : 'medium', tr.name.replace(' · ', '님의 ') + (n < 0 ? '이 만료됐습니다' : ' 만료까지 ' + dd(n)), '만료일 ' + tr.attrs.expiry + '.' + (after.length ? ' 만료 뒤 수행한 실행 ' + after.length + '건: ' + names(after) + '.' : ''), [tr.id, ...(p ? [p.id] : []), ...after.slice(0, 5).map(r => r.id)]);
  }
  // 18) 곧 끝나는 소프트웨어 라이선스와 계약
  for (const x of g.nodes.filter(n => ['license', 'agreement'].includes(n.type) && n.attrs?.expiry)) {
    const n = left(x.attrs.expiry); if (n === null || n > 50) continue;
    const projects = outs(x.id, 'covers', 'project');
    add(x.type === 'license' ? 'license_expiring' : 'agreement_expiring', n <= 21 ? 'high' : 'medium', x.name + (n < 0 ? '이(가) 끝났습니다' : ' 만료까지 ' + dd(n)), '만료일 ' + x.attrs.expiry + (x.attrs.seats ? ', ' + x.attrs.seats : '') + '.' + (projects.length ? ' 해당 과제 ' + projects.map(p => p.name.split(' · ')[0]).join(', ') + '.' : '') + ' 담당 ' + names(outs(x.id, 'managed_by')) + '.', [x.id, ...projects.map(p => p.id)]);
  }
  // 19) 연구비: 마감이 가까운데 집행이 낮거나, 거의 다 쓴 과제
  for (const f of g.nodes.filter(n => n.type === 'fund')) {
    const rate = num(f.attrs?.rate), n = left(f.attrs?.due), p = outs(f.id, 'fund_of')[0]; if (rate === null || n === null || n < 0) continue;
    if (rate < 60 && n <= 60) add('fund_low_rate', rate < 45 ? 'high' : 'medium', f.name + ' 집행률 ' + rate + '%, 집행 마감까지 ' + dd(n), '예산 ' + f.attrs.budget + ' 중 ' + f.attrs.spent + ' 집행. 남은 기간에 쓰지 못하면 반납하거나 이월 승인을 받아야 합니다.', [f.id, ...(p ? [p.id] : [])]);
    if (rate >= 95) { const waiting = p ? ins(p.id, 'charged_to', 'purchase').filter(x => x.attrs?.status !== '입고 완료') : []; add('fund_exhausted', 'medium', f.name + '를 거의 다 썼습니다(' + rate + '%)', '예산 ' + f.attrs.budget + ' 중 ' + f.attrs.spent + ' 집행.' + (waiting.length ? ' 이 과제로 걸린 구매 요청: ' + names(waiting) + '.' : ''), [f.id, ...(p ? [p.id] : []), ...waiting.map(x => x.id)]); }
  }
  // 20) 특허 출원 전에 내용이 공개된 경우(투고 · 프리프린트 · 학회 발표)
  for (const pt of g.nodes.filter(n => n.type === 'patent' && n.attrs?.status === '출원 준비')) {
    const open = outs(pt.id, 'covers', 'manuscript').filter(ms => ['심사 중', '수정 중', '게재 승인'].includes(ms.attrs?.status)), talks = open.flatMap(ms => ins(ms.id, 'covers', 'abstract').filter(a => ['채택', '발표 완료'].includes(a.attrs?.status)));
    if (open.length) add('patent_after_disclosure', 'high', '특허 "' + pt.name + '"을 출원하기 전에 내용이 공개되고 있습니다', '관련 원고 ' + open.map(ms => ms.name + '(' + ms.attrs.status + ')').join(', ') + (talks.length ? ', 학회 초록 ' + names(talks) : '') + '. 공개된 뒤에는 출원이 제한될 수 있습니다.', [pt.id, ...open.map(x => x.id), ...talks.map(x => x.id)]);
  }
  // 21) 다가오는 학위 심사
  for (const d of g.nodes.filter(n => n.type === 'degree_milestone' && n.attrs?.status === '예정')) {
    const n = left(d.attrs?.date); if (n === null || n < 0 || n > 35) continue;
    const ms = outs(d.id, 'covers', 'manuscript'), open = ms.flatMap(m => ins(m.id, 'part_of', 'manuscript_section').filter(x => x.attrs?.status !== '완료'));
    add('degree_soon', 'medium', d.name + '까지 ' + dd(n), '날짜 ' + d.attrs.date + '.' + (ms.length ? ' 근거 원고 ' + names(ms) + (open.length ? '에 끝나지 않은 섹션 ' + open.length + '개.' : '.') : ''), [d.id, ...outs(d.id, 'belongs_to').map(x => x.id), ...ms.map(x => x.id)]);
  }

  // 조치를 이미 실행한 문제는 그 표시를 함께 돌려줍니다(문제 자체는 원인이 해결될 때까지 남습니다).
  // 말로 알린 장비 상태(state)는 조치 결과가 아니므로 '처리됨'으로 치지 않습니다.
  for (const i of issues) { const f = i.action && g.byId.get(i.action.target)?.flags; i.handled = f ? Object.entries(f).filter(([k]) => k !== 'state' && k !== 'state_note').map(([, v]) => v).join(', ') : ''; i.area = ISSUE_AREA[i.kind] || 'experiment'; }
  const rank = { high: 0, medium: 1 };
  return issues.sort((a, b) => (!!a.handled - !!b.handled) || rank[a.severity] - rank[b.severity]);
}

// 화면과 답변에 쓰는 요약 숫자입니다.
export const stats = onto => memoOn(onto, 'stats', () => counts(onto));
function counts(onto) {
  const count = (list, s) => list.filter(x => x.status === s).length;
  const byType = Object.fromEntries(Object.keys(TYPES).map(t => [t, onto.entities.filter(e => e.type === t && e.status === 'confirmed').length]));
  return { entities: count(onto.entities, 'confirmed'), relations: count(onto.relations, 'confirmed'), proposed: count(onto.entities, 'proposed') + count(onto.relations, 'proposed'), byType, relationTypes: Object.keys(RELATIONS).length };
}

// 인증 상태입니다. NVIDIA Auto Ontology(Apache-2.0)의 Term 인증 집계(certified · partial · pending)를 객체에 옮겼습니다.
// 객체 자신과 그 객체에 붙은 관계가 모두 사람의 확인을 받았으면 certified, 일부만이면 partial, 하나도 없으면 pending입니다.
export function certification(onto, id) {
  const e = onto.entities.find(x => x.id === id);
  if (!e || e.status === 'rejected') return null;
  const rels = onto.relations.filter(r => r.status !== 'rejected' && (r.from === id || r.to === id));
  const total = 1 + rels.length, ok = (e.status === 'confirmed' ? 1 : 0) + rels.filter(r => r.status === 'confirmed').length;
  return ok === total ? 'certified' : ok === 0 ? 'pending' : 'partial';
}

// 이 객체의 변화가 닿는 하류(데이터 · 결과 · 그림)입니다. 자동으로 무효 처리하지 않고 '검토 대상'으로만 표시할 때 씁니다.
export function downstreamForReview(onto, id) {
  const g = view(onto), target = g.byId.get(id);
  if (!target) return [];
  // 로트는 유효기간이 지난 뒤에 쓴 실행에서 나온 것만 검토 대상입니다(만료 전에 쓴 실행의 결과는 그대로 둡니다).
  const exp = target.type === 'lot' ? date(target.attrs?.expiry) : null;
  const starts = exp === null ? [id] : g.inn(id).filter(e => e.type === 'uses').map(e => e.from).filter(r => (date(g.byId.get(r)?.attrs?.date) ?? 0) > exp);
  const out = new Set();
  for (const s of starts) for (const x of walk(g, s, [['out', 'generates'], ['in', 'inputs'], ['out', 'analyzed_into'], ['out', 'shown_in'], ...(exp === null ? DOWNSTREAM : [])]).nodeIds)
    if (x !== id && ['dataset', 'result', 'figure'].includes(g.byId.get(x)?.type)) out.add(x);
  return [...out];
}
