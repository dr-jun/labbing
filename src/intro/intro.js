// 이 파일은 scripts/import-intro.mjs가 Labbing 디자인의 승인본(h7)에서 만듭니다. 직접 고치지 않습니다.
import './intro.css';
/* 작은 시간표 엔진: 화면은 모두 render(t) 한 함수로 그립니다(같은 t면 늘 같은 그림).
   - 누르면 다음 장면(남은 움직임을 빠르게 감아 이어 줌), [건너뛰기] · Esc는 끝 화면으로
   - 장면에 hold가 있으면(H7): 장면이 다 나온 때 멈추고 [다음] 단추(.next)를 보여 줍니다. 단추 · 화면 아무 곳 · Space · Enter · →로 넘어갑니다. 다 나오기 전에 누르면 그 장면을 끝까지 보여 주고, 다 나온 뒤 누르면 다음 장면으로.
     기다리는 동안 시간표(t)는 멈추고 V.held만 흐릅니다. 눈물 · 구름처럼 계속 움직일 것은 t 대신 t + V.after(장면 번호)로 그립니다.
   - prefers-reduced-motion: 장면마다 다 끝난 정지 화면만 차례로 보여 줌
   - 끝 화면 단추는 'labbing-intro' 이벤트로 알려 줌: start | browse | other | own
   - 확인용: ?t=밀리초 정지, ?still=1 정지 장면 모드, R 키 다시 보기 */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, k) => a + (b - a) * k;
const E = {
  lin: x => x, in: x => x * x * x, out: x => 1 - (1 - x) ** 3, out5: x => 1 - (1 - x) ** 5,
  io: x => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2,
  back: x => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2,
  spring: x => x >= 1 ? 1 : 1 - Math.cos(x * 10) * Math.exp(-5.5 * x) * (1 - x),
};
const pr = (t, s, d, e = E.out) => e(clamp((t - s) / d));                         // s부터 d 동안 0→1
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function put(el, { x = 0, y = 0, s = 1, sx = 1, sy = 1, r = 0, o = 1, c = true } = {}) {
  const v = o > .004;
  if (el._v !== v) { el.style.visibility = v ? 'visible' : 'hidden'; el._v = v; }
  if (!v) return;
  el.style.opacity = o > .996 ? 1 : o.toFixed(3);
  el.style.transform = `${c ? 'translate(-50%,-50%) ' : ''}translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${r.toFixed(3)}deg) scale(${(s * sx).toFixed(4)},${(s * sy).toFixed(4)})`;
}
/* 글자를 한 자씩(또는 낱말씩) 나눠 자리를 미리 잡아 둡니다. 나타나는 동안 줄이 흔들리지 않습니다. */
function split(el, by = 'char') {
  const full = el.textContent.trim(); el.setAttribute('aria-hidden', 'true'); el.dataset.full = full; el.textContent = '';
  const out = [];
  full.split(' ').forEach((w, i) => {
    if (i) el.append(' ');
    const ws = document.createElement('span'); ws.style.whiteSpace = 'nowrap'; ws.style.display = 'inline-block'; el.append(ws);
    if (by === 'word') { ws.textContent = w; out.push(ws); }
    else for (const ch of w) { const s = document.createElement('span'); s.textContent = ch; ws.append(s); out.push(s); }
  });
  return out;
}
function typed(chars, n) { if (chars._n === n) return; chars._n = n; chars.forEach((c, i) => { c.style.visibility = i < n ? 'inherit' : 'hidden'; }); }
/* 유세포 분석 점 그림: n개 가운데 정확히 pct%가 CD4+ 칸 안. 좌표 0~1(왼쪽 아래가 0,0) */
const HI = 41, LO = 18;                                                          // 지난번 · 이번 CD4+ T 세포 비율(예시 데이터). 41은 2026-12-10 사용자 의견(26→18은 너무 약함). 데모는 41.2% · 17.8%
const GATE = { x0: .52, x1: .95, y0: .56, y1: .94 };
function flow(n, pct, seed, shift = 0) {
  const R = rng(seed), g = (m, s) => m + s * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.2832 * R()), P = [];
  const inG = (x, y) => x > GATE.x0 && x < GATE.x1 && y > GATE.y0 && y < GATE.y1, k = Math.round(n * pct / 100), dim = Math.round(n * shift / 100);
  const draw = (f, want) => { for (;;) { const [x, y] = f(); if (x > .03 && x < .98 && y > .03 && y < .97 && inG(x, y) === want) return { x, y }; } };
  for (let i = 0; i < n; i++) P.push({ ...(i < k ? draw(() => [g(.73, .075), g(.745 - Math.min(.065, shift * .008), .075)], true) : i < k + dim ? draw(() => [g(.72, .09), g(.475, .055)], false)
    : i < n * .58 ? draw(() => [g(.72, .085), g(.22, .075)], false) : i < n * .9 ? draw(() => [g(.24, .085), g(.24, .09)], false) : draw(() => [R() * .95, R() * .95], false)), gate: i < k });
  return P;
}
/* 같은 점들이 지난번(41%) → 이번(18%)으로 옮겨 가는 짝. 23%만큼의 점이 칸 바로 아래로 내려갑니다(n은 100의 배수).
   칸 안에 남는 점 무리는 조금만 내려가고(최대 0.065), 내려간 점은 칸 아래에 옆으로 넓게 퍼집니다(41%로 바꾸며 다듬음). */
function flowPair(n, seed = 7) {
  const A = flow(n, HI, seed), B = flow(n, LO, seed + 4, HI - LO), R = rng(seed + 9), hi = n * HI / 100, lo = n * LO / 100;
  return A.map((a, i) => { const moved = i >= lo && i < hi; return { a, b: i < hi ? B[i] : { ...a, x: clamp(a.x + (R() - .5) * .03, .03, .97), y: a.y + (a.y < .5 ? (R() - .5) * .03 : 0) }, moved }; });
}
/* 가까이 모인 정도 0~1(유세포 그림의 무지개색용) */
function density(P, h = .05) { const c = P.map(a => P.reduce((s, b) => s + ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 < h * h ? 1 : 0), 0)), m = Math.max(...c); return c.map(v => v / m); }

function Intro({ scenes, render, layout, live = [] }) {
  const S = []; let acc = 0; for (const s of scenes) { S.push({ ...s, at: acc }); acc += s.dur; }
  const q = new URLSearchParams(location.search), last = S[S.length - 1];
  const reduced = q.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = $('.stage'), skip = $('.skip'), end = $('.end'), note = $('.note'), sr = $('.sr[aria-live]');
  let t = 0, prev = 0, ff = null, si = -1, frozen = q.has('t') ? +q.get('t') : null, ended = false, clock = 0;
  const idx = v => { let i = 0; while (i + 1 < S.length && v >= S[i + 1].at) i++; return i; };
  const V = { w: 0, h: 0, m: false, reduced, waited: S.map(() => 0), held: S.map(() => 0), after: i => V.held.reduce((a, x, j) => j < i ? a : a + x, 0) };
  /* 눌러 넘기기: 장면 i는 hold(다 나온 때)부터 다음 장면이 움직이기 조금 앞(LEAD)까지가 '기다리는 자리' */
  const LEAD = 285, nextBtn = $('.next'), taps = S[0].hold != null;
  const gate = v => { const i = idx(v); return taps && i < S.length - 1 && (reduced || v >= S[i].at + S[i].hold && v < S[i + 1].at - LEAD) ? i : -1; };
  let wait = null, lock = 0, keep = false;
  const size = () => { V.w = innerWidth; V.h = innerHeight; V.m = V.w < 760; V.u = V.m ? Math.min(V.w / 390, V.h / 780) : clamp(Math.min(V.w / 1280, V.h / 800), .6, 1.5); document.documentElement.style.setProperty('--u', V.u); document.documentElement.classList.toggle('m', V.m); layout && layout(V); };
  const draw = v => {
    const i = idx(v); render(v, i, v - S[i].at, V);
    if (i !== si) { si = i; stage.dataset.scene = S[i].id; if (sr && live[i]) sr.textContent = live[i]; }
    const g = gate(v), w = g >= 0; if (g !== wait) { wait = g; stage.classList.toggle('is-wait', w); if (w && nextBtn) { nextBtn.classList.remove('is-hit'); nextBtn.dataset.at = S[i].id; if (keep) { keep = false; nextBtn.focus({ preventScroll: true }); } } }
    const e = v >= last.at + (last.ready || 900);
    if (e !== ended) { ended = e; stage.classList.toggle('is-end', e); end.inert = !e; skip.hidden = e; if (e && frozen === null) $('[data-action=start]').focus({ preventScroll: true, focusVisible: false }); }
  };
  const still = i => S[i].at + (S[i].still ?? S[i].dur - 1);
  const goto = v => { stage.classList.add('is-cut'); t = v; clock = 0; ff = null; V.held.fill(0); V.waited.fill(0); draw(reduced ? still(idx(v)) : v); void stage.offsetWidth; stage.classList.remove('is-cut'); };
  /* 누름: 기다리는 중이면 다음 장면으로(실수로 두 번 눌러도 한 장면만), 나오는 중이면 그 장면을 끝까지. 끝 화면이 나오는 동안은 [미션 시작]이 잘못 눌리지 않게 아무 일도 하지 않습니다. */
  const tap = () => {
    const now = performance.now(), g = gate(t); if (now < lock || ff) return;
    if (g >= 0) { lock = now + 350; keep = document.activeElement === nextBtn; if (!reduced && nextBtn) { nextBtn.classList.add('is-hit'); setTimeout(() => nextBtn.classList.remove('is-hit'), 430); } if (reduced) return goto(S[g + 1].at); const to = S[g + 1].at - LEAD; V.held[g] -= to - t; t = to; return; }
    const s = S.find((s, i) => i < S.length - 1 && s.at + s.hold > t); if (s) { const b = s.at + s.hold; ff = { a: t, b, k: 0, d: Math.min(560, b - t) || 1 }; }
  };
  const next = () => { if (taps) return tap(); const i = idx(t); if (i === S.length - 1) { if (!ended) t = last.at + last.dur; return; } if (reduced) return goto(S[i + 1].at); ff = { a: t, b: S[i + 1].at, k: 0, d: Math.min(420, S[i + 1].at - t) || 1 }; };
  const toEnd = () => goto(reduced ? last.at : last.at + last.dur);
  const say = { start: '김 교수로 들어가 미션 1이 열립니다.', browse: '김 교수로 들어가고, 미션은 열리지 않습니다.', other: '기존 “누구로 볼까요?” 화면이 열립니다.', own: '빈 연구실 시작 안내가 열립니다.' };
  addEventListener('resize', () => { size(); wait = null; draw(frozen ?? (reduced ? still(idx(t)) : t)); });
  stage.addEventListener('click', e => { if (!e.target.closest('button, a')) next(); });
  skip.addEventListener('click', toEnd); nextBtn && nextBtn.addEventListener('click', next);
  end.addEventListener('click', e => { const b = e.target.closest('[data-action]'); if (!b) return; dispatchEvent(new CustomEvent('labbing-intro', { detail: { action: b.dataset.action } })); if (note) { note.hidden = false; note.firstElementChild.textContent = '시안 · ' + say[b.dataset.action]; } });
  const replay = () => { if (note) note.hidden = true; goto(0); };
  note && $('button', note).addEventListener('click', replay);
  addEventListener('keydown', e => { if (e.key === 'Escape') toEnd(); else if (e.key === 'r' || e.key === 'R') replay(); else if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && !ended && e.target !== skip) { e.preventDefault(); if (!e.repeat) next(); } });
  end.inert = true; size();
  const loop = now => {
    const dt = Math.min(50, now - prev || 16); prev = now;
    if (frozen !== null) { draw(frozen); return requestAnimationFrame(loop); }
    if (reduced) { clock += dt; const i = idx(t); if (i < S.length - 1 && clock > S[i].dur && !taps) goto(S[i + 1].at); else draw(still(i)); }
    else { if (ff) { ff.k = Math.min(1, ff.k + dt / ff.d); t = lerp(ff.a, ff.b, E.io(ff.k)); if (ff.k >= 1) ff = null; } else { const g = gate(t); if (g >= 0) { V.held[g] += dt; V.waited[g] += dt; } else t += dt; } draw(t); }
    requestAnimationFrame(loop);
  };
  window.__intro = { S, total: acc, seek: v => { frozen = v; draw(v); }, play: () => { frozen = null; t = 0; V.held.fill(0); V.waited.fill(0); }, stills: S.map((_, i) => still(i)), state: () => ({ t, scene: S[idx(frozen ?? t)].id, ended, reduced, waiting: wait >= 0 && wait !== null }) };
  Promise.all([document.fonts.ready, ...$$('img').map(i => i.decode().catch(() => 0))]).then(() => { size(); document.documentElement.classList.add('ready'); requestAnimationFrame(loop); });
}


const SUS = [['분석', '/sprites/job.webp?v=8fab66d1'], ['장비', '/sprites/e01.webp?v=08bb41c6'], ['시약', '/sprites/lot.webp?v=49d131c2']];
const BOTS = [['관계도 Bot', '/bots-v140/bot-onto.webp?v=1f0e8560'], ['데이터 Bot', '/bots-v140/bot-bit.webp?v=e6cc5651'], ['점검 Bot', '/bots-v140/bot-check.webp?v=09d53395'], ['구매 Bot', '/bots-v140/bot-buy.webp?v=e52426a3'], ['준비 Bot', '/bots-v140/bot-prep.webp?v=f28f7580']];
$('.sus-wrap').innerHTML = SUS.map(([n, i]) => `<div class="a card sus"><div class="flip"><div class="face front"><b>${n}</b></div><div class="face back">?</div></div><img class="pic" src="${i}" alt=""><span class="q">?</span></div>`).join('');
$('.bots').innerHTML = BOTS.map(([n, i]) => `<div class="a shd"></div><div class="a puff"></div><div class="a bot"><img src="${i}" alt=""></div><p class="a tag">${n}</p>`).join('');
const BPAD = [0.243, 0.161, 0.193, 0.182, 0.145];
/* ── 연구실 만들기: 실험대 윗면이 y=0. 장면 i의 가운데는 실험대 층 i×DB, 벽 층 i×DW ── */
const DB = 1700, DW = 1445, DF = 2500, N = 5;
const WALL = ['linear-gradient(180deg,#8fd3ff,#c9ecff)', 'linear-gradient(180deg,#ffcf3f,#ffe187)', 'linear-gradient(180deg,#6fdcc0,#aef0dc)', 'linear-gradient(180deg,#8fd3ff,#c9ecff)', 'linear-gradient(180deg,#ffcf3f,#ffe187)'];
const cloud = (w, o = 1) => `<svg class="cl" width="${w}" viewBox="0 0 200 90" style="opacity:${o}"><path fill="#fff" d="M40 84a28 28 0 0 1 2-56 44 44 0 0 1 82-8 34 34 0 0 1 42 30 18 18 0 0 1-4 34z"/></svg>`;
const win = (x, y, w, h, n = 2) => `<div class="win" style="left:${x - w / 2}px;top:${y}px;width:${w}px;height:${h}px"><div class="sky"><svg style="left:${w * .62}px;top:26px" width="92" viewBox="0 0 92 92"><circle cx="46" cy="46" r="46" fill="#fff3b0" opacity=".5"/><circle cx="46" cy="46" r="32" fill="#ffd034"/></svg>${cloud(190)}${cloud(130, .9)}${cloud(230, .95)}<svg style="left:0;bottom:0" width="${w}" height="120" viewBox="0 0 600 120" preserveAspectRatio="none"><path fill="#5ccf86" d="M0 60q90-52 190-18t190-8 220 10v76H0z"/><path fill="#38b06a" d="M0 92q120-44 260-14t340-18v60H0z"/></svg></div>${[...Array(n - 1)].map((_, i) => `<div class="bar" style="left:${(i + 1) / n * 100}%;top:0;bottom:0;width:14px;margin-left:-7px"></div>`).join('')}<div class="bar" style="left:0;right:0;top:34%;height:12px"></div></div>`;
const leaf = (r, l, c) => `<path class="lf" data-r="${r}" fill="${c}" transform="translate(70 150) rotate(${r})" d="M0 0C-${l * .3} -${l * .35} -${l * .26} -${l * .8} 0 -${l}C${l * .26} -${l * .8} ${l * .3} -${l * .35} 0 0z"/>`;
const plant = (x, s = 1) => `<svg class="pt" style="left:${x - 70 * s}px;top:${-218 * s}px" width="${140 * s}" viewBox="0 0 140 220" overflow="visible">${leaf(-58, 92, '#1fa35c')}${leaf(56, 96, '#1fa35c')}${leaf(-30, 120, '#34c274')}${leaf(30, 116, '#2bb468')}${leaf(0, 138, '#4bd688')}<path fill="#f2643d" d="M32 146h76l-9 66a9 9 0 0 1-9 8H50a9 9 0 0 1-9-8z"/><path fill="#ff7f58" d="M26 140h88a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H26a5 5 0 0 1-5-5v-12a5 5 0 0 1 5-5z"/></svg>`;
const it = (x, n, w, dy = 0) => `<div class="it" style="left:${x}px;top:${12 + dy + PAD[n] * w}px;width:${w}px;--pad:${PAD[n] * 100}%"><img src="${SPR[n]}" alt=""></div>`;
const shelf = (x, y, w, items) => `<div style="left:${x - w / 2}px;top:${y}px;width:${w}px;height:20px;border-radius:8px;background:#fff;box-shadow:0 12px 0 -3px rgba(20,60,120,.13)"></div>${items.map(([dx, n, s]) => `<div class="it" style="left:${x + dx}px;top:${y + 6 + PAD[n] * s}px;width:${s}px;--pad:${PAD[n] * 100}%"><img src="${SPR[n]}" alt=""></div>`).join('')}`;
const clock = (x, y) => `<svg style="left:${x - 62}px;top:${y}px" width="124" viewBox="0 0 124 124"><circle cx="62" cy="66" r="56" fill="#14509e" opacity=".14"/><circle cx="62" cy="60" r="58" fill="#2563eb"/><circle cx="62" cy="60" r="46" fill="#fff"/><g stroke="#14213d" stroke-linecap="round"><path class="hh" stroke-width="8" d="M62 60V38"/><path class="mh" stroke-width="5" d="M62 60V26"/></g><circle cx="62" cy="60" r="6" fill="#f2543d"/></svg>`;
const SPR = { e07: '/sprites/e07.webp?v=68cddb24', e20: '/sprites/e20.webp?v=61c86993', e12: '/sprites/e12.webp?v=c00d09d0', e03: '/sprites/e03.webp?v=e6a2d733', e10: '/sprites/e10.webp?v=5b64935f', flask: '/sprites/cell_line.webp?v=4bbc7c0b', reagent: '/sprites/reagent.webp?v=7e836916', ref: '/sprites/reference.webp?v=6de45532', scope: '/sprites/microscope.webp?v=4283588e', inv: '/sprites/m_inverted.webp?v=3d07fbca', e17: '/sprites/e17.webp?v=37d87958', dish: '/sprites/cell.webp?v=aa1709c5', tube: '/sprites/donor.webp?v=c2be4851', pc: '/sprites/e30.webp?v=b296e9fc', lot: '/sprites/lot.webp?v=49d131c2', fig: '/sprites/figure.webp?v=2f941f64' };
const PAD = {e07: 0.039, e20: 0.098, e12: 0.109, e03: 0.129, e10: 0.039, flask: 0.113, reagent: 0.035, ref: 0.062, scope: 0.039, inv: 0.035, e17: 0.039, dish: 0.133, tube: 0.035, pc: 0.207, lot: 0.035, fig: 0.102};                                              // 그림 아래 빈 자리 비율
// 미션 10개, 데모 순서대로(5×2): 1 그림 숫자 실험 · 2 다시 계산 · 3 장비 방 · 4 교정 기한 · 5 두 실험 차이 / 6 옛 Lot 재고 · 7 주문 요청 · 8 요청 승인 · 9 비교 실험 준비 · 10 매주 챙겨 줄 Bot
const NOTES = [['/sprites/figure.webp?v=2f941f64', '#ffe27a'], ['/sprites/job.webp?v=8fab66d1', '#b9d7ff'], ['/sprites/room.webp?v=311c1638', '#ffc0b3'], ['/sprites/reservation.webp?v=47dd87ee', '#b4efd9'], ['/sprites/figure_version.webp?v=e6fb8b52', '#ffe27a'], ['/sprites/lot.webp?v=49d131c2', '#b4efd9'], ['/sprites/purchase.webp?v=4a865d28', '#ffe27a'], ['/sprites/approval.webp?v=581d8cee', '#b4efd9'], ['/sprites/protocol.webp?v=83a5962c', '#b9d7ff'], ['/sprites/agent-check.webp?v=bc252123', '#ffc0b3', 98]];  // 셋째 값: 그림 폭(%). Bot 그림은 둘레 여백이 커서 키웁니다
const wx = i => i * DW, bx = i => i * DB;
$('.wall').innerHTML = [-1, 0, 1, 2, 3, 4, 5].map(i => `<div class="zone" style="left:${wx(i) - DW / 2 - 1}px;width:${DW + 2}px;background:${WALL[(i + 5) % 5]}"></div>`).join('')
  + [-1, 0, 1, 2, 3, 4].map(i => `<div class="pillar" style="left:${wx(i) + DW / 2 - 37}px"></div>`).join('')
  + win(wx(0) + 330, -410, 560, 350) + shelf(wx(-1) + 300, -230, 420, [[-120, 'ref', 120], [40, 'reagent', 90], [130, 'reagent', 90]])
  + clock(wx(1) + 500, -372) + shelf(wx(1) - 520, -226, 300, [[-70, 'ref', 120], [62, 'reagent', 96]])
  + win(wx(2) - 565, -400, 250, 300, 1) + shelf(wx(2) + 545, -230, 290, [[-70, 'reagent', 96], [50, 'flask', 120]])
  + win(wx(3) - 480, -420, 400, 330) + win(wx(3) + 480, -420, 400, 330)
  + `<div class="bd" style="left:${wx(4)}px"><div class="board"></div>` + NOTES.map(([s, c, w], j) => `<div class="note8" style="left:${22 + (j % 5) * 116}px;top:${22 + Math.floor(j / 5) * 116}px;background:${c}"><img src="${s}"${w ? ` style="width:${w}%"` : ''} alt=""></div>`).join('') + '</div>'
  + [0, 3].map(i => `<div class="beam" style="left:${wx(i) + (i ? -560 : 60)}px;top:-420px;transform:skewX(-24deg)"></div><div class="beam" style="left:${wx(i) + (i ? 360 : 380)}px;top:-420px;width:190px;transform:skewX(-24deg)"></div>`).join('');
$('.lamps').innerHTML = [-.5, .5, 1.5, 2.5].map(i => [0].map(d => `<div class="lamp" style="left:${wx(i) + d}px;top:-1460px"><svg width="190" height="150" viewBox="0 0 190 150"><path d="M95 -1400v1462" stroke="#14213d" stroke-width="5"/><path fill="#ffd034" d="M62 130a33 26 0 0 0 66 0z"/><path fill="#f2643d" d="M14 132a81 76 0 0 1 162 0z"/></svg></div>`).join('')).join('');
const CAB = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="1300"><g fill="#3170f5"><rect x="10" y="20" width="196" height="1260" rx="20"/><rect x="214" y="20" width="196" height="1260" rx="20"/></g><g fill="#7fb0ff"><rect x="180" y="52" width="10" height="56" rx="5"/><rect x="230" y="52" width="10" height="56" rx="5"/></g></svg>');
$('.bench').innerHTML = `<div class="cab" style="left:${-DB}px;width:${DB * 7}px;background-image:url(&quot;data:image/svg+xml,${CAB}&quot;);background-position:${DB % 420}px 0"></div><div class="slab" style="left:${-DB}px;width:${DB * 7}px"></div>`
  + it(-560, 'e20', 170) + it(-380, 'flask', 130) + it(-230, 'dish', 110) + it(120, 'e07', 250) + it(330, 'tube', 92) + it(520, 'e12', 230) + plant(720, 1.1)
  + it(bx(1) - 820, 'e10', 200) + it(bx(1) - 500, 'scope', 220) + it(bx(1) + 480, 'e03', 220) + it(bx(1) + 650, 'flask', 120)
  + plant(bx(2) - 830, 1.15) + it(bx(2) - 530, 'inv', 210) + it(bx(2) + 520, 'e17', 190) + it(bx(2) + 800, 'e20', 170)
  + it(bx(3) - 840, 'e12', 220) + plant(bx(3) - 600, 1) + plant(bx(3) + 610, 1) + it(bx(3) + 860, 'pc', 250)
  + it(bx(4) - 560, 'e07', 0) + it(bx(4) + 720, 'scope', 200) + plant(bx(4) + 880, 1.1);
$(".near").innerHTML = [0, 1, 2, 3].map(i => { const x = (i + .5) * DF; return i % 2 ? `<svg style="left:${x - 260}px;top:-260px" width="520" viewBox="0 0 140 200">${leaf(-58, 100, '#1fa35c')}${leaf(56, 100, '#1fa35c')}${leaf(-26, 130, '#34c274')}${leaf(26, 126, '#2bb468')}</svg>` : `<div style="left:${x - 230}px;top:-120px;width:460px"><img src="${SPR[i ? 'reagent' : 'flask']}" style="width:100%" alt=""></div>`; }).join('');
$('.bots').insertAdjacentHTML('beforeend', ['네, 교수님!', '맡겨 주세요!', '확인할게요!', '저도 볼게요!', '바로 할게요!'].map(x => `<p class="a rep">${x}</p>`).join(''));
const el = { fb: [$('.fc .bl'), $('.fc .br')], mo: $('.fc .mo'), po: $('.fc .po'), te: $$('.fc .te path'), rep: $$('.rep'), wall: $('.wall'), lamps: $('.lamps'), bench: $('.bench'), front: $(".near"), lamp: $$('.lamp'), cl: $$('.win').map(w => [...$$('.cl', w)].map(c => [c, w.clientWidth])), lf: $$('.lf'), hh: $('.hh'), mh: $('.mh'), notes: $$('.note8'), place: $('.place'), ra: $('.ra'), rb: $('.rb'), kim: $('.kim'), kimSay: $('.kim-say'), song: $('.song'), songSay: $('.song-say'), sus: $$('.sus'), bot: $$('.bot'), shd: $$('.shd'), puff: $$('.puff'), tag: $$('.tag'), end: $('.end'), idc: $('.idc'), na: $('.idc .na'), strap: $('.strap'), chip: $('.chip'), me: $('.me'), meSay: $('.me-say'), neq: $('.neq') };
const lines = (sel) => { const e = $(sel), parts = e.innerHTML.split('<br>'); e.innerHTML = parts.map(p => `<span class="ln">${p}</span>`).join('<br>'); return $$('.ln', e).flatMap(x => split(x, 'word')); };
const W = { when: split($('.place .wn'), 'word'), where: lines('.place .wt'), whereEx: [$('.place .ex')], l1: lines('.l1'), l2: split($('.l2'), 'word'), s0: split($('.s0'), 'word'), s1: split($('.s1'), 'word'), m0: split($('.m0'), 'word') };
const turn = (c, k) => { const f = c._f ||= $('.flip', c), v = (180 * (1 - k)).toFixed(2); if (f._r !== v) { f._r = v; f.style.transform = `rotateY(${v}deg)`; } };
const pop = (ws, t, at, gap) => ws.forEach((w, i) => { const k = clamp((t - at - i * gap) / 420); w.style.opacity = k > 0 ? Math.min(1, k * 4) : 0; w.style.transform = k < 1 ? `translateY(${(1 - E.back(k)) * 22}px) scale(${.7 + .3 * E.back(k)})` : 'none'; });
/* 점 그림(M1과 같음) */
const PAIR = flowPair(400), plots = [$('.ra canvas'), $('.rb canvas')].map(c => ({ c, x: c.getContext('2d'), k: -1 }));
function dots(p, grow, shift) {
  const key = grow.toFixed(3) + shift.toFixed(3) + V.w + V.h; if (p.k === key) return; p.k = key;
  const b = p.c.parentNode, w = b.clientWidth, h = b.clientHeight, d = Math.min(3, devicePixelRatio || 1) * 1.2; if (!w) return;
  if (p.c.width !== Math.round(w * d)) { p.c.width = Math.round(w * d); p.c.height = Math.round(h * d); }
  const g = p.x; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const r = Math.max(1.1, w / 170), gx = GATE.x0 * w, gy = (1 - GATE.y1) * h, gw = (GATE.x1 - GATE.x0) * w, gh = (GATE.y1 - GATE.y0) * h;
  g.fillStyle = `rgba(42,98,224,${.1 * grow})`; g.fillRect(gx, gy, gw, gh); g.strokeStyle = `rgba(42,98,224,${.9 * grow})`; g.lineWidth = Math.max(1.2, w / 170); g.strokeRect(gx, gy, gw, gh);
  PAIR.forEach((q, i) => { const a = clamp(grow * 2.2 - (i * 37 % 400) / 400 * 1.2); if (!a) return; const x = lerp(q.a.x, q.b.x, shift), y = lerp(q.a.y, q.b.y, shift), inn = i < 400 * LO / 100 || (i < 400 * HI / 100 && shift < .5); g.fillStyle = q.moved && shift > 0 ? `rgba(242,84,61,${a})` : inn ? `rgba(31,79,160,${a})` : `rgba(120,138,172,${a * .75})`; g.beginPath(); g.arc(x * w, (1 - y) * h, r * (q.moved && shift > 0 ? 1.35 : 1), 0, 6.3); g.fill(); });
}

let V, L, K = 1;
function layout(v) { V = v; el.rep.forEach(e => e._w = 0); const u = v.u; plots.forEach(p => p.k = -1); K = v.m ? v.h / 844 * .74 : Math.max(u, v.h / 800 * .9);
  const bw = v.m ? 70 : 164 * u; document.documentElement.style.setProperty('--bw', bw + 'px'); document.documentElement.style.setProperty('--iw', (v.m ? 186 : 262 * u) + 'px');
  const B = v.h / 2, R = document.documentElement;                                               // 화면 아래 끝
  R.classList.toggle('low', v.m && v.h < 760); R.classList.toggle('low2', v.m && v.h < 620);
  // 휴대전화: [다음] 자리(아래 106px)와 위 단추(64px)를 비우고, 낮은 화면에서는 위로 당기거나 줄입니다
  const pt = Math.min(152, B - 106 - (el.place.offsetHeight || 122)), by0 = pt - 42, room = B + by0 - 62, iw = Math.min(186, (room - 4) / 1.36), idy = by0 - Math.min(111, room - iw * 1.36) - iw * .68;
  const kh = el.kimSay.offsetHeight || 150, rs = Math.min(1, (B - 48 - 64) / 226), by3 = Math.min(4, B - 310), uph = by3 - 124 + B - 64, up = uph < 70 ? 0 : Math.min(.74, uph / 160), by4 = Math.min(-24, B - 46 - el.end.offsetHeight);
  if (v.m) { R.style.setProperty('--pt', pt + 'px'); R.style.setProperty('--iw', iw + 'px'); R.style.setProperty('--rs', rs); }
  L = v.m ? { by: [by0, -56, -56, by3, by4], res: 92 * rs, resH: 226 * rs, susH: 160, sus: 117, kim: [-v.w / 2 + 92, B - 72], kimSay: [0, B - 163 - kh / 2], song: [v.w / 2 - 92, B - 72], songSay: [0, B - 238], upY: up ? Math.max(-B * .62, -B + 64 + 80 * up) : -B - 140, upX: 96, upS: up || .5, iw, id: [0, idy], me: [-v.w / 2 + 92, B - 72], meSay: [-12, B - 206], bots: [-2, -1, 0, 1, 2].map(i => i * 75), teamY: 168 * v.h / 844, bots4: [-2, -1, 0, 1, 2].map(i => i * 72), s4: .9 }
    : { by: [128 * u, 66 * u, 66 * u, 60 * u, 214 * u], res: 170 * u, resH: 372 * u, susH: 326 * u, sus: 274 * u, kim: [-450 * u, B - 132 * u], kimSay: [26 * u, B - 150 * u], song: [450 * u, B - 132 * u], songSay: [92 * u, B - 150 * u], upY: -238 * u, upX: 142 * u, upS: .5, iw: 262 * u, id: [318 * u, -84 * u], me: [-352 * u, B - 128 * u], meSay: [4 * u, B - 158 * u], bots: [-2, -1, 0, 1, 2].map(i => i * 198 * u), teamY: 244 * u, bots4: [-1.9, -.95, 0, .95, 1.9].map(i => (346 + i * 124) * u), s4: .8 };
  L.bw = bw; }
/* 카메라: 장면 사이를 옆으로 지나갑니다. 움직이는 동안 살짝 물러났다가 다시 다가갑니다. */
const PAN = [-220, 1050];
let A = 0;                                                                                        // [다음]을 기다린 시간(구름 · 잎 · 전등 · 카메라 흔들림이 계속 흐르게)
function cam(t) { let x = 0, by = L.by[0], mid = 0, i = 0;
  for (let n = 1; n < N; n++) { const k = clamp((t - SC[n].at - PAN[0]) / PAN[1]), e = E.io(k); x += e; by = lerp(by, L.by[n], e); mid += Math.sin(k * Math.PI); }
  const drift = V.reduced ? 0 : Math.sin((t + A) / 2600) * .006;
  const open = V.reduced ? 0 : 1 - pr(t, 0, 1500, E.out5);
  return { x: x + drift - open * .34, by, z: 1 - mid * .07 + open * .1 }; }
/* 화면 위 · 아래 끝의 색. iPhone Safari(iOS 26)는 상태 표시줄과 주소창 뒤를 화면 끝에 붙은 fixed 요소의 배경색으로 칠하고, 색만 바꾸면 다시 칠하지 않습니다(새로 만든 요소라야 하고, 3px는 안 되고 6px는 됩니다 · 26.2 시뮬레이터).
   그래서 장면이 바뀔 때 장면 끝과 같은 색의 6px 조각을 새로 붙입니다. 다른 문서 안(iframe)에 담기면 바깥 문서가 해야 하므로 'labbing-intro-edge' 이벤트({ top, bottom })와 window.__introEdge로 색만 알려 줍니다. */
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), EDGE_B = '#2f6df4'; let edgeKey = '';
function edge(i, z, by) {
  const k = clamp(((-V.h / 2 - by) / z + 1500) / 1540), [a, b] = WALL[i].match(/#\w{6}/g).map(hex), top = '#' + a.map((x, n) => Math.round(lerp(x, b[n], k)).toString(16).padStart(2, '0')).join(''), key = i + '|' + V.w + '|' + V.h;
  if (key === edgeKey) return; edgeKey = key; document.body.style.backgroundColor = top; window.__introEdge = { top, bottom: EDGE_B };
  document.querySelectorAll('.edge').forEach(e => e.remove()); if (V.m && window === window.parent) for (const [at, c] of [['top', top], ['bottom', EDGE_B]]) { const e = document.createElement('div'); e.className = 'edge'; e.style[at] = 0; e.style.backgroundColor = c; document.body.append(e); }
  dispatchEvent(new CustomEvent('labbing-intro-edge', { detail: window.__introEdge })); }
function render(t, si, lt, v) {
  A = v.after(0);
  const T = i => t - SC[i].at, t0 = T(0), t1 = T(1), t2 = T(2), t3 = T(3), t4 = T(4), u = v.u, H = v.h, c = cam(t), z = K * c.z;
  const a0 = t0 + A, a1 = t1 + v.after(1), a2 = t2 + v.after(2), a3 = t3 + v.after(3);                // 기다리는 동안에도 흐르는 시각(숨쉬기 · 눈물처럼 되풀이되는 움직임용)
  const jolt = clamp((t1 - 3430) / 380), jy = jolt > 0 && jolt < 1 && !V.reduced ? Math.sin(jolt * 22) * (1 - jolt) * 6 * u : 0;
  const by = c.by + jy, at = (n, f = DB) => (n - c.x) * f * z;                                      // 장면 n의 가운데가 화면 어디인지
  const ly = (e, f, s = z, y = by) => { e.style.transform = `translate(${(-c.x * f * s).toFixed(2)}px,${y.toFixed(2)}px) scale(${s.toFixed(5)})`; };
  ly(el.wall, DW); ly(el.lamps, DW); ly(el.bench, DB); ly(el.front, DF, z, by + 200 * K);
  edge(Math.round(clamp(c.x, 0, N - 1)), K, L.by[Math.round(clamp(c.x, 0, N - 1))]);
  // 살아 있는 방: 구름 · 잎 · 전등 · 시계
  const vt = V.reduced ? 0 : t + A;
  el.cl.forEach((w, wi) => w.forEach(([e, W], i) => { const sp = [.018, .03, .012][i], span = W + 260; e.style.transform = `translate(${((vt * sp + [60, 330, 420][i] + wi * 97) % span - 230).toFixed(1)}px,${[30, 92, 120][i]}px)`; }));
  el.lf.forEach((e, i) => { const r = +e.dataset.r, [a, b] = e._b ||= e.getAttribute('transform').match(/translate\(([\d.]+) ([\d.]+)\)/).slice(1); e.setAttribute('transform', `translate(${a} ${b}) rotate(${(r + (V.reduced ? 0 : Math.sin(vt / 520 + i * 1.3) * 3.2)).toFixed(2)})`); });
  const v0 = (cam(t + 16).x - cam(t - 16).x) * 900, sw = V.reduced ? 0 : [120, 260, 420, 600, 800].reduce((a, d) => a + (cam(t - d + 16).x - cam(t - d - 16).x) * 900 * Math.cos(d / 130) * Math.exp(-d / 420), v0);
  el.lamp.forEach((e, i) => { e.style.transform = `rotate(${(sw * .34 + (V.reduced ? 0 : Math.sin(vt / 900 + i) * .5)).toFixed(2)}deg)`; });
  { const m = V.reduced ? 0 : lerp(-360, 0, pr(t1, 200, 1500, E.io)); el.mh.setAttribute('transform', `rotate(${m + 60} 62 60)`); el.hh.setAttribute('transform', `rotate(${m / 12 + 95} 62 60)`); }
  // 0 연구실: 글자는 벽에 붙어 카메라와 같이 지나갑니다
  { const x = at(0, DW), o = x < -v.w * 1.1 ? 0 : 1; el.place.style.visibility = o ? 'visible' : 'hidden'; el.place.style.transform = `translate(${(x - (V.reduced ? 0 : 0)).toFixed(1)}px,0)`; pop(W.when, t0, 300, 70); pop(W.whereEx, t0, 620, 0); pop(W.where.slice(0, 3), t0, 800, 130); pop(W.where.slice(3), t0, 1500, 0); }
  // 나: 신분증이 목걸이에 매달려 내려와 흔들리고, 장면이 바뀌면 왼쪽 위 이름표로 줄어듭니다(끝까지 남음)
  { const a = pr(t0, 950, 620, E.out5), tau = Math.max(0, (a0 - 1150) / 1000), sw = V.reduced ? 0 : (t0 > 950 ? 13 * Math.exp(-1.5 * tau) * Math.cos(5.4 * tau) + Math.sin(a0 / 700) * .5 : 13), rad = sw * Math.PI / 180, py = -H / 2 - 420 * u, len = L.id[1] - py;
    const hx = L.id[0] - Math.sin(rad) * len, hy = py + Math.cos(rad) * len - (1 - a) * H * .9, fly = pr(t1, PAN[0] - 60, 640, E.io), cx = -v.w / 2 + 42, cy = -H / 2 + 39;
    put(el.idc, { x: lerp(hx, cx, fly), y: lerp(hy, cy, fly) + Math.sin(fly * Math.PI) * 50 * u, r: sw * (1 - fly), s: lerp(1, 40 / L.iw, fly), o: t0 > 950 ? 1 - clamp((fly - .86) / .14) : 0 });
    const sl = 1400, sy = -L.iw * .68 + 6 - sl / 2; put(el.strap, { x: hx - Math.sin(rad) * sy, y: hy + Math.cos(rad) * sy - fly * H, r: sw, o: t0 > 950 && fly < 1 ? 1 : 0 });
    const n = pr(t0, 1780, 520, E.spring); el.na.style.transform = `scale(${n.toFixed(3)})`;
    const beat = [[t1, 820], [t2, 1500], [t3, 420], [t3, 2900]].reduce((m, [q, s]) => Math.max(m, Math.sin(clamp((q - s) / 420) * Math.PI)), 0), on = pr(t1, PAN[0] + 440, 420, E.back);
    el.chip.style.visibility = on > 0 ? 'visible' : 'hidden'; el.chip.style.opacity = clamp(on * 3); el.chip.style.transform = `scale(${(lerp(.5, 1, on) * (1 + (V.reduced ? 0 : beat * .1))).toFixed(3)})`; }
  // 1 다른 숫자: 결과 카드가 실험대에 쿵 내려섭니다
  { const x = at(1), on = Math.abs(x) < v.w, drop = (s, d) => { const k = clamp((t1 - s) / d); return k * k; }, sq = s => { const q = clamp((t1 - s) / 380); return q > 0 && q < 1 ? Math.sin(q * Math.PI) * .07 * (1 - q) : 0; };
    [[el.ra, -1, 1050, -2.2], [el.rb, 1, 2980, 2.6]].forEach(([e, d, s, r]) => { const k = drop(s, 450), q = sq(s + 450); put(e, { x: x + d * L.res, y: by + 8 * u - L.resH / 2 * (1 - q) - (1 - k) * H * .95, r: lerp(d * 13, r, k), sx: 1 + q, sy: 1 - q, o: on && t1 > s ? 1 : 0 }); turn(e, 1); });
    if (t1 > 900 && on) { dots(plots[0], pr(t1, 1400, 900, E.lin), 0); dots(plots[1], clamp((t1 - 2900) / 60), pr(t1, 3550, 900, E.io)); $('.ra strong').textContent = Math.round(HI * pr(t1, 1450, 850)) + '%'; $('.rb strong').textContent = Math.round(lerp(HI, LO, pr(t1, 3600, 850, E.io))) + '%'; }
    // 처음부터 걱정스러운 얼굴, "결과가 다르게…"에서 울상이 되고 눈물이 흐릅니다
    const k = pr(t1, 420, 600, E.back), cry = pr(t1, 2850, 420, E.io), sob = V.reduced ? 0 : cry * Math.sin(a1 / 62) * .5, talk = t1 > 600 && t1 < 3900 ? Math.abs(Math.sin(t1 / 170)) * lerp(.014, .006, cry) : 0;
    put(el.kim, { x: x + L.kim[0] + sob * u, y: L.kim[1] + (1 - k) * 420 * u + cry * 7 * u, sy: 1 + Math.sin(a1 / 320) * .006 + talk - cry * .02, r: -1.5 - cry * 2.5, o: k > 0 && on ? 1 : 0 });
    const w = lerp(.55, 1, cry), tr = V.reduced ? 0 : cry * Math.sin(a1 / 85) * .55;
    el.fb.forEach((e, i) => { const d = i ? -1 : 1; e.setAttribute('transform', `translate(${((i ? 155.75 : 105.88) + d * 1.6 * w).toFixed(2)} ${(75.0 - 1.2 - w * 3.6).toFixed(2)}) rotate(${(-d * (9 + w * 17)).toFixed(2)}) scale(.94)`); });   // 웃는 얼굴의 눈썹 · 입 조각을 돌리고 뒤집어 씁니다
    el.mo.setAttribute('transform', `translate(131.75 ${(124.62 + 1 + cry * 1.2).toFixed(2)}) rotate(${(tr * 5).toFixed(2)}) scale(${lerp(.66, .8, cry).toFixed(3)} ${(-lerp(.68, 1.1, cry)).toFixed(3)})`);
    el.po.setAttribute('opacity', cry.toFixed(2)); el.te.forEach((e, i) => { const f = V.reduced ? .45 : ((a1 - 3050 - i * 330) / 1320) % 1, live2 = t1 > 3050 + i * 330 || (V.reduced && i < 2), side = i % 2; e.setAttribute('transform', `translate(${(side ? 155.5 + f * 5 : 107.5 - f * 5).toFixed(1)} ${(110.5 + f * f * 38).toFixed(1)}) scale(${(clamp(f * 5) * 1.05).toFixed(2)})`); e.setAttribute('opacity', live2 ? (cry * clamp((1 - f) * 5)).toFixed(2) : 0); });
    const b = pr(t1, 680, 460, E.back); put(el.kimSay, { x: x + L.kimSay[0], y: L.kimSay[1] + (1 - b) * 40, s: lerp(.6, 1, b), o: on ? clamp((t1 - 680) / 120) : 0 }); pop(W.l1, t1, 820, 120); pop(W.l2, t1, 2950, 170);
    const ne = pr(t1, 4250, 560, E.spring); put(el.neq, { x, y: by - L.resH * .52, s: ne, r: (1 - ne) * -30, o: on && ne > .01 ? 1 : 0 }); }
  // 2 용의자: 카드 3장이 실험대 위에 서서 하나씩 뒤집힙니다. 다음 장면에서는 벽으로 올라갑니다
  { const x = at(2), on = Math.abs(x) < v.w, x3 = at(3);
    const k = pr(t2, 420, 600, E.back), talk = t2 > 800 && t2 < 4000 ? Math.abs(Math.sin(t2 / 150)) * .018 : 0; put(el.song, { x: x + L.song[0], y: L.song[1] + (1 - k) * 420 * u, sy: 1 + Math.sin(a2 / 260) * .008 + talk, r: Math.sin(a2 / 420) * 1.1, o: k > 0 && on ? 1 : 0 });
    const b = pr(t2, 720, 460, E.back); put(el.songSay, { x: x + L.songSay[0], y: L.songSay[1] + (1 - b) * 40, s: lerp(.6, 1, b), o: on ? clamp((t2 - 720) / 120) : 0 });
    el.sus.forEach((e, i) => { const s = 1500 + i * 850, d = 240 + i * 110, a = clamp((t2 - d) / 430), f = pr(t2, s, 460, E.io), go = pr(t3, PAN[0], PAN[1], E.io), up = pr(t3, -160 + i * 90, 900, E.io), lift = Math.sin(clamp((t2 - s) / 460) * Math.PI), q = clamp((t2 - d - 430) / 340), sqz = q > 0 && q < 1 ? Math.sin(q * Math.PI) * .06 : 0, wob = t3 > 0 ? Math.sin(a3 / 260 + i * 2) * 3 : 0;
      const stand = by + 8 * u - L.susH / 2 * (1 - sqz), sc = lerp(1, L.upS, up);
      put(e, { x: lerp(x, x3, go) + (i - 1) * lerp(L.sus, L.upX, up), y: lerp(stand, L.upY, up) - (1 - a * a) * H * .9 - lift * 34 * u - Math.sin(up * Math.PI) * 60 * u, r: lerp((i - 1) * 12, (i - 1) * 1.6, a) + wob * .3, s: (1 + lift * .06) * sc, sx: 1 + sqz, sy: 1 - sqz, o: t2 > d && x3 > -v.w * 1.1 ? 1 : 0 }); turn(e, f);
      const pk = pr(t2, s + 300, 620, E.spring), pic = e._p ||= $('.pic', e), qe = e._q ||= $('.q', e); pic.style.transform = `translate(-50%,-50%) scale(${pk.toFixed(3)})`; pic.style.visibility = pk > .01 ? 'inherit' : 'hidden';
      const qk = pr(t2, s + 520, 520, E.spring); qe.style.transform = `scale(${qk.toFixed(3)}) rotate(${(wob * 3).toFixed(2)}deg)`; qe.style.visibility = qk > .01 ? 'inherit' : 'hidden'; });
    pop(W.s0, t2, 900, 120); W.s1.forEach((w, i) => pop([w], t2, [1550, 2400, 3200, 3350][i], 0)); }
  // 3 Bot 팀: 실험대에 하나씩 내려앉고, 4에서는 카메라를 따라 통통 뛰어갑니다
  { const x = at(3), x4 = at(4);
    el.bot.forEach((e, i) => { const s = 1650 + i * 170, k = clamp((t3 - s) / 400), q = clamp((t3 - s - 400) / 340), hopA = Math.abs(Math.sin(clamp((t3 - 2850 - i * 190) / 420) * Math.PI));
      const run = pr(t4, PAN[0] + 40 + (4 - i) * 12, 1080, E.io), rk = clamp((t4 - PAN[0] - (4 - i) * 55) / 1080), hopR = rk > 0 && rk < 1 ? Math.abs(Math.sin(rk * Math.PI * 3)) : 0, land4 = clamp((t4 - 860 - (4 - i) * 55) / 320), idle = t4 > 1400 && !V.reduced ? Math.abs(Math.sin(Math.max(0, (t4 - 1400 - i * 130)) / 300)) * (t4 - 1400 - i * 130 > 0 ? .28 : 0) : 0;
      const b3 = a3 - HOLD[3] - i * 150, rest = V.reduced || b3 < 0 ? 0 : Math.abs(Math.sin(b3 / 300)) * .2 * clamp(v.waited[3] / 300) * (1 - clamp((t3 - 5015) / 200));   // 기다리는 동안 가볍게 통통
      const hop = hopA + hopR * 1.9 + idle + rest, sq = (q > 0 && q < 1 ? Math.sin(q * Math.PI) * .2 * (1 - q * .4) : 0) + (land4 > 0 && land4 < 1 ? Math.sin(land4 * Math.PI) * .12 : 0), sc = lerp(1, L.s4, run);
      const X = lerp(x + L.bots[i], x4 + L.bots4[i], run), foot = by + 12 * u, size = L.bw * sc, y = foot - size * (.5 - BPAD[i]) * (1 - sq);
      put(e, { x: X, y: y - (1 - k * k) * H * .8 - hop * 36 * u, sx: 1 + sq, sy: 1 - sq, s: sc, r: hopR ? Math.sin(rk * Math.PI * 6) * 7 : 0, o: k > 0 ? 1 : 0 });
      put(el.shd[i], { x: X, y: foot, s: sc * lerp(.4, 1, k * k) * (1 - Math.min(1, hop * .3)), o: k > 0 ? k : 0 });
      const p = clamp((t3 - s - 400) / 420); put(el.puff[i], { x: X, y: foot - 10 * u, sx: lerp(.6, 1.25, E.out(p)), sy: lerp(.8, .4, p), o: p > 0 && p < 1 ? .85 * (1 - p) : 0 });
      { const r0 = 2880 + i * 190, rk = pr(t3, r0, 420, E.back), w = el.rep[i]._w ||= el.rep[i].offsetWidth, lim = v.w / 2 - w / 2 - 8, rx = run > 0 ? X : clamp(X, -lim, lim);   // 각자 머리 위에서 차례로 대답
        el.rep[i].style.setProperty('--tx', clamp(X - rx, -w * .3, w * .3).toFixed(1) + 'px');
        put(el.rep[i], { x: rx, y: foot - (v.m ? 76 + (i % 2) * 37 : 172 * u) - hopA * 8 * u, s: lerp(.4, 1, rk), o: clamp((t3 - r0) / 110) * (1 - pr(t4, -240, 200)) }); }
      put(el.tag[i], { x: X, y: foot + (v.m ? 34 : 46 * u), s: lerp(.6, 1, pr(t3, s + 440, 300, E.back)), o: clamp((t3 - s - 440) / 160) * (1 - pr(t4, -220, 220)) }); });
    // 나: 화면 앞에 뒷모습으로 올라와 Bot 팀을 바라보고 말합니다. 얼굴은 나오지 않습니다
    const on = Math.abs(x) < v.w, q = pr(t3, 560, 480, E.back), mk = pr(t3, 280, 600, E.back), nod = t3 > 700 && t3 < 1700 ? Math.abs(Math.sin(t3 / 150)) * .016 : 0; put(el.me, { x: x + L.me[0], y: L.me[1] + (1 - mk) * 420 * u, sy: 1 + Math.sin(a3 / 300) * .007 + nod, r: Math.sin(a3 / 460) * .9, o: mk > 0 && on ? 1 : 0 }); put(el.meSay, { x: x + L.meSay[0], y: L.meSay[1] + (1 - q) * 34, s: lerp(.6, 1, q), o: on ? clamp((t3 - 560) / 120) : 0 }); pop(W.m0, t3, 700, 150); }
  // 4 타이틀: 벽에 미션 쪽지 10장이 하나씩 붙습니다(마지막 장이 붙는 때는 8장일 때와 같게)
  el.notes.forEach((e, i) => { const k = pr(t4, 760 + i * 74, 420, E.back); e.style.opacity = clamp((t4 - 760 - i * 74) / 90); e.style.transform = `rotate(${[-3, 2, -1.5, 3, -2, 2.5, -2, 3, -2.5, 1.5][i] + (1 - k) * 24}deg) scale(${lerp(1.7, 1, k).toFixed(3)})`; });
  [...el.end.children].forEach((e, i) => put(e, { c: false, y: (1 - pr(t4, 620 + i * 160, 520, E.back)) * 34, o: pr(t4, 620 + i * 160, 240) }));
}
const DUR = [3900, 5900, 5000, 5300, 2900], HOLD = [2600, 4900, 4300, 4200];                        // HOLD: 장면이 다 나온 때(여기서 멈춰 [다음]을 기다림)
const SC = []; { let a = 0; for (const d of DUR) { SC.push({ at: a, dur: d }); a += d; } }
Intro({ scenes: [{ id: 'lab', dur: 3900, still: 3500, hold: HOLD[0] }, { id: 'numbers', dur: 5900, still: 5600, hold: HOLD[1] }, { id: 'suspects', dur: 5000, still: 4700, hold: HOLD[2] }, { id: 'bots', dur: 5300, still: 5000, hold: HOLD[3] }, { id: 'title', dur: 2900, ready: 1700 }], layout, render,
  live: ['목요일 오후, 피부 면역 연구실(예시). 당신은 이 연구실의 교수, 김 교수(예시)입니다.', '최민재(박사과정, 예시 인물): 교수님, 논문에 넣을 실험을 같은 세포로 한 번 더 했는데요… 결과가 다르게 나왔어요. (울상) 첫 실험 41%, 다시 한 실험 18%. 면역세포(CD4 T세포) 비율, 예시 데이터.', '송미경(랩매니저, 예시 인물): 왜 달라졌을까요, 교수님? 분석? 장비? 아니면 시약?', '나(김 교수): Bot 팀, 하나씩 확인해 줘. Bot 다섯이 차례로: 네, 교수님! 맡겨 주세요! 확인할게요! 저도 볼게요! 바로 할게요!', 'Labbing, 오늘의 미션 10개. Bot 팀에게 하나씩 맡겨 결과가 달라진 이유를 찾아보세요.'] });
