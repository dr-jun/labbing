// 연구실 편집 도구입니다(0.17.0): 아래에 떠 있는 도구 막대와, 놓을 것을 고르는 팔레트(방 종류 · 기기 모양 · 가구).
// 견본은 모두 판과 같은 등각 SVG로 그립니다(예전 3D 그림은 쓰지 않습니다).
import { useMemo, useState } from 'react';
import { ROOM_KINDS, ROOM_KIND_IDS, ITEMS, ITEM_IDS, SHAPES } from '../../shared/lab-layout.mjs';
import { projector, pts, U } from './iso';
import { MiniShape } from './Mini';
import { ITEM_SHAPE, shapeOf } from './scene';

export type Shape = { sprite: string; label: string; type: string; class: string };
export type Tool = { kind: 'room'; room: string } | { kind: 'equip'; shape: Shape } | { kind: 'item'; item: string; turn: boolean };
export type PaletteKind = 'room' | 'equip' | 'item';
const KINDS = ROOM_KINDS as Record<string, { label: string; size: number[] }>, FURN = ITEMS as Record<string, { label: string; w: number; h: number }>;
export const shapeOfTool = (s: Shape) => shapeOf({ type: s.type, name: s.label, attrs: { sprite: s.sprite, class: s.class } });

// 방 종류의 작은 견본: 그 종류의 바닥 색 바닥과 뒤 두 벽(연구실 판과 같은 투영).
const ISO = projector(1);
function Swatch({ kind }: { kind: string }) {
  const [w, h] = KINDS[kind].size, P = (x: number, y: number, z = 0) => ISO.P(x * U, y * U, z), H = 2.4;
  const A = P(0, 0), B = P(w, 0), C = P(w, h), D = P(0, h);
  const xs = [D[0], B[0]], vb = [Math.min(...xs) - 1, A[1] - H - 1, Math.max(...xs) - Math.min(...xs) + 2, C[1] - A[1] + H + 2.6];
  return (
    <svg className="lab-swatch" viewBox={vb.join(' ')} aria-hidden="true">
      <polygon className={'lab-floor k-' + kind} points={pts([A, B, C, D])} />
      <polygon className="sw-wall" points={pts([A, B, P(w, 0, H), P(0, 0, H)])} /><polygon className="sw-wall dark" points={pts([A, D, P(0, h, H), P(0, 0, H)])} />
    </svg>
  );
}

export function Palette({ kind, tool, pick, close }: { kind: PaletteKind; tool: Tool | null; pick: (t: Tool) => void; close: () => void }) {
  const [q, setQ] = useState('');
  const shapes = useMemo(() => (SHAPES as Shape[]).filter(s => !q.trim() || (s.label + ' ' + s.class).toLowerCase().includes(q.trim().toLowerCase())), [q]);
  return (
    <div className={'lab-palette is-' + kind} role="dialog" aria-label={kind === 'room' ? '방 종류 고르기' : kind === 'equip' ? '기기 고르기' : '가구 고르기'}>
      <div className="pal-head">
        <b>{kind === 'room' ? '어떤 방을 놓을까요?' : kind === 'equip' ? '어떤 기기를 들일까요?' : '어떤 가구를 놓을까요?'}</b>
        {kind === 'equip' && <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="찾기" aria-label="기기 찾기" autoFocus />}
        <button type="button" className="pal-x" onClick={close} aria-label="닫기">×</button>
      </div>
      {kind === 'room' && <div className="pal-grid is-rooms">{(ROOM_KIND_IDS as string[]).map(id => (
        <button type="button" key={id} className={tool?.kind === 'room' && tool.room === id ? 'on' : ''} onClick={() => pick({ kind: 'room', room: id })}><Swatch kind={id} /><em>{KINDS[id].label}</em><small>{KINDS[id].size[0]} × {KINDS[id].size[1]}칸</small></button>
      ))}</div>}
      {kind === 'equip' && <div className="pal-grid is-shapes">{shapes.map(s => { const { shape, sub } = shapeOfTool(s); return (
        <button type="button" key={s.sprite} className={tool?.kind === 'equip' && tool.shape.sprite === s.sprite ? 'on' : ''} onClick={() => pick({ kind: 'equip', shape: s })} title={s.label + (s.class ? ' · ' + s.class : ' · 현미경')}><MiniShape shape={shape} sub={sub} /><em>{s.label}</em></button>
      ); })}{!shapes.length && <p className="pal-none">맞는 기기 모양이 없어요.</p>}</div>}
      {kind === 'item' && <div className="pal-grid is-shapes">{(ITEM_IDS as string[]).map(id => (
        <button type="button" key={id} className={tool?.kind === 'item' && tool.item === id ? 'on' : ''} onClick={() => pick({ kind: 'item', item: id, turn: false })}><MiniShape shape={ITEM_SHAPE[id]} sub={id} w={FURN[id].w} h={FURN[id].h} /><em>{FURN[id].label}</em></button>
      ))}</div>}
    </div>
  );
}

// 아래에 떠 있는 도구 막대. 주행동은 '완료' 하나이고, 나머지는 무엇을 놓을지 고르는 단추입니다. plan이 있으면 '도면 올리기'가 붙습니다.
export function Toolbar({ open, setOpen, undo, last, onUndo, onDone, hint, plan, onPlan }: { open: PaletteKind | null; setOpen: (k: PaletteKind | null) => void; undo: number; last: string; onUndo: () => void; onDone: () => void; hint: string; plan: boolean; onPlan: () => void }) {
  const tab = (k: PaletteKind, label: string) => <button type="button" className={'tb' + (open === k ? ' on' : '')} aria-pressed={open === k} onClick={() => setOpen(open === k ? null : k)}>{label}</button>;
  return (
    <div className="lab-toolbar" role="toolbar" aria-label="연구실 편집">
      {hint && <p className="tb-hint" aria-live="polite">{hint}</p>}
      <div className="tb-row">
        {tab('room', '방 추가')}{tab('equip', '기기 추가')}{tab('item', '가구 추가')}
        {plan && <button type="button" className="tb" onClick={onPlan}>도면 올리기</button>}
        <span className="tb-sep" aria-hidden="true" />
        <button type="button" className="tb" onClick={onUndo} disabled={!undo} title={undo ? '되돌릴 편집: ' + last : '되돌릴 편집이 없어요'}>되돌리기{undo > 0 && <i>{undo}</i>}</button>
        <button type="button" className="tb is-done" onClick={onDone}>완료</button>
      </div>
    </div>
  );
}
