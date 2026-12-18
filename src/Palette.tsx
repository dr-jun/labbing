// 찾기 창(⌘K, 0.17.0). 온톨로지 객체 · 화면 · Bot 방 · 행동을 한 칸에서 찾습니다.
// 객체는 서버가 그 사람의 눈으로 걸러 보낸 것만 있으므로, 볼 권한이 없는 기록은 애초에 찾히지 않습니다.
// 객체가 9천여 개라 이름을 소문자로 한 번만 만들어 두고, 글자를 칠 때마다 한 번 훑어 점수가 높은 30개만 남깁니다.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Ic } from './icons';
import { Token } from './sprites';
import { T } from './views';
import { BotAvatar, PersonFace, TAB_ICON, type BotRef, type Tab } from './Shell';
import type { Entity, Workspace } from './types';

type Hit = { key: string; kind: '객체' | '화면' | 'Bot' | '행동'; title: string; sub: string; icon: ReactNode; run: () => void };
export type Action = { key: string; title: string; sub?: string; icon: ReactNode; words?: string; run: () => void };

const score = (name: string, q: string) => name === q ? 100 : name.startsWith(q) ? 70 : name.includes(' ' + q) ? 55 : name.includes(q) ? 40 : 0;

export function Palette({ open, setOpen, w, byId, bots, tabs, go, openObj, openRoom, actions, enter }: {
  open: boolean; setOpen: (v: boolean) => void; w: Workspace; byId: Map<string, Entity>; bots: Map<string, BotRef>;
  tabs: [Tab, string][]; go: (t: Tab) => void; openObj: (id: string) => void; openRoom: (id: string) => void; actions: Action[]; enter: (personId: string) => void;
}) {
  const [q, setQ] = useState(''), [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  useEffect(() => { if (open) { setQ(''); setIdx(0); requestAnimationFrame(() => input.current?.focus()); } }, [open]);
  // 찾을 객체: 거절된 것은 빼고, 이름을 소문자로 미리 만들어 둡니다(연구실이 바뀔 때만 다시 만듭니다).
  const pool = useMemo(() => w.onto.entities.filter(e => e.status !== 'rejected').map(e => ({ e, low: e.name.toLowerCase() })), [w.onto.entities]);
  const botPool = useMemo(() => [...bots.entries()].map(([id, b]) => ({ id, b, low: b.name.toLowerCase() })), [bots]);

  const hits = useMemo<Hit[]>(() => {
    if (!open) return [];
    const t = q.trim().toLowerCase();
    const screens: Hit[] = tabs.filter(([, l]) => !t || l.toLowerCase().includes(t))
      .map(([k, l]) => ({ key: 'tab:' + k, kind: '화면', title: l, sub: '화면', icon: <Ic name={TAB_ICON[k]} size={18} />, run: () => go(k) }));
    const acts: Hit[] = actions.filter(a => !t || (a.title + ' ' + (a.words || '')).toLowerCase().includes(t))
      .map(a => ({ key: 'act:' + a.key, kind: '행동', title: a.title, sub: a.sub || '행동', icon: a.icon, run: a.run }));
    if (!t) return [...screens, ...acts];
    // 사람 이름을 치면 '○○○로 보기'도 행동으로 나옵니다(지금 보는 사람은 빼고).
    const people: Hit[] = w.personas.filter(p => p.id !== w.persona.id && p.name.toLowerCase().includes(t)).slice(0, 3)
      .map(p => ({ key: 'as:' + p.id, kind: '행동', title: p.name + '(으)로 보기', sub: p.class, icon: <PersonFace avatar={p.avatar} size={24} />, run: () => enter(p.id) }));
    const found: { s: number; e: Entity }[] = [];
    for (const x of pool) { const s = score(x.low, t); if (s) found.push({ s: s - x.low.length * 0.02, e: x.e }); }
    found.sort((a, b) => b.s - a.s);
    const objs: Hit[] = found.slice(0, 30).map(({ e }) => ({ key: 'obj:' + e.id, kind: '객체', title: e.name, sub: T[e.type]?.label || e.type, icon: <Token e={e} size={24} bare />, run: () => openObj(e.id) }));
    const botHits: Hit[] = botPool.map(x => ({ x, s: score(x.low, t) })).filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, 5)
      .map(({ x }) => ({ key: 'bot:' + x.id, kind: 'Bot', title: x.b.name, sub: 'Bot 방 열기', icon: <BotAvatar id={x.id} bots={bots} byId={byId} size={24} />, run: () => openRoom(x.id) }));
    return [...objs.slice(0, 12), ...botHits, ...screens, ...people, ...acts, ...objs.slice(12)];
  }, [open, q, pool, botPool, tabs, actions]);

  // 고른 줄이 보이도록 목록을 따라 내립니다.
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [idx]);
  if (!open) return null;
  const choose = (h?: Hit) => { if (!h) return; setOpen(false); h.run(); };
  return (
    <div className="palette-wrap" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="찾기">
        <label className="palette-in">
          <Ic name="search" size={19} />
          <input ref={input} value={q} placeholder="기록 이름, 화면, 행동" aria-label="찾기" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={hits[idx] ? 'ph-' + idx : undefined}
            onChange={e => { setQ(e.target.value); setIdx(0); }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(i => Math.min(hits.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(i => Math.max(0, i - 1)); }
              else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); choose(hits[idx]); }
              else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
            }} />
          <kbd>esc</kbd>
        </label>
        <ul className="palette-list" id="palette-list" role="listbox" ref={list}>
          {hits.length === 0 && <li className="palette-none">찾는 것이 없어요. 볼 권한이 없는 기록은 나오지 않아요.</li>}
          {hits.map((h, i) => (
            <li key={h.key} role="option" id={'ph-' + i} aria-selected={i === idx}>
              <button className={i === idx ? 'on' : ''} onMouseMove={() => i !== idx && setIdx(i)} onClick={() => choose(h)} tabIndex={-1}>
                <span className="ph-ic">{h.icon}</span><span className="ph-t">{h.title}</span><span className="ph-s">{h.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
