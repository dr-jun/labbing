// 온톨로지 보기, 기록, 그리고 대화 카드가 함께 쓰는 조각들입니다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { TYPES, RELATIONS, ATTRS, CATEGORIES, GROUPS, subcatOf, subcatsOf, classOf } from '../shared/schema.mjs';
import { view } from '../shared/graph.mjs';
import { dossier } from '../shared/dossier.mjs';
import { kindOfType } from '../shared/bots.mjs';
import { Graph } from './Graph';
import { Ic } from './icons';
import { AreaMap, TypeMap, Tree } from './Maps';
import { ProgressView } from './Progress';
import { TalkLog } from './Direct';
import { PART_OF } from '../shared/progress.mjs';
import { FACE_ON, nav } from './go';
import { Token, TypeIcon, statusOf, spriteOf, typeSprite } from './sprites';
import type { Entity, Issue, Relation, Workspace } from './types';

export const T = TYPES as Record<string, { label: string; group: string; cat: string }>;
// 볼 권한이 없는 영역의 표지입니다.
export const Lock = () => <svg className="lock" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-label="볼 권한 없음"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>;
export const R = RELATIONS as Record<string, { label: string }>;
export const A = ATTRS as Record<string, Record<string, string>>;
export type Act = (type: string, payload: Record<string, unknown>, done?: string) => Promise<string | null>;
export const memberName = (w: Workspace, id?: string) => w.members.find(m => m.id === id)?.name || (id?.startsWith('ai:') ? 'AI' : '담당자');
export const entityName = (w: Workspace, id: string) => w.onto.entities.find(e => e.id === id)?.name || id;

// 시그니처: 실행 · 시료 · 데이터 · 로트 같은 ID를 시료 튜브 라벨처럼 고정폭 라벨로 표기합니다(R-014, S-031, lot C4-2291).
const ID = /(\blot [A-Z0-9]+-\d+|\b[A-Z][A-Z0-9]{0,3}-\d{2,5}(?:-\d{1,3})?[A-Z]?\b|\bFigure \d+[A-Z]?\b|\bv\d+\b)/g;
// link를 주면(메신저의 말풍선) ID가 가리키는 객체가 하나로 정해질 때 눌러서 그 객체로 갈 수 있습니다.
// 찾은 것의 순서: 이름이 똑같은 것 → 논문 · 과제 · 사람처럼 먼저 떠올리는 것 → 그림 · 실험 · 시약 → 버전 · 로트 · 파일처럼 딸린 것. 이름에 든 것이 속성에만 든 것보다 앞입니다.
const FIRST = ['manuscript', 'project', 'person', 'proposal'], THEN = ['figure', 'run', 'result', 'protocol', 'reagent', 'equipment', 'room'];
const rank = (e: Entity, q: string) => { const n = e.name.toLowerCase(); return (n === q ? 0 : n.includes(q) ? 10 : 20) + (FIRST.includes(e.type) ? 0 : THEN.includes(e.type) ? 1 : 2); };
export function withIds(text: string, link?: (token: string) => (() => void) | undefined) {
  const parts = String(text).split(ID);
  return parts.map((p, i) => { if (!(i % 2)) return p; const go = link?.(p); return go ? <button key={i} className="id is-link" onClick={go}>{p}</button> : <span key={i} className="id">{p}</span>; });
}

export function AnswerGraph({ w, ids, edges, open }: { w: Workspace; ids: string[]; edges: Relation[]; open: (id: string) => void }) {
  const set = new Set(ids);
  const nodes = w.onto.entities.filter(e => set.has(e.id) && e.status === 'confirmed');
  const es = edges.length ? edges : w.onto.relations.filter(r => r.status === 'confirmed' && set.has(r.from) && set.has(r.to));
  return <div className="answer-graph"><Graph nodes={nodes} edges={es} onSelect={open} /><p className="hint">항목을 누르면 관계도에서 근거 문장과 관계를 볼 수 있습니다.</p></div>;
}

export function IssueList({ w, issues, act, open }: { w: Workspace; issues: Issue[]; act: Act; open: (id: string) => void }) {
  return (
    <ul className="issues">
      {issues.map(i => {
        const action = w.onto.actions.find(a => a.issueId === i.id && a.status !== 'rejected');
        return (
          <li key={i.id} className={'issue ' + i.severity}>
            <div className="issue-main">
              <b>{i.title}</b>
              <p>{i.detail}</p>
              <div className="refs">{i.nodes.map(id => <button key={id} className="ref" onClick={() => open(id)}>{entityName(w, id)}</button>)}</div>
            </div>
            <div className="issue-side">
              {i.handled && <span className="state done">{i.handled}</span>}
              {!i.handled && i.action && !action && w.myRole !== 'viewer' && <button className="primary sm" onClick={() => act('action.propose', { issueId: i.id })}>{i.action.label}</button>}
              {!i.handled && action && <span className="state">{action.status === 'pending' ? '승인 대기' : action.status === 'approved' ? '승인됨 · 실행 대기' : '실행됨'}</span>}
              {!i.action && !i.handled && <span className="state muted">담당자 확인 필요</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ───────── 온톨로지 ─────────
// 온톨로지 화면입니다. 대분류 → 영역 → 하위 카테고리 → 객체로 내려가고, 어느 단계에서든 연결 그래프가 가운데에 있습니다.
// 처음: 영역 지도(영역 16개와 그 사이의 관계). 영역: 종류 지도(그 영역의 종류와 관계, 이어진 영역). 객체: 연결 트리(그 객체에서 따라 내려가는 구성).
type Cat = { id: string; group: string; label: string; desc: string; bands: [string, string[]][] };
const CATS = CATEGORIES as unknown as Cat[];
const GS = GROUPS as { id: string; label: string; desc: string }[];
const TYPES_OF = (cat: string) => CATS.find(c => c.id === cat)!.bands.flatMap(b => b[1]);
type Sub = { key: string; type: string; class: string | null; label: string; band: string };

export function Ontology({ w, focus, setFocus, talk, want }: { w: Workspace; focus?: string; setFocus: (id?: string) => void; talk: (id: string) => void; want?: { area?: string; sub?: string; progress?: boolean } | null }) {
  const [area, setArea] = useState<string | undefined>();
  const [sub, setSub] = useState<string | undefined>();          // 하위 카테고리: 'person:교수' 또는 'training'
  const [query, setQuery] = useState('');
  // 고침 11(공동연구자 의견 8): 영역 지도 대신 '과제별 진행'으로 볼 수 있고, 원고 섹션처럼 무엇에 딸린 종류는 과제 아래로 펼쳐 보는 것이 기본입니다.
  const [progress, setProgress] = useState(false), [flat, setFlat] = useState(false);
  useEffect(() => { if (!want) return; setFocus(undefined); setQuery(''); setArea(want.area); setSub(want.sub); setProgress(!!want.progress); }, [want]);
  const g = useMemo(() => view(w.onto), [w.onto]);
  const ix = useMemo(() => {
    const live = w.onto.entities.filter(e => e.status !== 'rejected'), byId = new Map(live.map(e => [e.id, e]));
    const rels = w.onto.relations.filter(r => r.status !== 'rejected' && byId.has(r.from) && byId.has(r.to));
    const near = new Map<string, Relation[]>();
    for (const r of rels) { for (const id of [r.from, r.to]) { if (!near.has(id)) near.set(id, []); near.get(id)!.push(r); } }
    const count: Record<string, number> = {}, subCount: Record<string, number> = {};
    for (const e of live) { count[e.type] = (count[e.type] || 0) + 1; const k = subcatOf(e); subCount[k] = (subCount[k] || 0) + 1; }
    // 종류 사이의 관계 수와 영역 사이의 관계 수
    const pair = new Map<string, { type: string; from: string; to: string; n: number }>(), link = new Map<string, number>();
    const first: Record<string, Entity> = {};      // 하위 카테고리의 대표 객체(구성원 분류의 얼굴에 씁니다)
    for (const e of live) { const k = subcatOf(e); if (!first[k]) first[k] = e; }
    for (const r of rels) {
      const ea = byId.get(r.from)!, eb = byId.get(r.to)!, a = subcatOf(ea), b = subcatOf(eb), k = r.type + '|' + a + '|' + b;
      const x = pair.get(k) || { type: r.type, from: a, to: b, n: 0 }; x.n++; pair.set(k, x);
      const ca = T[ea.type].cat, cb = T[eb.type].cat; if (ca !== cb) { link.set(ca + '|' + cb, (link.get(ca + '|' + cb) || 0) + 1); link.set(cb + '|' + ca, (link.get(cb + '|' + ca) || 0) + 1); }
    }
    const open: Record<string, number> = {}; for (const i of w.issues) if (!i.handled) open[i.area || 'experiment'] = (open[i.area || 'experiment'] || 0) + 1;
    return { live, byId, rels, near, count, subCount, first, pair: [...pair.values()], link, open };
  }, [w.onto, w.issues]);
  const sel = focus ? ix.byId.get(focus) : undefined;
  // 관계도에서 연 것을 사용성 평가 창에 알립니다(src/Usability.tsx '관계도' 과업).
  useEffect(() => { if (focus) window.dispatchEvent(new CustomEvent('labbing:seen', { detail: 'graph:' + focus })); }, [focus]);
  const subKey = sel ? subcatOf(sel) : sub, subType = subKey?.split(':')[0], subClass = subKey?.includes(':') ? subKey.slice(subKey.indexOf(':') + 1) : null;
  const cat = sel ? T[sel.type].cat : subType ? T[subType].cat : area;
  const q = query.trim().toLowerCase();
  const list = useMemo(() => {
    if (!q && !subType) return [];
    return ix.live.filter(e => (!subType || (e.type === subType && (!subClass || classOf(e) === subClass))) && (!q || e.name.toLowerCase().includes(q) || Object.values(e.attrs || {}).some(v => String(v).toLowerCase().includes(q)))).sort((a, b) => q ? rank(a, q) - rank(b, q) : 0).slice(0, 120);
  }, [ix, subType, subClass, q]);
  const subs = (c: string) => (subcatsOf(c) as Sub[]).filter(x => ix.subCount[x.key]);
  const schema = useMemo(() => {
    if (!cat) return null;
    const types = (subcatsOf(cat) as Sub[]).filter(x => ix.subCount[x.key]).map(x => x.key), inside = new Set(types);
    const pairs = ix.pair.filter(x => inside.has(x.from) || inside.has(x.to)).sort((a, b) => (Number(inside.has(b.from) && inside.has(b.to)) - Number(inside.has(a.from) && inside.has(a.to))) || b.n - a.n);
    return { types, pairs, inside };
  }, [ix, cat]);
  const countOf = (c: string) => TYPES_OF(c).reduce((n, t) => n + (ix.count[t] || 0), 0);
  // 왼쪽 메뉴에서 지금 보는 자리가 가려져 있으면 그 자리까지 메뉴를 내립니다.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => { navRef.current?.querySelector('.sub-type.on, .area.on')?.scrollIntoView({ block: 'nearest' }); }, [subKey, cat]);
  const go = (a?: string, s?: string) => { setArea(a); setSub(s); setFocus(undefined); setQuery(''); setProgress(false); };
  const goSub = (key: string) => go(T[key.split(':')[0]].cat, key);
  const labelOf = (key: string) => key.includes(':') ? key.slice(key.indexOf(':') + 1) : T[key].label;
  // 구성원 분류는 그 직군의 첫 사람 얼굴을, 그 밖에는 종류 그림을 씁니다.
  const iconOf = (key: string) => key.startsWith('person:') && ix.first[key] ? spriteOf(ix.first[key]) : typeSprite(key.split(':')[0]);
  const SubIcon = ({ k, size }: { k: string; size: number }) => <img className="type-icon" src={`/sprites/${iconOf(k)}.webp`} alt="" width={size} height={size} loading="lazy" />;
  const here = CATS.find(c => c.id === cat), hereSub = subKey ? (subs(cat!).find(x => x.key === subKey)) : undefined;
  return (
    <section className="onto">
      <div className="onto-head">
        <div>
          <h1>연구실 관계도</h1>
          <p className="sub">사람 · 시약 · 실험 · 논문이 어떻게 이어져 있는지 봅니다. 기록 {w.stats.entities.toLocaleString()}개 · 연결 {w.stats.relations.toLocaleString()}개{w.stats.proposed ? ` · 확인 전 AI 제안 ${w.stats.proposed}건` : ''}</p>
        </div>
        <div className="tools"><span className="ps-seg" role="group" aria-label="보기"><button type="button" aria-pressed={!progress && !cat && !q} onClick={() => go()}>영역 지도</button><button type="button" aria-pressed={progress && !sel && !q} onClick={() => { go(); setProgress(true); }}>과제별 진행</button></span></div>
      </div>
      <label className="onto-find"><Ic name="search" size={22} /><input type="search" value={query} onChange={e => { setQuery(e.target.value); setFocus(undefined); }} placeholder="이름 · ID · 상태로 찾기 (예: TSLP)" aria-label="객체 찾기" /></label>
      <div className={'onto-body' + (sel ? ' is-entity' : '')}>
        <nav className="types" ref={navRef} aria-label="영역과 하위 카테고리">
          <button className={'all' + (!cat && !q && !progress ? ' on' : '')} onClick={() => go()} title="전체 영역"><TypeIcon type="project" size={22} /><span>전체 영역</span></button>
          {GS.map(gr => (
            <div key={gr.id} className="grp">
              <h3>{gr.label}</h3>
              {CATS.filter(c => c.group === gr.id).map(c => (
                <div key={c.id}>
                  {w.access[c.id] === 'none' ? <button className="area is-locked" disabled title={c.label + ' · 볼 권한이 없어요'}><TypeIcon type={TYPES_OF(c.id)[0]} size={22} /><span>{c.label}</span><Lock /></button> :
                  <button className={'area' + (cat === c.id && !subKey ? ' on' : '') + (cat === c.id ? ' is-open' : '')} onClick={() => go(c.id)} title={c.label + (w.drafts.includes(c.id) ? ' · 다듬는 중(바꿀 수 있는 사람에게만 보여요)' : '')}><TypeIcon type={TYPES_OF(c.id)[0]} size={22} /><span>{c.label}</span>{w.drafts.includes(c.id) && <i className="draft">다듬는 중</i>}{ix.open[c.id] ? <b className="dot" title={'확인할 문제 ' + ix.open[c.id] + '건'} /> : null}<em>{countOf(c.id).toLocaleString()}</em></button>}
                  {cat === c.id && c.bands.map(([band]) => { const items = subs(c.id).filter(x => x.band === band); return items.length ? (
                    <div key={band} className="band">
                      {c.bands.length > 1 && <h4>{band}</h4>}
                      {items.map(x => <button key={x.key} className={'sub-type' + (subKey === x.key ? ' on' : '')} onClick={() => go(c.id, x.key)}><SubIcon k={x.key} size={20} /><span>{x.label}</span><em>{ix.subCount[x.key].toLocaleString()}</em></button>)}
                    </div>
                  ) : null; })}
                </div>
              ))}
            </div>
          ))}
        </nav>
        <div className="onto-main">
          {sel ? (
            <div className="card canvas">
              <div className="crumb"><button className="link" onClick={() => go(T[sel.type].cat, subcatOf(sel))}>← {hereSub?.label || T[sel.type].label} 목록</button><span className="muted flow-key"><i>들어오는 것</i><b aria-hidden="true">→</b><i className="is-me">이 객체</i><b aria-hidden="true">→</b><i>나가는 것</i></span></div>
              <Tree key={sel.id} w={w} e={sel} g={g} onPick={setFocus} />
            </div>
          ) : progress && !q ? (
            <ProgressView w={w} g={g} onPick={setFocus} />
          ) : subType && !q && !flat && (subType in PART_OF || subType === 'manuscript' || subType === 'proposal') ? (
            <><div className="pg-switch"><span className="ps-seg" role="group" aria-label="보기"><button type="button" aria-pressed={true}>과제별로</button><button type="button" aria-pressed={false} onClick={() => setFlat(true)}>목록으로</button></span></div><ProgressView w={w} g={g} onPick={setFocus} only={subType} title={T[subType].label} /></>
          ) : (q || subType) ? (
            <div className="card objlist">
              {flat && subType && !q && (subType in PART_OF || subType === 'manuscript' || subType === 'proposal') && <div className="pg-switch"><span className="ps-seg" role="group" aria-label="보기"><button type="button" aria-pressed={false} onClick={() => setFlat(false)}>과제별로</button><button type="button" aria-pressed={true}>목록으로</button></span></div>}
              <div className="crumb"><b>{hereSub ? hereSub.label : subType ? T[subType].label : '찾은 객체'}</b><span className="muted">{here && !q ? here.label + ' › ' + hereSub?.band + ' · ' : ''}{list.length >= 120 ? '앞의 120개 · 더 좁혀 찾아보세요' : list.length + '개'}</span></div>
              {list.map(e => { const s = statusOf(e); return <button key={e.id} className="obj" onClick={() => setFocus(e.id)}><Token e={e} size={30} /><span className="id">{e.name}</span><small>{[!subType && T[e.type].label, e.attrs?.kind || e.attrs?.role || e.attrs?.date || e.attrs?.period || e.attrs?.title || e.attrs?.course, s.label || e.attrs?.due || e.attrs?.expiry, e.flags && Object.values(e.flags)[0]].filter(Boolean).join(' · ')}</small><em>{(ix.near.get(e.id) || []).length}</em></button>; })}
              {!list.length && <p className="muted">찾는 객체가 없습니다.</p>}
            </div>
          ) : here && schema ? (
            <div className="area-view">
              <div className="card canvas">
                <div className="crumb"><b>{here.label}</b><span className="muted">{GS.find(x => x.id === here.group)!.label} › {here.label} · {here.desc}</span></div>
                <TypeMap cat={here.id} types={schema.types} pairs={schema.pairs} count={ix.subCount} labelOf={labelOf} iconOf={iconOf} onType={goSub} onArea={c => go(c)} />
              </div>
              {here.bands.map(([band]) => { const items = subs(here.id).filter(x => x.band === band); return items.length ? (
                <div key={band} className="bandrow"><h4>{band}</h4><div className="tiles">{items.map(x => <button key={x.key} className="card tile" onClick={() => go(here.id, x.key)}><SubIcon k={x.key} size={40} /><b>{x.label}</b><em>{ix.subCount[x.key].toLocaleString()}</em></button>)}</div></div>
              ) : null; })}
              <RelTable pairs={schema.pairs} inside={schema.inside} go={goSub} labelOf={labelOf} iconOf={iconOf} />
            </div>
          ) : (
            <div className="card canvas">
              <div className="crumb"><b>영역 지도</b><span className="muted">왼쪽에서 오른쪽으로 읽습니다 · 선이 굵을수록 관계가 많습니다 · 영역을 누르면 그 안이 열립니다</span></div>
              <AreaMap count={countOf} link={ix.link} open={ix.open} onPick={c => go(c)} locked={CATS.filter(c => w.access[c.id] === 'none').map(c => c.id)} drafts={w.drafts} />
            </div>
          )}
        </div>
        {sel && <aside className="card panel"><EntitySide w={w} e={sel} rels={ix.near.get(sel.id) || []} byId={ix.byId} onPick={setFocus} talk={talk} /></aside>}
      </div>
    </section>
  );
}

// 한눈에 보는 구성: 관계를 따라가야 나오는 것까지 종류별로 묶어 보여 줍니다(shared/dossier.mjs).
export function Dossier({ w, id, g, onPick, max = 12 }: { w: Workspace; id: string; g?: ReturnType<typeof view>; onPick: (id: string) => void; max?: number }) {
  const [all, setAll] = useState(false);
  const d = useMemo(() => dossier(w.onto, id, g || view(w.onto), 6), [w.onto, id, g]);
  const byId = (g || view(w.onto)).byId as Map<string, Entity>;
  if (!d || !d.sections.length) return null;
  // 이 객체에 딸린 것(원고의 섹션, 계획서의 항목)은 이름 앞의 되풀이를 떼고, 상태가 있으면 함께 적습니다.
  const self = byId.get(id)!.name.split(' · ')[0];
  const shown = all ? d.sections : d.sections.slice(0, max);
  return (
    <div className="dossier">
      {shown.map((s: { label: string; total: number; ids: string[] }) => (
        <div key={s.label} className="dz">
          <span className="dl">{s.label}{s.total > 1 && <em>{s.total.toLocaleString()}</em>}</span>
          <span className="dv">{s.ids.map(x => { const o = byId.get(x)!, st = o.attrs?.status; return <button key={x} className="chip" onClick={() => onPick(x)} title={o.name}><Token e={o} size={20} bare />{o.name.startsWith(self + ' ') ? o.name.slice(self.length + 1) : o.name}{st && <small>{st}</small>}</button>; })}{s.total > s.ids.length && <i className="muted">외 {(s.total - s.ids.length).toLocaleString()}</i>}</span>
        </div>
      ))}
      {d.sections.length > max && <button className="link more" onClick={() => setAll(!all)}>{all ? '접기' : '나머지 ' + (d.sections.length - max) + '가지 더 보기'}</button>}
    </div>
  );
}

// 영역 안팎의 관계 표: 어떤 종류가 어떤 종류와 무슨 관계로 몇 번 이어져 있는지
function RelTable({ pairs, inside, go, labelOf, iconOf }: { pairs: { type: string; from: string; to: string; n: number }[]; inside: Set<string>; go: (key: string) => void; labelOf: (key: string) => string; iconOf: (key: string) => string }) {
  const [all, setAll] = useState(false);
  const shown = all ? pairs : pairs.slice(0, 12);
  const end = (t: string) => <button className={'rt-end' + (inside.has(t) ? '' : ' is-out')} onClick={() => go(t)}><img className="type-icon" src={`/sprites/${iconOf(t)}.webp`} alt="" width={22} height={22} loading="lazy" />{labelOf(t)}{!inside.has(t) && <small>{T[t.split(':')[0]].group}</small>}</button>;
  return (
    <div className="card reltable">
      <div className="crumb"><b>이 영역의 관계</b><span className="muted">{pairs.length}가지 · 종류를 누르면 목록이 열립니다</span></div>
      {shown.map(x => <div key={x.type + x.from + x.to} className="rt-row">{end(x.from)}<span className="rt-rel">{R[x.type].label}</span>{end(x.to)}<em>{x.n.toLocaleString()}</em></div>)}
      {pairs.length > 12 && <button className="link more" onClick={() => setAll(!all)}>{all ? '접기' : '나머지 ' + (pairs.length - 12) + '가지 더 보기'}</button>}
    </div>
  );
}

// 객체 화면의 오른쪽: 무엇인지(이름 · 상태 · 속성), 확인할 문제, 원문 근거, 직접 관계. 가운데의 연결 트리가 구성을 보여 주므로 여기서는 되풀이하지 않습니다.
function EntitySide({ w, e, rels, byId, onPick, talk }: { w: Workspace; e: Entity; rels: Relation[]; byId: Map<string, Entity>; onPick: (id: string) => void; talk: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const doc = (id: string) => w.onto.documents.find(d => d.id === id);
  const attrs = Object.entries(e.attrs || {}).filter(([k, v]) => v && !['avatar', 'sprite'].includes(k));
  const s = statusOf(e), open = w.issues.filter(i => !i.handled && i.nodes.includes(e.id));
  const shown = all ? rels.slice(0, 200) : [];
  return (
    <div>
      <div className="panel-top"><Token e={e} size={72} />{FACE_ON && e.type === 'person' && w.myRole !== 'viewer' && (w.lead || e.id === w.persona.id) && <button className="ghost sm" onClick={() => nav.face(e.id)}>아바타 꾸미기</button>}<button className="ghost sm" onClick={() => talk(e.id)}>{kindOfType(e.type) ? 'Bot에게 말하기' : '이 기록에 묻기'}</button></div>
      <span className="type">{T[e.type].group} · {T[e.type].label}</span>
      <h2><span className="id">{e.name}</span></h2>
      <span className={'badge ' + e.status}>{e.status === 'proposed' ? 'AI 제안 · 확인 전' : e.status === 'confirmed' ? '확인됨' : '거절됨'}</span>
      {s.label && <span className={'badge state ' + s.level}>{s.label}</span>}
      {/* 말로 알린 장비 상태는 위의 상태 표시와 겹치므로, 언제 누가 뭐라고 했는지만 한 줄로 보여 줍니다. */}
      {e.flags && Object.entries(e.flags).filter(([k]) => k !== 'state' && k !== 'state_note').map(([k, f]) => <span key={k} className="badge state warn">{f}</span>)}
      {e.flags?.state && <span className="badge state warn">{e.flags.state.split(' · ')[1] || ''} 보고{e.flags.state_note ? ' · “' + e.flags.state_note + '”' : ''}</span>}
      {attrs.length > 0 && <dl className="attrs">{attrs.map(([k, v]) => <div key={k}><dt>{A[e.type]?.[k] || k}</dt><dd>{v}</dd></div>)}</dl>}
      {e.conflicts?.map((c, i) => <p key={i} className="conflict">상충: {A[e.type]?.[c.attr] || c.attr} “{c.value}”</p>)}
      {open.length > 0 && <div className="e-issues">{open.slice(0, 4).map(i => <p key={i.id}><i className={'dot ' + i.severity} /><b>{withIds(i.title)}</b><small>{withIds(i.detail)}</small></p>)}</div>}
      <h3>근거 기록 {e.sources.length}</h3>
      {e.sources.map((x, i) => <blockquote key={i}><p>{x.quote}</p><cite>{doc(x.docId)?.title}</cite></blockquote>)}
      <button className="link more" onClick={() => setAll(!all)}>{all ? '직접 관계 접기' : '직접 관계 ' + rels.length.toLocaleString() + '개 보기'}</button>
      {all && <ul className="rels">{shown.map(r => {
        const other = r.from === e.id ? r.to : r.from;
        return <li key={r.id} className={r.status}><span className="rl">{r.from === e.id ? R[r.type].label + ' →' : '← ' + R[r.type].label}</span><button className="ref" onClick={() => onPick(other)}>{byId.get(other)?.name || other}</button></li>;
      })}</ul>}
    </div>
  );
}

// 기록: 바꾼 일의 기록과, 사람끼리 주고받은 말(지시 · 부탁 · 답)의 기록. 주고받은 말은 보낸 사람과 받은 사람에게만 보입니다.
export function Log({ w, open }: { w: Workspace; open: (id: string) => void }) {
  const [tab, setTab] = useState<'audit' | 'talk'>('audit');
  return (
    <section className="log">
      <div className="log-h"><div><h1>기록</h1><p className="sub">{tab === 'audit' ? '누가 언제 무엇을 확인·승인·실행했는지 남깁니다.' : '누가 누구에게 무엇을 부탁했고, 언제 보고 어떻게 답했는지 남습니다. 보낸 사람과 받은 사람에게만 보입니다.'}</p></div>
        <span className="ps-seg" role="group" aria-label="기록 종류"><button type="button" aria-pressed={tab === 'audit'} onClick={() => setTab('audit')}>한 일</button><button type="button" aria-pressed={tab === 'talk'} onClick={() => setTab('talk')}>주고받은 말 {(w.relays || []).length}</button></span></div>
      {tab === 'talk' ? <TalkLog w={w} open={open} /> : !w.audit.length ? <p className="card empty">아직 남은 일이 없습니다. 확인 · 승인 · 주문 요청을 하면 누가 언제 했는지 여기에 쌓입니다.</p> : <ul className="card audit">{w.audit.map(a => (
        <li key={a.id}><time>{a.at.slice(5, 16).replace('T', ' ')}</time><b>{a.action}</b><span>{a.detail}</span><small>{memberName(w, a.actorId)}</small></li>
      ))}</ul>}
    </section>
  );
}
