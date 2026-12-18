// 인물 아바타 그리기(고침 14). 머리 · 옷 · 안경처럼 질감이 있는 것은 회색 그림 부품에 색을 입혀 겹치고,
// 눈 · 눈썹 · 코 · 입 · 볼 · 점 · 수염 · 귀걸이는 여기서 그립니다. 자리는 모두 1024 × 1024 도화지 기준입니다.
import { BLANK } from '../../shared/face.mjs';

export type FaceLook = {
  g: string; head: string; eye: string; lash: string; brow: string; nose: string; mouth: string; cheek: string; beard: string; hair: string; wear: string; pattern: string; pin: string; glass: string; hat: string; ear: string;
  eyeS: number; eyeW: number; eyeX: number; eyeY: number; eyeR: number; browW: number; browY: number; browR: number; noseS: number; noseY: number; mouthS: number; mouthY: number; cheekA: number; glassS: number; glassY: number; lensA: number; hairY: number;
  skin: string; eyeC: string; browC: string; mouthC: string; cheekC: string; beardC: string; hairC: string; tipC: string; shadeC: string; wearC: string; innerC: string; frameC: string; lensC: string; hatC: string; earC: string; back: string;
  marks: string[]; flip: boolean; lid: boolean;
};
export const blank = BLANK as unknown as FaceLook;
type G = CanvasRenderingContext2D;
type Files = Partial<Record<'front' | 'back' | 'outer' | 'inner' | 'frame' | 'lens', string>>;
type Part = { group: string; id: string; files: Files };

// ───────── 부품 받기 ─────────
let list: Map<string, Files> | null = null, asking: Promise<Map<string, Files>> | null = null;
export const parts = () => asking ||= fetch('/face/parts.json').then(r => { if (!r.ok) throw new Error('부품 목록을 받지 못했습니다.'); return r.json(); }).then((x: Part[]) => list = new Map(x.map(p => [p.group + '/' + p.id, p.files]))).catch(e => { asking = null; throw e; });
export const hasPart = (group: string, id: string) => !!list?.has(group + '/' + id);
const images = new Map<string, Promise<HTMLImageElement>>();
const image = (file: string) => {
  let p = images.get(file);
  if (!p) { p = new Promise<HTMLImageElement>((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => { images.delete(file); no(new Error('그림을 받지 못했습니다.')); }; im.src = '/face/' + file; }); images.set(file, p); }
  return p;
};
const sheet = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
const pen = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: false })!;

// ───────── 색 ─────────
type Rgb = [number, number, number];
const rgb = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hex = (c: Rgb) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex([0, 1, 2].map(i => x[i] + (y[i] - x[i]) * t) as Rgb); };
export const lum = (h: string) => { const [r, g, b] = rgb(h); return (r * 0.299 + g * 0.587 + b * 0.114) / 255; };
const alpha = (h: string, a: number) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; };

// 회색(가운데 밝기 185) → 고른 색. 어두운 쪽은 색이 더 짙어지게, 밝은 쪽은 흰빛이 돌게 합니다. 짙은 색일수록 윤기를 줄입니다.
const ramps = new Map<string, Uint8Array>();
function ramp(color: string, gloss: number) {
  const key = color + gloss; let t = ramps.get(key); if (t) return t;
  t = new Uint8Array(768); const c = rgb(color).map(v => v / 255), g = gloss * (0.34 + 0.56 * lum(color));
  for (let l = 0; l < 256; l++) for (let i = 0; i < 3; i++) {
    const x = l / 185;
    t[l * 3 + i] = Math.round(255 * (x <= 1 ? c[i] * Math.pow(x, 1 + 0.55 * (1 - c[i])) : c[i] + (1 - c[i]) * ((l - 185) / 70) * g));
  }
  if (ramps.size > 80) ramps.clear();
  ramps.set(key, t); return t;
}
const tinted = new Map<string, Promise<HTMLCanvasElement>>();
function tint(file: string, color: string, n: number, gloss = 1, tip = ''): Promise<HTMLCanvasElement> {
  const key = [file, color, n, gloss, tip].join('|'), old = tinted.get(key);
  if (old) { tinted.delete(key); tinted.set(key, old); return old; }
  const p = image(file).then(im => {
    const c = sheet(n), g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n), a = d.data, r = ramp(color, gloss), r2 = tip ? ramp(tip, gloss) : null;
    // 끝 색: 아래로 갈수록 두 번째 색으로 옮겨 갑니다(머리 염색).
    let top = 0, bottom = n;
    if (r2) { const rows: number[] = []; for (let y = 0; y < n; y++) for (let x = 3 + y * n * 4, e = x + n * 4; x < e; x += 16) if (a[x] > 40) { rows.push(y); break; } top = rows[0] || 0; bottom = rows[rows.length - 1] || n; }
    for (let i = 0, y = 0; y < n; y++) {
      const k = r2 ? Math.max(0, Math.min(1, ((y - top) / Math.max(1, bottom - top) - 0.42) / 0.4)) : 0;
      for (let x = 0; x < n; x++, i += 4) if (a[i + 3]) { const l = a[i] * 3; for (let j = 0; j < 3; j++) a[i + j] = k && r2 ? r[l + j] + (r2[l + j] - r[l + j]) * k : r[l + j]; }
    }
    g.putImageData(d, 0, 0); return c;
  });
  p.catch(() => tinted.delete(key));
  tinted.set(key, p);
  // 색을 입힌 그림은 합쳐서 1,400만 화소(약 56 MB)까지만 들고 있습니다.
  let sum = 0; for (const k of [...tinted.keys()].reverse()) { sum += (+k.split('|')[2]) ** 2; if (sum > 14e6) tinted.delete(k); }
  return p;
}

// ───────── 선과 모양 ─────────
const CX = 526, EX = 84, EY = 400;
// 옷 그림의 가운데(512)를 목 가운데로 옮기는 거리
const MID = 13;
// 굵기가 변하는 붓질(눈썹 · 입)
function brush(g: G, p: number[], w: number[], color: string) {
  const L: [number, number][] = [], R: [number, number][] = [], N = 24;
  const q = (a: number, b: number, c: number, t: number) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c;
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = q(p[0], p[2], p[4], t), y = q(p[1], p[3], p[5], t), dx = 2 * (1 - t) * (p[2] - p[0]) + 2 * t * (p[4] - p[2]), dy = 2 * (1 - t) * (p[3] - p[1]) + 2 * t * (p[5] - p[3]), m = Math.hypot(dx, dy) || 1, h = (t < 0.5 ? w[0] + (w[1] - w[0]) * Math.sin(Math.PI * t) : w[2] + (w[1] - w[2]) * Math.sin(Math.PI * t)) / 2;
    L.push([x - dy / m * h, y + dx / m * h]); R.push([x + dy / m * h, y - dx / m * h]);
  }
  g.fillStyle = color; g.beginPath(); for (const [x, y] of L) g.lineTo(x, y); for (const [x, y] of R.reverse()) g.lineTo(x, y); g.closePath(); g.fill();
  for (const [x, y, r] of [[p[0], p[1], w[0] / 2], [p[4], p[5], w[2] / 2]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}
const oval = (g: G, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); };
const line = (g: G, d: string, w: number, color: string) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(d)); };
const fill = (g: G, d: string, color: string | CanvasGradient) => { g.fillStyle = color; g.fill(new Path2D(d)); };
const glow = (g: G, x: number, y: number, r: number, color: string, a: number, sy = 1) => { g.save(); g.translate(x, y); g.scale(1, sy); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, alpha(color, a)); q.addColorStop(0.45, alpha(color, a * 0.72)); q.addColorStop(1, alpha(color, 0)); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); };
const star = (r: number, k = 0.46) => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * k : r; d += (i ? 'L' : 'M') + (Math.cos(a) * q).toFixed(1) + ' ' + (Math.sin(a) * q).toFixed(1); } return d + 'Z'; };
const heart = (s: number) => `M0 ${0.86 * s}C${-1.25 * s} ${0.05 * s} ${-0.95 * s} ${-0.95 * s} ${-0.4 * s} ${-0.8 * s}C${-0.15 * s} ${-0.74 * s} 0 ${-0.5 * s} 0 ${-0.38 * s}C0 ${-0.5 * s} ${0.15 * s} ${-0.74 * s} ${0.4 * s} ${-0.8 * s}C${0.95 * s} ${-0.95 * s} ${1.25 * s} ${0.05 * s} 0 ${0.86 * s}Z`;

// ───────── 눈 ─────────  (바깥쪽이 +x가 되도록 뒤집어 그립니다)
const INK = '#231c1e';
// 속눈썹 · 쌍꺼풀이 붙는 윗선의 크기
const RIM: Record<string, [number, number]> = { dot: [17, 24], round: [22, 22], big: [25, 32], iris: [31, 24], almond: [32, 19], cat: [33, 16], droop: [32, 19], narrow: [30, 12], sleepy: [24, 7], smile: [25, 11], closed: [25, 2], wide: [30, 30], line: [25, 3], star: [26, 24], heart: [24, 20] };
function eye(g: G, kind: string, l: FaceLook, side: number) {
  const shine = (x: number, y: number, r: number, a = 0.95) => oval(g, x * side, y, r, r, `rgba(255,255,255,${a})`);
  const deep = (top: number, bottom: number) => { const q = g.createLinearGradient(0, top, 0, bottom); q.addColorStop(0, mix(l.eyeC, '#0e0a0c', 0.55)); q.addColorStop(0.45, mix(l.eyeC, '#0e0a0c', 0.25)); q.addColorStop(1, mix(l.eyeC, '#ffffff', lum(l.eyeC) < 0.2 ? 0.08 : 0.22)); return q; };
  const own = l.eyeC !== blank.eyeC;
  // 흰자가 보이는 눈: 윤곽 · 눈동자 · 윗선
  const open = (d: string, lidLine: string, ix: number, iy: number, r: number, w = 8) => {
    g.save(); g.clip(new Path2D(d)); g.fillStyle = '#fff'; g.fillRect(-60, -60, 120, 120); const q = g.createLinearGradient(0, -26, 0, 0); q.addColorStop(0, 'rgba(70,60,80,.34)'); q.addColorStop(1, 'rgba(70,60,80,0)'); g.fillStyle = q; g.fillRect(-60, -60, 120, 120);
    oval(g, ix * side, iy, r, r * 1.06, deep(iy - r, iy + r)); oval(g, ix * side, iy, r * 0.48, r * 0.52, '#140e11'); shine(ix - r * 0.34, iy - r * 0.42, r * 0.3); shine(ix + r * 0.36, iy + r * 0.42, r * 0.15, 0.7); g.restore(); line(g, lidLine, w, INK);
  };
  switch (kind) {
    case 'dot': oval(g, 0, 0, 17, 24, deep(-24, 24)); shine(-5, -10, 5.4); shine(5, 11, 2.6, 0.55); break;
    case 'round': oval(g, 0, 0, 22, 22, deep(-22, 22)); shine(-7, -8, 6.6); shine(7, 9, 3, 0.6); break;
    case 'big': oval(g, 0, 0, 25, 32, deep(-32, 32)); glow(g, 0, 16, 20, mix(l.eyeC, '#ffffff', 0.45), 0.6, 0.7); shine(-8, -13, 8.4); shine(8, 13, 4, 0.8); break;
    case 'iris': open('M-30 1C-27 -21 -12 -26 2 -26C20 -26 31 -13 32 2C28 19 14 24 0 24C-16 24 -27 16 -30 1Z', 'M-31 0C-27 -22 -12 -27 2 -27C20 -27 31 -14 34 1', 0, -1, 22.5); break;
    case 'almond': open('M-32 8C-20 -20 14 -24 34 -4C20 18 -14 22 -32 8Z', 'M-33 8C-20 -21 14 -25 36 -5', 0, -2, 17); break;
    case 'cat': open('M-31 8C-20 -17 11 -23 35 -11C24 15 -10 21 -31 8Z', 'M-32 8C-20 -18 11 -24 41 -16', 1, -3, 16.5, 8.5); break;
    case 'droop': open('M-33 -4C-16 -24 18 -22 35 9C16 22 -18 18 -33 -4Z', 'M-34 -4C-16 -25 19 -23 37 11', -1, -2, 17); break;
    case 'narrow': open('M-32 3C-16 -13 14 -15 34 -3C18 11 -14 14 -32 3Z', 'M-33 3C-16 -14 14 -16 36 -4', 0, -2, 14.5); break;
    case 'sleepy': g.save(); g.beginPath(); g.rect(-40, -5, 80, 60); g.clip(); oval(g, 0, 1, 19, 22, deep(-20, 22)); shine(-6, 2, 4.6); g.restore(); line(g, 'M-25 -4Q0 -11 26 -3', 8.5, INK); break;
    case 'smile': line(g, 'M-25 9Q0 -27 25 9', 10.5, INK); break;
    case 'closed': line(g, 'M-25 -4Q0 20 25 -4', 9.5, INK); break;
    case 'wide': oval(g, 0, 0, 31, 31, INK); oval(g, 0, 0, 26.5, 26.5, '#fff'); oval(g, 0, 0, 11, 11, deep(-11, 11)); shine(-3.5, -4, 3); break;
    case 'line': line(g, 'M-25 0L25 0', 9, INK); break;
    case 'star': fill(g, star(31, 0.52), own ? l.eyeC : '#f0ae1f'); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = own ? l.eyeC : '#f0ae1f'; g.stroke(new Path2D(star(31, 0.52))); shine(-7, -9, 4.6, 0.85); break;
    case 'heart': fill(g, heart(28), own ? l.eyeC : '#e14b63'); shine(-11, -11, 5, 0.85); break;
  }
}
function eyes(g: G, l: FaceLook) {
  const s = 1 + l.eyeS * 0.045, w = 1 + l.eyeW * 0.035;
  for (const side of [-1, 1]) {
    const kind = l.eye === 'wink' ? (side > 0 ? 'smile' : 'dot') : l.eye, [rx, ry] = RIM[kind] || RIM.dot, arc = kind === 'smile' || kind === 'closed';
    g.save(); g.translate(CX + side * (EX + l.eyeX * 2.6), EY + l.eyeY * 3.2); g.rotate(-side * l.eyeR * 0.026); g.scale(side * s * w, s);
    if (l.shadeC) { g.save(); g.globalAlpha = 0.55; g.filter = 'none'; glow(g, 3, -ry * 0.62, rx + 24, l.shadeC, 0.85, 0.62); g.restore(); }
    if (l.lid && !arc) line(g, `M${-rx * 0.86} ${-ry - 5}Q0 ${-ry - 17} ${rx * 1.02} ${-ry - 3}`, 4, alpha(mix(l.skin, '#5a2a1c', 0.52), 0.8));
    eye(g, kind, l, side);
    if (l.lash !== 'none') {
      // 바깥쪽 위 가장자리에서 뻗습니다. 각도는 눈꼬리(0°)에서 위(90°)로 셉니다.
      const hair = (deg: number, len: number, bend: number, down = false) => { const a = deg * Math.PI / 180, x = rx * Math.cos(a), y = (down ? 1 : -1) * ry * Math.sin(a), dx = Math.cos(a * 0.8), dy = (down ? 1 : -1) * Math.sin(Math.max(0.35, a * 0.8)); brush(g, [x, y, x + dx * len * 0.55, y + dy * len * 0.3, x + dx * len, y + dy * len + (down ? -bend : -bend)], [6.5, 5, 1.6], INK); };
      if (kind === 'closed') { const L = l.lash === 'wing' ? [[22, 0]] : l.lash === 'short' ? [[22, 0], [11, 7]] : [[22, 0], [12, 7], [0, 10]]; for (const [x, y] of L) brush(g, [x, y - 2, x + 5, y + 8, x + 12, y + (l.lash === 'short' ? 11 : 15)], [6, 4.5, 1.6], INK); }
      else {
        if (l.lash === 'wing') hair(24, 19, 5); if (l.lash === 'short') [16, 38, 60].forEach(d => hair(d, 13, 3)); if (l.lash === 'long' || l.lash === 'both') [12, 34, 56, 78].forEach((d, i) => hair(d, 22 - i * 2.4, 5));
        if (l.lash === 'both' && ry > 9) [18, 44].forEach(d => hair(d, 10, 0, true));
      }
    }
    g.restore();
  }
}

// ───────── 눈썹 ─────────
const BROW: Record<string, [number[], number[]]> = {
  soft: [[-30, 5, 2, -17, 34, 3], [6, 11, 4]], straight: [[-32, 0, 0, -5, 34, 2], [9, 12, 6]], arch: [[-32, 8, 12, -28, 38, 6], [6, 11, 3]], thin: [[-30, 5, 2, -17, 34, 3], [3.4, 5.4, 2.4]], thick: [[-34, 3, 0, -13, 36, 3], [14, 19, 10]], bushy: [[-34, 3, 0, -13, 37, 4], [17, 24, 12]],
  up: [[-32, 6, 4, -8, 37, -9], [9, 13, 5]], down: [[-32, -9, 2, -13, 37, 11], [7, 12, 5]], short: [[-13, 1, 0, -6, 16, 1], [12, 15, 10]], worry: [[-30, -15, 5, -14, 34, 7], [6, 11, 5]]
};
const hairInk = (l: FaceLook) => { const b = lum(l.hairC); return mix(l.hairC, '#1f1512', b > 0.7 ? 0.42 : b > 0.4 ? 0.36 : 0.22); };
function brows(g: G, l: FaceLook) {
  if (l.brow === 'none') return;
  const color = l.browC || hairInk(l), k = 1 + l.browW * 0.07;
  for (const side of [-1, 1]) {
    const name = l.brow === 'raise' ? (side > 0 ? 'arch' : 'straight') : l.brow, [p, w] = BROW[name] || BROW.soft, up = l.brow === 'raise' && side > 0 ? -15 : 0;
    g.save(); g.translate(CX + side * (EX + 1 + l.eyeX * 1.6), EY - 66 + up - l.browY * 3 + l.eyeY * 1.6); g.rotate(-side * l.browR * 0.034); g.scale(side, 1); g.globalAlpha = 0.95;
    brush(g, p, w.map(v => v * k), color);
    if (name === 'bushy') { const c = mix(color, '#000000', 0.22); for (let i = 0; i < 9; i++) { const x = -32 + i * 8, y = 2 - Math.sin((i + 0.6) / 9.6 * Math.PI) * 9; brush(g, [x, y + 8 * k, x + 4, y, x + 10, y - 9 * k], [2, 4, 1], i % 2 ? c : color); } }
    g.restore();
  }
}

// ───────── 코 ─────────
function nose(g: G, l: FaceLook) {
  if (l.nose === 'none') return;
  const dark = mix(l.skin, lum(l.skin) < 0.4 ? '#1d0b06' : '#9a4a30', lum(l.skin) < 0.4 ? 0.5 : 0.42), light = mix(l.skin, '#ffffff', lum(l.skin) < 0.4 ? 0.2 : lum(l.skin) < 0.6 ? 0.34 : 0.5), s = 1 + l.noseS * 0.06;
  g.save(); g.translate(CX, 449 + l.noseY * 2.4 + l.eyeY); g.scale(s, s);
  const tip = (rx: number, ry: number) => { glow(g, 0, 6, rx * 1.5, dark, 0.42, 0.62); oval(g, 0, 0, rx, ry, l.skin); glow(g, -rx * 0.2, -ry * 0.28, rx * 0.75, light, 0.85, 0.8); };
  switch (l.nose) {
    case 'dot': oval(g, 0, 0, 7.5, 5.5, alpha(dark, 0.75)); break;
    case 'button': tip(15, 12.5); break;
    case 'soft': glow(g, 0, 3, 26, dark, 0.24, 0.6); line(g, 'M-13 -2Q0 13 13 -2', 6, alpha(dark, 0.78)); break;
    case 'line': line(g, 'M3 -27C-1 -14 -13 -2 -10 4C-8 8 0 8 6 7', 6, alpha(dark, 0.74)); break;
    case 'bridge': { const q = g.createLinearGradient(-14, 0, 12, 0); q.addColorStop(0, alpha(dark, 0)); q.addColorStop(0.34, alpha(dark, 0.2)); q.addColorStop(0.56, alpha(light, 0.42)); q.addColorStop(1, alpha(light, 0)); fill(g, 'M-12 -58Q0 -64 12 -58L14 2Q0 10 -14 2Z', q); line(g, 'M-13 0Q0 13 13 0', 5.5, alpha(dark, 0.7)); break; }
    case 'tall': glow(g, 0, 8, 30, dark, 0.24, 0.6); line(g, 'M-4 -46C-6 -22 -17 -4 -14 5C-11 12 -3 8 0 13C4 8 12 12 15 4', 6, alpha(dark, 0.74)); break;
    case 'wide': tip(19, 13); line(g, 'M-25 -3Q-30 10 -17 9M25 -3Q30 10 17 9', 5, alpha(dark, 0.5)); oval(g, -8, 9, 3.6, 2.2, alpha(dark, 0.6)); oval(g, 8, 9, 3.6, 2.2, alpha(dark, 0.6)); break;
    case 'point': fill(g, 'M2 -36L17 5Q8 10 -2 6Z', alpha(dark, 0.34)); line(g, 'M-3 6Q7 11 17 5', 5, alpha(dark, 0.74)); break;
    case 'shade': glow(g, 0, 6, 25, dark, 0.46, 0.5); break;
  }
  g.restore();
}

// ───────── 입 ─────────
function mouth(g: G, l: FaceLook) {
  const s = 1 + l.mouthS * 0.055, c = l.mouthC, ink = lum(l.skin) < 0.36 ? mix(c, '#12060a', 0.72) : mix(c, '#2a0f0e', 0.34), inside = '#6d2428';
  g.save(); g.translate(CX, 492 + l.mouthY * 2.8); g.scale(s, s);
  const bite = (w: number, y: number, d: number) => {
    const p = `M${-w} ${y}Q0 ${y + 9} ${w} ${y}C${w * 0.94} ${y + d * 0.9} ${w * 0.42} ${y + d} 0 ${y + d}C${-w * 0.42} ${y + d} ${-w * 0.94} ${y + d * 0.9} ${-w} ${y}Z`;
    line(g, p, 5, ink); fill(g, p, inside); g.save(); g.clip(new Path2D(p)); oval(g, 0, y + d * 0.98, w * 0.6, d * 0.42, '#ec7a80'); fill(g, `M${-w} ${y - 4}L${w} ${y - 4}L${w * 0.8} ${y + 13}Q0 ${y + 19} ${-w * 0.8} ${y + 13}Z`, '#fff'); g.restore();
  };
  switch (l.mouth) {
    case 'smile': brush(g, [-30, -7, 0, 23, 30, -7], [6, 8.5, 6], ink); break;
    case 'grin': brush(g, [-43, -12, 0, 37, 43, -12], [6, 9.5, 6], ink); line(g, 'M-48 -15Q-43 -15 -41 -8M48 -15Q43 -15 41 -8', 5, ink); break;
    case 'open': bite(36, -12, 35); break;
    case 'laugh': bite(47, -18, 50); break;
    case 'teeth': { const p = 'M-40 -12Q0 1 40 -12C36 14 18 20 0 20C-18 20 -36 14 -40 -12Z'; line(g, p, 8, ink); fill(g, p, '#fff'); line(g, 'M-34 4Q0 9 34 4', 2.2, 'rgba(120,110,125,.5)'); break; }
    case 'smirk': brush(g, [-24, 5, 10, 15, 33, -11], [5, 8.5, 6], ink); break;
    case 'lips': case 'kiss': {
      const w = l.mouth === 'lips' ? 36 : 23, up = l.mouth === 'lips' ? -5 : 0;
      fill(g, `M${-w} ${up}C${-w * 0.62} -11 -9 -17 0 -11C9 -17 ${w * 0.62} -11 ${w} ${up}Q0 ${l.mouth === 'lips' ? 13 : 4} ${-w} ${up}Z`, mix(c, '#3a1013', 0.1)); fill(g, `M${-w} ${up}Q0 ${l.mouth === 'lips' ? 11 : 2} ${w} ${up}C${w * 0.6} 18 ${w * 0.3} ${l.mouth === 'lips' ? 24 : 18} 0 ${l.mouth === 'lips' ? 24 : 18}C${-w * 0.3} ${l.mouth === 'lips' ? 24 : 18} ${-w * 0.6} 18 ${-w} ${up}Z`, c);
      line(g, `M${-w + 1} ${up}Q0 ${l.mouth === 'lips' ? 12 : 3} ${w - 1} ${up}`, 4, mix(c, '#2a0a0e', 0.5)); oval(g, -2, l.mouth === 'lips' ? 15 : 11, w * 0.32, 3, 'rgba(255,255,255,.42)'); break;
    }
    case 'cat': line(g, 'M-27 -6Q-15 14 0 -2Q15 14 27 -6', 7.5, ink); break;
    case 'small': brush(g, [-13, -2, 0, 8, 13, -2], [6, 8, 6], ink); break;
    case 'flat': brush(g, [-25, 1, 0, 2, 25, 1], [6, 8, 6], ink); break;
    case 'wavy': line(g, 'M-30 2Q-20 -10 -10 1T10 1T30 -1', 7, ink); break;
    case 'oh': oval(g, 0, 4, 15, 19, ink); oval(g, 0, 5, 11, 15, inside); oval(g, 0, 15, 8, 6, '#ec7a80'); break;
    case 'frown': brush(g, [-27, 12, 0, -15, 27, 12], [6, 8.5, 6], ink); break;
    case 'tongue': fill(g, 'M-3 3L27 -3C30 22 25 31 14 32C2 32 -3 20 -3 3Z', '#ee7f86'); line(g, 'M12 6L13 20', 3, 'rgba(160,50,60,.5)'); brush(g, [-31, -7, 0, 22, 31, -7], [6, 8.5, 6], ink); break;
  }
  g.restore();
}

// ───────── 볼 · 점 · 주름 ─────────
function cheeks(g: G, l: FaceLook) {
  const dusk = Math.max(0, 0.62 - lum(l.skin)), a = Math.max(0, 1 + l.cheekA * 0.09) * (1 - dusk * 0.9), c = mix(l.cheekC, l.skin, dusk * 0.7);
  if (l.cheek === 'none') return;
  for (const side of [-1, 1]) {
    g.save(); g.translate(CX + side * 128, 460); g.scale(side, 1);
    if (l.cheek === 'soft') glow(g, 0, 0, 56, c, 0.46 * a, 0.8);
    if (l.cheek === 'round') { g.globalAlpha = Math.min(1, 0.5 * a); oval(g, 0, 0, 31, 20, c); }
    if (l.cheek === 'lines') for (const x of [-17, 0, 17]) line(g, `M${x - 5} 11L${x + 5} -9`, 6, alpha(c, 0.75 * a));
    if (l.cheek === 'high') { g.translate(8, -24); g.rotate(-0.42); glow(g, 0, 0, 58, c, 0.55 * a, 0.5); }
    g.restore();
  }
}
function marks(g: G, l: FaceLook) {
  const on = (k: string) => l.marks.includes(k), brown = mix(l.skin, '#6b3216', 0.56), fold = alpha(mix(l.skin, lum(l.skin) < 0.4 ? '#140805' : '#84402c', 0.5), 0.72), mole = (x: number, y: number) => { oval(g, x, y, 5.6, 5.6, lum(l.skin) < 0.35 ? '#1c0f0b' : '#4b2a20'); oval(g, x - 1.4, y - 1.6, 1.5, 1.5, 'rgba(255,255,255,.4)'); };
  const ex = EX + l.eyeX * 2.6, ey = EY + l.eyeY * 3.2, my = 492 + l.mouthY * 2.8;
  if (on('bags')) for (const s of [-1, 1]) { glow(g, CX + s * ex, ey + 36, 34, '#6a4a78', 0.4, 0.42); line(g, `M${CX + s * ex - 20} ${ey + 33}q20 13 40 0`, 3.4, alpha('#6a4a6a', 0.42)); }
  if (on('freckles')) for (const s of [-1, 1]) for (const [x, y, r] of [[62, 444, 4], [84, 438, 3.4], [106, 446, 4.2], [74, 460, 3.6], [98, 464, 3.8], [122, 456, 3.2], [44, 456, 3], [136, 442, 2.8]]) oval(g, CX + s * x, y + (s > 0 ? x % 5 - 2 : 0), r, r, alpha(brown, 0.74));
  if (on('crow')) for (const s of [-1, 1]) line(g, `M${CX + s * (ex + 40)} ${ey - 6}l${s * 15} -8M${CX + s * (ex + 42)} ${ey + 5}l${s * 17} 1M${CX + s * (ex + 39)} ${ey + 15}l${s * 14} 8`, 4, fold);
  if (on('fold')) for (const s of [-1, 1]) line(g, `M${CX + s * 32} 456q${s * 26} 14 ${s * 28} 42`, 4.4, fold);
  if (on('dimple')) for (const s of [-1, 1]) line(g, `M${CX + s * 60} ${my - 14}q${s * 9} 8 ${s * 2} 18`, 4.6, fold);
  if (on('mole-eye')) mole(CX + ex + 20, ey + 40); if (on('mole-lip')) mole(CX + 46, my - 14); if (on('mole-cheek')) mole(CX - 112, 470); if (on('mole-chin')) mole(CX + 30, 568);
  if (on('bandaid')) { g.save(); g.translate(CX - 128, 462); g.rotate(-0.38); g.scale(1.25, 1.25); g.fillStyle = '#e9bd92'; g.beginPath(); g.roundRect(-34, -12, 68, 24, 12); g.fill(); g.fillStyle = '#f6dcc0'; g.fillRect(-12, -12, 24, 24); for (const x of [-25, -19, 19, 25]) for (const y of [-4, 4]) oval(g, x, y, 1.8, 1.8, 'rgba(150,90,50,.55)'); g.restore(); }
}

// ───────── 수염 ─────────
const STACHE = 'M526 462C512 450 476 456 458 482C476 486 504 486 526 476C548 486 576 486 594 482C576 456 540 450 526 462Z';
const CURL = 'M526 463C508 450 474 464 456 476C442 484 430 478 430 466C420 480 428 498 448 496C478 494 506 486 526 477C546 486 574 494 604 496C624 498 632 480 622 466C622 478 610 484 596 476C578 464 544 450 526 463Z';
const HOLE = 'M470 488Q526 472 582 488Q574 526 526 528Q478 526 470 488Z';
// 얼굴 윤곽의 반너비: [높이, 반너비]. 귀와 목은 빼고 얼굴만 잰 값입니다(수염이 귀 · 목으로 번지지 않게).
const JAWS: Record<string, [number, number][]> = {
  round: [[396, 216], [430, 214], [460, 209], [490, 201], [520, 191], [545, 180], [570, 159], [590, 131], [606, 98], [618, 63], [628, 0]],
  slim: [[396, 216], [430, 214], [460, 209], [490, 201], [520, 191], [545, 176], [570, 148], [590, 119], [606, 92], [618, 69], [630, 42], [639, 0]],
  square: [[396, 216], [430, 214], [460, 209], [490, 201], [520, 191], [545, 188], [570, 180], [590, 165], [606, 141], [618, 107], [626, 60], [631, 0]]
};
const halfAt = (j: [number, number][], y: number) => { for (let i = 1; i < j.length; i++) if (y <= j[i][0]) { const [a, b] = [j[i - 1], j[i]], t = Math.max(0, (y - a[0]) / (b[0] - a[0])); return a[1] + (b[1] - a[1]) * t; } return 0; };
// 턱선을 따라 왼쪽 위에서 오른쪽 위로. puff는 턱 쪽으로 갈수록 부푸는 정도입니다.
function jawline(head: string, from: number, puff: number) {
  const j = JAWS[head] || JAWS.round, top = from, pts = [[top, halfAt(j, top)], ...j.filter(x => x[0] > top)].map(([y, h]) => { const t = Math.max(0, (y - 512) / 114); return [h + puff * Math.min(1, t * 1.1) * (h > 60 ? 1 : 0.4), y + puff * t * t * (1 + (100 - Math.min(100, h)) / 160)]; });
  return 'M' + pts.map(([h, y]) => `${(CX - h).toFixed(1)} ${y.toFixed(1)}`).join('L') + 'L' + pts.reverse().map(([h, y]) => `${(CX + h).toFixed(1)} ${y.toFixed(1)}`).join('L');
}
const fullBeard = (head: string, puff: number) => { const t = halfAt(JAWS[head] || JAWS.round, 330); return jawline(head, 330, puff) + `L${CX + t - 26} 330C${CX + t - 30} 452 ${CX + 168} 488 ${CX + 120} 486C${CX + 88} 482 ${CX + 64} 452 ${CX} 460C${CX - 64} 452 ${CX - 88} 482 ${CX - 120} 486C${CX - 168} 488 ${CX - t + 30} 452 ${CX - t + 26} 330Z`; };
const chinBeard = (head: string, puff: number) => { const t = halfAt(JAWS[head] || JAWS.round, 470); return jawline(head, 470, puff) + `C${CX + t - 24} 520 ${CX + 130} 548 ${CX + 64} 546Q${CX} 530 ${CX - 64} 546C${CX - 130} 548 ${CX - t + 24} 520 ${CX - t} 470Z`; };
function beard(g: G, l: FaceLook, below = false) {
  if (l.beard === 'none') return;
  const c = l.beardC || mix(l.hairC, '#1f1512', 0.16), tone = (a: number, b: number) => { const q = g.createLinearGradient(0, a, 0, b); q.addColorStop(0, mix(c, '#ffffff', 0.12)); q.addColorStop(1, mix(c, '#000000', 0.24)); return q; };
  // 결: 짧은 붓질을 같은 자리에 되풀이합니다(고를 때마다 흔들리지 않게 씨앗을 고정).
  const strands = (d: string, hole = '') => { g.save(); const p = new Path2D(d); if (hole) p.addPath(new Path2D(hole)); g.clip(p, 'evenodd'); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 260; i++) { const x = 300 + rnd() * 452, yy = 430 + rnd() * 220, t = (x - CX) / 300; brush(g, [x, yy, x + t * 8, yy + 12, x + t * 4, yy + 26], [2, 4.4, 1], alpha(i % 2 ? mix(c, '#ffffff', 0.18) : mix(c, '#000000', 0.3), 0.36)); } g.restore(); };
  const solid = (d: string, a: number, b: number, hole = '') => { const p = new Path2D(d); if (hole) p.addPath(new Path2D(hole)); g.save(); g.shadowColor = alpha(c, 0.75); g.shadowBlur = 7; g.fillStyle = tone(a, b); g.fill(p, 'evenodd'); g.restore(); if (!below) strands(d, hole); };
  g.save();
  if (!['stubble', 'chin', 'full'].includes(l.beard)) g.translate(0, l.mouthY * 2.8);
  switch (l.beard) {
    case 'stubble': { const d = new Path2D(fullBeard(l.head, 0)); d.addPath(new Path2D(HOLE)); g.save(); g.shadowColor = alpha(c, 0.4); g.shadowBlur = 16; g.fillStyle = alpha(c, 0.2); g.fill(d, 'evenodd'); g.restore(); g.save(); g.clip(d, 'evenodd'); let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 900; i++) oval(g, 300 + rnd() * 452, 400 + rnd() * 232, 1.2, 1.9, alpha(c, 0.34)); g.restore(); break; }
    case 'mustache': solid(STACHE, 452, 490); break;
    case 'handlebar': solid(CURL, 452, 498); break;
    case 'soul': solid('M508 524Q526 518 544 524Q542 552 526 560Q510 552 508 524Z', 518, 562); break;
    case 'goatee': solid('M506 522Q526 514 546 522C566 548 584 576 576 606Q566 652 526 660Q486 652 476 606C468 576 486 548 506 522Z', 520, 660); break;
    case 'circle': solid('M526 452C492 444 452 460 446 500C442 548 462 640 526 648C590 640 610 548 606 500C600 460 560 444 526 452Z', 450, 650, 'M472 490Q526 468 580 490Q580 524 560 538Q526 526 492 538Q472 524 472 490Z'); break;
    case 'chin': solid(chinBeard(l.head, 15), 500, 655); break;
    case 'full': solid(fullBeard(l.head, 17), 430, 655, HOLE); break;
  }
  g.restore();
}

// ───────── 귀걸이 · 무늬 · 배지 ─────────
function earrings(g: G, l: FaceLook) {
  if (l.ear === 'none') return;
  const metal = (r: number) => { const q = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.1); q.addColorStop(0, mix(l.earC, '#ffffff', 0.75)); q.addColorStop(0.5, l.earC); q.addColorStop(1, mix(l.earC, '#2a1a10', 0.34)); return q; };
  for (const side of [-1, 1]) {
    if (l.ear === 'one' && side < 0) continue;
    g.save(); g.translate(CX + side * 247, 497);
    switch (l.ear) {
      case 'stud': case 'one': oval(g, 0, 0, 9, 9, metal(9)); break;
      case 'pearl': oval(g, 0, 5, 16, 16, metal(16)); break;
      case 'hoop': g.lineWidth = 7; g.strokeStyle = mix(l.earC, '#2a1a10', 0.2); g.beginPath(); g.ellipse(0, 25, 19, 25, 0, 0, 7); g.stroke(); g.lineWidth = 3; g.strokeStyle = mix(l.earC, '#ffffff', 0.45); g.beginPath(); g.ellipse(-1, 24, 19, 25, 0, 2.2, 4.6); g.stroke(); break;
      case 'drop': oval(g, 0, 0, 7, 7, metal(7)); line(g, 'M0 6L0 18', 3.4, l.earC); g.translate(0, 33); fill(g, 'M0 -18C5 -6 13 0 13 9A13 13 0 0 1 -13 9C-13 0 -5 -6 0 -18Z', metal(15)); break;
      case 'star': g.translate(0, 5); fill(g, star(16, 0.5), metal(17)); break;
    }
    g.restore();
  }
}
function pattern(g: G, kind: string, color: string) {
  g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.78; g.strokeStyle = g.fillStyle = color; g.lineCap = 'round';
  const bend = (y: number) => { g.beginPath(); g.moveTo(90, y + 46); g.quadraticCurveTo(512, y - 34, 934, y + 46); g.stroke(); };
  if (kind === 'stripe') { g.lineWidth = 18; for (let y = 690; y < 1010; y += 52) bend(y); }
  if (kind === 'pin') { g.lineWidth = 6; for (let i = -11; i <= 11; i++) { g.beginPath(); g.moveTo(512 + i * 26, 600); g.quadraticCurveTo(512 + i * 36, 760, 512 + i * 39, 1010); g.stroke(); } }
  if (kind === 'check') { g.globalAlpha = 0.36; g.lineWidth = 24; for (let y = 680; y < 1010; y += 66) bend(y); for (let i = -6; i <= 6; i++) { g.beginPath(); g.moveTo(512 + i * 48, 600); g.quadraticCurveTo(512 + i * 64, 760, 512 + i * 70, 1010); g.stroke(); } }
  if (kind === 'dots') for (let r = 0; r < 8; r++) for (let i = -9; i <= 9; i++) { const x = 512 + (i + (r % 2) / 2) * 50, y = 664 + r * 46 + (x - 512) * (x - 512) / 3600; g.beginPath(); g.arc(x, y, 8.5, 0, 7); g.fill(); }
  g.restore();
}
function pin(g: G, l: FaceLook) {
  if (l.pin === 'none') return;
  const shadow = () => { g.shadowColor = 'rgba(20,24,40,.32)'; g.shadowBlur = 8; g.shadowOffsetY = 3; };
  g.save();
  if (l.pin === 'card') {
    line(g, 'M424 688Q452 800 514 876M628 688Q600 800 538 876', 12, mix(l.lensC, '#2c57b8', 0.85)); shadow(); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(482, 876, 88, 104, 12); g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = '#2c57b8'; g.beginPath(); g.roundRect(482, 876, 88, 24, [12, 12, 0, 0]); g.fill(); oval(g, 526, 924, 13, 13, '#c9d4ea'); g.fillStyle = '#c9d4ea'; g.beginPath(); g.roundRect(503, 944, 46, 8, 4); g.fill(); g.beginPath(); g.roundRect(511, 958, 30, 7, 3.5); g.fill();
  }
  if (l.pin === 'pen') { shadow(); g.translate(690 + MID, 846); g.rotate(0.06); g.fillStyle = '#2c57b8'; g.beginPath(); g.roundRect(-8, -46, 16, 62, 7); g.fill(); g.shadowColor = 'transparent'; g.fillStyle = '#dfe6f2'; g.beginPath(); g.roundRect(-8, -52, 16, 14, 6); g.fill(); g.fillRect(4, -42, 4, 34); line(g, 'M-34 18Q0 24 36 16', 5, 'rgba(60,70,100,.34)'); }
  if (l.pin === 'star' || l.pin === 'heart') { shadow(); g.translate(688 + MID, 826); const gold = l.pin === 'star' ? '#f2b632' : '#e5566f', d = l.pin === 'star' ? star(27, 0.52) : heart(26); line(g, d, 6, gold); fill(g, d, gold); g.shadowColor = 'transparent'; oval(g, -8, -8, 5, 4, 'rgba(255,255,255,.6)'); }
  g.restore();
}

// 무테와 반무테의 알: 테가 없는 쪽은 가는 선과 옅은 빛으로만 보입니다.
function panes(g: G, kind: string, color: string) {
  for (const side of [-1, 1]) {
    g.save(); g.translate(CX, 0); g.scale(side, 1);
    const d = kind === 'rimless' ? 'M49 384C49 368 60 362 78 362L158 362C178 362 186 370 186 388C186 438 162 466 116 466C70 466 49 432 49 384Z' : 'M33 404C36 446 62 474 104 474C150 474 178 446 180 400', whole = kind === 'rimless' ? d : d + 'C176 366 160 356 108 356C56 356 36 366 33 404Z', p = new Path2D(whole);
    const q = g.createLinearGradient(40, 360, 190, 480); q.addColorStop(0, 'rgba(255,255,255,.34)'); q.addColorStop(0.5, 'rgba(255,255,255,.1)'); q.addColorStop(1, 'rgba(255,255,255,.22)'); g.fillStyle = q; g.fill(p);
    line(g, d, 3.6, alpha(mix(color, '#8a93a8', 0.35), 0.62));
    g.restore();
  }
}

// ───────── 겹치기 ─────────
// 머리띠와 헤드폰은 머리 모양에 맞춰 폭과 높이를 조절합니다(민머리에서 뜨지 않게).
function fitted(hat: HTMLCanvasElement, kind: string, under: HTMLCanvasElement, bare: boolean): [number, number, number, number] {
  const n = 256, u = n / 1024, read = (c: HTMLCanvasElement) => { const s = sheet(n), q = s.getContext('2d', { willReadFrequently: true })!; q.drawImage(c, 0, 0, n, n); const a = q.getImageData(0, 0, n, n).data; return (x: number, y: number) => a[(Math.round(y * u) * n + Math.round(x * u)) * 4 + 3] > 110; };
  const h = read(hat), b = read(under); let top = 0; while (top < 400 && !b(CX, top)) top += 4;
  if (kind === 'headband') {
    const drop = bare ? 46 : 0, wide = (f: (x: number, y: number) => boolean, dy: number) => { let m = 0; for (const y of [212 + dy, 224 + dy, 236 + dy]) for (let x = 60; x < 400; x += 4) if (f(CX - x, y) || f(CX + x, y)) m = Math.max(m, x); return m; };
    const mine = wide(h, 0), own = wide(b, drop); return mine && own ? [Math.max(0.68, Math.min(1.06, (own + 7) / mine)), 1, 224, drop] : [1, 1, 0, 0];
  }
  let y = 0; while (y < 400 && !h(CX, y)) y += 4; while (y < 400 && h(CX, y)) y += 4;
  return [1, Math.max(0.82, Math.min(1, (430 - top + 8) / (430 - y))), 430, 0];
}
// 모자를 쓰면 모자 위로 삐져나온 머리를 지웁니다.
const COVERS = new Set(['beanie', 'cap', 'hair-cap']);
async function trimmed(hair: HTMLCanvasElement, hat: string, n: number) {
  const im = await image(hat), m = sheet(n), q = m.getContext('2d', { willReadFrequently: true })!; q.drawImage(im, 0, 0, n, n);
  const a = q.getImageData(0, 0, n, n).data, c = sheet(n), g = pen(c); g.drawImage(hair, 0, 0);
  const low: number[] = []; let first = -1, last = -1;
  for (let x = 0; x < n; x++) { low[x] = -1; for (let y = n - 1; y >= 0; y--) if (a[(y * n + x) * 4 + 3] > 128) { low[x] = y; break; } if (low[x] >= 0) { if (first < 0) first = x; last = x; } }
  if (first < 0) return hair;
  // 모자 안쪽은 아랫선 위를, 모자 바깥은 양 끝의 높이 위를 지웁니다.
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; const edge = Math.round(n * 0.012);
  for (let x = 0; x < n; x++) { const y = x < first ? low[Math.min(last, first + edge)] : x > last ? low[Math.max(first, last - edge)] : low[x]; g.fillRect(x, 0, 1, Math.max(0, y - edge)); }
  return c;
}

/** 얼굴 하나를 그립니다. n은 한 변의 픽셀 수, only는 고르는 칸에서 빼고 그릴 것입니다. */
export async function paint(n: number, l: FaceLook, skip: { wear?: boolean; hat?: boolean; back?: boolean } = {}): Promise<HTMLCanvasElement> {
  const all = await parts(), files = (g: string, id: string) => all.get(g + '/' + id), k = n / 1024;
  const hair = l.hair === 'none' ? undefined : files('hair', l.hair), head = files('head', l.head) || files('head', 'round'), wear = skip.wear ? undefined : files('wear', l.wear) || files('wear', 'coat');
  const sun = l.glass.startsWith('sun-'), glass = l.glass === 'none' ? undefined : sun ? files('sunglasses', l.glass.slice(4)) : files('glasses', l.glass), hat = skip.hat || l.hat === 'none' ? undefined : files('hat', l.hat);
  const one = (f?: string, color = '', gloss = 1, tip = '') => f ? tint(f, color, n, gloss, tip) : undefined;
  const [hb, hf, hd, wi, wo, fr, ls, ht] = await Promise.all([one(hair?.back, l.hairC, 1, l.tipC), one(hair?.front, l.hairC, 1, l.tipC), one(head?.front, l.skin, 0.8), one(wear?.inner, l.innerC, 0.7), one(wear?.outer, l.wearC, 0.7), one(glass?.frame, l.frameC, 1.1), one(glass?.lens, l.lensC, 1.1), one(hat?.front, l.hatC, 0.8)]);
  const out = sheet(n), g = pen(out); g.imageSmoothingQuality = 'high';
  if (l.back && !skip.back) { const q = g.createRadialGradient(n * 0.5, n * 0.36, n * 0.05, n * 0.5, n * 0.5, n * 0.78); q.addColorStop(0, mix(l.back, '#ffffff', 0.45)); q.addColorStop(1, l.back); g.fillStyle = q; g.fillRect(0, 0, n, n); }
  // 머리카락은 얼굴 가운데를 축으로 뒤집습니다.
  const lay = (c?: HTMLCanvasElement) => { if (!c) return; g.save(); if (l.flip) { g.translate(CX * 2 * k, 0); g.scale(-1, 1); } g.translate(0, -l.hairY * 1.7 * k); g.drawImage(c, 0, 0); g.restore(); };
  lay(hb);
  if (hd) {
    const f = sheet(n), q = pen(f); q.drawImage(hd, 0, 0); q.globalCompositeOperation = 'source-atop'; q.scale(k, k);
    // 앞머리와 모자가 이마에 지는 옅은 그늘
    cheeks(q, l);
    if (l.beard === 'full' || l.beard === 'stubble') {
      // 구레나룻은 위로 갈수록 옅어져 머리카락과 이어집니다.
      const s = sheet(n), z = pen(s); z.scale(k, k); beard(z, l); z.globalCompositeOperation = 'destination-out'; const t = z.createLinearGradient(0, 332, 0, 408); t.addColorStop(0, '#000'); t.addColorStop(1, 'rgba(0,0,0,0)'); z.fillStyle = t; z.fillRect(0, 300, 1024, 110); q.drawImage(s, 0, 0, 1024, 1024);
    } else beard(q, l);
    // 턱 아래로 늘어지는 수염은 얼굴 밖으로도 나옵니다.
    if (['full', 'chin', 'goatee', 'circle'].includes(l.beard)) { q.save(); q.globalCompositeOperation = 'destination-over'; q.beginPath(); q.rect(0, 516, 1024, 220); q.clip(); beard(q, l, true); q.restore(); }
    nose(q, l); marks(q, l); mouth(q, l); eyes(q, l); brows(q, l);
    if (hf || ht) { q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 0.2; const s = sheet(n), z = pen(s); if (hf) { if (l.flip) { z.translate(CX * 2 * k, 0); z.scale(-1, 1); } z.translate(0, -l.hairY * 1.7 * k); z.drawImage(hf, 0, 0); } z.setTransform(1, 0, 0, 1, 0, 0); z.globalCompositeOperation = 'source-in'; z.fillStyle = mix(l.skin, '#5a1e12', 0.8); z.fillRect(0, 0, n, n); for (const d of [5, 10, 15]) q.drawImage(s, 0, d * k); }
    g.drawImage(f, 0, 0);
  }
  const dress = (c: HTMLCanvasElement | undefined, patterned: boolean, color: string) => { if (!c) return; if (!patterned) { g.drawImage(c, MID * k, 0); return; } const s = sheet(n), q = pen(s); q.drawImage(c, 0, 0); q.scale(k, k); pattern(q, l.pattern, color); g.drawImage(s, MID * k, 0); };
  const two = !!wi, print = l.pattern !== 'none';
  dress(wi, print && two, lum(l.innerC) > 0.6 ? mix(l.innerC, '#23335c', 0.6) : mix(l.innerC, '#ffffff', 0.62)); dress(wo, print && !two, l.innerC);
  g.save(); g.scale(k, k); if (wear) pin(g, l); earrings(g, l); g.restore();
  if (hf) { const h = hat?.front && COVERS.has(l.hat) ? await trimmed(hf, hat.front, n) : hf; lay(h); }
  if (ht && l.hat === 'mask') g.drawImage(ht, 0, 0);
  if (fr || ls) {
    const s = 1 + l.glassS * 0.022, cy = (EY + l.eyeY * 3.2 - l.glassY * 3) * k, put = (c: HTMLCanvasElement) => { g.save(); g.translate(CX * k, cy); g.scale(s, s); g.drawImage(c, -CX * k, -EY * k); g.restore(); };
    // 선글라스 알은 짙게 · 옅게 바꿉니다(기본은 눈이 살짝 비칩니다).
    if (ls) { g.globalAlpha = Math.min(1, 1 + l.lensA * 0.07); put(ls); if (l.lensA > 0) { g.globalAlpha = l.lensA / 10; put(ls); } g.globalAlpha = 1; }
    if (fr) put(fr);
    if (l.glass === 'rimless' || l.glass === 'half-rim') { g.save(); g.scale(k, k); g.translate(CX, cy / k); g.scale(s, s); g.translate(-CX, -EY); panes(g, l.glass, l.frameC); g.restore(); }
  }
  if (ht && l.hat !== 'mask') {
    g.save();
    if (l.hat === 'headband' || l.hat === 'headphones') { const u = sheet(256), q = pen(u); if (hd) q.drawImage(hd, 0, 0, 256, 256); if (hf) q.drawImage(hf, 0, 0, 256, 256); const [sx, sy, at, dy] = fitted(ht, l.hat, u, l.hair === 'none' || l.hair === 'buzz' || l.hair === 'receding'); g.translate(CX * k, (at + dy) * k); g.scale(sx, sy); g.translate(-CX * k, -at * k); }
    g.drawImage(ht, 0, 0); g.restore();
  }
  return out;
}

/** 저장할 작은 그림. WebP를 못 만드는 브라우저(Safari)는 PNG로, 크면 조금 줄여서 만듭니다. */
export async function bake(l: FaceLook, max: number, [x, y, w]: [number, number, number]): Promise<Blob> {
  const big = await paint(640, l), k = 640 / 1024;
  for (const n of [256, 224, 192, 160]) {
    const c = sheet(n), g = pen(c); g.imageSmoothingQuality = 'high'; g.drawImage(big, x * k, y * k, w * k, w * k, 0, 0, n, n);
    for (const type of ['image/webp', 'image/png']) { const b = await new Promise<Blob | null>(ok => c.toBlob(ok, type, 0.9)); if (b && b.type === type && b.size <= max) return b; }
  }
  throw new Error('그림을 만들지 못했습니다.');
}
