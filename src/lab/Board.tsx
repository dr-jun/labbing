// 연구실 판의 SVG 장면입니다(0.17.0). 그리는 순서: 땅 그림자 → 건물 바닥판 · 복도 · 바깥벽 → 방(뒤에 있는 방부터: 바닥 · 문 · 높은 벽 → 장비 · 가구 → 낮은 턱)
// → 앞쪽 바깥 턱 → 주석(사람의 기둥 · Bot의 끈 · 고른 것의 윤곽). 사람 · Bot · 이름표는 화면 덧층(./Pins.tsx)이 그립니다.
import { memo, useMemo, type ReactNode } from 'react';
import { BASE, U, cells, depthSort, floorMatrix, inflate, pts, type Projector, type Pt, type Rect } from './iso';
import { Draw, drawThing, topAt } from './shapes';
import type { Layer, RoomView, Scene, Thing } from './scene';
import type { LabRoom } from '../types';

export const WALL_H = 2.4, CURB_H = 0.5, WALL_T = 0.3;
export interface Bounds { minX: number; minY: number; w: number; h: number }
// 판의 범위(투영된 단위): 건물의 네 모서리를 바닥 아래(−1.4)부터 높은 물체 위(6)까지 투영해 둘러쌉니다. editing이면 둘레에 방을 놓을 여유를 둡니다.
export function sceneBounds(scene: Scene, p: Projector, margin = 1.2): Bounds {
  const b = scene.box, x0 = (b.x0 - margin) * U, y0 = (b.y0 - margin) * U, x1 = (b.x1 + margin) * U, y1 = (b.y1 + margin) * U;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) for (const z of [-1.4, 6]) {
    const [sx, sy] = p.P(x, y, z); minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
  }
  return { minX, minY, w: maxX - minX, h: maxY - minY };
}
// 물건이 차지하는 바닥(단위, 건물 좌표). 책상은 앞의 의자 자리까지, 회의 테이블은 둘레의 의자까지 셉니다(앞뒤 순서를 정할 때).
export const rectOf = (r: LabRoom, th: Pick<Thing, 'x' | 'y' | 'w' | 'h'>): Rect => cells(r.x + th.x, r.y + th.y, th.w, th.h);
const sortRect = (r: LabRoom, th: Thing): Rect => { const R = rectOf(r, th); return th.shape === 'desk' ? (th.facing === 'E' ? { ...R, w: R.w + 1.6 } : { ...R, h: R.h + 1.6 }) : R; };
export const roomRect = (r: Pick<LabRoom, 'x' | 'y' | 'w' | 'h'>): Rect => cells(r.x, r.y, r.w, r.h);
// 사람 핀의 높이(단위): 앉은 사람은 낮게, 선 사람은 조금 높게.
export const pinZ = (th: Thing) => th.seated ? 2.1 : 2.6;
// Bot 핀은 물건 위 오른쪽에 떠 있습니다(물건 윗면에서 이만큼 위).
export const BOT_LIFT = 2.3;
export const visibleThing = (th: Thing, layers: Set<Layer>) => th.kind === 'person' ? false : th.kind === 'equip' && !th.store ? layers.has('equipment') : th.store ? layers.has('storage') : true;

type Props = {
  scene: Scene; p: Projector; bounds: Bounds; layers: Set<Layer>; editing: boolean;
  sel?: string; hover?: string; dim?: string;
  moving?: { id: string; dx: number; dy: number };            // 끌고 있는 방과 옮긴 칸 수
  changed?: Set<string>;                                       // 도면 초안에서 달라지는 방 · 물건(강조)
};

export const BoardSvg = memo(function BoardSvg({ scene, p, bounds, layers, editing, sel, hover, dim, moving, changed }: Props) {
  const rooms = useMemo(() => depthSort([...scene.rooms.values()], v => roomRect(v.r)), [scene]);
  // 물체 그림은 장면과 투영이 바뀔 때만 다시 만듭니다(마우스를 올릴 때마다 다시 그리지 않게).
  const drawn = useMemo(() => {
    const m = new Map<string, ReactNode[]>();
    for (const th of scene.things.values()) {
      if (th.kind === 'person') continue;
      const R = scene.rooms.get(th.room)!.r;
      m.set(th.key, drawThing(p, th.key, th.shape, th.sub, rectOf(R, th), th.facing, { tone: th.kind === 'item' ? 'none' : th.tone, lit: th.lit || th.tone === 'busy' }));
    }
    return m;
  }, [scene, p]);
  const shells = useMemo(() => new Map(rooms.map(v => [v.id, roomShell(p, v)])), [rooms, p]);
  const base = useMemo(() => baseOf(scene, p), [scene, p]);
  const P = p.P, box = scene.box;

  const room = (v: RoomView) => {
    const R = roomRect(v.r), isSel = sel === v.id, isHov = hover === v.id, hot = changed?.has(v.id);
    const things = depthSort(v.things.filter(th => th.kind !== 'person' && (editing || visibleThing(th, layers))), th => sortRect(v.r, th));
    const off = moving?.id === v.id ? P(moving.dx * U, moving.dy * U) : null, o0 = P(0, 0);
    return (
      <g key={v.id} className={'lab-room' + (off ? ' is-moving' : '') + (hot ? ' is-hot' : changed ? ' is-calm' : '')} data-roomid={v.id} transform={off ? `translate(${off[0] - o0[0]},${off[1] - o0[1]})` : undefined}>
        <g transform={floorMatrix(p)}>
          <rect className={`lab-floor k-${v.r.kind}${isSel ? ' sel' : ''}${isHov ? ' hov' : ''}`} data-floor="1" x={R.x} y={R.y} width={R.w} height={R.h} />
          <rect className="lab-pat" x={R.x} y={R.y} width={R.w} height={R.h} fill={`url(#lab-${v.r.kind === 'office' || v.r.kind === 'meeting' ? 'planks' : v.r.kind === 'server' ? 'raised' : 'tiles'})`} />
          {v.badge === 'BSL-2' && <rect className="lab-pat" x={R.x} y={R.y} width={R.w} height={R.h} fill="url(#lab-hatch)" />}
          {v.badge === '제한' && <rect className="lab-restrict" x={R.x + 0.6} y={R.y + 0.6} width={R.w - 1.2} height={R.h - 1.2} rx={0.5} />}
          {v.doors.map((d, i) => <DoorFloor key={i} r={v.r} d={d} />)}
          {v.things.map(th => {
            if (th.kind === 'person' || !(editing || visibleThing(th, layers))) return null;
            const fp = inflate(rectOf(v.r, th), -0.08), on = sel === th.key || hover === th.key;
            return (
              <g key={th.key} pointerEvents="none">
                {(th.tone === 'bad' || th.tone === 'warn' || th.tone === 'busy') && <rect className={'lab-halo t-' + th.tone} x={fp.x} y={fp.y} width={fp.w} height={fp.h} rx={0.4} />}
                {changed?.has(th.key) && <rect className="lab-halo t-hot" x={fp.x - 0.2} y={fp.y - 0.2} width={fp.w + 0.4} height={fp.h + 0.4} rx={0.5} />}
                {on && <rect className={'lab-fpsel' + (sel === th.key ? ' on' : '')} x={fp.x - 0.25} y={fp.y - 0.25} width={fp.w + 0.5} height={fp.h + 0.5} rx={0.55} />}
              </g>
            );
          })}
          {layers.has('people') && v.things.filter(th => th.kind === 'person' && th.pos && dim !== th.key).map(th => <ellipse key={th.key} className="lab-shadow" cx={th.pos!.x * U} cy={th.pos!.y * U} rx={0.75} ry={0.75} pointerEvents="none" />)}
        </g>
        <g className="lab-walls" pointerEvents="none">{shells.get(v.id)!.walls}</g>
        {things.map(th => (
          <g key={th.key} className={`lab-thing k-${th.kind}${sel === th.key ? ' sel' : ''}${hover === th.key ? ' hov' : ''}${dim === th.key ? ' is-dim' : ''}`} data-key={th.key}>{drawn.get(th.key)}</g>
        ))}
        <g className="lab-walls" pointerEvents="none">{shells.get(v.id)!.curbs}</g>
      </g>
    );
  };

  // 주석: 사람의 기둥(바닥 → 얼굴), Bot의 끈(물건 윗면 → Bot 핀), 고른 물건의 윗면 윤곽.
  const notes: ReactNode[] = [];
  for (const th of scene.things.values()) {
    const v = scene.rooms.get(th.room)!, off = moving?.id === th.room ? [moving.dx * U, moving.dy * U] : [0, 0];
    if (th.kind === 'person' && th.pos && layers.has('people') && dim !== th.key) {
      const x = th.pos.x * U + off[0], y = th.pos.y * U + off[1], [x0, y0] = P(x, y, 0), [x1, y1] = P(x, y, pinZ(th));
      notes.push(<line key={'st-' + th.key} className={'lab-stem' + (th.using ? ' busy' : '')} x1={x0} y1={y0} x2={x1} y2={y1} />);
    }
    if (th.bot && layers.has('bots') && !editing && (visibleThing(th, layers) || th.kind === 'cab')) {
      const R = rectOf(v.r, th), cx = R.x + R.w / 2 + off[0], cy = R.y + R.h / 2 + off[1], top = topAt(th.shape, th.sub);
      const [x0, y0] = P(cx, cy, top + 0.1), [x1, y1] = P(cx + 0.9, cy - 0.9, top + BOT_LIFT);
      notes.push(<path key={'tl-' + th.key} className={'lab-tether t-' + th.tone} d={`M${x0},${y0} Q${(x0 + x1) / 2 - 0.8},${Math.min(y0, y1) - 0.6} ${x1},${y1}`} />);
      notes.push(<circle key={'td-' + th.key} className={'lab-tdot t-' + th.tone} cx={x0} cy={y0} r={0.3} />);
    }
  }
  const selThing = sel ? scene.things.get(sel) : undefined;
  if (selThing && selThing.kind !== 'person') {
    const R = rectOf(scene.rooms.get(selThing.room)!.r, selThing), z = topAt(selThing.shape, selThing.sub), r = inflate(R, 0.1);
    notes.push(<polygon key="seltop" className="lab-seltop" points={pts([P(r.x, r.y, z), P(r.x + r.w, r.y, z), P(r.x + r.w, r.y + r.h, z), P(r.x, r.y + r.h, z)])} />);
  }
  const ordered = moving ? [...rooms.filter(v => v.id !== moving.id), ...rooms.filter(v => v.id === moving.id)] : rooms;
  const gridLines: string[] = [];
  if (editing) {
    const m = 4;
    for (let x = box.x0 - m; x <= box.x1 + m; x++) gridLines.push(`M${x * U} ${(box.y0 - m) * U}V${(box.y1 + m) * U}`);
    for (let y = box.y0 - m; y <= box.y1 + m; y++) gridLines.push(`M${(box.x0 - m) * U} ${y * U}H${(box.x1 + m) * U}`);
  }

  return (
    <svg className="lab-svg" width={bounds.w * BASE} height={bounds.h * BASE} viewBox={`${bounds.minX} ${bounds.minY} ${bounds.w} ${bounds.h}`} role="img" aria-label="연구실 건물">
      <Defs />
      <g className="lab-base">
        {base.ground}
        {base.slab}
        <g transform={floorMatrix(p)}>
          <rect className="lab-hallfloor" x={box.x0 * U} y={box.y0 * U} width={(box.x1 - box.x0) * U} height={(box.y1 - box.y0) * U} />
          {editing && <path className="lab-grid" d={gridLines.join('')} />}
          {scene.halls.map(h => {
            const long = h.w >= h.h, cx = (h.x + h.w / 2) * U, cy = (h.y + h.h / 2) * U;
            return <text key={h.name} className="lab-hallname" x={cx} y={cy} textAnchor="middle" dominantBaseline="central" transform={long ? undefined : `rotate(90 ${cx} ${cy})`}>{h.name}</text>;
          })}
          {scene.outside.door && (() => { const d = scene.outside.door!; return <g className="lab-entry"><rect x={d.at * U - 0.6} y={d.a * U} width={1.2} height={(d.b - d.a) * U} /><text x={d.at * U + 1.6} y={(d.a + d.b) / 2 * U} dominantBaseline="central">입구</text></g>; })()}
        </g>
        <g pointerEvents="none">{base.walls}</g>
      </g>
      {ordered.map(room)}
      <g pointerEvents="none">{base.curbs}</g>
      <g pointerEvents="none">{notes}</g>
    </svg>
  );
});

// 놓을 자리의 미리보기(판과 같은 크기 · 같은 투영의 덧그림). 방: 바닥 윤곽. 물건: 놓일 칸과 그 자리에 선 모양.
export function GhostSvg({ p, bounds, room, cell, thing }: {
  p: Projector; bounds: Bounds;
  room?: { x: number; y: number; w: number; h: number; ok: boolean; fresh: boolean; kind: string };
  cell?: { x: number; y: number; w: number; h: number; ok: boolean };
  thing?: { th: Pick<Thing, 'shape' | 'sub' | 'facing' | 'kind'>; x: number; y: number; w: number; h: number; ok: boolean };
}) {
  const P = p.P;
  return (
    <svg className="lab-svg lab-ghosts" width={bounds.w * BASE} height={bounds.h * BASE} viewBox={`${bounds.minX} ${bounds.minY} ${bounds.w} ${bounds.h}`} aria-hidden="true">
      {room && (() => { const R = roomRect(room); return <g className={'lab-groom' + (room.ok ? '' : ' no')}><polygon className={'f k-' + room.kind + (room.fresh ? ' fresh' : '')} points={pts([P(R.x, R.y), P(R.x + R.w, R.y), P(R.x + R.w, R.y + R.h), P(R.x, R.y + R.h)])} /></g>; })()}
      {cell && (() => { const R = roomRect(cell); return <polygon className={'lab-gcell' + (cell.ok ? '' : ' no')} points={pts([P(R.x, R.y), P(R.x + R.w, R.y), P(R.x + R.w, R.y + R.h), P(R.x, R.y + R.h)])} />; })()}
      {thing && thing.th.kind !== 'person' && <g className={'lab-gthing' + (thing.ok ? '' : ' no')}>{drawThing(p, 'ghost', thing.th.shape, thing.th.sub, roomRect(thing), thing.th.facing)}</g>}
    </svg>
  );
}

function Defs() {
  return (
    <defs>
      <pattern id="lab-tiles" width={1.5} height={1.5} patternUnits="userSpaceOnUse"><path d="M1.5 0H0V1.5" className="lab-tile" /></pattern>
      <pattern id="lab-raised" width={1.5} height={1.5} patternUnits="userSpaceOnUse"><path d="M1.5 0H0V1.5" className="lab-tile strong" /><circle cx={0.75} cy={0.75} r={0.09} className="lab-tiledot" /></pattern>
      <pattern id="lab-planks" width={4.5} height={1} patternUnits="userSpaceOnUse"><path d="M0 1H4.5M2.25 0V1" className="lab-plank" /></pattern>
      <pattern id="lab-hatch" width={1.4} height={1.4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={0.32} height={1.4} className="lab-hatchline" /></pattern>
      <filter id="lab-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2" /></filter>
    </defs>
  );
}

// 건물 바닥판(두께가 있는 판)과 땅 그림자, 복도 쪽 바깥벽(북 · 서는 높은 벽, 남 · 동은 낮은 턱).
function baseOf(scene: Scene, p: Projector) {
  const b = scene.box, P = p.P;
  const slab = new Draw(p, 'slab');
  slab.box({ x: b.x0 * U - 0.5, y: b.y0 * U - 0.5, w: (b.x1 - b.x0) * U + 1, h: (b.y1 - b.y0) * U + 1 }, -1.2, -0.02, 'wall', 'lab-slab');
  const g = { x: b.x0 * U + 1.5, y: b.y0 * U + 2.5, w: (b.x1 - b.x0) * U + 1, h: (b.y1 - b.y0) * U + 1 };
  const ground = <polygon key="ground" className="lab-ground" points={pts([P(g.x, g.y, -1.4), P(g.x + g.w, g.y, -1.4), P(g.x + g.w, g.y + g.h, -1.4), P(g.x, g.y + g.h, -1.4)])} filter="url(#lab-soft)" />;
  const walls = new Draw(p, 'outw'), curbs = new Draw(p, 'outc');
  for (const s of scene.outside.walls) {
    if (s.edge === 'N') walls.box({ x: s.a * U, y: s.at * U - WALL_T / 2, w: (s.b - s.a) * U, h: WALL_T }, 0, WALL_H, 'wall');
    else walls.box({ x: s.at * U - WALL_T / 2, y: s.a * U, w: WALL_T, h: (s.b - s.a) * U }, 0, WALL_H, 'wall');
  }
  for (const s of scene.outside.curbs) {
    if (s.edge === 'S') curbs.box({ x: s.a * U, y: s.at * U - WALL_T / 2, w: (s.b - s.a) * U, h: WALL_T }, 0, CURB_H, 'wall', 'lab-curb');
    else curbs.box({ x: s.at * U - WALL_T / 2, y: s.a * U, w: WALL_T, h: (s.b - s.a) * U }, 0, CURB_H, 'wall', 'lab-curb');
  }
  return { ground, slab: slab.render(), walls: walls.render(), curbs: curbs.render() };
}

/** 방의 높은 벽(북 · 서)과 낮은 턱(남 · 동). 문 자리는 비웁니다. */
function roomShell(p: Projector, v: RoomView): { walls: ReactNode[]; curbs: ReactNode[] } {
  const r = v.r, walls = new Draw(p, v.id + '-w'), curbs = new Draw(p, v.id + '-c');
  for (const s of v.walls) {
    if (s.edge === 'N') walls.box({ x: s.a * U, y: r.y * U - WALL_T / 2, w: (s.b - s.a) * U, h: WALL_T }, 0, WALL_H, 'wall');
    else walls.box({ x: r.x * U - WALL_T / 2, y: s.a * U, w: WALL_T, h: (s.b - s.a) * U }, 0, WALL_H, 'wall');
  }
  // 문틀: 높은 벽에 난 문 위에는 인방을 얹어 문인 줄 알게 합니다.
  for (const d of v.doors) {
    if (d.edge === 'N') walls.box({ x: d.a * U - 0.1, y: r.y * U - WALL_T / 2, w: (d.b - d.a) * U + 0.2, h: WALL_T }, WALL_H - 0.35, WALL_H, 'wall');
    if (d.edge === 'W') walls.box({ x: r.x * U - WALL_T / 2, y: d.a * U - 0.1, w: WALL_T, h: (d.b - d.a) * U + 0.2 }, WALL_H - 0.35, WALL_H, 'wall');
  }
  for (const s of v.curbs) {
    if (s.edge === 'S') curbs.box({ x: s.a * U, y: (r.y + r.h) * U - WALL_T / 2, w: (s.b - s.a) * U, h: WALL_T }, 0, CURB_H, 'wall', 'lab-curb');
    else curbs.box({ x: (r.x + r.w) * U - WALL_T / 2, y: s.a * U, w: WALL_T, h: (s.b - s.a) * U }, 0, CURB_H, 'wall', 'lab-curb');
  }
  return { walls: walls.render(), curbs: curbs.render() };
}

// 문 자리의 바닥: 문턱과 문이 열리는 자취(방 안쪽으로).
function DoorFloor({ r, d }: { r: LabRoom; d: { edge: string; a: number; b: number } }) {
  const a = d.a * U, b = d.b * U, L = b - a;
  let thr: Rect, swing: string;
  if (d.edge === 'N') { const y = r.y * U; thr = { x: a, y: y - WALL_T / 2, w: L, h: WALL_T }; swing = `M${a},${y} L${b},${y} A${L},${L} 0 0 1 ${a},${y + L} Z`; }
  else if (d.edge === 'S') { const y = (r.y + r.h) * U; thr = { x: a, y: y - WALL_T / 2, w: L, h: WALL_T }; swing = `M${a},${y} L${b},${y} A${L},${L} 0 0 0 ${a},${y - L} Z`; }
  else if (d.edge === 'W') { const x = r.x * U; thr = { x: x - WALL_T / 2, y: a, w: WALL_T, h: L }; swing = `M${x},${b} L${x},${a} A${L},${L} 0 0 1 ${x + L},${b} Z`; }
  else { const x = (r.x + r.w) * U; thr = { x: x - WALL_T / 2, y: a, w: WALL_T, h: L }; swing = `M${x},${b} L${x},${a} A${L},${L} 0 0 0 ${x - L},${b} Z`; }
  return <g pointerEvents="none"><path className="lab-swing" d={swing} /><rect className="lab-thr" x={thr.x} y={thr.y} width={thr.w} height={thr.h} /></g>;
}

export type { Pt };
