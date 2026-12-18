// 온톨로지의 연결 그래프 세 가지입니다. 어느 단계에서든 그래프가 화면의 가운데이고, 방향은 언제나 왼쪽에서 오른쪽입니다(0.15.0).
// ① 영역 지도: 대분류 4열에 영역 16개를 놓고, 영역 사이에 관계가 많은 순서로 선을 긋습니다. 선은 왼쪽 열에서 오른쪽 열로 갑니다.
// ② 종류 지도: 한 영역 안의 종류와 그 사이의 관계, 그리고 이어진 다른 영역을 양옆에 놓습니다. 관계가 가리키는 쪽이 오른쪽입니다.
// ③ 연결 트리: 객체 하나에서 관계를 따라가는 구성(shared/dossier.mjs)을, 들어오는 것은 왼쪽 · 나가는 것은 오른쪽에 놓습니다(shared/flow.mjs).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TYPES, RELATIONS, CATEGORIES, GROUPS } from '../shared/schema.mjs';
import { dossier } from '../shared/dossier.mjs';
import { flowLayout, FLOW } from '../shared/flow.mjs';
import type { view } from '../shared/graph.mjs';
import { Token, typeSprite, statusOf } from './sprites';
import type { Entity, Workspace } from './types';

const T = TYPES as Record<string, { label: string; cat: string; group: string }>;
const R = RELATIONS as Record<string, { label: string }>;
type Cat = { id: string; group: string; label: string; desc: string; bands: [string, string[]][] };
const CATS = CATEGORIES as unknown as Cat[];
const GS = GROUPS as { id: string; label: string; desc: string }[];
export type Pair = { type: string; from: string; to: string; n: number };
const curve = (x1: number, y1: number, x2: number, y2: number) => { const mx = (x1 + x2) / 2; return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`; };

// 화면 폭에 맞춰 줄이되, 글자가 너무 작아지지 않게 아래 한도를 둡니다(그보다 넓으면 옆으로 넘깁니다).
function useFit(width: number, min = 0.78) {
  const ref = useRef<HTMLDivElement>(null), [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => setScale(Math.max(min, Math.min(1, el.clientWidth / width)));
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    return () => ro.disconnect();
  }, [width, min]);
  return { ref, scale };
}

// ───────── ① 영역 지도 ─────────
// locked: 볼 권한이 없는 영역(흐리게, 누를 수 없음). drafts: 다듬는 중인 영역.
export function AreaMap({ count, link, open, onPick, locked = [], drafts = [] }: { count: (cat: string) => number; link: Map<string, number>; open: Record<string, number>; onPick: (cat: string) => void; locked?: string[]; drafts?: string[] }) {
  const [hover, setHover] = useState('');
  // 본문이 좁으면(메신저 도크가 열린 폭) 그림을 줄이지 않고, 칸의 폭에서 상자 폭을 셈해 네 대분류를 한 화면에 넣습니다. 글자는 화면 크기 그대로입니다.
  const box = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0);
  useEffect(() => { const el = box.current; if (!el) return; const see = () => setRoom(el.clientWidth); const ro = new ResizeObserver(see); ro.observe(el); see(); return () => ro.disconnect(); }, []);
  const tight = room > 0 && room < 960, PAD = tight ? 30 : 46, LEAD = 12;
  // 촘촘한 판: 상자 폭 136~184, 남는 폭은 열 사이에 줍니다(26~60). 칸이 그보다도 좁으면 옆으로 넘깁니다.
  const NW = tight ? Math.max(136, Math.min(184, Math.floor((room - LEAD - PAD - 3 * 26) / 4))) : 236;
  const COL = tight ? NW + Math.max(26, Math.min(60, Math.floor((room - LEAD - PAD - 4 * NW) / 3))) : 300;
  const NH = tight ? 60 : 68, GAP = tight ? 12 : 18, HEAD = tight ? 54 : 70, IC = tight ? 28 : 44, TX = tight ? 42 : 66;
  const cols = GS.map(g => CATS.filter(c => c.group === g.id)), rows = Math.max(...cols.map(c => c.length)), H = HEAD + rows * (NH + GAP) - GAP, W = (GS.length - 1) * COL + NW;
  const pos = new Map<string, { x: number; y: number; col: number }>();
  cols.forEach((list, ci) => { const off = (rows - list.length) * (NH + GAP) / 2; list.forEach((c, ri) => pos.set(c.id, { x: ci * COL, y: HEAD + off + ri * (NH + GAP), col: ci })); });
  const edges = useMemo(() => {
    const seen = new Set<string>(), list: { a: string; b: string; n: number }[] = [];
    for (const [k, n] of link) { const [a, b] = k.split('|'), key = [a, b].sort().join('|'); if (!seen.has(key)) { seen.add(key); list.push({ a, b, n }); } }
    return list.sort((x, y) => y.n - x.n);
  }, [link]);
  // 영역마다 가장 굵은 연결 둘은 반드시 그리고, 그 밖에는 많은 순서로 채웁니다(어느 영역도 외딴섬으로 보이지 않게).
  const shown = useMemo(() => { const keep = new Set<typeof edges[number]>(); for (const c of CATS) edges.filter(e => e.a === c.id || e.b === c.id).slice(0, 2).forEach(e => keep.add(e)); edges.slice(0, 22).forEach(e => keep.add(e)); return [...keep]; }, [edges]);
  const max = Math.max(...shown.map(e => e.n), 1);
  // 선은 언제나 왼쪽 열에서 오른쪽 열로 가고, 끝의 화살표가 읽는 방향입니다(같은 열 안에서는 위에서 아래로).
  // 영역 사이에는 양쪽 방향의 관계가 섞여 있어, 화살표는 관계 하나하나의 방향이 아니라 대분류의 순서(누가 → 무엇으로 → 무엇을 했나 → 어디에 알렸나)를 따릅니다.
  // 같은 열의 선은 오른쪽으로 불룩하게 돌아 내려옵니다. 불룩한 정도는 열 사이(맨 오른쪽 열은 PAD) 안에 들어오게 묶습니다.
  const route = (a: string, b: string) => {
    let p = pos.get(a)!, q = pos.get(b)!; if (p.col > q.col || (p.col === q.col && p.y > q.y)) [p, q] = [q, p];
    if (p.col === q.col) { const x = p.x + NW, y1 = p.y + NH / 2, y2 = q.y + NH / 2, bend = Math.min(26 + Math.abs(y2 - y1) * 0.12, (Math.min(COL - NW, PAD) - 6) / 0.75); return { d: `M${x},${y1} C${x + bend},${y1} ${x + bend},${y2} ${x},${y2}`, head: `M${x + bend * 0.75},${(y1 + y2) / 2 + 5} l-4.5,-8 h9z` }; }
    const x2 = q.x, y2 = q.y + NH / 2;
    return { d: curve(p.x + NW, p.y + NH / 2, x2 - 6, y2), head: `M${x2 - 1},${y2} l-8,-4.5 v9z` };
  };
  // 촘촘한 판에서 이름이 상자보다 길면 ' · '에서 두 줄로 나눕니다(바이오인포매틱스 / · 서버).
  const wide = (t: string) => [...t].reduce((n, ch) => n + (ch === ' ' ? 3.5 : ch === '·' ? 5 : ch.charCodeAt(0) > 0x2e80 ? 12.2 : 7.4), 0);
  const lines = (label: string) => {
    if (!tight || wide(label) <= NW - TX - 6) return [label];
    const parts = label.split(' · '); let cut = parts.length - 1;
    while (cut > 1 && wide(parts.slice(0, cut).join(' · ')) > NW - TX - 6) cut--;
    return [parts.slice(0, cut).join(' · '), '· ' + parts.slice(cut).join(' · ')];
  };
  const body = (c: Cat, types: string[], sub: string) => {
    const l = lines(c.label), two = l.length > 1;
    return <>
      <rect width={NW} height={NH} rx={12} />
      <image href={`/sprites/${typeSprite(types[0])}.webp`} x={tight ? 8 : 12} y={(NH - IC) / 2} width={IC} height={IC} />
      {tight ? l.map((t, i) => <text key={i} x={TX} y={two ? 19 + i * 15 : 26} className="m-name">{t}</text>) : <text x={TX} y={29} className={'m-name' + (c.label.length > 10 ? ' long' : '')}>{c.label}</text>}
      <text x={TX} y={tight ? (two ? 50 : 44) : 49} className="m-count">{sub}</text>
    </>;
  };
  // 넓은 판은 화면 폭에 맞춰 줄이고(아래 한도 0.78), 촘촘한 판은 줄이지 않습니다.
  const { ref, scale } = useFit(W + LEAD + PAD, tight ? 1 : 0.78);
  return (
    <div ref={box}><div className="map-wrap" ref={ref}>
      <svg className={'map' + (tight ? ' is-tight' : '')} width={(W + LEAD + PAD) * scale} height={(H + 12) * scale} viewBox={`${-LEAD} 0 ${W + LEAD + PAD} ${H + 12}`} role="img" aria-label="영역 지도">
        {GS.map((g, i) => (
          <g key={g.id} transform={`translate(${i * COL},0)`}>
            <image href={`/sprites/g_${g.id}.webp`} x={0} y={tight ? 8 : 6} width={tight ? 30 : 44} height={tight ? 30 : 44} />
            <text x={tight ? 36 : 52} y={tight ? 28 : 26} className="m-group">{g.label}</text>{!tight && <text x={52} y={46} className="m-sub">{g.desc}</text>}
          </g>
        ))}
        {shown.map(e => { const on = hover && (e.a === hover || e.b === hover), r = route(e.a, e.b), cls = hover ? (on ? ' on' : ' off') : ''; return <g key={e.a + e.b}><path d={r.d} className={'m-edge' + cls} strokeWidth={1 + (tight ? 3 : 4) * Math.sqrt(e.n / max)}><title>{CATS.find(c => c.id === e.a)!.label} · {CATS.find(c => c.id === e.b)!.label} 사이의 관계 {e.n.toLocaleString()}개</title></path><path d={r.head} className={'m-ah' + cls} /></g>; })}
        {CATS.map(c => {
          const p = pos.get(c.id)!, types = c.bands.flatMap(b => b[1]), near = hover && hover !== c.id && !shown.some(e => (e.a === hover && e.b === c.id) || (e.b === hover && e.a === c.id));
          return (
            locked.includes(c.id) ? <g key={c.id} className="m-node is-locked" transform={`translate(${p.x},${p.y})`} aria-label={c.label + ' · 볼 권한 없음'}>{body(c, types, '볼 권한 없음')}</g> :
            <g key={c.id} className={'m-node' + (near ? ' off' : '')} transform={`translate(${p.x},${p.y})`} onClick={() => onPick(c.id)} onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover('')} role="button" tabIndex={0} aria-label={c.label} onKeyDown={ev => { if (ev.key === 'Enter') onPick(c.id); }}>
              {body(c, types, (tight ? '' : '종류 ' + types.length + ' · ') + '객체 ' + count(c.id).toLocaleString() + (drafts.includes(c.id) ? ' · 다듬는 중' : ''))}
              {open[c.id] ? <g transform={tight ? `translate(${NW - 33},${NH - 23})` : `translate(${NW - 36},${NH - 26})`}><rect width={tight ? 27 : 28} height={tight ? 17 : 18} rx={9} className="m-warn" /><text x={tight ? 13.5 : 14} y={tight ? 12.5 : 13} textAnchor="middle" className="m-warn-t">{open[c.id]}</text><title>확인할 문제 {open[c.id]}건</title></g> : null}
            </g>
          );
        })}
      </svg>
    </div></div>
  );
}

// ───────── ② 종류 지도 ─────────
// 노드는 하위 카테고리(종류, 또는 '종류:분류')입니다. 구성원이라면 교수 · 박사과정처럼 직군마다 한 칸입니다.
const typeOf = (key: string) => key.split(':')[0];
export function TypeMap({ cat, types, pairs, count, labelOf, iconOf, onType, onArea }: { cat: string; types: string[]; pairs: Pair[]; count: Record<string, number>; labelOf: (key: string) => string; iconOf: (key: string) => string; onType: (key: string) => void; onArea: (cat: string) => void }) {
  const NW = 172, NH = 56, EW = 150, EH = 40, COL = 250, GAP = 16;
  const lay = useMemo(() => {
    const inside = new Set(types);
    // 영역 안의 관계: 같은 두 종류 사이의 여러 관계는 한 선으로 묶습니다.
    const inner = new Map<string, { from: string; to: string; labels: string[]; n: number }>();
    for (const p of pairs) if (inside.has(p.from) && inside.has(p.to) && p.from !== p.to) { const k = p.from + '|' + p.to, x = inner.get(k) || { from: p.from, to: p.to, labels: [], n: 0 }; if (!x.labels.includes(R[p.type].label)) x.labels.push(R[p.type].label); x.n += p.n; inner.set(k, x); }
    const edges = [...inner.values()];
    // 단: 관계가 가리키는 쪽이 오른쪽으로 가게 놓습니다.
    const rank: Record<string, number> = Object.fromEntries(types.map(t => [t, 0]));
    for (let k = 0; k < types.length; k++) for (const e of edges) if (rank[e.to] < rank[e.from] + 1 && rank[e.from] + 1 < types.length) rank[e.to] = rank[e.from] + 1;
    const depth = Math.max(0, ...Object.values(rank));
    // 이어진 다른 영역: 이 영역으로 들어오는 쪽은 왼쪽, 나가는 쪽은 오른쪽
    const ext = new Map<string, { cat: string; inn: number; out: number; ends: Map<string, number> }>();
    for (const p of pairs) {
      const a = inside.has(p.from), b = inside.has(p.to); if (a === b) continue;
      const other = T[typeOf(a ? p.to : p.from)].cat, mine = a ? p.from : p.to, x = ext.get(other) || { cat: other, inn: 0, out: 0, ends: new Map() };
      if (a) x.out += p.n; else x.inn += p.n; x.ends.set(mine, (x.ends.get(mine) || 0) + p.n); ext.set(other, x);
    }
    // 이어진 영역은 양옆에 많은 것부터 여섯 개씩만 둡니다.
    const left = [...ext.values()].filter(x => x.inn >= x.out).sort((a, b) => b.inn - a.inn).slice(0, 6), right = [...ext.values()].filter(x => x.inn < x.out).sort((a, b) => b.out - a.out).slice(0, 6);
    const colsIn: string[][] = Array.from({ length: depth + 1 }, () => []);
    for (const t of types) colsIn[rank[t]].push(t);
    const rows = Math.max(left.length * (EH + GAP) / (NH + GAP), right.length * (EH + GAP) / (NH + GAP), ...colsIn.map(c => c.length), 1), H = rows * (NH + GAP) + 12;
    const x0 = left.length ? EW + 90 : 0, pos = new Map<string, { x: number; y: number }>();
    colsIn.forEach((list, ci) => { const off = (H - list.length * (NH + GAP)) / 2; list.forEach((t, ri) => pos.set(t, { x: x0 + ci * COL, y: off + ri * (NH + GAP) })); });
    // 선이 덜 엇갈리게, 이어진 종류의 높이 평균 순서로 한 번 다시 줄 세웁니다.
    for (let pass = 0; pass < 2; pass++) colsIn.forEach((list, ci) => {
      const bary = (t: string) => { const ys = edges.filter(e => e.from === t || e.to === t).map(e => pos.get(e.from === t ? e.to : e.from)!.y); return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : pos.get(t)!.y; };
      const sorted = [...list].sort((a, b) => bary(a) - bary(b)), off = (H - list.length * (NH + GAP)) / 2;
      sorted.forEach((t, ri) => pos.set(t, { x: x0 + ci * COL, y: off + ri * (NH + GAP) }));
    });
    const xr = x0 + depth * COL + NW + 90, W = right.length ? xr + EW : x0 + depth * COL + NW;
    const side = (list: typeof left, x: number) => { const off = (H - list.length * (EH + GAP)) / 2; return list.map((e, i) => ({ ...e, x, y: off + i * (EH + GAP) })); };
    return { edges, pos, left: side(left, 0), right: side(right, xr), W, H };
  }, [types, pairs]);
  const { ref, scale } = useFit(lay.W + 24);
  const label = (id: string) => CATS.find(c => c.id === id)!.label;
  const out = (e: (typeof lay.left)[number], isLeft: boolean) => [...e.ends].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => { const p = lay.pos.get(t)!; return <path key={e.cat + t} d={isLeft ? curve(e.x + EW, e.y + EH / 2, p.x, p.y + NH / 2) : curve(p.x + NW, p.y + NH / 2, e.x, e.y + EH / 2)} className="m-edge ext" />; });
  return (
    <div className="map-wrap" ref={ref}>
      <svg className="map" width={(lay.W + 24) * scale} height={(lay.H + 12) * scale} viewBox={`-12 -6 ${lay.W + 24} ${lay.H + 12}`} role="img" aria-label={label(cat) + ' 영역의 종류와 관계'}>
        <defs><marker id="m-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#94a3b8" /></marker></defs>
        {lay.left.map(e => out(e, true))}{lay.right.map(e => out(e, false))}
        {lay.edges.map(e => {
          const a = lay.pos.get(e.from)!, b = lay.pos.get(e.to)!, same = a.x === b.x, back = b.x < a.x;
          const d = same ? `M${a.x + NW},${a.y + NH / 2} C${a.x + NW + 46},${a.y + NH / 2} ${b.x + NW + 46},${b.y + NH / 2} ${b.x + NW},${b.y + NH / 2}` : back ? curve(a.x, a.y + NH / 2, b.x + NW, b.y + NH / 2) : curve(a.x + NW, a.y + NH / 2, b.x, b.y + NH / 2);
          const lx = same ? a.x + NW + 40 : (a.x + b.x + NW) / 2, ly = (a.y + b.y + NH) / 2;
          return <g key={e.from + e.to}><path d={d} className="m-edge in" markerEnd="url(#m-arrow)" /><text x={lx} y={ly - 3} textAnchor={same ? 'start' : 'middle'} className="m-rel">{e.labels.join(' · ')} {e.n.toLocaleString()}</text></g>;
        })}
        {[...lay.left, ...lay.right].map(e => (
          <g key={e.cat} className="m-ext" transform={`translate(${e.x},${e.y})`} onClick={() => onArea(e.cat)} role="button" tabIndex={0} aria-label={label(e.cat) + ' 영역'} onKeyDown={ev => { if (ev.key === 'Enter') onArea(e.cat); }}>
            <rect width={EW} height={EH} rx={20} /><text x={EW / 2} y={17} textAnchor="middle" className="m-ext-name">{label(e.cat)}</text><text x={EW / 2} y={32} textAnchor="middle" className="m-count">관계 {(e.inn + e.out).toLocaleString()}</text>
          </g>
        ))}
        {types.map(t => { const p = lay.pos.get(t)!; return (
          <g key={t} className="m-node" transform={`translate(${p.x},${p.y})`} onClick={() => onType(t)} role="button" tabIndex={0} aria-label={labelOf(t)} onKeyDown={ev => { if (ev.key === 'Enter') onType(t); }}>
            <rect width={NW} height={NH} rx={10} /><image href={`/sprites/${iconOf(t)}.webp`} x={10} y={(NH - 38) / 2} width={38} height={38} />
            <text x={56} y={24} className="m-name sm">{labelOf(t)}</text><text x={56} y={42} className="m-count">{(count[t] || 0).toLocaleString()}개</text>
          </g>
        ); })}
      </svg>
    </div>
  );
}

// ───────── ③ 연결 트리 ─────────
// 방향은 언제나 왼쪽에서 오른쪽입니다(0.15.0). 객체가 가운데에 있고, 이 객체로 들어오는 묶음은 왼쪽, 이 객체에서 나가는 묶음은 오른쪽에 한 줄짜리 가지로 놓입니다.
// 가지를 누르면 그 가지만 펼쳐지고(같은 자리의 다른 가지는 접힙니다), 펼친 가지의 아래 묶음도 같은 원칙으로 놓입니다: 나가는 관계면 오른쪽 열, 들어오는 관계면 왼쪽 열.
// 선은 꺾은선이고 화살표는 전부 오른쪽을 향합니다. 한쪽에 묶음이 열 가지를 넘으면 그쪽 줄을 촘촘하게 놓아, 들어오는 묶음이 열일곱 가지인 사람도 한 화면에 들어옵니다.
// 자리 잡기는 shared/flow.mjs가 합니다(시험: tests/flow.test.mjs).
const { BW, RW, ROW, HEAD } = FLOW as Record<string, number>;
type Sec = { label: string; total: number; ids: string[]; parent: number; depth: number; rel: { type: string; out: boolean; hops: number } };
type Box = { i: number; s: Sec; col: number; dir: 1 | -1; x: number; y: number; h: number; kids: number[]; cut: number; open: boolean; rows: number; slim: boolean };
type Lay = { boxes: Box[]; shown: Box[]; links: { box: Box; d: string; heads: string[] }[]; root: { x: number; y: number }; W: number; H: number; left: number; right: number };

export function Tree({ w, e, g, onPick }: { w: Workspace; e: Entity; g: ReturnType<typeof view>; onPick: (id: string) => void }) {
  const wrap = useRef<HTMLDivElement>(null), [scale, setScale] = useState(1), [wrapW, setWrapW] = useState(0);
  const byId = g.byId as Map<string, Entity>;
  const secs = useMemo(() => ((dossier(w.onto, e.id, g, 200) as { sections: Sec[] } | null)?.sections || []), [w.onto, e.id, g]);
  // 논문을 열면 그림이, 그림을 열면 분석 결과가 처음부터 펼쳐져 있습니다(논문 → 그림 → 결과로 따라가는 길).
  const first = useMemo(() => { const want = ({ manuscript: 'figure', figure: 'result' } as Record<string, string>)[e.type], i = want ? secs.findIndex(s => s.parent < 0 && byId.get(s.ids[0])?.type === want) : -1; return i < 0 ? [] : [i]; }, []);
  const [open, setOpen] = useState<Set<number>>(() => new Set(first)), [full, setFull] = useState<Set<number>>(new Set());
  // 가운데 상자의 실제 높이를 재어 배치에 넘깁니다. 이름이 길어 상자가 커져도 그래프 위아래로 잘리지 않게 합니다.
  const rootEl = useRef<HTMLDivElement>(null), [rootH, setRootH] = useState(0);
  useLayoutEffect(() => { const h = rootEl.current?.offsetHeight || 0; if (Math.abs(h - rootH) > 1) setRootH(h); });
  const lay = useMemo(() => flowLayout(secs, open, full, rootH + 16) as unknown as Lay, [secs, open, full, rootH]);
  // 방금 펼친 가지. 그래프가 칸보다 넓을 때 이 가지가 보이는 자리로 옮깁니다(없으면 가운데 객체).
  const last = useRef(first[0] ?? -1);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    // 폭에 맞춰 줄이되 글자가 너무 작아지지 않게 한도를 둡니다. 그보다 넓으면 옆으로 밀어 봅니다(가운데 객체가 보이는 자리에서 시작합니다).
    const fit = () => { const k = Math.max(el.clientWidth < 620 ? 0.72 : 0.82, Math.min(1, el.clientWidth / (lay.W + 8))); setWrapW(el.clientWidth); setScale(k); const b = lay.shown.find(x => x.i === last.current && x.open), cx = b ? b.x + BW / 2 : lay.root.x + RW / 2; if (lay.W * k > el.clientWidth) el.scrollLeft = Math.max(0, cx * k - el.clientWidth / 2); };
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    return () => ro.disconnect();
  }, [lay.W, lay.root.x, open]);
  const self = e.name.split(' · ')[0], st = statusOf(e);
  // 좁은 칸에서도 알아볼 수 있게 줄입니다: 이 객체 이름이 앞에 되풀이되면 떼고, 프로토콜 버전은 'protocol'을, 로트는 시약 이름을 뺍니다(시약은 옆 칸에 있습니다).
  const short = (n: string) => (n.startsWith(self + ' ') ? n.slice(self.length + 1) : n).replace(/ protocol( v\d+)?$/, '$1').replace(/^.* (lot [A-Z0-9]+-\d+)$/, '$1');
  // 가지를 누르면 그 가지만 펼칩니다. 같은 앞 묶음에서 같은 쪽으로 난 다른 가지와 그 아래는 접습니다.
  const toggle = (b: Box) => setOpen(prev => {
    const next = new Set(prev), under = (i: number): number[] => [i, ...lay.boxes[i].kids.flatMap(under)];
    if (next.has(b.i)) { under(b.i).forEach(i => next.delete(i)); return next; }
    lay.boxes.filter(o => o.s.parent === b.s.parent && o.dir === b.dir && o.i !== b.i).forEach(o => under(o.i).forEach(i => next.delete(i)));
    last.current = b.i; next.add(b.i); return next;
  });
  if (!secs.length) return <p className="muted">아직 이어진 것이 없습니다.</p>;
  return (
    <div className="tree-wrap" ref={wrap}>
      <div className="tree is-flow" style={{ width: lay.W, height: lay.H, transform: `scale(${scale})`, marginBottom: lay.H * (scale - 1), marginRight: lay.W * (scale - 1), marginLeft: Math.max(0, (wrapW - lay.W * scale) / 2) }}>
        <svg width={lay.W} height={lay.H} aria-hidden="true">
          {lay.links.map(l => <g key={l.box.i}><path d={l.d} className="t-edge" />{l.heads.map((h, k) => <path key={k} d={h} className="t-head-mark" />)}</g>)}
        </svg>
        <div className="t-root" ref={rootEl} style={{ left: lay.root.x, top: lay.root.y, width: RW }}>
          <Token e={e} size={52} />
          <b>{e.name}</b>
          <small>{T[e.type].group} · {T[e.type].label}{st.label ? ' · ' + st.label : ''}</small>
        </div>
        {lay.shown.map(b => {
          const s = b.s, firstObj = byId.get(s.ids[0])!, solo = s.total === 1 && !b.kids.length, rel = R[s.rel.type]?.label || '';
          if (!b.open) return (
            <button key={b.i} className={'t-row' + (b.dir === -1 ? ' is-left' : '') + (b.slim ? ' is-slim' : '')} style={{ left: b.x, top: b.y, width: BW, height: b.h }} onClick={() => solo ? onPick(firstObj.id) : toggle(b)} title={rel + (solo ? ' · ' + firstObj.name : ' · 눌러서 펼치기')} aria-expanded={solo ? undefined : false}>
              <span className="t-row-l">{s.label}{s.total > 1 && <em>{s.total.toLocaleString()}</em>}</span>
              {(!b.slim || solo) && <span className="t-row-p"><Token e={firstObj} size={b.slim ? 16 : 18} bare /><span className="nm">{short(firstObj.name)}</span></span>}
              {!solo && <i className="t-chev" aria-hidden="true">{b.dir === 1 ? '›' : '‹'}</i>}
            </button>
          );
          return (
            <div key={b.i} className="t-box is-open" style={{ left: b.x, top: b.y, width: BW, height: b.h }}>
              <button className="t-head" onClick={() => toggle(b)} title="눌러서 접기" aria-expanded="true"><span>{s.label}</span><em>{s.total.toLocaleString()}</em></button>
              <div className="t-list" style={{ maxHeight: ROW * b.rows }}>
                {(full.has(b.i) ? s.ids : s.ids.slice(0, b.rows)).map(id => { const o = byId.get(id)!, state = o.attrs?.status; return <button key={id} className="t-chip" onClick={() => onPick(id)} title={o.name + (state ? ' · ' + state : '')}><Token e={o} size={18} bare /><span className="nm">{short(o.name)}</span>{state && <small>{state}</small>}</button>; })}
              </div>
              {s.total > b.rows && (!full.has(b.i) ? <button className="t-more link" onClick={() => setFull(prev => new Set(prev).add(b.i))}>외 {(s.total - b.rows).toLocaleString()}개 모두 보기</button> : <i className="t-more">{s.total > s.ids.length ? '앞의 ' + s.ids.length + '개 · 스크롤' : '모두 ' + s.total.toLocaleString() + '개 · 스크롤'}</i>)}
              {b.cut > 0 && <i className="t-more">더 이어짐 {b.cut}가지 · 객체를 누르면 펼쳐집니다</i>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
