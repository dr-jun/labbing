// 빈 연구실에서 시작하는 안내(0.18.0). 단계마다 왜 하는지 · 준비할 것 · 그대로 보내 볼 수 있는 예시 · 끝났는지 보는 기준이 있습니다.
// 화면의 안내 카드, 서버의 진행 계산, 시뮬레이션 스크립트(scripts/sim-setup.mjs)가 같은 목록을 씁니다.
// 예시는 한 연구실의 이야기로 이어집니다. 앞 단계에서 넣은 사람 · 방 · 시약 이름을 뒤 단계가 그대로 써서, 끝까지 가면 기록이 하나로 이어집니다.
import { view } from './graph.mjs';

const plus = (today, n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const tsv = rows => rows.map(r => r.join('\t')).join('\n');
const has = v => v !== undefined && v !== null && String(v).trim() !== '';

// 진행 계산에 쓰는 것들입니다. 확인된 것만 셉니다(AI 제안은 사람이 확인해야 셉니다).
function facts(w) {
  const g = view(w.onto), of = t => g.nodes.filter(n => n.type === t), out = (e, rel) => g.out(e.id).filter(x => x.type === rel).map(x => g.byId.get(x.to)).filter(Boolean);
  return { g, of, out };
}

/** 단계 목록입니다. today는 연구실의 오늘, pi는 책임자의 이름입니다. */
export function setupSteps(today, pi = '나') {
  const y = today.slice(0, 4), runDay = plus(today, -1);
  return [
    { key: 'people', title: '함께하는 사람', why: '누가 무엇을 볼지, 누가 했는지가 모두 사람 기록에서 시작해요.',
      prepare: ['이름', '직군(박사과정 · 연구원 · 행정 …)', '합류한 날'],
      mode: '표', say: '우리 연구실 구성원이에요.\n' + tsv([['이름', '역할', '합류'], ['이서연', '박사후연구원', plus(today, -600)], ['최민재', '박사과정', plus(today, -420)], ['한유진', '연구원', plus(today, -300)], ['윤가람', '행정', plus(today, -200)]]),
      after: '표를 읽은 카드에서 열이 맞는지 보고 넣기를 누르세요.', need: '구성원 4명', target: 4 },
    { key: 'rooms', title: '방', why: '장비와 자리가 놓일 곳이에요. 연구실 지도가 여기서 그려져요.',
      prepare: ['방 이름과 호실', '무엇에 쓰는지', '도면이나 방 사진이 있으면 그것도 돼요'],
      mode: '말', say: '방: 세포배양실(B101)은 세포 배양, 분자실험실(B102)은 핵산 · 단백질 실험, 시료보관실(B103)은 시료 보관, 연구원실(B104)은 연구원 자리, 교수실(B105)은 교수 자리로 써요.',
      after: 'AI가 읽은 것을 확인하고 모두 반영을 누르세요.', plan: true, need: '방 3곳', target: 3 },
    { key: 'equipment', title: '장비', why: '교정 · 예약 · 고장을 챙기고, 어떤 결과가 어떤 장비에서 나왔는지 이어 줘요.',
      prepare: ['장비 이름', '있는 방', '교정 만료일', '담당자'],
      mode: '표', say: '장비 목록이에요.\n' + tsv([['장비명', '위치', '교정 만료일', '담당자'], ['CO2 배양기 1', '세포배양실(B101)', plus(today, 240), '한유진'], ['생물안전작업대', '세포배양실(B101)', plus(today, 180), '한유진'], ['형광 플레이트 리더', '분자실험실(B102)', plus(today, 300), '최민재'], ['실시간 PCR 1', '분자실험실(B102)', plus(today, 210), '최민재'], ['초저온 냉동고 1', '시료보관실(B103)', plus(today, 330), '한유진']]),
      after: '담당자는 앞에서 넣은 구성원 이름과 같아야 이어져요.', need: '방에 놓인 장비 4대', target: 4 },
    { key: 'stock', title: '시약과 재고', why: '남은 수량과 최소 보유량이 있어야, 실험 전에 모자란 것을 먼저 알려 줄 수 있어요.',
      prepare: ['시약 이름과 Lot 번호', '지금 남은 수량과 단위', '최소 보유량', '유효기간'],
      mode: '표', say: '시약 재고예요.\n' + tsv([['시약명', 'Lot 번호', '남은 수량', '단위', '최소 보유량', '유효기간'], ['Dispase II', 'DSP-1042', '6', 'vial', '2', plus(today, 400)], ['Anti-Filaggrin AF488', 'FLG-2207', '150', 'test', '50', plus(today, 365)], ['Anti-Claudin-1 AF594', 'CLD-3310', '120', 'test', '50', plus(today, 350)], ['Keratinocyte 배지', 'KGM-0915', '8', '병', '3', plus(today, 150)], ['DAPI', 'DA-5521', '5', 'vial', '1', plus(today, 600)], ['RNA 추출 키트', 'RNX-7781', '4', 'kit', '1', plus(today, 420)]]),
      after: '남은 수량이 최소 보유량보다 적으면 그때부터 부족하다고 알려 줘요.', need: '수량이 적힌 Lot 5개', target: 5,
      fix: { label: '남은 수량이나 최소 보유량이 빠진 Lot', draft: names => names.slice(0, 3).map(n => n + ' _개 남았어').join('\n') } },
    { key: 'project', title: '연구 과제', why: '사람 · 시료 · 실험 · 데이터가 모이는 중심이에요. 실험은 모두 과제에 묶여요.',
      prepare: ['과제 번호와 이름', '지원 기관', '기간', '책임자'],
      mode: '표', say: '연구 과제예요.\n' + tsv([['과제번호', '과제명', '지원', '기간', '책임자'], ['P-01', '각질세포 장벽 회복과 필라그린', '교내 연구비', y + '-03 ~ ' + (Number(y) + 1) + '-02', pi], ['P-02', '건조 스트레스와 밀착연접', '연구실 공통', y + '-06 ~ ' + (Number(y) + 1) + '-05', '이서연']]),
      after: '', need: '책임자가 있는 과제 1개', target: 1 },
    { key: 'protocol', title: '자주 쓰는 절차', why: '어떤 버전의 절차로 했는지 남아야 결과를 다시 만들고 비교할 수 있어요.',
      prepare: ['절차 이름과 버전', '순서', '쓰는 시약과 장비'],
      mode: '글', say: '프로토콜: Barrier recovery assay protocol v1\n시행일 ' + plus(today, -60) + '.\n1. 각질세포를 24웰에 깔고 Keratinocyte 배지로 하루 키운다.\n2. 테이프 스트리핑을 흉내 낸 스크래치를 낸다.\n3. 0 · 6 · 24시간에 고정하고 Anti-Filaggrin AF488과 DAPI로 염색한다.\n4. 형광 플레이트 리더로 측정한다.',
      after: 'AI가 읽은 것을 확인하고 모두 반영을 누르세요.', need: '버전이 있는 절차 1개', target: 1 },
    { key: 'record', title: '첫 실험 기록', why: '과제 · 사람 · 절차 · 시약 · 장비 · 데이터가 실험 하나로 이어져요. 여기서부터 출처를 거슬러 갈 수 있어요.',
      prepare: ['언제 누가 어느 과제로 했는지', '쓴 절차 버전 · 시약 Lot · 장비', '나온 시료와 데이터'],
      mode: '글', say: '기록: ' + runDay + ' P-01 프로젝트, 실행 R-001, 담당 최민재.\nBarrier recovery assay protocol v1로 진행했다.\n시료 S-001(각질세포 배치)을 처리했고 Anti-Filaggrin AF488 lot FLG-2207을 사용했다.\n형광 플레이트 리더로 측정해 데이터 D-0001을 얻었다.',
      after: 'AI가 읽은 관계가 맞는지 보고 모두 반영을 누르세요.', need: '절차와 사람이 이어진 실험 1건', target: 1,
      fix: { label: '절차나 담당자가 이어지지 않은 실험', draft: names => '기록: ' + names[0] + '는 ___ protocol v1로 진행했다. 담당 ___.' } },
    { key: 'plan', title: '다음 실험 준비', why: '방금 넣은 기록으로 절차 버전 · 재고 · 교정을 미리 맞춰 봐요.',
      prepare: ['어느 과제인지', '언제 할지'],
      mode: '말', say: '내일 P-01 다음 실험 준비해 줘', after: '준비 카드에서 확인할 점을 보고 등록을 누르세요.', need: '등록한 다음 실험 1건', target: 1 },
    { key: 'check', title: '점검해 보기', why: '재고 · 유효기간 · 교정 · 빠진 근거를 한 번에 훑어요. 지금은 깨끗해야 정상이에요.',
      prepare: [], mode: '말', say: '지금 점검할 문제 있어?', after: '', need: '점검 한 번', target: 1 },
    { key: 'bot', title: '내 Bot 만들기', why: '자주 하는 일을 맡길 Bot이에요. 볼 범위와 말투, 정해 둔 시각의 정기 작업을 정할 수 있어요.',
      prepare: ['맡길 일 한두 문장'], mode: 'Bot', say: '', after: '추천에서 고르거나 직접 적어 만들 수 있어요.', need: '만든 Bot 1개', target: 1 }
  ];
}

/** 지금까지 된 것입니다. extra: { asked: 점검을 물었는지, bots: 만든 Bot 수 } */
export function setupState(w, extra = {}) {
  const { g, of, out } = facts(w), inRoom = e => out(e, 'located_in').length || of('room').some(r => r.name === e.attrs?.location);
  const lots = of('lot'), runs = of('run'), full = l => has(l.attrs?.quantity) && has(l.attrs?.minimum), tied = r => out(r, 'performed_by').length && out(r, 'uses').some(x => x.type === 'protocol_version');
  const planned = runs.filter(r => r.attrs?.status === '계획');
  const count = {
    people: [of('person').length], rooms: [of('room').length], equipment: [[...of('equipment'), ...of('microscope')].filter(inRoom).length, [...of('equipment'), ...of('microscope')].filter(e => !inRoom(e)).map(e => e.name)],
    stock: [lots.filter(full).length, lots.filter(l => !full(l)).map(l => l.name)], project: [of('project').filter(p => out(p, 'led_by').length).length, of('project').filter(p => !out(p, 'led_by').length).map(p => p.name)],
    protocol: [of('protocol_version').filter(v => out(v, 'version_of').length).length], record: [runs.filter(r => !planned.includes(r) && tied(r)).length, runs.filter(r => !planned.includes(r) && !tied(r)).map(r => r.name)],
    plan: [planned.length + runs.filter(r => !planned.includes(r) && r.history?.some?.(h => h.attrs?.status === '계획')).length], check: [extra.asked ? 1 : 0], bot: [extra.bots || 0]
  };
  const steps = setupSteps('2026-01-01').map(s => { const [have, missing = []] = count[s.key]; return { key: s.key, have: Math.min(have, s.target), target: s.target, done: have >= s.target, missing: have >= s.target ? [] : missing.slice(0, 6) }; });
  return { steps, done: steps.filter(s => s.done).length, total: steps.length, next: steps.find(s => !s.done)?.key || null };
}

// 예시 연구실의 이름이 들어간 추천 말은, 그 이름이 지금 연구실에 없으면 보여 주지 않습니다.
const NAMES = /\b[A-Z]{1,3}-\d{2,4}\b|lot [A-Z0-9]+-\d+|TSLP|Skin digestion|김하늘|박지민|Figure \w+|예시 재고표|우리 랩에 맞게/g;
export function fitTips(list, has) { return (list || []).filter(t => (String(t).match(NAMES) || []).every(k => has(k))); }
export const knowsIn = onto => { const text = onto.entities.filter(e => e.status === 'confirmed').map(e => e.name).join('\n'); return k => text.includes(k); };
