// 조사를 고릅니다(은/는 · 이/가 · 을/를 · 으로/로). 한글은 받침으로, 숫자와 머리글자(qPCR의 R)는 읽는 소리로 정하고, 영문 낱말로 끝나면 둘 다 적습니다.
export function josa(word, pair) {
  const [a, b] = pair.split('/'), c = String(word).trim().slice(-1), code = c.charCodeAt(0);
  const final = code >= 0xAC00 && code <= 0xD7A3 ? (code - 0xAC00) % 28 : /\d/.test(c) ? { 0: 21, 1: 8, 2: 0, 3: 16, 4: 0, 5: 0, 6: 1, 7: 8, 8: 8, 9: 0 }[c] : /[A-Z]{2}$/.test(String(word).trim()) ? { L: 8, M: 16, N: 4, R: 8 }[c] || 0 : null;
  if (final === null) return word + (pair === '으로/로' ? '(으)로' : a + '(' + b + ')');
  return word + (final === 0 || (pair === '으로/로' && final === 8) ? b : a);
}
// 이름 뒤의 높임: 사람 이름은 '최민재 님', 직함으로 부르는 이는 '김 교수님'입니다.
export const nim = name => String(name) + (/(교수|박사|선생)$/.test(String(name)) ? '님' : ' 님');
