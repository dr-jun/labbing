// 시설의 출입 조건과 예약 규칙입니다(0.23.0). 서버(예약 · 주문 확인)와 화면(지도 카드)이 함께 씁니다.
// - 동물실은 동물실험 윤리교육, 생물안전 2등급 방은 생물안전 2등급 교육을 받고 만료 전인 사람만 들어갑니다. 교수도 같습니다(교육 기록이 있으면 들어갑니다).
// - 예약은 30분 단위로 08:00–22:00 사이, 같은 방 · 장비의 예약과 겹치지 않게 잡습니다.

export const ENTRY_COURSE = { animal: '동물실험 윤리교육', bsl2: '생물안전 2등급 교육' };
export const isBsl2 = use => /생물안전\s*2|BSL-?2/i.test(use || '');
// 이 방에 들어가려면 받아야 하는 교육(없으면 누구나 들어갑니다).
export const courseFor = (kind, use) => kind === 'animal' ? ENTRY_COURSE.animal : isBsl2(use) ? ENTRY_COURSE.bsl2 : null;

// 시간 예약을 받는 방(사무 · 보관 · 서버실은 받지 않습니다).
export const BOOKABLE_ROOMS = ['meeting', 'animal', 'wet', 'instrument', 'core'];
export const OPEN = '08:00', CLOSE = '22:00';
export const SLOTS = Array.from({ length: 29 }, (_, i) => String(8 + Math.floor(i / 2)).padStart(2, '0') + ':' + (i % 2 ? '30' : '00'));
export const onGrid = hm => SLOTS.includes(hm);
export const overlaps = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

// 이 사람이 이 교육을 받았고 아직 유효한지 봅니다. 같은 교육을 여러 번 받았으면 가장 늦게 끝나는 것을 봅니다.
export function entryOf(o, personId, course, today) {
  if (!course) return null;
  const mine = new Set(o.relations.filter(r => r.type === 'belongs_to' && r.to === personId && r.status === 'confirmed').map(r => r.from));
  const done = o.entities.filter(e => e.type === 'training' && e.status === 'confirmed' && mine.has(e.id) && e.attrs?.course === course)
    .sort((a, b) => String(b.attrs.expiry || '9999').localeCompare(String(a.attrs.expiry || '9999')))[0];
  if (!done) return { need: course, ok: false };
  const until = done.attrs.expiry || '';
  return until && until < today ? { need: course, ok: false, expired: until } : { need: course, ok: true, until };
}
export const entryText = x => !x ? '' : x.ok ? '들어갈 수 있어요 · ' + x.need + ' 이수' + (x.until ? '(만료 ' + x.until + ')' : '') : x.expired ? x.need + '이 ' + x.expired + '에 끝났어요. 다시 받아야 들어갈 수 있어요' : '들어가려면 ' + x.need + '이 필요해요';
