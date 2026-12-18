// 연구실 화면의 투영입니다(0.17.0). 건물을 진짜 등각(30°)으로 그리고, 장비 · 가구도 같은 투영의 SVG 도형으로 그립니다(./shapes.tsx).
// 0.16.0까지는 미리 렌더한 3D 그림을 바닥 위에 세웠는데, 그림의 시점과 바닥의 각도가 끝내 맞지 않았습니다.
// 이제 바닥 · 벽 · 장비가 모두 한 변환을 거치므로 어긋날 수가 없습니다.
//
// 단위: 칸 하나(약 1.2m)는 U = 3단위입니다. 높이도 같은 단위로 셉니다(냉동고 4.2단위 ≈ 1.7m. 서로 덜 가리도록 실제보다 조금 낮췄습니다).
// 축: x는 오른쪽(동), y는 앞(남), z는 위입니다. 보는 사람은 남동쪽 위에 있어서, 물체의 남쪽 면과 동쪽 면이 보입니다.
// t = 0이면 위에서 내려다본 평면, t = 1이면 등각입니다. 그 사이 값은 평면 ↔ 등각을 오가는 장면에 씁니다.
export const U = 3;            // 칸 하나의 단위 수
export const BASE = 10;        // 배율 1에서 1단위의 px(판을 이만한 크기로 그린 뒤 카메라로 키우고 줄입니다)
export interface Rect { x: number; y: number; w: number; h: number }
export type Pt = [number, number];

export interface Projector {
  t: number;
  /** 바닥 평면의 아핀 변환 계수: 화면 = (a·x + c·y, b·x + d·y − zf·z) */
  a: number; b: number; c: number; d: number; zf: number;
  /** 원(바닥의 동그라미)이 투영될 때의 가로 · 세로 배율 */
  rx: number; ry: number;
  P: (x: number, y: number, z?: number) => Pt;
}

export function projector(t: number): Projector {
  const ang = (Math.PI / 4) * t;
  const sx = 1 + (Math.sqrt(1.5) - 1) * t, sy = 1 + (Math.SQRT1_2 - 1) * t;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const a = sx * cs, c = -sx * sn, b = sy * sn, d = sy * cs, zf = t;
  return { t, a, b, c, d, zf, rx: sx, ry: sy, P: (x, y, z = 0) => [a * x + c * y, b * x + d * y - zf * z] };
}
// 화면(투영된 단위) → 바닥(z = 0)의 단위 좌표. 바닥 평면의 변환을 거꾸로 풉니다.
export function unproject(p: Projector, sx: number, sy: number): Pt {
  const det = p.a * p.d - p.b * p.c;
  return [(p.d * sx - p.c * sy) / det, (-p.b * sx + p.a * sy) / det];
}

const f = (n: number) => Math.round(n * 100) / 100;
export const pts = (list: Pt[]) => list.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
/** 바닥 평면 그룹에 거는 SVG 변환(단위로 그리면 투영된 바닥이 됩니다) */
export const floorMatrix = (p: Projector, z = 0) => `matrix(${f(p.a)},${f(p.b)},${f(p.c)},${f(p.d)},0,${f(-p.zf * z)})`;

export const cells = (x: number, y: number, w = 1, h = 1): Rect => ({ x: x * U, y: y * U, w: w * U, h: h * U });
export const inflate = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + m * 2, h: r.h + m * 2 });
export const overlaps = (a: Rect, b: Rect, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

/**
 * 화면에서 앞뒤 순서. 보는 사람은 +x, +y 쪽에 있으므로 x나 y가 작은 쪽이 뒤입니다.
 * 겹치지 않는 사각형끼리 '뒤에 있는 것'을 먼저 그리는 순서(위상 정렬)를 만들고, 관계가 없으면 가운데의 합이 작은 것부터 그립니다.
 */
export function depthSort<T>(items: T[], rectOf: (t: T) => Rect): T[] {
  const n = items.length;
  if (n < 2) return items.slice();
  const R = items.map(rectOf), e = 1e-6;
  const behind = (A: Rect, B: Rect) => (A.x + A.w <= B.x + e && A.y < B.y + B.h - e) || (A.y + A.h <= B.y + e && A.x < B.x + B.w - e);
  const indeg = new Array(n).fill(0), adj: number[][] = items.map(() => []);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && behind(R[i], R[j])) { adj[i].push(j); indeg[j] += 1; }
  const key = (i: number) => R[i].x + R[i].w / 2 + R[i].y + R[i].h / 2;
  const done = new Array(n).fill(false), out: T[] = [];
  for (let k = 0; k < n; k++) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || key(i) < key(pick))) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || key(i) < key(pick))) pick = i;   // 물리면(드묾) 가운데의 합으로
    done[pick] = true; out.push(items[pick]);
    for (const j of adj[pick]) indeg[j] -= 1;
  }
  return out;
}

/** 구간 [a, b]에서 여러 구간을 뺀 나머지(벽에서 문 · 이웃 방의 벽 자리를 뺄 때) */
export function subtract(a: number, b: number, cuts: [number, number][]): [number, number][] {
  let segs: [number, number][] = [[a, b]];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [s0, s1] of segs) {
      if (c1 <= s0 || c0 >= s1) { next.push([s0, s1]); continue; }
      if (c0 > s0) next.push([s0, c0]);
      if (c1 < s1) next.push([c1, s1]);
    }
    segs = next;
  }
  return segs.filter(([s0, s1]) => s1 - s0 > 0.05);
}
