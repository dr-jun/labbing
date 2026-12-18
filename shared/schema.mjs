// Labbing 연구실 온톨로지의 설계도입니다(수행계획서 기술 도식 3 "AI-native 연구실 온톨로지").
// 문서의 지식을 실행 가능한 객체 · 관계 · 상태로 연결합니다. 서버와 화면이 함께 씁니다.

// 분류 위계입니다: 대분류(4) → 영역(16) → 묶음 → 하위 카테고리(종류, 또는 종류를 더 나눈 분류) → 객체.
// 한 객체는 정확히 한 하위 카테고리에만 속하고(겹치지 않음), 연구실의 일은 어느 영역엔가 자리가 있습니다(빠지지 않음). 시험이 이 두 가지를 확인합니다.
// 경계 규칙: ① 현미경은 '이미징', 서버는 '바이오인포매틱스 · 서버'에만 두고 '장비 · 시설'에서는 뺍니다. ② 이미지 원본은 '이미징', 실행 단위의 원자료 묶음은 '데이터 · 결과 · Figure'입니다.
// ③ 선정된 과제는 '연구 과제', 신청과 보고는 '정부과제'입니다. ④ 사람이 갖춘 자격(교육 이수 · 학위 과정)은 '구성원', 문서로 된 규정(SOP · 윤리 승인)은 '규정 · 안전'입니다.
export const GROUPS = [
  { id: 'ops', label: '사람과 과제', desc: '누가 무엇을 위해 하나' },
  { id: 'resource', label: '시료 · 시약 · 장비', desc: '무엇을 가지고 하나' },
  { id: 'work', label: '실험과 결과', desc: '무엇을 했고 무엇이 나왔나' },
  { id: 'share', label: '논문 · 발표 · 특허', desc: '어디에 내고 알렸나' }
];
// 영역. bands는 영역 안의 묶음이고, 종류의 소속은 여기에만 적습니다(종류 하나는 한 묶음에만 나옵니다).
export const CATEGORIES = [
  { id: 'people', group: 'ops', label: '구성원', desc: '직군별 구성원과 자격 · 학위 과정', bands: [['구성원', ['person']], ['자격 · 과정', ['training', 'degree_milestone']]] },
  { id: 'project', group: 'ops', label: '연구 과제', desc: '수행 중인 과제와 함께하는 기관', bands: [['과제', ['project']], ['협력', ['partner']]] },
  { id: 'grant', group: 'ops', label: '정부과제', desc: '공고 · 연구계획서 · 예산 · 보고서 · 평가', bands: [['기관 · 공고', ['agency', 'grant_call']], ['계획서', ['proposal', 'proposal_section', 'budget_item', 'deliverable']], ['수행 관리', ['grant_report', 'evaluation']]] },
  { id: 'finance', group: 'ops', label: '구매 · 연구비', desc: '과제별 연구비 집행과 구매 요청', bands: [['연구비', ['fund']], ['구매', ['purchase', 'vendor']]] },
  { id: 'compliance', group: 'ops', label: '규정 · 안전', desc: '윤리 승인과 표준 운영 절차', bands: [['승인', ['ethics']], ['절차', ['sop']]] },
  { id: 'sample', group: 'resource', label: '시료 · 생물자원', desc: '동물 · 공여자 · 세포 · 조직 시료와 계통', bands: [['시료', ['sample']], ['계통 · 세포주', ['strain', 'cell_line']]] },
  { id: 'stock', group: 'resource', label: '시약 · 재고', desc: '시약과 로트, 남은 수량과 유효기간', bands: [['시약', ['reagent']], ['재고', ['lot']]] },
  { id: 'equipment', group: 'resource', label: '장비 · 시설', desc: '실험 장비 · 예약 · 유지보수와 방', bands: [['장비', ['equipment', 'reservation', 'maintenance']], ['시설', ['room']]] },
  { id: 'experiment', group: 'work', label: '실험', desc: '프로토콜과 실행', bands: [['방법', ['protocol', 'protocol_version']], ['실행', ['run']]] },
  { id: 'imaging', group: 'work', label: '이미징', desc: '현미경 · 촬영 조건 · 촬영 기록 · 이미지', bands: [['현미경', ['microscope', 'objective']], ['촬영 조건', ['fluor_channel', 'stain_panel', 'imaging_setup']], ['촬영 기록', ['imaging_session']], ['이미지', ['image_set', 'image_analysis']]] },
  { id: 'compute', group: 'work', label: '바이오인포매틱스 · 서버', desc: '인프라 · 코드 · 실행 조건 · 계산 기록', bands: [['인프라', ['server', 'storage', 'backup', 'service', 'license']], ['코드', ['repository', 'code_version', 'pipeline']], ['실행 조건', ['environment', 'reference']], ['계산 기록', ['job']], ['외부 데이터 · 모델', ['public_dataset', 'ai_model']]] },
  { id: 'data', group: 'work', label: '데이터 · 결과 · Figure', desc: '원자료 → 분석 결과 → 그림', bands: [['데이터', ['dataset']], ['분석 결과', ['result']], ['Figure', ['figure', 'figure_version', 'stat_test', 'source_data']]] },
  { id: 'paper', group: 'share', label: '논문', desc: '쓰고 있는 원고 · 투고와 심사 · 공개 자료 · 문헌', bands: [['원고', ['manuscript', 'manuscript_version', 'manuscript_section']], ['투고 · 심사', ['journal', 'submission', 'review_comment']], ['공개 · 보충', ['data_deposit', 'supplement']], ['문헌', ['literature']]] },
  { id: 'conference', group: 'share', label: '학회', desc: '학회 일정 · 초록 · 참가 · 수상', bands: [['학회', ['conference', 'abstract']], ['참가', ['registration', 'trip']], ['수상', ['award']]] },
  { id: 'talk', group: 'share', label: '발표 · 강의', desc: '랩미팅 · 발표 · 세미나 · 강의', bands: [['랩미팅', ['lab_meeting', 'action_item']], ['발표', ['presentation', 'slide_deck']], ['세미나', ['seminar']], ['강의', ['course', 'lecture']]] },
  { id: 'ip', group: 'share', label: '지식재산 · 계약', desc: '특허와 계약 · 협약', bands: [['지식재산', ['patent']], ['계약', ['agreement']]] }
];
const HOME = {};
for (const c of CATEGORIES) for (const [band, types] of c.bands) for (const t of types) HOME[t] = { cat: c.id, group: c.label, band };

// 종류를 더 나눈 분류입니다(객체의 class 속성). 값이 없거나 목록에 없으면 '미분류'로 모읍니다.
export const CLASSES = {
  person: ['교수', '박사후연구원', '박사과정', '석사과정', '연구원', '연구인턴', '행정'],
  project: ['정부 지원', '교내', '산학 · 공동연구', '기타 외부', '연구실 자체'],
  ethics: ['동물실험(IACUC)', '사람 대상(IRB)', '생물안전(IBC)'],
  sample: ['동물 개체', '사람 공여자', '세포 배치', '조직 · 유래 시료'],
  reagent: ['항체', '효소 · 단백질', '키트 · 패널', '화합물 · 염색 시약', '배지 · 기타'],
  equipment: ['유세포분석', '분자 · 생화학', '조직 · 병리', '동물 실험', '세포 배양 · 보관', '공용 · 핵심시설'],
  protocol: ['동물 모델', '조직 처리', '유세포분석', '분자생물학', '영상 · 조직학', '단일세포 · 공간', '세포 배양', '미생물', '계산 분석'],
  run: ['실험 실행', '계산 실행']
};
export const UNCLASSED = '미분류';
// 객체가 속한 분류. 분류가 없는 종류는 null입니다.
export const classOf = e => CLASSES[e.type] ? (CLASSES[e.type].includes(e.attrs?.class) ? e.attrs.class : UNCLASSED) : null;
// 하위 카테고리의 열쇠: 종류, 또는 '종류:분류'
export const subcatOf = e => { const c = classOf(e); return c ? e.type + ':' + c : e.type; };

// 객체 종류. 소속(cat · group · band)은 위의 CATEGORIES에서 가져옵니다. hint는 AI 구조화가 종류를 고를 때 읽습니다.
const K = (label, hint) => ({ label, hint });
const TYPE_DEFS = {
  person: K('구성원', 'researcher, technician, administrator or PI by name'),
  training: K('교육 이수', 'completed safety, ethics or instrument training of one person with expiry'),
  degree_milestone: K('학위 과정', 'degree milestone of a student: qualifying exam, proposal, defense'),
  project: K('프로젝트', 'research project or aim, usually with an ID like P-07'),
  partner: K('협력 기관', 'collaborating or subcontracted institution'),
  ethics: K('윤리 승인', 'IACUC, IRB or biosafety approval with a number and expiry'),
  sop: K('SOP', 'standard operating procedure document'),
  fund: K('연구비', 'yearly budget and spending of a project'),
  purchase: K('구매 요청', 'purchase request or order of a reagent with amount and status'),
  vendor: K('공급사', 'supplier of reagents or instruments'),
  protocol: K('프로토콜', 'named laboratory procedure, without version'),
  protocol_version: K('프로토콜 버전', 'a specific version of a protocol, e.g. "Skin digestion protocol v3"'),
  run: K('실행', 'one experimental or computational run, usually with an ID like R-014'),
  sample: K('시료', 'sample, specimen, animal or aliquot, e.g. S-031 or mouse M-12'),
  strain: K('동물 계통', 'mouse strain or genotype line'),
  cell_line: K('세포주', 'cell line or organoid line'),
  reagent: K('시약', 'reagent or material name without lot'),
  lot: K('시약 로트', 'a specific reagent lot, e.g. "Collagenase IV lot C4-2291"'),
  equipment: K('장비', 'instrument or equipment that is not a microscope or a server'),
  reservation: K('예약', 'equipment, microscope or room booking with time'),
  maintenance: K('유지보수 기록', 'calibration, repair or inspection of an instrument'),
  room: K('방', 'room of the lab with a room number'),
  // 이미징
  microscope: K('현미경', 'microscope or slide scanner'),
  objective: K('대물렌즈', 'objective lens of a microscope, e.g. 63x/1.40 Oil'),
  fluor_channel: K('형광 채널', 'fluorescence or brightfield channel with excitation line'),
  stain_panel: K('염색 패널', 'named combination of stains or antibody-fluorophore pairs'),
  imaging_setup: K('촬영 설정', 'named acquisition preset: objective, channels, z-step, tiling'),
  imaging_session: K('촬영 세션', 'one imaging session, usually with an ID like IS-0123'),
  image_set: K('이미지 데이터', 'image file set from one session, e.g. IMG-0123'),
  image_analysis: K('이미지 분석', 'quantification of an image set, e.g. IA-0045'),
  // 바이오인포매틱스 · 서버
  server: K('서버', 'compute server, node or workstation'),
  storage: K('데이터 서버', 'storage volume, NAS, archive or bucket'),
  backup: K('백업 기록', 'one backup run of a storage volume'),
  service: K('서비스', 'software service running on a server, e.g. scheduler or notebook hub'),
  repository: K('코드 저장소', 'source code repository'),
  code_version: K('코드 버전', 'analysis code version or commit'),
  pipeline: K('분석 순서', 'analysis pipeline or workflow'),
  environment: K('실행 환경', 'conda environment or container image with versions'),
  reference: K('참조 데이터', 'reference genome, annotation, index or panel definition'),
  job: K('계산 작업', 'one scheduler job, e.g. J-00123'),
  public_dataset: K('공개 데이터', 'public dataset or series reused by the lab'),
  ai_model: K('AI 모델', 'trained model or checkpoint'),
  dataset: K('데이터', 'raw data set or folder, e.g. D-207'),
  result: K('분석 결과', 'analysis result, e.g. A-09'),
  // Figure
  figure: K('Figure', 'a figure or figure panel in a manuscript, e.g. "Figure 2B"'),
  figure_version: K('그림 버전', 'a dated version of a figure panel'),
  stat_test: K('통계 검정', 'statistical test used in a figure with n'),
  source_data: K('원자료 표', 'source data file of a figure'),
  // 논문
  manuscript: K('원고', 'manuscript being written'),
  manuscript_version: K('원고 버전', 'a dated draft or revision of a manuscript'),
  manuscript_section: K('원고 섹션', 'section of a manuscript with owner and status'),
  journal: K('학술지', 'journal or preprint server'),
  submission: K('투고', 'one submission of a manuscript to a journal'),
  review_comment: K('심사 의견', 'one reviewer comment and the response to it'),
  data_deposit: K('데이터 공개 등록', 'data deposit to a public archive for a manuscript'),
  supplement: K('보충 자료', 'supplementary table, figure or movie'),
  literature: K('문헌', 'published paper the lab cites or discusses'),
  // 정부과제
  agency: K('지원기관', 'funding agency or managing institution'),
  grant_call: K('사업 공고', 'call for proposals with a deadline'),
  proposal: K('연구계획서', 'grant proposal the lab writes or wrote'),
  proposal_section: K('계획서 항목', 'section of a proposal with owner and status'),
  budget_item: K('예산 항목', 'budget line of a proposal'),
  deliverable: K('성과 목표', 'promised outcome or indicator of a proposal'),
  grant_report: K('보고서', 'annual, stage or final report of a funded project'),
  evaluation: K('평가', 'selection, stage or final evaluation'),
  // 학회
  conference: K('학회', 'conference or meeting with dates and place'),
  abstract: K('초록', 'abstract submitted to a conference'),
  registration: K('등록', 'conference registration of one person'),
  trip: K('출장', 'travel request for a conference'),
  award: K('수상 · 지원', 'award or travel grant'),
  // 발표 · 강의
  lab_meeting: K('랩미팅', 'one lab meeting'),
  presentation: K('발표', 'talk, poster, journal club or progress report'),
  slide_deck: K('발표자료', 'slide deck or poster file'),
  action_item: K('후속 조치', 'action item from a meeting with owner and due date'),
  seminar: K('세미나', 'invited seminar by an outside speaker'),
  course: K('강좌', 'course taught by a lab member'),
  lecture: K('강의', 'one lecture of a course'),
  license: K('소프트웨어 라이선스', 'software license with seats and expiry'),
  patent: K('특허', 'patent application or registration'),
  agreement: K('계약 · 협약', 'contract, material transfer agreement or collaboration agreement')
};
export const TYPES = Object.fromEntries(Object.entries(TYPE_DEFS).map(([t, d]) => [t, { ...d, ...HOME[t] }]));
export const TYPE_IDS = Object.keys(TYPES);
// 교정 · 예약 · 실행에서 '장비'로 함께 다루는 종류와, 연구실 지도에서 방에 놓이는 종류입니다.
export const INSTRUMENT_TYPES = ['equipment', 'microscope'];
export const PLACED_TYPES = ['equipment', 'microscope', 'server'];
// 하위 카테고리 목록: 영역 → [{ key, type, class, label, band }]. 분류가 있는 종류는 분류마다 하나씩 나옵니다.
export function subcatsOf(catId) {
  const c = CATEGORIES.find(x => x.id === catId); if (!c) return [];
  return c.bands.flatMap(([band, types]) => types.flatMap(t => CLASSES[t] ? [...CLASSES[t], UNCLASSED].map(k => ({ key: t + ':' + k, type: t, class: k, label: k === UNCLASSED ? TYPES[t].label + ' · ' + k : k, band })) : [{ key: t, type: t, class: null, label: TYPES[t].label, band }]));
}
export const isInstrument = type => INSTRUMENT_TYPES.includes(type);

// 관계 종류. from/to는 허용되는 객체 종류입니다. 도식의 대표 관계(포함·처리·생성·분석·사용·재현 근거)를 그대로 쓰고, 새 영역의 관계를 더했습니다.
const WORK = ['run', 'figure', 'result', 'manuscript_section'];
export const RELATIONS = {
  contains: { label: '포함', from: ['project'], to: ['run'] },
  performed_by: { label: '수행', from: ['run', 'imaging_session', 'image_analysis'], to: ['person'] },
  processes: { label: '처리', from: ['run'], to: ['sample'] },
  uses: { label: '사용', from: ['run', 'imaging_session', 'image_analysis', 'stain_panel', 'imaging_setup', 'presentation', 'lecture', 'job'], to: ['protocol_version', 'equipment', 'lot', 'microscope', 'pipeline', 'environment', 'reference', 'ai_model', 'imaging_setup', 'stain_panel', 'objective', 'reagent', 'code_version', 'slide_deck'] },
  generates: { label: '생성', from: ['run', 'sample', 'imaging_session', 'image_analysis'], to: ['dataset', 'image_set', 'result'] },
  analyzed_into: { label: '분석', from: ['dataset', 'image_set'], to: ['result', 'image_analysis'] },
  reproduced_by: { label: '재현 근거', from: ['result'], to: ['code_version'] },
  derived_from: { label: '유래', from: ['sample'], to: ['sample'] },
  version_of: { label: '버전', from: ['protocol_version', 'code_version', 'manuscript_version', 'figure_version'], to: ['protocol', 'repository', 'manuscript', 'figure'] },
  lot_of: { label: '로트', from: ['lot'], to: ['reagent'] },
  reserves: { label: '예약 대상', from: ['reservation'], to: ['equipment', 'microscope', 'room'] },
  reserved_by: { label: '예약자', from: ['reservation'], to: ['person'] },
  follows: { label: '준수', from: ['protocol_version', 'run', 'training'], to: ['sop'] },
  shown_in: { label: '그림', from: ['result'], to: ['figure'] },
  led_by: { label: '책임', from: ['project', 'proposal', 'manuscript'], to: ['person'] },
  participates: { label: '참여', from: ['person'], to: ['project', 'proposal'] },
  managed_by: { label: '담당', from: ['equipment', 'sop', 'project', 'microscope', 'server', 'storage', 'service', 'repository', 'pipeline', 'environment', 'reference', 'ai_model', 'ethics', 'grant_report', 'proposal', 'conference', 'course', 'seminar', 'data_deposit', 'review_comment', 'action_item', 'public_dataset', 'license', 'room', 'fund', 'patent', 'agreement', 'maintenance', 'strain', 'cell_line'], to: ['person'] },
  inputs: { label: '입력', from: ['run'], to: ['dataset', 'public_dataset'] },
  // 구성
  part_of: { label: '구성', from: ['figure', 'manuscript_section', 'supplement', 'source_data', 'data_deposit', 'proposal_section', 'budget_item', 'deliverable', 'lecture', 'objective', 'image_set', 'action_item'], to: ['manuscript', 'figure', 'proposal', 'course', 'microscope', 'dataset', 'lab_meeting'] },
  authored_by: { label: '작성', from: ['manuscript', 'manuscript_section', 'figure', 'abstract', 'proposal_section', 'slide_deck', 'grant_report', 'patent'], to: ['person'] },
  // 이미징
  session_of: { label: '촬영한 실행', from: ['imaging_session'], to: ['run'] },
  images: { label: '촬영 대상', from: ['imaging_session'], to: ['sample'] },
  has_channel: { label: '채널', from: ['imaging_setup', 'stain_panel'], to: ['fluor_channel'] },
  // 계산
  job_of: { label: '작업', from: ['job'], to: ['run'] },
  runs_on: { label: '서버', from: ['job', 'service', 'storage', 'license'], to: ['server'] },
  stored_on: { label: '저장 위치', from: ['dataset', 'image_set', 'ai_model', 'reference'], to: ['storage'] },
  backs_up: { label: '백업 대상', from: ['backup'], to: ['storage'] },
  implemented_in: { label: '코드', from: ['pipeline'], to: ['repository'] },
  trained_on: { label: '학습 데이터', from: ['ai_model'], to: ['dataset', 'public_dataset'] },
  has_access: { label: '접근 권한', from: ['person'], to: ['server'] },
  // Figure · 논문
  tested_by: { label: '통계', from: ['figure'], to: ['stat_test'] },
  supported_by: { label: '근거 과제', from: ['manuscript', 'patent'], to: ['project'] },
  targets: { label: '목표 학술지', from: ['manuscript'], to: ['journal'] },
  submitted_to: { label: '제출처', from: ['submission', 'abstract', 'proposal'], to: ['journal', 'conference', 'grant_call'] },
  submission_of: { label: '투고본', from: ['submission'], to: ['manuscript_version'] },
  comment_on: { label: '심사 대상', from: ['review_comment'], to: ['submission'] },
  addressed_by: { label: '대응', from: ['review_comment'], to: WORK },
  cites: { label: '인용', from: ['manuscript', 'proposal', 'lecture', 'presentation'], to: ['literature', 'figure', 'manuscript'] },
  deposit_of: { label: '공개 데이터', from: ['data_deposit'], to: ['dataset', 'image_set'] },
  approved_under: { label: '윤리 승인', from: ['project', 'manuscript', 'proposal'], to: ['ethics'] },
  // 정부과제
  issued_by: { label: '주관', from: ['grant_call', 'evaluation'], to: ['agency'] },
  funded_by: { label: '지원기관', from: ['project'], to: ['agency'] },
  awarded_as: { label: '선정 과제', from: ['proposal'], to: ['project'] },
  report_of: { label: '보고 대상', from: ['grant_report'], to: ['project'] },
  evaluates: { label: '평가 대상', from: ['evaluation'], to: ['proposal', 'project'] },
  with_partner: { label: '협력', from: ['proposal', 'project', 'agreement'], to: ['partner'] },
  // 학회 · 발표
  attends: { label: '참가 학회', from: ['registration', 'trip'], to: ['conference'] },
  attendee: { label: '참가자', from: ['registration', 'trip', 'lab_meeting'], to: ['person'] },
  charged_to: { label: '연구비', from: ['registration', 'trip', 'purchase'], to: ['project'] },
  awarded_to: { label: '수상자', from: ['award'], to: ['person'] },
  awarded_for: { label: '수상 대상', from: ['award'], to: ['abstract', 'presentation'] },
  presented_at: { label: '발표 자리', from: ['presentation'], to: ['lab_meeting', 'conference'] },
  presented_by: { label: '발표자', from: ['presentation', 'lecture'], to: ['person'] },
  covers: { label: '다룸', from: ['presentation', 'lecture', 'abstract', 'action_item', 'review_comment', 'deliverable', 'proposal_section', 'patent', 'agreement', 'degree_milestone'], to: ['project', 'manuscript', 'figure', 'literature', 'run', 'abstract'] },
  // 구성원 · 자원 · 구매 (0.10.0)
  belongs_to: { label: '대상 구성원', from: ['training', 'degree_milestone'], to: ['person'] },
  mentors: { label: '지도', from: ['person'], to: ['person'] },
  of_line: { label: '계통 · 세포주', from: ['sample'], to: ['strain', 'cell_line'] },
  located_in: { label: '위치', from: ['equipment', 'microscope', 'server'], to: ['room'] },
  maintains: { label: '유지보수 대상', from: ['maintenance'], to: ['equipment', 'microscope', 'server'] },
  fund_of: { label: '과제', from: ['fund'], to: ['project'] },
  orders: { label: '품목', from: ['purchase'], to: ['reagent'] },
  supplied_by: { label: '공급사', from: ['purchase'], to: ['vendor'] },
  requested_by: { label: '요청', from: ['purchase'], to: ['person'] },
  received_as: { label: '입고 로트', from: ['purchase'], to: ['lot'] }
};
export const RELATION_IDS = Object.keys(RELATIONS);

// 객체 속성. 값은 원문 그대로의 글자이고, 점검할 때만 숫자·날짜로 읽습니다.
export const ATTRS = {
  person: { class: '직군', role: '역할', since: '합류' },
  training: { course: '교육', date: '이수일', expiry: '만료일' },
  degree_milestone: { kind: '단계', date: '날짜', status: '상태' },
  project: { class: '재원', period: '기간', funder: '지원' },
  fund: { year: '연도', budget: '예산', spent: '집행', rate: '집행률', due: '집행 마감' },
  purchase: { date: '요청일', quantity: '수량', amount: '금액', status: '상태', due: '입고 예정' },
  vendor: { kind: '구분' },
  strain: { background: '배경', source: '출처' },
  cell_line: { species: '유래', source: '출처' },
  room: { floor: '층', use: '용도' },
  maintenance: { date: '날짜', kind: '구분', result: '결과', next: '다음 예정' },
  license: { kind: '구분', seats: '좌석', expiry: '만료일' },
  patent: { status: '상태', date: '날짜' },
  agreement: { kind: '구분', status: '상태', date: '체결일', expiry: '만료일' },
  ethics: { class: '구분', kind: '구분', number: '승인 번호', expiry: '만료일' },
  run: { class: '구분', date: '날짜', status: '상태', qc: 'QC', review: '과학적 검토', repeat_of: '다시 찍은 실행' },
  protocol: { class: '분류' },
  reagent: { class: '분류' },
  protocol_version: { version: '버전', date: '시행일', change: '변경 내용' },
  lot: { quantity: '남은 수량', minimum: '최소 보유량', unit: '단위', expiry: '유효기간' },
  equipment: { class: '분류', location: '위치', calibration_due: '교정 만료일', service_company: '수리 업체', service_person: '수리 담당', service_phone: '수리 전화', service_email: '수리 메일' },
  reservation: { start: '시작', end: '끝', purpose: '용도' },
  sample: { class: '구분', kind: '종류' },
  microscope: { location: '위치', kind: '방식', calibration_due: '교정 만료일', service_company: '수리 업체', service_person: '수리 담당', service_phone: '수리 전화', service_email: '수리 메일' },
  objective: { magnification: '배율', na: '개구수', immersion: '침지' },
  fluor_channel: { excitation: '여기 파장', detection: '검출' },
  stain_panel: { targets: '표지' },
  imaging_setup: { zstep: 'z 간격', tiling: '타일', pixel: '화소 크기' },
  imaging_session: { date: '날짜' },
  image_set: { format: '형식', size_gb: '크기(GB)', channels: '채널 수' },
  image_analysis: { date: '날짜', measure: '측정' },
  server: { location: '위치', kind: '구분', cpu: 'CPU', memory: '메모리', gpu: 'GPU', os: '운영체제', warranty: '보증 만료일' },
  storage: { kind: '구분', capacity_tb: '용량(TB)', used_tb: '사용(TB)', policy: '보관 정책' },
  backup: { date: '날짜', status: '상태' },
  service: { kind: '구분', url: '주소' },
  repository: { language: '언어', visibility: '공개 범위' },
  code_version: { commit: '커밋' },
  // 0.22.0 격리 분석으로 남긴 재현 기록(server/analysis.mjs)
  result: { value: '값', reproduced: '재현', fingerprint: '결과 확인 번호' },
  pipeline: { engine: '실행 방식', steps: '단계' },
  environment: { kind: '구분', built: '만든 날' },
  reference: { organism: '생물종', release: '판' },
  job: { date: '날짜', status: '상태', hours: '걸린 시간', gpu_hours: 'GPU 시간' },
  public_dataset: { source: '출처', year: '공개 연도', cells: '규모' },
  ai_model: { kind: '구분', version: '버전', date: '만든 날' },
  figure: { legend: '범례', status: '상태' },
  figure_version: { date: '날짜', change: '바꾼 것' },
  stat_test: { method: '방법', n: 'n' },
  source_data: { format: '형식' },
  manuscript: { title: '제목', status: '상태', kind: '구분', due: '기한' },
  manuscript_version: { date: '날짜', note: '내용' },
  manuscript_section: { status: '상태', words: '분량' },
  journal: { kind: '구분' },
  submission: { date: '투고일', status: '상태', due: '수정 기한' },
  review_comment: { reviewer: '심사위원', status: '상태' },
  data_deposit: { archive: '저장소', status: '상태' },
  supplement: { kind: '구분' },
  literature: { year: '연도', kind: '구분' },
  agency: { kind: '구분' },
  grant_call: { due: '접수 마감', scale: '규모', period: '연구 기간' },
  proposal: { status: '상태', due: '접수 마감', amount: '신청 금액', progress: '작성 진행' },
  proposal_section: { status: '상태', pages: '분량' },
  budget_item: { amount: '금액', status: '상태' },
  deliverable: { target: '목표', done: '실적' },
  grant_report: { kind: '구분', due: '마감', status: '상태' },
  partner: { kind: '구분', role: '역할' },
  evaluation: { kind: '구분', date: '날짜', result: '결과' },
  conference: { start: '시작', end: '끝', place: '장소', kind: '구분', abstract_due: '초록 마감', early_due: '사전등록 마감' },
  abstract: { format: '형식', status: '상태', due: '마감' },
  registration: { status: '상태', due: '마감' },
  trip: { start: '출발', end: '귀국', status: '상태' },
  award: { date: '날짜', kind: '구분' },
  lab_meeting: { date: '날짜', place: '장소' },
  presentation: { date: '날짜', kind: '형식' },
  slide_deck: { format: '형식' },
  action_item: { due: '기한', status: '상태' },
  seminar: { date: '날짜', speaker: '연사', place: '장소' },
  course: { term: '학기', level: '대상' },
  lecture: { date: '날짜', week: '주차', status: '상태' }
};

// 상태 흐름(공통 규칙 '상태: 계획 → 실행 → 검토 → 완료').
export const RUN_STATUS = ['계획', '실행', '검토', '완료'];
// 실행이 끝난 것과 품질 확인, 과학적 판단은 서로 다른 상태입니다(논의 정리: 실행 완료 · QC 통과 · 과학적 검토 완료를 구분).
export const QC_STATUS = ['미확인', '통과', '실패'];
export const SCIENCE_STATUS = ['미검토', '검토 완료', '판단 불가'];

// 용어 정의입니다. NVIDIA Auto Ontology(Apache-2.0)의 Term 설계(설명 · 동의어로 질문 속 낱말을 같은 개념에 묶음)를 따랐습니다.
// 질문에 나온 낱말이 어느 용어에도 해당하지 않으면 에이전트는 지어내지 않고 '아직 기록에 없는 개념'이라고 답합니다.
export const TERMS = {
  person: { desc: '연구실 구성원', synonyms: ['사람', '담당', '담당자', '연구원', '학생', '구성원', '누가', '누구'] },
  project: { desc: '연구 과제 · 목표', synonyms: ['프로젝트', '과제', '연구 목표'] },
  protocol: { desc: '실험 절차', synonyms: ['프로토콜', '절차', '방법', 'sop'] },
  protocol_version: { desc: '특정 버전의 실험 절차', synonyms: ['버전', '프로토콜 버전'] },
  run: { desc: '한 번의 실험 실행', synonyms: ['실험', '실행', '런', '다음 실험'] },
  sample: { desc: '시료 · 동물 · 분주물', synonyms: ['시료', '샘플', '마우스', '조직', '분주'] },
  reagent: { desc: '시약 · 재료', synonyms: ['시약', '재료', '효소', '항체'] },
  lot: { desc: '특정 시약 로트와 재고', synonyms: ['로트', 'lot', '재고', '수량', '유효기간'] },
  equipment: { desc: '장비', synonyms: ['장비', '기기', '교정', '측정기'] },
  reservation: { desc: '장비 예약', synonyms: ['예약', '일정', '사용 시간'] },
  dataset: { desc: '원자료', synonyms: ['데이터', '원자료', '파일', '폴더'] },
  result: { desc: '분석 결과', synonyms: ['결과', '분석', '분석 결과'] },
  code_version: { desc: '분석 코드 버전', synonyms: ['코드', '커밋', '스크립트'] },
  figure: { desc: '논문 그림 · 패널', synonyms: ['figure', '그림', '패널', 'fig'] },
  sop: { desc: '표준 운영 절차', synonyms: ['sop', '표준 절차'] },
  ethics: { desc: '동물 · 사람 · 생물안전 윤리 승인', synonyms: ['윤리', 'iacuc', 'irb', '승인 번호', '동물실험 승인'] },
  microscope: { desc: '현미경 · 슬라이드 스캐너', synonyms: ['현미경', '공초점', '스캐너', '이미징 장비'] },
  imaging_session: { desc: '한 번의 촬영', synonyms: ['촬영', '이미징', '세션'] },
  imaging_setup: { desc: '촬영 조건', synonyms: ['촬영 설정', '취득 조건', '레이저', '대물렌즈'] },
  image_set: { desc: '이미지 파일 묶음', synonyms: ['이미지', '사진', '영상 데이터'] },
  server: { desc: '계산 서버', synonyms: ['서버', '노드', '워크스테이션', 'gpu'] },
  storage: { desc: '저장 공간', synonyms: ['데이터 서버', '스토리지', '저장 공간', '용량', '디스크', 'nas'] },
  backup: { desc: '백업 기록', synonyms: ['백업'] },
  pipeline: { desc: '분석 순서(파이프라인)', synonyms: ['분석 순서', '파이프라인', '워크플로'] },
  environment: { desc: '소프트웨어 실행 환경', synonyms: ['환경', '컨테이너', 'conda', '패키지 버전'] },
  reference: { desc: '참조 유전체 · 주석', synonyms: ['참조', '레퍼런스', '유전체', '주석'] },
  job: { desc: '스케줄러 작업', synonyms: ['작업', '잡', 'job'] },
  manuscript: { desc: '쓰고 있는 논문 원고', synonyms: ['논문', '원고', '초안', '투고'] },
  submission: { desc: '학술지 투고', synonyms: ['투고', '심사', '리비전', '수정본'] },
  review_comment: { desc: '심사위원 의견', synonyms: ['심사 의견', '리뷰어', '코멘트'] },
  literature: { desc: '읽거나 인용하는 문헌', synonyms: ['문헌', '참고문헌', '저널클럽 논문'] },
  proposal: { desc: '정부과제 연구계획서', synonyms: ['계획서', '제안서', '과제 신청', '정부과제', '연구비 신청'] },
  grant_call: { desc: '사업 공고', synonyms: ['공고', '사업', '접수 마감'] },
  grant_report: { desc: '과제 보고서', synonyms: ['보고서', '연차보고서', '최종보고서', '정산'] },
  budget_item: { desc: '예산 항목', synonyms: ['예산', '연구비', '인건비'] },
  conference: { desc: '학회', synonyms: ['학회', '학술대회', '컨퍼런스', '심포지엄'] },
  abstract: { desc: '학회 초록', synonyms: ['초록', '포스터 초록'] },
  trip: { desc: '출장', synonyms: ['출장', '항공', '숙박'] },
  lab_meeting: { desc: '랩미팅', synonyms: ['랩미팅', '회의', '미팅'] },
  presentation: { desc: '발표', synonyms: ['발표', '포스터', '저널클럽', '진행 보고', '구두 발표'] },
  action_item: { desc: '회의 후속 조치', synonyms: ['후속 조치', '할 일', '액션 아이템'] },
  seminar: { desc: '초청 세미나', synonyms: ['세미나', '초청 강연'] },
  course: { desc: '강좌', synonyms: ['강의', '수업', '강좌', '과목'] },
  deadline: { desc: '마감 · 기한', synonyms: ['마감', '기한', '언제까지', 'd-day'] },
  training: { desc: '교육 이수 기록', synonyms: ['교육 이수', '안전교육', '이수', '자격'] },
  degree_milestone: { desc: '학위 과정 단계', synonyms: ['학위', '예비심사', '본심사', '자격시험', '졸업'] },
  fund: { desc: '과제 연구비와 집행', synonyms: ['연구비', '예산 집행', '집행률', '잔액'] },
  purchase: { desc: '구매 요청 · 주문', synonyms: ['구매', '주문', '발주', '입고'] },
  vendor: { desc: '공급사', synonyms: ['공급사', '업체', '대리점'] },
  strain: { desc: '동물 계통', synonyms: ['계통', '결손 마우스', '리포터 마우스'] },
  cell_line: { desc: '세포주 · 오가노이드주', synonyms: ['세포주', '오가노이드'] },
  room: { desc: '실험실의 방', synonyms: ['방', '호실', '실험실 위치'] },
  maintenance: { desc: '장비 유지보수 기록', synonyms: ['유지보수', '수리', '점검', '교정 기록'] },
  license: { desc: '소프트웨어 라이선스', synonyms: ['라이선스', '소프트웨어 사용권'] },
  patent: { desc: '특허', synonyms: ['특허', '출원', '발명'] },
  agreement: { desc: '계약 · 협약', synonyms: ['계약', '협약', 'mta', '물질이전'] }
};

// 객체와 관계의 확인 상태. AI가 만든 것은 담당자 확인 전까지 제안으로 둡니다.
export const REVIEW = { proposed: 'AI 제안', confirmed: '확인됨', rejected: '거절됨' };

export function relationAllowed(type, fromType, toType) {
  const r = RELATIONS[type];
  return !!r && r.from.includes(fromType) && r.to.includes(toType);
}

// 같은 객체를 알아보기 위한 열쇠입니다. 대소문자·공백·괄호 차이는 무시합니다.
export function entityKey(type, name) {
  return type + ':' + String(name || '').toLowerCase().replace(/[()\[\]·.,]/g, ' ').replace(/\s+/g, ' ').trim();
}
