// 날마다 묻는 네 가지를 규칙으로 바로 답합니다(0.24.0 뒤 고침 11, 공동연구자 의견). AI를 부르지 않습니다.
//   누가 어디에서 무엇을 하나(presence) · 시약을 얼마나 자주 썼나(usage) · 유효기간이 곧 끝나는 것(expiring) · 새 실험노트(notes)
// 근무 상태는 각자 알린 것만 씁니다(위치를 추적하지 않습니다). "나 출근했어"라고 말하거나 연구실 화면에서 고르면 바뀝니다.
import { check, textField, enumField, stamp, audit } from './domain.mjs';
import { syncLayout } from '../shared/lab-layout.mjs';
import { dayOf, view } from '../shared/graph.mjs';
import { whereabouts, countLine, countsOf, PRESENCE, PRESENCE_LABEL } from '../shared/whereabouts.mjs';
import { usageReport, isSoon, daysLeft, usesOf, lastLine, SOON_DAYS } from '../shared/usage.mjs';
import { isLead } from '../shared/access.mjs';
import { josa, nim } from '../shared/text.mjs';
import { notebookNews, notebookList, labNow } from './notebook.mjs';

const plain = n => String(n || '').replace(/\s*\([^)]*\)\s*$/, '');
const layoutOf = w => syncLayout(w.layout || null, w.onto.entities).layout;
export const presenceView = (w, sc) => whereabouts(w, layoutOf(w), dayOf(w.onto), id => sc.all || sc.visible.has(id));
export const DAILY = ['presence', 'usage', 'expiring', 'notes'];

// ───────── 알아듣기 ─────────
const STATE_WORD = [['left', /퇴근/], ['home', /재택|집에서\s*(일|근무)/], ['off', /휴가|연차|쉬는\s*날|쉽니다|쉴게/], ['out', /외근|밖에\s*나/], ['in', /출근|도착했|나왔어|왔습니다/]];
export function readDaily(message, g) {
  const q = String(message).replace(/\s*\([^()]*\)\s*$/, '').trim(), people = g.nodes.filter(n => n.type === 'person');
  if (/(에게|한테|께)\s*[^?]*?(라고|다고|달라고|자고|냐고)?\s*(알려|전해|전달|말해|물어)/.test(q) && !/(나|저|내)(에게|한테)/.test(q)) return null;
  const who = people.find(p => q.includes(p.name)) || people.find(p => message !== q && message.includes('(' + p.name)) || null;
  const asking = /[?？]\s*$|(냐|니|나요|을까|는지|은지|지)[.?!]*$|누가|누구|어디|몇\s*명|알려|보여|현황|정리/.test(q);
  // ① 내 상태 알리기: "출근했어" · "오늘 재택이야" · "나 지금 조직실에서 절편 만드는 중"
  if (!asking && !who && q.length <= 60) {
    const hit = STATE_WORD.find(([, re]) => re.test(q)), rooms = g.nodes.filter(n => n.type === 'room'), room = rooms.find(r => q.includes(plain(r.name)));
    if (hit && /^(나|저|난|전|오늘|지금|방금|이제|먼저|출근|퇴근|재택|휴가|연차|외근|도착|좀|네|응|\s|는|은|,|\.)+/.test(q) && /(했어|했습니다|했음|함|해요|할게|합니다|이야|이에요|입니다|예요|야|요|중|간다|갑니다|나왔|왔|나가|쉴게|쉽니다)[요.!~ ]*/.test(q) && !/(했|왔)(던|는데)|때문|신청|계획|기록/.test(q)) return { intent: 'presence', set: { state: hit[0], room: room?.id || '', note: '' } };
    const doing = q.match(/^(?:나는?|저는?|난|전)?\s*(?:지금|이제)\s*(.+?)(?:에서|에)\s+(.+?)\s*(?:하는\s*중|하고\s*있어|하고\s*있습니다|중)(?:이야|이에요|입니다|요)?[.!~]*$/);
    if (doing && room) return { intent: 'presence', set: { state: 'in', room: room.id, note: (doing[2].replace(/\s*중$/, '') + ' 중').slice(0, 40) } };
  }
  // ② 누가 어디에서 뭐 하나. 방을 짚어 물으면 그 방에 있는 사람만 답합니다.
  const at = g.nodes.filter(n => n.type === 'room' && q.includes(plain(n.name))).sort((a, b) => plain(b.name).length - plain(a.name).length)[0];
  if (at) { const r = plain(at.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (new RegExp(r + '\\s*(에는|에선|에서|에|엔|은|는)?\\s*(지금\\s*|오늘\\s*)?(누가|누구|몇\\s*명|사람(이|은)?\\s*(있|없)|아무도|비었|비어)').test(q) || new RegExp('(누가|누구|몇\\s*명(이|은)?|아무도|사람)\\s*(지금\\s*)?' + r + '\\s*에\\s*(서|있|나와)').test(q)) return { intent: 'presence', person: null, room: at.id }; }
  const crowd = /(다들|애들|모두|전부|다\s|학생|사람들|구성원|연구원들|멤버|누가|누구|몇\s*명|오늘|지금|현황|기록|명단)/;
  if (/출근|퇴근\s*(했|안)|재택\s*(은|는|이|하|인)|휴가\s*(간|인|중|누)/.test(q) && (crowd.test(q) || asking) && !/교육|규정|신청\s*방법|시간표/.test(q)) return { intent: 'presence', person: who?.id || null };
  if (/(누가|다들|애들|모두|학생들|사람들|구성원들?|연구원들)\s*(은|는|이|가)?\s*(지금\s*|오늘\s*)?(어디|뭐\s*(하|해)|뭘\s*(하|해)|무엇을|연구실에|나와|나왔|왔)/.test(q) || /근무\s*(현황|상태)|연구실에\s*(지금\s*)?(누가|누구|몇\s*명)|(누가|누구)\s*.{0,8}(연구실에\s*)?(나와|있어|있나|있냐|있지)/.test(q) && /연구실|지금|오늘|나와/.test(q)) return { intent: 'presence', person: null };
  if (who && /(어디\s*(에\s*)?(있|야|예요|에요|가|서)|지금\s*뭐\s*(해|하)|뭐\s*하고\s*있|출근했|왔어|왔나|자리에\s*있)/.test(q) && !/어제|최근|지난|요즘|논문|데이터/.test(q)) return { intent: 'presence', person: who.id };
  // ③ 시약 사용 정리(월별 · 과제별)
  const reagentWord = /시약|항체|키트|소모품|물품|재료/.test(q);
  if (reagentWord && /(자주|많이|덜|잘\s*안|거의\s*안|안\s*쓰|그렇지\s*않|사용량|사용\s*(현황|빈도|내역|횟수|통계|보고|정리)|쓴\s*(횟수|양|내역)|월별|달별|월간|매달|(과제|프로젝트)\s*(별|단위))/.test(q) && !/(다|모두)\s*썼(어|네|다)|남았(어|다|네)/.test(q)) {
    const n = q.match(/(\d{1,2})\s*(개월|달)/), project = g.nodes.find(p => p.type === 'project' && new RegExp(p.name.split(' · ')[0] + '(?!\\d)', 'i').test(q));
    return { intent: 'usage', months: n ? Math.min(14, Math.max(1, Number(n[1]))) : /이번\s*달/.test(q) ? 1 : /올해|1년|일\s*년|작년|전체/.test(q) ? 12 : 6, project: project?.id || null };
  }
  // ④ 유효기간이 곧 끝나는 것
  if (/(유효|유통|사용)\s*(기간|기한)/.test(q) && /(임박|다가|얼마\s*안|곧|가까|이번\s*주|다음\s*주|일주일|한\s*주|1주|7일|끝나|끝날|지난|지나|만료|있어|알려|보여|확인)/.test(q) && !g.nodes.some(n => ['lot', 'reagent'].includes(n.type) && q.toLowerCase().includes(n.name.toLowerCase()))) return { intent: 'expiring' };
  // ⑤ 실험노트
  if (/(실험|연구)\s*노트/.test(q) && /(보여|확인|볼|새로|올라|냈|제출|누가|안\s*(쓴|낸|냈|썼)|밀린|검토|있어|있나|있냐|목록|알려|잠|서명|작성했|썼어)/.test(q) && !/(구조화|초안|써\s*줘|작성해|만들어|넣어|등록|저장|적어|논문|비교|어떻게\s*써)/.test(q)) {
    const run = [...g.nodes].filter(n => n.type === 'run' && new RegExp(n.name + '(?![-\\d])').test(q)).sort((a, b) => b.name.length - a.name.length)[0];
    return { intent: 'notes', run: run?.id || null, person: who?.id || null };
  }
  return null;
}

// ───────── 답 ─────────
const scopeOfWs = w => ({ person: w.persona, see: w.see || { experiment: 'edit' }, lead: w.persona ? isLead(w.persona) : true, all: true, visible: new Set() });
const namesOf = list => list.slice(0, 4).map(x => x.name).join(', ') + (list.length > 4 ? ' 외 ' + (list.length - 4) + '명' : '');
export function personLine(x) {
  const place = x.room ? x.room.name : '';
  if (x.state === 'in') return josa(nim(x.name), '은/는') + (x.at ? ' ' + x.at + '에 출근해서' : '') + ' 지금 ' + (place ? place + '에 있어요.' : '연구실에 있어요.') + (x.doing ? ' 하는 일: ' + x.doing + (x.from === 'booking' ? ' 예약' : '') + '.' : '');
  if (x.state === 'none') return josa(nim(x.name), '은/는') + ' 아직 출근을 알리지 않았어요.' + (x.doing ? ' ' + x.doing + '.' : '');
  return josa(nim(x.name), '은/는') + ' ' + { home: '오늘 재택이에요', out: '지금 외근 중이에요', off: '오늘 휴가예요', left: '퇴근했어요' }[x.state] + (x.state === 'left' && x.at ? '(' + x.at + ')' : '') + '.' + (x.doing ? ' ' + x.doing + '.' : '');
}
export function dailyReply(w, routed, today) {
  const g = view(w.onto);
  if (routed.intent === 'presence') {
    const list = whereabouts(w, layoutOf(w), today);
    if (routed.set) { const me = list.find(x => x.id === w.persona?.id), s = routed.set.state; return { text: { in: '출근으로 적었어요.', home: '재택으로 적었어요.', out: '외근으로 적었어요.', off: '휴가로 적었어요.', left: '퇴근으로 적었어요. 수고하셨어요.' }[s] + (me?.room && s === 'in' ? ' 지금 있는 곳은 ' + me.room.name + (me.doing ? ', 하는 일은 ' + josa(me.doing, '으로/로') : '') + ' 보여요.' : ''), card: { kind: 'presence', id: w.persona?.id } }; }
    if (routed.person) { const x = list.find(y => y.id === routed.person); if (x) return { text: personLine(x), card: { kind: 'presence', id: x.id }, suggestions: ['애들 다 출근했어?'] }; }
    if (routed.room) {
      const room = plain(g.byId.get(routed.room)?.name), here = list.filter(x => x.state === 'in' && x.room?.id === routed.room), next = list.filter(x => x.next && here.every(y => y.id !== x.id) && x.next.startsWith(room + ' '));
      const text = !here.length ? '지금 ' + room + '에 있다고 알린 사람은 없어요.' : here.length === 1 ? '지금 ' + room + '에는 ' + nim(here[0].name) + '이 있어요.' + (here[0].doing ? ' 하는 일: ' + here[0].doing + (here[0].from === 'booking' ? ' 예약' : '') + '.' : '') : '지금 ' + room + '에는 ' + here.length + '명이 있어요. ' + namesOf(here) + '.';
      return { text: text + (next.length ? ' 오늘 ' + next.map(x => nim(x.name)).join(', ') + ' 예약이 있어요.' : ''), card: { kind: 'presence', room: routed.room }, suggestions: ['애들 다 출근했어?'] };
    }
    const c = countsOf(list), known = list.length - c.none, by = s => list.filter(x => x.state === s);
    if (!known) return { text: '오늘 출근을 알린 사람이 아직 없어요. 각자 "출근했어"라고 말하거나 연구실 화면에서 고르면 여기에 모여요.', card: { kind: 'presence' } };
    const rest = [['none', '아직 안 온 사람'], ['off', '휴가'], ['out', '외근'], ['home', '재택'], ['left', '퇴근']].filter(([s]) => c[s]).map(([s, l]) => l + ' ' + namesOf(by(s)));
    const places = [...by('in').reduce((m, x) => { const k = x.room?.name || '연구실'; return m.set(k, (m.get(k) || 0) + 1); }, new Map())].sort((a, b) => b[1] - a[1]);
    return { text: (c.in === list.length ? '네, ' + list.length + '명 모두 출근했어요.' : list.length + '명 가운데 ' + c.in + '명이 출근했어요.') + (rest.length ? ' ' + rest.join(', ') + '.' : '') + (places.length > 1 ? '\n지금은 ' + places.slice(0, 3).map(([n, k]) => n + ' ' + k + '명').join(', ') + ' 순으로 많이 있어요.' : ''), card: { kind: 'presence' }, suggestions: [by('in').find(x => x.using)?.name].filter(Boolean).map(n => n + ' 지금 뭐 해?') };
  }
  if (routed.intent === 'usage') {
    const r = usageReport(g, today, { months: routed.months || 6, project: routed.project || null }), first = r.rows.find(x => x.id === r.often[0]), stale = r.rows.find(x => x.id === r.rare[0]);
    if (!r.runs) return { text: '그 기간에 시약을 쓴 실행 기록이 없어요.' };
    return { text: (r.project ? r.project.split(' · ')[0] + ' 과제에서 ' : '') + (r.months.length > 1 ? '최근 ' + r.months.length + '달 동안 ' : '이번 달에 ') + '실행 ' + r.runs.toLocaleString() + '건이 시약 ' + r.used + '종을 썼어요. 가장 자주 쓴 것은 ' + first.name + '(' + first.total + '건)이에요.' + (stale && !r.project ? ' 재고가 있는데 거의 안 쓴 시약은 ' + r.rare.length + '종이에요(' + r.rows.filter(x => r.rare.includes(x.id)).slice(0, 2).map(x => x.name).join(', ') + ' 등).' : '') + '\n보고서를 열면 달마다, 과제마다 나눠 볼 수 있어요.', card: { kind: 'usage', months: r.months.length, project: routed.project || undefined }, suggestions: ['유효기간 임박한 시약 있어?'] };
  }
  if (routed.intent === 'expiring') {
    const lots = g.nodes.filter(n => n.type === 'lot' && Number(n.attrs?.quantity) > 0 && !n.flags?.usage && n.attrs?.expiry), soon = lots.filter(l => isSoon(l, today)).sort((a, b) => a.attrs.expiry.localeCompare(b.attrs.expiry)), past = lots.filter(l => l.attrs.expiry < today);
    if (!soon.length && !past.length) return { text: SOON_DAYS + '일 안에 유효기간이 끝나는 시약은 없어요. 재고가 남았는데 이미 지난 것도 없어요.' };
    const one = soon[0], left = one && daysLeft(one.attrs.expiry, today);
    return { text: (soon.length ? '일주일 안에 유효기간이 끝나는 Lot이 ' + soon.length + '개예요. 가장 급한 것은 ' + one.name + '(' + (left ? left + '일 남음' : '오늘까지') + ')이고, ' + lastLine(usesOf(g, one.id, today)) + '.' : '일주일 안에 끝나는 것은 없어요.') + (past.length ? ' 이미 지났는데 재고가 남은 것도 ' + past.length + '개 있어요.' : ''), card: { kind: 'expiring' }, suggestions: ['자주 쓰는 시약과 안 쓰는 시약을 월별, 과제별로 정리해 줘'] };
  }
  // notes
  const sc = scopeOfWs(w);
  if (sc.see.experiment === 'none') return { text: '실험노트는 볼 권한이 없어요. 실험 영역을 볼 수 있는 사람에게 물어봐 주세요.' };
  if (routed.run) { const n = notebookList(w, sc).entries.find(x => x.run === routed.run); return n ? { text: n.title + '의 실험노트예요. ' + nim(n.authorName) + '이 썼고 지금은 ' + { draft: '초안이에요.', submitted: '확인을 기다리고 있어요.', witnessed: '다른 사람이 확인했어요.', locked: '확인이 끝나 잠겨 있어요.' }[n.status], card: { kind: 'note', id: n.id } } : { text: '그 실행에는 아직 실험노트가 없어요.' }; }
  if (routed.person) { const p = g.byId.get(routed.person), mine = notebookList(w, sc).entries.filter(x => x.author === routed.person), draft = mine.filter(x => x.status === 'draft').length; return { text: nim(p.name) + '의 실험노트는 ' + mine.length.toLocaleString() + '장이에요.' + (mine[0] ? ' 가장 새것은 ' + mine[0].title + '(' + mine[0].date + ')예요.' : '') + (draft ? ' 아직 안 낸 초안이 ' + draft + '장 있어요.' : ''), card: { kind: 'notes', ids: mine.slice(0, 5).map(x => x.id), rows: mine.slice(0, 5).map(rowOf), author: p.id } }; }
  const n = notebookNews(w, sc), all = notebookList(w, sc).entries, todo = all.filter(x => x.todo), fresh = n.news.length ? n.news.map(x => all.find(y => y.id === x.id)).filter(Boolean) : all.filter(x => x.status === 'submitted').slice(0, 5), late = all.filter(x => x.status === 'draft');
  return { text: (sc.lead && n.news.length ? '어제부터 새로 낸 실험노트가 ' + n.news.length + '장이에요. ' : '') + '내가 할 일은 ' + todo.length + '장이에요.' + (late.length ? ' 아직 초안인 노트는 ' + late.length + '장이에요(' + namesOf([...new Map(late.map(x => [x.author, { name: x.authorName }])).values()]) + ').' : ''), card: { kind: 'notes', rows: fresh.slice(0, 6).map(rowOf) } };
}
const rowOf = x => ({ id: x.id, title: x.title, authorName: x.authorName, date: x.date, status: x.status });

// ───────── 내 상태 바꾸기 ─────────
export function presenceAction(w, sc, actor, type, p = {}) {
  if (type === 'presence.set') {
    const day = dayOf(w.onto), state = enumField(p.state, PRESENCE.filter(s => s !== 'none'), '근무 상태'), note = textField(p.note || '', '지금 하는 일', 60, false);
    const room = p.room ? w.onto.entities.find(e => e.id === p.room && e.type === 'room' && e.status === 'confirmed') : null;
    check(!p.room || room, '방을 찾을 수 없습니다.', 404);
    if (w.presence?.day !== day) w.presence = { day, by: {} };
    const prev = w.presence.by[sc.person.id], at = labNow(w).slice(11);
    w.presence.by[sc.person.id] = { state, at: prev && prev.state === state ? prev.at : at, room: state === 'in' ? room?.id || '' : '', note, saidAt: stamp() };
    audit(w, actor, sc.person.id, '근무 상태', sc.person.name + ' · ' + PRESENCE_LABEL[state] + (room ? ' · ' + plain(room.name) : '') + (note ? ' · ' + note : ''));
    return sc.person.id;
  }
  check(false, '지원하지 않는 작업입니다.');
}
export { countLine };
