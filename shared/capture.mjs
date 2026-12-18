// 그냥 던지기: 말에서 '달라진 사실'을 읽습니다(0.13.0). 형식 없이 한 말에서 재고(다 씀 · 몇 개 남음)와 장비 상태(이상 · 고침)를 알아봅니다.
// 여기서는 읽기만 합니다. 바꾸는 일은 server/ontology.mjs의 capture.apply가 하고, 되돌릴 수 있게 이전 값을 남깁니다.
// 원칙: 대상이 애매하면 추측하지 않고 후보를 돌려줍니다. 기록에 없는 것은 없다고 답하게 합니다. 질문은 사실 보고로 읽지 않습니다.
import { INSTRUMENT_TYPES, TYPES } from './schema.mjs';

const KNUM = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
// 낱개로 세는 말과, 기록에서 낱개로 세는 단위입니다. "한 병 남았어"를 test · mL 단위로 적힌 로트에 그대로 넣지 않으려고 구분합니다.
const SAID_COUNT = ['병', '개', '바이알', 'vial', '통', '튜브', 'tube', '키트', 'kit', '박스', 'box', '팩', '봉', '장', '포'];
const KEPT_COUNT = ['vial', 'kit', 'sachet', 'tube', 'box', 'ea', '개', '병'];
const UNIT_ALIAS = { ml: 'mL', '㎖': 'mL', 테스트: 'test', 회분: 'test', 반응: 'reaction', g: 'g', mg: 'mg', test: 'test', reaction: 'reaction' };

const OUT = /(다|전부|모두|싹|몽땅)\s*(썼|써\s*버렸|쓰고\s*없|떨어졌|소진|나갔|비었)|바닥\s*(났|이\s*났|이야|이에요)|동났|소진\s*(됐|했|됨|이야|이에요|입니다)|똑\s*떨어졌|(재고|남은\s*(게|것|거)|하나도|한\s*(개|병|통)도)\s*(가|이)?\s*없|(하나도|전혀)?\s*안\s*남았/;
const LEFT = /(\d+(?:\.\d+)?|한|하나|두|둘|세|셋|네|넷|다섯|여섯|일곱|여덟|아홉|열)\s*(병|개|바이알|vial|통|튜브|tube|키트|kit|박스|box|팩|봉|장|포|ml|㎖|mg|g|test|테스트|회분|reaction|반응)?\s*(?:밖에\s*|만\s*|정도\s*)?(?:안\s*)?(남았|남음|남아\s*있|밖에\s*없|뿐이)/i;
const DOWN = /고장|이상\s*(해|하|함|한\s*(것|거)|있)|안\s*(돼|되|됨|켜져|켜짐|나와|움직|돌아)|멈췄|멈춤|먹통|에러|오류|물이\s*새|새고\s*있|누수|막혔|소음|소리가\s*(나|커)|불안정|꺼졌|깨졌|작동(이|을)?\s*안/;
const FIXED = /고쳤|고쳐졌|수리\s*(끝|완료|됐|했)|다시\s*(돼|됨|작동|켜)|정상\s*(으로|이야|이에요|화|작동)|해결\s*(됐|했)|복구\s*(됐|했)/;
const ASKING = /\?\s*$|알려|보여|찾아|어때|얼마나|몇\s|어디|누가|언제|왜\s/;

// 말에 담긴 사실의 종류와 수량입니다. 사실 보고가 아니면 null입니다.
export function readFact(message) {
  const t = String(message || '').trim();
  if (!t || t.length > 200 || ASKING.test(t)) return null;
  const left = t.match(LEFT);
  // 숫자로 말했으면 단위가 없어도 되고, 한글 수사(한 · 두 · 세)는 단위가 붙어야 수량으로 읽습니다("한 병", "두 개").
  if (left && (left[2] || !/[가-힣]/.test(left[1]))) {
    const n = KNUM[left[1]] ?? Number(left[1]);
    const said = (left[2] || '').toLowerCase();
    return { kind: 'stock_left', quantity: n, said, at: left.index, len: left[0].length };
  }
  const out = t.match(OUT);
  if (out) return /거의/.test(t) ? { kind: 'stock_ask', at: out.index, len: out[0].length } : { kind: 'stock_out', quantity: 0, at: out.index, len: out[0].length };
  const fixed = t.match(FIXED);
  if (fixed) return { kind: 'equip_ok', at: fixed.index, len: fixed[0].length };
  const down = t.match(DOWN);
  if (down) return { kind: 'equip_down', at: down.index, len: down[0].length };
  return null;
}

const JOSA = /(은|는|이|가|을|를|의|에|에서|으로|로|와|과|도|만|이랑|랑|이요|요)$/;
const STOP = new Set(['anti', 'lot', 'kit', 'the', 'and', 'for', 'of']);
const KSTOP = new Set(['키트', '항체', '시약', '재고', '장비', '기기', '오늘', '지금', '방금', '아까', '레이저', '소리', '이상', '고장', '분석', '측정', '기록', '실험', '세포', '조직', '동물', '공용', '시설', '보관', '배양', '분자', '영상', '담당', '세트', '패널', '용액']);
const words = s => String(s).toLowerCase().split(/[^0-9a-z가-힣]+/).filter(Boolean);
const eng = s => words(s).filter(w => /[a-z]/.test(w) && w.length >= 2 && !STOP.has(w));
const kor = s => words(s).filter(w => /^[가-힣]+$/.test(w)).map(w => w.replace(JOSA, '')).filter(w => w.length >= 2 && !KSTOP.has(w));

// 점수가 가장 높은 것들만 남깁니다. 이름 전체가 말에 들어 있으면 그것을 우선합니다.
function best(scored, q) {
  const hit = scored.filter(x => x.score > 0);
  if (!hit.length) return [];
  const whole = hit.filter(x => q.includes(x.node.name.toLowerCase()));
  if (whole.length) { const len = Math.max(...whole.map(x => x.node.name.length)); return whole.filter(x => x.node.name.length === len).map(x => x.node); }
  const top = Math.max(...hit.map(x => x.score));
  return hit.filter(x => x.score === top).map(x => x.node);
}

// 말이 가리키는 시약 로트 후보입니다. 로트 번호를 말했으면 그 로트, 시약 이름을 말했으면 재고가 남은 로트들입니다.
export function findLots(message, g) {
  const q = String(message).toLowerCase(), lots = g.nodes.filter(n => n.type === 'lot');
  const no = l => l.name.toLowerCase().split(' lot ')[1];
  const byNo = lots.filter(l => no(l) && q.includes(no(l)));
  if (byNo.length) return { lots: byNo, reagents: [], spent: [] };
  const E = new Set(eng(q)), K = kor(q);
  const reagents = best(g.nodes.filter(n => n.type === 'reagent').map(node => {
    const name = node.name.toLowerCase();
    return { node, score: eng(name).filter(w => E.has(w)).length * 2 + K.filter(w => w.length >= 2 && name.includes(w)).length };
  }), q);
  const mine = reagents.flatMap(r => g.inn(r.id).filter(e => e.type === 'lot_of').map(e => g.byId.get(e.from)).filter(Boolean));
  const live = mine.filter(l => Number(l.attrs?.quantity) > 0 && !l.flags?.usage);
  return { lots: live, reagents, spent: live.length ? [] : mine };
}

// 말이 가리키는 장비 후보입니다. 이름의 낱말(Aurora · SP8), 방식(공초점 · 이광자), 분류(유세포분석)로 찾습니다.
export function findEquipment(message, g) {
  const q = String(message).toLowerCase(), E = new Set(eng(q)), K = kor(q).filter(w => w.length >= 3);
  return best(g.nodes.filter(n => INSTRUMENT_TYPES.includes(n.type)).map(node => {
    const name = node.name.toLowerCase(), text = name + ' ' + (node.attrs?.kind || '') + ' ' + (TYPES[node.type]?.label || ''), cls = node.attrs?.class || '';
    const k = K.filter(w => text.includes(w) || (cls && (cls.includes(w) || w.includes(cls)))).length;
    return { node, score: eng(name).filter(w => E.has(w)).length * 2 + k };
  }), q);
}

const plainName = n => String(n).replace(/\s*\([^)]*\)\s*$/, '');
// 방: 괄호 앞 이름("세포배양실")이나 호실 번호("B112")로 찾습니다.
export function findRooms(message, g) {
  const q = String(message).toLowerCase();
  const hit = g.nodes.filter(n => n.type === 'room').filter(n => {
    const name = plainName(n.name).toLowerCase(), no = n.name.match(/\(([A-Z]\d{3})\)/)?.[1]?.toLowerCase();
    return q.includes(name) || (!!no && new RegExp('(^|[^a-z0-9])' + no + '([^a-z0-9]|$)').test(q));
  });
  const len = Math.max(0, ...hit.map(n => plainName(n.name).length));
  return hit.filter(n => plainName(n.name).length === len);
}
// 그림: "Figure 2B" · "그림 2B"로 찾습니다. 원고 이름의 낱말을 함께 말했으면 그 원고의 그림으로 좁힙니다.
export function findFigures(message, g) {
  const q = String(message).toLowerCase(), m = q.match(/(?:figure|fig\.?|그림)\s*(\d+[a-z]?)(?![a-z0-9])/);
  if (!m) return [];
  const tag = 'figure ' + m[1], all = g.nodes.filter(n => n.type === 'figure' && n.name.toLowerCase().endsWith(tag));
  const narrowed = all.filter(n => words(n.name.toLowerCase().slice(0, -tag.length)).some(w => w.length >= 2 && w !== '원고' && q.includes(w)));
  return narrowed.length ? narrowed : all;
}
// 이름을 다 적지 않고 부른 대상입니다. 그림 → 하나로 좁혀진 장비 → 방 → 장비 여럿 → 하나로 좁혀진 시약 순으로 봅니다.
// 하나면 그 객체를 가리킨 것이고, 여럿이면 추측하지 않고 후보로 보여 줍니다.
export function findLoose(message, g) {
  const figs = findFigures(message, g);
  if (figs.length) return figs;
  const eq = findEquipment(message, g);
  if (eq.length === 1) return eq;
  const rooms = findRooms(message, g);
  if (rooms.length) return rooms;
  if (eq.length) return eq;
  const reagents = findLots(message, g).reagents;
  return reagents.length === 1 ? reagents : [];
}

// 사실 표현 앞의 말(무엇에 대한 말인지)입니다. 기록에 없는 대상을 "○○은 기록에 없어요"라고 답할 때 씁니다.
export function subjectOf(message, fact) {
  const head = String(message).slice(0, fact.at).replace(/^(아|어|음|근데|그런데|참|저기|헉|앗)[\s,]+/, '').trim().replace(/[\s,]+$/, '').replace(JOSA, '').trim();
  return head.slice(-30);
}
const LOOKS_EQUIP = /(기|계|장비|현미경|스캐너|냉장고|냉동고|인큐베이터|후드|scope|cycler|reader|sorter|meter|centrifuge|freezer)$/i;
const LOOKS_STOCK = /시약|항체|키트|효소|배지|용액|버퍼|buffer|antibody|로트|lot|재고|튜브|팁|장갑|소모품|염색|프라이머/i;

// 말 한마디를 읽은 결과입니다. 사실 보고가 아니면 null입니다.
// { fact, target: 'stock' | 'equipment', options: 후보 객체들, spent, unknown: 기록에 없는 대상의 이름 }
export function readCapture(message, g, pick) {
  const fact = readFact(message);
  if (!fact) return null;
  const stock = fact.kind.startsWith('stock');
  if (pick) { const e = g.byId.get(pick); if (e && (stock ? e.type === 'lot' : INSTRUMENT_TYPES.includes(e.type))) return { fact, target: stock ? 'stock' : 'equipment', options: [e], spent: [], reagents: [] }; }
  if (stock) {
    const f = findLots(message, g);
    if (f.lots.length || f.reagents.length) return { fact, target: 'stock', options: f.lots, spent: f.spent, reagents: f.reagents };
    const what = subjectOf(message, fact);
    return what && LOOKS_STOCK.test(message) ? { fact, target: 'stock', options: [], spent: [], reagents: [], unknown: what } : null;
  }
  const eq = findEquipment(message, g);
  if (eq.length) return { fact, target: 'equipment', options: eq, spent: [], reagents: [] };
  const what = subjectOf(message, fact);
  // "원심분리기 2"처럼 번호를 붙여 부른 장비도 장비로 알아봅니다.
  return what && LOOKS_EQUIP.test(what.replace(/[\s#]*\d+\s*(번|호기|호)?$/, '')) ? { fact, target: 'equipment', options: [], spent: [], reagents: [], unknown: what } : null;
}

// 말한 수량을 이 로트의 단위로 옮길 수 있는지 봅니다. 낱개로 말했는데 기록이 test · mL 단위이면 옮기지 않고 되묻습니다.
export function quantityFor(lot, fact) {
  if (fact.kind === 'stock_out') return { ok: true, quantity: 0 };
  const unit = lot.attrs?.unit || '', said = fact.said || '';
  if (!said) return { ok: true, quantity: fact.quantity };
  const counted = SAID_COUNT.includes(said);
  if (counted) return KEPT_COUNT.includes(unit) || !unit ? { ok: true, quantity: fact.quantity } : { ok: false, unit };
  return (UNIT_ALIAS[said] || said) === unit ? { ok: true, quantity: fact.quantity } : { ok: false, unit };
}

const day = v => String(v || '').slice(0, 10);
// 이 로트를 쓰기로 되어 있는(계획 · 진행 중) 실행입니다. 날짜순입니다.
export function plannedRuns(g, id) {
  return g.inn(id).filter(e => e.type === 'uses').map(e => g.byId.get(e.from)).filter(r => r?.type === 'run' && ['계획', '실행'].includes(r.attrs?.status || '계획')).sort((a, b) => day(a.attrs?.date).localeCompare(day(b.attrs?.date)));
}
// 이 장비의 앞으로 days일 안 예약입니다. { reservation, person } 목록이고 시작 시각순입니다.
export function upcomingReservations(g, id, today, days = 7) {
  const until = new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
  return g.inn(id).filter(e => e.type === 'reserves').map(e => g.byId.get(e.from)).filter(r => r && day(r.attrs?.start) >= today && day(r.attrs?.start) <= until)
    .sort((a, b) => String(a.attrs.start).localeCompare(String(b.attrs.start)))
    .map(r => ({ reservation: r, person: g.byId.get(g.out(r.id).find(e => e.type === 'reserved_by')?.to) || null }));
}

// 재고가 바뀐 뒤 주문이 필요한지 봅니다. 같은 시약의 다른 로트와 이미 들어간 구매 요청을 함께 봅니다.
export function orderNeed(g, lot, quantity, today) {
  const reagent = g.byId.get(g.out(lot.id).find(e => e.type === 'lot_of')?.to);
  const others = reagent ? g.inn(reagent.id).filter(e => e.type === 'lot_of').map(e => g.byId.get(e.from)).filter(l => l && l.id !== lot.id && Number(l.attrs?.quantity) > 0 && !l.flags?.usage) : [];
  const usable = others.filter(l => !l.attrs?.expiry || !today || l.attrs.expiry >= today);
  const min = Number(lot.attrs?.minimum), hasMin = Number.isFinite(min) && min > 0;
  const buying = reagent ? g.inn(reagent.id).filter(e => e.type === 'orders').map(e => g.byId.get(e.from)).filter(p => p && p.attrs?.status !== '입고 완료') : [];
  const low = quantity === 0 || (hasMin ? quantity < min : quantity <= 1);
  return { reagent, others: usable, minimum: hasMin ? min : null, buying, low, requested: !!lot.flags?.reorder };
}
