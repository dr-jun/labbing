// 실험노트(고침 11). ontology.labbing.app의 실험노트 화면을 그대로 옮겼습니다: 상태 흐름 띠 · 노트 목록 · 모눈 종이 한 쪽 · AI 검수 · 서명.
// 왼쪽은 노트 목록, 오른쪽은 실제 실험노트처럼 펼친 한 쪽입니다. 기록 Bot이 예약 · Lot · 장비 기록으로 초안을 쓰고, 사람은 관찰과 판단을 채워 서명하며,
// 작성자가 아닌 사람이 확인해 잠급니다. 노트의 바탕은 이 연구실의 실행 기록입니다(server/notebook.mjs).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api';
import { Ic, type IconName } from './icons';
import { AgentFace, Token } from './sprites';
import { PersonFace } from './Shell';
import { withIds, type Act } from './views';
import { NOTE_LABEL, NOTE_SECTIONS, NOTE_STATUS, NOTE_WHO, RUBRIC, dayParts } from '../shared/notebook.mjs';
import { josa, nim } from '../shared/text.mjs';
import type { Entity, NoteEntry, NoteJudge, NoteList, NoteRef, NoteRow, NoteStatus, Workspace } from './types';
import './notebook.css';

const LABEL = NOTE_LABEL as Record<string, string>, WHO = NOTE_WHO as Record<string, string>, STATUS = NOTE_STATUS as NoteStatus[];
const SECTIONS = NOTE_SECTIONS as { key: 'purpose' | 'procedure' | 'observations' | 'results' | 'conclusion' | 'deviations'; label: string; hint: string }[];
const DIMS = RUBRIC.dimensions as { key: string; label: string; weight: number; question: string; levels: string[] }[], PASS = Math.round(RUBRIC.passAt * 100);
const FLOW: Record<NoteStatus, { c: string; icon: IconName }> = { draft: { c: 'var(--m-write)', icon: 'noteDraft' }, submitted: { c: 'var(--m-human)', icon: 'send' }, witnessed: { c: 'var(--m-human)', icon: 'checks' }, locked: { c: 'var(--m-code)', icon: 'lock' } };
const STAMP: Record<NoteStatus, string> = { draft: 'var(--text-3)', submitted: 'var(--info)', witnessed: 'var(--m-human)', locked: 'var(--ok)' };
const PILL: Record<NoteStatus, string> = { draft: 'idle', submitted: 'info', witnessed: 'human', locked: 'ok' };
const PAGE = 80;
type Filter = 'all' | 'mine' | 'todo' | 'gap' | NoteStatus;
type Parts = { y: number; m: number; d: number; w: string };
const parts = (v: string) => dayParts(v) as Parts;
const ko = (n: number) => n.toLocaleString('ko-KR');
const dot = (v: string) => { const p = parts(v); return p.y ? `${p.y}. ${p.m}. ${p.d}.` : ''; };

export function NotebookView({ w, act, open, pick: wanted, onPick, tell, plan, toast }: {
  w: Workspace; act: Act; open: (id: string) => void; pick: { id?: string; filter?: string } | null; onPick: (id: string) => void;
  tell: (personId: string, about: string, text: string) => void; plan: () => void; toast: (t: string) => void;
}) {
  const me = w.persona.id, byId = useMemo(() => new Map(w.onto.entities.map(e => [e.id, e])), [w.onto.entities]);
  const [data, setData] = useState<NoteList | null>(null), [err, setErr] = useState('');
  const [q, setQ] = useState(''), [limit, setLimit] = useState(PAGE), [filter, setFilterState] = useState<Filter>((wanted?.filter as Filter) || 'all');
  const [selId, setSel] = useState<string | undefined>(wanted?.id), [ask, setAsk] = useState<null | 'draft' | 'submit' | 'witness'>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const key = w.id + '|' + me + '|' + (w.ontoTag || '') + '|' + w.notebook.rev, main = useRef<HTMLDivElement>(null);
  useEffect(() => { let off = false; api<NoteList>('/workspaces/' + w.id + '/notebook').then(d => { if (!off) { setData(d); setErr(''); } }).catch(x => { if (!off) setErr((x as Error).message); }); return () => { off = true; }; }, [key]);
  useEffect(() => { if (wanted?.id) { setSel(wanted.id); setFilterState('all'); setQ(''); } else if (wanted?.filter) { setFilterState(wanted.filter as Filter); setSel(undefined); } }, [wanted]);
  const entries = data?.entries || [];
  const counts = useMemo(() => {
    const by: Record<string, number> = {}; let bot = 0, gap = 0, sum = 0, todo = 0;
    for (const e of entries) { by[e.status] = (by[e.status] || 0) + 1; if (e.bot) bot++; if (e.gap) gap++; if (e.todo) todo++; sum += e.score; }
    return { by, bot, gap, todo, avg: entries.length ? Math.round(sum / entries.length) : 0 };
  }, [entries]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return entries.filter(e => (filter === 'mine' ? e.author === me : filter === 'todo' ? e.todo : filter === 'gap' ? e.gap : filter === 'all' ? true : e.status === filter) && (!t || (e.title + ' ' + e.authorName + ' ' + e.projectName).toLowerCase().includes(t)));
  }, [entries, filter, q, me]);
  useEffect(() => { setLimit(PAGE); }, [filter, q]);
  const current = (selId && entries.some(e => e.id === selId) ? selId : undefined) || list[0]?.id || entries[0]?.id;
  // 한 장의 글은 고를 때 받습니다. 다른 노트로 옮기는 동안에는 앞의 종이를 그대로 둡니다.
  const [entry, setEntry] = useState<NoteEntry | null>(null);
  useEffect(() => { if (!current) { setEntry(null); return; } let off = false; api<NoteEntry>('/workspaces/' + w.id + '/notebook/' + current).then(e => { if (!off) { setEntry(old => { if (old?.id !== e.id) setEdits({}); return e; }); } }).catch(x => { if (!off) setErr((x as Error).message); }); return () => { off = true; }; }, [current, key]);
  const pick = (id: string) => {
    setSel(id); onPick(id);
    const top = main.current?.getBoundingClientRect().top ?? 0;      // 종이의 머리가 화면 위로 지나가 있으면 다시 보이게 올립니다.
    if (top < 0 || top > innerHeight * 0.75) main.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const setFilter = (f: Filter) => { setFilterState(old => f === old ? 'all' : f); setSel(undefined); };
  const canWrite = w.myRole !== 'viewer' && w.access.experiment !== 'none', dirty = !!entry && Object.entries(edits).some(([k, v]) => v !== (entry as unknown as Record<string, string>)[k]);
  const save = async () => { if (entry && dirty && await act('notebook.save', { id: entry.id, ...edits }, '초안을 저장했어요.')) setEdits({}); };

  const head = (
    <div className="nb-page-head">
      <div>
        <h1>실험노트</h1>
        <p className="sub">실험을 하면 기록이 남습니다. Bot이 예약 · Lot · 장비 기록으로 초안을 쓰고, 사람은 관찰과 판단을 채워 서명하며, 다른 사람이 확인하면 잠깁니다.</p>
      </div>
      {canWrite && <div className="nb-row">
        <button className="nb-btn" onClick={() => setAsk('draft')}><Ic name="spark" />초안 만들기</button>
        {w.access.experiment === 'edit' && <button className="nb-btn primary" onClick={plan}><Ic name="flask" />새 실험 계획</button>}
      </div>}
    </div>
  );
  if (!data) return <section className="nb">{head}<div className="nb-panel nb-empty">{err || '실험노트를 펴는 중입니다…'}</div></section>;
  if (!entries.length) return (
    <section className="nb">{head}<div className="nb-panel nb-empty"><Ic name="lock" size={30} /><b>{w.access.experiment === 'none' ? '실험노트는 실험 영역을 볼 수 있는 사람에게만 보입니다' : '볼 수 있는 실험노트가 없습니다'}</b>
      <span>{data.hidden > 0 ? `권한 범위 밖의 실험노트 ${ko(data.hidden)}건은 목록에 나오지 않습니다.` : '실험을 계획하고 초안을 만들면 여기에 쌓입니다.'}</span></div>
      {ask === 'draft' && <DraftDialog plans={data.plans} run={null} close={() => setAsk(null)} go={async p => { const id = await act('notebook.draft', p, '초안을 만들었어요.'); if (id) { setAsk(null); pick(id); } }} />}</section>
  );
  const shown = list.slice(0, limit), months = new Map<string, number>();
  for (const e of list) { const k = e.date.slice(0, 7); months.set(k, (months.get(k) || 0) + 1); }
  let last = '';
  return (
    <section className="nb">
      {head}
      <div className="nb-flow">
        <div className="nb-steps" role="group" aria-label="실험노트 상태 흐름">
          {STATUS.map(s => (
            <button key={s} className="nb-step" aria-pressed={filter === s} onClick={() => setFilter(s)} style={{ '--c': FLOW[s].c, '--c-soft': `color-mix(in srgb, ${FLOW[s].c} 14%, transparent)` } as CSSProperties}>
              <span className="nb-step-top"><span className="nb-step-ic"><Ic name={FLOW[s].icon} /></span><b>{LABEL[s]}</b><span className="num">{ko(counts.by[s] || 0)}</span></span>
              <p>{WHO[s]}</p>
            </button>
          ))}
        </div>
        <div className="nb-kpis">
          <button className="nb-kpi" aria-pressed={filter === 'todo'} onClick={() => setFilter('todo')} title="내가 제출할 초안과 내가 확인할 수 있는 제출 노트"><span><Ic name="hand" />내가 할 일</span><b className={counts.todo ? 'is-todo' : ''}>{counts.todo}<small>건</small></b></button>
          <div className="nb-kpi" title="Bot이 초안을 쓴 노트의 비율"><span><AgentFace id="memo" size={15} />Bot 초안</span><b>{Math.round(counts.bot / entries.length * 100)}<small>%</small></b></div>
          <button className="nb-kpi" aria-pressed={filter === 'gap'} onClick={() => setFilter('gap')} title="연결이 빠졌거나 이탈 사유가 없거나 완결성 80점 미만인 노트"><span><Ic name="warn" />보완할 노트</span><b>{counts.gap}<small>· 평균 {counts.avg}점</small></b></button>
        </div>
      </div>
      <div className="nb-layout">
        <aside className="nb-panel nb-list">
          <div className="nb-list-tools">
            <label className="nb-search"><Ic name="search" size={16} /><input placeholder="실행 번호 · 방법 · 이름 · 과제" value={q} onChange={e => setQ(e.target.value)} aria-label="실험노트 찾기" /></label>
            <div className="nb-seg" role="group" aria-label="목록 거르기">{([['all', '전체'], ['mine', '내 노트'], ['todo', '할 일'], ['gap', '보완']] as [Filter, string][]).map(([k, l]) => <button key={k} aria-pressed={filter === k || (k === 'all' && STATUS.includes(filter as NoteStatus))} onClick={() => { setFilterState(k); setSel(undefined); }}>{l}</button>)}</div>
            <span className="nb-muted">{ko(list.length)}건{STATUS.includes(filter as NoteStatus) ? ` · ${LABEL[filter]}만` : ''}{data.hidden > 0 && ` · 권한 밖 ${ko(data.hidden)}건은 보이지 않습니다`}</span>
          </div>
          <div className="nb-list-scroll">
            {!list.length && <div className="nb-empty sm"><b>조건에 맞는 노트가 없습니다</b><span>거르기를 바꿔 보십시오.</span></div>}
            {shown.map(e => { const month = e.date.slice(0, 7), header = month !== last; last = month; const p = parts(e.date); return (
              <div key={e.id}>
                {header && <div className="nb-month"><span>{p.y}년 {p.m}월</span><span>{months.get(month)}</span></div>}
                <Item e={e} on={e.id === current} me={me} face={byId.get(e.author)} onClick={() => pick(e.id)} />
              </div>
            ); })}
            {list.length > limit && <button className="nb-btn ghost block" onClick={() => setLimit(l => l + PAGE)}>더 보기 · 남은 {ko(list.length - limit)}건</button>}
          </div>
        </aside>
        <div className="nb-main" ref={main}>
          {entry ? <>
            <Bar e={entry} canWrite={canWrite} dirty={dirty} save={save} ask={setAsk} open={open} tell={tell} toast={toast} />
            <Paper w={w} e={entry} byId={byId} open={open} pick={pick} edits={edits} setEdits={setEdits} canWrite={canWrite} />
          </> : <div className="nb-panel nb-empty">{err || '노트를 고르십시오'}</div>}
        </div>
      </div>
      {ask === 'draft' && <DraftDialog plans={data.plans} run={entry ? { id: entry.run, title: entry.runName, date: entry.date } : null} close={() => setAsk(null)} go={async p => { const id = await act('notebook.draft', p, '초안을 만들었어요. 관찰과 결과를 채워 주세요.'); if (id) { setAsk(null); setFilterState('all'); setQ(''); pick(id); } }} />}
      {ask === 'submit' && entry && <SubmitDialog w={w} e={entry} edits={edits} close={() => setAsk(null)} go={async p => { if (await act('notebook.submit', { id: entry.id, ...p }, '서명하고 제출했어요. 책임자에게 알림이 가요.')) { setAsk(null); setEdits({}); } }} />}
      {ask === 'witness' && entry && <WitnessDialog w={w} e={entry} close={() => setAsk(null)} go={async p => { if (await act('notebook.witness', { id: entry.id, ...p }, '확인하고 잠갔어요. ' + nim(entry.authorName) + '에게 알려 드려요.')) setAsk(null); }} />}
    </section>
  );
}

export function ScoreRing({ value, size = 44, stroke = 4 }: { value?: number; size?: number; stroke?: number }) {
  const has = typeof value === 'number', v = has ? Math.max(0, Math.min(100, value)) : 0, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const color = !has ? 'var(--line-3)' : v >= PASS ? 'var(--ok)' : v >= PASS - 20 ? 'var(--warn)' : 'var(--bad)';
  return (
    <span className="nb-ring" title={has ? `완결성 ${Math.round(v)}점` : '점수 없음'}>
      <svg width={size} height={size} aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${v / 100 * c} ${c}`} style={{ transition: 'stroke-dasharray .7s var(--ease)' }} /></svg>
      <b style={{ fontSize: size * 0.3 }}>{has ? Math.round(v) : '—'}</b>
    </span>
  );
}
const Pill = ({ s }: { s: NoteStatus }) => <span className={'nb-pill ' + PILL[s]}>{s === 'locked' ? <Ic name="lock" size={10} /> : <i />}{LABEL[s]}</span>;

function Item({ e, on, me, face, onClick }: { e: NoteRow; on: boolean; me: string; face?: Entity; onClick: () => void }) {
  const p = parts(e.date);
  return (
    <button className="nb-item" aria-current={on} onClick={onClick}>
      <span className="nb-item-date"><b>{p.d}</b><span>{p.w}</span></span>
      <span className="nb-item-body">
        <span className="nb-item-title">{e.title}</span>
        <span className="nb-item-meta"><PersonFace avatar={face?.attrs.avatar} size={16} /><span className="truncate">{e.authorName}{e.author === me ? ' (나)' : ''}</span>{e.bot && <><span>·</span><AgentFace id="memo" size={13} /></>}</span>
        {e.todo ? <span className="nb-todo"><Ic name="hand" size={11} />{e.status === 'draft' ? '내가 제출할 차례' : '내가 확인할 수 있음'}</span> : e.gaps.length > 0 && <span className="nb-gap"><Ic name="warn" size={11} />{e.gaps.join(' · ')} 빠짐</span>}
      </span>
      <span className="nb-item-side"><Pill s={e.status} /><ScoreRing value={e.score} size={26} stroke={3} /></span>
    </button>
  );
}

function Bar({ e, canWrite, dirty, save, ask, open, tell }: { e: NoteEntry; canWrite: boolean; dirty: boolean; save: () => void; ask: (k: 'draft' | 'submit' | 'witness') => void; open: (id: string) => void; tell: (personId: string, about: string, text: string) => void; toast: (t: string) => void }) {
  const idx = STATUS.indexOf(e.status);
  return (
    <div className="nb-bar">
      <div className="nb-track" aria-label={'이 노트의 상태: ' + LABEL[e.status]}>
        {STATUS.map((s, i) => { const done = i < idx || (i === idx && s === 'locked'); return (
          <span key={s} className="nb-track-cell">{i > 0 && <span className={'nb-track-line' + (i <= idx ? ' done' : '')} />}<span className={'nb-track-step' + (done ? ' done' : i === idx ? ' now' : '')}><i>{done && <Ic name="check" size={11} stroke={3} />}</i>{LABEL[s]}</span></span>
        ); })}
      </div>
      <div className="nb-row">
        {e.status === 'draft' && (e.mine ? canWrite && <>{dirty && <button className="nb-btn sm" onClick={save}>저장</button>}<button className="nb-btn human sm" onClick={() => ask('submit')}><Ic name="send" />서명하고 제출</button></> : <span className="nb-muted">작성자의 제출을 기다립니다</span>)}
        {(e.status === 'submitted' || e.status === 'witnessed') && (e.canWitness && canWrite ? <button className="nb-btn human sm" onClick={() => ask('witness')}><Ic name="checks" />확인하고 잠그기</button> : <span className="nb-muted">{e.mine ? '작성자가 아닌 사람이 확인합니다' : '책임자나 같은 과제 사람이 확인합니다'}</span>)}
        {e.status === 'locked' && <span className="nb-pill ok"><Ic name="lock" size={11} />잠긴 기록 · 정정은 새 노트로</span>}
        {!e.mine && <button className="nb-btn ghost sm" onClick={() => tell(e.author, e.run, '')}><Ic name="msg" />작성자에게 말하기</button>}
        {canWrite && <button className="nb-btn ghost sm" onClick={() => ask('draft')}><Ic name="spark" />이 실험의 다음 초안</button>}
        <button className="nb-btn ghost sm" onClick={() => open(e.run)}>기록 상세</button>
      </div>
    </div>
  );
}

// ───────── 종이 한 쪽 ─────────
const Section = ({ n, label, children }: { n: number; label: string; children: ReactNode }) => <section className="nb-sec"><div className="nb-sec-label"><i>{String(n).padStart(2, '0')}</i><b>{label}</b></div>{children}</section>;
function Chips({ list, byId, open, max = 4 }: { list: NoteRef[]; byId: Map<string, Entity>; open: (id: string) => void; max?: number }) {
  const [all, setAll] = useState(false), shown = all ? list : list.slice(0, max);
  return <span className="nb-chips">{shown.map(x => { const e = byId.get(x.id); return <button key={x.id} className="nb-chip" onClick={() => open(x.id)} title={x.name}>{e && <Token e={e} size={18} bare />}<span>{x.name}</span></button>; })}{list.length > max && <button className="nb-chip more" onClick={() => setAll(!all)}>{all ? '접기' : '외 ' + (list.length - max)}</button>}</span>;
}
const USED: { key: keyof NoteEntry['refs']; type: string; label: string; need?: boolean }[] = [{ key: 'samples', type: 'sample', label: '시료', need: true }, { key: 'lots', type: 'lot', label: '시약 로트', need: true }, { key: 'equipment', type: 'equipment', label: '장비', need: true }, { key: 'datasets', type: 'dataset', label: '데이터' }];
const CALC: typeof USED = [{ key: 'inputs', type: 'dataset', label: '입력 데이터', need: true }, { key: 'env', type: 'environment', label: '실행 환경', need: true }, { key: 'datasets', type: 'dataset', label: '나온 데이터' }];

function Paper({ w, e, byId, open, pick, edits, setEdits, canWrite }: { w: Workspace; e: NoteEntry; byId: Map<string, Entity>; open: (id: string) => void; pick: (id: string) => void; edits: Record<string, string>; setEdits: (f: (o: Record<string, string>) => Record<string, string>) => void; canWrite: boolean }) {
  const day = parts(e.date), author = byId.get(e.author), editable = e.mine && e.status === 'draft' && canWrite, project = byId.get(e.project);
  return (
    <article className={'nb-paper-wrap' + (e.status === 'locked' ? ' nb-locked' : '')}>
      <div className="nb-paper" key={e.id}>
        <span className="nb-holes" aria-hidden="true" />
        <header className="nb-head">
          <div className="nb-head-top"><span className="nb-date">{day.y ? `${day.y}. ${day.m}. ${day.d}.` : '날짜 없음'}<small>{day.w && day.w + '요일'}</small></span><span className="nb-no">실험노트 · 기록 번호 {e.runName}</span></div>
          <h2 className="nb-title">{e.title}</h2>
          <div className="nb-byline"><PersonFace avatar={author?.attrs.avatar} size={22} /><b>{e.authorName}</b><span className="nb-muted">작성</span>{e.bot && <><span className="sep">·</span><AgentFace id="memo" size={18} /><span className="nb-by-bot">기록 Bot이 초안을 썼습니다</span></>}</div>
          <dl className="nb-meta">
            <dt>실험</dt><dd><Chips list={[{ id: e.run, name: e.runName, type: 'run' }]} byId={byId} open={open} /></dd>
            <dt>프로토콜</dt><dd>{e.protocols.length ? e.protocols.map(p => <span key={p.id} className="nb-proto"><button className="nb-chip" onClick={() => open(p.id)} title={p.name}>{byId.get(p.id) && <Token e={byId.get(p.id)!} size={18} bare />}<span>{p.ko || p.name}</span></button><span className="nb-ver">{p.version}</span>{p.latest !== p.version && <span className="nb-ver off" title="이 실험을 한 뒤에 새 판이 나왔습니다">지금 판 {p.latest}</span>}</span>) : <span className="nb-blank warn tight"><Ic name="dashed" />프로토콜 연결 없음</span>}</dd>
            <dt>프로젝트</dt><dd>{project ? <Chips list={[{ id: e.project, name: e.projectName, type: 'project' }]} byId={byId} open={open} /> : <span className="nb-muted">{e.projectName || '—'}</span>}</dd>
          </dl>
          <div className="nb-stamp" style={{ '--c': STAMP[e.status] } as CSSProperties} aria-label={'상태: ' + LABEL[e.status]}><b>{e.status === 'locked' && <Ic name="lock" />}{LABEL[e.status]}</b><span>{e.status === 'locked' || e.status === 'witnessed' ? dot(e.witnessedAt) : e.status === 'submitted' ? dot(e.signedAt) : '작성 중'}</span></div>
        </header>
        <Review w={w} e={e} />
        {SECTIONS.map((s, i) => {
          const text = edits[s.key] ?? e[s.key];
          let body: ReactNode = <p>{withIds(text)}</p>;
          if (editable) body = <Write value={text} hint={s.key === 'deviations' ? '프로토콜과 다르게 한 것이 있으면 이유와 함께 적으십시오. 없으면 비워 두십시오.' : s.key === 'purpose' || s.key === 'procedure' ? s.hint : '작성자가 채울 칸입니다. Bot은 관찰과 판단을 대신 쓰지 않습니다. ' + s.hint + ' 적으십시오.'} label={s.label} human={['observations', 'results', 'conclusion'].includes(s.key)} onChange={v => setEdits(o => ({ ...o, [s.key]: v }))} />;
          else if (!text) body = s.key === 'deviations' ? <span className="nb-blank"><Ic name="dashed" />적힌 이탈이 없습니다. 프로토콜대로 했다는 뜻으로 읽힙니다.</span>
            : e.status === 'draft' ? <span className="nb-blank human"><Ic name="pen" />작성자가 채울 칸입니다. Bot은 관찰과 판단을 대신 쓰지 않습니다.</span>
            : <span className="nb-blank warn"><Ic name="warn" />비어 있는 채로 {LABEL[e.status]}되었습니다.</span>;
          return (
            <Section key={s.key} n={i + 1} label={s.label}>
              {body}
              {s.key === 'deviations' && e.deviationFlag && <div className="nb-flag"><Ic name="warn" />{e.deviationFlag}</div>}
              {s.key === 'procedure' && e.protocols.some(p => p.versions.length) && (
                <details className="nb-details"><summary><Ic name="right" size={13} />쓴 프로토콜 {e.protocols.length}개의 판 보기</summary>
                  <div className="nb-vers">{e.protocols.map(p => <div key={p.id}><b>{p.ko || p.name}</b><ol className="nb-steps-list">{p.versions.map(v => <li key={v.id} className={v.version === p.version ? 'on' : ''}><i>{v.version}</i><span>{v.change}{v.date && <small>{v.date}</small>}{v.version === p.version && <em>이 실험에 쓴 판</em>}</span></li>)}</ol></div>)}</div>
                </details>
              )}
            </Section>
          );
        })}
        <Section n={SECTIONS.length + 1} label="사용한 것">
          <div className="nb-used">{(e.calc ? CALC : USED).map(({ key, type, label, need }) => { const list = e.refs[key], flagged = need && !list.length && e.missing.some(m => m.includes(label) || label.includes(m)); return (
            <div key={key} className="nb-used-cell"><span><img className="type-icon" src={`/sprites/${type}.webp`} alt="" width={15} height={15} />{label}{list.length > 0 && <b>{list.length}</b>}</span>
              {list.length ? <Chips list={list} byId={byId} open={open} /> : flagged ? <span className="nb-blank warn"><Ic name="warn" />빠졌습니다. 실행 기록에 이어 주십시오.</span> : <span className="nb-blank"><Ic name="dashed" />연결 없음</span>}</div>
          ); })}</div>
        </Section>
        <div className="nb-sign">
          <div className="nb-sig"><span>작성자 서명</span><div className="nb-sig-line"><span className={'nb-sig-name' + (e.signedAt ? '' : ' empty')}>{e.signedAt ? e.authorName : '아직 서명하지 않았습니다'}</span></div><small>{e.signedAt || '제출할 때 서명됩니다'}</small></div>
          <div className="nb-sig"><span>확인자 서명 · 작성자가 아닌 사람</span><div className="nb-sig-line"><span className={'nb-sig-name' + (e.witnessedAt ? '' : ' empty')}>{e.witnessedAt ? e.witnessName || '확인자' : e.status === 'submitted' ? '확인을 기다립니다' : '제출 뒤에 확인합니다'}</span></div><small>{e.witnessedAt ? e.witnessedAt + (e.status === 'locked' ? ' · 잠금' : '') : '확인하면 잠기고 더는 고칠 수 없습니다'}</small>{e.comment && <q>{e.comment}</q>}</div>
        </div>
        {e.kin.length > 1 && (
          <div className="nb-thread">
            <div className="nb-thread-head">같은 실험의 기록 {ko(e.kinTotal)}건{e.kinTotal > e.kin.length ? ` 가운데 가까운 ${e.kin.length}건` : ''} · 실험 하나가 한 번마다 한 쪽씩 남습니다</div>
            <div className="nb-thread-line">{e.kin.map(s => { const p = parts(s.date), at = s.title.indexOf(' · '); return (
              <button key={s.id} className={'nb-thread-node ' + s.status} aria-current={s.id === e.id} onClick={() => pick(s.id)} title={`${s.title} · ${s.authorName} · ${LABEL[s.status]}`}><i /><b>{at > 0 ? s.title.slice(0, at) : s.title}</b><span>{p.y ? `${String(p.y).slice(2)}.${p.m}.${p.d}` : ''}</span><small>{s.authorName}</small></button>
            ); })}</div>
          </div>
        )}
      </div>
    </article>
  );
}
// 작성자가 종이 위에서 바로 씁니다. 높이는 글에 맞춰 늘어납니다.
function Write({ value, hint, label, human, onChange }: { value: string; hint: string; label: string; human: boolean; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = Math.max(48, el.scrollHeight) + 'px'; } }, [value]);
  return <textarea ref={ref} className={'nb-write' + (human && !value.trim() ? ' is-blank' : '')} value={value} placeholder={hint} aria-label={label} maxLength={2000} rows={1} onChange={e => onChange(e.target.value)} />;
}

// ───────── AI 검수 ─────────
function Review({ w, e }: { w: Workspace; e: NoteEntry }) {
  const [busy, setBusy] = useState(false), [fresh, setFresh] = useState<NoteJudge | null>(null), [err, setErr] = useState('');
  useEffect(() => { setFresh(null); setErr(''); setBusy(false); }, [e.id]);
  const shown = fresh || e.ai, score = shown ? Math.round(shown.score * 100) : e.score;
  const check = async () => {
    setBusy(true); setErr('');
    try { const r = await api<{ judged: NoteJudge }>('/workspaces/' + w.id + '/notebook/' + e.id + '/judge', {}); setFresh(r.judged); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const model = shown?.engine === 'judge';
  return (
    <section className="nb-review" aria-live="polite">
      <div className="nb-review-head">
        <AgentFace id="check" size={34} />
        <div className="grow">
          <span className="nb-review-title">AI 검수{shown ? <span className={'nb-pill ' + (model ? 'judge' : 'code')}>{model ? '판정 모델' : '규칙 계산'}</span> : <span className="nb-pill code">연결 검사</span>}{shown && <span className={'nb-pill ' + (shown.passed ? 'ok' : 'warn')}>{shown.passed ? '통과' : '보완 필요'}</span>}</span>
          <span className="nb-review-sub">{RUBRIC.label} · 통과선 {PASS}점 · 기준 {DIMS.length}개{shown?.ms ? ` · ${ko(shown.ms)}ms` : ''}{fresh ? ' · 방금 검수' : e.ai?.at ? ` · ${e.ai.at} 검수` : ''}</span>
        </div>
        <ScoreRing value={score} size={46} />
        <button className="nb-btn judge sm" disabled={busy} onClick={check}><Ic name={shown ? 'again' : 'scan'} />{busy ? '검수 중' : shown ? '다시 검수' : 'AI 검수'}</button>
      </div>
      {busy && <div className="nb-busy"><i />평가 기준의 세 질문을 판정 모델에 묻고 있습니다</div>}
      {err && <div className="nb-flag"><Ic name="warn" />{err}</div>}
      {!busy && shown && <div className="nb-dims">
        {DIMS.map(d => { const r = shown.dimensions.find(x => x.key === d.key), pct = r ? Math.round(r.score * 100) : 0; return (
          <div key={d.key} className="nb-dim"><b>{d.label}<small>가중치 {Math.round(d.weight * 100)}%</small></b><div className="nb-dim-bar" role="img" aria-label={`${d.label} ${pct}점`}><i className={model ? '' : 'rule'} style={{ width: pct + '%' }} /><em style={{ left: PASS + '%' }} /></div><span className="n">{pct}</span>
            <p>{d.question} → <b>{r ? d.levels[Math.max(0, Math.min(d.levels.length - 1, r.level))] : '답 없음'}</b>{r && typeof r.confidence === 'number' ? ` · 확신 ${Math.round(r.confidence * 100)}%` : ''}</p></div>
        ); })}
        {!model && <span className="nb-muted">판정 모델이 답하지 않아 서버가 같은 기준을 규칙으로 계산했습니다.</span>}
        {e.status === 'locked' && fresh && <span className="nb-muted">잠긴 노트라 점수는 기록에 남기지 않고 화면에만 보여 드립니다.</span>}
      </div>}
      {!busy && !shown && <div className="nb-review-legacy">
        <div className="nb-row">{e.missing.map(m => <span key={m} className="nb-pill warn">{m} 빠짐</span>)}{e.deviationFlag && <span className="nb-pill warn">이탈 사유 없음</span>}{!e.missing.length && !e.deviationFlag && <span className="nb-pill ok">연결 모두 있음</span>}</div>
        <span className="nb-muted">「AI 검수」를 누르면 연결 완결성 · 재현 가능성 · 이탈 명시를 기준별로 다시 채점합니다.</span>
      </div>}
    </section>
  );
}

// ───────── 서명 · 확인 · 초안 창 ─────────
function Dialog({ title, sub, children, close, onSubmit, go, ready = true, kind = 'human' }: { title: string; sub: string; children: ReactNode; close: () => void; onSubmit: () => Promise<void>; go: ReactNode; ready?: boolean; kind?: string }) {
  const [busy, setBusy] = useState(false), box = useRef<HTMLFormElement>(null);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key); (box.current?.querySelector('textarea, input, select') as HTMLElement | null)?.focus(); return () => document.removeEventListener('keydown', key); }, []);
  const submit = async (e: FormEvent) => { e.preventDefault(); if (busy || !ready) return; setBusy(true); try { await onSubmit(); } finally { setBusy(false); } };
  return createPortal(
    <div className="nb-dim-bg nb-vars" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <form className="nb-dialog" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit} ref={box}>
        <div className="nb-dialog-head"><div><b>{title}</b><p>{sub}</p></div><button type="button" className="nb-btn ghost icon" onClick={close} aria-label="닫기"><Ic name="x" size={17} /></button></div>
        <div className="nb-dialog-body">{children}</div>
        <div className="nb-dialog-foot"><button type="button" className="nb-btn" onClick={close}>취소</button><button className={'nb-btn ' + kind} disabled={busy || !ready}>{go}</button></div>
      </form>
    </div>, document.body);
}
function DraftDialog({ plans, run, close, go }: { plans: NoteList['plans']; run: { id: string; title: string; date: string } | null; close: () => void; go: (p: { run: string; observations: string }) => Promise<void> }) {
  const [id, setId] = useState(run?.id || plans[0]?.id || ''), [obs, setObs] = useState('');
  return (
    <Dialog title="초안 만들기" sub="기록 Bot이 실험 계획 · 예약 · Lot · 장비 기록을 모아 목적과 절차를 씁니다. 관찰과 판단은 비워 둡니다." close={close} ready={!!id} kind="primary" go={<><Ic name="spark" />초안 만들기</>} onSubmit={() => go({ run: id, observations: obs })}>
      <label className="nb-field"><span>실험</span><select value={id} onChange={e => setId(e.target.value)}>{run && <option value={run.id}>{run.title} · 지금 보는 실험의 다음 기록</option>}{plans.map(p => <option key={p.id} value={p.id}>{p.title} · {p.date} 예정</option>)}</select></label>
      <label className="nb-field"><span>지금 적어 둘 관찰(없어도 됩니다)</span><textarea rows={4} value={obs} maxLength={2000} onChange={e => setObs(e.target.value)} placeholder="실험하면서 본 것을 그대로 적으십시오." /></label>
    </Dialog>
  );
}
function SubmitDialog({ w, e, edits, close, go }: { w: Workspace; e: NoteEntry; edits: Record<string, string>; close: () => void; go: (p: Record<string, string>) => Promise<void> }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(SECTIONS.map(s => [s.key, edits[s.key] ?? e[s.key]]))), ask = SECTIONS.filter(s => !['purpose', 'procedure'].includes(s.key)), ready = !!(v.observations.trim() || v.results.trim());
  return (
    <Dialog title="서명하고 제출" sub={e.title + ' · 제출하면 ' + josa(w.persona.name, '으로/로') + ' 서명되고, 책임자에게 알림이 갑니다. 낸 뒤에는 고칠 수 없습니다.'} close={close} ready={ready} go={<><Ic name="send" />서명하고 제출</>} onSubmit={() => go(v)}>
      {ask.map(s => <label key={s.key} className="nb-field"><span>{s.label}{s.key === 'observations' ? ' · 관찰이나 결과 가운데 하나는 꼭 적습니다' : ''}</span><textarea rows={s.key === 'observations' ? 3 : 2} value={v[s.key]} maxLength={2000} placeholder={s.hint} onChange={x => setV(o => ({ ...o, [s.key]: x.target.value }))} /></label>)}
    </Dialog>
  );
}
function WitnessDialog({ w, e, close, go }: { w: Workspace; e: NoteEntry; close: () => void; go: (p: { comment: string }) => Promise<void> }) {
  const [comment, setComment] = useState('');
  return (
    <Dialog title="확인하고 잠그기" sub={`${e.title} · ${e.authorName} 작성. 읽고 확인했다는 뜻으로 ${josa(w.persona.name, '으로/로')} 서명합니다. 잠긴 노트는 아무도 고칠 수 없습니다.`} close={close} go={<><Ic name="checks" />확인하고 잠그기</>} onSubmit={() => go({ comment })}>
      {(e.missing.length > 0 || e.deviationFlag || e.score < PASS) && <div className="nb-flag"><Ic name="warn" />{[e.missing.length ? e.missing.join(' · ') + ' 연결이 빠져 있습니다.' : '', e.deviationFlag, e.score < PASS ? '완결성이 통과선(80점)에 못 미칩니다.' : ''].filter(Boolean).join(' ')}</div>}
      <label className="nb-field"><span>작성자에게 남길 말(없어도 됩니다)</span><textarea rows={3} value={comment} maxLength={400} onChange={x => setComment(x.target.value)} placeholder="예: 대조군 값도 다음부터 같이 적어 주세요." /></label>
    </Dialog>
  );
}

// ───────── 대화 카드 ─────────
export function NotesCard({ rows, openNote, more }: { rows: { id: string; title: string; authorName: string; date: string; status: NoteStatus }[]; openNote: (id?: string) => void; more?: boolean }) {
  if (!rows.length) return null;
  return <div className="card c notes-card nb-vars">{rows.map(r => <button key={r.id} className="nc-row" onClick={() => openNote(r.id)}><span className="nc-t"><b>{withIds(r.title)}</b><small>{r.authorName} · {r.date}</small></span><Pill s={r.status} /></button>)}{more !== false && <button className="link more" onClick={() => openNote()}>실험노트 펼치기</button>}</div>;
}
