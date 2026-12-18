// 판 위에 떠 있는 표식(HTML)입니다(0.17.0): 방 이름표, 사람 얼굴, Bot 핀(알릴 것이 있는 물건 위), 사용 중 말풍선, 고른 · 마우스를 올린 것의 이름, 편집 손잡이.
// 확대해도 글자 크기가 그대로이도록 배율의 반대로 줄여 그리고(--k), 우선순위가 높은 것부터 겹치지 않게 놓습니다(겹치면 짧은 모양, 그래도 겹치면 뺍니다).
// 누르기 · 끌기는 판(Lab.tsx)이 받습니다. 표식에는 무엇인지만 적어 둡니다(data-key: 물건 · 사람, data-room: 방).
import type { CSSProperties, ReactNode } from 'react';
import { BotFace, ownFace, spriteSrc } from '../sprites';
import { BASE, U, type Projector } from './iso';
import { topAt } from './shapes';
import { BOT_LIFT, pinZ, rectOf, visibleThing, type Bounds } from './Board';
import type { Layer, Scene, Thing } from './scene';

type Box = { l: number; t: number; r: number; b: number };
type Spec = { key: string; x: number; y: number; prio: number; full: Box; mini?: Box; always?: boolean; node: (mini: boolean) => ReactNode };
const tw = (s: string, fs: number) => { let w = 0; for (const ch of s) w += ch.charCodeAt(0) > 0x2e80 ? fs * 1.02 : ch === ' ' ? fs * 0.3 : fs * 0.6; return w; };
const hit = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const shift = (b: Box, x: number, y: number): Box => ({ l: b.l + x, t: b.t + y, r: b.r + x, b: b.b + y });
// Bot 얼굴: 장비 Bot · 서버 Bot · 시약 Bot · 점검 Bot(맡은 Bot이 따로 없는 물건)
const BOT_NAME: Record<string, string> = { equip: '장비 Bot', server: '서버 Bot', stock: '시약 Bot', check: '점검 Bot' };
const short = (th: Thing) => th.kind === 'cab' ? (th.lots!.bad ? '지남 ' + th.lots!.bad : '') + (th.lots!.bad && (th.lots!.low || th.lots!.soon) ? ' · ' : '') + [th.lots!.soon ? '임박 ' + th.lots!.soon : '', th.lots!.low ? '부족 ' + th.lots!.low : ''].filter(Boolean).join(' · ') : th.badge && th.label.startsWith('데이터 서버') ? '데이터 서버 ' + th.badge : th.label;

type Props = {
  scene: Scene; p: Projector; bounds: Bounds; k: number; layers: Set<Layer>; editing: boolean;
  sel?: string; hover?: string; dim?: string;
  moving?: { id: string; dx: number; dy: number };
  grips?: { id: string; x: number; y: number; w: number; h: number };
  ghost?: { sprite: string; x: number; y: number; ok: boolean; seated: boolean };   // 끌고 있는 사람이 놓일 자리(칸, 건물 좌표)
};

export function Pins({ scene, p, bounds, k, layers, editing, sel, hover, dim, moving, grips, ghost }: Props) {
  // 단위 좌표(x, y, 높이 z) → 판 px.
  const W = (x: number, y: number, z = 0): [number, number] => { const [sx, sy] = p.P(x, y, z); return [(sx - bounds.minX) * BASE, (sy - bounds.minY) * BASE]; };
  const offOf = (room: string) => moving?.id === room ? [moving.dx * U, moving.dy * U] : [0, 0];
  const specs: Spec[] = [];

  // 방 이름표: 바닥의 앞 왼쪽 모서리가 기본이고, 거기가 다른 이름표나 사람 얼굴과 겹치면 앞 변을 따라 오른쪽으로 → 왼쪽 변을 따라 뒤로 자리를 찾습니다.
  // 다른 표식보다 먼저 자리를 잡고, 어디에도 안 들어가면 이름만 남긴 짧은 이름표로 앞 왼쪽 모서리에 둡니다(얼굴보다 위에 그립니다).
  const faces: Box[] = [];
  if (layers.has('people')) for (const th of scene.things.values()) if (th.kind === 'person' && th.pos && dim !== th.key) {
    const o = offOf(th.room), [x, y] = W(th.pos.x * U + o[0], th.pos.y * U + o[1], pinZ(th));
    faces.push({ l: x * k - 15, t: y * k - 30, r: x * k + 15, b: y * k + 2 });
  }
  const tags: ReactNode[] = [], placed: Box[] = [];
  for (const v of [...scene.rooms.values()].sort((a, b) => (b.id === sel ? 1 : 0) - (a.id === sel ? 1 : 0) || b.issues - a.issues || b.r.w * b.r.h - a.r.w * a.r.h)) {
    const o = offOf(v.id), fullW = 20 + (v.code ? tw(v.code, 10.5) + 9 : 0) + tw(v.name, 12.5) + (v.issues ? 24 : 0) + (v.badge ? tw(v.badge, 10) + 14 : 0), miniW = 16 + tw(v.name, 12) + (v.issues ? 22 : 0);
    const spots: [number, number][] = [[0.2, v.r.h - 0.3]];
    for (let i = 1; i < v.r.w - 1; i++) spots.push([0.2 + i, v.r.h - 0.3]);
    for (let j = 1; j < v.r.h - 0.5; j++) spots.push([0.2, v.r.h - 0.3 - j]);
    const at = ([gx, gy]: [number, number]) => { const [x, y] = W((v.r.x + gx) * U + o[0], (v.r.y + gy) * U + o[1]); return { x, y }; };
    const boxOf = (s: { x: number; y: number }, w0: number, h0: number): Box => ({ l: s.x * k - 2, t: s.y * k - h0 / 2 - 2, r: s.x * k + w0 + 2, b: s.y * k + h0 / 2 + 2 });
    const free = (b: Box) => !placed.some(o2 => hit(o2, b)) && !faces.some(f => hit(f, b));
    let mini = false, spot = spots.map(at).find(s => free(boxOf(s, fullW, 26)));
    if (!spot && sel !== v.id && hover !== v.id) { mini = true; spot = spots.map(at).find(s => free(boxOf(s, miniW, 22))); }
    if (!spot) { spot = at(spots[0]); mini = sel !== v.id && hover !== v.id; }
    const { x, y } = spot;
    placed.push(boxOf(spot, mini ? miniW : fullW, mini ? 22 : 26));
    tags.push(
      <button key={'r-' + v.id} type="button" className={'lab-pin a-l lab-roomtag' + (mini ? ' is-mini' : '') + (sel === v.id ? ' on' : '')} data-room={v.id} style={{ left: x, top: y }} tabIndex={-1}>
        {!mini && v.code && <b>{v.code}</b>}<span>{v.name}</span>{!mini && v.badge && <i className={'lab-badge' + (v.badge === '제한' ? ' bad' : ' warn')}>{v.badge}</i>}{v.issues > 0 && <em aria-label={'확인할 것 ' + v.issues}>{v.issues}</em>}
      </button>
    );
  }

  for (const th of scene.things.values()) {
    const v = scene.rooms.get(th.room)!, o = offOf(th.room), forced = sel === th.key || hover === th.key;
    // 사람: 얼굴 핀. 늘 보이고(작아서 겹쳐도 둡니다), 고르거나 마우스를 올리면 이름이 옆에 붙습니다.
    if (th.kind === 'person') {
      if (!layers.has('people') || !th.pos || dim === th.key) continue;
      const [x, y] = W(th.pos.x * U + o[0], th.pos.y * U + o[1], pinZ(th)), sub = th.doing ? '장비 사용 중' : '';
      const w = Math.max(tw(th.name, 12), sub ? tw(sub, 10.5) : 0) + 16;
      specs.push({ key: 'p-' + th.key, x, y, prio: forced ? 200 : 85, always: true, full: { l: -13, t: -27, r: forced ? 19 + w : 13, b: 0 }, mini: { l: -13, t: -27, r: 13, b: 0 },
        node: m => (
          <button type="button" className={'lab-pin a-b lab-person' + (th.using ? ' busy' : '') + (forced ? ' on' : '')} data-key={th.key} style={{ left: x, top: y }} aria-label={th.name + (th.doing ? ' · ' + th.doing : '')} tabIndex={-1}>
            <span className="face"><img className={ownFace(th.sprite)} src={spriteSrc(th.sprite)} alt="" draggable={false} /></span>
            {!m && forced && <span className="lab-side"><b>{th.name}</b>{sub ? <small>{sub}</small> : th.label ? <small>{th.label}</small> : null}</span>}
          </button>
        ) });
      continue;
    }
    if (!editing && !visibleThing(th, layers) && th.kind !== 'cab') continue;
    const R = rectOf(v.r, th), cx = R.x + R.w / 2 + o[0], cy = R.y + R.h / 2 + o[1], top = topAt(th.shape, th.sub);
    // Bot 핀: 알릴 것이 있는 물건 위에 그것을 맡은 Bot이 떠서 짧게 말합니다(교정 만료 · 부족 3 …). 알림이라 겹치면 얼굴만이라도 늘 남깁니다.
    if (th.bot && layers.has('bots') && !editing) {
      const [x, y] = W(cx + 0.9, cy - 0.9, top + BOT_LIFT), say = short(th), w = tw(say, 11.5) + 18;
      specs.push({ key: 'b-' + th.key, x, y, prio: forced ? 190 : th.tone === 'bad' ? 96 : 90, always: true, full: { l: -15, t: -15, r: 19 + w, b: 15 }, mini: { l: -15, t: -15, r: 15, b: 15 },
        node: m => (
          <button type="button" className={'lab-pin a-c lab-bot t-' + th.tone + (forced ? ' on' : '')} data-key={th.key} style={{ left: x, top: y }} aria-label={BOT_NAME[th.bot!] + ' · ' + th.name + ' · ' + th.label} tabIndex={-1}>
            <span className="holo"><BotFace bot={th.bot!} id={th.talk} size={22} /></span>{!m && <span className="lab-side small">{say}</span>}
          </button>
        ) });
      continue;
    }
    // 사용 중 말풍선(예약): 오늘 누가 쓰는 장비 위.
    const busy = th.kind === 'equip' && th.user && layers.has('bookings') && !editing;
    if (!busy && !forced) continue;
    const [x, y] = W(cx, cy, top + 0.4), l1 = th.name, l2 = busy && !forced ? th.user! : th.label || (th.user ? '사용 중 · ' + th.user : '');
    const w = Math.max(tw(l1, 11.5), l2 ? tw(l2, 10.5) : 0) + 26, h = l2 ? 36 : 22;
    specs.push({ key: 't-' + th.key, x, y, prio: forced ? 210 : 60, full: { l: -w / 2, t: -h - 6, r: w / 2, b: 0 },
      node: () => (
        <button type="button" className={'lab-pin a-b lab-tag t-' + (busy ? 'busy' : th.tone) + (forced ? ' on' : '')} data-key={th.key} style={{ left: x, top: y }} tabIndex={-1}>
          <span className="l1">{th.tone !== 'none' && <i className="dot" />}{l1}</span>{l2 && <span className="l2">{busy && !forced ? '사용 중 · ' + l2 : l2}</span>}
        </button>
      ) });
  }

  // 우선순위가 높은 것부터 겹치지 않게 놓습니다. 문서 순서는 키 순서로 고정하고(누르는 사이에 요소가 옮겨지지 않게) 쌓임은 z-index로 정합니다.
  specs.sort((a, b) => b.prio - a.prio);
  const out: { key: string; z: number; node: ReactNode }[] = [], taken: Box[] = [...placed];
  for (const s of specs) {
    const sx = s.x * k, sy = s.y * k, full = shift(s.full, sx, sy);
    if (s.prio >= 190 || !taken.some(b => hit(b, full))) { taken.push(full); out.push({ key: s.key, z: Math.round(s.prio), node: s.node(false) }); continue; }
    if (s.mini) { const mini = shift(s.mini, sx, sy); if (s.always || !taken.some(b => hit(b, mini))) { taken.push(mini); out.push({ key: s.key, z: Math.round(s.prio), node: s.node(true) }); } }
  }
  out.sort((a, b) => (a.key < b.key ? -1 : 1));

  const grip = grips && (() => {
    const r = grips, list: [string, number, number][] = [['w', r.x + r.w, r.y + r.h / 2], ['h', r.x + r.w / 2, r.y + r.h], ['wh', r.x + r.w, r.y + r.h]];
    return list.map(([g, gx, gy]) => { const [x, y] = W(gx * U, gy * U); return <span key={'g-' + g} className={'lab-pin a-c lab-grip is-' + g} data-grip={g} data-room={r.id} style={{ left: x, top: y }} role="slider" aria-label="방 크기" aria-valuenow={g === 'h' ? r.h : r.w} />; });
  })();
  const ghostPin = ghost && (() => { const [x, y] = W(ghost.x * U, ghost.y * U, ghost.seated ? 2.1 : 2.6); return <span className={'lab-pin a-b lab-person lab-ghostpin' + (ghost.ok ? '' : ' no')} style={{ left: x, top: y }} aria-hidden="true"><span className="face"><img className={ownFace(ghost.sprite)} src={spriteSrc(ghost.sprite)} alt="" draggable={false} /></span></span>; })();

  return (
    <div className="lab-pins" style={{ '--k': k } as CSSProperties}>
      <div className="lab-pinz is-tags">{tags}</div>
      {out.map(o => <div key={o.key} className="lab-pinz" style={{ zIndex: o.z }}>{o.node}</div>)}
      <div className="lab-pinz is-top">{grip}{ghostPin}</div>
    </div>
  );
}
