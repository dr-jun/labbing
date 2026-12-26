// 영어판(2026-12-11 사용자 요청 "인트로와 데모(데모에 필요한 봇과 페이지들만이라도) 영어 버전").
// 한국어 글은 코드 곳곳(화면 · Bot 답 · 예시 데이터)에 1만 군데 넘게 있어, 소스를 고치지 않고 화면에 그려진 글을 사전으로 바꿔 보여 줍니다.
// - 한국어판(기본)에서는 아무것도 하지 않습니다. ?lang=en(또는 /en)으로 들어오면 이 브라우저에 기억하고, ?lang=ko로 돌아갑니다.
// - 바꾸는 단위는 '한글이 든 글 조각을 바로 품은 요소' 하나입니다. 그 안의 글 조각을 이어 붙이고, 안에 든 요소 자리는 <a/> <b/> …로,
//   숫자는 {0} {1} …로 바꾼 것을 열쇠로 사전(en.json)을 찾습니다. 찾은 영어를 같은 자리에 나눠 넣습니다(React가 가진 글 조각은 그대로 두고 값만 바꿉니다).
// - title · placeholder · aria-label · alt도 같은 방법으로 바꿉니다. 입력 칸(textarea · input)의 값은 건드리지 않습니다.
// - 사전에 없는 글은 한국어로 두고 window.__i18n.missing에 모읍니다(scripts/i18n-*.mjs가 모아 번역합니다).
export type Lang = 'ko' | 'en';
const KEY = 'labbing.lang', COLLECT = 'labbing.i18n.collect';

const detect = (): Lang => {
  try {
    const q = new URLSearchParams(location.search), l = q.get('lang') || (/^\/en\/?$/.test(location.pathname) ? 'en' : null);
    if (q.get('i18n') === 'collect') sessionStorage.setItem(COLLECT, '1');
    if (l === 'en' || l === 'ko') { localStorage.setItem(KEY, l); return l; }
    return localStorage.getItem(KEY) === 'ko' ? 'ko' : 'en';
  } catch { return 'en'; }
};
export const LANG: Lang = typeof window === 'undefined' ? 'en' : detect();
export const EN = LANG === 'en';
const collecting = () => { try { return sessionStorage.getItem(COLLECT) === '1'; } catch { return false; } };

// 다른 언어로 다시 엽니다(지금 보던 주소의 다른 값은 그대로).
export const switchLang = (l: Lang) => {
  try { localStorage.setItem(KEY, l); } catch { /* 저장을 막은 브라우저는 주소의 lang만 씁니다 */ }
  const u = new URL(location.href); u.searchParams.set('lang', l); if (/^\/en\/?$/.test(u.pathname)) u.pathname = '/'; location.href = u.toString();
};

const HANGUL = /[ㄱ-ㆎ가-힣]/;
let dict: Record<string, string> = {};
let back: Map<string, string> | null = null;
type Miss = { n: number; ex: string; at: string };
const missing = new Map<string, Miss>();

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// {0} · {0|mon}(달 이름) · {0|s}(1이 아니면 s) · {0|es} · {0|ies:y}(1이면 y, 아니면 ies)
const fmt = (v: string | undefined, f?: string, arg?: string) => {
  if (v === undefined) return '';
  if (!f) return v;
  const n = Number(v);
  if (f === 'mon') return MON[n - 1] || v;
  if (f === 's') return n === 1 ? '' : 's';
  if (f === 'es') return n === 1 ? '' : 'es';
  if (f === 'ies') return n === 1 ? (arg || 'y') : 'ies';
  return v;
};
const fill = (en: string, nums: string[]) => en.replace(/\{(\d+)(?:\|(\w+)(?::([^}]*))?)?\}/g, (_, i, f, a) => fmt(nums[Number(i)], f, a));
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const keyOf = (s: string) => { const nums: string[] = []; const key = norm(s).replace(/\d+/g, d => '{' + (nums.push(d) - 1) + '}'); return { key, nums }; };
const note = (key: string, ex: string) => {
  const m = missing.get(key); if (m) { m.n++; return; }
  missing.set(key, { n: 1, ex: ex.slice(0, 300), at: location.pathname + location.search + ' ' + (document.querySelector('.qs-title')?.textContent || '') });
};

// 코드에서 쓰는 한 줄 번역(안내 말풍선에 대신 써 줄 말, 화면 글과 맞춰 보기). 한국어판이거나 사전에 없으면 그대로 돌려줍니다.
export const tr = (s: string): string => {
  if (!EN || !s || !HANGUL.test(s)) return s;
  const { key, nums } = keyOf(s), en = dict[key];
  if (en === undefined) { note(key, s); return s; }
  return fill(en, nums);
};
// 영어로 쓴 말을 서버가 알아듣는 한국어로 되돌립니다(미션에서 보내는 말 · 빠른 질문). 숫자가 든 말(R-1181 등)은 틀로 맞춥니다. 모르는 말은 그대로 보냅니다.
const plain = (s: string) => norm(s).toLowerCase().replace(/[‘’'"“”.?!,]/g, '').replace(/\s+/g, ' ').trim();
let backT: { re: RegExp; ko: string; idx: number[] }[] | null = null;
export const toKorean = (s: string): string => {
  if (!EN || !s.trim() || HANGUL.test(s)) return s;
  if (!back) {
    back = new Map(); backT = [];
    for (const [k, v] of Object.entries(dict)) {
      if (/<[a-z]\/>/.test(k) || /\{\d+\|/.test(v)) continue;
      const p = plain(v); if (!p) continue;
      if (!/\{\d/.test(k)) { if (!back.has(p)) back.set(p, k); continue; }
      const idx: number[] = [];
      const re = new RegExp('^' + p.split(/(\{\d+\})/).map(x => { const m = /^\{(\d+)\}$/.exec(x); if (m) { idx.push(Number(m[1])); return '(\\d+)'; } return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('') + '$');
      backT.push({ re, ko: k, idx });
    }
  }
  const p = plain(s), hit = back.get(p); if (hit) return hit;
  for (const t of backT!) { const m = t.re.exec(p); if (!m) continue; const nums: string[] = []; t.idx.forEach((n, i) => { nums[n] = m[i + 1]; }); return t.ko.replace(/\{(\d+)\}/g, (_, i) => nums[Number(i)] ?? ''); }
  return s;
};
// 화면 글이 그 한국어 글(또는 그 번역)과 같은지
export const same = (text: string | null | undefined, ko: string) => { const t = norm(text || ''); const b = dict['button:' + ko]; return t === ko || (EN && (t === norm(tr(ko)) || (!!b && t === norm(b)))); };
export const holds = (text: string | null | undefined, ko: string) => { const t = text || ''; return t.includes(ko) || (EN && t.includes(tr(ko))); };

// ── 화면 바꾸기 ──
const orig = new WeakMap<Text, string>(), wrote = new WeakMap<Text, string>(), added = new WeakMap<Element, Text[]>();
const attrOrig = new WeakMap<Element, Record<string, string>>(), attrWrote = new WeakMap<Element, Record<string, string>>();
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT', 'CODE', 'PRE']);
const skip = (el: Element | null): boolean => !el || SKIP.has(el.tagName) || !!el.closest('[data-i18n-skip],[contenteditable=""],[contenteditable=true],.ProseMirror');

const src = (t: Text) => {
  const v = t.nodeValue ?? '';
  if (wrote.has(t) && wrote.get(t) === v) return orig.get(t) ?? v;
  orig.set(t, v); wrote.delete(t); return v;
};
const put = (t: Text, v: string) => { if (!orig.has(t)) orig.set(t, t.nodeValue ?? ''); wrote.set(t, v); if (t.nodeValue !== v) t.nodeValue = v; };

const unit = (el: Element) => {
  if (skip(el)) return;
  const mine = added.get(el); if (mine) { mine.forEach(n => n.remove()); added.delete(el); }
  const segs: Text[][] = [[]], els: Element[] = [];
  el.childNodes.forEach(n => { if (n.nodeType === 3) segs[segs.length - 1].push(n as Text); else if (n.nodeType === 1) { els.push(n as Element); segs.push([]); } });
  const texts = segs.map(s => s.map(src).join(''));
  if (!texts.some(t => HANGUL.test(t))) {
    // 한글이 없어졌으면(React가 새 값을 넣음) 우리가 쓴 값만 원래대로 돌립니다.
    segs.flat().forEach(t => { if (wrote.has(t) && wrote.get(t) === t.nodeValue) { const o = orig.get(t) ?? ''; wrote.delete(t); if (t.nodeValue !== o) t.nodeValue = o; } });
    return;
  }
  const raw = texts.map((t, i) => (i ? '<' + String.fromCharCode(96 + i) + '/>' : '') + t).join('');
  const { key, nums } = keyOf(raw);
  if (collecting()) note(key, raw);
  // 단추에서만 다르게 옮길 말은 'button:' 열쇠로 둡니다(예: 메뉴의 '승인'은 Approvals, 단추의 '승인'은 Approve).
  const en = (el.tagName === 'BUTTON' ? dict['button:' + key] : undefined) ?? dict[key];
  if (en === undefined) { if (EN) note(key, raw); return; }
  const lead = /^\s/.test(texts[0]) ? ' ' : '', tail = /\s$/.test(texts[texts.length - 1]) ? ' ' : '';
  const out = fill(en, nums), pieces = out.split(/<[a-z]\/>/);
  if (pieces.length !== segs.length) { const all = out.replace(/<[a-z]\/>/g, ' '); pieces.length = 0; pieces.push(all, ...segs.slice(1).map(() => '')); }
  pieces[0] = lead + pieces[0]; pieces[pieces.length - 1] += tail;
  const extra: Text[] = [];
  segs.forEach((s, i) => {
    const p = pieces[i] ?? '';
    if (s.length) { put(s[0], p); s.slice(1).forEach(t => put(t, '')); }
    else if (p.trim()) { const n = document.createTextNode(p); extra.push(n); el.insertBefore(n, els[i] ?? null); }
  });
  if (extra.length) added.set(el, extra);
};

const attr = (el: Element, name: string) => {
  if (skip(el) && el.tagName !== 'TEXTAREA') return;
  const v = el.getAttribute(name); if (v === null) return;
  const o = attrOrig.get(el) || {}, w = attrWrote.get(el) || {};
  const base = w[name] === v ? o[name] ?? v : v;
  o[name] = base; attrOrig.set(el, o);
  if (!HANGUL.test(base)) return;
  if (collecting()) note(keyOf(base).key, base);
  if (!EN) return;
  const en = tr(base); if (en === base) return;
  w[name] = en; attrWrote.set(el, w); if (v !== en) el.setAttribute(name, en);
};

const scan = (root: Node) => {
  if (root.nodeType === 3) { const p = root.parentElement; if (p) unit(p); return; }
  if (root.nodeType !== 1) return;
  const r = root as Element; if (skip(r)) return;
  const units = new Set<Element>();
  const walk = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const p = n.parentElement; if (p && (HANGUL.test(n.nodeValue || '') || wrote.has(n as Text))) units.add(p); }
  units.forEach(unit);
  for (const a of ATTRS) { if (r.hasAttribute(a)) attr(r, a); r.querySelectorAll('[' + a + ']').forEach(e => attr(e, a)); }
};

let started = false;
export async function startI18n() {
  if (started || (!EN && !collecting())) return;
  install(EN ? (await import('./en.json')).default as Record<string, string> : {});
}
// 사전을 이미 가진 곳(시작 인트로: 작은 사전을 함께 묶어, 장면 스크립트가 글을 낱말로 쪼개기 전에 바꿉니다)
export function startI18nWith(d: Record<string, string>) { if (started || (!EN && !collecting())) return; install(EN ? d : {}); }
function install(d: Record<string, string>) {
  started = true; dict = d;
  if (EN) document.documentElement.lang = 'en';
  const w = window as Window & { __i18n?: unknown };
  w.__i18n = { missing, dump: () => [...missing.entries()].map(([k, m]) => ({ key: k, ...m })), tr, lang: LANG };
  const title = () => { const t = tr(document.title); if (t !== document.title) document.title = t; };
  const run = (records: MutationRecord[]) => {
    const units = new Set<Element>();
    for (const m of records) {
      if (m.type === 'characterData') { const p = (m.target as Text).parentElement; if (p) units.add(p); }
      else if (m.type === 'attributes') attr(m.target as Element, m.attributeName!);
      else { if (m.target.nodeType === 1) units.add(m.target as Element); m.addedNodes.forEach(n => { if (n.nodeType === 1) scan(n); else if (n.nodeType === 3 && n.parentElement) units.add(n.parentElement); }); }
    }
    units.forEach(unit);
  };
  const obs = new MutationObserver(records => { run(records); obs.takeRecords(); title(); });
  const begin = () => { scan(document.body); title(); obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS }); };
  if (document.body) begin(); else addEventListener('DOMContentLoaded', begin, { once: true });
}
