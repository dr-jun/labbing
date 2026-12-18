// 서버 공통: 오류 형식, 입력 검사, 감사 기록.
import { randomUUID } from 'node:crypto';

export class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export const check = (condition, message, status = 400) => { if (!condition) throw new ApiError(message, status); };
export function textField(value, label, max = 300, required = true) {
  check(typeof value === 'string', label + ' 형식을 확인해 주세요.');
  const result = value.trim();
  check((!required || result.length > 0) && result.length <= max, label + '은(는) ' + (required ? '1~' : '0~') + max + '자여야 합니다.');
  return result;
}
export function enumField(value, allowed, label) { check(allowed.includes(value), label + ' 값이 올바르지 않습니다.'); return value; }
export const uid = () => randomUUID();
export const stamp = (previous = '') => new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();

// 감사 기록: 누가 언제 무엇을 했는지 남깁니다. 최근 500건만 둡니다.
export function audit(w, actorId, target, action, detail = '') {
  w.audit ||= [];
  w.audit.unshift({ id: uid(), at: stamp(), actorId, target, action, detail: String(detail).slice(0, 300) });
  w.audit.length = Math.min(w.audit.length, 500);
}
