// 장비 · 가구 하나를 작은 등각 그림으로 그립니다(0.17.0). 팔레트 · 정보 카드에서 판과 같은 모양을 씁니다.
import { useMemo } from 'react';
import { cells, projector } from './iso';
import { drawThing, topAt } from './shapes';
import type { Edge, Tone } from './scene';

const ISO = projector(1);
export function MiniShape({ shape, sub = '', w = 1, h = 1, facing = 'S', tone, size = 52 }: { shape: string; sub?: string; w?: number; h?: number; facing?: Edge; tone?: Tone; size?: number }) {
  const node = useMemo(() => {
    const r = cells(0, 0, w, h), top = topAt(shape, sub) + (tone && tone !== 'none' ? 1.2 : 0.3), p = ISO;
    // 책상 · 회의 테이블은 둘레의 의자까지 들어오게 바닥을 조금 넓혀 잽니다.
    const pad = shape === 'desk' ? 1.8 : 0.4;
    const corners = [[-0.4, -0.4], [r.w + 0.4, -0.4], [-0.4, r.h + pad], [r.w + pad, r.h + pad]].flatMap(([x, y]) => [p.P(x, y, 0), p.P(x, y, top)]);
    const xs = corners.map(q => q[0]), ys = corners.map(q => q[1]), m = 0.5;
    const vb = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) - Math.min(...xs) + m * 2, Math.max(...ys) - Math.min(...ys) + m * 2];
    const floor = [p.P(-0.2, -0.2), p.P(r.w + 0.2, -0.2), p.P(r.w + 0.2, r.h + 0.2), p.P(-0.2, r.h + 0.2)].map(q => q.join(',')).join(' ');
    return { vb, floor, body: drawThing(p, 'mini-' + shape, shape, sub, r, facing, { tone, lit: true }) };
  }, [shape, sub, w, h, facing, tone]);
  return (
    <svg className="lab-mini" width={size} height={size} viewBox={node.vb.join(' ')} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <polygon className="lab-mini-floor" points={node.floor} />
      {node.body}
    </svg>
  );
}
