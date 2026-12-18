// 과제별 진행(고침 11, 공동연구자 의견 8): 원고 섹션 · 계획서 항목을 한 줄 목록으로 내려 보지 않고, 과제 아이콘 아래로 펼쳐 봅니다.
// 과제 → 원고 · 계획서 · 보고서 · 초록 → 섹션 · Figure. 칸 하나가 섹션 하나이고, 색은 끝남 · 하는 중 · 아직입니다(shared/progress.mjs).
import { useEffect, useMemo, useState } from 'react';
import { Ic } from './icons';
import { PersonFace } from './Shell';
import { Token } from './sprites';
import { progressOf } from '../shared/progress.mjs';
import type { view } from '../shared/graph.mjs';
import type { Entity, Workspace } from './types';
import './daily.css';

type Step = 'done' | 'doing' | 'todo' | 'none';
type Part = { id: string; type: string; name: string; full: string; status: string; step: Step; who: string; note: string };
type Work = { id: string; kind: 'manuscript' | 'proposal' | 'grant_report' | 'abstract' | 'patent'; name: string; title: string; status: string; level: string; due: string; who: string; groups: { label: string; type: string; items: Part[] }[]; done: number; total: number; percent: number; step: Step };
type Proj = { id: string; name: string; code: string; title: string; lead: string; sub: string; runs: { total: number; doing: number; plan: number }; works: Work[]; open: number; late: number; due: string };
const KIND: Record<Work['kind'], string> = { manuscript: '원고', proposal: '계획서', grant_report: '보고서', abstract: '초록', patent: '특허' };
const STEP: Record<Step, string> = { done: '끝남', doing: '하는 중', todo: '아직', none: '' };
const left = (due: string, today: string) => { const d = Math.round((Date.parse(due) - Date.parse(today)) / 86400000); return d < 0 ? -d + '일 지남' : d === 0 ? '오늘' : d + '일 남음'; };
const Cells = ({ items }: { items: Part[] }) => <span className="pg-cells" aria-hidden="true">{items.map(x => <i key={x.id} className={'is-' + x.step} title={x.name + (x.status ? ' · ' + x.status : '')} />)}</span>;

// types를 주면 그 종류가 딸린 것만 보입니다(왼쪽 메뉴에서 '원고 섹션'을 골랐을 때).
export function ProgressView({ w, g, onPick, only, title }: { w: Workspace; g: ReturnType<typeof view>; onPick: (id: string) => void; only?: string; title?: string }) {
  const all = useMemo(() => progressOf(g, w.today) as Proj[], [g, w.today]), byId = g.byId as Map<string, Entity>;
  const faces = useMemo(() => new Map(w.onto.entities.filter(e => e.type === 'person').map(e => [e.name, e.attrs.avatar])), [w.onto.entities]);
  const list = useMemo(() => !only ? all.filter(p => p.works.length) : all.map(p => ({ ...p, works: p.works.filter(x => x.kind === only || x.groups.some(k => k.type === only)) })).filter(p => p.works.length), [all, only]);
  const [on, setOn] = useState<Set<string>>(new Set()), [more, setMore] = useState(false);
  // 처음에는 손이 가장 먼저 갈 과제 하나(종류를 골랐으면 그 종류가 모두 보이게 둘)를 펼쳐 둡니다.
  useEffect(() => { setOn(new Set(list.slice(0, only ? 3 : 1).flatMap(p => ['p:' + p.id, ...(p.works[0]?.groups.length ? ['w:' + p.works[0].id] : [])]))); setMore(false); }, [only]);
  const flip = (k: string) => setOn(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const busy = list.filter(p => p.open), rest = list.filter(p => !p.open), shown = more || !busy.length ? list : busy;
  return (
    <div className="card pg">
      <div className="crumb"><b>{title ? title + ' · 과제별로 보기' : '과제별 진행'}</b><span className="pg-key"><i className="is-done" />끝남<i className="is-doing" />하는 중<i className="is-todo" />아직</span></div>
      <ul className="pg-list">
        {shown.map(p => { const k = 'p:' + p.id, open = on.has(k), e = byId.get(p.id); return (
          <li key={k} className={'pg-p' + (open ? ' is-open' : '')}>
            <button type="button" className="pg-row" aria-expanded={open} onClick={() => flip(k)}>
              <span className="pg-ic">{e ? <Token e={e} size={40} bare /> : <img src="/sprites/proposal.webp" alt="" width={40} height={40} />}</span>
              <span className="pg-t"><b>{p.code && <em>{p.code}</em>}{p.title}</b><small>{[p.lead && p.lead + ' 책임', p.runs.total ? '실험 ' + p.runs.total + '건' + (p.runs.doing ? ' · 하는 중 ' + p.runs.doing : '') : p.sub].filter(Boolean).join(' · ')}</small></span>
              <span className="pg-sum">{(['manuscript', 'proposal', 'grant_report', 'abstract', 'patent'] as Work['kind'][]).map(t => { const l = p.works.filter(x => x.kind === t); return l.length ? <span key={t} className={'pg-tag' + (l.some(x => x.step !== 'done') ? '' : ' is-done')}>{KIND[t]}{l.length > 1 && ' ' + l.length}</span> : null; })}</span>
              <span className="pg-due">{p.late > 0 ? <em className="is-late">기한 지남 {p.late}</em> : p.due ? <><b>{left(p.due, w.today)}</b><small>{Number(p.due.slice(5, 7))}월 {Number(p.due.slice(8))}일 마감</small></> : <small>{p.open ? '마감 없음' : '모두 끝남'}</small>}</span>
              <Ic name="down" size={16} />
            </button>
            {open && <ul className="pg-works">
              {p.works.map(x => { const wk = 'w:' + x.id, wide = on.has(wk), main = x.groups[0]; return (
                <li key={x.id} className={'pg-w' + (wide ? ' is-open' : '')}>
                  <div className="pg-wrow">
                    <button type="button" className="pg-wmain" aria-expanded={x.groups.length ? wide : undefined} onClick={() => x.groups.length ? flip(wk) : onPick(x.id)}>
                      <span className="pg-ic sm">{byId.get(x.id) && <Token e={byId.get(x.id)!} size={30} bare />}</span>
                      <span className="pg-t"><b>{x.name}</b><small>{x.title || [KIND[x.kind], x.who].filter(Boolean).join(' · ')}</small></span>
                      {main && x.total > 0 && <span className="pg-bar"><Cells items={main.items} /><small>{main.label} {main.items.length}개 중 {main.items.filter(y => y.step === 'done').length}개 끝남</small></span>}
                      <span className={'state' + (x.step === 'done' ? ' done' : x.level === 'bad' ? ' bad' : '')}>{x.status}</span>
                      {x.due && x.step !== 'done' && <span className={'pg-d' + (x.due < w.today ? ' is-late' : '')}>{left(x.due, w.today)}</span>}
                      {x.groups.length > 0 && <Ic name="down" size={14} />}
                    </button>
                    <button type="button" className="pg-open" onClick={() => onPick(x.id)} title={x.name + ' 기록 보기'} aria-label={x.name + ' 기록 보기'}><Ic name="right" size={16} /></button>
                  </div>
                  {wide && <div className="pg-parts">{[...x.groups].sort((a, b) => Number(b.type === only) - Number(a.type === only)).map(gr => (
                    <div key={gr.label} className="pg-group"><h4>{gr.label}<em>{gr.items.some(y => y.step !== 'none') ? gr.items.filter(y => y.step === 'done').length + '/' + gr.items.length : gr.items.length}</em></h4>
                      <div className="pg-tiles">{gr.items.map(y => <button type="button" key={y.id} className={'pg-tile is-' + y.step} onClick={() => onPick(y.id)} title={y.full}><span className="pg-st"><i />{y.status || STEP[y.step] || y.note}</span><b>{y.name}</b><small>{y.who ? <><PersonFace avatar={faces.get(y.who)} size={16} />{y.who}</> : y.status ? y.note : ''}</small></button>)}</div></div>
                  ))}</div>}
                </li>
              ); })}
            </ul>}
          </li>
        ); })}
      </ul>
      {busy.length > 0 && rest.length > 0 && <button type="button" className="link more" onClick={() => setMore(!more)}>{more ? '접기' : `모두 끝난 과제 ${rest.length}개 더 보기`}</button>}
      {!list.length && <p className="muted">아직 원고나 계획서가 없습니다.</p>}
    </div>
  );
}
