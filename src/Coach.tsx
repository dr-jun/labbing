// 미션 안내: 지금 누를 곳을 화면에서 바로 가리킵니다(사용자 의견 2026-12-10 "화면 하이라이트 등 힌트 더 필요").
// - 미션마다 화면(DOM)을 보고 '다음에 누를 것' 하나를 고릅니다. 메뉴 → 찾기 칸 · 목록 · 입력 칸 → 단추 순서이고, 다른 길로 가도 그 자리에서 다시 고릅니다.
// - 금빛 고리 · 톡톡 누르는 손가락(시작 인트로의 [다음] 단추와 같은 그림) · 말풍선으로 보입니다. 누르는 것은 늘 사람입니다.
// - 쓸 말이 있는 칸에는 [대신 써 주기]가 있고, 보내기는 사람이 누릅니다.
// - '[실행]을 눌러요' · '이제 보내요'처럼 누르기만 하는 안내는 말풍선을 띄우지 않습니다. 고리와 손가락으로 충분하다는 사용자 의견(2026-12-10)입니다.
//   글은 화면 읽기 프로그램에만 읽히고, 쓸 말이 있을 때(‘…’라고 보내요 + [대신 써 주기]) · 기다리는 동안 · 다른 기록을 열었을 때(note)만 말풍선이 보입니다.
// - 미션 창을 접으면(–) 이 안내도 함께 꺼집니다(src/Usability.tsx).
import { useEffect, useRef, useState } from 'react';
import './coach.css';
import { holds, same, tr } from './i18n';

// el: 가리킬 것, step: 미션 창의 몇 번째 안내인지(0부터), fill: 대신 써 줄 말, wait: 누르지 않고 기다리는 때, dock: 대화창 테두리도 함께 밝힐 때
export type Cue = { el?: HTMLElement; tip?: string; step: number; fill?: string; wait?: boolean; dock?: boolean; note?: boolean };

const shown = (e: HTMLElement) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
const all = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].filter(e => !e.closest('.qw') && shown(e));
// 영어판에서는 화면 글이 번역되어 있으므로, 한국어 글과 그 번역 둘 다와 맞춰 봅니다(src/i18n).
const has = (e: Element, t: string) => holds(e.textContent, t);
const isText = (e: Element | null | undefined, t: string) => same(e?.textContent, t);
const phone = () => matchMedia('(max-width: 759px)').matches;

// 왼쪽 메뉴(휴대전화는 아래 탭). 이미 그 화면이면 아무것도 돌려주지 않습니다.
const menu = (name: string, step = 0): Cue | undefined => {
  const b = all('.rail-item, .mtabs button').find(x => same(x.title, name) || isText(x.querySelector('span:last-child'), name));
  return b && !b.classList.contains('on') ? { el: b, tip: '여기, ' + name + (phone() ? ' 탭을' : ' 메뉴를') + ' 눌러요', step } : undefined;
};
// 대화창에서 그 Bot의 방으로: 대화창 열기 → ← → 목록의 그 Bot. 이미 그 방이면 아무것도 돌려주지 않습니다.
const room = (name: string, step = 0): Cue | undefined => {
  if (isText(all('.dk-room-in .dk-head-main b')[0], name)) return undefined;
  if (!all('.dock .dk-head')[0]) { const b = phone() ? all('.mtabs button')[0] : all('.tb-fold')[0]; return { el: b, tip: '대화창을 열어요', step }; }
  const row = all('.rooms .room').find(x => isText(x.querySelector('.room-top b'), name));
  if (row) return { el: row, tip: name + '을 골라요', step, dock: true };
  const back = all('.dock .dk-back')[0];
  return back ? { el: back, tip: '여기가 대화창이에요. ‹를 눌러 목록을 열어요', step, dock: true } : { el: all('.rooms-find')[0], tip: name + '을 찾아요', step };
};
// 입력 칸 → 보내기 → 답 기다리기
const say = (text: string, step = 1): Cue => {
  if (all('.dk-typing')[0]) return { step: step + 1, wait: true };
  const ta = all('.dk-composer textarea')[0] as HTMLTextAreaElement | undefined, go = all('.dk-go').find(b => same(b.getAttribute('aria-label'), '보내기'));
  const v = (ta?.value || '').trim(), shown = tr(text); // 영어판에서는 영어로 대신 써 줍니다(보낼 때 src/Dock.tsx가 한국어로 되돌립니다).
  if (v.length >= shown.length - 4 && go) return { el: go, tip: '이제 보내요', step };
  return { el: all('.dk-composer')[0], tip: '‘' + text + '’라고 보내요', step, fill: v ? undefined : shown };
};

export const CUES: Record<string, () => Cue | undefined> = {
  // 미션 1 · 3 · 4: Bot의 방에서 묻습니다. Bot이 온톨로지에서 찾아 답합니다(사용자 의견 2026-12-10 "봇이 찾아 주는 느낌").
  graph: () => room('관계도 Bot') || say('TSLP 원고 Figure 2B의 41%는 어느 실험에서 나왔어?'),
  rerun: () => {
    if (all('.an-busy')[0]) return { el: all('.an-busy')[0], tip: '격리 환경에서 다시 계산하는 중이에요. 끝나면 [재현 기록 남기기]가 나타나요', step: 2, wait: true };
    const go = room('데이터 Bot'); if (go) return go;
    const saveBusy = all('.dock .an-run button.is-busy')[0]; if (saveBusy) return { el: saveBusy, tip: '재현 기록을 남기는 중이에요', step: 3, wait: true };
    const keep = all('.dock .an-run button').filter(b => isText(b, '재현 기록 남기기')).at(-1); if (keep) return { el: keep, tip: '계산이 끝났어요! [재현 기록 남기기]를 눌러요', step: 3, note: true };
    const run = all('.an-card').filter(c => has(c, 'A-0615')).map(c => [...c.querySelectorAll<HTMLElement>('button')].find(b => isText(b, '실행'))).filter(Boolean).at(-1);
    return run ? { el: run, tip: '[실행]을 눌러요', step: 2 } : say('A-0615 재현되는지 확인해 줘');
  },
  map: () => {
    const b = all('.dock .card.where button').filter(x => isText(x, '지도에서 보기')).at(-1);
    return b ? { el: b, tip: '[지도에서 보기]를 눌러요', step: 2 } : room('점검 Bot') || say('Cytek Aurora 어디 있어?');
  },
  schedule: () => room('점검 Bot') || say('R-1181이랑 R-1181-2 잰 날 Cytek Aurora 교정 기한 안이었어?'),
  diff: () => room('데이터 Bot') || say('R-1181이랑 R-1181-2 비교해 줘'),
  // 누른 단추는 답이 올 때까지 '처리 중…'으로 바뀝니다(src/BusyButton.tsx). 그동안은 앞 단계로 되돌아가지 않고 기다리게 합니다.
  order: () => {
    const rows = all('.dock .stockrow, .dock .row').filter(x => has(x, 'A04-1718')), busy = rows.map(x => x.querySelector<HTMLElement>('button.is-busy')).find(Boolean);
    if (busy) return { el: busy, tip: '주문 요청을 만드는 중이에요', step: 1, wait: true };
    const b = rows.map(x => [...x.querySelectorAll<HTMLElement>('button')].find(y => isText(y, '주문 요청 만들기'))).filter(Boolean).at(-1);
    return b ? { el: b, tip: '[주문 요청 만들기]를 눌러요', step: 1 } : room('구매 Bot') || say('Anti-CD4 재고 알려 줘', 0);
  },
  stock: () => room('구매 Bot') || say('Anti-CD4 재고 알려 줘'),
  approve: () => {
    const go = menu('승인'); if (go) return go;
    const busy = all('.ap button.is-busy')[0]; if (busy) return { el: busy, tip: '처리하는 중이에요', step: 2, wait: true };
    const rows = all('.ap:not(.is-past)'), row = rows.find(x => has(x, 'A04-1718')) || rows[0], b = row && [...row.querySelectorAll<HTMLElement>('button')].find(x => isText(x, '승인'));
    return { el: b, tip: '내용을 보고 [승인]을 눌러요', step: 2 };
  },
  // 새 Bot: 메뉴(휴대전화는 대화 목록의 +) → 새 Bot → 추천 고르기 → 만들기
  bot: () => {
    const go = all('.bot-go')[0] as HTMLButtonElement | undefined;
    if (go) {
      const rep = all('.bot-rep.on')[0], picked = (document.querySelector('#bot-name') as HTMLInputElement | null)?.value.trim();
      if (!rep || !picked) return { el: all('.bot-pick').find(x => has(x, '주간 점검 지킴이')), tip: '이 Bot을 골라요', step: 1 };
      return { el: go, tip: '설정이 채워졌어요! [Bot 만들기]를 눌러요', step: 3, note: true };
    }
    if (phone()) {
      const item = all('[role=menuitem], .menu button, .ctx button').find(x => isText(x, '새 Bot')); if (item) return { el: item, tip: '[새 Bot]을 골라요', step: 0 };
      const add = all('.rooms-add')[0]; if (add) return { el: add, tip: '+를 눌러요', step: 0 };
      const back = all('.dock .dk-back')[0]; return back ? { el: back, tip: '‹를 눌러 목록을 열어요', step: 0 } : { el: all('.mtabs button')[0], tip: '대화 탭을 눌러요', step: 0 };
    }
    const m = menu('Bot'); if (m) return m;
    const make = all('.bots-head .btn.primary')[0]; return make ? { el: make, tip: '[새 Bot]을 눌러요', step: 0 } : { el: all('.bot-back')[0], tip: '목록으로 돌아가요', step: 0 };
  },
  prep: () => {
    const reg = all('.card.c.plan button.primary').filter(b => isText(b, '계획으로 등록')).at(-1);
    return reg ? { el: reg, tip: '[계획으로 등록]을 눌러요', step: 2 } : room('준비 Bot') || say('Anti-CD4 두 Lot 비교 실험 준비해 줘');
  },
  // 미션 9의 끝: 계획을 등록한 뒤 개인 Bot에게 오늘 누가 나와 있는지 묻습니다(src/Usability.tsx의 coachKey).
  'prep:roll': () => room('개인 Bot', 3) || say('다들 출근했어?', 4)
};

// React가 관리하는 칸에 글을 넣습니다(사람이 친 것과 같은 길로 들어갑니다).
const write = (box: HTMLElement | undefined, text: string) => {
  const el = box?.matches('input, textarea') ? box as HTMLInputElement : box?.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type=file])');
  if (!el) return;
  // 이미 같은 말이 있으면 한 번 비우고 다시 씁니다(그래야 찾기가 다시 돕니다).
  for (const v of el.value === text ? ['', text] : [text]) { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }
  if (!phone()) el.focus({ preventScroll: true }); // 휴대전화에서는 자판이 올라와 화면을 가리지 않게 합니다.
};

export function Coach({ task, onStep, onCover }: { task: string; onStep: (n: number) => void; onCover: () => void }) {
  const [cue, setCue] = useState<Cue>(), ring = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), far = useRef<HTMLButtonElement>(null);
  const now = useRef<Cue | undefined>(undefined), moved = useRef(0);
  // 무엇을 가리킬지: 화면이 바뀌는 것을 0.25초마다 봅니다.
  useEffect(() => {
    const look = () => {
      const c = CUES[task]?.(), p = now.current;
      if (c?.el === p?.el && c?.tip === p?.tip && c?.step === p?.step && c?.fill === p?.fill && c?.note === p?.note) return;
      const fresh = c?.el !== p?.el; now.current = c; setCue(c); document.documentElement.toggleAttribute('data-coach-dock', !!c?.dock); if (c) onStep(c.step);
      // 새로 가리킬 것이 화면 밖이거나 미션 창에 가려 있으면, 보이는 자리로 한 번 옮깁니다.
      if (fresh && c?.el) { moved.current = 0; setTimeout(() => settle(c.el!), 260); }
    };
    const settle = (el: HTMLElement) => {
      if (now.current?.el !== el || !el.isConnected || moved.current > 2) return;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      // 가운데가 보여도 옆이 잘려 있으면(지도의 끝 방) 화면 안으로 들입니다.
      const cut = r.width < innerWidth - 16 && (r.right > innerWidth - 4 || r.left < 4);
      if (!cut && hit && (el.contains(hit) || hit.contains(el))) return;
      moved.current++;
      // 좁은 화면(태블릿)에서는 먼저 본문을 굴려 보고, 그래도 가리면 미션 창이 비켜납니다.
      if (hit?.closest('.qw.land') && !phone() && !(innerWidth < 1180 && moved.current === 1)) onCover();
      else el.scrollIntoView({ block: cut ? 'nearest' : 'center', inline: 'center', behavior: moved.current > 1 || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      setTimeout(() => settle(el), 700);
    };
    look(); const t = setInterval(look, 250);
    return () => { clearInterval(t); now.current = undefined; document.documentElement.removeAttribute('data-coach-dock'); };
  }, [task]);
  // 고리와 말풍선의 자리: 그것이 움직이면(스크롤 · 지도 밀기) 따라갑니다. 다른 창에 가려지면 숨깁니다.
  useEffect(() => {
    let f = 0;
    const place = () => {
      f = requestAnimationFrame(place);
      const el = cue?.el, a = ring.current, b = tip.current; if (!a || !b) return;
      const r = el?.isConnected ? el.getBoundingClientRect() : null, W = innerWidth, H = innerHeight;
      const hit = r && document.elementFromPoint(Math.min(W - 1, Math.max(0, r.left + r.width / 2)), Math.min(H - 1, Math.max(0, r.top + r.height / 2)));
      const ok = !!(r && r.width && r.bottom > 0 && r.top < H && hit && (el!.contains(hit) || hit.contains(el!)));
      a.classList.toggle('on', ok); b.classList.toggle('on', ok);
      // 누를 곳이 화면 위나 아래로 벗어나 있으면(직접 굴렸을 때 등) 그쪽을 알려 주는 단추를 둡니다. 누르면 그 자리로 갑니다.
      const mid = r ? r.top + r.height / 2 : 0, up = !!r && mid < 60, below = !!r && mid > H - (phone() ? 72 : 0), f2 = far.current, out = !ok && !!r && !!r.height && (up || below) && !document.querySelector('.menu-layer, .rdlg, .qs');
      if (f2) { f2.classList.toggle('on', out); if (out) { f2.dataset.at = up ? 'up' : 'down'; const t = up ? '↑ 누를 곳이 위에 있어요' : '↓ 누를 곳이 아래에 있어요'; if (f2.textContent !== t) f2.textContent = t; } }
      if (!ok || !r) return;
      const g = 4, round = Math.min(18, (parseFloat(getComputedStyle(el!).borderTopLeftRadius) || 8) + g);
      Object.assign(a.style, { transform: `translate(${r.left - g}px, ${r.top - g}px)`, width: r.width + g * 2 + 'px', height: r.height + g * 2 + 'px', borderRadius: round + 'px' });
      // 말풍선: 왼쪽 메뉴는 오른쪽에, 나머지는 아래에 두고 아래가 좁으면 위에 둡니다. 손가락이 설 자리(16px)를 비웁니다.
      const w = b.offsetWidth, h = b.offsetHeight, side = r.right < 260 && r.width < 240 && r.right + w + 40 < W, down = r.bottom + h + 34 < H;
      let x = side ? r.right + 34 : Math.min(W - w - 8, Math.max(8, r.left + r.width / 2 - w / 2)); const y = side ? r.top + r.height / 2 - h / 2 : down ? r.bottom + 26 : r.top - h - 16;
      // 미션 창과 겹치면 창 옆으로 비킵니다.
      const q = phone() ? undefined : document.querySelector('aside.qw.land')?.getBoundingClientRect();
      if (q && !side && x < q.right + 8 && x + w > q.left - 8 && y < q.bottom && y + h > q.top - 40) x = q.left > W / 2 ? Math.max(8, q.left - w - 10) : Math.min(W - w - 8, q.right + 10);
      b.dataset.at = side ? 'side' : down ? 'down' : 'up'; b.style.transform = `translate(${x}px, ${y}px)`; b.style.setProperty('--tail', Math.min(w - 18, Math.max(18, r.left + r.width / 2 - x)) + 'px');
    };
    place(); return () => cancelAnimationFrame(f);
  }, [cue]);
  return (
    <div className="coach">
      <div ref={ring} className={'coach-ring' + (cue?.wait ? ' is-wait' : '')} aria-hidden="true">{!cue?.wait && <svg className="coach-hand" viewBox="0 0 74 78"><path fill="#fff" stroke="#16306e" strokeWidth="4.5" strokeLinejoin="round" d="M24 10a6.500 6.500 0 0 1 13 0v22a5.500 5.500 0 0 1 11 0v3a5 5 0 0 1 10 0v3a5 5 0 0 1 10 0v11c0 15-8.500 25-21 25h-6c-8 0-13-3-17-9L11 49a6 6 0 0 1 9.500-7.500L24 45z" /></svg>}</div>
      <button ref={far} type="button" className="coach-far" onClick={() => cue?.el?.scrollIntoView({ block: 'center', inline: 'center' })} />
      <div ref={tip} className={'coach-tip' + (cue?.fill || cue?.note || cue?.wait ? '' : ' is-quiet')} role="status"><span>{cue?.el ? cue.tip : ''}</span>{cue?.fill && <button type="button" onClick={() => write(cue.el, cue.fill!)}>대신 써 주기</button>}</div>
    </div>
  );
}
