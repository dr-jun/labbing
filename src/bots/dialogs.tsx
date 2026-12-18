// 대화 목록의 창들: 단체방 만들기 · 고치기, 지우기 확인
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LIMITS } from '../../shared/roster.mjs';
import { useBx } from './ctx';
import { Face } from './Face';
import { Search, X } from './icons';
import { flushRoster, roster, useRoster } from './store';

export function DialogShell({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return;
      const f = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea')]; if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); before?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(<div className="bx"><div className="bx-scrim" onClick={onClose} /><div className="rdlg" role="dialog" aria-modal="true" aria-label={label} ref={ref}>{children}</div></div>, document.body);
}

export function ConfirmDialog({ title, body, ok, danger = true, onOk, onClose }: { title: string; body: string; ok: string; danger?: boolean; onOk: () => void; onClose: () => void }) {
  return (
    <DialogShell label={title} onClose={onClose}>
      <div className="rdlg-head"><b>{title}</b></div>
      <div className="rdlg-body"><p>{body}</p></div>
      <div className="rdlg-foot"><button className="btn" onClick={onClose} autoFocus>취소</button><button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={() => { onClose(); onOk(); }}>{ok}</button></div>
    </DialogShell>
  );
}

export function ChannelDialog({ id, onClose }: { id?: string; onClose: () => void }) {
  const { items, openRoom } = useBx(), cur = useRoster(s => s.channels.find(c => c.id === id));
  const [name, setName] = useState(cur?.name ?? ''), [q, setQ] = useState(''), [pick, setPick] = useState<string[]>(cur?.members ?? []);
  const words = q.trim().toLowerCase();
  // 만든 Bot과 역할 Bot을 먼저, 대상 Bot은 찾았을 때나 이미 고른 것만 보여 줍니다(수가 많습니다).
  const list = items.filter(x => x.kind !== 'me' && x.kind !== 'channel' && (words ? (x.name + ' ' + x.sub).toLowerCase().includes(words) : ['custom', 'role'].includes(x.kind) || pick.includes(x.id))).sort((a, b) => Number(b.kind === 'custom') - Number(a.kind === 'custom')).slice(0, 60);
  const toggle = (x: string) => setPick(s => s.includes(x) ? s.filter(y => y !== x) : s.length >= LIMITS.members ? s : [...s, x]);
  const ready = !!name.trim() && pick.length > 0;
  const submit = () => {
    if (!ready) return;
    onClose();
    if (cur) return roster.editChannel(cur.id, { name: name.trim(), members: pick });
    const made = roster.addChannel(name.trim(), pick);
    if (made) { openRoom(made); flushRoster(); }
  };
  return (
    <DialogShell label={cur ? '단체방 편집' : '새 단체방'} onClose={onClose}>
      <div className="rdlg-head"><b>{cur ? '단체방 편집' : '새 단체방'}</b><button className="btn ghost icon sm" aria-label="닫기" onClick={onClose}><X /></button></div>
      <div className="rdlg-body">
        <div className="field"><label htmlFor="ch-name">단체방 이름</label><input id="ch-name" className="input" autoFocus value={name} maxLength={LIMITS.name} placeholder="예: 다음 실험 회의" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit(); }} /></div>
        <div className="field"><label htmlFor="ch-find">Bot 추가 <span>{pick.length}/{LIMITS.members}</span></label><span className="rooms-find"><Search size={15} /><input id="ch-find" value={q} placeholder="Bot 찾기(장비 · 시설 · 시약 · 사람도 돼요)" onChange={e => setQ(e.target.value)} /></span></div>
        <ul className="ch-list">
          {list.map(c => {
            const on = pick.includes(c.id);
            return <li key={c.id}><label className={on ? 'on' : ''}><input type="checkbox" checked={on} disabled={!on && pick.length >= LIMITS.members} onChange={() => toggle(c.id)} /><Face item={c} size={28} still /><b>{c.name}</b><span className="truncate">{c.sub}</span></label></li>;
          })}
          {list.length === 0 && <li className="rooms-none">찾는 Bot이 없어요</li>}
        </ul>
        <p className="set-note">그냥 말하면 알맞은 Bot 하나가 답해요. @이름으로 부르면 그 Bot이 답해요.</p>
      </div>
      <div className="rdlg-foot"><button className="btn primary" disabled={!ready} onClick={submit}>{cur ? '저장' : '만들기'}</button></div>
    </DialogShell>
  );
}
