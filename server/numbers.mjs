// 수를 다루는 곳(0.19.0). 언어 모델은 암산을 틀릴 수 있으므로(볼륨 넷의 합 280을 300이라고 한 적이 있습니다)
// 합계 · 비율 · 날수는 서버가 셈하고, 모델의 답에 나온 수가 기록이나 셈한 결과에 있는지 대조합니다.

// 적힌 값을 수로 읽습니다: "2,700,000원" · "25,000만 원" · "연 1.3억 원 × 5년"(1억 3천만) · "12만 세포" · "29.5시간"
const ONE = /(-?\d[\d,]*(?:\.\d+)?)\s*(억|만|천)?/g;
export function numOf(v) {
  const s = String(v ?? ''); let total = null, unit = Infinity;
  for (const m of s.matchAll(ONE)) {
    const n = Number(m[1].replace(/,/g, '')), k = { 억: 1e8, 만: 1e4, 천: 1e3 }[m[2]] || 1;
    if (!Number.isFinite(n)) continue;
    if (total === null) { total = n * k; unit = k; if (k === 1) break; continue; }
    // "1억 2,500만 원"처럼 큰 단위에서 작은 단위로 이어질 때만 더합니다.
    if (k < unit && k > 1 && /^\s*$/.test(s.slice(end(s, m, 0), m.index))) { total += n * k; unit = k; } else break;
  }
  return total === null ? null : round(total, 6);
}
const end = (s, m) => { const before = s.slice(0, m.index), all = [...before.matchAll(ONE)], last = all.at(-1); return last ? last.index + last[0].length : 0; };
const round = (n, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
// 값의 단위(수 뒤에 붙은 글): 모두 같을 때만 합계에 붙입니다.
const unitOf = v => String(v ?? '').replace(/^[^\d-]*-?\d[\d,]*(?:\.\d+)?\s*/, '').trim();
export function sumOf(values) {
  const list = values.filter(v => v !== undefined && v !== null && String(v) !== ''), nums = list.map(numOf);
  if (!list.length || nums.some(n => n === null)) return null;
  const units = new Set(list.map(unitOf)), unit = units.size === 1 ? [...units][0] : '';
  const raw = unit ? list.map(v => Number(String(v).match(/-?\d[\d,]*(?:\.\d+)?/)[0].replace(/,/g, ''))) : nums, n = round(raw.reduce((a, b) => a + b, 0), 2);
  return { n: list.length, sum: n.toLocaleString('en-US') + (unit ? (/^[가-힣%]/.test(unit) ? '' : ' ') + unit : '') };
}

// 셈: + - * / ( ) % 와 sum · round · days(날짜, 날짜). 식만 풀고 다른 것은 아무것도 하지 않습니다.
export function calc(expr) {
  const src = String(expr || '').replace(/[×✕]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/(\d),(?=\d{3}(?!\d))/g, /[a-z]/.test(String(expr)) ? '$1,' : '$1'); let i = 0;   // 함수의 쉼표는 값을 가르는 쉼표입니다
  const bad = t => { throw new Error('셈할 수 없는 식입니다: ' + t); }, ws = () => { while (/\s/.test(src[i] || '')) i++; };
  const FN = { sum: a => a.reduce((x, y) => x + y, 0), round: ([x, d = 0]) => round(x, Math.min(Math.max(d, 0), 6)), min: a => Math.min(...a), max: a => Math.max(...a), avg: a => a.reduce((x, y) => x + y, 0) / a.length, abs: ([x]) => Math.abs(x), pct: ([x, y]) => x / y * 100 };
  function atom() {
    ws();
    if (src[i] === '(') { i++; const v = add(); ws(); if (src[i] !== ')') bad(src); i++; return v; }
    if (src[i] === '-') { i++; return -atom(); }
    const name = src.slice(i).match(/^[a-z]+/)?.[0];
    if (name) {
      i += name.length; ws(); if (src[i] !== '(') bad(name); i++;
      if (name === 'days') { const m = src.slice(i).match(/^\s*["']?(\d{4}-\d{2}-\d{2})["']?\s*,\s*["']?(\d{4}-\d{2}-\d{2})["']?\s*\)/); if (!m) bad(src); i += m[0].length; const d = (Date.parse(m[2]) - Date.parse(m[1])) / 86400000; return Number.isFinite(d) ? d : bad(src); }
      if (!Object.hasOwn(FN, name)) bad(name);
      const args = [add()]; ws(); while (src[i] === ',') { i++; args.push(add()); ws(); } if (src[i] !== ')') bad(src); i++;
      return FN[name](args);
    }
    const num = src.slice(i).match(/^\d+(?:\.\d+)?/)?.[0]; if (!num) bad(src.slice(i, i + 12) || src); i += num.length; return Number(num);
  }
  function mul() { let v = atom(); for (;;) { ws(); if (src[i] === '*') { i++; v *= atom(); } else if (src[i] === '/') { i++; v /= atom(); } else return v; } }
  function add() { let v = mul(); for (;;) { ws(); if (src[i] === '+') { i++; v += mul(); } else if (src[i] === '-') { i++; v -= mul(); } else return v; } }
  if (src.length > 400) bad('너무 김');
  const v = add(); ws(); if (i < src.length) bad(src.slice(i, i + 12)); if (!Number.isFinite(v)) bad(src);
  return round(v, 4);
}

// 글에 나온 수들. 시각 · 날짜 · 이름 속의 수도 조각으로 모두 셉니다.
const tokens = t => (String(t).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,+$/, '').replace(/,/g, ''));
export function seenNumbers(...texts) {
  const set = new Set();
  for (const t of texts) for (const x of tokens(t)) {
    const n = Number(x); set.add(n);
    const dot = x.indexOf('.'); if (dot > 0) for (let d = 0; d < Math.min(x.length - dot - 1, 3); d++) set.add(round(n, d));
    // 큰 수는 억 · 만으로 나눠 말하기도 합니다(125000000 → 1억 2500만, 1.25억).
    if (n >= 10000 && Number.isInteger(n)) { const e = Math.floor(n / 1e8), m = Math.floor((n % 1e8) / 1e4); [e, m, n / 1e4, n / 1e8, round(n / 1e8, 1), round(n / 1e8, 2), n / 1000].forEach(y => set.add(y)); }
  }
  return set;
}
// 답에는 있는데 본 글에는 없는 수. 열까지는 세는 말("세 개", "2건")이 많아 보지 않습니다.
export const strayNumbers = (text, seen) => [...new Set(tokens(text))].filter(x => Number(x) > 10 && !seen.has(Number(x)));
