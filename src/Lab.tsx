// 연구실입니다(0.17.0). 한 층짜리 건물을 진짜 등각으로 그리고(벽 두께 · 문 · 복도), 장비 · 가구도 같은 투영의 SVG 도형으로 세웁니다.
// 장식이 아니라 현황판입니다: 위의 수치 줄, 장비의 상태 표시등, 알릴 것이 있는 물건 위의 Bot, 오늘 장비를 쓰는 사람과 그 장비의 '사용 중'.
// 등각 ↔ 평면을 오가고, 끌어서 둘러보고, 휠 · 두 손가락으로 확대합니다. 무엇이든 누르면 카드가 뜨고, 거기서 그것을 맡은 Bot에게 말을 겁니다.
// '편집'을 누르면 평면으로 바뀌어(등각에서도 됩니다) 방을 놓고 · 옮기고 · 키우고, 기기와 가구를 들이고, 장비와 사람을 끌어 옮깁니다(장비 · 시설 영역을 바꿀 수 있는 사람만).
// 자리는 배치(w.layout, shared/lab-layout.mjs)에 있고, 모든 편집은 서버 작업(lab.*)으로 저장돼 새로 고쳐도 그대로입니다.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import './lab.css';
import { CLASSES } from '../shared/schema.mjs';
import { ROOM_KINDS, ROOM_MIN, ROOM_MAX, ITEMS, roomsClash, fits, spanOf } from '../shared/lab-layout.mjs';
import { hasPending, queuePlan, isPlanFile } from './floorplan/planbus';
import { BASE, U, projector, unproject } from './lab/iso';
import { buildScene, ITEM_SHAPE, type Edge, type Layer, type Thing } from './lab/scene';
import { BoardSvg, GhostSvg, sceneBounds, roomRect } from './lab/Board';
import { Pins } from './lab/Pins';
import { Card } from './lab/Card';
import { MiniShape } from './lab/Mini';
import { PeopleStrip } from './People';
import { nav, want2 } from './go';
import { waitingFor } from './Approvals';
import { Palette, Toolbar, shapeOfTool, type PaletteKind, type Tool } from './lab/Tools';
import type { Entity, Issue, LabItem, LabLayout, LabRoom, LabSpot, Workspace } from './types';

type Act = (type: string, payload: Record<string, unknown>, done?: string) => Promise<string | null>;
type Sel = { kind: 'room' | 'thing'; id: string } | null;
// 놓으려는 자리의 미리보기. 방: 옮기는 · 키우는 · 새로 놓는 방. 물건: 끌고 있는 것이나 새로 놓는 것(칸은 방 안 좌표).
type GhostRoom = { id: string | null; kind: string; x: number; y: number; w: number; h: number; ok: boolean; grip: boolean };
type GhostThing = { th: Thing; room: string | null; x: number; y: number; ok: boolean; fresh: boolean };
// 누른 것. 물건을 누르면 잡은 점과 그 물건 칸 가운데의 바닥 점 사이(dx, dy, 화면 px)를 기억해, 끄는 동안 그만큼 떨어진 바닥 칸에 놓습니다.
type Press = { id: number; x0: number; y0: number; moved: boolean; vx: number; vy: number } & ({ what: 'thing'; th: Thing; dx: number; dy: number } | { what: 'room'; room: string; ox: number; oy: number } | { what: 'grip'; room: string; grip: 'w' | 'h' | 'wh' } | { what: 'tool' | 'pan' });

// 도면 → 배치 초안(plan-017의 독립 부품). src/floorplan/FloorplanFlow.tsx가 있을 때만 불러옵니다(없으면 '도면 올리기'를 감춥니다).
export type FloorPreview = { rooms: Record<string, LabRoom & { name?: string }>; spots: Record<string, LabSpot>; items: LabItem[]; changed: { rooms: string[]; things: string[] }; halls?: { name: string; x: number; y: number; w: number; h: number }[]; extra?: Entity[]; focus?: string };
type FlowProps = { w: Workspace; act: Act; onPreview: (p: FloorPreview | null) => void; onClose: () => void };
const flowLoader = Object.values(import.meta.glob('./floorplan/FloorplanFlow.tsx'))[0];
const FloorplanFlow = flowLoader ? lazy(async () => ({ default: ((await flowLoader()) as { FloorplanFlow: ComponentType<FlowProps> }).FloorplanFlow })) : null;

const KINDS = ROOM_KINDS as Record<string, { label: string; size: number[]; use: string }>, FURN = ITEMS as Record<string, { label: string; w: number; h: number; seat?: boolean }>;
const LAYERS: [Layer, string][] = [['people', '사람'], ['bots', 'Bot'], ['equipment', '장비'], ['storage', '보관'], ['bookings', '예약']];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const remember = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* 기억하지 못해도 그대로 씁니다 */ } return null; };

export function LabMap({ w, talk, act }: { w: Workspace; talk: (id: string) => void; act?: Act }) {
  const [editing, setEditing] = useState(false);
  // 서버 답을 기다리는 동안 먼저 보여 주는 편집들. 요청은 한 번에 하나씩 차례로 보내고, 제 답이 온 것만 빼므로 빨리 끌어도 자리가 되돌아가지 않습니다.
  const [ahead, setAhead] = useState<{ n: number; fn: (L: LabLayout) => void }[]>([]), chain = useRef<Promise<unknown>>(Promise.resolve()), count = useRef(0);
  const [preview, setPreview] = useState<FloorPreview | null>(null);   // 도면에서 만든 배치 초안(미리 그리기)
  const [planOpen, setPlanOpen] = useState(false);
  const layout = useMemo(() => { if (!w.layout || !ahead.length) return w.layout; const L = JSON.parse(JSON.stringify(w.layout)) as LabLayout; for (const a of ahead) a.fn(L); return L; }, [w.layout, ahead]);
  const drawn = useMemo<LabLayout | null>(() => preview ? { rooms: preview.rooms, spots: preview.spots, items: preview.items, undo: 0, last: '', ...(preview.halls ? { halls: preview.halls } : {}) } : layout || null, [preview, layout]);
  const draft = useMemo(() => preview ? { names: Object.fromEntries(Object.entries(preview.rooms).filter(([, r]) => r.name).map(([id, r]) => [id, r.name!])), extra: preview.extra, halls: preview.halls } : {}, [preview]);
  const scene = useMemo(() => drawn ? buildScene(w, drawn, editing, draft) : null, [w, drawn, editing, draft]);
  const changed = useMemo(() => preview ? new Set([...preview.changed.rooms, ...preview.changed.things]) : undefined, [preview]);
  const [sel, setSel] = useState<Sel>(null);
  const [hover, setHover] = useState<string | undefined>();
  const [tool, setTool] = useState<Tool | null>(null);
  const [pal, setPal] = useState<PaletteKind | null>(null);
  const [gRoom, setGRoom] = useState<GhostRoom | null>(null);
  const [gThing, setGThing] = useState<GhostThing | null>(null);
  const [adding, setAdding] = useState<{ room: string; x: number; y: number; sprite: string; name: string; cls: string; type: string; shape: string; sub: string } | null>(null);
  const [rename, setRename] = useState('');                            // 이름을 바로 적을 방(방금 놓은 방)
  const [waits, setWaits] = useState(0), busy = waits > 0;
  const [layers, setLayers] = useState<Set<Layer>>(() => new Set(LAYERS.map(l => l[0])));
  const canEdit = !!act && w.access?.equipment === 'edit';
  // 좁은 화면(휴대전화): 핵심 현황 · 확인할 것 · 방별 상태를 한눈에 보는 요약 보기를 기본으로 두고, 지도 · 편집 · 찾기 요청이 오면 바로 가상 실험실 지도로 넘깁니다.
  const [phone, setPhone] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 759px)').matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(max-width: 759px)'), on = () => setPhone(mq.matches);
    mq.addEventListener('change', on); return () => mq.removeEventListener('change', on);
  }, []);
  const [mobileMode, setMobileMode] = useState<'summary' | 'map'>('summary');
  const showSummary = phone && !editing && mobileMode === 'summary';
  const pendingFocus = useRef<{ kind: 'thing' | 'room'; id: string } | null>(null);

  // ── 보기: 등각 ↔ 평면(부드럽게 기울어지며 바뀝니다). 편집을 시작하면 평면으로 바꾸고, 끝내면 원래 보기로 돌아갑니다. ──
  const [mode, setModeState] = useState<'iso' | 'plan'>(() => remember('labbing.labview') === 'plan' ? 'plan' : 'iso');
  const before = useRef<'iso' | 'plan'>('iso');
  const setMode = (m: 'iso' | 'plan') => { setModeState(m); if (!editing) remember('labbing.labview', m); };
  const [t, setT] = useState(mode === 'plan' ? 0 : 1);
  const tRef = useRef(t); tRef.current = t;
  const p = useMemo(() => projector(t), [t]);

  // ── 화면 크기와 카메라: 판이 화면에 꼭 맞는 배율(fit) 위에 사람이 움직인 확대 · 이동(view)을 얹습니다. ──
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState({ w: 1100, h: 640 });
  const narrow = vp.w < 620;
  const bounds = useMemo(() => scene ? sceneBounds(scene, p, editing ? 3.5 : 1.2) : { minX: 0, minY: 0, w: 1, h: 1 }, [scene, p, editing]);
  const TOP = narrow ? 104 : 60, BOTTOM = editing ? (narrow ? 118 : 96) : 18, SIDE = narrow ? 8 : 18;
  // 도면 카드가 열려 있으면(넓은 화면) 판을 카드 왼쪽에 맞춥니다. 카드 폭 약 360px + 여백.
  const RIGHT = planOpen && !narrow ? 380 : 0;
  const fit = Math.max(0.05, Math.min((vp.w - SIDE * 2 - RIGHT) / (bounds.w * BASE), (vp.h - TOP - BOTTOM) / (bounds.h * BASE)));
  const worldW = bounds.w * BASE * fit, worldH = bounds.h * BASE * fit, ox = (vp.w - RIGHT - worldW) / 2, oy = TOP + (vp.h - TOP - BOTTOM - worldH) / 2;
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [glide, setGlide] = useState(false);
  const k = fit * view.z;
  const geo = useRef({ ox, oy, fit, k, view, bounds, p }); geo.current = { ox, oy, fit, k, view, bounds, p };
  const animateTo = useCallback((v: { z: number; x: number; y: number }) => { setGlide(!reduced()); setView(v); window.setTimeout(() => setGlide(false), 480); }, []);
  // 처음 보기: 넓은 화면은 건물 전체, 휴대전화는 건물의 세로에 맞춘 배율로 가운데를 보여 줍니다(끌어서 둘러봅니다).
  const home = useCallback(() => {
    const g = geo.current, z = narrow ? clamp((vp.h - TOP - BOTTOM) / (g.bounds.h * BASE * g.fit), 1, 2.6) : 1, W0 = g.bounds.w * BASE * g.fit, H0 = g.bounds.h * BASE * g.fit;
    return { z, x: W0 / 2 * (1 - z), y: H0 / 2 * (1 - z) };
  }, [narrow, vp.h, TOP, BOTTOM]);
  const zoomAt = useCallback((mx: number, my: number, f: number) => {
    const { ox: OX, oy: OY, view: v } = geo.current, z2 = clamp(v.z * f, 0.6, 7), wx = (mx - OX - v.x) / v.z, wy = (my - OY - v.y) / v.z;
    setView({ z: z2, x: mx - OX - wx * z2, y: my - OY - wy * z2 });
  }, []);
  useEffect(() => {
    const target = mode === 'plan' ? 0 : 1, from = tRef.current;
    if (from === target) return;
    if (reduced()) { setT(target); return; }
    let raf = 0; const t0 = performance.now(), dur = 640;
    const step = (now: number) => { const q = Math.min(1, (now - t0) / dur), e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2; setT(from + (target - from) * e); if (q < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [mode]);
  // 보기가 바뀌거나 화면 폭이 크게 바뀌면 처음 보기로 돌아갑니다.
  useEffect(() => { setView(home()); }, [mode, narrow]); // eslint-disable-line react-hooks/exhaustive-deps
  // 무대의 높이는 화면에 남은 만큼 씁니다(위쪽 메뉴의 높이가 바뀌어도 맞도록 직접 잽니다). 휴대전화에서는 아래 탭 위까지만 씁니다.
  useLayoutEffect(() => {
    if (showSummary) return;
    const el = stage.current; if (!el) return;
    const size = () => {
      if (!el.clientWidth) return;
      const tabs = document.querySelector('.mtabs') as HTMLElement | null, under = tabs && getComputedStyle(tabs).display !== 'none' ? tabs.offsetHeight : 0;
      const h = Math.max(380, Math.round(window.innerHeight - el.getBoundingClientRect().top - window.scrollY - under - (under ? 10 : 20))) + 'px';
      if (el.style.height !== h) el.style.height = h;
      setVp(v => v.w === el.clientWidth && v.h === el.clientHeight ? v : { w: el.clientWidth, h: el.clientHeight });
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(el);
    window.addEventListener('resize', size);
    return () => { ro.disconnect(); window.removeEventListener('resize', size); };
  }, [showSummary]);
  // 처음 크기를 잰 뒤 한 번 처음 보기로 맞춥니다.
  const sized = useRef(false);
  useEffect(() => { if (!showSummary && !sized.current && vp.w !== 1100) { sized.current = true; setView(home()); } }, [vp.w, home, showSummary]);
  useEffect(() => { if (showSummary) sized.current = false; }, [showSummary]);

  const run = useCallback((type: string, payload: Record<string, unknown>, show?: (L: LabLayout) => void): Promise<string | null> => {
    if (!act) return Promise.resolve(null);
    const n = ++count.current;
    if (show) setAhead(l => [...l, { n, fn: show }]);
    setWaits(x => x + 1);
    const job = chain.current.then(() => act(type, payload)).finally(() => { if (show) setAhead(l => l.filter(x => x.n !== n)); setWaits(x => x - 1); });
    chain.current = job.catch(() => null);
    return job;
  }, [act]);

  // 화면 좌표 → 바닥의 칸(gx, gy, 건물 좌표). 물건을 끄는 중이면 잡은 점의 어긋남(dx, dy)을 빼고 봅니다.
  const toGrid = (cx: number, cy: number, dx = 0, dy = 0) => {
    const b = canvas.current!.getBoundingClientRect(), g = geo.current;
    const wx = (cx - dx - b.left - g.ox - g.view.x) / g.k, wy = (cy - dy - b.top - g.oy - g.view.y) / g.k;
    const [ux, uy] = unproject(g.p, wx / BASE + g.bounds.minX, wy / BASE + g.bounds.minY);
    return { gx: ux / U, gy: uy / U };
  };
  // 칸(건물 좌표, 높이 z단위) → 화면 좌표.
  const toScreen = (gx: number, gy: number, z = 0) => {
    const b = canvas.current!.getBoundingClientRect(), g = geo.current, [sx, sy] = g.p.P(gx * U, gy * U, z);
    return { x: b.left + g.ox + g.view.x + (sx - g.bounds.minX) * BASE * g.k, y: b.top + g.oy + g.view.y + (sy - g.bounds.minY) * BASE * g.k };
  };
  const rooms = useMemo(() => scene ? [...scene.rooms.values()] : [], [scene]);
  const roomAt = (gx: number, gy: number) => rooms.find(r => gx >= r.r.x && gx < r.r.x + r.r.w && gy >= r.r.y && gy < r.r.y + r.r.h);
  const clash = (rect: { x: number; y: number; w: number; h: number }, skip?: string | null) => rooms.some(r => r.id !== skip && roomsClash(rect, r.r));
  // 이 물건의 칸 가운데를 (gx, gy)에 놓는다면 어느 방의 어느 칸인지, 놓을 수 있는지.
  const aim = (th: Thing, gx: number, gy: number) => {
    const room = roomAt(gx, gy);
    if (!room || !layout) return { room: null, x: 0, y: 0, ok: false };
    const x = clamp(Math.floor(gx - room.r.x - (th.w - 1) / 2), 0, room.r.w - th.w), y = clamp(Math.floor(gy - room.r.y - (th.h - 1) / 2), 0, room.r.h - th.h);
    return { room: room.id, x, y, ok: fits(layout, room.r, room.id, x, y, th.w, th.h, { who: th.kind === 'person', skip: th.key }) };
  };
  // 같은 이름의 장비가 있으면 뒤에 번호를 붙여 줍니다(원심분리기 → 원심분리기 2).
  const freeName = (label: string) => { const has = new Set(w.onto.entities.filter(e => e.status === 'confirmed').map(e => e.name)); let name = label; for (let n = 2; has.has(name); n++) name = label + ' ' + n; return name; };
  const fresh = (tl: Tool): Thing => {
    const base = { key: '~new', room: '', x: 0, y: 0, turn: false, name: '', level: '' as const, tone: 'none' as const, label: '', store: false };
    if (tl.kind === 'equip') { const { shape, sub } = shapeOfTool(tl.shape); return { ...base, kind: 'equip', w: 1, h: 1, shape, sub, facing: 'S', sprite: tl.shape.sprite, name: tl.shape.label }; }
    if (tl.kind === 'item') { const d = FURN[tl.item]; return { ...base, kind: 'item', w: tl.turn ? d.h : d.w, h: tl.turn ? d.w : d.h, turn: tl.turn, shape: ITEM_SHAPE[tl.item], sub: tl.item, facing: (tl.turn ? 'E' : 'S') as Edge, sprite: tl.item }; }
    return { ...base, kind: 'item', w: 1, h: 1, shape: 'shelving', sub: '', facing: 'S', sprite: '' };
  };

  // 도구를 들고 있을 때 포인터 자리의 미리보기.
  const hoverTool = (cx: number, cy: number) => {
    if (!tool) return;
    const g = toGrid(cx, cy);
    if (tool.kind === 'room') { const [rw, rh] = KINDS[tool.room].size, x = Math.round(g.gx - rw / 2), y = Math.round(g.gy - rh / 2); setGRoom({ id: null, kind: tool.room, x, y, w: rw, h: rh, ok: !clash({ x, y, w: rw, h: rh }), grip: false }); return; }
    const th = fresh(tool); setGThing({ th, ...aim(th, g.gx, g.gy), fresh: true });
  };
  const placeTool = async (cx: number, cy: number) => {
    if (!tool) return;
    const g = toGrid(cx, cy);
    if (tool.kind === 'room') {
      const [rw, rh] = KINDS[tool.room].size, x = Math.round(g.gx - rw / 2), y = Math.round(g.gy - rh / 2);
      if (clash({ x, y, w: rw, h: rh })) return;
      setTool(null); setPal(null); setGRoom(null);
      const id = await run('lab.addroom', { kind: tool.room, x, y });
      if (id) { setSel({ kind: 'room', id }); setRename(id); }
      return;
    }
    const th = fresh(tool), a = aim(th, g.gx, g.gy);
    if (!a.room || !a.ok) return;
    if (tool.kind === 'equip') { setAdding({ room: a.room, x: a.x, y: a.y, sprite: tool.shape.sprite, name: freeName(tool.shape.label), cls: tool.shape.class, type: tool.shape.type, shape: th.shape, sub: th.sub }); setTool(null); setPal(null); setGThing(g2 => g2 && { ...g2, ...a }); return; }
    await run('lab.additem', { room: a.room, kind: tool.item, x: a.x, y: a.y, turn: tool.turn }, L => { L.items.push({ id: '~new' + (++count.current), room: a.room!, kind: tool.item, x: a.x, y: a.y, ...(tool.turn ? { turn: 1 } : {}) }); });
  };

  // ── 포인터: 누르고 · 끌고 · 놓기 ─────────────────────────────────────────
  const press = useRef<Press | null>(null), pointers = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef<{ d: number; z: number } | null>(null);
  const targetOf = (el: Element) => {
    const grip = el.closest('[data-grip]') as HTMLElement | null, key = (el.closest('[data-key]') as HTMLElement | null)?.dataset.key;
    const room = (el.closest('[data-room]') as HTMLElement | null)?.dataset.room || (el.hasAttribute('data-floor') ? (el.closest('[data-roomid]') as Element | null)?.getAttribute('data-roomid') || undefined : undefined);
    return { grip, key, room };
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as Element).closest('.lab-ctl')) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: geo.current.view.z }; press.current = null; setGRoom(null); setGThing(null); return; }
    const base = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, vx: geo.current.view.x, vy: geo.current.view.y };
    canvas.current!.setPointerCapture(e.pointerId);
    if (tool) { press.current = { ...base, what: 'tool' }; return; }
    if (preview) { press.current = { ...base, what: 'pan' }; return; }
    const { grip, key, room } = targetOf(e.target as Element), th = key ? scene?.things.get(key) : undefined;
    if (editing && grip) press.current = { ...base, what: 'grip', room: grip.dataset.room!, grip: grip.dataset.grip as 'w' | 'h' | 'wh' };
    else if (th && !(editing && th.key.startsWith('~'))) { const c = toScreen(scene!.rooms.get(th.room)!.r.x + th.x + th.w / 2, scene!.rooms.get(th.room)!.r.y + th.y + th.h / 2); press.current = { ...base, what: 'thing', th, dx: e.clientX - c.x, dy: e.clientY - c.y }; }
    else if (room && scene?.rooms.get(room)) { const g = toGrid(e.clientX, e.clientY), r = scene.rooms.get(room)!.r; press.current = { ...base, what: 'room', room, ox: g.gx - r.x, oy: g.gy - r.y }; }
    else press.current = { ...base, what: 'pan' };
  };
  const move = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()], d = Math.hypot(a.x - b.x, a.y - b.y), box = canvas.current!.getBoundingClientRect();
      zoomAt((a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top, clamp(pinch.current.z * d / pinch.current.d, 0.6, 7) / geo.current.view.z); return;
    }
    const pr = press.current;
    if (!pr) {
      if (tool) { hoverTool(e.clientX, e.clientY); return; }
      if (e.pointerType !== 'mouse') return;
      const { key, room } = targetOf(e.target as Element), h = key || room;
      if (h !== hover) setHover(h);
      return;
    }
    if (!pr.moved && Math.hypot(e.clientX - pr.x0, e.clientY - pr.y0) < 5) return;
    if (!pr.moved) { pr.moved = true; setHover(undefined); }
    if (editing && pr.what === 'thing') { const g = toGrid(e.clientX, e.clientY, pr.dx, pr.dy); setGThing({ th: pr.th, ...aim(pr.th, g.gx, g.gy), fresh: false }); return; }
    if (editing && pr.what === 'room') { const g = toGrid(e.clientX, e.clientY), r = scene!.rooms.get(pr.room)!.r, x = Math.round(g.gx - pr.ox), y = Math.round(g.gy - pr.oy); setGRoom({ id: pr.room, kind: r.kind, x, y, w: r.w, h: r.h, ok: !clash({ x, y, w: r.w, h: r.h }, pr.room), grip: false }); return; }
    if (editing && pr.what === 'grip') {
      const g = toGrid(e.clientX, e.clientY), room = scene!.rooms.get(pr.room)!, r = room.r, inside = room.things.filter(th => th.kind !== 'person' || !th.using);
      // 줄일 때는 안에 있는 것이 모두 들어가는 크기까지만.
      const needW = Math.max(ROOM_MIN, ...inside.map(th => th.x + th.w)), needH = Math.max(ROOM_MIN, ...inside.map(th => th.y + th.h));
      const nw = pr.grip === 'h' ? r.w : clamp(Math.round(g.gx - r.x), needW, ROOM_MAX), nh = pr.grip === 'w' ? r.h : clamp(Math.round(g.gy - r.y), needH, ROOM_MAX);
      setGRoom({ id: pr.room, kind: r.kind, x: r.x, y: r.y, w: nw, h: nh, ok: !clash({ x: r.x, y: r.y, w: nw, h: nh }, pr.room), grip: true }); return;
    }
    setView(v => ({ ...v, x: pr.vx + e.clientX - pr.x0, y: pr.vy + e.clientY - pr.y0 }));
  };
  const up = async (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) { if (pointers.current.size < 2) pinch.current = null; return; }
    const pr = press.current; press.current = null;
    if (!pr) return;
    if (!pr.moved) {
      // 눌렀다 뗀 것: 도구를 들고 있으면 놓고, 아니면 고릅니다. 보기에서 가구를 누르면 그 방을 고릅니다.
      if (pr.what === 'tool') { await placeTool(e.clientX, e.clientY); return; }
      setPal(null);
      if (pr.what === 'thing') setSel(pr.th.kind === 'item' && !editing ? { kind: 'room', id: pr.th.room } : { kind: 'thing', id: pr.th.key });
      else if (pr.what === 'room') setSel({ kind: 'room', id: pr.room });
      else if (pr.what === 'pan') setSel(null);
      return;
    }
    if (editing && pr.what === 'thing') {
      const g = gThing; setGThing(null);
      if (!g || !g.room || !g.ok) return;
      const th = pr.th, room = g.room;
      if (th.room === room && th.x === g.x && th.y === g.y) return;
      setSel({ kind: 'thing', id: th.key });
      await run('lab.place', { id: th.key, room, x: g.x, y: g.y }, L => { if (th.kind === 'equip' || th.kind === 'person') L.spots[th.key] = { room, x: g.x, y: g.y, ...(th.kind === 'person' ? { who: 1 } : {}) }; else L.items = L.items.map(it => it.id === th.key ? { ...it, room, x: g.x, y: g.y } : it); });
      return;
    }
    if (editing && (pr.what === 'room' || pr.what === 'grip')) {
      const g = gRoom; setGRoom(null);
      if (!g || !g.id || !g.ok) return;
      const r = scene!.rooms.get(g.id)!.r;
      if (r.x === g.x && r.y === g.y && r.w === g.w && r.h === g.h) return;
      setSel({ kind: 'room', id: g.id });
      await run('lab.editroom', { id: g.id, x: g.x, y: g.y, w: g.w, h: g.h }, L => { L.rooms[g.id!] = { ...L.rooms[g.id!], x: g.x, y: g.y, w: g.w, h: g.h }; });
    }
  };
  const leave = () => { if (!press.current) { setHover(undefined); if (tool) { setGRoom(null); setGThing(null); } } };

  // 휠로 확대 · 축소(포인터 자리를 중심으로).
  useEffect(() => {
    const el = canvas.current; if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const b = el.getBoundingClientRect(); zoomAt(e.clientX - b.left, e.clientY - b.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018))); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoomAt]);
  // 이 방으로 확대: 방의 바닥과 벽 높이까지 화면 가운데에 꽉 차게.
  const focusRoom = useCallback((id: string) => {
    const v = scene?.rooms.get(id); if (!v) return;
    const R = roomRect(v.r), g = geo.current; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of [[R.x, R.y], [R.x + R.w, R.y], [R.x, R.y + R.h], [R.x + R.w, R.y + R.h]]) for (const z of [0, 4.2]) {
      const [sx, sy] = g.p.P(x, y, z), wx = (sx - g.bounds.minX) * BASE * g.fit, wy = (sy - g.bounds.minY) * BASE * g.fit;
      x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); y0 = Math.min(y0, wy); y1 = Math.max(y1, wy);
    }
    const card = narrow ? 0 : 340, z2 = clamp(Math.min((vp.w - card - 80) / (x1 - x0), (vp.h - TOP - BOTTOM - (narrow ? vp.h * 0.42 : 60)) / (y1 - y0)), 1, 5);
    animateTo({ z: z2, x: (vp.w - card) / 2 - g.ox - (x0 + x1) / 2 * z2, y: (TOP + vp.h - BOTTOM - (narrow ? vp.h * 0.42 : 0)) / 2 - g.oy - (y0 + y1) / 2 * z2 });
  }, [scene, narrow, vp, TOP, BOTTOM, animateTo]);

  // 도면 초안에서 확인 카드의 한 줄을 고르면(focus) 그 방 · 물건을 강조하고 화면에 들어오게 합니다.
  const focusId = preview?.focus;
  useEffect(() => {
    if (!focusId || !scene) return;
    const th = scene.things.get(focusId), room = th ? th.room : scene.rooms.has(focusId) ? focusId : undefined;
    setSel(th ? { kind: 'thing', id: focusId } : room ? { kind: 'room', id: focusId } : null);
    if (room) focusRoom(room);
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps
  // 0.24.0 뒤 고침 5: 사용성 평가의 '가상 실험실에서 방 찾기' 과업이 고른 방을 알 수 있게 알립니다(확인할 것이 가장 많은 방이면 끝에 :top).
  useEffect(() => {
    // 장비를 바로 눌러도 알립니다('map:<장비>').
    if (sel?.kind === 'thing') { window.dispatchEvent(new CustomEvent('labbing:seen', { detail: 'map:' + sel.id })); return; }
    if (sel?.kind !== 'room' || !scene) return;
    const most = Math.max(0, ...[...scene.rooms.values()].map(r => r.issues)), r = scene.rooms.get(sel.id);
    window.dispatchEvent(new CustomEvent('labbing:seen', { detail: 'map:' + sel.id + (r && most > 0 && r.issues === most ? ':top' : '') }));
  }, [sel?.kind, sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const selThing =sel?.kind === 'thing' ? scene?.things.get(sel.id) : undefined, selRoom = sel?.kind === 'room' ? scene?.rooms.get(sel.id) : undefined;
  // 사람을 지도에서 찾습니다(사람 줄 · 대화 카드). 연구실에 있는 사람이면 그 자리를 고르고 화면을 그 방으로 맞춥니다.
  const openOnMap = (kind: 'thing' | 'room', id: string) => {
    if (showSummary) {
      pendingFocus.current = { kind, id };
      setMobileMode('map');
      return;
    }
    if (kind === 'thing') {
      const th = scene?.things.get(id); if (!th) return;
      setSel({ kind: 'thing', id }); focusRoom(th.room);
    } else if (scene?.rooms.has(id)) {
      setSel({ kind: 'room', id }); focusRoom(id);
    }
  };
  const focusRoomRef = useRef(focusRoom); focusRoomRef.current = focusRoom;
  useEffect(() => {
    if (showSummary || !pendingFocus.current || !scene) return;
    const timer = window.setTimeout(() => {
      const p2 = pendingFocus.current; if (!p2) return;
      pendingFocus.current = null;
      if (p2.kind === 'thing') { const th = scene.things.get(p2.id); if (th) { setSel({ kind: 'thing', id: p2.id }); focusRoomRef.current(th.room); } }
      else if (scene.rooms.has(p2.id)) { setSel({ kind: 'room', id: p2.id }); focusRoomRef.current(p2.id); }
    }, 140);
    return () => window.clearTimeout(timer);
  }, [showSummary, scene]);
  const locate = (id: string) => {
    const th = scene?.things.get(id);
    if (!th) return false;
    openOnMap('thing', id);
    return true;
  };
  const find = useRef(locate); find.current = locate;
  useEffect(() => {
    const take = () => { const id = want2.take(); if (id === null) return; window.setTimeout(() => { if (!id || !find.current(id)) window.dispatchEvent(new Event('labbing:people')); }, 60); };
    take(); window.addEventListener('labbing:locate', take);
    return () => window.removeEventListener('labbing:locate', take);
  }, []);
  const undo = () => { if (layout?.undo && !busy) { setSel(null); void run('lab.undo', {}); } };
  const turnItem = (th: Thing) => run('lab.place', { id: th.key, room: th.room, x: th.x, y: th.y, turn: !th.turn });
  const dropItem = (th: Thing) => { setSel(null); return run('lab.dropitem', { id: th.key }, L => { L.items = L.items.filter(it => it.id !== th.key); }); };
  const startEdit = () => { before.current = mode; setMobileMode('map'); setEditing(true); setSel(null); setModeState('plan'); };
  const stopEdit = () => { setEditing(false); setTool(null); setPal(null); setGRoom(null); setGThing(null); setAdding(null); setRename(''); setPlanOpen(false); setPreview(null); setModeState(before.current); };

  // 도면 초안이 처음 생기거나 방 구성이 바뀌면, 그리고 도면 카드가 열리고 닫히면 판을 다시 맞춥니다(카드 자리 RIGHT를 비운 채).
  const previewKey = preview ? Object.keys(preview.rooms).sort().join(',') + '|' + (preview.halls?.length || 0) : '';
  useEffect(() => { if (sized.current) animateTo(home()); }, [previewKey, planOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // 메신저에 던진 도면('배치 초안 만들기')이나 판에 끌어 놓은 파일이 오면 편집을 켜고 도면 카드를 엽니다.
  // 파일은 planbus에 맡겨 두고, 카드(FloorplanFlow)가 열리면서 takePending으로 받습니다(이미 열려 있으면 카드가 이벤트로 바로 받습니다).
  const openPlan = useRef(() => {}); openPlan.current = () => { if (!editing) startEdit(); setPal(null); setTool(null); setSel(null); setAdding(null); setPlanOpen(true); };
  useEffect(() => {
    if (!FloorplanFlow || !canEdit) return;
    const take = () => { if (hasPending()) openPlan.current(); };
    take();
    window.addEventListener('labbing:plan', take);
    return () => window.removeEventListener('labbing:plan', take);
  }, [canEdit]);
  const dragOver = (e: React.DragEvent) => { if (editing && FloorplanFlow && e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
  const drop = (e: React.DragEvent) => {
    const f = e.dataTransfer.files?.[0];
    if (!editing || !FloorplanFlow || !f) return;
    e.preventDefault();
    if (isPlanFile(f)) { queuePlan(f); openPlan.current(); }
  };

  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName || '');
      if (e.key === 'Escape') { if (adding) { setAdding(null); setGThing(null); } else if (tool) { setTool(null); setGRoom(null); setGThing(null); } else if (pal) setPal(null); else setSel(null); return; }
      if (!editing || typing) return;
      if ((e.key === 'r' || e.key === 'R' || e.key === 'ㄱ') && !e.metaKey && !e.ctrlKey) {
        if (tool?.kind === 'item') { setTool({ ...tool, turn: !tool.turn }); setGThing(null); }
        else if (selThing && (selThing.kind === 'item' || selThing.kind === 'cab')) void turnItem(selThing);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selThing && (selThing.kind === 'item' || selThing.kind === 'cab')) { e.preventDefault(); void dropItem(selThing); }
      if (e.key === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); undo(); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  if (!scene || !layout) return <section className="lab"><div className="lab-head"><h1>연구실</h1></div><p className="sub">연구실 배치를 불러오지 못했어요. 새로 고쳐 주세요.</p></section>;

  const moving = gRoom?.id && !gRoom.grip ? { id: gRoom.id, dx: gRoom.x - scene.rooms.get(gRoom.id)!.r.x, dy: gRoom.y - scene.rooms.get(gRoom.id)!.r.y } : undefined;
  const gCell = gThing?.room ? scene.rooms.get(gThing.room) : undefined;
  // 끌고 있는 사람이 놓일 자리: 책상 칸이면 그 책상의 의자, 아니면 칸 가운데.
  const ghostPerson = gThing && gThing.th.kind === 'person' && gCell ? (() => {
    const desk = layout.items.find(it => it.room === gCell.id && FURN[it.kind]?.seat && (() => { const [dw, dh] = spanOf(it) as [number, number]; return gThing.x >= it.x && gThing.x < it.x + dw && gThing.y >= it.y && gThing.y < it.y + dh; })());
    const r = gCell.r;
    if (desk) { const [dw, dh] = spanOf(desk) as [number, number]; return { sprite: gThing.th.sprite, ok: gThing.ok, seated: true, ...(desk.turn ? { x: r.x + desk.x + dw + 0.34, y: r.y + desk.y + dh / 2 } : { x: r.x + desk.x + dw / 2, y: r.y + desk.y + dh + 0.34 }) }; }
    return { sprite: gThing.th.sprite, ok: gThing.ok, seated: false, x: r.x + gThing.x + 0.5, y: r.y + gThing.y + 0.55 };
  })() : undefined;
  const hint = !editing || adding ? '' : tool?.kind === 'room' ? '놓을 자리를 누르세요 · 다른 방과 벽을 맞대도 돼요 · Esc로 취소' : tool?.kind === 'equip' ? '방 안의 빈칸을 누르세요 · Esc로 취소' : tool?.kind === 'item' ? '방 안의 빈칸을 누르세요 · R로 돌리기 · Esc로 그만'
    : gThing && !gThing.fresh ? '파랗게 표시된 칸에 놓여요' : sel ? '' : mode === 'iso' ? '끌어 옮길 수 있어요 · 평면으로 보면 더 쉬워요' : '방 · 장비 · 사람을 끌어 옮길 수 있어요';
  const toggle = (l: Layer) => setLayers(s => { const n = new Set(s); if (n.has(l)) n.delete(l); else n.add(l); return n; });
  const tip = hover && !press.current ? hover : undefined;

  return (
    <section className={'lab' + (editing ? ' is-editing' : '')}>
      <div className="lab-head">
        <h1>연구실</h1>
        {phone && !editing && (
          <div className="lab-seg lab-mseg" role="group" aria-label="연구실 보기 전환">
            <button type="button" aria-pressed={mobileMode === 'summary'} onClick={() => setMobileMode('summary')}>한눈에 보기</button>
            <button type="button" aria-pressed={mobileMode === 'map'} onClick={() => setMobileMode('map')}>가상 실험실 지도</button>
          </div>
        )}
        {!editing && !showSummary && (
          <div className="lab-kpis" aria-label="지금 연구실">
            <Kpi n={scene.present} of={scene.total.people} label="연구실에 있는 사람" />
            <Kpi n={scene.busy} of={scene.total.equip} label="사용 중 장비" />
            <Kpi n={scene.issues} label="확인할 것" hot={scene.issues > 0} />
            <Kpi n={scene.reservations} label="오늘 예약" />
            <Kpi n={scene.bots} label="알리는 Bot" />
          </div>
        )}
        {editing && <p className="lab-editing">편집 중 · 바꾼 것은 바로 저장돼요</p>}
      </div>
      {!editing && act && <PeopleStrip w={w} act={act} locate={locate} />}
      {showSummary ? (
        <MobileSummary w={w} scene={scene} rooms={rooms} openRoom={id => openOnMap('room', id)} openThing={id => openOnMap('thing', id)} openMap={() => setMobileMode('map')} talk={talk} />
      ) : (
      <div className={'lab-stage' + (tool ? ' has-tool' : '') + (gThing && !gThing.fresh ? ' is-dragging' : '') + (preview ? ' is-preview' : '')} ref={stage} data-view={t === 1 ? 'iso' : t === 0 ? 'plan' : 'moving'}>
        <div className="lab-canvas" ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={leave} onDragOver={dragOver} onDrop={drop}
          onDoubleClick={e => { if (editing || (e.target as Element).closest('.lab-ctl, .lab-pin')) return; const r = canvas.current!.getBoundingClientRect(); setGlide(true); zoomAt(e.clientX - r.left, e.clientY - r.top, 1.6); window.setTimeout(() => setGlide(false), 480); }}>
          <div className={'lab-world' + (glide ? ' glide' : '')} style={{ width: worldW, height: worldH, transform: `translate(${ox + view.x}px, ${oy + view.y}px) scale(${k})` }}>
            <BoardSvg scene={scene} p={p} bounds={bounds} layers={layers} editing={editing} sel={sel?.id} hover={tip} dim={gThing && !gThing.fresh ? gThing.th.key : undefined} moving={moving} changed={changed} />
            {(gRoom && (!gRoom.id || gRoom.grip) || gThing) && <GhostSvg p={p} bounds={bounds}
              room={gRoom && (!gRoom.id || gRoom.grip) ? { ...gRoom, fresh: !gRoom.id } : moving && gRoom && !gRoom.ok ? { ...gRoom, fresh: false } : undefined}
              cell={gThing && gCell ? { x: gCell.r.x + gThing.x, y: gCell.r.y + gThing.y, w: gThing.th.w, h: gThing.th.h, ok: gThing.ok } : undefined}
              thing={gThing && gCell && gThing.th.kind !== 'person' ? { th: gThing.th, x: gCell.r.x + gThing.x, y: gCell.r.y + gThing.y, w: gThing.th.w, h: gThing.th.h, ok: gThing.ok } : undefined} />}
            <Pins scene={scene} p={p} bounds={bounds} k={k} layers={editing ? new Set(LAYERS.map(l => l[0])) : layers} editing={editing} sel={sel?.id} hover={tip}
              dim={gThing && !gThing.fresh ? gThing.th.key : undefined} moving={moving} ghost={ghostPerson}
              grips={editing && selRoom && !gThing ? (() => { const r = gRoom?.id === selRoom.id ? gRoom : selRoom.r; return { id: selRoom.id, x: r.x, y: r.y, w: r.w, h: r.h }; })() : undefined} />
          </div>
          {!rooms.length && !gRoom && <p className="lab-empty">아직 방이 없어요{canEdit ? (editing ? ' · 방 추가로 놓아 보세요' : ' · 편집으로 방을 놓을 수 있어요') : ''}</p>}
        </div>

        <div className="lab-ctl lab-tools">
          <div className="lab-seg" role="group" aria-label="보기">
            <button type="button" aria-pressed={mode === 'iso'} onClick={() => setMode('iso')}>등각</button>
            <button type="button" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>평면</button>
          </div>
          {!editing && <div className="lab-chips" role="group" aria-label="보기 필터">{LAYERS.map(([id, label]) => <button key={id} type="button" className={layers.has(id) ? 'on' : ''} aria-pressed={layers.has(id)} onClick={() => toggle(id)}>{label}</button>)}</div>}
          {canEdit && !editing && <button type="button" className="primary sm lab-edit" onClick={startEdit}>편집</button>}
        </div>

        <div className="lab-ctl lab-zoom">
          <button type="button" aria-label="확대" onClick={() => { setGlide(true); zoomAt(vp.w / 2, (TOP + vp.h - BOTTOM) / 2, 1.4); window.setTimeout(() => setGlide(false), 480); }}>+</button>
          <button type="button" aria-label="축소" onClick={() => { setGlide(true); zoomAt(vp.w / 2, (TOP + vp.h - BOTTOM) / 2, 1 / 1.4); window.setTimeout(() => setGlide(false), 480); }}>−</button>
          <button type="button" aria-label="맞춤" title="화면 맞춤" onClick={() => animateTo(home())}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg></button>
        </div>
        {!editing && !narrow && <Legend />}

        {(selThing || selRoom) && !adding && !planOpen && <div className="lab-ctl lab-cardwrap"><Card w={w} scene={scene} thing={selThing} room={selRoom} editing={editing} talk={talk} run={run} busy={busy} rename={rename} setRename={setRename} close={() => setSel(null)} turnItem={turnItem} dropItem={dropItem} setSel={setSel} focus={focusRoom} /></div>}

        {adding && (
          <div className="lab-ctl lab-cardwrap">
            <form className="lab-card is-form" onSubmit={async e => { e.preventDefault(); const a = adding; if (!a.name.trim()) return; const id = await run('lab.addequip', { room: a.room, x: a.x, y: a.y, sprite: a.sprite, name: a.name.trim(), ...(a.type === 'equipment' ? { class: a.cls } : {}) }); setGThing(null); if (id) { setAdding(null); setSel({ kind: 'thing', id }); } }}>
              <div className="lc-top"><span className="lc-art"><MiniShape shape={adding.shape} sub={adding.sub} size={48} /></span><div><small>{scene.rooms.get(adding.room)?.name}에 들여요</small><b>새 기기</b></div></div>
              <label>이름<input value={adding.name} onChange={e => setAdding({ ...adding, name: e.target.value })} autoFocus onFocus={e => e.currentTarget.select()} maxLength={60} /></label>
              {adding.type === 'equipment' && <label>분류<select value={adding.cls} onChange={e => setAdding({ ...adding, cls: e.target.value })}>{(CLASSES.equipment as string[]).map(c => <option key={c}>{c}</option>)}</select></label>}
              <p className="lc-note">들이면 이 기기를 맡는 장비 Bot도 함께 생겨요.</p>
              <div className="lc-row"><button type="button" className="ghost sm" onClick={() => { setAdding(null); setGThing(null); }}>취소</button><button type="submit" className="primary sm" disabled={busy || !adding.name.trim()}>들이기</button></div>
            </form>
          </div>
        )}

        {editing && planOpen && FloorplanFlow && act && <div className="lab-ctl lab-cardwrap is-plan"><Suspense fallback={<div className="lab-card"><p className="lc-note">도면 올리기를 여는 중…</p></div>}><FloorplanFlow w={w} act={act} onPreview={setPreview} onClose={() => { setPlanOpen(false); setPreview(null); }} /></Suspense></div>}
        {preview && <p className="lab-ctl lab-previewnote">초안 미리보기 · 달라지는 방과 물건을 파랗게 표시했어요</p>}

        {editing && pal && <Palette kind={pal} tool={tool} close={() => setPal(null)} pick={tl => { setTool(tl); setSel(null); setGRoom(null); setGThing(null); if (tl.kind !== 'item') setPal(null); }} />}
        {editing && <Toolbar open={pal} setOpen={kd => { setPal(kd); setTool(null); setGRoom(null); setGThing(null); setAdding(null); if (kd) { setSel(null); setRename(''); setPlanOpen(false); } }} undo={layout.undo} last={layout.last} onUndo={undo} onDone={stopEdit} hint={hint}
          plan={!!FloorplanFlow} onPlan={() => { setPlanOpen(o => !o); setPal(null); setTool(null); setSel(null); setPreview(null); }} />}
      </div>
      )}
    </section>
  );
}

// 좁은 화면(휴대전화)용 한눈에 보기: 지도 확대 없이 지금 연구실 핵심 상태 · 확인할 것 · 방별 현황을 먼저 보여 줍니다.
function MobileSummary({ w, scene, rooms, openRoom, openThing, openMap, talk }: {
  w: Workspace; scene: ReturnType<typeof buildScene>; rooms: ReturnType<typeof buildScene>['rooms'] extends Map<string, infer R> ? R[] : never;
  openRoom: (id: string) => void; openThing: (id: string) => void; openMap: () => void; talk: (id: string) => void;
}) {
  const [more, setMore] = useState(false), [allRooms, setAllRooms] = useState(false);
  const issues = useMemo(() => w.issues.filter(i => !i.handled).sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high')), [w.issues]);
  const wait = useMemo(() => waitingFor(w).length, [w]);
  const noteTodo = w.notebook?.todo || 0;
  const sortedRooms = useMemo(() => [...rooms].sort((a, b) => b.issues - a.issues || b.people - a.people), [rooms]);
  const shownRooms = allRooms ? sortedRooms : sortedRooms.slice(0, 6);
  const goIssue = (i: Issue) => {
    const id = i.nodes[0];
    if (id && scene.things.has(id)) { openThing(id); return; }
    if (id && scene.rooms.has(id)) { openRoom(id); return; }
    if (id) { talk(id); return; }
    window.dispatchEvent(new CustomEvent('labbing:room', { detail: 'check' }));
  };
  const shown = more ? issues.slice(0, 12) : issues.slice(0, 4);
  return (
    <div className="lab-msum" aria-label="연구실 한눈에 보기">
      <div className="lab-msum-grid">
        <button type="button" className="lab-msum-tile" onClick={openMap}>
          <b>{scene.present}<small>/ {scene.total.people}</small></b>
          <span>출근 인원</span>
        </button>
        <button type="button" className={'lab-msum-tile' + (scene.issues > 0 ? ' is-hot' : '')} onClick={() => setMore(true)}>
          <b>{scene.issues}</b>
          <span>확인할 것</span>
        </button>
        <button type="button" className={'lab-msum-tile' + (wait > 0 ? ' is-accent' : '')} onClick={() => nav.approve()}>
          <b>{wait}</b>
          <span>승인 대기</span>
        </button>
        <button type="button" className="lab-msum-tile" onClick={() => nav.note(undefined, 'todo')}>
          <b>{noteTodo}</b>
          <span>확인할 실험노트</span>
        </button>
      </div>

      <section className="lab-msum-sec">
        <div className="lab-msum-h"><h2>지금 먼저 볼 일</h2><span>{issues.length}건</span></div>
        {issues.length ? (
          <ul className="lab-msum-list">
            {shown.map(i => (
              <li key={i.id}>
                <button type="button" onClick={() => goIssue(i)}>
                  <span className={'dot ' + i.severity} />
                  <span className="lab-msum-txt"><b>{i.title}</b><small>{i.detail}</small></span>
                  <span className="lab-msum-go">보기</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="lab-msum-empty">지금 급하게 확인할 문제가 없어요.</p>}
        {issues.length > 4 && <button type="button" className="link lab-msum-more" onClick={() => setMore(v => !v)}>{more ? '줄여 보기' : '전체 ' + issues.length + '건 보기'}</button>}
      </section>

      <section className="lab-msum-sec">
        <div className="lab-msum-h"><h2>방별 현황</h2><span>{rooms.length}개 방</span></div>
        <div className="lab-msum-rooms">
          {shownRooms.map(r => (
            <button key={r.id} type="button" className={'lab-msum-room' + (r.issues > 0 ? ' is-warn' : '')} onClick={() => openRoom(r.id)}>
              <div className="lab-msum-rtop"><b>{r.name}</b><em className={r.issues > 0 ? 'warn' : 'ok'}>{r.issues > 0 ? '확인 ' + r.issues : '정상'}</em></div>
              <small>사람 {r.people} · 장비 {r.equip}</small>
            </button>
          ))}
        </div>
        {sortedRooms.length > 6 && <button type="button" className="link lab-msum-more" onClick={() => setAllRooms(v => !v)}>{allRooms ? '줄여 보기' : '전체 ' + sortedRooms.length + '개 방 보기'}</button>}
      </section>

      <div className="lab-msum-quick">
        <button type="button" className="ghost sm" onClick={() => nav.usage({ months: 3 })}>시약 보고서</button>
        <button type="button" className="ghost sm" onClick={() => nav.schedule()}>일정 보기</button>
        <button type="button" className="primary sm" onClick={openMap}>가상 실험실 지도 열기</button>
      </div>
    </div>
  );
}

function Kpi({ n, of, label, hot }: { n: number; of?: number; label: string; hot?: boolean }) {
  return <div className={'lab-kpi' + (hot ? ' hot' : '')}><b>{n}{of !== undefined && <small>/ {of}</small>}</b><span>{label}</span></div>;
}

// 범례: 상태 표시등의 색과 방 종류의 바닥 색. 넓은 화면에서만, 접어 둘 수 있습니다.
function Legend() {
  const [open, setOpen] = useState(() => remember('labbing.legend') === '1');
  const tones: [string, string][] = [['ok', '정상'], ['busy', '사용 중'], ['warn', '교정 임박 · 부족'], ['bad', '교정 만료 · 지남']];
  const kinds = Object.entries(KINDS);
  return (
    <div className={'lab-ctl lab-legend' + (open ? ' open' : '')}>
      <button type="button" className="lg-h" aria-expanded={open} onClick={() => { setOpen(!open); remember('labbing.legend', open ? '0' : '1'); }}>범례<span aria-hidden="true">{open ? '−' : '+'}</span></button>
      {open && <div className="lg-b">
        <div className="lg-row">{tones.map(([k2, l]) => <span key={k2}><i className={'lg-lamp t-' + k2} />{l}</span>)}</div>
        <div className="lg-row">{kinds.map(([k2, d]) => <span key={k2}><i className={'lg-floor k-' + k2} />{d.label}</span>)}</div>
        <div className="lg-row"><span><i className="lg-floor hatch" />BSL-2</span><span><i className="lg-floor restrict" />교육 받아야 출입</span><span><i className="lg-bot" />알리는 Bot</span></div>
      </div>}
    </div>
  );
}

