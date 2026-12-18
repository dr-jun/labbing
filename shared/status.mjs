// 객체의 지금 상태입니다(0.19.0에 화면에서 이리로 옮김). 화면의 표지(막대 · 점)와 Bot의 답이 같은 셈을 씁니다.
// 화면에는 '스토리지 93% 사용'이 보이는데 Bot은 '기록에 없다'고 말하는 일이 없게 하기 위해서입니다.
import { INSTRUMENT_TYPES } from './schema.mjs';
import { isSoon, daysLeft } from './usage.mjs';

// 글로 적힌 진행 상태를 끝남 · 아직 손대지 않음 · 진행 중으로 읽습니다.
const DONE = new Set(['완료', '제출 완료', '게재 승인', '채택', '발표 완료', '선정', '공개', '비공개 등록 완료', '정산 완료', '승인', '산정 완료', '확정', '성공', '제출']);
const TODO = new Set(['미작성', '미등록', '미제출', '미대응', '신청 전', '미정', '열림', '실패']);

// 객체의 상태를 좋음 · 주의 · 문제 · 없음으로 요약합니다.
export function statusAt(e, t) {
  const a = e.attrs || {};
  if (e.flags?.review && !e.flags.review.startsWith('검토 완료')) return { level: 'warn', label: '검토 대상' };
  if (e.type === 'lot') {
    const q = Number(a.quantity), min = Number(a.minimum);
    const fill = a.quantity === undefined ? undefined : Number.isFinite(min) && min > 0 ? Math.min(1, q / (min * 2)) : q > 0 ? 0.6 : 0;
    if (e.flags?.usage) return { level: '', label: e.flags.usage, fill };
    if (a.expiry && a.expiry < t && a.quantity !== '0') return { level: 'bad', label: '유효기간 지남', fill };
    if (a.quantity === '0') return { level: '', label: '소진', fill: 0 };
    if (isSoon(e, t)) return { level: 'warn', label: '유효기간 ' + (daysLeft(a.expiry, t) === 0 ? '오늘까지' : daysLeft(a.expiry, t) + '일 남음'), soon: true, fill };
    if (Number.isFinite(min) && q < min) return { level: 'warn', label: '재고 부족', fill };
    return { level: 'ok', label: '사용 가능', fill };
  }
  if (INSTRUMENT_TYPES.includes(e.type)) {
    if (e.flags?.state) return { level: 'bad', label: e.flags.state.split(' · ')[0] };
    if (!a.calibration_due) return { level: '', label: '' };
    if (a.calibration_due < t) return { level: 'bad', label: '교정 만료' };
    const soon = new Date(Date.parse(t) + 14 * 86400000).toISOString().slice(0, 10);
    return a.calibration_due <= soon ? { level: 'warn', label: '교정 임박' } : { level: 'ok', label: '교정 유효' };
  }
  if (e.type === 'run') return { level: a.qc === '실패' ? 'bad' : a.status === '완료' ? 'ok' : a.status === '계획' ? '' : 'warn', label: a.status || '계획' };
  if (e.type === 'storage') {
    const cap = Number(a.capacity_tb), used = Number(a.used_tb), fill = cap ? used / cap : undefined;
    return fill === undefined ? { level: '', label: '' } : { level: fill >= 0.95 ? 'bad' : fill >= 0.9 ? 'warn' : 'ok', label: Math.round(fill * 100) + '% 사용', fill };
  }
  if (e.type === 'server') return a.warranty && a.warranty < t ? { level: 'warn', label: '보증 만료' } : { level: 'ok', label: a.kind || '' };
  if (e.type === 'ethics') {
    if (!a.expiry) return { level: '', label: '' };
    const soon = new Date(Date.parse(t) + 30 * 86400000).toISOString().slice(0, 10);
    return a.expiry < t ? { level: 'bad', label: '승인 만료' } : a.expiry <= soon ? { level: 'warn', label: '만료 임박' } : { level: 'ok', label: '승인 유효' };
  }
  // 상태를 글로 적는 종류(원고 · 계획서 항목 · 보고서 · 초록 · 등록 · 출장 · 후속 조치 · 백업 · 작업 등)
  if (a.status) {
    const late = (a.due || '') && a.due < t && !DONE.has(a.status);
    return { level: DONE.has(a.status) ? 'ok' : late ? 'bad' : TODO.has(a.status) ? 'warn' : '', label: a.status + (late ? ' · 기한 지남' : '') };
  }
  return { level: '', label: '' };
}

