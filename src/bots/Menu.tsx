/** 누른 자리에 뜨는 메뉴(우클릭 · 길게 누르기 · 더 보기). 하위 메뉴, 방향키와 Esc 를 지원하고 화면 밖으로 나가지 않게 자리를 잡습니다. */
import './menu.css';
import { Check, ChevronRight, type Icon } from './icons';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';

export interface MenuItem { id: string; label: string; icon?: Icon; hint?: string; danger?: boolean; disabled?: boolean; checked?: boolean; sub?: MenuItem[]; onSelect?: () => void }
export type MenuEntry = MenuItem | 'sep';
export interface MenuAt { x: number; y: number; items: MenuEntry[]; label?: string }

function List({ items, at, label, onClose, onBack, root }: { items: MenuEntry[]; at: { x: number; y: number; alt?: number }; label?: string; onClose: () => void; onBack?: () => void; root?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [sub, setSub] = useState<{ id: string; x: number; y: number; alt: number } | null>(null);
  useLayoutEffect(() => {
    // 나타나는 동안 조금 작게 그려지므로 실제 크기(offset)로 잽니다.
    const el = ref.current!; const w = el.offsetWidth; const h = el.offsetHeight; const pad = 8;
    let left = at.x; if (left + w > window.innerWidth - pad) left = at.alt !== undefined ? at.alt - w : window.innerWidth - pad - w;
    const top = Math.max(pad, Math.min(at.y, window.innerHeight - pad - h));
    setPos({ left: Math.max(pad, left), top });
  }, [at.x, at.y]);
  useEffect(() => { if (pos) ref.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')?.focus({ preventScroll: true }); }, [!!pos]);
  const openSub = (it: MenuItem, el: HTMLElement) => { const r = el.getBoundingClientRect(); setSub({ id: it.id, x: r.right + 2, y: r.top - 6, alt: r.left - 2 }); };
  const pick = (it: MenuItem, el: HTMLElement) => { if (it.disabled) return; if (it.sub) { openSub(it, el); return; } onClose(); it.onSelect?.(); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = [...ref.current!.querySelectorAll<HTMLElement>(':scope > [role^="menuitem"]')];
    const i = list.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1); else if (e.key === 'ArrowUp') go(i - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'ArrowRight') { const it = items.filter((x): x is MenuItem => x !== 'sep')[i]; if (it?.sub) { e.preventDefault(); openSub(it, list[i]); } }
    else if (e.key === 'ArrowLeft' && !root) { e.preventDefault(); onBack?.(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (root) onClose(); else onBack?.(); }
    else return;
    e.stopPropagation();
  };
  const active = sub ? items.find((x): x is MenuItem => x !== 'sep' && x.id === sub.id) : undefined;
  return (
    <>
      <div ref={ref} className="menu" role="menu" aria-label={label} style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }} onKeyDown={onKey} onContextMenu={(e) => e.preventDefault()}>
        {items.map((it, i) => (it === 'sep' ? <hr key={`s${i}`} className="menu-sep" /> : (
          <button key={it.id} type="button" role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.checked} aria-disabled={it.disabled} aria-haspopup={it.sub ? 'menu' : undefined} aria-expanded={it.sub ? sub?.id === it.id : undefined}
            className={`menu-item${it.danger ? ' danger' : ''}${sub?.id === it.id ? ' open' : ''}`} title={it.hint}
            onMouseEnter={(e) => { e.currentTarget.focus({ preventScroll: true }); if (it.sub && !it.disabled) openSub(it, e.currentTarget); else setSub(null); }} onClick={(e) => pick(it, e.currentTarget)}>
            {it.icon && <it.icon />}<span>{it.label}</span>{it.checked && <Check className="menu-end" />}{it.sub && <ChevronRight className="menu-end" />}
          </button>
        )))}
      </div>
      {sub && active?.sub && <List key={sub.id} items={active.sub} at={sub} label={active.label} onClose={onClose} onBack={() => { setSub(null); ref.current?.querySelector<HTMLElement>('.menu-item.open')?.focus(); }} />}
    </>
  );
}

export function Menu({ at, onClose }: { at: MenuAt; onClose: () => void }) {
  const back = useRef<Element | null>(null);
  useEffect(() => {
    back.current = document.activeElement;
    const away = (e: Event) => { if (!(e.target as Element)?.closest?.('.menu')) onClose(); };
    const t = setTimeout(() => { document.addEventListener('pointerdown', away, true); document.addEventListener('wheel', away, { capture: true, passive: true }); }, 0);
    window.addEventListener('resize', onClose); window.addEventListener('blur', onClose);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', away, true); document.removeEventListener('wheel', away, true); window.removeEventListener('resize', onClose); window.removeEventListener('blur', onClose); (back.current as HTMLElement | null)?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(<div className="bx menu-layer"><List root items={at.items} at={at} label={at.label} onClose={onClose} /></div>, document.body);
}

/** 우클릭과 길게 누르기(손가락)로 메뉴를 여는 손잡이. 길게 눌렀을 때 뒤따르는 누르기는 무시합니다. */
export function useMenuTrigger(open: (x: number, y: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); const held = useRef(false); const from = useRef({ x: 0, y: 0 });
  const cancel = () => clearTimeout(timer.current);
  return {
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); cancel(); if (held.current) return; const r = e.currentTarget.getBoundingClientRect(); open(e.clientX || r.left + 24, e.clientY || r.top + 24); },
    onTouchStart: (e: TouchEvent) => { held.current = false; const t = e.touches[0]; from.current = { x: t.clientX, y: t.clientY }; cancel(); timer.current = setTimeout(() => { held.current = true; navigator.vibrate?.(8); open(from.current.x, from.current.y); }, 460); },
    onTouchMove: (e: TouchEvent) => { const t = e.touches[0]; if (Math.hypot(t.clientX - from.current.x, t.clientY - from.current.y) > 9) cancel(); },
    onTouchEnd: (e: TouchEvent) => { cancel(); if (held.current) { e.preventDefault(); setTimeout(() => { held.current = false; }, 60); } },
    onTouchCancel: cancel,
  };
}
