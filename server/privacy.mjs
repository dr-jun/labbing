// 0.24.0 외부 AI에 보내기 전 개인 식별자 가리기입니다. Sonnet · Jev에 보내는 모든 글(시스템 글 · 대화 · 도구 결과 · 첨부 글)에서
// 이메일 · 전화번호 · 주민등록번호 · 카드 번호 · 환자 번호 · 생년월일을 [종류-번호]로 바꿔 보내고, 돌아온 답에서 원래 값으로 되돌립니다.
// 연구 기록에 흔한 값(날짜 · 로트 · 실행 ID · 카탈로그 번호)은 건드리지 않게 모양과 앞말이 분명한 것만 가립니다.
// 그림 · PDF 파일(도면 · 글자 읽기)은 글자로 바꾸기 전이라 가리지 못하고 그대로 보냅니다.
const RULES = [
  ['이메일', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g],
  ['주민등록번호', /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-[1-8]\d{6}(?!\d)/g],
  ['카드번호', /(?<!\d)\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4}(?!\d)/g],
  ['전화번호', /(?:\+82[- ]?(?:0?1[016789]|0?[2-6]\d?)[- ]?\d{3,4}[- ]?\d{4})|(?<![\d-])01[016789]-?\d{3,4}-?\d{4}(?![\d-])|(?<![\d-])0(?:2|[3-6][1-5]|70)-\d{3,4}-\d{4}(?![\d-])|\(\d{3}\)\s?\d{3}-\d{4}(?!\d)|(?<![\d-])\d{3}-\d{3}-\d{4}(?![\d-])/g],
  // 앞말이 있는 것만: 환자 · 병록 · 차트 번호, MRN, 생년월일
  ['환자번호', /((?:환자|병록|차트|의무기록|등록)\s*번호|MRN|medical record (?:number|no\.?)|patient\s*(?:id|no\.?|number))\s*[:#：]?\s*([A-Za-z0-9][A-Za-z0-9-]{3,19})/gi, 2],
  ['생년월일', /(생년월일|출생일|DOB|date of birth)\s*[:：]?\s*(\d{4}[-./]\s?\d{1,2}[-./]\s?\d{1,2}|\d{6})/gi, 2]
];
const TOKEN = /\[(이메일|주민등록번호|카드번호|전화번호|환자번호|생년월일)-\d+\]/g;

// 한 번의 AI 호출에 하나씩 씁니다. 같은 값은 같은 표시로 바꿉니다(그 호출 안에서).
export function masker() {
  const map = new Map(), seen = new Map(), n = {};
  const token = (kind, value) => {
    const k = kind + '\u0000' + value;
    if (!seen.has(k)) { n[kind] = (n[kind] || 0) + 1; const t = '[' + kind + '-' + n[kind] + ']'; seen.set(k, t); map.set(t, value); }
    return seen.get(k);
  };
  const mask = s => {
    if (typeof s !== 'string' || !s) return s;
    let out = s;
    for (const [kind, re, group] of RULES) out = out.replace(re, (...m) => group ? m[0].slice(0, m[0].lastIndexOf(m[group])) + token(kind, m[group]) + m[0].slice(m[0].lastIndexOf(m[group]) + m[group].length) : token(kind, m[0]));
    return out;
  };
  const unmask = s => typeof s === 'string' && map.size ? s.replace(TOKEN, t => map.get(t) ?? t) : s;
  const deep = (v, f) => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map(x => deep(x, f)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
  return { mask, unmask, deep, count: () => map.size, kinds: () => ({ ...n }) };
}

// 메시지 목록에서 글만 가립니다(그림 · 문서 블록의 바이트는 건드리지 않습니다).
export function maskMessages(messages, mk) {
  const block = b => {
    if (typeof b === 'string') return mk.mask(b);
    if (!b || typeof b !== 'object') return b;
    if (b.type === 'text') return { ...b, text: mk.mask(b.text) };
    if (b.type === 'tool_result') return { ...b, content: typeof b.content === 'string' ? mk.mask(b.content) : Array.isArray(b.content) ? b.content.map(block) : b.content };
    if (b.type === 'tool_use') return { ...b, input: mk.deep(b.input, mk.mask) };
    return b;
  };
  return (messages || []).map(m => ({ ...m, content: typeof m.content === 'string' ? mk.mask(m.content) : Array.isArray(m.content) ? m.content.map(block) : m.content }));
}
export const maskSystem = (system, mk) => typeof system === 'string' ? mk.mask(system) : Array.isArray(system) ? system.map(b => b?.type === 'text' ? { ...b, text: mk.mask(b.text) } : b) : system;
// 답(글 · 도구 호출)에서 표시를 원래 값으로 되돌립니다.
export const unmaskOut = (out, mk) => !mk.count() || !out?.content ? out : { ...out, content: out.content.map(b => b.type === 'text' ? { ...b, text: mk.unmask(b.text) } : b.type === 'tool_use' ? { ...b, input: mk.deep(b.input, mk.unmask) } : b) };

// 오늘 가린 개수(서버 메모리, 화면의 엔진 상태에 보입니다).
export const privacyStats = { day: '', calls: 0, masked: 0 };
export function countMasked(n) { const day = new Date().toISOString().slice(0, 10); if (privacyStats.day !== day) Object.assign(privacyStats, { day, calls: 0, masked: 0 }); privacyStats.calls++; privacyStats.masked += n; }
