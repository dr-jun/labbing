// 지도 카드에서 하는 시설 일(0.23.0): 출입 상태, 방 · 장비 시간 예약, 동물실의 마우스 주문 요청, 장비의 수리 연락처와 고장 알리기.
// 서버(server/facility.mjs)가 같은 규칙으로 다시 확인합니다. 여기서는 고르기 쉽게 보여 주기만 합니다.
import { useEffect, useMemo, useState } from 'react';
import { SLOTS, overlaps, entryText } from '../../shared/facility.mjs';
import type { Entity, Workspace } from '../types';
import { nim } from '../../shared/text.mjs';

type Run = (type: string, payload: Record<string, unknown>) => Promise<string | null>;
export type Entry = { need: string; ok: boolean; until?: string; expired?: string };
const plain = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, '');

// 출입 상태 한 줄: 들어갈 수 있으면 초록, 교육이 없거나 끝났으면 빨강.
export function EntryLine({ x }: { x?: Entry }) {
  if (!x) return null;
  return <p className={'lc-entry ' + (x.ok ? 'is-ok' : 'is-no')}><i />{entryText(x)}</p>;
}

// 그 대상(방 · 장비)의 살아 있는 예약입니다.
function bookingsOf(w: Workspace, targetId: string) {
  const ents = new Map(w.onto.entities.map(e => [e.id, e]));
  return w.onto.relations.filter(r => r.type === 'reserves' && r.to === targetId && r.status === 'confirmed').map(r => {
    const e = ents.get(r.from), by = e && w.onto.relations.find(x => x.type === 'reserved_by' && x.from === e.id && x.status === 'confirmed');
    return e && e.status === 'confirmed' ? { e, start: String(e.attrs.start || ''), end: String(e.attrs.end || ''), by: by ? ents.get(by.to) : undefined } : null;
  }).filter(Boolean) as { e: Entity; start: string; end: string; by?: Entity }[];
}
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const dayLabel = (d: string, today: string) => d === today ? '오늘' : d === addDays(today, 1) ? '내일' : Number(d.slice(5, 7)) + '/' + Number(d.slice(8)) + ' (' + '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()] + ')';

// 시간 예약: 날짜를 고르면 그날의 예약이 막대에 보이고, 빈 시간을 골라 잡습니다. 내 예약은 취소할 수 있습니다.
export function Booking({ w, target, name, blocked, run, busy }: { w: Workspace; target: string; name: string; blocked?: string; run: Run; busy: boolean }) {
  const [day, setDay] = useState(w.today), [open, setOpen] = useState(false), [from, setFrom] = useState('10:00'), [to, setTo] = useState('11:00'), [why, setWhy] = useState(''), [done, setDone] = useState('');
  useEffect(() => { setOpen(false); setDone(''); setDay(w.today); }, [target, w.today]);
  const all = useMemo(() => bookingsOf(w, target), [w, target]);
  const list = all.filter(b => b.start.startsWith(day)).sort((a, b) => a.start.localeCompare(b.start));
  const clash = list.find(b => overlaps(day + ' ' + from, day + ' ' + to, b.start, b.end));
  const days = Array.from({ length: 7 }, (_, i) => addDays(w.today, i));
  const span = toMin('22:00') - toMin('08:00');
  const submit = async () => {
    if (from >= to || clash) return;
    const id = await run('booking.add', { target, date: day, start: from, end: to, purpose: why.trim() });
    if (id) { setOpen(false); setWhy(''); setDone(`${dayLabel(day, w.today)} ${from}–${to} 예약을 잡았어요.`); }
  };
  return (
    <section className="lc-book" aria-label={name + ' 시간 예약'}>
      <div className="lc-sec"><b>시간 예약</b><select value={day} onChange={e => { setDay(e.target.value); setDone(''); }} aria-label="날짜">{days.map(d => <option key={d} value={d}>{dayLabel(d, w.today)}</option>)}</select></div>
      <div className="lc-day" aria-hidden="true">
        {list.map(b => { const a = toMin(b.start.slice(11)) - toMin('08:00'), z = toMin(b.end.slice(11)) - toMin('08:00'); return <i key={b.e.id} className={b.by?.id === w.persona.id ? 'mine' : ''} style={{ left: Math.max(0, a / span * 100) + '%', width: Math.max(1.5, (Math.min(z, span) - Math.max(a, 0)) / span * 100) + '%' }} />; })}
        {open && from < to && <i className={'pick' + (clash ? ' bad' : '')} style={{ left: (toMin(from) - toMin('08:00')) / span * 100 + '%', width: (toMin(to) - toMin(from)) / span * 100 + '%' }} />}
        {['08:00', '12:00', '17:00', '22:00'].map(h => <span key={h} style={{ left: (toMin(h) - toMin('08:00')) / span * 100 + '%' }}>{h.slice(0, 2)}</span>)}
      </div>
      {list.length ? <ul className="lc-slots">{list.map(b => (
        <li key={b.e.id}><span>{b.start.slice(11)}–{b.end.slice(11)}</span><span>{b.by?.name || '예약'}{b.e.attrs.purpose ? ' · ' + b.e.attrs.purpose : ''}</span>
          {(b.by?.id === w.persona.id || w.lead) && b.end > w.today + ' 00:00' && <button type="button" className="ghost xs" disabled={busy} onClick={() => void run('booking.cancel', { id: b.e.id }).then(id => { if (id) setDone('예약을 취소했어요.'); })}>취소</button>}</li>
      ))}</ul> : <p className="lc-note">{dayLabel(day, w.today)}은 비어 있어요.</p>}
      {done && <p className="lc-done" role="status">{done}</p>}
      {blocked ? <p className="lc-note is-bad">{blocked}</p> : !open ? (
        <div className="lc-row"><button type="button" className="ghost sm is-wide" onClick={() => { setOpen(true); setDone(''); }}>{dayLabel(day, w.today)} 예약 잡기</button></div>
      ) : (
        <form className="lc-form" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <div className="lc-two">
            <label>시작<select value={from} onChange={e => { const v = e.target.value; setFrom(v); if (to <= v) setTo(SLOTS[Math.min(SLOTS.indexOf(v) + 2, SLOTS.length - 1)]); }}>{SLOTS.slice(0, -1).map(s => <option key={s}>{s}</option>)}</select></label>
            <label>끝<select value={to} onChange={e => setTo(e.target.value)}>{SLOTS.filter(s => s > from).map(s => <option key={s}>{s}</option>)}</select></label>
          </div>
          <label>용도(적지 않아도 돼요)<input value={why} onChange={e => setWhy(e.target.value)} maxLength={80} placeholder="예: R-0712 염색 · 랩미팅" /></label>
          {clash && <p className="lc-note is-bad">{nim(clash.by?.name || '다른 사람')}의 예약({clash.start.slice(11)}–{clash.end.slice(11)})과 겹쳐요.</p>}
          <div className="lc-row"><button type="button" className="ghost sm" onClick={() => setOpen(false)}>닫기</button><button type="submit" className="primary sm" disabled={busy || !!clash || from >= to}>예약하기</button></div>
        </form>
      )}
    </section>
  );
}

// 동물실: 마우스 주문 요청. 계통 · 성별 · 주령 · 마릿수 · 입고 희망일 · 동물실험 승인을 고르면 승인 대기 요청으로 올라갑니다(대신 주문하지 않습니다).
export function MouseOrder({ w, run, busy }: { w: Workspace; run: Run; busy: boolean }) {
  const strains = w.onto.entities.filter(e => e.type === 'strain' && e.status === 'confirmed');
  const ethics = w.onto.entities.filter(e => e.type === 'ethics' && e.status === 'confirmed' && /IACUC/.test(e.attrs?.class || e.name) && (!e.attrs?.expiry || e.attrs.expiry >= w.today))
    .sort((a, b) => String(b.attrs.expiry || '').localeCompare(String(a.attrs.expiry || '')));
  const [open, setOpen] = useState(false), [done, setDone] = useState('');
  const [f, setF] = useState({ strainId: '', sex: '수컷', age: '8', count: '10', date: addDays(w.today, 14), ethicsId: '', note: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));
  const strain = f.strainId || strains[0]?.id || '', iacuc = ethics.find(e => e.id === f.ethicsId) || ethics[0];
  const short = iacuc?.attrs?.expiry && iacuc.attrs.expiry < f.date;
  const mine = w.onto.actions.filter(a => a.kind === 'order_animal').slice(0, 3);
  const STATE: Record<string, string> = { pending: '승인 대기', approved: '승인됨', executed: '주문 요청됨', rejected: '거절됨' };
  if (!strains.length) return null;
  const submit = async () => {
    const id = await run('purchase.animal', { strainId: strain, sex: f.sex, age: Number(f.age), count: Number(f.count), date: f.date, ethicsId: iacuc?.id, note: f.note.trim() });
    if (id) { setOpen(false); setDone('주문 요청을 올렸어요. 승인되면 담당자가 공급사에 주문해요.'); }
  };
  return (
    <section className="lc-book" aria-label="마우스 주문">
      <div className="lc-sec"><b>마우스 주문</b>{!open && <button type="button" className="ghost xs" onClick={() => { setOpen(true); setDone(''); }}>주문 요청하기</button>}</div>
      {done && <p className="lc-done" role="status">{done}</p>}
      {mine.length > 0 && !open && <ul className="lc-slots">{mine.map(a => <li key={a.id}><span>{STATE[a.status] || a.status}</span><span title={a.reason}>{a.reason.split(' · ').slice(1, 2).join('')}</span></li>)}</ul>}
      {open && (
        <form className="lc-form" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <label>계통<select value={strain} onChange={set('strainId')}>{strains.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <div className="lc-two">
            <label>성별<select value={f.sex} onChange={set('sex')}>{['수컷', '암컷', '무관'].map(s => <option key={s}>{s}</option>)}</select></label>
            <label>주령<input type="number" min={3} max={30} value={f.age} onChange={set('age')} /></label>
          </div>
          <div className="lc-two">
            <label>마릿수<input type="number" min={1} max={100} value={f.count} onChange={set('count')} /></label>
            <label>입고 희망일<input type="date" min={w.today} value={f.date} onChange={set('date')} /></label>
          </div>
          {ethics.length ? <label>동물실험 승인<select value={iacuc?.id || ''} onChange={set('ethicsId')}>{ethics.map(e => <option key={e.id} value={e.id}>{e.attrs.number ? 'IACUC ' + e.attrs.number : e.name}{e.attrs.expiry ? ' · ' + e.attrs.expiry + '까지' : ''}</option>)}</select></label>
            : <p className="lc-note is-bad">고를 수 있는 동물실험 승인이 없어요. 승인을 볼 수 있는 사람에게 부탁해 주세요.</p>}
          {short && <p className="lc-note is-bad">이 승인은 {iacuc!.attrs.expiry}에 끝나서 입고일을 덮지 못해요. 다른 승인을 고르거나 입고일을 당겨 주세요.</p>}
          <label>메모(적지 않아도 돼요)<input value={f.note} onChange={set('note')} maxLength={120} placeholder="예: 케이지 2개 · 사육실 B012" /></label>
          <p className="lc-note">요청만 올라가요. 승인된 뒤 담당자가 공급사에 주문해요.</p>
          <div className="lc-row"><button type="button" className="ghost sm" onClick={() => setOpen(false)}>닫기</button><button type="submit" className="primary sm" disabled={busy || !iacuc || !!short}>요청 올리기</button></div>
        </form>
      )}
    </section>
  );
}

// 장비: 고장 나면 누구에게 연락하는지(연구실 담당 · 수리 업체) 보여 주고, 고장 · 고침을 알립니다.
export function Repair({ w, e, run, busy }: { w: Workspace; e: Entity; run: Run; busy: boolean }) {
  const [done, setDone] = useState('');
  useEffect(() => setDone(''), [e.id]);
  const mgrId = w.onto.relations.find(r => r.type === 'managed_by' && r.from === e.id && r.status === 'confirmed')?.to, mgr = mgrId && w.onto.entities.find(x => x.id === mgrId);
  const a = e.attrs || {}, down = !!e.flags?.state, canFlag = w.access?.equipment === 'edit' && w.myRole !== 'viewer';
  if (!mgr && !a.service_company) return null;
  const flag = async (state: 'down' | 'ok') => { const id = await run('capture.apply', { id: e.id, state, say: state === 'down' ? plain(e.name) + ' 고장' : plain(e.name) + ' 고쳐짐' }); if (id) setDone(state === 'down' ? '고장으로 표시했어요. 아래 연락처로 수리를 불러 주세요.' : '정상으로 되돌렸어요.'); };
  return (
    <section className="lc-book" aria-label="수리 연락처">
      <div className="lc-sec"><b>고장 나면</b>{canFlag && (down
        ? <button type="button" className="ghost xs" disabled={busy} onClick={() => void flag('ok')}>고쳐졌어요</button>
        : <button type="button" className="ghost xs is-danger" disabled={busy} onClick={() => void flag('down')}>고장 알리기</button>)}</div>
      {done && <p className="lc-done" role="status">{done}</p>}
      <dl className="lc-contact">
        {mgr && <><dt>연구실 담당</dt><dd>{mgr.name}</dd></>}
        {a.service_company && <><dt>수리 업체</dt><dd>{a.service_company}</dd></>}
        {a.service_person && <><dt>담당 기사</dt><dd>{a.service_person}</dd></>}
        {a.service_phone && <><dt>전화</dt><dd><a href={'tel:' + a.service_phone.replace(/[^\d+]/g, '')}>{a.service_phone}</a></dd></>}
        {a.service_email && <><dt>메일</dt><dd><a href={'mailto:' + a.service_email + '?subject=' + encodeURIComponent(plain(e.name) + ' 수리 요청')}>{a.service_email}</a></dd></>}
      </dl>
    </section>
  );
}
