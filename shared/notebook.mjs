// 실험노트(0.24.0 뒤 고침 11). ontology.labbing.app의 실험노트를 이 연구실의 기록(실행 · 시료 · Lot · 장비 · 데이터) 위로 옮긴 것입니다.
// 순서: 초안(기록 Bot이 예약 · Lot · 장비 기록을 모음) → 제출(작성자가 관찰과 판단을 채워 서명) → 확인(다른 사람이 읽음) → 잠김(고칠 수 없음).
// 이 파일은 화면과 서버가 함께 씁니다: 상태 · 구획 · 검수 기준 · 실험 방법의 우리말 이름.
export const NOTE_STATUS = ['draft', 'submitted', 'witnessed', 'locked'];
export const NOTE_LABEL = { draft: '초안', submitted: '제출', witnessed: '확인', locked: '잠김' };
export const NOTE_WHO = {
  draft: '기록 Bot이 예약 · Lot · 장비 기록을 모아 씁니다',
  submitted: '작성자가 관찰과 판단을 채워 서명합니다',
  witnessed: '작성자가 아닌 사람이 읽고 확인합니다',
  locked: '고칠 수 없습니다. 정정은 새 기록으로 덧붙입니다'
};
// 본문 구획. 적는 사람이 채우는 것은 관찰 · 결과 · 결론 · 이탈이고, 목적과 절차는 기록에서 옮겨 온 초안입니다.
export const NOTE_SECTIONS = [
  { key: 'purpose', label: '목적', hint: '무엇을 보려고 한 실험인지' },
  { key: 'procedure', label: '절차', hint: '어떤 순서와 조건으로 했는지' },
  { key: 'observations', label: '관찰', hint: '실험하면서 본 것을 그대로' },
  { key: 'results', label: '결과', hint: '잰 값과 단위' },
  { key: 'conclusion', label: '결론', hint: '이 결과로 무엇을 판단했는지' },
  { key: 'deviations', label: '이탈', hint: '프로토콜과 다르게 한 것과 이유' }
];
export const NOTE_KEYS = NOTE_SECTIONS.map(s => s.key);
// 검수 기준(통과선 80점). 판정 모델이 세 질문에 단계로 답하고, 쓸 수 없으면 아래 규칙으로 셉니다.
export const RUBRIC = { label: '실험노트 완결성', passAt: 0.8, dimensions: [
  { key: 'links', label: '연결 완결성', weight: 0.35, question: '사용한 시료, 시약 로트, 장비, 프로토콜 버전이 모두 연결되어 있습니까?', levels: ['연결이 거의 없습니다', '일부가 빠졌습니다', '모두 연결되어 있습니다'] },
  { key: 'repro', label: '재현 가능성', weight: 0.4, question: '다른 사람이 이 기록만 보고 같은 실험을 할 수 있습니까?', levels: ['핵심 조건이 빠져 따라 할 수 없습니다', '경험자가 추측으로 채우면 따라 할 수 있습니다', '기록만으로 그대로 따라 할 수 있습니다'] },
  { key: 'deviation', label: '이탈 명시', weight: 0.25, question: '프로토콜과 다르게 한 부분이 드러나 있습니까?', levels: ['다르게 했는데 적지 않았습니다', '다르게 한 사실은 적었으나 이유가 없습니다', '이탈과 이유가 적혀 있거나 이탈이 없습니다'] }
] };
export const total = dims => Math.round(RUBRIC.dimensions.reduce((s, d) => s + (dims.find(x => x.key === d.key)?.score ?? 0) * d.weight, 0) * 1000) / 1000;

// 규칙 검수: 빠진 연결의 비율 · 다시 하는 데 필요한 칸이 찼는지 · 이탈을 적었는지를 셉니다.
export function ruleCheck(n) {
  const links = n.missing.length ? Math.max(0, 1 - n.missing.length * 0.34) : 1;
  const has = k => String(n[k] || '').trim().length > 0, number = /\d/.test(n.results || '');
  const all = NOTE_KEYS.map(k => n[k] || '').join(' ');
  // 프로토콜 버전 · 절차 · 조건(온도 · 시간 · 농도) · 관찰 · 결과 · 숫자 · 대조 · 결론
  const parts = [[n.protocols.length > 0, 0.2], [has('procedure'), 0.15], [/\d\s*(°C|분|시간|일|주|회|mg|µ|μ|nmol|CFU|%|mM|mJ|rpm|색)/.test(n.procedure || ''), 0.15], [has('observations'), 0.15], [has('results'), 0.1], [number, 0.05], [n.calc || /대조|비히클|음성|기준/.test(all), 0.1], [has('conclusion'), 0.1]];
  const repro = Math.round(parts.reduce((s, [ok, v]) => s + (ok ? v : 0), 0) * 100) / 100;
  const told = has('deviations'), why = /때문|위해|이유|없어서|부족|늘려|줄여|맞추|확인하려|하려고|않아|못해|라서|어서/.test(n.deviations || '');
  const deviation = n.deviationFlag ? (told ? (why ? 1 : 0.5) : 0) : told && !why ? 0.5 : 1;
  const dims = [['links', links], ['repro', repro], ['deviation', deviation]].map(([key, score]) => ({ key, score, level: score >= 0.85 ? 2 : score >= 0.4 ? 1 : 0, confidence: null }));
  const score = total(dims);
  return { engine: 'rule', score, passed: score >= RUBRIC.passAt, dimensions: dims };
}

// 실험 방법: 우리말 이름과, 예시 연구실의 노트에 적는 관찰 한 줄입니다(예시 데이터에만 씁니다).
export const METHODS = {
  'Imiquimod application': ['이미퀴모드 도포', '도포 부위에 붉은기와 각질이 올라왔다. 체중 감소는 10%를 넘지 않았다.'],
  'Ear thickness measurement': ['귀 두께 측정', '같은 위치를 세 번 재어 평균을 적었다. 세 값의 차이는 0.02 mm 안이었다.'],
  'MC903 application': ['MC903 도포', '도포한 귀가 붉어지고 두꺼워졌다. 비히클 쪽은 변화가 없었다.'],
  'FFPE embedding': ['파라핀 포매', '조직이 블록 가운데에 수직으로 놓였다.'],
  'H&E staining': ['H&E 염색', '핵과 세포질이 또렷하게 나뉘어 보였다.'],
  'Slide scanning': ['슬라이드 스캔', '초점이 나간 타일은 다시 찍었다.'],
  'Blood serum collection': ['혈청 채취', '용혈된 튜브는 없었다.'],
  'IL-17A ELISA': ['IL-17A ELISA', '표준 곡선이 곧게 나왔고 빈 웰의 바탕값이 낮았다.'],
  'Oxazolone challenge': ['옥사졸론 접촉', '접촉한 귀에만 붓기가 나타났다.'],
  'TEWL measurement': ['경피 수분 손실 측정', '방 온도 22°C, 습도 45%에서 쟀다.'],
  'PBMC isolation': ['말초혈액 단핵구 분리', '층이 또렷하게 나뉘어 가운데 층만 걷었다.'],
  'Cell counting': ['세포 세기', '뭉친 세포가 적어 한 번만 걸렀다.'],
  'Fixed RNA profiling': ['고정 RNA 프로파일링', '고정한 세포의 뭉침이 적었다.'],
  'Library QC': ['라이브러리 품질 확인', '주 피크 하나만 보였고 어댑터 피크는 없었다.'],
  'Skin digestion': ['피부 소화', '조직이 고르게 풀렸고 남은 덩어리는 체로 걸렀다.'],
  'T cell staining panel': ['T 세포 염색', '단일 염색 대조와 음성 대조를 함께 넣었다.'],
  'Intracellular cytokine staining': ['세포 내 사이토카인 염색', '자극하지 않은 대조를 함께 염색했다.'],
  'Human biopsy processing': ['환자 생검 처리', '받은 지 한 시간 안에 처리했다.'],
  'Single-cell library': ['단일세포 라이브러리', '젤 비드가 고르게 나왔고 막힘이 없었다.'],
  'Spleen dissociation': ['비장 분리', '적혈구를 녹인 뒤 덩어리가 남지 않았다.'],
  'Compensation bead setup': ['보정 비드 준비', '색마다 양성 · 음성 봉우리가 갈라졌다.'],
  'Spectral unmixing QC': ['분광 분리 확인', '겹치는 색 두 쌍을 따로 확인했다.'],
  'GEO dataset curation': ['공개 데이터 정리', '시료 정보가 빠진 자료는 넣지 않았다.'],
  'scRNA-seq preprocessing': ['단일세포 전처리', '세포당 유전자 수가 너무 적은 세포를 뺐다.'],
  'scRNA-seq integration': ['단일세포 통합', '배치마다 세포가 고르게 섞였다.'],
  'Cell type annotation': ['세포 유형 이름 붙이기', '표지 유전자로 이름을 붙이고 애매한 묶음은 따로 적었다.'],
  'Olink plasma proteomics': ['혈장 단백질 측정', '기준 시료의 값이 앞선 판과 맞았다.'],
  'Albumin assay': ['알부민 측정', '두 번 재어 같은 값이 나왔다.'],
  'Clinical metadata harmonization': ['임상 정보 맞추기', '항목 이름을 한 가지로 맞췄다.'],
  'ILC staining panel': ['ILC 염색', '계통 표지 음성 세포를 먼저 걸러 봤다.'],
  'IL-33 intradermal injection': ['IL-33 피내 주사', '주사 자리가 부풀어 오른 것을 확인했다.'],
  'Scratching behavior recording': ['긁기 행동 녹화', '적응 시간 30분 뒤부터 세었다.'],
  'DNFB sensitization': ['DNFB 감작', '감작한 날부터 닷새 동안 피부 상태를 봤다.'],
  'Differential expression analysis': ['차등 발현 분석', '발현이 낮은 유전자는 먼저 뺐다.'],
  'Cell sorting': ['세포 분류', '분류한 세포를 다시 재어 순도를 확인했다.'],
  'Bulk RNA-seq library': ['RNA-seq 라이브러리', '인덱스가 겹치지 않는 것을 확인했다.'],
  'Lymphatic vessel whole-mount': ['림프관 전조직 염색', '조직을 펴서 주름 없이 올렸다.'],
  'Immunofluorescence staining': ['면역형광 염색', '1차 항체를 뺀 대조에서는 신호가 없었다.'],
  'Confocal imaging': ['공초점 촬영', '모든 시료를 같은 레이저 세기와 노출로 찍었다.'],
  'RNA extraction': ['RNA 추출', '펠릿이 보였고 A260/280은 2.0 안팎이었다.'],
  'RT-qPCR': ['RT-qPCR', '세 번 반복한 값이 0.3 Ct 안에 들었다.'],
  'Molecular docking': ['분자 도킹', '결합 자리 좌표를 앞선 실행과 같게 두었다.'],
  'IgE ELISA': ['IgE ELISA', '표준 곡선 범위를 넘은 시료는 더 묽혀 다시 쟀다.'],
  'Manuscript figure assembly': ['원고 그림 만들기', '원자료에서 다시 그려 값이 같은지 확인했다.'],
  'Diphtheria toxin depletion': ['디프테리아 독소 제거', '투여 이틀 뒤 해당 세포가 줄어든 것을 봤다.'],
  'Epidermal sheet separation': ['표피 시트 분리', '표피가 찢어지지 않고 한 장으로 떨어졌다.'],
  'Epidermal sheet staining': ['표피 시트 염색', '시트 가장자리의 접힌 곳은 세지 않았다.'],
  'Foxp3 transcription factor staining': ['Foxp3 염색', '고정 뒤에도 표면 표지 신호가 남았다.'],
  'DRG dissection': ['척수 신경절 채취', '좌우 같은 높이의 신경절을 골랐다.'],
  'cDNA synthesis': ['cDNA 합성', '모든 시료에 같은 양의 RNA를 넣었다.'],
  'TSLP ELISA': ['TSLP ELISA', '빈 웰의 바탕값이 낮고 두 번 잰 값이 비슷했다.'],
  'S. aureus colonization': ['황색포도상구균 집락', '도포 다음 날 균이 자란 것을 확인했다.'],
  'LLM benchmark evaluation': ['언어 모델 평가', '같은 사례를 순서를 바꿔 두 번 물었다.'],
  'S. aureus culture': ['황색포도상구균 배양', '밤새 키운 뒤 흡광도로 양을 맞췄다.'],
  'Skin swab collection': ['피부 면봉 채취', '같은 넓이를 같은 횟수로 문질렀다.'],
  'CFU plating': ['집락 수 세기', '집락이 30–300개인 판만 세었다.'],
  'Bone marrow isolation': ['골수 분리', '뼈가 하얗게 될 때까지 씻어 냈다.'],
  'BMDC culture': ['골수 수지상세포 배양', '이틀마다 배지를 갈았고 오염은 없었다.'],
  'T cell activation': ['T 세포 활성화', '하루 뒤 세포가 뭉쳐 자라는 것을 봤다.'],
  'FITC painting': ['FITC 도포', '도포한 뒤 빛을 막아 두었다.'],
  'Lymph node isolation': ['림프절 채취', '주변 지방을 떼고 무게를 쟀다.'],
  'Myeloid staining panel': ['골수계 세포 염색', '자가형광이 센 세포를 먼저 뺐다.'],
  'Bleomycin skin fibrosis': ['블레오마이신 섬유화', '주사 부위가 단단해졌다.'],
  'Masson trichrome staining': ['마송 삼색 염색', '콜라겐이 파랗게 또렷이 보였다.'],
  'Excisional wound': ['절제 상처', '상처 크기를 같은 높이에서 찍어 쟀다.'],
  'BCA protein assay': ['단백질 정량', '표준 곡선이 곧게 나왔다.'],
  'Western blot': ['웨스턴 블롯', '밴드가 하나씩 나왔고 GAPDH가 고르게 보였다.'],
  'siRNA transfection': ['siRNA 형질주입', '이틀 뒤 세포가 잘 붙어 있었다.'],
  'Xenium section preparation': ['Xenium 절편 준비', '절편이 접히지 않고 붙었다.'],
  'Xenium panel hybridization': ['Xenium 패널 혼성화', '온도 기록이 정해진 범위 안이었다.'],
  'Xenium neighborhood analysis': ['Xenium 이웃 분석', '세포 경계가 이상한 구역은 뺐다.'],
  'UVB irradiation': ['UVB 조사', '조사 전 램프 세기를 쟀다.'],
  'Sequencing submission': ['시퀀싱 보내기', '시료 이름과 인덱스를 두 사람이 맞춰 봤다.'],
  'Nuclei isolation': ['핵 분리', '핵 모양이 둥글고 뭉침이 적었다.'],
  'Single-nucleus library': ['단일핵 라이브러리', '젤 비드가 고르게 나왔다.'],
  'Antibody dosing': ['항체 투여', '군을 모르는 사람이 투여했다.'],
  'Bulk RNA-seq alignment': ['RNA-seq 정렬', '정렬된 비율이 시료마다 비슷했다.'],
  'High-fiber diet feeding': ['고섬유 사료 급여', '먹은 양과 체중을 이틀마다 적었다.'],
  'Bacterial DNA extraction': ['세균 DNA 추출', '빈 추출 대조를 함께 넣었다.'],
  '16S rRNA amplicon library': ['16S 앰플리콘 라이브러리', '빈 대조에서는 띠가 보이지 않았다.'],
  '3T3-L1 adipocyte differentiation': ['지방세포 분화', '여드레째 지질 방울이 보였다.'],
  'Oil Red O staining': ['Oil Red O 염색', '씻은 뒤 바탕이 깨끗했다.'],
  'Connectome simulation': ['커넥톰 모의실험', '같은 씨앗값으로 두 번 돌려 결과가 같았다.'],
  'Fc block': ['Fc 차단', '차단 뒤 비특이 신호가 줄었다.'],
  'CITE-seq antibody staining': ['CITE-seq 항체 염색', '마지막 세척을 한 번 더 했다.'],
  'Cell hashing': ['세포 해싱', '해시마다 세포 수가 비슷했다.'],
  'Skin organoid culture': ['피부 오가노이드 배양', '둥근 모양이 유지되고 가운데가 비지 않았다.'],
  'Multiplex cytokine bead': ['다중 사이토카인 비드', '비드 수가 항목마다 50개를 넘었다.'],
  'Causality assessment evaluation': ['인과성 평가', '두 사람이 따로 본 뒤 다른 것만 다시 봤다.']
};
export const methodOf = name => String(name).replace(/ protocol v\d+$/, '').replace(/ protocol$/, '');
export const methodKo = name => METHODS[methodOf(name)]?.[0] || methodOf(name);
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export function dayParts(v) {
  const s = String(v || ''), d = /^\d{4}-\d{2}-\d{2}/.test(s) ? new Date(s.slice(0, 10) + 'T00:00:00Z') : null;
  return d && !Number.isNaN(d.getTime()) ? { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: WEEK[d.getUTCDay()] } : { y: 0, m: 0, d: 0, w: '' };
}
