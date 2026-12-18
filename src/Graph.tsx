// 온톨로지 그래프입니다. 수행계획서 도식 3의 대표 관계 흐름을 그대로 배치합니다.
// 윗줄: 프로젝트 → 실행 → 시료 → 데이터 → 분석 결과 → 코드 버전, 아랫줄: 실행이 쓰는 사람·프로토콜·시약·장비.
import { useMemo } from 'react';
import { TYPES, RELATIONS } from '../shared/schema.mjs';
import type { Entity, Relation } from './types';
import { spriteOf, spriteSrc } from './sprites';

const W = 188, H = 58, GAP_Y = 14, COL = 214, BAND = 64;
// 윗줄은 연구가 흘러가는 순서(과제 → 실행 → 시료 → 데이터 → 결과 → 그림 → 원고)이고, 나머지 종류는 모두 아랫줄에 스키마 순서로 놓습니다.
const TOP = ['project', 'run', 'sample', 'dataset', 'result', 'figure', 'manuscript'];
const BOTTOM = Object.keys(TYPES).filter(t => !TOP.includes(t));
export const colorOf = (_type: string) => '#566573';

type Placed = Entity & { x: number; y: number };

// 긴 이름은 두 줄로 나눕니다. 'Skin digestion protocol v3'처럼 끝의 버전이 중요한 이름이 잘리지 않게 합니다.
function wrap(name: string, max = 14) {
  if (name.length <= max) return [name];
  let cut = name.lastIndexOf(' ', max);
  if (cut < 6) cut = max;
  const rest = name.slice(cut).trim();
  return [name.slice(0, cut).trim(), rest.length > max + 2 ? rest.slice(0, max + 1) + '…' : rest];
}

export function layout(nodes: Entity[]) {
  const placed: Placed[] = [];
  let topHeight = 0;
  // 빈 종류는 칸을 차지하지 않습니다. 그래서 부분 그래프(답변)도 크게 보입니다.
  const top = TOP.filter(t => nodes.some(n => n.type === t));
  top.forEach((t, c) => {
    const list = nodes.filter(n => n.type === t);
    list.forEach((n, i) => placed.push({ ...n, x: c * COL, y: i * (H + GAP_Y) }));
    topHeight = Math.max(topHeight, list.length * (H + GAP_Y));
  });
  const bottomTypes = BOTTOM.filter(t => nodes.some(n => n.type === t)), cols = Math.max(top.length, Math.min(bottomTypes.length, 6), 1);
  // 아랫줄은 종류마다 한 칸씩, 칸이 모자라면 다음 줄로 넘깁니다.
  let col = 0, row = 0, rowHeight = 0, y0 = topHeight + BAND;
  for (const t of bottomTypes) {
    const list = nodes.filter(n => n.type === t);
    if (col >= cols) { col = 0; row++; y0 += rowHeight + 30; rowHeight = 0; }
    list.forEach((n, i) => placed.push({ ...n, x: col * COL, y: y0 + i * (H + GAP_Y) }));
    rowHeight = Math.max(rowHeight, list.length * (H + GAP_Y)); col++;
  }
  const width = cols * COL - (COL - W), height = Math.max(...placed.map(p => p.y + H), 0) + 8;
  return { placed, width, height, split: topHeight + BAND / 2 };
}

export function Graph({ nodes, edges, selected, highlight, onSelect, compact = false }: { nodes: Entity[]; edges: Relation[]; selected?: string; highlight?: Set<string>; onSelect?: (id: string) => void; compact?: boolean }) {
  const { placed, width, height, split } = useMemo(() => layout(nodes), [nodes]);
  const pos = new Map(placed.map(p => [p.id, p]));
  const dim = (id: string) => highlight && highlight.size > 0 && !highlight.has(id);
  const path = (a: Placed, b: Placed) => {
    // 같은 줄이면 좌우로, 다른 줄이면 위아래로 잇습니다.
    const sameBand = Math.abs(a.y - b.y) < 200 && a.x !== b.x;
    if (sameBand) {
      const [l, r] = a.x < b.x ? [a, b] : [b, a];
      const x1 = l.x + W, y1 = l.y + H / 2, x2 = r.x, y2 = r.y + H / 2, mx = (x1 + x2) / 2;
      return { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, lx: mx, ly: (y1 + y2) / 2 };
    }
    const [t, u] = a.y < b.y ? [a, b] : [b, a];
    const x1 = t.x + W / 2, y1 = t.y + H, x2 = u.x + W / 2, y2 = u.y, my = (y1 + y2) / 2;
    return { d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`, lx: (x1 + x2) / 2, ly: my };
  };
  return (
    <svg className={'graph' + (compact ? ' is-compact' : '')} style={{ maxWidth: width + 24 }} viewBox={`-12 -12 ${width + 24} ${height + 24}`} role="img" aria-label="연구실 관계도">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#9db4c7" /></marker></defs>
      {!compact && <line x1={-12} x2={width + 12} y1={split} y2={split} stroke="#e2e9ef" strokeDasharray="6 6" />}
      {edges.map(e => {
        const a = pos.get(e.from), b = pos.get(e.to);
        if (!a || !b) return null;
        const p = path(a, b), faded = dim(e.from) || dim(e.to);
        return (
          <g key={e.id} className={'edge' + (faded ? ' is-dim' : '') + (e.status === 'proposed' ? ' is-proposed' : '')}>
            <path d={p.d} markerEnd="url(#arrow)" />
            {!compact && <text x={p.lx} y={p.ly - 4} textAnchor="middle">{(e as Relation & { label?: string }).label || (RELATIONS as Record<string, { label: string }>)[e.type]?.label}</text>}
          </g>
        );
      })}
      {placed.map(n => (
        <g key={n.id} className={'node' + (selected === n.id ? ' is-selected' : '') + (dim(n.id) ? ' is-dim' : '') + (n.status === 'proposed' ? ' is-proposed' : '') + (n.flags ? ' is-flagged' : '')}
          transform={`translate(${n.x},${n.y})`} onClick={() => onSelect?.(n.id)} role="button" tabIndex={0} aria-label={(TYPES as Record<string, { label: string }>)[n.type]?.label + ' ' + n.name}
          onKeyDown={ev => { if (ev.key === 'Enter') onSelect?.(n.id); }}>
          <rect width={W} height={H} rx={10} />
          <image href={spriteSrc(spriteOf(n))} x={8} y={(H - 40) / 2} width={40} height={40} />
          <text x={54} y={19} className="t">{(TYPES as Record<string, { label: string }>)[n.type]?.label}</text>
          {wrap(n.name).map((line, i, all) => <text key={i} x={54} y={(all.length > 1 ? 36 : 42) + i * 16} className={'n' + (all.length > 1 ? ' two' : '')}>{line}</text>)}
        </g>
      ))}
    </svg>
  );
}
