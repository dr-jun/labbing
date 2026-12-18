// Bot 체계입니다(0.13.0). 화면의 모든 에이전트는 "○○ Bot"이고, 두 갈래로 나뉩니다.
// - 역할 Bot: 연구실에 하나씩 있습니다(온톨로지 · 준비 · 점검 · 데이터 · 기록 · 교육 · 구매 · 온보딩).
//   0.21.0: '지도 Bot'을 '관계도 Bot'으로 바꾸고(기록의 종류와 관계를 짓고 잇는 Bot, id는 그대로 onto), 처음 시작을 안내하는 '시작 안내 Bot'(setup)을 더했습니다.
//   Bot의 방은 그 Bot과 1:1입니다. 다른 Bot에게 넘긴 일은 그 Bot의 방에서 이어집니다(한 방에서 여러 Bot이 말하는 것은 채널뿐).
// - 대상 Bot: 대상마다 하나씩 있습니다(사람마다 개인 Bot, 장비마다 장비 Bot, 방마다 시설 Bot, 시약 묶음마다 시약 Bot).
// 0.17.0: '비서 Bot'을 '개인 Bot'으로 바꿨습니다. 내 것은 '개인 Bot', 다른 사람 것은 '○○○ 개인 Bot'입니다.
//   대상 Bot은 따로 저장하지 않고 온톨로지 객체에서 그때그때 계산합니다. 객체가 늘면 Bot도 함께 늡니다.
// 종류를 하나 더하려면 아래 표에 한 줄을 더하면 됩니다. 서버(화자 고르기)와 화면(이름 · 얼굴 · Bot 화면)이 함께 씁니다.
import { INSTRUMENT_TYPES, CLASSES, UNCLASSED } from './schema.mjs';

// 역할 Bot. id는 0.12.0의 에이전트 식별자를 그대로 씁니다(예전 대화 기록과 그림 파일 이름이 이어집니다).
export const ROLE_BOTS = {
  onto: { name: '관계도 Bot', does: '기록의 종류와 관계를 짓고, 이어서 찾아 줘요', tips: ['TSLP 원고 Figure 2B에 뭐가 들어갔어?', '우리 연구실 기록은 어떤 종류가 있고 어떻게 이어져?', '새 연구노트 구조화해 줘'] },
  prep: { name: '준비 Bot', does: '실험 준비 · 실행 상태', tips: ['다음 실험 준비해 줘', '내일 P-07 다음 실험 준비해 줘'] },
  check: { name: '점검 Bot', does: '실험 전 확인 · 마감 · 승인', tips: ['지금 점검할 문제 있어?', '다가오는 마감 알려 줘', '승인할 조치 보여 줘'] },
  bit: { name: '데이터 Bot', does: '데이터 출처 추적 · 영향 범위', tips: ['TSLP 원고 Figure 2B 어떻게 나왔어?', 'Collagenase IV lot C4-2291 쓴 결과 알려 줘'] },
  memo: { name: '기록 Bot', does: '기록 · 문서 초안 · 논문과 기록 조건 비교', tips: ['TSLP 원고 Figure 2B Methods 초안 만들어 줘', '논문 PMC13705079와 우리 MC903 프로토콜 조건 비교해 줘', '자료 보여 줘'] },
  tutor: { name: '교육 Bot', does: '교육 · 인수인계 · 사용법', tips: ['Skin digestion protocol 처음 배워요', '김하늘 인수인계 정리해 줘', '사용법 알려 줘'] },
  buy: { name: '구매 Bot', does: '주문 요청 초안 · 입고(주문은 사람이 승인)', tips: ['항체 재고 알려 줘', '승인할 조치 보여 줘'] },
  setup: { name: '시작 안내 Bot', does: '처음 시작할 때 무엇부터 할지 단계별로 안내해요', tips: ['처음인데 뭐부터 하면 돼?', '시작 안내 어디까지 했지?', '우리 랩에 맞게 설정해 줘', '예시 재고표 넣어 줘'] }
};
export const ROLE_IDS = Object.keys(ROLE_BOTS);

// 방 이름의 호실 표기는 이름표에서 뺍니다: "유세포분석실(B204)" → "유세포분석실".
const plain = name => String(name).replace(/\s*\([^)]*\)\s*$/, '');
// 대상 Bot 종류. types는 이 Bot이 붙는 객체 종류, face는 전용 그림이 아직 없을 때 대신 쓰는 캐릭터입니다.
// group이 있으면 객체 하나가 아니라 묶음마다 Bot이 하나입니다(시약은 보관 위치 기록이 없어 분류별로 묶습니다).
export const TARGET_BOTS = {
  aide: { label: '개인 Bot', does: '말 · 글 · 파일을 받아 정리하고, 필요하면 다른 Bot에게 넘겨요', types: ['person'], nameOf: e => e.name + ' 개인 Bot', face: 'tutor' },
  equip: { label: '장비 Bot', does: '상태 · 교정 · 예약 · 수리 연락처', types: INSTRUMENT_TYPES, nameOf: e => e.name + ' Bot', face: 'bit' },
  server: { label: '서버 Bot', does: '용량 · 작업 · 보증', types: ['server'], nameOf: e => e.name + ' Bot', face: 'bit' },
  room: { label: '시설 Bot', does: '방에 있는 장비와 쓰임 · 출입 교육 · 시간 예약', types: ['room'], nameOf: e => plain(e.name) + ' Bot', face: 'check' },
  stock: { label: '시약 Bot', does: '재고 · 유효기간', types: ['reagent', 'lot'], group: true, nameOf: g => (/시약$/.test(g) ? g : g + ' 시약') + ' Bot', face: 'prep' }
};
export const TARGET_KINDS = Object.keys(TARGET_BOTS);
// 그림 파일(/sprites/agent-<이름>.webp)이 없을 때 대신 쓰는 캐릭터입니다.
export const FACE_FALLBACK = { ...Object.fromEntries(TARGET_KINDS.map(k => [k, TARGET_BOTS[k].face])), buy: 'memo' };
export const kindOfType = type => TARGET_KINDS.find(k => TARGET_BOTS[k].types.includes(type)) || null;

// 시약 · 로트가 속한 묶음(시약 분류)입니다. 로트는 자기 시약의 분류를 따릅니다.
export function stockGroup(e, g) {
  const reagent = e.type === 'lot' ? g.byId.get(g.out(e.id).find(x => x.type === 'lot_of')?.to) : e;
  const c = reagent?.attrs?.class;
  return CLASSES.reagent.includes(c) ? c : UNCLASSED;
}

// 이 객체를 맡은 대상 Bot입니다. 화자 표기와 같은 모양({ kind: 'bot', bot, id, name })으로 돌려줍니다. 맡은 Bot이 없으면 null입니다.
export function botFor(e, g) {
  const kind = e && kindOfType(e.type);
  if (!kind) return null;
  const def = TARGET_BOTS[kind];
  if (def.group) { const group = stockGroup(e, g); return { kind: 'bot', bot: kind, id: kind + ':' + group, name: def.nameOf(group), target: e.id }; }
  return { kind: 'bot', bot: kind, id: e.id, name: def.nameOf(e), target: e.id };
}
// 들어온 사람의 창구입니다. 누구로 들어왔는지 알면(0.14.0) 그 사람의 개인 Bot입니다(target에 그 사람을 적어 얼굴 옆에 보여 줍니다).
export const MY_BOT = '개인 Bot';
export const myAide = person => ({ kind: 'bot', bot: 'aide', id: 'me', name: MY_BOT, ...(person ? { target: person } : {}) });
// 0.16.0까지 저장된 대화의 화자 이름('내 비서 Bot', '김하늘 비서 Bot')을 지금 이름으로 읽습니다.
export const botName = (name = '') => name === '내 비서 Bot' ? MY_BOT : name.replace(/ 비서 Bot$/, ' 개인 Bot');

// 연구실의 Bot 전체입니다. g는 view(onto) 결과입니다.
export function listBots(g) {
  const roles = ROLE_IDS.map(id => ({ id, ...ROLE_BOTS[id] }));
  const groups = TARGET_KINDS.map(kind => {
    const def = TARGET_BOTS[kind], nodes = g.nodes.filter(n => def.types.includes(n.type));
    if (def.group) {
      const by = new Map();
      for (const n of nodes) { const k = stockGroup(n, g); if (!by.has(k)) by.set(k, []); by.get(k).push(n.id); }
      const order = [...CLASSES.reagent, UNCLASSED].filter(k => by.has(k));
      return { kind, label: def.label, does: def.does, bots: order.map(k => ({ id: kind + ':' + k, name: def.nameOf(k), group: k, members: by.get(k) })) };
    }
    return { kind, label: def.label, does: def.does, bots: nodes.map(n => ({ id: n.id, name: def.nameOf(n), target: n.id })) };
  });
  return { roles, groups, total: roles.length + groups.reduce((n, x) => n + x.bots.length, 0) };
}
