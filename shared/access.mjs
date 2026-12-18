// 누가 무엇을 보는가(0.14.0). 온톨로지의 영역 16개마다 사람이 '바꿀 수 있음 · 볼 수 있음 · 안 보임' 가운데 무엇인지 정합니다.
// 정하는 순서는 네 겹입니다: ① 직군의 기본 표 → ② 책임자가 고친 직군 값 → ③ 그 사람에게만 준 예외 → ④ '다듬는 중'인 영역.
// 책임자(교수)는 언제나 전부 바꿀 수 있습니다. 서버가 이 표로 객체 · 관계 · 기록 · 문제 · 대화 답을 걸러 보내고, 화면은 받은 것만 그립니다.
import { CATEGORIES, CLASSES, TYPES, TERMS } from './schema.mjs';

export const AREAS = CATEGORIES.map(c => c.id);
export const AREA_LABEL = Object.fromEntries(CATEGORIES.map(c => [c.id, c.label]));
export const ROLES = CLASSES.person;            // 교수 · 박사후연구원 · 박사과정 · 석사과정 · 연구원 · 연구인턴 · 행정
export const LEAD = '교수';                      // 책임자
export const LEVELS = ['none', 'view', 'edit'];
export const LEVEL_LABEL = { none: '안 보임', view: '볼 수 있음', edit: '바꿀 수 있음' };
export const areaOfType = type => TYPES[type]?.cat || null;

const E = 'edit', V = 'view', N = 'none';
// 영역 순서: 구성원 · 연구 과제 · 정부과제 · 구매와 연구비 · 규정과 안전 | 시료 · 시약과 재고 · 장비와 시설 | 실험 · 이미징 · 서버 · 데이터 | 논문 · 학회 · 발표와 강의 · 지식재산과 계약
const row = (...levels) => Object.fromEntries(AREAS.map((a, i) => [a, levels[i]]));
// 직군의 기본 표입니다. 책임자는 전부, 실험하는 사람은 실험 자원과 산출을 바꾸고 운영은 봅니다.
// 연구인턴은 구매 · 연구비, 정부과제, 투고 전 논문, 지식재산 · 계약이 안 보이고 나머지는 보기만 합니다. 행정은 운영을 다루고 실험 · 이미징 · 데이터는 안 보입니다.
export const DEFAULT_ACCESS = {
  '교수':        row(E, E, E, E, E,  E, E, E,  E, E, E, E,  E, E, E, E),
  '박사후연구원': row(V, E, E, V, V,  E, E, E,  E, E, E, E,  E, E, E, V),
  '박사과정':    row(V, V, V, V, V,  E, E, E,  E, E, E, E,  E, E, E, N),
  '석사과정':    row(V, V, N, N, V,  E, E, V,  E, E, V, E,  V, V, E, N),
  '연구원':      row(V, V, V, V, E,  E, E, E,  E, E, E, E,  V, V, V, N),
  '연구인턴':    row(V, V, N, N, V,  V, V, V,  V, V, V, V,  N, V, V, N),
  '행정':        row(V, V, E, E, V,  N, V, V,  N, N, N, N,  N, E, V, V)
};
export const emptyPerm = () => ({ roles: {}, people: {}, drafts: {} });
// 직군을 모르는 사람은 가장 좁은 직군(연구인턴)의 표를 따릅니다.
export const roleOf = person => ROLES.includes(person?.attrs?.class) ? person.attrs.class : '연구인턴';
export const isLead = person => roleOf(person) === LEAD;
// 직군의 지금 값(기본 표에 책임자가 고친 값을 얹은 것)
export const roleLevel = (perm, role, area) => role === LEAD ? E : perm?.roles?.[role]?.[area] || DEFAULT_ACCESS[role][area];

// 한 사람의 영역별 권한입니다. { 영역: 'edit' | 'view' | 'none' }
export function accessOf(perm, person) {
  const role = roleOf(person), lead = role === LEAD, out = {};
  for (const a of AREAS) {
    let level = lead ? E : perm?.people?.[person.id]?.[a] || roleLevel(perm, role, a);
    // 다듬는 중인 영역은 그 영역을 바꿀 수 있는 사람에게만 보입니다.
    if (!lead && perm?.drafts?.[a] && level !== E) level = N;
    out[a] = level;
  }
  return out;
}
// 그 사람에게만 준 예외(직군 값과 다른 칸)입니다.
export const exceptionsOf = (perm, person) => Object.entries(perm?.people?.[person.id] || {}).filter(([a, l]) => l !== roleLevel(perm, roleOf(person), a)).map(([area, level]) => ({ area, level, base: roleLevel(perm, roleOf(person), area) }));

// 문제의 설명에서, 볼 수 없는 객체를 말한 문장을 뺍니다("구매 요청 PO-2026-029(승인 대기)." 같은 문장).
const TOKEN = /\b[A-Z][A-Z0-9]{0,3}-\d{2,5}(?:-\d{1,3})?\b/;
function withoutHidden(text, hidden) {
  const marks = hidden.flatMap(e => [e.name, e.name.split(' · ')[0], e.name.match(TOKEN)?.[0]]).filter(x => x && x.length >= 3);
  if (!marks.length) return text;
  return String(text).split(/(?<=\.)\s+/).filter(s => !marks.some(m => s.includes(m))).join(' ');
}

// 권한으로 걸러 낸 온톨로지입니다. 객체는 원본과 같은 것을 가리키므로(얕게 거름) 원본에 반영한 변경이 그대로 보입니다.
// 돌려주는 것에는 issuesView가 붙어 있어, 이 온톨로지로 문제를 찾으면 전체에서 찾은 뒤 볼 수 있는 것만 남깁니다
// (걸러 낸 쪽에서 다시 계산하면 "구매 요청이 아직 없습니다"처럼 틀린 말이 나올 수 있기 때문입니다).
export function scopeOnto(onto, access, findIssues) {
  const all = Object.values(access).every(l => l !== N);
  const sees = e => access[areaOfType(e.type)] !== N;
  const entities = all ? onto.entities : onto.entities.filter(sees), visible = new Set(entities.map(e => e.id));
  const relations = all ? onto.relations : onto.relations.filter(r => visible.has(r.from) && visible.has(r.to));
  // 기록(자료)은 거기서 나온 객체 가운데 볼 수 있는 것이 하나라도 있으면 보입니다. 아직 구조화하지 않은 기록은 실험을 볼 수 있으면 보입니다.
  let documents = onto.documents;
  if (!all) {
    const seen = new Set(), known = new Set();
    for (const e of onto.entities) for (const s of e.sources || []) { known.add(s.docId); if (visible.has(e.id)) seen.add(s.docId); }
    documents = onto.documents.filter(d => seen.has(d.id) || (!known.has(d.id) && access.experiment !== N));
  }
  const docs = new Set(documents.map(d => d.id));
  const scoped = {
    ...onto, entities, relations, documents,
    extractions: all ? onto.extractions : onto.extractions.filter(x => docs.has(x.docId)),
    actions: all ? onto.actions : onto.actions.filter(a => visible.has(a.target))
  };
  const cache = new Map();
  Object.defineProperty(scoped, 'issuesView', { enumerable: false, value: today => {
    if (cache.has(today)) return cache.get(today);
    const byId = new Map(onto.entities.map(e => [e.id, e]));
    const list = findIssues(onto, today).filter(i => access[i.area] !== N).map(i => {
      const hidden = i.nodes.filter(id => !visible.has(id));
      if (!hidden.length) return i;
      // 문제의 주인공(첫 객체나 조치 대상)을 볼 수 없으면 문제도 보이지 않습니다. 곁가지만 볼 수 없으면 그 부분만 뺍니다.
      if (hidden.includes(i.nodes[0]) || (i.action && !visible.has(i.action.target))) return null;
      return { ...i, nodes: i.nodes.filter(id => visible.has(id)), detail: withoutHidden(i.detail, hidden.map(id => byId.get(id)).filter(Boolean)) };
    }).filter(Boolean);
    cache.set(today, list); return list;
  } });
  return { onto: scoped, visible, all };
}

// 말이 가리키는 영역입니다(대상 이름 없이 "연구비 얼마 남았어?"처럼 물었을 때).
// 영역 이름의 낱말("구매 · 연구비"의 '연구비')이 있으면 그 영역으로 보고, 없으면 용어 사전의 낱말(특허 → 지식재산 · 계약)로 찾습니다.
const NAME_WORDS = CATEGORIES.flatMap(c => c.label.split(' · ').filter(w => w.length >= 2).map(w => [w.toLowerCase(), c.id]));
const TERM_WORDS = Object.entries(TERMS).flatMap(([type, t]) => areaOfType(type) ? (t.synonyms || []).filter(w => w.length >= 2).map(w => [w.toLowerCase(), areaOfType(type)]) : []);
export function areasIn(message) {
  const q = String(message).toLowerCase(), hit = words => [...new Set(words.filter(([w]) => q.includes(w)).map(([, a]) => a))];
  const byName = hit(NAME_WORDS);
  return byName.length ? byName : hit(TERM_WORDS);
}
