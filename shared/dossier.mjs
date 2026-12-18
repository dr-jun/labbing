// 객체 하나를 '한눈에' 보는 구성입니다. 직접 이어진 것만이 아니라, 관계를 따라가야 나오는 것까지 종류별로 묶습니다.
// 예: Figure → 들어가는 논문, 쓰인 결과와 데이터, 그 실행, 수행한 사람, 프로토콜 버전, 시료와 대상, 시약 로트, 장비 · 현미경, 촬영 설정, 파이프라인 · 환경 · 참조, 코드, 통계.
// 서버(대화 답변)와 화면(객체 패널)이 함께 씁니다. 경로는 '>관계' 나가는 방향, '<관계' 들어오는 방향이고 ':종류'로 거릅니다.
import { view } from './graph.mjs';
import { TYPES } from './schema.mjs';

// 그림에서 실행까지, 실행에서 재료까지 가는 길(여러 종류가 함께 씁니다)
const RUN_OF_FIG = '<shown_in <analyzed_into:dataset <generates:run';
const FROM_RUN = [
  ['과제', ' <contains'], ['수행한 사람', ' >performed_by'], ['프로토콜 버전', ' >uses:protocol_version'], ['시료', ' >processes'], ['대상(동물 · 공여자 · 배치)', ' >processes >derived_from'], ['계통 · 세포주', ' >processes >derived_from >of_line'],
  ['시약 로트', ' >uses:lot'], ['시약', ' >uses:lot >lot_of'], ['장비 · 현미경', ' >uses:equipment|microscope'], ['촬영 세션', ' <session_of'], ['촬영 설정', ' <session_of >uses:imaging_setup'],
  ['염색 패널', ' <session_of >uses:stain_panel'], ['이미지 데이터', ' <session_of >generates:image_set'], ['분석 순서', ' >uses:pipeline'], ['실행 환경', ' >uses:environment'], ['참조 데이터', ' >uses:reference'], ['계산 작업', ' <job_of']
];
const via = (prefix, skip = []) => FROM_RUN.filter(([l]) => !skip.includes(l)).map(([l, p]) => [l, prefix + p]);

const RULES = {
  training: [['대상 구성원', '>belongs_to'], ['따르는 SOP', '>follows'], ['이 사람의 최근 실행', '>belongs_to <performed_by:run']],
  degree_milestone: [['대상 구성원', '>belongs_to'], ['연구 과제', '>covers:project'], ['근거 원고', '>covers:manuscript'], ['원고의 섹션', '>covers:manuscript <part_of:manuscript_section'], ['사수', '>belongs_to <mentors']],
  fund: [['과제', '>fund_of'], ['담당', '>managed_by'], ['이 과제로 낸 구매 요청', '>fund_of <charged_to:purchase'], ['이 과제로 간 출장 · 등록', '>fund_of <charged_to:trip|registration'], ['과제 책임', '>fund_of >led_by']],
  purchase: [['품목', '>orders'], ['요청', '>requested_by'], ['공급사', '>supplied_by'], ['연구비', '>charged_to'], ['입고 로트', '>received_as'], ['이 시약의 재고', '>orders <lot_of'], ['이 시약을 쓰는 염색 패널', '>orders <uses:stain_panel']],
  vendor: [['구매 요청', '<supplied_by'], ['공급한 시약', '<supplied_by >orders']],
  strain: [['관리', '>managed_by'], ['이 계통의 개체', '<of_line'], ['개체에서 나온 시료', '<of_line <derived_from'], ['쓴 실행', '<of_line <derived_from <processes'], ['쓴 과제', '<of_line <derived_from <processes <contains']],
  cell_line: [['관리', '>managed_by'], ['이 세포주의 배치', '<of_line'], ['배치에서 나온 시료', '<of_line <derived_from'], ['쓴 실행', '<of_line <derived_from <processes'], ['쓴 과제', '<of_line <derived_from <processes <contains']],
  sample: [['만든 실행', '<processes'], ['유래(대상)', '>derived_from'], ['계통 · 세포주', '>of_line'], ['대상의 계통 · 세포주', '>derived_from >of_line'], ['이 대상에서 나온 시료', '<derived_from'], ['촬영 세션', '<images'], ['과제', '<processes <contains'], ['데이터', '<processes >generates'], ['대상에서 나온 시료의 실행', '<derived_from <processes']],
  reagent: [['재고(로트)', '<lot_of'], ['구매 요청', '<orders'], ['공급사', '<orders >supplied_by'], ['이 시약을 쓰는 염색 패널', '<uses:stain_panel'], ['쓴 실행', '<lot_of <uses:run'], ['쓴 과제', '<lot_of <uses:run <contains']],
  lot: [['시약', '>lot_of'], ['입고된 구매', '<received_as'], ['쓴 실행', '<uses:run'], ['쓴 사람', '<uses:run >performed_by'], ['쓴 과제', '<uses:run <contains'], ['나온 데이터', '<uses:run >generates'], ['나온 그림', '<uses:run >generates >analyzed_into >shown_in']],
  equipment: [['담당', '>managed_by'], ['방', '>located_in'], ['유지보수 기록', '<maintains'], ['예약', '<reserves'], ['쓴 실행', '<uses:run'], ['쓴 사람', '<uses:run >performed_by'], ['쓴 과제', '<uses:run <contains'], ['이 장비로 잰 그림', '<uses:run >generates >analyzed_into >shown_in']],
  reservation: [['장비', '>reserves'], ['예약자', '>reserved_by']],
  maintenance: [['대상', '>maintains'], ['담당', '>managed_by'], ['대상이 있는 방', '>maintains >located_in']],
  room: [['관리', '>managed_by'], ['장비', '<located_in:equipment'], ['현미경', '<located_in:microscope'], ['서버', '<located_in:server'], ['여기 장비의 예약', '<located_in <reserves']],
  license: [['담당', '>managed_by'], ['설치 서버', '>runs_on']],
  patent: [['발명자', '>authored_by'], ['담당', '>managed_by'], ['근거 과제', '>supported_by'], ['관련 원고', '>covers:manuscript'], ['원고의 투고', '>covers:manuscript <version_of:manuscript_version <submission_of'], ['원고를 다룬 초록', '>covers:manuscript <covers:abstract']],
  agreement: [['상대 기관', '>with_partner'], ['담당', '>managed_by'], ['해당 과제', '>covers:project'], ['과제 책임', '>covers:project >led_by']],
  protocol: [['버전', '<version_of'], ['쓴 실행', '<version_of <uses:run'], ['쓴 과제', '<version_of <uses:run <contains'], ['따르는 SOP', '<version_of >follows']],
  protocol_version: [['프로토콜', '>version_of'], ['따르는 SOP', '>follows'], ['쓴 실행', '<uses:run'], ['쓴 사람', '<uses:run >performed_by'], ['쓴 과제', '<uses:run <contains'], ['나온 그림', '<uses:run >generates >analyzed_into >shown_in']],
  sop: [['담당', '>managed_by'], ['따르는 프로토콜 버전', '<follows:protocol_version'], ['이 절차의 교육 이수', '<follows:training']],
  figure: [['들어가는 논문', '>part_of:manuscript'], ['작성', '>authored_by'], ['분석 결과', '<shown_in'], ['데이터', '<shown_in <analyzed_into:dataset'], ['실행', RUN_OF_FIG], ...via(RUN_OF_FIG),
    ['코드 버전', '<shown_in >reproduced_by'], ['통계 검정', '>tested_by'], ['원자료 표', '<part_of:source_data'], ['그림 버전', '<version_of:figure_version'], ['윤리 승인', '>part_of:manuscript >approved_under'],
    ['심사 의견', '<addressed_by:review_comment'], ['이 그림을 쓴 계획서 · 강의', '<cites'], ['이 그림을 다룬 계획서 항목', '<covers:proposal_section']],
  manuscript: [['저자', '>authored_by'], ['교신저자', '>led_by'], ['목표 학술지', '>targets'], ['근거 과제', '>supported_by'], ['원고 버전', '<version_of:manuscript_version'], ['섹션', '<part_of:manuscript_section'], ['그림', '<part_of:figure'],
    ['투고', '<version_of:manuscript_version <submission_of'], ['심사 의견', '<covers:review_comment'], ['분석 결과', '<part_of:figure <shown_in'], ['데이터', '<part_of:figure <shown_in <analyzed_into:dataset'], ['실행', '<part_of:figure ' + RUN_OF_FIG],
    ...via('<part_of:figure ' + RUN_OF_FIG, ['과제', '촬영 세션', '계산 작업']), ['코드 버전', '<part_of:figure <shown_in >reproduced_by'], ['통계 검정', '<part_of:figure >tested_by'],
    ['보충 자료', '<part_of:supplement'], ['데이터 공개 등록', '<part_of:data_deposit'], ['윤리 승인', '>approved_under'], ['인용 문헌', '>cites:literature'], ['초록 · 발표', '<covers:abstract|presentation'], ['이 원고를 선행 결과로 쓴 계획서', '<cites:proposal'], ['성과 목표', '<covers:deliverable']],
  manuscript_section: [['원고', '>part_of'], ['작성', '>authored_by'], ['대응할 심사 의견', '<addressed_by']],
  submission: [['투고본', '>submission_of'], ['원고', '>submission_of >version_of'], ['학술지', '>submitted_to'], ['심사 의견', '<comment_on']],
  review_comment: [['투고', '>comment_on'], ['원고', '>covers:manuscript'], ['담당', '>managed_by'], ['대응 실행', '>addressed_by:run'], ['대응 그림', '>addressed_by:figure'], ['대응 섹션', '>addressed_by:manuscript_section']],
  data_deposit: [['원고', '>part_of'], ['담당', '>managed_by'], ['대상 데이터', '>deposit_of'], ['그 데이터를 만든 실행', '>deposit_of <generates:run']],
  journal: [['목표로 삼은 원고', '<targets'], ['투고', '<submitted_to']],
  literature: [['인용한 원고', '<cites:manuscript'], ['다룬 발표', '<covers:presentation'], ['읽을거리로 쓴 강의', '<cites:lecture']],
  proposal: [['공고', '>submitted_to'], ['지원기관', '>submitted_to >issued_by'], ['연구책임자', '>led_by'], ['실무 담당', '>managed_by'], ['참여 연구원', '<participates'], ['계획서 항목', '<part_of:proposal_section'], ['예산 항목', '<part_of:budget_item'], ['성과 목표', '<part_of:deliverable'],
    ['선행 결과로 쓴 원고', '>cites:manuscript'], ['선행 결과로 쓴 그림', '>cites:figure'], ['협력 기관', '>with_partner'], ['윤리 승인', '>approved_under'], ['평가', '<evaluates'], ['선정된 과제', '>awarded_as']],
  proposal_section: [['계획서', '>part_of'], ['작성', '>authored_by'], ['넣을 그림', '>covers:figure']],
  grant_call: [['주관', '>issued_by'], ['이 공고에 낸 계획서', '<submitted_to']],
  agency: [['공고', '<issued_by:grant_call'], ['평가', '<issued_by:evaluation'], ['지원 과제', '<funded_by']],
  grant_report: [['보고 대상 과제', '>report_of'], ['작성', '>authored_by'], ['행정 담당', '>managed_by'], ['과제의 원고', '>report_of <supported_by'], ['과제의 성과 목표', '>report_of <awarded_as <part_of:deliverable']],
  evaluation: [['평가 대상', '>evaluates'], ['주관', '>issued_by']],
  partner: [['함께하는 과제', '<with_partner:project'], ['함께 낸 계획서', '<with_partner:proposal'], ['계약 · 협약', '<with_partner:agreement']],
  deliverable: [['계획서', '>part_of'], ['관련 원고', '>covers']],
  ethics: [['담당', '>managed_by'], ['적용 과제', '<approved_under:project'], ['과제의 책임', '<approved_under:project >led_by'], ['적용 원고', '<approved_under:manuscript'], ['필요로 하는 계획서', '<approved_under:proposal']],
  project: [['책임', '>led_by'], ['참여', '<participates'], ['지원기관', '>funded_by'], ['연구비', '<fund_of'], ['구매 요청', '<charged_to:purchase'], ['계약 · 협약', '<covers:agreement'], ['특허', '<supported_by:patent'], ['학위 과정', '<covers:degree_milestone'], ['선정된 계획서', '<awarded_as'], ['보고서', '<report_of'], ['평가', '<evaluates'], ['협력 기관', '>with_partner'], ['윤리 승인', '>approved_under'],
    ['원고', '<supported_by:manuscript'], ['그림', '<supported_by:manuscript <part_of:figure'], ['실행', '>contains'], ['초록 · 발표', '<covers:abstract|presentation'], ['학회 등록 · 출장', '<charged_to:registration|trip'], ['후속 조치', '<covers:action_item']],
  conference: [['연구실 담당', '>managed_by'], ['초록', '<submitted_to'], ['발표', '<presented_at'], ['등록', '<attends:registration'], ['출장', '<attends:trip'], ['참가자', '<attends >attendee'], ['수상 · 지원', '<submitted_to <awarded_for']],
  abstract: [['학회', '>submitted_to'], ['발표자 · 공저자', '>authored_by'], ['근거 원고 · 과제', '>covers'], ['발표', '<covers:presentation'], ['수상 · 지원', '<awarded_for']],
  registration: [['학회', '>attends'], ['참가자', '>attendee'], ['연구비', '>charged_to']],
  trip: [['학회', '>attends'], ['출장자', '>attendee'], ['연구비', '>charged_to']],
  award: [['수상자', '>awarded_to'], ['대상 초록', '>awarded_for'], ['학회', '>awarded_for >submitted_to']],
  lab_meeting: [['발표', '<presented_at'], ['발표자', '<presented_at >presented_by'], ['다룬 과제', '<presented_at >covers:project'], ['다룬 실행', '<presented_at >covers:run'], ['다룬 문헌', '<presented_at >covers:literature'], ['발표자료', '<presented_at >uses:slide_deck'], ['후속 조치', '<part_of:action_item']],
  presentation: [['발표 자리', '>presented_at'], ['발표자', '>presented_by'], ['다룬 과제', '>covers:project'], ['다룬 원고 · 초록', '>covers:manuscript|abstract'], ['다룬 실행', '>covers:run'], ['다룬 문헌', '>covers:literature'], ['발표자료', '>uses:slide_deck'], ['수상', '<awarded_for']],
  slide_deck: [['작성', '>authored_by'], ['쓰인 발표 · 강의', '<uses']],
  action_item: [['나온 회의', '>part_of'], ['담당', '>managed_by'], ['대상 실행', '>covers:run'], ['과제', '>covers:project']],
  seminar: [['초청 담당', '>managed_by']],
  course: [['담당', '>managed_by'], ['강의', '<part_of:lecture'], ['강의하는 사람', '<part_of:lecture >presented_by'], ['인용한 연구실 그림', '<part_of:lecture >cites:figure'], ['읽을거리', '<part_of:lecture >cites:literature']],
  lecture: [['강좌', '>part_of'], ['강의', '>presented_by'], ['강의자료', '>uses:slide_deck'], ['인용한 연구실 그림', '>cites:figure'], ['읽을거리', '>cites:literature']],
  microscope: [['담당', '>managed_by'], ['방', '>located_in'], ['유지보수 기록', '<maintains'], ['대물렌즈', '<part_of:objective'], ['촬영 설정', '<uses:imaging_setup'], ['촬영 세션', '<uses:imaging_session'], ['촬영한 사람', '<uses:imaging_session >performed_by'], ['예약', '<reserves'], ['이 현미경으로 찍은 그림', '<uses:imaging_session >session_of >generates >analyzed_into >shown_in']],
  objective: [['현미경', '>part_of'], ['이 렌즈를 쓰는 설정', '<uses:imaging_setup']],
  fluor_channel: [['이 채널을 쓰는 설정', '<has_channel:imaging_setup'], ['이 채널을 쓰는 염색 패널', '<has_channel:stain_panel']],
  stain_panel: [['채널', '>has_channel'], ['시약', '>uses:reagent'], ['이 패널로 찍은 세션', '<uses:imaging_session']],
  imaging_setup: [['현미경', '>uses:microscope'], ['대물렌즈', '>uses:objective'], ['채널', '>has_channel'], ['이 설정으로 찍은 세션', '<uses:imaging_session'], ['이 설정으로 찍은 그림', '<uses:imaging_session >session_of >generates >analyzed_into >shown_in']],
  imaging_session: [['실행', '>session_of'], ['촬영한 사람', '>performed_by'], ['현미경', '>uses:microscope'], ['촬영 설정', '>uses:imaging_setup'], ['염색 패널', '>uses:stain_panel'], ['촬영한 시료', '>images'], ['이미지 데이터', '>generates'], ['이미지 분석', '>generates >analyzed_into'], ['그림', '>generates >analyzed_into >generates >shown_in']],
  image_set: [['촬영 세션', '<generates:imaging_session'], ['현미경', '<generates:imaging_session >uses:microscope'], ['촬영 설정', '<generates:imaging_session >uses:imaging_setup'], ['속한 원자료', '>part_of'], ['저장 위치', '>stored_on'], ['이미지 분석', '>analyzed_into'], ['분석 결과', '>analyzed_into >generates'], ['그림', '>analyzed_into >generates >shown_in']],
  image_analysis: [['이미지 데이터', '<analyzed_into'], ['분석한 사람', '>performed_by'], ['분석 순서', '>uses:pipeline'], ['실행 환경', '>uses:environment'], ['분석 결과', '>generates'], ['그림', '>generates >shown_in']],
  server: [['담당', '>managed_by'], ['방', '>located_in'], ['유지보수 기록', '<maintains'], ['설치된 라이선스', '<runs_on:license'], ['서비스', '<runs_on:service'], ['연결된 데이터 서버', '<runs_on:storage'], ['돌린 작업', '<runs_on:job'], ['작업을 돌린 실행', '<runs_on:job >job_of'], ['접근 권한이 있는 사람', '<has_access']],
  storage: [['담당', '>managed_by'], ['연결 서버', '>runs_on'], ['백업 기록', '<backs_up'], ['저장된 데이터', '<stored_on:dataset'], ['저장된 이미지 데이터', '<stored_on:image_set'], ['저장된 참조 · 모델', '<stored_on:reference|ai_model']],
  backup: [['백업 대상', '>backs_up']],
  service: [['서버', '>runs_on'], ['담당', '>managed_by']],
  repository: [['담당', '>managed_by'], ['분석 순서', '<implemented_in'], ['코드 버전', '<version_of'], ['이 코드로 만든 결과', '<version_of <reproduced_by']],
  code_version: [['저장소', '>version_of'], ['이 버전으로 만든 결과', '<reproduced_by'], ['그 결과가 쓰인 그림', '<reproduced_by >shown_in']],
  pipeline: [['담당', '>managed_by'], ['코드 저장소', '>implemented_in'], ['이 분석 순서를 쓴 실행', '<uses:run'], ['함께 쓴 환경', '<uses:run >uses:environment'], ['함께 쓴 참조 데이터', '<uses:run >uses:reference'], ['이미지 분석', '<uses:image_analysis'], ['쓴 과제', '<uses:run <contains']],
  environment: [['담당', '>managed_by'], ['이 환경을 쓴 실행', '<uses:run'], ['분석 순서', '<uses:run >uses:pipeline'], ['쓴 과제', '<uses:run <contains'], ['이 환경에서 나온 그림', '<uses:run >generates >analyzed_into >shown_in']],
  reference: [['담당', '>managed_by'], ['저장 위치', '>stored_on'], ['이 참조를 쓴 실행', '<uses:run'], ['분석 순서', '<uses:run >uses:pipeline'], ['쓴 과제', '<uses:run <contains'], ['이 참조에서 나온 그림', '<uses:run >generates >analyzed_into >shown_in']],
  job: [['실행', '>job_of'], ['서버', '>runs_on'], ['수행한 사람', '>job_of >performed_by'], ['분석 순서', '>job_of >uses:pipeline']],
  public_dataset: [['정리 담당', '>managed_by'], ['입력으로 쓴 실행', '<inputs'], ['쓴 과제', '<inputs <contains'], ['학습에 쓴 모델', '<trained_on']],
  ai_model: [['담당', '>managed_by'], ['학습 데이터', '>trained_on'], ['저장 위치', '>stored_on'], ['쓴 실행', '<uses:run']],
  run: [['과제', '<contains'], ['수행한 사람', '>performed_by'], ['프로토콜 버전', '>uses:protocol_version'], ['시료', '>processes'], ['대상(동물 · 공여자 · 배치)', '>processes >derived_from'], ['계통 · 세포주', '>processes >derived_from >of_line'], ['시약 로트', '>uses:lot'], ['장비 · 현미경', '>uses:equipment|microscope'],
    ['촬영 세션', '<session_of'], ['분석 순서', '>uses:pipeline'], ['실행 환경', '>uses:environment'], ['참조 데이터', '>uses:reference'], ['계산 작업', '<job_of'], ['입력 데이터', '>inputs'], ['만든 데이터', '>generates'], ['저장 위치', '>generates >stored_on'],
    ['분석 결과', '>generates >analyzed_into:result'], ['그림', '>generates >analyzed_into:result >shown_in'], ['랩미팅 발표', '<covers:presentation'], ['후속 조치', '<covers:action_item'], ['대응한 심사 의견', '<addressed_by']],
  dataset: [['만든 실행', '<generates:run'], ['수행한 사람', '<generates:run >performed_by'], ['저장 위치', '>stored_on'], ['포함된 이미지 데이터', '<part_of:image_set'], ['분석 결과', '>analyzed_into'], ['그림', '>analyzed_into >shown_in'], ['이 데이터를 입력으로 쓴 실행', '<inputs'], ['데이터 공개 등록', '<deposit_of'], ['학습에 쓴 모델', '<trained_on']],
  result: [['데이터', '<analyzed_into:dataset'], ['실행', '<analyzed_into:dataset <generates:run'], ['코드 버전', '>reproduced_by'], ['이미지 분석', '<generates:image_analysis'], ['그림', '>shown_in'], ['원고', '>shown_in >part_of:manuscript']],
  person: [['사수', '<mentors'], ['지도하는 사람', '>mentors'], ['교육 이수', '<belongs_to:training'], ['학위 과정', '<belongs_to:degree_milestone'], ['책임 과제', '<led_by:project'], ['참여 과제', '>participates:project'], ['저자인 원고', '<authored_by:manuscript'], ['맡은 원고 섹션', '<authored_by:manuscript_section'], ['만든 그림', '<authored_by:figure'], ['계획서(책임 · 참여 · 실무)', '<led_by:proposal'], ['참여 계획서', '>participates:proposal'],
    ['맡은 계획서 항목', '<authored_by:proposal_section'], ['맡은 보고서', '<authored_by:grant_report'], ['초록', '<authored_by:abstract'], ['발표', '<presented_by:presentation'], ['강의', '<presented_by:lecture'], ['학회 등록 · 출장', '<attendee'], ['수상 · 지원', '<awarded_to'],
    ['구매 요청', '<requested_by'], ['발명한 특허', '<authored_by:patent'], ['담당하는 것', '<managed_by'], ['접근 권한이 있는 서버', '>has_access'], ['최근 실행', '<performed_by:run'], ['촬영 세션', '<performed_by:imaging_session']]
};

function hop(g, ids, token) {
  const dir = token[0], [rel, types] = token.slice(1).split(':'), allow = types ? types.split('|') : null, out = new Set();
  for (const id of ids) for (const e of dir === '>' ? g.out(id) : g.inn(id)) {
    if (e.type !== rel) continue;
    const other = dir === '>' ? e.to : e.from;
    if (!allow || allow.includes(g.byId.get(other)?.type)) out.add(other);
  }
  return [...out];
}
const when = n => String(n.attrs?.date || n.attrs?.start || n.attrs?.due || '');

// g를 넘기면 다시 만들지 않습니다(화면에서 여러 번 부를 때).
// 각 묶음에는 연결 그래프를 그릴 때 쓰는 위계가 붙습니다: parent는 이 묶음이 거쳐 온 앞 묶음의 번호(-1이면 객체 자신), depth는 객체에서 몇 번째 단인지, rel은 앞 묶음에서 이 묶음으로 오는 관계와 방향입니다.
export function dossier(onto, id, g = view(onto), limit = 8) {
  const target = g.byId.get(id);
  if (!target) return null;
  const rules = RULES[target.type], sections = [];
  if (rules) {
    for (const [label, path] of rules) {
      const tokens = path.trim().split(/\s+/), ids = tokens.reduce((cur, tok) => hop(g, cur, tok), [id]).filter(x => x !== id);
      if (!ids.length) continue;
      const nodes = ids.map(x => g.byId.get(x)).sort((a, b) => when(b).localeCompare(when(a)));
      sections.push({ label, total: nodes.length, ids: nodes.slice(0, limit).map(n => n.id), tokens });
    }
    // 앞 묶음: 경로가 이 묶음 경로의 앞부분과 같은 것 가운데 가장 긴 것
    const base = t => t.split(':')[0];
    sections.forEach((s, i) => {
      let parent = -1, len = 0;
      sections.forEach((o, j) => { if (j !== i && o.tokens.length < s.tokens.length && o.tokens.length > len && o.tokens.every((t, k) => t === s.tokens[k])) { parent = j; len = o.tokens.length; } });
      s.parent = parent;
      const last = s.tokens[s.tokens.length - 1], steps = s.tokens.slice(len);
      s.rel = { type: base(last).slice(1), out: last[0] === '>', hops: steps.length };
    });
    for (const s of sections) { let d = 1, p = s.parent; while (p >= 0) { d++; p = sections[p].parent; } s.depth = d; }
  } else {
    // 규칙이 없는 종류는 직접 이어진 것을 종류별로 묶습니다.
    const by = new Map();
    for (const e of [...g.out(id), ...g.inn(id)]) { const other = g.byId.get(e.from === id ? e.to : e.from), k = other.type + '|' + e.type + '|' + (e.from === id); if (!by.has(k)) by.set(k, { type: other.type, rel: { type: e.type, out: e.from === id, hops: 1 }, m: new Map() }); by.get(k).m.set(other.id, other); }
    for (const x of by.values()) { const nodes = [...x.m.values()].sort((a, b) => when(b).localeCompare(when(a))); sections.push({ label: TYPES[x.type].label, total: nodes.length, ids: nodes.slice(0, limit).map(n => n.id), parent: -1, depth: 1, rel: x.rel }); }
  }
  for (const s of sections) delete s.tokens;
  return { id, type: target.type, sections };
}

// 대화 답변에 쓰는 글 줄입니다.
export function dossierLines(onto, id, g = view(onto), max = 14) {
  const d = dossier(onto, id, g, 5);
  if (!d) return [];
  return d.sections.slice(0, max).map(s => s.label + ': ' + s.ids.map(x => g.byId.get(x).name).join(', ') + (s.total > s.ids.length ? ' 외 ' + (s.total - s.ids.length).toLocaleString() + '건' : ''));
}
