// 사람에게 직접 남기는 말(고침 11, 공동연구자 의견 5). 그 사람의 개인 Bot 방에서 'Bot에게 묻기'와 '○○ 님에게 말 남기기'를 오갑니다.
// 남긴 말 · 본 시각 · 답이 그 방에 차례로 쌓이고, 기록 화면의 '주고받은 말'에서 한꺼번에 찾아볼 수 있습니다(서버는 전한 말 server/relay.mjs와 같은 길입니다).
import { useMemo, useState } from 'react';
import { CardView, type Ctx } from './Chat';
import { PersonFace } from './Shell';
import { Token } from './sprites';
import { withIds } from './views';
import { josa, nim } from '../shared/text.mjs';
import type { ChatMsg, Entity, Relay, Workspace } from './types';
import './daily.css';

export const RELAY_TEXT: Record<Relay['state'], string> = { sent: '아직 안 봄', seen: '확인함', answered: '답함', task: '할 일로 받음', done: '끝냄', canceled: '거둬들임' };
const LOG: Record<string, string> = { sent: '보냄', seen: '확인함', answered: '답함', task: '할 일로 적음', done: '끝냄', canceled: '거둬들임' };
const logOf = (r: Relay) => r.log?.length ? r.log : [{ at: r.at, who: r.from.name, kind: 'sent' as const }, ...(r.seenAt ? [{ at: r.seenAt, who: r.to.name, kind: 'seen' as const }] : []), ...(r.answer ? [{ at: r.seenAt || r.at, who: r.to.name, kind: 'answered' as const, text: r.answer }] : [])];
const clock = (at: string) => new Date(at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const stampOf = (at: string) => { const d = new Date(at); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + clock(at); };

export type Dm = { key: string; at: string; r: Relay; kind: 'mine' | 'theirs' | 'answer'; text?: string };
// 이 사람과 나 사이의 말. 같은 방에 이미 카드로 나온 것은 되풀이하지 않습니다.
export function dmsWith(w: Workspace, personId: string | undefined, msgs: ChatMsg[]): Dm[] {
  if (!personId) return [];
  const shown = new Set(msgs.map(m => m.card?.kind === 'relay' ? m.card.id : ''));
  return (w.relays || []).filter(r => (r.mine ? r.to.id : r.from.id) === personId && !shown.has(r.id)).flatMap((r): Dm[] => [
    { key: r.id, at: r.at, r, kind: r.mine ? 'mine' : 'theirs' }, ...(r.mine ? logOf(r).filter(x => x.kind === 'answered').map((x, i): Dm => ({ key: r.id + ':' + i, at: x.at, r, kind: 'answer', text: x.text })) : [])]);
}
// 대화 목록의 미리보기: 그 사람과 나눈 마지막 말과 그 시각
export const dmLast = (w: Workspace, personId: string): ChatMsg[] => dmsWith(w, personId, []).sort((a, b) => a.at.localeCompare(b.at)).slice(-1).map(d => ({ id: 'dm:' + d.key, at: d.at, role: 'agent', text: (d.kind === 'mine' ? '나: ' : d.kind === 'answer' ? d.r.to.name + ': ' : d.r.from.name + ': ') + (d.text || d.r.text) }));
export function DmRow({ d, w, ctx, face }: { d: Dm; w: Workspace; ctx: Ctx; face?: string }) {
  const { r } = d, about = r.about.map(x => w.onto.entities.find(e => e.id === x.id)).filter((e): e is Entity => !!e);
  if (d.kind === 'mine') return (
    <div className="dk-msg is-me is-first dm">
      <div className="dm-col"><div className="dk-bubble"><span className="dk-to">{nim(r.to.name)}에게</span>{r.text}</div>
        {about.length > 0 && <div className="dk-refs">{about.map(e => <button key={e.id} type="button" title={e.name + ' 열기'} onClick={() => ctx.open(e.id)}><Token e={e} size={20} bare /><span className="nm">{e.name}</span></button>)}</div>}
        <span className="dm-st">{clock(r.at)} · <b className={r.state === 'sent' ? '' : 'is-on'}>{RELAY_TEXT[r.state]}{r.seenAt && r.state === 'seen' ? ' ' + clock(r.seenAt) : ''}</b>{r.due && ' · 기한 ' + r.due}
          {r.state === 'sent' && <button type="button" className="link" onClick={() => ctx.act('relay.cancel', { id: r.id }, '거둬들였어요.')}>거둬들이기</button>}
          {w.demo && r.state === 'sent' && w.personas.some(p => p.id === r.to.id) && <button type="button" className="link" onClick={() => window.dispatchEvent(new CustomEvent('labbing:enter', { detail: r.to.id }))}>{josa(r.to.name, '으로/로')} 들어가 보기</button>}</span></div>
    </div>
  );
  return (
    <div className="dk-msg is-bot is-first dm"><span className="dk-av"><PersonFace avatar={face} size={34} /></span>
      <div className="dk-col"><span className="dk-name">{nim(d.kind === 'answer' ? r.to.name : r.from.name)}<em>본인이 한 말</em></span>
        {d.kind === 'answer' ? <div className="dk-line"><div className="dk-bubble">{withIds(d.text || '')}</div><time>{clock(d.at)}</time></div> : <><div className="dk-card"><CardView card={{ kind: 'relay', id: r.id }} ctx={ctx} /></div><time className="dk-under">{clock(r.at)}</time></>}</div>
    </div>
  );
}

// ───────── 기록 › 주고받은 말 ─────────
const cell = (v: string) => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
export function TalkLog({ w, open }: { w: Workspace; open: (id: string) => void }) {
  const all = w.relays || [], [side, setSide] = useState<'all' | 'mine' | 'theirs' | 'wait'>('all'), [who, setWho] = useState(''), [q, setQ] = useState('');
  const people = useMemo(() => [...new Map(all.map(r => r.mine ? [r.to.id, r.to.name] : [r.from.id, r.from.name] as [string, string]) as [string, string][])].sort((a, b) => a[1].localeCompare(b[1], 'ko')), [all]);
  const faces = useMemo(() => new Map(w.onto.entities.filter(e => e.type === 'person').map(e => [e.id, e.attrs.avatar])), [w.onto.entities]);
  const waiting = (r: Relay) => r.mine && ['sent', 'seen'].includes(r.state);
  const list = all.filter(r => (side === 'all' || (side === 'wait' ? waiting(r) : side === 'mine' ? r.mine : !r.mine)) && (!who || (r.mine ? r.to.id : r.from.id) === who) && (!q.trim() || (r.text + ' ' + (r.answer || '') + ' ' + r.about.map(x => x.name).join(' ')).toLowerCase().includes(q.trim().toLowerCase())));
  const save = () => {
    const rows = [['때', '보낸 사람', '받은 사람', '말', '이어진 기록', '지금 상태', '기한', '지나온 기록'], ...list.map(r => [stampOf(r.at), r.from.name, r.to.name, r.text, r.about.map(x => x.name).join(' / '), RELAY_TEXT[r.state], r.due || '', logOf(r).map(x => stampOf(x.at) + ' ' + x.who + ' ' + LOG[x.kind] + (x.text ? ': ' + x.text : '')).join(' / ')])];
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.href = url; a.download = '주고받은 말 ' + w.today + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <div className="card tl">
      <div className="tl-tools"><span className="ps-seg" role="group" aria-label="거르기">{([['all', '전체'], ['mine', '보낸 말'], ['theirs', '받은 말'], ['wait', '답 기다림']] as const).map(([k, l]) => <button type="button" key={k} aria-pressed={side === k} onClick={() => setSide(k)}>{l}{k === 'wait' && all.some(waiting) ? ' ' + all.filter(waiting).length : ''}</button>)}</span>
        <select value={who} onChange={e => setWho(e.target.value)} aria-label="사람"><option value="">모든 사람</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="말 · 답에서 찾기" aria-label="주고받은 말 찾기" /><button type="button" className="ghost sm" onClick={save} disabled={!list.length}>표 파일 받기</button></div>
      {!list.length && <p className="tl-none">{all.length ? '조건에 맞는 말이 없습니다.' : '아직 주고받은 말이 없습니다. 구성원의 개인 Bot 방에서 "○○ 님에게 말 남기기"를 누르면 여기에 남습니다.'}</p>}
      <ul>{list.map(r => (
        <li key={r.id}>
          <div className="tl-who"><PersonFace avatar={faces.get(r.mine ? r.to.id : r.from.id)} size={34} /><span><b>{r.from.name} → {r.to.name}</b><small>{stampOf(r.at)}</small></span><span className={'state' + (['task', 'done', 'answered'].includes(r.state) ? ' done' : r.state === 'canceled' ? ' muted' : '')}>{RELAY_TEXT[r.state]}</span></div>
          <p>{withIds(r.text)}</p>
          {r.about.length > 0 && <div className="dk-refs">{r.about.map(x => { const e = w.onto.entities.find(y => y.id === x.id); return <button key={x.id} type="button" onClick={() => open(x.id)}>{e && <Token e={e} size={20} bare />}<span className="nm">{x.name}</span></button>; })}</div>}
          {logOf(r).length > 1 && <ol>{logOf(r).slice(1).map((x, i) => <li key={i}><time>{stampOf(x.at)}</time><b>{x.who} {LOG[x.kind]}</b>{x.text && <span>{x.kind === 'answered' ? '"' + x.text + '"' : x.text}</span>}</li>)}</ol>}
        </li>
      ))}</ul>
    </div>
  );
}
