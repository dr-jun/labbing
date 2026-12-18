// 시약 사용 보고서(고침 11, 공동연구자 의견 4): 자주 쓰는 시약과 안 쓰는 시약을 달마다 · 과제마다 나눠 봅니다.
// 숫자는 '그 시약을 쓴 실행의 수'입니다(shared/usage.mjs). 쓴 양은 실행 기록에 없어 세지 않습니다. 대화 카드 · 시약장 · 찾기 창에서 엽니다.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ic } from './icons';
import { Token } from './sprites';
import { nav } from './go';
import { view } from '../shared/graph.mjs';
import { usageReport, usageCsv, monthLabel, isSoon, daysLeft, usesOf, lastLine } from '../shared/usage.mjs';
import type { Entity, Workspace } from './types';
import './daily.css';

type Row = { id: string; name: string; cls: string; total: number; months: Record<string, number>; projects: Record<string, number>; last: { date: string; person: { id: string; name: string } | null; run: { id: string; name: string } } | null; stock: number; unit: string; lots: number; soon: number | null };
type Proj = { id: string; name: string; total: number; months: Record<string, number>; reagents: Record<string, number>; detail: Record<string, Record<string, number>> };
type Report = { today: string; months: string[]; from: string; runs: number; reagents: number; used: number; rows: Row[]; often: string[]; rare: string[]; projects: Proj[]; project: string };
const make = (w: Workspace, months: number, project?: string) => usageReport(view(w.onto), w.today, { months, project: project || null } as object) as Report;
const md = (d: string) => Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)), span = (r: Report) => r.months.length > 1 ? '최근 ' + r.months.length + '달' : '이번 달';
function saveCsv(r: Report) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([usageCsv(r)], { type: 'text/csv;charset=utf-8' }));
  a.href = url; a.download = '시약 사용 보고서 ' + r.today + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function UsageCard({ w, months, project }: { w: Workspace; months: number; project?: string }) {
  const r = useMemo(() => make(w, months, project), [w.onto, months, project]);
  const top = r.often.slice(0, 5).map(id => r.rows.find(x => x.id === id)!), rare = r.rows.filter(x => r.rare.includes(x.id)), max = top[0]?.total || 1;
  if (!top.length) return null;
  return (
    <div className="card c uc">
      <div className="uc-h"><b>자주 쓴 시약</b><small>{span(r)} · 쓴 실행 수{r.project ? ' · ' + r.project.split(' · ')[0] : ''}</small></div>
      <ul>{top.map(x => <li key={x.id}><span>{x.name}</span><i><b style={{ width: Math.max(4, x.total / max * 100) + '%' }} /></i><em>{x.total}</em></li>)}</ul>
      {!project && rare.length > 0 && <p><b>거의 안 쓴 시약 {rare.length}종</b>{rare.slice(0, 3).map(x => x.name).join(', ')}{rare.length > 3 ? ' 외' : ''}</p>}
      <div className="pc-foot"><button type="button" className="primary sm" onClick={() => nav.usage({ months, project })}>보고서 열기</button><button type="button" className="ghost sm" onClick={() => saveCsv(r)}>표 파일 받기</button></div>
    </div>
  );
}

// 유효기간이 곧 끝나거나 지난 Lot: 며칠 남았는지, 마지막으로 쓴 사람, 유효기간 뒤로 잡힌 실험까지(공동연구자 의견 3)
export function expiringLots(w: Workspace) {
  const lots = w.onto.entities.filter(e => e.type === 'lot' && e.status === 'confirmed' && Number(e.attrs?.quantity) > 0 && !e.flags?.usage && e.attrs?.expiry).sort((a, b) => a.attrs.expiry.localeCompare(b.attrs.expiry));
  return { soon: lots.filter(l => isSoon(l, w.today)), past: lots.filter(l => l.attrs.expiry < w.today) };
}
type Uses = { done: { run: { id: string; name: string }; date: string; person: { id: string; name: string } | null }[]; ahead: { run: { id: string; name: string }; date: string; person: { id: string; name: string } | null }[] };
export const leftText = (date: string, today: string) => { const d = daysLeft(date, today) as number; return d < 0 ? -d + '일 지남' : d === 0 ? '오늘까지' : d + '일 남음'; };
export const usedLine = (w: Workspace, lot: string) => lastLine(usesOf(view(w.onto), lot, w.today)) as string;
export function ExpiringCard({ w, open, order }: { w: Workspace; open: (id: string) => void; order: (lot: Entity) => React.ReactNode }) {
  const { soon, past } = useMemo(() => expiringLots(w), [w.onto, w.today]), g = view(w.onto);
  if (!soon.length && !past.length) return <div className="card c settled">일주일 안에 끝나는 시약이 없어요</div>;
  const row = (l: Entity) => { const u = usesOf(g, l.id, w.today) as Uses, risk = u.ahead.find(x => x.date > l.attrs.expiry); return (
    <div key={l.id} className="irow stockrow ex-row"><Token e={l} size={32} />
      <button className="ititle" onClick={() => open(l.id)}><span>{l.name}</span><small>{l.attrs.expiry}까지 · 남은 수량 {l.attrs.quantity} {l.attrs.unit || ''}</small><small>{lastLine(u)}</small>{risk && <small className="is-warn">{risk.run.name}({md(risk.date)}{risk.person ? ', ' + risk.person.name : ''})에 이 Lot을 쓸 계획인데, 그날이면 유효기간이 지나요.</small>}</button>
      <span className={'state ' + (l.attrs.expiry < w.today ? 'bad' : 'warn')}>{leftText(l.attrs.expiry, w.today)}</span>{order(l)}
    </div>
  ); };
  return <div className="card c">{soon.length > 0 && <p className="ex-h">일주일 안에 끝남 {soon.length}</p>}{soon.map(row)}{past.length > 0 && <p className="ex-h">이미 지남 {past.length}</p>}{past.map(row)}</div>;
}

// ───────── 보고서 ─────────
export function UsageReport({ w, start, close, open }: { w: Workspace; start: { months?: number; project?: string }; close: () => void; open: (id: string) => void }) {
  const [months, setMonths] = useState(start.months && start.months > 0 ? start.months : 6), [project, setProject] = useState(start.project || ''), [all, setAll] = useState(false), [wide, setWide] = useState<string | null>(null), [cls, setCls] = useState('');
  const r = useMemo(() => make(w, months, project), [w.onto, w.today, months, project]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key); document.body.classList.add('has-report');
    return () => { document.removeEventListener('keydown', key); document.body.classList.remove('has-report'); };
  }, []);
  const byId = useMemo(() => new Map(w.onto.entities.map(e => [e.id, e])), [w.onto.entities]);
  const projects = useMemo(() => w.onto.entities.filter(e => e.type === 'project' && e.status === 'confirmed').sort((a, b) => a.name.localeCompare(b.name)), [w.onto.entities]);
  const rows = r.rows.filter(x => x.total > 0 && (!cls || x.cls === cls)), shown = all ? rows : rows.slice(0, 12), rare = r.rows.filter(x => r.rare.includes(x.id)), classes = [...new Set(r.rows.map(x => x.cls).filter(Boolean))].sort();
  const max = Math.max(1, ...r.rows.flatMap(x => r.months.map(m => x.months[m] || 0))), pmax = Math.max(1, ...r.projects.flatMap(x => r.months.map(m => x.months[m] || 0)));
  // 칸의 진하기는 그 표에서 가장 큰 수에 견준 것입니다(한 가지 색의 진하기만 씁니다).
  const heat = (n: number, top: number) => n ? { background: `color-mix(in srgb, var(--accent) ${Math.round(8 + n / top * 52)}%, transparent)` } : undefined;
  const head = <tr><th>시약</th>{r.months.map(m => <th key={m} className="n">{monthLabel(m)}</th>)}<th className="n">합계</th><th>마지막으로 쓴 사람</th><th className="n">남은 재고</th></tr>;
  const go = (id: string) => { close(); open(id); };
  const reagent = (id: string, name: string) => <button type="button" className="ur-name" onClick={() => go(id)}>{byId.get(id) && <Token e={byId.get(id)!} size={24} bare />}<span>{name}</span></button>;
  return createPortal(
    <div className="ur-bg" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <article className="ur" role="dialog" aria-modal="true" aria-label="시약 사용 보고서">
        <header className="ur-top">
          <div><h2>시약 사용 보고서</h2><p>{w.name} · {r.from.replaceAll('-', '. ')} – {r.today.replaceAll('-', '. ')}{r.project ? ' · ' + r.project : ' · 모든 과제'}</p></div>
          <div className="ur-tools">
            <span className="ps-seg" role="group" aria-label="기간">{[1, 3, 6, 12].map(n => <button type="button" key={n} aria-pressed={months === n} onClick={() => setMonths(n)}>{n === 1 ? '이번 달' : n + '달'}</button>)}</span>
            <select value={project} onChange={e => setProject(e.target.value)} aria-label="과제"><option value="">모든 과제</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <button type="button" className="ghost sm" onClick={() => saveCsv(r)}><Ic name="down2" size={15} />표 파일</button><button type="button" className="ghost sm" onClick={() => window.print()}><Ic name="print" size={15} />인쇄</button>
            <button type="button" className="ps-x" onClick={close} aria-label="닫기"><Ic name="x" size={18} /></button>
          </div>
        </header>
        <div className="ur-body">
          <div className="ur-nums"><div><b>{r.runs.toLocaleString()}<small>건</small></b><span>시약을 쓴 실행</span></div><div><b>{r.used}<small>/ {r.reagents}종</small></b><span>쓴 시약</span></div><div><b>{rare.length}<small>종</small></b><span>재고가 있는데 거의 안 쓴 시약</span></div><div><b>{r.rows.filter(x => x.soon !== null && x.soon >= 0 && x.soon <= 7).length}<small>종</small></b><span>일주일 안에 유효기간 끝남</span></div></div>
          {!r.runs ? <p className="ur-none">이 기간에 시약을 쓴 실행 기록이 없습니다.</p> : <>
            <section><div className="ur-h"><h3>자주 쓴 시약, 달마다</h3><select value={cls} onChange={e => setCls(e.target.value)} aria-label="시약 분류"><option value="">모든 분류</option>{classes.map(c => <option key={c}>{c}</option>)}</select></div>
              <div className="ur-scroll"><table><thead>{head}</thead><tbody>{shown.map(x => <tr key={x.id}><th>{reagent(x.id, x.name)}</th>{r.months.map(m => <td key={m} className="n" style={heat(x.months[m] || 0, max)}>{x.months[m] || <i>·</i>}</td>)}<td className="n"><b>{x.total}</b></td><td>{x.last ? <span className="ur-last">{x.last.person?.name || '—'}<small>{md(x.last.date)} · {x.last.run.name}</small></span> : '—'}</td><td className="n">{x.lots ? <span>{x.stock.toLocaleString()} {x.unit}{x.soon !== null && x.soon <= 7 && <small className="is-warn">{x.soon < 0 ? '유효기간 지남' : x.soon + '일 남음'}</small>}</span> : '없음'}</td></tr>)}</tbody></table></div>
              {rows.length > 12 && <button type="button" className="link more" onClick={() => setAll(!all)}>{all ? '접기' : `쓴 시약 ${rows.length}종 모두 보기`}</button>}
            </section>
            <section><div className="ur-h"><h3>과제마다 쓴 시약</h3><small>누르면 그 과제가 쓴 시약이 달마다 나옵니다</small></div>
              <div className="ur-scroll"><table><thead><tr><th>과제</th>{r.months.map(m => <th key={m} className="n">{monthLabel(m)}</th>)}<th className="n">합계</th><th>많이 쓴 시약</th></tr></thead>
                {r.projects.map(p => { const top = Object.entries(p.reagents).sort((a, b) => b[1] - a[1]), on = wide === p.id || r.projects.length === 1; return (
                  <tbody key={p.id || 'none'} className={on ? 'is-open' : ''}>
                    <tr><th><button type="button" className="ur-name" aria-expanded={on} onClick={() => setWide(on ? null : p.id)}>{byId.get(p.id) && <Token e={byId.get(p.id)!} size={24} bare />}<span>{p.name}</span><Ic name="down" size={14} /></button></th>{r.months.map(m => <td key={m} className="n" style={heat(p.months[m] || 0, pmax)}>{p.months[m] || <i>·</i>}</td>)}<td className="n"><b>{p.total}</b></td><td className="ur-top3">{top.slice(0, 3).map(([id, n]) => <span key={id}>{byId.get(id)?.name} <b>{n}</b></span>)}{top.length > 3 && <small>외 {top.length - 3}종</small>}</td></tr>
                    {on && top.map(([id, n]) => <tr key={id} className="ur-sub"><th>{reagent(id, byId.get(id)?.name || id)}</th>{r.months.map(m => <td key={m} className="n">{p.detail[id]?.[m] || <i>·</i>}</td>)}<td className="n">{n}</td><td /></tr>)}
                  </tbody>
                ); })}
              </table></div>
            </section>
            {rare.length > 0 && <section><div className="ur-h"><h3>재고가 있는데 거의 안 쓴 시약</h3><small>{project ? '이 과제에서 ' : ''}{span(r)} 동안 두 번 이하로 썼거나 석 달 넘게 쓰지 않은 것</small></div>
              <div className="ur-scroll"><table><thead><tr><th>시약</th><th className="n">{span(r)}</th><th>마지막으로 쓴 사람</th><th className="n">남은 재고</th><th>유효기간</th></tr></thead><tbody>{rare.map(x => <tr key={x.id}><th>{reagent(x.id, x.name)}</th><td className="n">{x.total}</td><td>{x.last ? <span className="ur-last">{x.last.person?.name || '—'}<small>{x.last.date} · {x.last.run.name}</small></span> : '쓴 기록 없음'}</td><td className="n">{x.stock.toLocaleString()} {x.unit}</td><td>{x.soon === null ? '—' : x.soon < 0 ? <span className="is-warn">지남</span> : x.soon <= 7 ? <span className="is-warn">{x.soon}일 남음</span> : x.soon + '일 남음'}</td></tr>)}</tbody></table></div>
            </section>}
          </>}
          <p className="ur-foot">숫자는 그 시약의 Lot을 쓴 실행의 수입니다. 실행 기록에 쓴 양(mL · 장)이 없어 양은 세지 않았습니다. 아직 하지 않은 계획은 뺐습니다.</p>
        </div>
      </article>
    </div>, document.body);
}
