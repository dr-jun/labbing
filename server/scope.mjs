// 요청마다 "누구의 눈으로 보는가"를 정합니다(0.14.0). 계정이 고른 구성원(페르소나)의 권한으로 온톨로지를 걸러,
// 읽는 길(대화 답 · 화면에 보내는 상태)은 걸러 낸 온톨로지만 보게 하고, 바꾸는 길은 그 영역을 바꿀 수 있는지 먼저 확인합니다.
// 지금은 체험 방식입니다: 누구나 예시 연구실의 구성원 가운데 한 사람을 골라 그 사람으로 볼 수 있습니다.
// 실제 운영에서는 계정을 구성원 기록에 묶어야 합니다(초대할 때 사람을 지정). 그 연결은 아직 만들지 않았습니다.
import { ApiError, check } from './domain.mjs';
import { findIssues, dayOf } from '../shared/graph.mjs';
import { memoOn, isSettled, settle } from '../shared/memo.mjs';
import { accessOf, scopeOnto, isLead, roleOf, roleLevel, exceptionsOf, areaOfType, AREAS, AREA_LABEL, ROLES, LEAD, DEFAULT_ACCESS } from '../shared/access.mjs';

const people = w => w.onto.entities.filter(e => e.type === 'person' && e.status === 'confirmed');
export const personaOf = (w, memberId) => { const id = w.viewAs?.[memberId]; return id ? people(w).find(e => e.id === id) || null : null; };

// 그림이 정해지지 않은 사람(표나 말로 넣은 사람)은 이름으로 고릅니다(화면의 spriteOf와 같은 셈).
const avatarOf = name => 'p' + String([...name].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % 18 + 1).padStart(2, '0');
// 고를 수 있는 사람입니다. 직군을 대표하는 다섯 명(책임자 · 박사과정 · 연구인턴 · 행정 · 연구원)을 먼저 보여 주고 나머지는 '다른 사람'으로 둡니다.
const FEATURED = [LEAD, '박사과정', '연구인턴', '행정', '연구원'];
export function personas(w) {
  const list = people(w), first = new Set(FEATURED.map(role => list.find(p => roleOf(p) === role)?.id).filter(Boolean));
  // hidden · edits: 그 사람에게 안 보이는 영역 수와 바꿀 수 있는 영역 수(고르는 화면의 한 줄 설명에 씁니다).
  const tally = p => { const see = Object.values(accessOf(w.perm, p)); return { hidden: see.filter(l => l === 'none').length, edits: see.filter(l => l === 'edit').length }; };
  return list.map(p => ({ id: p.id, name: p.name, class: roleOf(p), role: p.attrs?.role || '', avatar: p.attrs?.avatar || avatarOf(p.name), featured: first.has(p.id), exceptions: exceptionsOf(w.perm, p).length, ...tally(p) }))
    .sort((a, b) => (b.featured - a.featured) || FEATURED.indexOf(a.class) - FEATURED.indexOf(b.class) || ROLES.indexOf(a.class) - ROLES.indexOf(b.class));
}

// 이 계정이 지금 보는 눈입니다. 아직 고르지 않았으면 null입니다.
// ws는 걸러 낸 온톨로지를 얹은 연구실이고, 읽는 길(대화 답)은 이것만 봅니다. see는 영역별 권한입니다.
export function scopeFor(w, memberId, accountRole) {
  const person = personaOf(w, memberId);
  if (!person) return null;
  const see = accessOf(w.perm, person);
  // 계정이 열람 전용이면 바꿀 수 있는 영역도 보기만 합니다.
  if (accountRole === 'viewer') for (const a of AREAS) if (see[a] === 'edit') see[a] = 'view';
  // 같은 온톨로지를 같은 권한으로 보는 요청은 걸러 낸 것을 함께 씁니다.
  const s = memoOn(w.onto, 'scope:' + AREAS.map(a => see[a][0]).join(''), () => { const made = scopeOnto(w.onto, { ...see }, (o, today) => memoOn(o, 'issues:' + today, () => findIssues(o, today))); if (isSettled(w.onto)) settle(made.onto); return made; });
  // 대화는 계정이 고른 사람마다 따로 둡니다(다른 사람으로 받은 답이 섞여 보이지 않게).
  const chatKey = memberId + '~' + person.id;
  return { person, see, lead: isLead(person), onto: s.onto, visible: s.visible, all: s.all, chatKey, ws: { ...w, onto: s.onto, see, persona: person, chatKey } };
}

// 책임자에게 보내는 권한 표입니다: 직군의 기본값과 지금 값, 사람마다의 예외, 다듬는 중인 영역.
export function permView(w) {
  const perm = w.perm || {};
  return {
    roles: Object.fromEntries(ROLES.map(r => [r, Object.fromEntries(AREAS.map(a => [a, roleLevel(perm, r, a)]))])),
    defaults: DEFAULT_ACCESS,
    people: Object.fromEntries(people(w).map(p => [p.id, { class: roleOf(p), access: accessOf(perm, p), exceptions: exceptionsOf(perm, p) }])),
    drafts: AREAS.filter(a => perm.drafts?.[a])
  };
}

// 바꾸는 일이 어느 영역의 일인지 봅니다. 'lead'는 책임자만 할 수 있는 일입니다.
const IMPORT_AREA = { stock: 'stock', people: 'people', equipment: 'equipment', project: 'project' };
function areasOfAction(w, type, p) {
  const o = w.onto, ent = id => o.entities.find(e => e.id === id), cat = id => { const e = ent(id); return e ? areaOfType(e.type) : null; };
  switch (type) {
    case 'doc.add': case 'run.plan': case 'review.extraction': return ['experiment'];
    case 'review.entity': case 'entity.update': case 'entity.review': case 'run.status': case 'run.qc': case 'run.science': case 'capture.apply': return [cat(p.id)];
    case 'review.relation': { const r = o.relations.find(x => x.id === p.id); return r ? [cat(r.from), cat(r.to)] : [null]; }
    case 'action.propose': { const i = findIssues(o, dayOf(o)).find(x => x.id === p.issueId); return [i?.action ? cat(i.action.target) : null]; }
    case 'action.approve': case 'action.reject': case 'action.execute': return [cat(o.actions.find(a => a.id === p.id)?.target)];
    case 'capture.undo': return [cat((w.captures || []).find(c => c.id === p.id)?.target)];
    case 'purchase.request': return ['stock'];
    // 0.23.0 예약은 자기 이름으로 잡는 일이라 그 방 · 장비를 볼 수 있으면 합니다(server/facility.mjs가 확인). 마우스 주문 요청은 시료 · 생물자원을 바꿀 수 있는 사람이.
    case 'booking.add': case 'booking.cancel': return [];
    case 'purchase.animal': return ['sample'];
    case 'import.apply': case 'import.resolve': case 'import.undo': { const imp = (w.imports || []).find(x => x.id === p.id); return [IMPORT_AREA[p.kind || imp?.kind] || null]; }
    // 0.15.0 연구실 배치(방 · 기기 · 가구 · 자리)는 장비 · 시설 영역의 일입니다.
    case 'lab.addroom': case 'lab.editroom': case 'lab.droproom': case 'lab.place': case 'lab.addequip': case 'lab.additem': case 'lab.dropitem': case 'lab.undo': return ['equipment'];
    case 'lab.floorplan': return ['equipment'];      // 0.17.0 도면 → 배치 초안(시작 · 적용 모두)
    // 0.22.0 격리 분석: 실행 · 재현 확인은 데이터를 볼 수 있으면 하고(/analysis 길이 확인), 결과를 기록으로 남기는 것은 데이터 영역을 바꿀 수 있는 사람만
    case 'analysis.run': case 'analysis.verify': return [];
    case 'analysis.save': return ['data'];
    case 'training.set': return [];               // 자기 학습 기록은 누구나 남깁니다
    case 'config.approve': case 'perm.role': case 'perm.person': case 'perm.draft': return 'lead';
    default: return [];                           // 분류표에 없는 작업은 뒤에서 거부합니다
  }
}
// 이 눈으로 이 일을 해도 되는지 확인합니다. 안 되면 이유를 말하고 멈춥니다.
export function guard(w, scope, type, p = {}) {
  check(scope, '누구로 볼지 먼저 골라 주세요.', 409);
  const need = areasOfAction(w, type, p);
  if (need === 'lead') { check(scope.lead, '책임자만 할 수 있는 일입니다.', 403); return; }
  for (const area of need) {
    // 대상을 찾지 못한 경우는 뒤의 작업이 '찾을 수 없습니다'로 답합니다.
    if (!area) continue;
    if (scope.see[area] === 'none') throw new ApiError(AREA_LABEL[area] + ' 영역은 볼 권한이 없습니다.', 403);
    if (scope.see[area] !== 'edit') throw new ApiError(AREA_LABEL[area] + ' 영역은 볼 수만 있습니다. 바꿀 권한이 없습니다.', 403);
  }
}
