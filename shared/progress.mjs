// 과제별 진행(0.24.0 뒤 고침 11, 공동연구자 의견): 원고 섹션 · 계획서 항목 · Figure처럼 무엇에 딸린 기록을 한 줄 목록이 아니라
// 과제 → 원고 · 계획서 · 보고서 · 초록 → 섹션으로 펼쳐 보게 묶습니다. 상태는 화면의 표지와 같은 셈(shared/status.mjs)을 씁니다.
import { statusAt } from './status.mjs';

// 딸린 기록의 종류 → 무엇에 딸렸는지(관계, 부모 종류)
export const PART_OF = {
  manuscript_section: ['part_of', 'manuscript'], figure: ['part_of', 'manuscript'], supplement: ['part_of', 'manuscript'], manuscript_version: ['version_of', 'manuscript'], data_deposit: ['part_of', 'manuscript'], review_comment: ['covers', 'manuscript'],
  proposal_section: ['part_of', 'proposal'], budget_item: ['part_of', 'proposal'], deliverable: ['part_of', 'proposal']
};
const DOING = /작성 중|초안|수정|검토|대응 중|등록 중|심사 중|준비|진행/;
// 한 칸의 단계: 끝남(done) · 하는 중(doing) · 아직(todo)
export const stepOf = (e, today) => { const s = statusAt(e, today), t = e.attrs?.status || ''; return s.level === 'ok' || /^출원$|탈락/.test(t) ? 'done' : /^미|열림|신청 전/.test(t) ? 'todo' : DOING.test(t) ? 'doing' : t ? 'todo' : 'none'; };
const short = (e, parent) => { const a = parent.name.split(' · ')[0] + ' '; return e.name.startsWith(a) ? e.name.slice(a.length) : e.name; };

export function progressOf(g, today) {
  const of = (id, type, rel) => g.inn(id).filter(r => !rel || r.type === rel).map(r => g.byId.get(r.from)).filter(e => e?.type === type);
  const out = (id, rel) => g.out(id).filter(r => r.type === rel).map(r => g.byId.get(r.to)).filter(Boolean);
  const part = (e, parent) => ({ id: e.id, type: e.type, name: short(e, parent), full: e.name, status: e.attrs?.status || '', step: stepOf(e, today), who: out(e.id, 'authored_by')[0]?.name || '', note: e.attrs?.legend || e.attrs?.pages || e.attrs?.amount || (e.attrs?.target ? '목표 ' + e.attrs.target + (e.attrs.done ? ' · 지금 ' + e.attrs.done : '') : '') || e.attrs?.kind || '' });
  const count = list => ({ done: list.filter(x => x.step === 'done').length, total: list.filter(x => x.step !== 'none').length });
  const work = (e, kind, groups, step) => {
    const s = statusAt(e, today), main = groups[0]?.items || [], c = count(main);
    return { id: e.id, kind, name: e.name, title: e.attrs?.title || '', status: e.attrs?.status || '', level: s.level, due: e.attrs?.due || '', who: (out(e.id, 'led_by')[0] || out(e.id, 'managed_by')[0] || out(e.id, 'authored_by')[0])?.name || '', groups: groups.filter(x => x.items.length), ...c, percent: c.total ? Math.round(c.done / c.total * 100) : Number(String(e.attrs?.progress || '').replace('%', '')) || (s.level === 'ok' ? 100 : 0), step: step || stepOf(e, today) };
  };
  const manuscript = m => work(m, 'manuscript', [['섹션', 'manuscript_section', 'part_of'], ['Figure', 'figure', 'part_of'], ['보충 자료', 'supplement', 'part_of'], ['데이터 공개', 'data_deposit', 'part_of'], ['심사 의견', 'review_comment', 'covers']].map(([label, type, rel]) => ({ label, type, items: of(m.id, type, rel).map(e => part(e, m)) })));
  const proposal = p => work(p, 'proposal', [['항목', 'proposal_section', 'part_of'], ['예산', 'budget_item', 'part_of'], ['성과 목표', 'deliverable', 'part_of']].map(([label, type, rel]) => ({ label, type, items: of(p.id, type, rel).map(e => part(e, p)) })));
  // 초록은 과제에 바로 이어졌거나, 그 초록이 다룬 원고의 과제에 딸립니다.
  const abstractsOf = p => [...of(p.id, 'abstract', 'covers'), ...of(p.id, 'manuscript', 'supported_by').flatMap(m => of(m.id, 'abstract', 'covers'))];
  const used = new Set(), take = list => list.filter(x => !used.has(x.id) && used.add(x.id));
  const late = x => x.due && x.due < today && x.step !== 'done';
  const projects = g.nodes.filter(n => n.type === 'project').map(p => {
    const runs = g.out(p.id).filter(r => r.type === 'contains').map(r => g.byId.get(r.to)).filter(e => e?.type === 'run');
    const works = [...take(of(p.id, 'manuscript', 'supported_by')).map(manuscript), ...take(of(p.id, 'proposal', 'awarded_as')).map(proposal), ...take(of(p.id, 'grant_report', 'report_of')).map(e => work(e, 'grant_report', [])), ...take(abstractsOf(p)).map(e => work(e, 'abstract', [])), ...take(of(p.id, 'patent', 'supported_by')).map(e => work(e, 'patent', []))];
    return { id: p.id, name: p.name, code: p.name.split(' · ')[0], title: p.name.split(' · ').slice(1).join(' · '), lead: out(p.id, 'led_by')[0]?.name || '', sub: [p.attrs?.funder, p.attrs?.period].filter(Boolean).join(' · '), runs: { total: runs.length, doing: runs.filter(r => ['실행', '검토'].includes(r.attrs?.status)).length, plan: runs.filter(r => r.attrs?.status === '계획').length }, works };
  });
  // 아직 과제가 되지 않은 계획서와, 과제에 이어지지 않은 원고 · 초록
  const rest = [...take(g.nodes.filter(n => n.type === 'proposal')).map(proposal), ...take(g.nodes.filter(n => n.type === 'manuscript')).map(manuscript), ...take(g.nodes.filter(n => n.type === 'abstract')).map(e => work(e, 'abstract', []))];
  if (rest.length) projects.push({ id: '', name: '새로 신청하는 과제', code: '', title: '새로 신청하는 과제', lead: '', sub: '아직 과제가 되지 않은 계획서와 초록', runs: { total: 0, doing: 0, plan: 0 }, works: rest });
  const KIND = { manuscript: 0, proposal: 1, grant_report: 2, abstract: 3, patent: 4 };
  for (const p of projects) {
    p.works.sort((a, b) => KIND[a.kind] - KIND[b.kind] || (a.due || '9').localeCompare(b.due || '9'));
    p.open = p.works.filter(x => x.step !== 'done').length; p.late = p.works.filter(late).length;
    p.due = p.works.filter(x => x.step !== 'done' && x.due && x.due >= today).map(x => x.due).sort()[0] || '';
  }
  // 지금 손이 가는 과제가 위로: 하는 중인 것이 있는 과제 → 마감이 가까운 순
  return projects.filter(p => p.works.length || p.runs.total).sort((a, b) => Number(b.open > 0) - Number(a.open > 0) || (a.due || '9').localeCompare(b.due || '9') || a.name.localeCompare(b.name));
}
