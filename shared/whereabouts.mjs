// 누가 어디에서 무엇을 하고 있나(0.24.0 뒤 고침 11). 대화 답("애들 다 출근했어?"), 연구실 화면의 사람 줄, 지도의 사람 자리가 모두 이 셈을 씁니다.
// 위치를 추적하지 않습니다. 세 가지만 씁니다: ① 각자 알린 상태(출근 · 재택 · 외근 · 휴가 · 퇴근과 한 줄) ② 오늘의 예약 ③ 실행 중인 기록.
// 예시 연구실에는 오늘의 출근 예시를 넣어 둡니다(example: true). 빈 연구실에서는 알린 사람만 나오고, 나머지는 '아직'입니다.
import { INSTRUMENT_TYPES } from './schema.mjs';

export const PRESENCE = ['in', 'home', 'out', 'off', 'left', 'none'];
export const PRESENCE_LABEL = { in: '출근', home: '재택', out: '외근', off: '휴가', left: '퇴근', none: '아직' };
// 예시 연구실의 오늘입니다. room은 방 이름의 앞부분(호실 앞)입니다.
const EXAMPLE = {
  '김 교수': ['in', '08:31', '교수실', '연구비 변경 서류 검토'], '김하늘': ['in', '08:12', '분자실험실', 'ELISA 판 읽기'], '오세린': ['in', '08:55', '분자실험실', 'RNA 추출'], '정우람': ['home', '09:20', '', ''],
  '박지민': ['in', '09:05', '', ''], '이수아': ['in', '08:47', '조직실', '피부 조직 절편 만들기'], '최민재': ['in', '08:36', '', ''], '강태윤': ['in', '08:40', '영상실', '공초점 사진 정리'],
  '유다온': ['in', '10:15', '', ''], '문예린': ['in', '08:58', '세포배양실', '오가노이드 배지 갈기'], '배준호': ['off', '', '', '하루 휴가'], '신가은': ['none', '', '', '오후 1시에 온다고 알림'],
  '홍지후': ['in', '09:10', '조직실', '염색 실습'], '송미경': ['in', '08:20', '시료보관실', '시약 재고 확인'], '임현우': ['in', '07:50', '동물실험실', '케이지 점검'], '서지안': ['in', '09:30', '서버실', ''],
  '노은정': ['in', '08:50', '행정실', '연구비 정산'], '권소연': ['out', '10:00', '', '학교 구매팀 방문']
};
const plain = n => String(n || '').replace(/\s*\([^)]*\)\s*$/, '');

// see: 볼 수 있는 객체인지(권한). 볼 수 없는 장비 · 실행의 이름은 내보내지 않습니다.
export function whereabouts(w, layout, today, see = () => true) {
  const o = w.onto, live = e => e && e.status === 'confirmed', byId = new Map(o.entities.map(e => [e.id, e]));
  const people = o.entities.filter(e => e.type === 'person' && live(e)), roomNamed = name => name && Object.keys(layout?.rooms || {}).map(id => byId.get(id)).find(e => e && plain(e.name) === name);
  const out = new Map(), inn = new Map();
  for (const r of o.relations) if (r.status === 'confirmed' && ['reserves', 'reserved_by', 'performed_by', 'uses', 'job_of', 'runs_on'].includes(r.type)) { (out.get(r.from) || out.set(r.from, []).get(r.from)).push(r); if (r.type === 'job_of') (inn.get(r.to) || inn.set(r.to, []).get(r.to)).push(r); }
  const to = (id, type) => (out.get(id) || []).filter(r => r.type === type).map(r => byId.get(r.to)).filter(live);
  // 오늘의 예약과 실행(오늘 날짜이거나 아직 실행 중)
  const booked = new Map(), running = new Map();
  for (const e of o.entities) {
    if (!live(e)) continue;
    if (e.type === 'reservation' && String(e.attrs.start || '').startsWith(today)) { const who = to(e.id, 'reserved_by')[0], what = to(e.id, 'reserves')[0]; if (who && what) (booked.get(who.id) || booked.set(who.id, []).get(who.id)).push({ what, start: e.attrs.start.slice(11), end: String(e.attrs.end || '').slice(11) }); }
    if (e.type === 'run' && (e.attrs.status === '실행' || e.attrs.date === today)) { const who = to(e.id, 'performed_by')[0]; if (who) (running.get(who.id) || running.set(who.id, []).get(who.id)).push({ run: e, on: to(e.id, 'uses').find(x => INSTRUMENT_TYPES.includes(x.type)) || (inn.get(e.id) || []).flatMap(j => to(j.from, 'runs_on'))[0] }); }
  }
  const said = w.presence?.day === today ? w.presence.by || {} : {};
  const list = people.map(p => {
    const mine = said[p.id], ex = !mine && w.demo ? EXAMPLE[p.name] : null;
    const base = mine || (ex ? { state: ex[0], at: ex[1], room: roomNamed(ex[2])?.id || '', note: ex[3] } : { state: 'none', at: '', room: '', note: '' });
    const bk = (booked.get(p.id) || []).sort((a, b) => a.start.localeCompare(b.start))[0], rn = (running.get(p.id) || []).sort((a, b) => b.run.attrs.date.localeCompare(a.run.attrs.date))[0];
    const here = base.state === 'in', seat = layout?.spots?.[p.id]?.room || '';
    // 하는 일: 스스로 적은 말이 먼저이고, 없으면 오늘의 예약, 그다음 실행 중인 기록입니다.
    let doing = base.note || '', using = '', from = doing ? 'said' : '';
    if (here && bk && !(mine && mine.note)) { const ok = see(bk.what.id); doing = (ok ? plain(bk.what.name) : '장비') + ' ' + bk.start + '–' + bk.end; from = 'booking'; using = ok && bk.what.type !== 'room' ? bk.what.id : ''; }
    else if (!doing && rn && see(rn.run.id)) { doing = rn.run.name + ' ' + (rn.run.attrs.class === '계산 실행' ? '계산 돌리는 중' : '실험 중'); from = 'run'; if (here && rn.on && rn.run.attrs.date === today) using = rn.on.id; }
    const at = !here ? '' : base.room && !using ? base.room : using && layout?.spots?.[using]?.room || (bk && from === 'booking' && bk.what.type === 'room' ? bk.what.id : '') || base.room || seat, room = at && byId.get(at);
    return { id: p.id, name: p.name, class: p.attrs.class || '', state: base.state, at: base.at || '', room: room && see(room.id) ? { id: room.id, name: plain(room.name) } : null, doing, from, using, desk: here && !!at && at === seat && !using, ...(mine ? { self: true } : ex ? { example: true } : {}), ...(bk && from !== 'booking' && see(bk.what.id) ? { next: plain(bk.what.name) + ' ' + bk.start + '–' + bk.end } : {}) };
  });
  return list;
}
// 상태마다의 수와, 묻는 말에 먼저 보일 순서(책임자가 먼저 알고 싶은 것: 아직 안 온 사람 → 밖에 있는 사람 → 연구실 사람)
export const countsOf = list => Object.fromEntries(PRESENCE.map(s => [s, list.filter(x => x.state === s).length]));
const ORDER = { none: 0, off: 1, out: 2, home: 3, in: 4, left: 5 };
export const sortPresence = list => [...list].sort((a, b) => ORDER[a.state] - ORDER[b.state] || Number(a.desk) - Number(b.desk) || String(a.room?.name || '').localeCompare(String(b.room?.name || ''), 'ko') || a.name.localeCompare(b.name, 'ko'));
// "연구실 14명 · 재택 1명 · 외근 1명 · 휴가 1명 · 아직 1명"
export const countLine = list => { const c = countsOf(list); return [['in', '출근'], ['home', '재택'], ['out', '외근'], ['off', '휴가'], ['left', '퇴근'], ['none', '아직']].filter(([k]) => c[k]).map(([k, l]) => l + ' ' + c[k] + '명').join(' · '); };
