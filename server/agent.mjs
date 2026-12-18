// 질문에 답하는 에이전트입니다. 판정 모델(Jev)은 어떤 질의를 쓸지만 고르고, 답의 내용은 온톨로지에서 정해진 규칙으로 계산합니다.
// 그래서 답에 나오는 모든 객체는 확인된 객체이고, 원문 근거까지 따라갈 수 있습니다. 키가 없으면 낱말 규칙으로 고릅니다.
import { ApiError } from './domain.mjs';
import { models, askJev, choice, jevChoice, modelName } from './models.mjs';
import { TYPES } from '../shared/schema.mjs';
import { view, lineage, impact, handover, findIssues, search, dayOf } from '../shared/graph.mjs';

export const TOOLS = {
  issues: '연구실의 누락·충돌 점검(프로토콜 버전 불일치, 재현 근거 없음, 재고 부족, 유효기간, 교정 만료, 예약 충돌)',
  lineage: '결과·데이터·시료가 어떤 실행·시료·프로토콜·로트·장비·사람·코드에서 나왔는지 출처 추적',
  impact: '로트·장비·프로토콜 버전·시료를 쓴 실행과 그 데이터·결과(영향 범위)',
  handover: '사람이 맡은 실행·시료·데이터·예약(인수인계 목록)',
  search: '이름으로 객체 찾기'
};

export function pickByRules(question, nodes, given) {
  const q = question.toLowerCase();
  // 이름 전체나 ID 토큰(R-014, S-031, C4-2291, PR-2027-02 같은 표기)이 질문에 있으면 언급한 것으로 봅니다. 대화가 이미 가려낸 것이 있으면 그것을 씁니다.
  const token = n => n.name.match(/\b[A-Z][A-Z0-9]{0,3}-\d{2,5}(?:-\d{1,3})?\b/)?.[0]?.toLowerCase();
  const mentioned = given?.length ? given : nodes.filter(n => q.includes(n.name.toLowerCase()) || (token(n) && q.includes(token(n))));
  const target = (types) => mentioned.find(n => types.includes(n.type));
  if (/인수인계|맡은|담당한|넘겨/.test(q) && target(['person'])) return { tool: 'handover', target: target(['person']).id, clear: /인수인계|넘겨/.test(q) };
  const USED = ['lot', 'equipment', 'microscope', 'protocol_version', 'sample', 'reagent', 'environment', 'reference', 'pipeline', 'imaging_setup', 'code_version'];
  if (/쓴|썼|쓰는|쓰고|사용|영향|문제가 되|어디에 쓰|누가/.test(q) && target(USED)) return { tool: 'impact', target: target(USED).id, clear: !/가장|제일|몇|얼마|언제|마지막|최근에 쓴|방법|담당|관리|책임/.test(q) };
  if (/어떻게|출처|어디서|재현|추적|나왔/.test(q) && target(['figure', 'result', 'dataset', 'sample', 'run'])) return { tool: 'lineage', target: target(['figure', 'result', 'dataset', 'sample', 'run']).id, clear: !/몇|얼마|언제|누가|메모|적혀|적힌/.test(q) };
  const asked = /점검|문제|누락|충돌|확인할|위험|이상/.test(q);
  if (asked || !mentioned.length) return { tool: mentioned.length ? 'search' : 'issues', target: mentioned[0]?.id || null, ...(asked && !mentioned.length ? { clear: true } : {}) };
  const t = mentioned[0];
  return { tool: ['person'].includes(t.type) ? 'handover' : ['figure', 'result', 'dataset'].includes(t.type) ? 'lineage' : ['lot', 'equipment', 'microscope', 'protocol_version'].includes(t.type) ? 'impact' : 'search', target: t.id };
}

async function pickByModel(question, nodes, ai) {
  return typeof ai?.pickAdapter === 'function' ? await ai.pickAdapter(question, nodes) : null;
}

const LABEL = id => TYPES[id]?.label || id;

// 질의 결과를 사람이 읽는 답으로 만듭니다. 문장은 정해진 틀이고, 값은 온톨로지에서 가져옵니다.
export function compose(o, pick, today) {
  const g = view(o), nm = id => g.byId.get(id)?.name || id;
  const list = (ids, type) => ids.filter(id => g.byId.get(id)?.type === type).map(nm);
  // 목록이 길면 앞의 몇 개와 건수만 보여 줍니다.
  const brief = (names, n = 6) => names.length > n ? names.slice(0, n).join(', ') + ' 외 ' + (names.length - n) + '건' : names.join(', ');
  if (pick.tool === 'issues') {
    const issues = findIssues(o, today);
    return { title: issues.length ? '확인이 필요한 문제 ' + issues.length + '건이 있습니다' : '지금 확인된 문제는 없습니다', lines: issues.slice(0, 6).map(i => i.title), issues, nodeIds: [...new Set(issues.flatMap(i => i.nodes))], edges: [] };
  }
  const target = pick.target && g.byId.get(pick.target);
  if (!target) {
    const found = search(o, pick.query || '');
    return { title: found.length ? '관련된 객체 ' + found.length + '개를 찾았습니다' : '질문에 해당하는 객체를 찾지 못했습니다', lines: found.slice(0, 8).map(n => LABEL(n.type) + ' · ' + n.name), nodeIds: found.map(n => n.id), edges: [] };
  }
  if (pick.tool === 'lineage') {
    const r = lineage(o, target.id), ids = r.nodeIds;
    // 그림의 숫자 하나를 짚어 물으면("Figure 2B의 41%는 어느 실험에서 나왔어?") 그 값이 적힌 결과 하나만 실행까지 따라갑니다.
    // 미션도 사람이 관계도를 뒤지지 않고 Bot이 온톨로지에서 찾아 알려 주게 했습니다(사용자 의견 2026-12-10).
    const ask = String(pick.query || '').match(/(\d+(?:\.\d+)?)\s*%/);
    if (ask) {
      const want = Number(ask[1]), near = x => Math.abs(Number(x) - want) < (ask[1].includes('.') ? 0.05 : 0.5);
      const hits = ids.map(id => g.byId.get(id)).filter(n => n?.type === 'result' && [...String(n.attrs?.value || '').matchAll(/(\d+(?:\.\d+)?)\s*%/g)].some(x => near(x[1])));
      if (hits.length === 1) {
        const res = hits[0], up = lineage(o, res.id), u = up.nodeIds, at = id => String(g.byId.get(id)?.attrs?.date || '');
        const runs = u.filter(id => g.byId.get(id)?.type === 'run').sort((a, b) => at(a).localeCompare(at(b)));
        const who = id => g.out(id).filter(e => e.type === 'performed_by').map(e => nm(e.to));
        const keep = new Set([target.id, ...u]), key = e => e.from + '>' + e.type + '>' + e.to;
        const edges = [...new Map([...r.edges, ...up.edges].filter(e => keep.has(e.from) && keep.has(e.to)).map(e => [key(e), e])).values()];
        const lines = [
          ask[1] + '%: ' + res.name + (res.attrs?.value ? ' · ' + res.attrs.value : ''), ...(list(u, 'dataset').length ? ['데이터: ' + brief(list(u, 'dataset'))] : []),
          ...runs.map(id => '실행: ' + [nm(id), at(id), ...who(id)].filter(Boolean).join(' · ')),
          ...[['장비', 'equipment'], ['시약 로트', 'lot'], ['프로토콜 버전', 'protocol_version'], ['코드 버전', 'code_version']].map(([k, t]) => [k, list(u, t)]).filter(([, v]) => v.length).map(([k, v]) => k + ': ' + brief(v))
        ];
        const from = runs.length ? runs.map(id => nm(id) + (at(id) ? '(' + at(id) + ')' : '')).join(', ') + ' 실험에서' : res.name + '에서';
        return { title: target.name + '의 ' + ask[1] + '%는 ' + from + ' 나왔습니다', lines, nodeIds: [...keep], edges, target: res.id };
      }
    }
    const lines = [
      ['분석 결과', list(ids, 'result').filter(n => n !== target.name)], ['데이터', list(ids, 'dataset')], ['실행', list(ids, 'run')], ['시료', list(ids, 'sample')], ['프로토콜 버전', list(ids, 'protocol_version')],
      ['시약 로트', list(ids, 'lot')], ['장비', list(ids, 'equipment')], ['현미경', list(ids, 'microscope')], ['촬영 설정', list(ids, 'imaging_setup')], ['이미지 데이터', list(ids, 'image_set')],
      ['분석 순서', list(ids, 'pipeline')], ['실행 환경', list(ids, 'environment')], ['참조 데이터', list(ids, 'reference')], ['수행', list(ids, 'person')], ['코드 버전', list(ids, 'code_version')]
    ].filter(([, v]) => v.length).map(([k, v]) => k + ': ' + brief(v));
    // 코드 버전이 없는 결과를 하나씩 드러냅니다(그림이면 그 그림에 쓰인 결과 모두).
    const g2 = view(o);
    for (const rid of ids.filter(id => g2.byId.get(id)?.type === 'result')) if (!g2.out(rid).some(e => e.type === 'reproduced_by')) lines.push(nm(rid) + ': 코드 버전 기록 없음 — 다시 만들 수 없습니다');
    for (const id of ids) { const f = g2.byId.get(id)?.flags?.review; if (f) lines.push(nm(id) + ': ' + f); }
    return { title: target.name + '은(는) 이렇게 나왔습니다', lines, nodeIds: ids, edges: r.edges };
  }
  if (pick.tool === 'impact') {
    const r = impact(o, target.id), ids = r.nodeIds;
    // 실행은 최근 것부터 보여 주고, 누가 주로 썼는지도 함께 알려 줍니다.
    const runIds = ids.filter(id => g.byId.get(id)?.type === 'run').sort((a, b) => String(g.byId.get(b).attrs?.date || '').localeCompare(String(g.byId.get(a).attrs?.date || '')));
    const runs = runIds.map(nm), data = list(ids, 'dataset'), res = list(ids, 'result');
    const who = new Map(); for (const id of runIds) for (const e of g.out(id).filter(e => e.type === 'performed_by')) who.set(e.to, (who.get(e.to) || 0) + 1);
    const users = [...who].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => nm(id) + ' ' + n + '회');
    return { title: target.name + '을(를) 쓴 실행 ' + runs.length + '건과 그 결과', lines: [runs.length && '최근 실행: ' + brief(runs), users.length && '주로 쓴 사람: ' + users.join(', '), data.length && '데이터: ' + brief(data), res.length && '분석 결과: ' + brief(res), list(ids, 'figure').length && '그림: ' + brief(list(ids, 'figure'))].filter(Boolean), nodeIds: ids, edges: r.edges };
  }
  if (pick.tool === 'handover') {
    const r = handover(o, target.id), ids = r.nodeIds;
    return { title: target.name + '님의 인수인계 목록입니다', lines: [
      '책임 과제: ' + (brief(r.projects.map(nm), 4) || '없음'), '담당 장비 · 절차: ' + (brief(r.duties.map(nm), 5) || '없음'),
      '최근 실행: ' + (brief(list(r.runs, 'run'), 6) || '없음') + (r.totalRuns > r.runs.length ? ' (전체 ' + r.totalRuns + '건)' : ''),
      '진행 중 데이터 · 결과: ' + (brief([...list(ids, 'dataset'), ...list(ids, 'result')], 6) || '없음'),
      '장비 예약: ' + (brief(r.reservations.map(nm), 4) || '없음'),
      '끝나지 않은 일: ' + (r.tasks.length ? brief(r.tasks.map(id => nm(id) + '(' + g.byId.get(id).attrs.status + ')'), 6) : '없음')], nodeIds: ids, edges: r.edges };
  }
  return { title: LABEL(target.type) + ' · ' + target.name, lines: [], nodeIds: [target.id], edges: [] };
}

export async function ask(o, question, options = {}) {
  const q = String(question || '').trim();
  if (!q || q.length > 500) throw new ApiError('질문은 1~500자로 입력해 주세요.');
  const nodes = view(o).nodes;
  const picked = (models(options).jevKey && await pickByModel(q, nodes, options)) || { ...pickByRules(q, nodes), model: 'rule' };
  const today = options.today || dayOf(o);
  return { question: q, tool: picked.tool, target: picked.target, router: picked.model, ...compose(o, { ...picked, query: q }, today) };
}
