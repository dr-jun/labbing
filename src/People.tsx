// 누가 어디에서 무엇을 하나(고침 11, 공동연구자 의견 2). 연구실 화면 위의 사람 줄, 모두 보기 창, 대화 카드가 같은 셈(shared/whereabouts.mjs)을 씁니다.
// 위치를 추적하지 않습니다. 각자 알린 상태 · 오늘의 예약 · 실행 중인 기록만 씁니다.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { EditFace, PersonFace } from './Shell';
import { Ic, type IconName } from './icons';
import { withIds, type Act } from './views';
import { FACE_ON, nav } from './go';
import { PRESENCE_LABEL, countsOf, sortPresence } from '../shared/whereabouts.mjs';
import type { Where, Workspace } from './types';
import './daily.css';

type State = Where['state'];
const LABEL = PRESENCE_LABEL as Record<State, string>, SAY: Record<State, string> = { in: '출근', home: '재택', out: '외근', off: '휴가', left: '퇴근', none: '아직 안 옴' };
const ICON: Record<State, IconName> = { in: 'pin', home: 'home', out: 'bag', off: 'sun', left: 'out', none: 'dashed' };
const sorted = (l: Where[]) => sortPresence(l) as Where[], counts = (l: Where[]) => countsOf(l) as Record<State, number>;
const useFaces = (w: Workspace) => useMemo(() => { const m = new Map(w.personas.map(p => [p.id, p.avatar])); for (const e of w.onto.entities) if (e.type === 'person' && e.attrs?.avatar) m.set(e.id, e.attrs.avatar); return m; }, [w.personas, w.onto.entities]);
// 한 사람의 두 번째 줄: 어디에서 무엇을
const line = (x: Where) => x.state === 'in' ? [x.room?.name || '연구실', x.doing].filter(Boolean).join(' · ') : [SAY[x.state], x.doing].filter(Boolean).join(' · ');

function Summary({ list }: { list: Where[] }) {
  const c = counts(list);
  return <span className="pp-sum"><b>{c.in}<small>/{list.length}명 출근</small></b>{(['home', 'out', 'off', 'left', 'none'] as State[]).filter(s => c[s]).map(s => <span key={s} className={'pp-n is-' + s}>{LABEL[s]} {c[s]}</span>)}</span>;
}

// ───────── 연구실 화면의 사람 줄 ─────────
export function PeopleStrip({ w, act, locate }: { w: Workspace; act: Act; locate: (id: string) => boolean }) {
  const faces = useFaces(w), list = useMemo(() => sorted(w.presence || []), [w.presence]), [open, setOpen] = useState(false);
  // 찾기 창 · 대화 카드에서 온 '모두 보기'
  useEffect(() => { const on = () => setOpen(true); window.addEventListener('labbing:people', on); return () => window.removeEventListener('labbing:people', on); }, []);
  if (!list.length) return null;
  const mine = list.find(x => x.id === w.persona.id);
  return (
    <div className="pp">
      <button type="button" className="pp-head" onClick={() => setOpen(true)} title="모두 보기"><Summary list={list} /></button>
      <div className="pp-scroll" role="list">
        {list.map(x => (
          <button type="button" role="listitem" key={x.id} className={'pp-chip is-' + x.state} title={x.name + ' · ' + line(x)} onClick={() => { if (x.state !== 'in' || !locate(x.id)) setOpen(true); }}>
            <span className="pp-face"><PersonFace avatar={faces.get(x.id)} size={30} /><i /></span><span className="pp-t"><b>{x.name}</b><small>{line(x)}</small></span>
          </button>
        ))}
      </div>
      <button type="button" className="pp-more" onClick={() => setOpen(true)}>{mine?.self || w.demo ? '모두 보기' : '내 상태 알리기'}</button>
      {open && <PeopleSheet w={w} act={act} locate={id => { if (locate(id)) setOpen(false); }} close={() => setOpen(false)} />}
    </div>
  );
}

// ───────── 모두 보기 ─────────
export function PeopleSheet({ w, act, locate, close }: { w: Workspace; act: Act; locate: (id: string) => void; close: () => void }) {
  const faces = useFaces(w), list = w.presence || [], me = list.find(x => x.id === w.persona.id);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true); }, []);
  const rooms = new Map<string, Where[]>(); for (const x of list) if (x.state === 'in') { const k = x.room?.name || '연구실'; rooms.set(k, [...(rooms.get(k) || []), x]); }
  const away = (['none', 'off', 'out', 'home', 'left'] as State[]).map(s => [s, list.filter(x => x.state === s)] as const).filter(([, l]) => l.length);
  const row = (x: Where) => (
    <li key={x.id} className="ps-row">
      {FACE_ON && w.myRole !== 'viewer' && (w.lead || x.id === w.persona.id) ? <EditFace avatar={faces.get(x.id)} size={38} name={x.name} quiet={x.id !== w.persona.id} go={() => { close(); nav.face(x.id); }} /> : <span className="pp-face"><PersonFace avatar={faces.get(x.id)} size={36} /><i className={'is-' + x.state} /></span>}
      <span className="ps-t"><b>{x.name}<small>{x.class}{x.at ? ' · ' + x.at + (x.state === 'left' ? ' 퇴근' : ' 출근') : ''}</small></b><span>{x.doing ? withIds(x.doing) : x.state === 'in' ? '자리에 있음' : x.state === 'none' ? '아직 알리지 않음' : ''}{x.from === 'booking' && <em>예약</em>}{x.next && <small> · 다음 {x.next}</small>}</span></span>
      <span className="ps-b">{x.state === 'in' && <button type="button" className="ghost sm" onClick={() => locate(x.id)}>지도에서</button>}{x.id !== w.persona.id && <button type="button" className="ghost sm" onClick={() => { close(); nav.tell({ to: x.id }); }}>말 남기기</button>}</span>
    </li>
  );
  return createPortal(
    <div className="ps-bg" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <section className="ps" role="dialog" aria-modal="true" aria-label="누가 어디에서 무엇을 하나">
        <header><div><h2>누가 어디에서 무엇을 하나</h2><Summary list={list} /></div><button type="button" className="ps-x" onClick={close} aria-label="닫기"><Ic name="x" size={18} /></button></header>
        <div className="ps-body">
          <MyState w={w} act={act} me={me} />
          {away.length > 0 && <div className="ps-col">{away.map(([s, l]) => <div key={s}><h3><Ic name={ICON[s]} size={14} />{SAY[s]} {l.length}</h3><ul>{l.map(row)}</ul></div>)}</div>}
          <div className="ps-col">{[...rooms].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko')).map(([r, l]) => <div key={r}><h3><Ic name="pin" size={14} />{r} {l.length}</h3><ul>{l.map(row)}</ul></div>)}</div>
        </div>
        <footer>각자 알린 상태와 오늘의 예약 · 실행 기록만 씁니다. 위치를 추적하지 않습니다.{w.demo && ' 이 연구실의 오늘 출근은 예시 데이터입니다.'}</footer>
      </section>
    </div>, document.body);
}
// 내 상태 알리기: 한 번 누르면 되고, 어디에서 무엇을 하는지는 적고 싶을 때만 적습니다.
function MyState({ w, act, me }: { w: Workspace; act: Act; me?: Where }) {
  const rooms = useMemo(() => w.onto.entities.filter(e => e.type === 'room' && e.status === 'confirmed').map(e => ({ id: e.id, name: e.name.replace(/\s*\([^)]*\)\s*$/, '') })), [w.onto.entities]);
  const [note, setNote] = useState(me?.self && me.from === 'said' ? me.doing : ''), [room, setRoom] = useState(me?.self ? me.room?.id || '' : ''), [busy, setBusy] = useState(false);
  if (!me || w.myRole === 'viewer') return null;
  const set = async (state: State) => { if (busy) return; setBusy(true); await act('presence.set', { state, note: note.trim(), room: state === 'in' ? room : '' }, SAY[state] + (state === 'in' || state === 'left' ? '으로' : '로') + ' 알렸어요.'); setBusy(false); };
  return (
    <form className="ps-me" onSubmit={(e: FormEvent) => { e.preventDefault(); set(me.state === 'none' || me.state === 'left' ? 'in' : me.state); }}>
      <b>나는 지금</b>
      <span className="ps-seg" role="group" aria-label="내 근무 상태">{(['in', 'home', 'out', 'off', 'left'] as State[]).map(s => <button type="button" key={s} aria-pressed={me.state === s} disabled={busy} onClick={() => set(s)}>{LABEL[s]}</button>)}</span>
      <span className="ps-say"><select value={room} onChange={e => setRoom(e.target.value)} aria-label="있는 곳"><option value="">있는 곳</option>{rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select><input value={note} onChange={e => setNote(e.target.value)} maxLength={60} placeholder="하는 일(적지 않아도 돼요)" aria-label="지금 하는 일" /><button className="ghost sm" disabled={busy}>알리기</button></span>
    </form>
  );
}

// ───────── 대화 카드 ─────────
export function PresenceCard({ w, id, room }: { w: Workspace; id?: string; room?: string }) {
  const faces = useFaces(w), list = useMemo(() => sorted(w.presence || []), [w.presence]);
  const shown = id ? list.filter(x => x.id === id) : room ? list.filter(x => x.state === 'in' && x.room?.id === room) : list.slice(0, 7);
  if (!shown.length && !room) return null;
  return (
    <div className="card c pc">
      {!id && !room && <Summary list={list} />}
      <ul>{shown.map(x => <li key={x.id}><button type="button" onClick={() => nav.person(x.id)}><span className="pp-face"><PersonFace avatar={faces.get(x.id)} size={32} /><i className={'is-' + x.state} /></span><span className="pp-t"><b>{x.name}<em>{x.class}</em></b><small>{line(x)}{x.next ? ' · 다음 ' + x.next : ''}</small></span></button></li>)}</ul>
      <div className="pc-foot">{id ? <>{shown[0].state === 'in' && <button type="button" className="ghost sm" onClick={() => nav.person(id)}>지도에서 보기</button>}{id !== w.persona.id && <button type="button" className="ghost sm" onClick={() => nav.tell({ to: id })}>말 남기기</button>}</> : <button type="button" className="ghost sm" onClick={() => nav.person()}>{list.length}명 모두 보기</button>}</div>
    </div>
  );
}
