// 장비 · 가구의 모양입니다(0.17.0). 바닥과 같은 투영(./iso.ts)으로 상자 · 원통 · 면 장식을 쌓아 그리므로 각도가 바닥과 어긋나지 않습니다.
// 종류마다 높이와 생김새를 달리해(냉동고 · 인큐베이터 · 안전작업대 · 현미경 · 유세포분석기 · 서버 랙 · 책상 · 회의 테이블 …) 한눈에 구별되게 합니다.
// 모든 모양은 바닥 사각형(단위)과 앞면 방향(S: 남쪽, 돌려 놓은 가구는 E: 동쪽)에서 만듭니다. 색은 lab.css의 재질(--m)이 정합니다.
import type { ReactNode } from 'react';
import { pts, type Projector, type Pt, type Rect } from './iso';
import type { Edge, Tone } from './scene';

export type Mat = 'appl' | 'dark' | 'steel' | 'case' | 'top' | 'wood' | 'glass' | 'gold' | 'fabric' | 'wall' | 'screen' | 'cage' | 'paper' | 'board' | 'accent';
interface Solid { r: Rect; z0: number; z1: number; mat: Mat; cls?: string; cyl?: boolean }

const behind = (A: Rect, B: Rect) => (A.x + A.w <= B.x + 1e-6 && A.y < B.y + B.h - 1e-6) || (A.y + A.h <= B.y + 1e-6 && A.x < B.x + B.w - 1e-6);
const ovl = (A: Rect, B: Rect) => A.x < B.x + B.w - 1e-6 && B.x < A.x + A.w - 1e-6 && A.y < B.y + B.h - 1e-6 && B.y < A.y + A.h - 1e-6;

/** 한 물체 안의 상자들을 앞뒤 · 위아래 순서로 그리는 도구 */
export class Draw {
  private solids: Solid[] = [];
  private after: ReactNode[] = [];
  private k = 0;
  constructor(public p: Projector, private key: string) {}
  private id() { return `${this.key}-${this.k++}`; }
  box(r: Rect, z0: number, z1: number, mat: Mat, cls?: string) { if (r.w > 0 && r.h > 0 && z1 > z0) this.solids.push({ r, z0, z1, mat, cls }); return this; }
  cyl(cx: number, cy: number, rad: number, z0: number, z1: number, mat: Mat, cls?: string) { this.solids.push({ r: { x: cx - rad, y: cy - rad, w: rad * 2, h: rad * 2 }, z0, z1, mat, cls, cyl: true }); return this; }
  /** 앞면에 붙는 장식(창 · 표시창 · 손잡이). u는 앞면을 가로지르는 비율, z는 높이입니다. 상자를 다 그린 뒤 얹습니다. */
  face(r: Rect, facing: Edge, u0: number, u1: number, z0: number, z1: number, cls: string) {
    const P = this.p.P, e = 0.02;
    let q: Pt[] | undefined;
    if (facing === 'S') { const y = r.y + r.h + e; q = [P(r.x + u0 * r.w, y, z0), P(r.x + u1 * r.w, y, z0), P(r.x + u1 * r.w, y, z1), P(r.x + u0 * r.w, y, z1)]; }
    if (facing === 'E') { const x = r.x + r.w + e; q = [P(x, r.y + u0 * r.h, z0), P(x, r.y + u1 * r.h, z0), P(x, r.y + u1 * r.h, z1), P(x, r.y + u0 * r.h, z1)]; }
    if (q) this.after.push(<polygon key={this.id()} className={cls} points={pts(q)} />);
    return this;
  }
  /** 윗면 위의 납작한 장식 */
  topRect(r: Rect, z: number, cls: string) {
    const P = this.p.P;
    this.after.push(<polygon key={this.id()} className={cls} points={pts([P(r.x, r.y, z), P(r.x + r.w, r.y, z), P(r.x + r.w, r.y + r.h, z), P(r.x, r.y + r.h, z)])} />);
    return this;
  }
  topEllipse(cx: number, cy: number, rad: number, z: number, cls: string) {
    const [x, y] = this.p.P(cx, cy, z);
    this.after.push(<ellipse key={this.id()} className={cls} cx={x} cy={y} rx={rad * this.p.rx} ry={rad * this.p.ry} />);
    return this;
  }
  /** 상태 표시등: 작은 기둥 위의 빛나는 갓 */
  lamp(cx: number, cy: number, z: number, tone: Tone) {
    this.cyl(cx, cy, 0.14, z, z + 0.32, 'dark');
    const [x, y] = this.p.P(cx, cy, z + 0.44);
    this.after.push(<g key={this.id()} className={`lab-lamp t-${tone}`}><circle className="halo" cx={x} cy={y} r={0.46} /><circle className="core" cx={x} cy={y} r={0.19} /></g>);
    return this;
  }
  private order(): Solid[] {
    const S = this.solids, n = S.length;
    const before = (a: Solid, b: Solid) => ovl(a.r, b.r) ? a.z1 <= b.z0 + 1e-6 || (a.z0 < b.z0 && !(b.z1 <= a.z0)) : behind(a.r, b.r);
    const indeg = new Array(n).fill(0), adj: number[][] = S.map(() => []);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && before(S[i], S[j]) && !before(S[j], S[i])) { adj[i].push(j); indeg[j] += 1; }
    const key = (i: number) => S[i].r.x + S[i].r.w / 2 + S[i].r.y + S[i].r.h / 2 + S[i].z0 * 0.01;
    const done = new Array(n).fill(false), out: Solid[] = [];
    for (let k = 0; k < n; k++) {
      let pick = -1;
      for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || key(i) < key(pick))) pick = i;
      if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || key(i) < key(pick))) pick = i;
      done[pick] = true; out.push(S[pick]); for (const j of adj[pick]) indeg[j] -= 1;
    }
    return out;
  }
  render(): ReactNode[] {
    const P = this.p.P, out: ReactNode[] = [];
    for (const s of this.order()) {
      const { x, y, w, h } = s.r, cls = `lab-s m-${s.mat}${s.cls ? ' ' + s.cls : ''}`;
      if (s.cyl) {
        const rad = w / 2, cx = x + rad, cy = y + rad, [tx, ty] = P(cx, cy, s.z1), [bx, by] = P(cx, cy, s.z0), rx = rad * this.p.rx, ry = rad * this.p.ry;
        out.push(<g key={this.id()} className={cls}><path className="s" d={`M${tx - rx},${ty} L${bx - rx},${by} A${rx},${ry} 0 0 0 ${bx + rx},${by} L${tx + rx},${ty} Z`} /><ellipse className="t" cx={tx} cy={ty} rx={rx} ry={ry} /></g>);
        continue;
      }
      out.push(<g key={this.id()} className={cls}>
        <polygon className="s" points={pts([P(x, y + h, s.z0), P(x + w, y + h, s.z0), P(x + w, y + h, s.z1), P(x, y + h, s.z1)])} />
        <polygon className="e" points={pts([P(x + w, y, s.z0), P(x + w, y + h, s.z0), P(x + w, y + h, s.z1), P(x + w, y, s.z1)])} />
        <polygon className="t" points={pts([P(x, y, s.z1), P(x + w, y, s.z1), P(x + w, y + h, s.z1), P(x, y + h, s.z1)])} />
      </g>);
    }
    return [...out, ...this.after];
  }
}

/** 앞면 기준 좌표. u는 앞면을 가로지르는 비율(왼쪽 0 → 오른쪽 1), v는 앞(0)에서 뒤(1)로 들어가는 깊이입니다. */
export function frame(r: Rect, facing: Edge) {
  return (u0: number, u1: number, v0: number, v1: number): Rect => facing === 'E'
    ? { x: r.x + (1 - v1) * r.w, y: r.y + u0 * r.h, w: (v1 - v0) * r.w, h: (u1 - u0) * r.h }
    : { x: r.x + u0 * r.w, y: r.y + (1 - v1) * r.h, w: (u1 - u0) * r.w, h: (v1 - v0) * r.h };
}
export const ins = (r: Rect, m: number): Rect => ({ x: r.x + m, y: r.y + m, w: Math.max(0.1, r.w - m * 2), h: Math.max(0.1, r.h - m * 2) });

function table(d: Draw, r: Rect, z: number, mat: Mat = 'steel', top: Mat = 'top') {
  const b = ins(r, 0.14), L = 0.28;
  for (const [ux, uy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) d.box({ x: b.x + ux * (b.w - L), y: b.y + uy * (b.h - L), w: L, h: L }, 0, z - 0.2, mat);
  d.box(b, z - 0.2, z, top);
}
// 실험대 한 칸: 아래는 수납장, 위는 상판. 상판의 높이를 돌려줍니다.
function counter(d: Draw, r: Rect, z = 1.6) {
  const b = ins(r, 0.1);
  d.box(ins(b, 0.12), 0, z, 'case').box(b, z, z + 0.15, 'top');
  return z + 0.15;
}
function chair(d: Draw, cx: number, cy: number, back: Edge) {
  d.box({ x: cx - 0.2, y: cy - 0.2, w: 0.4, h: 0.4 }, 0, 0.8, 'dark');
  d.box({ x: cx - 0.6, y: cy - 0.55, w: 1.2, h: 1.1 }, 0.8, 1.02, 'fabric');
  const b: Rect = back === 'S' ? { x: cx - 0.6, y: cy + 0.38, w: 1.2, h: 0.2 } : back === 'N' ? { x: cx - 0.6, y: cy - 0.58, w: 1.2, h: 0.2 } : back === 'E' ? { x: cx + 0.38, y: cy - 0.55, w: 0.2, h: 1.1 } : { x: cx - 0.58, y: cy - 0.55, w: 0.2, h: 1.1 };
  d.box(b, 1.02, 1.95, 'fabric');
}
const BOTTLES = ['c1', 'c2', 'c3', 'c4'];

/** 물체를 그릴 때 함께 쓰는 화면 상태입니다(모니터 켜짐 · 사용 중 · 사용률 · 상태 표시등). */
export type Extra = { tone?: Tone; lit?: boolean; util?: number };

/** 물체 하나를 그립니다. r은 차지하는 칸의 바닥 사각형(단위), facing은 앞면 방향입니다. */
export function drawThing(p: Projector, key: string, shape: string, sub: string, r: Rect, facing: Edge, extra: Extra = {}): ReactNode[] {
  const d = new Draw(p, key), F = frame(r, facing), body = ins(r, 0.22);
  switch (shape) {
    // ── 장비 ──
    case 'freezer': {
      const H = 4.0;
      d.box(body, 0, 0.18, 'dark').box(body, 0.18, H, 'appl');
      d.face(body, facing, 0.06, 0.94, 0.3, H - 0.8, 'lab-door').face(body, facing, 0.12, 0.5, H - 0.6, H - 0.22, 'lab-display');
      d.face(body, facing, 0.8, 0.87, 1.3, 2.6, 'lab-handle').face(body, facing, 0.1, 0.9, 0.05, 0.16, 'lab-vent');
      d.topRect(ins(body, 0.5), H, 'lab-grille');
      break;
    }
    case 'incubator': {
      const b = ins(r, 0.3);
      d.box(b, 0, 0.5, 'steel').box(b, 0.5, 2.05, 'appl').box(b, 2.1, 3.6, 'appl');
      d.face(b, facing, 0.1, 0.72, 0.75, 1.85, 'lab-window').face(b, facing, 0.1, 0.72, 2.35, 3.4, 'lab-window');
      d.face(b, facing, 0.78, 0.93, 1.45, 1.8, 'lab-display').face(b, facing, 0.78, 0.93, 3.05, 3.4, 'lab-display');
      break;
    }
    case 'bsc': case 'fumehood': {
      const b = ins(r, 0.12), G = frame(b, facing);
      d.box(ins(b, 0.1), 0, 1.6, 'case').box(b, 1.6, 1.75, 'top');
      d.box(G(0, 1, 0.78, 1), 1.75, 3.1, 'appl').box(G(0, 0.05, 0, 0.78), 1.75, 3.1, 'appl').box(G(0.95, 1, 0, 0.78), 1.75, 3.1, 'appl');
      d.box(b, 3.1, 3.8, 'appl');
      d.face(b, facing, 0.05, 0.95, 2.15, 3.08, 'lab-glassface').face(b, facing, 0.08, 0.45, 3.3, 3.65, shape === 'bsc' ? 'lab-display' : 'lab-strip');
      d.topRect(ins(b, 0.5), 3.8, 'lab-grille');
      break;
    }
    case 'cryostat': {
      const b = F(0.06, 0.94, 0.08, 0.92);
      d.box(b, 0, 2.3, 'appl').box(F(0.06, 0.94, 0.08, 0.6), 2.3, 2.8, 'glass');
      d.face(b, facing, 0.12, 0.6, 1.2, 2.1, 'lab-window').face(b, facing, 0.68, 0.9, 1.65, 2.05, 'lab-display');
      break;
    }
    case 'confocal': case 'widefield': case 'lightsheet': case 'twophoton': {
      table(d, r, 1.65);
      if (shape === 'twophoton') {
        d.box(F(0.06, 0.94, 0.08, 0.9), 1.65, 3.7, 'dark', 'lab-curtain').box(F(0.7, 0.9, 0.9, 0.98), 1.65, 2.3, 'appl');
        for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) d.face(F(0.06, 0.94, 0.08, 0.9), facing, u, u + 0.012, 1.8, 3.6, 'lab-fold');
      } else if (shape === 'lightsheet') {
        d.box(F(0.08, 0.7, 0.2, 0.84), 1.65, 2.75, 'appl').box(F(0.26, 0.52, 0.32, 0.62), 2.75, 3.3, 'glass');
        d.box(F(0.74, 0.96, 0.62, 0.7), 1.9, 2.85, 'screen', extra.lit ? 'on' : '');
      } else {
        const big = shape === 'confocal';
        d.box(F(0.3, 0.62, 0.22, 0.62), 1.65, 2.55, 'appl').box(F(0.38, 0.52, 0.6, 0.76), 1.65, big ? 3.35 : 3.0, 'appl');
        d.box(F(0.36, 0.56, 0.38, 0.7), big ? 3.0 : 2.7, big ? 3.3 : 2.95, 'appl');
        if (big) d.box(F(0.68, 0.96, 0.55, 0.9), 1.65, 2.3, 'dark'); else d.box(F(0.64, 0.78, 0.4, 0.55), 1.95, 2.4, 'dark');
        d.box(F(0.04, 0.28, 0.7, 0.78), 1.9, 2.85, 'screen', extra.lit ? 'on' : '');
      }
      break;
    }
    case 'stereo': {
      const z = counter(d, r);
      d.box(F(0.25, 0.75, 0.25, 0.75), z, z + 0.12, 'dark').box(F(0.45, 0.55, 0.62, 0.72), z + 0.12, z + 1.25, 'steel');
      d.box(F(0.34, 0.66, 0.32, 0.66), z + 0.9, z + 1.3, 'appl').box(F(0.38, 0.62, 0.42, 0.56), z + 1.3, z + 1.55, 'dark');
      break;
    }
    case 'boxscope': {
      const z = counter(d, r), b = F(0.12, 0.88, 0.16, 0.86);
      d.box(b, z, z + 1.05, 'appl');
      d.face(b, facing, 0.12, 0.62, z + 0.2, z + 0.85, 'lab-window').face(b, facing, 0.7, 0.88, z + 0.62, z + 0.88, 'lab-display');
      break;
    }
    case 'scanner': {
      const z = counter(d, r), b = F(0.12, 0.88, 0.16, 0.86);
      d.box(b, z, z + 0.85, 'appl').face(b, facing, 0.25, 0.75, z + 0.3, z + 0.45, 'lab-slot');
      break;
    }
    case 'cytometer': {
      const z = counter(d, r), big = sub === 'e01';
      d.box(F(0.06, 0.64, 0.14, 0.86), z, z + (big ? 1.05 : 0.9), 'appl').box(F(0.68, 0.94, 0.2, 0.8), z, z + 0.55, 'appl');
      d.face(F(0.06, 0.64, 0.14, 0.86), facing, 0.1, 0.9, z + 0.62, z + 0.7, 'lab-strip');
      break;
    }
    case 'sorter': {
      const b = ins(r, 0.2), G = frame(b, facing);
      d.box(ins(b, 0.1), 0, 1.5, 'case').box(b, 1.5, 2.45, 'appl').box(G(0.05, 0.62, 0, 0.5), 2.45, 3.1, 'glass');
      d.face(b, facing, 0.66, 0.92, 1.85, 2.3, 'lab-display').face(b, facing, 0.08, 0.92, 1.58, 1.66, 'lab-strip');
      break;
    }
    case 'analyzer': case 'sequencer': {
      const b = ins(r, 0.24), H = shape === 'sequencer' ? 3.0 : 2.8;
      d.box(b, 0, 0.2, 'dark').box(b, 0.2, H, 'appl');
      if (shape === 'sequencer') { d.box(b, H, H + 0.12, 'dark'); d.face(b, facing, 0.08, 0.92, H - 0.35, H - 0.25, 'lab-strip'); }
      d.face(b, facing, 0.1, 0.56, 1.0, 2.1, 'lab-window').face(b, facing, 0.64, 0.9, 1.6, 2.15, 'lab-display');
      break;
    }
    case 'uv': {
      const b = ins(r, 0.25);
      d.box(b, 0, 3.0, 'appl').face(b, facing, 0.12, 0.88, 0.9, 2.5, 'lab-uvglow').face(b, facing, 0.12, 0.5, 2.62, 2.85, 'lab-display');
      break;
    }
    case 'centrifuge': {
      const b = F(0.1, 0.9, 0.12, 0.88);
      d.box(b, 0, 1.9, 'appl').topEllipse(b.x + b.w / 2, b.y + b.h / 2, Math.min(b.w, b.h) * 0.36, 1.91, 'lab-lid');
      d.face(b, facing, 0.25, 0.75, 1.25, 1.7, 'lab-display');
      break;
    }
    case 'behavior': {
      table(d, r, 1.45, 'steel', 'steel');
      for (const [u, v] of [[0.08, 0.52], [0.52, 0.52], [0.08, 0.1], [0.52, 0.1]]) d.box(F(u, u + 0.4, v, v + 0.38), 1.45, 2.4, 'glass');
      d.box(F(0.47, 0.53, 0.92, 1), 1.45, 3.4, 'steel').box(F(0.1, 0.9, 0.92, 1), 3.25, 3.4, 'steel');
      d.box(F(0.22, 0.32, 0.84, 0.92), 2.95, 3.25, 'dark').box(F(0.68, 0.78, 0.84, 0.92), 2.95, 3.25, 'dark');
      break;
    }
    case 'rack': {
      const b = ins(r, 0.3), lit = Math.round((extra.util ?? (sub === 'gpu' ? 82 : sub === 'nas' ? 64 : 46)) / 100 * 10), H = sub === 'mini' ? 2.6 : 4.3, n = sub === 'mini' ? 5 : 10;
      d.box(b, 0, H, 'dark');
      for (const fc of ['S', 'E'] as Edge[]) for (let i = 0; i < n; i++) {
        const z = 0.4 + i * 0.37;
        d.face(b, fc, 0.08, 0.92, z, z + 0.27, 'lab-unit').face(b, fc, 0.78, 0.88, z + 0.08, z + 0.18, `lab-led${i < lit ? ' on' : ''}${i < lit && i % 3 === 1 ? ' blink' : ''}${sub === 'gpu' ? ' gpu' : ''}`);
      }
      d.topRect(ins(b, 0.3), H, 'lab-grille');
      break;
    }
    case 'spark': {
      d.box(ins(r, 0.12), 0, 1.5, 'case').box(ins(r, 0.04), 1.5, 1.62, 'top');
      d.box(F(0.3, 0.7, 0.3, 0.7), 1.62, 2.0, 'gold').topRect(F(0.34, 0.66, 0.34, 0.66), 2.01, 'lab-grille');
      break;
    }
    case 'tower': {
      table(d, r, 1.5, 'wood', 'wood');
      d.box(F(0.7, 0.92, 0.3, 0.9), 1.5, 2.45, 'dark').box(F(0.12, 0.62, 0.74, 0.82), 1.6, 2.4, 'screen', 'on');
      break;
    }
    case 'microtome': {
      const z = counter(d, r);
      d.box(F(0.2, 0.74, 0.2, 0.8), z, z + 0.6, 'appl').box(F(0.3, 0.5, 0.35, 0.6), z + 0.6, z + 0.82, 'steel');
      d.cyl(F(0.74, 0.86, 0.4, 0.6).x + F(0.74, 0.86, 0.4, 0.6).w / 2, F(0.74, 0.86, 0.4, 0.6).y + F(0.74, 0.86, 0.4, 0.6).h / 2, 0.32, z + 0.05, z + 0.55, 'steel');
      break;
    }
    case 'qpcr': {
      const z = counter(d, r);
      d.box(F(0.2, 0.8, 0.15, 0.85), z, z + 0.66, 'appl').box(F(0.24, 0.76, 0.3, 0.82), z + 0.66, z + 0.8, 'dark');
      d.face(F(0.2, 0.8, 0.15, 0.85), facing, 0.15, 0.55, z + 0.25, z + 0.48, 'lab-display');
      break;
    }
    case 'reader': {
      const z = counter(d, r), b = F(0.15, 0.85, 0.2, 0.85);
      d.box(b, z, z + 0.72, 'appl').face(b, facing, 0.2, 0.6, z + 0.14, z + 0.28, 'lab-slot').face(b, facing, 0.66, 0.88, z + 0.38, z + 0.6, 'lab-display');
      break;
    }
    case 'nanodrop': {
      const z = counter(d, r);
      d.box(F(0.32, 0.68, 0.3, 0.8), z, z + 0.32, 'appl').box(F(0.44, 0.58, 0.55, 0.78), z + 0.32, z + 0.66, 'appl');
      break;
    }
    case 'chromium': {
      const z = counter(d, r), b = F(0.2, 0.8, 0.15, 0.85);
      d.box(b, z, z + 0.82, 'dark').face(b, facing, 0.15, 0.85, z + 0.52, z + 0.6, 'lab-strip');
      break;
    }
    case 'imager': {
      const z = counter(d, r), b = F(0.14, 0.86, 0.15, 0.86);
      d.box(b, z, z + 1.0, 'appl').face(b, facing, 0.14, 0.7, z + 0.15, z + 0.75, 'lab-door').face(b, facing, 0.76, 0.9, z + 0.5, z + 0.8, 'lab-display');
      break;
    }
    case 'small': {
      const z = counter(d, r), b = F(0.3, 0.72, 0.3, 0.75);
      d.box(b, z, z + 0.42, 'appl').face(b, facing, 0.2, 0.8, z + 0.16, z + 0.34, 'lab-display');
      break;
    }
    // ── 가구 ──
    case 'bench': case 'benchshelf': {
      const b = ins(r, 0.06), G = frame(b, facing), z = 1.6;
      d.box(ins(b, 0.14), 0, z, 'case').box(b, z, z + 0.15, 'top');
      const n = Math.max(1, Math.round((facing === 'E' ? r.h : r.w) / 3));
      for (let i = 1; i < n * 2; i++) d.face(ins(b, 0.14), facing, i / (n * 2) - 0.003, i / (n * 2) + 0.003, 0.15, z - 0.1, 'lab-seam');
      if (shape === 'benchshelf') {
        d.box(G(0.02, 0.98, 0.78, 0.9), z + 0.15, z + 1.45, 'steel', 'lab-post').box(G(0.02, 0.98, 0.62, 0.9), z + 0.82, z + 0.9, 'steel').box(G(0.02, 0.98, 0.62, 0.9), z + 1.38, z + 1.46, 'steel');
        [0.1, 0.24, 0.55, 0.78].forEach((u, i) => d.box(G(u, u + 0.06, 0.66, 0.78), z + 0.9, z + 1.28, 'glass', 'lab-bottle ' + BOTTLES[i]));
      }
      [[0.12, 0.2], [0.3, 0.26], [0.66, 0.22], [0.84, 0.3]].forEach(([u, v], i) => d.box(G(u, u + 0.045, v, v + 0.14), z + 0.15, z + 0.58, 'glass', 'lab-bottle ' + BOTTLES[i]));
      break;
    }
    case 'desk': {
      const b = ins(r, 0.1), D = frame(b, facing);
      d.box(D(0, 0.05, 0.06, 0.94), 0, 1.4, 'wood').box(D(0.95, 1, 0.06, 0.94), 0, 1.4, 'wood').box(D(0.05, 0.95, 0.88, 0.94), 0.4, 1.4, 'wood');
      d.box(b, 1.4, 1.55, 'wood');
      d.box(D(0.46, 0.54, 0.72, 0.84), 1.55, 1.75, 'dark').box(D(0.24, 0.76, 0.74, 0.82), 1.75, 2.55, 'screen', extra.lit ? 'on' : '');
      d.box(D(0.32, 0.6, 0.3, 0.52), 1.55, 1.6, 'dark');
      if (facing === 'E') chair(d, r.x + r.w + 1.0, r.y + r.h / 2, 'E'); else chair(d, r.x + r.w / 2, r.y + r.h + 1.0, 'S');
      break;
    }
    case 'cabinet': {
      const reagent = sub === 'reagent', H = reagent ? 3.4 : 3.5;
      d.box(body, 0, H, 'case');
      if (reagent) {
        d.face(body, facing, 0.07, 0.93, 0.25, H - 0.25, 'lab-glassface');
        for (const z of [1.15, 2.05]) d.face(body, facing, 0.08, 0.92, z, z + 0.06, 'lab-shelf');
        [[0.14, 0.3, 0.32, 0.9], [0.4, 0.52, 0.32, 0.8], [0.62, 0.8, 0.32, 0.95], [0.16, 0.34, 1.21, 1.75], [0.5, 0.64, 1.21, 1.85], [0.24, 0.42, 2.11, 2.7], [0.6, 0.84, 2.11, 2.6]]
          .forEach(([u0, u1, z0, z1], i) => d.face(body, facing, u0, u1, z0, z1, 'lab-bottle ' + BOTTLES[i % 4]));
      } else { d.face(body, facing, 0.49, 0.51, 0.2, H - 0.2, 'lab-seam').face(body, facing, 0.41, 0.46, 1.5, 2.1, 'lab-handle').face(body, facing, 0.54, 0.59, 1.5, 2.1, 'lab-handle'); }
      break;
    }
    case 'fridge': {
      d.box(body, 0, 3.8, 'appl');
      d.face(body, facing, 0.07, 0.93, 0.25, 3.5, 'lab-glassface');
      for (const z of [1.1, 1.95, 2.75]) d.face(body, facing, 0.1, 0.9, z, z + 0.07, 'lab-shelf');
      d.face(body, facing, 0.15, 0.3, 1.18, 1.6, 'lab-bottle c1').face(body, facing, 0.36, 0.48, 2.02, 2.5, 'lab-bottle c2').face(body, facing, 0.6, 0.78, 2.82, 3.2, 'lab-bottle c3');
      break;
    }
    case 'sink': {
      const z = counter(d, r), G = frame(ins(r, 0.1), facing);
      d.topRect(G(0.18, 0.82, 0.24, 0.7), z + 0.01, 'lab-basin');
      d.box(G(0.46, 0.54, 0.76, 0.86), z, z + 0.85, 'steel').box(G(0.46, 0.54, 0.5, 0.86), z + 0.75, z + 0.85, 'steel');
      break;
    }
    case 'ln2': {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rad = Math.min(r.w, r.h) / 2 - 0.4;
      d.cyl(cx, cy, rad, 0, 0.25, 'dark').cyl(cx, cy, rad - 0.05, 0.25, 2.3, 'steel').cyl(cx, cy, rad - 0.05, 2.3, 2.52, 'dark').cyl(cx, cy, rad * 0.55, 2.52, 2.9, 'steel');
      d.topEllipse(cx, cy, rad * 0.3, 2.9, 'lab-cap');
      break;
    }
    case 'cagerack': {
      const b = ins(r, 0.12);
      d.box(b, 0, 0.32, 'steel').box(b, 0.32, 3.6, 'cage');
      const cols = Math.max(2, Math.round((facing === 'E' ? r.h : r.w) / 1.5));
      for (let i = 0; i < cols * 6; i++) {
        const col = i % cols, row = Math.floor(i / cols), z = 3.38 - row * 0.5;
        d.face(b, facing, 0.04 + col * (0.92 / cols), 0.04 + (col + 1) * (0.92 / cols) - 0.02, z - 0.4, z, `lab-cagecell${(i * 7) % 5 === 0 ? ' empty' : (i * 3) % 7 === 0 ? ' warn' : ''}`);
      }
      break;
    }
    case 'meetingtable': {
      const t = ins(r, 1.25), long = facing === 'E' ? r.h > r.w : r.w >= r.h, n = Math.max(2, Math.round((long ? r.w : r.h) / 2.4));
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) / n;
        if (long) { chair(d, t.x + s * t.w, t.y - 0.62, 'N'); chair(d, t.x + s * t.w, t.y + t.h + 0.62, 'S'); }
        else { chair(d, t.x - 0.62, t.y + s * t.h, 'W'); chair(d, t.x + t.w + 0.62, t.y + s * t.h, 'E'); }
      }
      d.box(ins(t, Math.min(t.w, t.h) * 0.32), 0, 1.4, 'steel').box(t, 1.4, 1.6, 'wood');
      break;
    }
    case 'board': {
      const G = frame(ins(r, 0.1), facing);
      d.box(G(0.04, 0.08, 0.3, 0.7), 0, 3.0, 'steel').box(G(0.92, 0.96, 0.3, 0.7), 0, 3.0, 'steel');
      d.box(G(0.02, 0.98, 0.42, 0.52), 1.0, 3.2, 'board');
      const face = G(0.02, 0.98, 0.42, 0.52);
      d.face(face, facing, 0.1, 0.5, 2.6, 2.66, 'lab-ink c1').face(face, facing, 0.1, 0.38, 2.35, 2.41, 'lab-ink c2').face(face, facing, 0.58, 0.86, 1.5, 2.6, 'lab-note');
      break;
    }
    case 'shelving': default: {
      const b = ins(r, 0.14), G = frame(b, facing);
      for (const [u0, u1] of [[0, 0.05], [0.95, 1]]) d.box(G(u0, u1, 0, 1), 0, 3.3, 'steel');
      for (let row = 0; row < 4; row++) {
        const z = 0.15 + row * 0.9;
        d.box(G(0.05, 0.95, 0, 1), z, z + 0.08, 'steel');
        for (let k = 0; k < 2; k++) { const u = 0.1 + k * 0.42; d.box(G(u, u + 0.36, 0.12, 0.8), z + 0.08, z + 0.48 + ((row + k) % 3) * 0.1, 'paper'); }
      }
      break;
    }
  }
  if (extra.tone && extra.tone !== 'none') d.lamp(r.x + r.w - 0.55, r.y + 0.55, topAt(shape, sub), extra.tone);
  return d.render();
}

/** 표시등 · 말풍선을 얹을 높이(물체 윗면, 단위) */
export function topAt(shape: string, sub = ''): number {
  switch (shape) {
    case 'freezer': return 4.0;
    case 'fridge': return 3.8;
    case 'incubator': return 3.6;
    case 'bsc': case 'fumehood': return 3.8;
    case 'cryostat': return 2.8;
    case 'confocal': return 3.35;
    case 'widefield': return 3.0;
    case 'lightsheet': return 3.3;
    case 'twophoton': return 3.7;
    case 'sorter': return 3.1;
    case 'analyzer': return 2.8;
    case 'sequencer': return 3.12;
    case 'uv': return 3.0;
    case 'rack': return sub === 'mini' ? 2.6 : 4.3;
    case 'behavior': return 3.4;
    case 'spark': return 2.0;
    case 'tower': return 2.45;
    case 'centrifuge': return 1.9;
    case 'cabinet': return sub === 'reagent' ? 3.4 : 3.5;
    case 'ln2': return 2.9;
    case 'cagerack': return 3.6;
    case 'shelving': return 3.3;
    case 'board': return 3.2;
    case 'desk': return 2.55;
    case 'meetingtable': return 1.95;
    case 'bench': return 2.35;
    case 'benchshelf': return 3.2;
    case 'sink': return 2.6;
    case 'stereo': return 3.3;
    case 'boxscope': return 2.8;
    case 'scanner': return 2.6;
    case 'cytometer': return 2.8;
    default: return 2.6;
  }
}
