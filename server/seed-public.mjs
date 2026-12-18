// 공개 데모용 예시입니다. 과제 P-21~P-30은 실제 연구 주제를 참고해 만들었으므로, 밖에 공개할 때는 가상의 주제로 바꿉니다.
// LABBING_PUBLIC=1일 때만 적용합니다. 기준 정보(seed-data.mjs · seed-data-domains.mjs)의 글자를 제자리에서 바꾸므로 과제 번호 · 구조 · 수량은 그대로입니다.
// 바꾼 뒤에 실제 주제의 낱말이 하나도 남지 않았는지는 tests/public.test.mjs가 확인합니다(FORBIDDEN).
import * as base from './seed-data.mjs';
import * as domains from './seed-data-domains.mjs';

// [원래 글자, 바꿀 글자]. 위에서부터 차례로 적용하므로 긴 것을 먼저 적습니다.
const MAP = [
  // P-28 → 피부 혈관주위세포
  ['ACTA2 양성 림프관 근육세포의 분포와 기능', '피부 혈관주위세포의 분포와 장벽 기능'], ['ACTA2 양성 림프관 근육세포', '피부 혈관주위세포와 염증성 혈관 누출'],
  ['림프관 근육세포의 수축 기능 보고', '혈관주위세포의 혈관 안정화 보고'], ['림프관 근육세포', '혈관주위세포'], ['림프관 생물학', '피부 혈관 생물학'],
  ['Lymphatic vessel whole-mount', 'Vascular whole-mount'], ['Lymphatic endothelial cell culture', 'Dermal endothelial cell culture'], ['림프관', '혈관'], ['림프액', '조직액'],
  ['LYVE1', 'CD31'], ['aSMA', 'PDGFRb'], ['αSMA', 'PDGFRβ'], ['Acta2', 'Pdgfrb'], ['ACTA2', 'PDGFRB'],
  // P-29 → 진피 지방 전구세포
  ['IGFBP3 결손이 지방세포 분화에 미치는 영향', 'ZFP423 결손이 진피 지방 전구세포 분화에 미치는 영향'], ['IGFBP3 결손과 지방세포 분화', 'ZFP423 결손과 진피 지방 전구세포 분화'],
  ['IGFBP3와 지방 분화 보고', 'ZFP423과 지방 전구세포 결정 보고'], ['지방세포 원고', '진피 지방 원고'], ['Igfbp3', 'Zfp423'], ['IGFBP3', 'ZFP423'],
  // P-21 → 만성 두드러기 코호트
  ['면역매개 염증질환', '만성 두드러기'], ['염증질환 코호트', '두드러기 코호트'], ['강직성 척추염 환자 공여자', '만성 자발성 두드러기 환자 공여자'], ['류마티스관절염 환자 공여자', '콜린성 두드러기 환자 공여자'], ['건선 환자 공여자', '혈관부종 환자 공여자'],
  ['사람 류마티스관절염 윤활막 단일세포', '사람 만성 두드러기 병변 피부 단일세포'], ['사람 강직성 척추염 말초혈액 단일세포', '사람 두드러기 말초혈액 단일세포'], ['류마티스내과', '알레르기내과'], ['Synovial fluid cell isolation', 'Blister fluid cell isolation'],
  // P-22 · P-23 → 피부–장
  ['피부와 뇌를 잇는', '피부와 장을 잇는'], ['피부–뇌', '피부–장'], ['피부 노화와 알츠하이머병의 공통 전사체 탐색', '피부 노화와 장 노화의 공통 전사체 탐색'],
  ['사람 전전두엽 알츠하이머병 단일핵', '사람 대장 궤양성 대장염 단일세포'], ['사람 해마 노화 단일핵', '사람 소장 노화 단일세포'], ['사람 내후각피질 알츠하이머병 단일핵', '사람 회장 크론병 단일세포'],
  ['마우스 뇌 전 영역 단일세포', '마우스 장 전 구간 단일세포'], ['사람 뇌 미세아교세포 단일핵', '사람 장 대식세포 단일세포'], ['사람 뇌혈관 단일핵', '사람 장 혈관 단일세포'],
  ['알츠하이머병 단일핵 전사체 보고', '염증성 장질환 단일세포 전사체 보고'], ['알츠하이머병', '염증성 장질환'],
  // P-24 → 분자 도킹 실습서
  ['AI 신약개발 실전가이드 집필과 실습 코드', '분자 도킹 실습서 집필과 실습 코드'], ['AI 신약개발 실전가이드', '분자 도킹 실습서'], ['AI 신약개발 여름 워크숍', '분자 도킹 여름 워크숍'], ['aidd-book', 'docking-book'],
  // P-25 → 실험 기록 요약 에이전트
  ['약물 부작용 인과성 평가 Bot', '실험 기록 요약 Bot 평가'], ['약물 부작용 인과성 평가 기준 지침', '실험 기록 작성 지침'], ['합성 사례에 인과성 평가 기준 적용 후 전문가 기준과 대조', '합성 기록에 요약 기준 적용 후 전문가 요약과 대조'],
  ['인과성 평가 Bot', '기록 요약 Bot'], ['인과성 평가 일치도', '요약 일치도'], ['Causality assessment evaluation', 'Summary agent evaluation'], ['flygate-eval', 'labnote-eval'],
  // P-26 → 피부 장벽 지질막 시뮬레이션
  ['초파리 커넥톰 신경모델 기반 분자 탐색', '피부 장벽 지질막 시뮬레이션 기반 분자 탐색'], ['초파리 성체 뇌 커넥톰 보고', '각질층 지질 구조 시뮬레이션 보고'], ['커넥톰 기반 신경 모델에 보상 신호 입력', '지질막 모델에 분자 투과 조건 입력'],
  ['분자 도킹 → 신경 모델 입력 → 선호 학습', '분자 도킹 → 지질막 모델 입력 → 투과 학습'], ['커넥톰 시뮬레이션', '지질막 시뮬레이션'], ['Connectome simulation', 'Lipid membrane simulation'], ['선호 학습', '투과 학습'], ['fddd-sim', 'barrier-sim'],
  // P-27 → 피부과 문헌 질의응답
  ['수능 벤치마크로 보는 로컬 · API 모델 평가', '피부과 문헌 질의응답으로 보는 로컬 · API 모델 평가'], ['수능 문항으로 본 로컬 언어모델 평가', '피부과 문헌 질의응답으로 본 로컬 언어모델 평가'],
  ['국어 {', '사실 문항 {'], ['수학 {', '추론 문항 {'], ['수학 공통 문항 재사용 규칙 추가', '공통 문항 재사용 규칙 추가'], ['sat-bench', 'dermqa-bench'],
  // P-30 → 시약 안전 정보
  ['화장품 성분 안전성 근거 Bot', '시약 안전 정보 근거 연결 Bot'], ['성분 안전성 근거 Bot', '시약 안전 정보 Bot'], ['성분 {', '시약 {'], ['beautygate-eval', 'msds-eval'],
  ['해커톤 후속 과제', '교내 연구비'], ['해커톤 과제', '교내 연구비']
];
// 공개 예시에 남아 있으면 안 되는 낱말
export const FORBIDDEN = ['ACTA2', 'Acta2', 'IGFBP3', 'Igfbp3', '림프관', 'LYVE1', '알츠하이머', '커넥톰', '초파리', '수능', '신약개발', '화장품', '인과성', '강직성', '류마티스', '면역매개', '피부–뇌', '뇌혈관', '전전두엽', '미세아교', '해커톤',
  'flygate', 'fddd-sim', 'aidd-book', 'sat-bench', 'beautygate', 'Synovial', 'Lymphatic', 'Connectome', 'Causality'];

const swap = s => { let x = s; for (const [a, b] of MAP) if (x.includes(a)) x = x.split(a).join(b); return x; };
function walk(v, seen) {
  if (!v || typeof v !== 'object' || seen.has(v) || v instanceof RegExp) return;
  seen.add(v);
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { if (typeof v[i] === 'string') v[i] = swap(v[i]); else walk(v[i], seen); } return; }
  for (const k of Object.keys(v)) {
    const val = v[k], nk = swap(k);
    if (typeof val === 'string') v[k] = swap(val); else walk(val, seen);
    if (nk !== k) { v[nk] = v[k]; delete v[k]; }
  }
}
let done = false;
export function applyPublic() {
  if (done) return; done = true;
  const seen = new Set();
  for (const m of [base, domains]) for (const k of Object.keys(m)) walk(m[k], seen);
}
