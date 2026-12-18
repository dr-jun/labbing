// 예시 연구실의 기준 정보입니다. 피부 면역 실험과 계산 분석을 함께 하는 가상의 연구실(구성원 18명, 과제 30개)을 설계했습니다.
// 모든 이름 · 수치 · 기록은 합성이며 실제 사람 · 환자 · 실험 결과가 아닙니다. 과제 P-21~P-30은 실제 연구 주제를 참고해 주제만 빌렸습니다.
// 실행 기록은 seed.mjs가 이 기준 정보에서 정해진 난수로 만들어 냅니다(같은 입력이면 언제나 같은 연구실이 나옵니다).

export const ANCHOR = '2026-11-12';          // 예시 연구실의 '오늘'
export const DATA_START = '2025-10-13';      // 기록 이관 시작일

// [이름, 역할, 합류(YYYY-MM), 구분]
export const PEOPLE = [
  ['김 교수', '교수(연구책임자)', '2015-03', 'pi'],
  ['김하늘', '박사후연구원', '2023-03', 'wet'],
  ['오세린', '박사후연구원', '2024-03', 'wet'],
  ['정우람', '박사후연구원(생물정보)', '2022-09', 'dry'],
  ['박지민', '박사과정 4년차', '2023-03', 'wet'],
  ['이수아', '박사과정 3년차', '2024-03', 'wet'],
  ['최민재', '박사과정 2년차', '2025-03', 'wet'],
  ['강태윤', '박사과정 2년차', '2025-03', 'wet'],
  ['유다온', '박사과정 3년차(계산생물학)', '2024-09', 'dry'],
  ['문예린', '석사과정 2년차', '2025-03', 'wet'],
  ['배준호', '석사과정 1년차', '2026-03', 'wet'],
  ['신가은', '학부 연구인턴', '2026-07', 'intern'],
  ['홍지후', '학부 연구인턴', '2026-09', 'intern'],
  ['송미경', '랩매니저(선임연구원)', '2016-09', 'wet'],
  ['임현우', '연구원(동물실 · 조직실 담당)', '2021-03', 'wet'],
  ['서지안', '연구원(데이터 · 서버 담당)', '2023-09', 'dry'],
  ['노은정', '행정원(연구비 · 정산)', '2019-03', 'admin'],
  ['권소연', '행정원(구매 · 물품)', '2022-03', 'admin']
];

// 표준 운영 절차: [번호, 이름, 담당]
export const SOPS = [
  ['SOP-01', '동물실험 윤리 · 사육 관리', '임현우'],
  ['SOP-02', '생물안전 2등급 작업', '송미경'],
  ['SOP-03', '유세포분석기 사용 · 세척', '송미경'],
  ['SOP-04', '사람 유래 시료 취급 · 동의 확인', '김 교수'],
  ['SOP-05', '시약 구매 · 입고 · 폐기', '권소연'],
  ['SOP-06', '연구 데이터 보관 · 백업', '서지안'],
  ['SOP-07', '연구비 집행 · 정산', '노은정']
];

// 장비: [이름, 위치, 담당, 교정 만료일 또는 '']
export const EQUIPMENT = [
  ['Cytek Aurora', '유세포분석실(B204)', '송미경', '2026-11-10'],
  ['BD FACSAria III', '유세포분석실(B204)', '송미경', '2027-01-15'],
  ['BD LSRFortessa', '유세포분석실(B204)', '송미경', '2026-12-20'],
  ['10x Chromium X', '분자실험실(B210)', '정우람', '2027-03-01'],
  ['Xenium Analyzer', '공동기기실(1층)', '정우람', '2027-04-01'],
  ['NovaSeq X Plus', '유전체 핵심시설', '정우람', ''],
  ['Leica SP8', '영상실(B106)', '이수아', '2026-12-10'],
  ['Zeiss Axioscan 7', '영상실(B106)', '이수아', '2027-02-10'],
  ['PhenoCycler-Fusion', '공동기기실(1층)', '송미경', '2027-03-20'],
  ['QuantStudio 5', '분자실험실(B210)', '최민재', '2026-11-20'],
  ['BioTek Synergy H1', '분자실험실(B210)', '김하늘', '2027-02-01'],
  ['Luminex 200', '분자실험실(B210)', '송미경', '2026-10-28'],
  ['Olink Signature Q100', '공동기기실(1층)', '오세린', '2027-01-25'],
  ['Leica CM1950', '조직실(B108)', '임현우', '2026-12-01'],
  ['Leica RM2255', '조직실(B108)', '임현우', '2027-01-08'],
  ['TapeStation 4200', '분자실험실(B210)', '정우람', '2027-01-20'],
  ['NanoDrop One', '분자실험실(B210)', '최민재', '2027-03-15'],
  ['ChemiDoc MP', '분자실험실(B210)', '최민재', '2027-02-22'],
  ['T100 Thermal Cycler', '분자실험실(B210)', '임현우', '2027-05-05'],
  ['gentleMACS Octo', '유세포분석실(B204)', '송미경', ''],
  ['Countess 3', '세포배양실(B112)', '송미경', '2026-12-18'],
  ['Tewameter TM Hex', '동물실험실(B012)', '박지민', '2026-12-15'],
  ['Mitutoyo 두께 측정기', '동물실험실(B012)', '임현우', '2027-05-01'],
  ['행동 기록 카메라 BH-2', '행동분석실(B014)', '최민재', ''],
  ['Waldmann UV 801', '동물실험실(B012)', '이수아', '2026-12-05'],
  ['CO2 인큐베이터 A', '세포배양실(B112)', '송미경', '2027-01-30'],
  ['생물안전작업대 A', '세포배양실(B112)', '송미경', '2026-11-25'],
  ['초저온 냉동고 A', '시료보관실(B110)', '임현우', ''],
  ['DGX Spark', '서버실(B301)', '서지안', ''],
  ['분석 워크스테이션 WS-01', '연구원실(B305)', '서지안', '']
];

// 시약: [이름, 단위, 로트 접두어]. 로트는 seed.mjs가 기간별로 2~3개씩 만듭니다.
export const REAGENTS = [
  ['Collagenase IV', 'vial', 'C4'], ['Liberase TL', 'vial', 'LB'], ['DNase I', 'vial', 'DN'], ['Dispase II', 'vial', 'DP'], ['Trypsin-EDTA', 'mL', 'TE'],
  ['Zombie NIR 생존 염색 키트', 'kit', 'ZN'], ['Anti-CD16/32 Fc block', 'test', 'FC'], ['Anti-CD45 BV510', 'test', 'A45'], ['Anti-CD3 BUV395', 'test', 'A03'],
  ['Anti-CD4 APC', 'test', 'A04'], ['Anti-CD8 PE-Cy7', 'test', 'A08'], ['Anti-TCRgd BV421', 'test', 'AGD'], ['Anti-CD25 PE', 'test', 'A25'],
  ['Anti-Foxp3 AF647', 'test', 'AFX'], ['Anti-ST2 PE', 'test', 'AST'], ['Anti-KLRG1 BV605', 'test', 'AKL'], ['Anti-Ly6G FITC', 'test', 'A6G'],
  ['Anti-Ly6C PerCP-Cy5.5', 'test', 'A6C'], ['Anti-CD11b BV605', 'test', 'A11'], ['Anti-CD11c APC-Cy7', 'test', 'A1C'], ['Anti-CD103 BV711', 'test', 'A13'],
  ['Anti-IL-17A PE', 'test', 'A17'], ['Anti-IL-5 APC', 'test', 'AI5'], ['Anti-CD207 AF488', 'test', 'A27'], ['Anti-LYVE1 AF488', 'test', 'ALY'], ['Anti-aSMA Cy3', 'test', 'ASM'],
  ['보정 비드', 'vial', 'CB'], ['PMA · Ionomycin', 'vial', 'PI'], ['Brefeldin A', 'vial', 'BF'], ['Foxp3 염색 버퍼 세트', 'kit', 'FB'],
  ['MC903', 'mg', 'MC'], ['Imiquimod 5% 크림', 'sachet', 'IQ'], ['DNFB', 'mL', 'DF'], ['Oxazolone', 'g', 'OX'], ['Bleomycin', 'vial', 'BL'],
  ['Diphtheria toxin', 'vial', 'DT'], ['IL-33 재조합 단백질', 'vial', 'I33'], ['GM-CSF 재조합 단백질', 'vial', 'GM'], ['FITC', 'g', 'FT'], ['Anti-TSLP 후보 항체', 'vial', 'TSA'],
  ['TRIzol', 'mL', 'TZ'], ['SuperScript IV', 'kit', 'SS'], ['SYBR Green 마스터 믹스', 'mL', 'SY'], ['KAPA mRNA HyperPrep', 'kit', 'KP'], ['16S 증폭 프라이머 세트', 'kit', 'P16'],
  ['TSLP ELISA 키트', 'kit', 'TEL'], ['IL-17A ELISA 키트', 'kit', 'IEL'], ['IgE ELISA 키트', 'kit', 'GEL'], ['LEGENDplex Th 패널', 'kit', 'LP'], ['Olink Target 96 Inflammation', 'kit', 'OL'],
  ['BCA 단백질 정량 키트', 'kit', 'BC'], ['알부민 정량 키트', 'kit', 'AL'], ['Chromium GEM-X 3′ 키트', 'reaction', 'CG'], ['Chromium Fixed RNA 키트', 'reaction', 'CF'],
  ['TotalSeq-B 항체 칵테일', 'vial', 'TS'], ['Hashtag 항체 세트', 'vial', 'HT'], ['Xenium 마우스 조직 패널', 'kit', 'XM'], ['Paraformaldehyde 4%', 'mL', 'PF'], ['OCT 컴파운드', 'mL', 'OC'],
  ['DAPI', 'vial', 'DA'], ['Masson trichrome 염색 키트', 'kit', 'MT'], ['Oil Red O', 'g', 'OR'], ['분화 유도 칵테일(IBMX · Dex · Insulin)', 'kit', 'DC'], ['Lipofectamine RNAiMAX', 'mL', 'RN'],
  ['Matrigel', 'mL', 'MG'], ['FBS', 'mL', 'FB2'], ['RPMI 1640', 'mL', 'RP'], ['Ficoll-Paque', 'mL', 'FQ'], ['S. aureus USA300 균주 스톡', 'vial', 'SA'], ['TSB 배지', 'mL', 'TB']
];

// 프로토콜: [이름, 분류, 초판 내용, [다음 버전의 변경 내용...], 쓰는 시약, 쓰는 장비]
// 분류: animal · tissue · flow · mol · image · single · culture · micro · comp
const P = (name, cat, base, changes = [], re = [], eq = []) => ({ name: name + ' protocol', cat, base, changes, re, eq });
export const PROTOCOLS = [
  // 동물 모델
  P('MC903 application', 'animal', '양쪽 귀에 MC903 2 nmol을 12일간 도포', ['4 nmol 9일 도포로 변경(염증 편차 감소)'], ['MC903']),
  P('Imiquimod application', 'animal', '등과 귀에 Imiquimod 5% 크림 62.5 mg을 6일간 도포', ['5일 도포 후 6일차 채취로 변경'], ['Imiquimod 5% 크림']),
  P('DNFB sensitization', 'animal', '복부 0.5% DNFB 감작 후 5일차 귀 0.2% 재노출', [], ['DNFB']),
  P('Oxazolone challenge', 'animal', '3% Oxazolone 감작, 7일차 1% 재노출', ['재노출 농도 0.6%로 낮춤'], ['Oxazolone']),
  P('HDM epicutaneous sensitization', 'animal', '테이프 스트리핑 후 집먼지진드기 추출물 패치 3회', []),
  P('Excisional wound', 'animal', '등 피부 6 mm 펀치 전층 상처 2곳', ['실리콘 링 고정 추가(수축 억제)']),
  P('Bleomycin skin fibrosis', 'animal', '등 피내 Bleomycin 100 µg 격일 4주', ['3주로 단축'], ['Bleomycin']),
  P('UVB irradiation', 'animal', '면도 후 UVB 100 mJ/cm² 1회 조사', ['150 mJ/cm²로 상향'], [], ['Waldmann UV 801']),
  P('S. aureus colonization', 'animal', '거즈 패치로 10^8 CFU 7일 집락', ['10^7 CFU 5일로 변경(궤양 방지)'], ['S. aureus USA300 균주 스톡']),
  P('Tape stripping', 'animal', '등 피부 테이프 10회 박리', []),
  P('IL-33 intradermal injection', 'animal', '귀 피내 IL-33 500 ng 3일 연속', [], ['IL-33 재조합 단백질']),
  P('Diphtheria toxin depletion', 'animal', '복강 DT 25 ng/g 2회', ['격일 3회로 변경'], ['Diphtheria toxin']),
  P('Antibody dosing', 'animal', '복강 주 2회, 용량은 과제별 표 참조', [], ['Anti-TSLP 후보 항체']),
  P('High-fiber diet feeding', 'animal', '고섬유 식이 4주 급여', []),
  P('FITC painting', 'animal', '귀에 0.5% FITC 도포 후 24시간', [], ['FITC']),
  P('Ear thickness measurement', 'animal', '마취 후 귀 중앙부 3회 측정 평균', [], [], ['Mitutoyo 두께 측정기']),
  P('TEWL measurement', 'animal', '20분 순화 후 등 피부 3회 측정', ['측정실 습도 45~55% 조건 추가'], [], ['Tewameter TM Hex']),
  P('Scratching behavior recording', 'animal', '30분 순화 후 30분 촬영', ['촬영 60분으로 연장'], [], ['행동 기록 카메라 BH-2']),
  // 조직 처리
  P('Skin digestion', 'tissue', 'Collagenase IV 1 mg/mL, 37°C 60분', ['Collagenase IV 1 mg/mL, 37°C 30분', 'Collagenase IV 1 mg/mL, 37°C 45분으로 변경. 변경 사유: 세포 회수율 개선'], ['Collagenase IV', 'DNase I'], ['gentleMACS Octo']),
  P('Ear split digestion', 'tissue', '귀를 앞뒤로 분리해 Liberase TL 0.25 mg/mL 90분', ['60분으로 단축'], ['Liberase TL', 'DNase I']),
  P('Epidermal sheet separation', 'tissue', 'Dispase II 4°C 하룻밤 후 표피 분리', ['37°C 2시간으로 변경'], ['Dispase II']),
  P('Lymph node isolation', 'tissue', '배액 림프절을 70 µm 체로 갈아 분리', []),
  P('Spleen dissociation', 'tissue', '비장 분쇄 후 적혈구 용해', []),
  P('DRG dissection', 'tissue', '경추 · 흉추 후근 신경절 채취', []),
  P('Bone marrow isolation', 'tissue', '대퇴골 · 경골 세척', []),
  P('Blood serum collection', 'tissue', '안와 채혈 후 실온 30분 응고, 원심분리', ['턱밑 채혈로 변경']),
  P('Human biopsy processing', 'tissue', '4 mm 펀치 생검을 Liberase TL 2시간 처리', ['하룻밤 4°C 저온 효소 처리로 변경(스트레스 유전자 감소)'], ['Liberase TL', 'DNase I'], ['gentleMACS Octo']),
  P('PBMC isolation', 'tissue', 'Ficoll 밀도구배 원심분리', [], ['Ficoll-Paque']),
  P('Synovial fluid cell isolation', 'tissue', '히알루로니다제 처리 후 원심분리', []),
  P('Nuclei isolation', 'tissue', '동결 조직 다운스 균질화 후 수크로스 쿠션', ['계면활성제 농도 0.05%로 낮춤']),
  P('Tissue cryopreservation', 'tissue', '10% DMSO 동결 배지, 단계 냉각', [], [], ['초저온 냉동고 A']),
  // 유세포분석
  P('T cell staining panel', 'flow', '18색 T 세포 패널', ['24색으로 확장(ST2 · KLRG1 추가)'], ['Anti-CD45 BV510', 'Anti-CD3 BUV395', 'Anti-CD4 APC', 'Anti-CD8 PE-Cy7', 'Zombie NIR 생존 염색 키트']),
  P('Myeloid staining panel', 'flow', '14색 골수계 패널', ['Ly6C 형광 PerCP-Cy5.5로 교체'], ['Anti-CD45 BV510', 'Anti-CD11b BV605', 'Anti-Ly6G FITC', 'Anti-Ly6C PerCP-Cy5.5', 'Anti-CD11c APC-Cy7']),
  P('ILC staining panel', 'flow', '계통 음성 게이트 후 ST2 · KLRG1 염색', ['계통 항체 칵테일에 CD5 추가'], ['Anti-CD45 BV510', 'Anti-ST2 PE', 'Anti-KLRG1 BV605']),
  P('Intracellular cytokine staining', 'flow', 'PMA · Ionomycin 4시간 자극 후 고정 · 투과', ['자극 3시간으로 단축'], ['PMA · Ionomycin', 'Brefeldin A', 'Anti-IL-17A PE', 'Anti-IL-5 APC']),
  P('Foxp3 transcription factor staining', 'flow', '전용 버퍼로 고정 45분', [], ['Foxp3 염색 버퍼 세트', 'Anti-Foxp3 AF647', 'Anti-CD25 PE']),
  P('Viability staining', 'flow', 'Zombie NIR 1:1000 실온 15분', [], ['Zombie NIR 생존 염색 키트']),
  P('Fc block', 'flow', 'Anti-CD16/32 1:100 4°C 10분', [], ['Anti-CD16/32 Fc block']),
  P('Cell sorting', 'flow', '100 µm 노즐, 4-way 순도 모드', ['수집 튜브 사전 코팅 추가'], [], ['BD FACSAria III']),
  P('Compensation bead setup', 'flow', '형광마다 단일 염색 비드 준비', [], ['보정 비드']),
  P('Spectral unmixing QC', 'flow', '유사도 지수와 스필오버 행렬 점검', ['QC 비드 일일 기록 추가']),
  P('Phospho-flow staining', 'flow', '메탄올 투과 후 인산화 단백질 염색', []),
  P('Cell counting', 'flow', '트리판 블루 1:1 혼합 후 자동 계수', [], [], ['Countess 3']),
  // 분자생물학
  P('RNA extraction', 'mol', 'TRIzol 추출 후 컬럼 정제', ['DNase 처리 단계 추가'], ['TRIzol'], ['NanoDrop One']),
  P('cDNA synthesis', 'mol', '총 RNA 500 ng 역전사', [], ['SuperScript IV'], ['T100 Thermal Cycler']),
  P('RT-qPCR', 'mol', 'SYBR Green, 기준 유전자 Gapdh', ['기준 유전자 Gapdh · Hprt 2개로 변경'], ['SYBR Green 마스터 믹스'], ['QuantStudio 5']),
  P('Genotyping PCR', 'mol', '꼬리 gDNA로 유전자형 확인', [], [], ['T100 Thermal Cycler']),
  P('gDNA extraction', 'mol', '알칼리 용해법', []),
  P('Bulk RNA-seq library', 'mol', 'polyA 선별 가닥 특이 라이브러리', ['입력 RNA 100 ng로 낮춤'], ['KAPA mRNA HyperPrep']),
  P('TSLP ELISA', 'mol', '시료 1:2 희석, 4PL 표준곡선', ['시료 1:4 희석으로 변경(직선 구간 확보)'], ['TSLP ELISA 키트'], ['BioTek Synergy H1']),
  P('IL-17A ELISA', 'mol', '시료 원액, 4PL 표준곡선', [], ['IL-17A ELISA 키트'], ['BioTek Synergy H1']),
  P('IgE ELISA', 'mol', '혈청 1:50 희석', ['1:100 희석으로 변경'], ['IgE ELISA 키트'], ['BioTek Synergy H1']),
  P('Multiplex cytokine bead', 'mol', '상층액 25 µL, 13종 동시 측정', [], ['LEGENDplex Th 패널'], ['Luminex 200']),
  P('Western blot', 'mol', '10% 겔, PVDF 막 전이', [], [], ['ChemiDoc MP']),
  P('BCA protein assay', 'mol', '표준 0~2 mg/mL', [], ['BCA 단백질 정량 키트'], ['BioTek Synergy H1']),
  P('Olink plasma proteomics', 'mol', '혈장 1 µL, 92종 패널', [], ['Olink Target 96 Inflammation'], ['Olink Signature Q100']),
  P('Albumin assay', 'mol', '브로모크레졸 그린법', [], ['알부민 정량 키트'], ['BioTek Synergy H1']),
  P('16S rRNA amplicon library', 'mol', 'V3-V4 영역 증폭', ['증폭 25주기로 줄임'], ['16S 증폭 프라이머 세트']),
  P('Plasmid preparation', 'mol', '미니프렙 후 농도 측정', [], [], ['NanoDrop One']),
  // 영상 · 조직학
  P('Epidermal sheet staining', 'image', '아세톤 고정 후 1차 항체 하룻밤', ['4% PFA 고정으로 변경(형광 보존)'], ['Anti-CD207 AF488', 'Paraformaldehyde 4%', 'DAPI']),
  P('Whole-mount ear imaging', 'image', '귀 분리 후 전체 염색', []),
  P('FFPE embedding', 'image', '10% 포르말린 24시간 고정 후 파라핀 포매', ['고정 18시간으로 단축']),
  P('Cryosection', 'image', 'OCT 포매, 10 µm 절편', ['8 µm로 변경'], ['OCT 컴파운드'], ['Leica CM1950']),
  P('H&E staining', 'image', '헤마톡실린 5분, 에오신 1분', [], [], ['Leica RM2255']),
  P('Immunofluorescence staining', 'image', '항원 복구 후 1차 항체 4°C 하룻밤', ['차단 시간 1시간으로 연장'], ['DAPI', 'Paraformaldehyde 4%']),
  P('Masson trichrome staining', 'image', '키트 표준 절차', [], ['Masson trichrome 염색 키트']),
  P('Toluidine blue staining', 'image', '0.1% 용액 2분(비만세포 계수)', []),
  P('Confocal imaging', 'image', '20배 대물렌즈, z 간격 2 µm', ['z 간격 1 µm로 변경'], [], ['Leica SP8']),
  P('Slide scanning', 'image', '20배 전체 슬라이드 스캔', [], [], ['Zeiss Axioscan 7']),
  P('Lymphatic vessel whole-mount', 'image', 'LYVE1 · aSMA 이중 염색', ['투과 시간 2시간으로 연장'], ['Anti-LYVE1 AF488', 'Anti-aSMA Cy3']),
  P('Oil Red O staining', 'image', '60% 이소프로판올 용액 15분', [], ['Oil Red O']),
  P('Tissue clearing', 'image', 'CUBIC 시약 3일', []),
  P('RNAscope in situ', 'image', '표준 전처리, 프로브 2시간', []),
  // 단일세포 · 공간
  P('Single-cell library', 'single', '3′ v3.1 화학, 목표 8,000 세포', ['GEM-X 화학으로 전환, 목표 10,000 세포'], ['Chromium GEM-X 3′ 키트'], ['10x Chromium X']),
  P('CITE-seq antibody staining', 'single', '항체 칵테일 30분 염색 후 3회 세척', ['항체 희석 2배로 변경(배경 감소)'], ['TotalSeq-B 항체 칵테일']),
  P('Cell hashing', 'single', '시료별 해시태그 항체 표지 후 합침', [], ['Hashtag 항체 세트']),
  P('Single-nucleus library', 'single', '핵 현탁액 3′ 라이브러리', [], ['Chromium GEM-X 3′ 키트'], ['10x Chromium X']),
  P('Xenium section preparation', 'single', 'FFPE 5 µm 절편을 전용 슬라이드에 부착', [], [], ['Leica RM2255']),
  P('Xenium panel hybridization', 'single', '패널 하룻밤 혼성화 후 장비 투입', [], ['Xenium 마우스 조직 패널'], ['Xenium Analyzer']),
  P('Visium HD library', 'single', 'FFPE 절편 프로브 기반 라이브러리', []),
  P('PhenoCycler staining', 'single', '바코드 항체 30종 염색', [], [], ['PhenoCycler-Fusion']),
  P('Library QC', 'single', '절편 크기 분포와 농도 확인', [], [], ['TapeStation 4200']),
  P('Sequencing submission', 'single', '핵심시설 의뢰서 작성 후 제출', [], [], ['NovaSeq X Plus']),
  P('Fixed RNA profiling', 'single', '고정 세포 프로브 혼성화, 시료 다중화', [], ['Chromium Fixed RNA 키트'], ['10x Chromium X']),
  // 세포 배양
  P('BMDC culture', 'culture', 'GM-CSF 20 ng/mL 8일 배양', [], ['GM-CSF 재조합 단백질', 'RPMI 1640', 'FBS'], ['CO2 인큐베이터 A']),
  P('BMDM culture', 'culture', 'L929 조건 배지 7일 배양', [], ['RPMI 1640', 'FBS'], ['CO2 인큐베이터 A']),
  P('Keratinocyte culture', 'culture', '저칼슘 배지 계대', []),
  P('3T3-L1 adipocyte differentiation', 'culture', '포화 2일 뒤 분화 칵테일 처리, 8일 분화', ['인슐린 유지 기간 2일 연장'], ['분화 유도 칵테일(IBMX · Dex · Insulin)', 'FBS'], ['CO2 인큐베이터 A']),
  P('Lymphatic endothelial cell culture', 'culture', '피브로넥틴 코팅 접시 배양', []),
  P('Skin organoid culture', 'culture', 'Matrigel 돔 배양, 주 2회 배지 교체', ['공기-액체 계면 배양 7일 추가'], ['Matrigel'], ['CO2 인큐베이터 A', '생물안전작업대 A']),
  P('T cell activation', 'culture', 'CD3 · CD28 비드 1:1, 72시간', [], ['RPMI 1640', 'FBS'], ['CO2 인큐베이터 A']),
  P('Treg suppression assay', 'culture', '반응 T 세포와 1:1~1:8 공배양', []),
  P('siRNA transfection', 'culture', 'siRNA 20 nM, 48시간', ['72시간으로 연장'], ['Lipofectamine RNAiMAX']),
  P('Mycoplasma test', 'culture', '상층액 PCR 검사, 월 1회', []),
  P('Cell freezing', 'culture', '10% DMSO, 1°C/분 냉각', []),
  // 미생물
  P('S. aureus culture', 'micro', 'TSB 배지 37°C 진탕, OD600 0.5 수확', [], ['S. aureus USA300 균주 스톡', 'TSB 배지'], ['생물안전작업대 A']),
  P('CFU plating', 'micro', '10배 연속 희석 후 평판 도말', []),
  P('Skin swab collection', 'micro', '멸균 면봉 4 cm² 20회 문지름', []),
  P('Bacterial DNA extraction', 'micro', '비드 파쇄 후 컬럼 정제', []),
  // 계산 분석
  P('scRNA-seq preprocessing', 'comp', '주변 RNA 보정, 이중체 제거, 미토콘드리아 20% 기준', ['미토콘드리아 기준을 조직별로 분리'], [], ['DGX Spark']),
  P('scRNA-seq integration', 'comp', 'Harmony 통합, 주성분 50개', ['scVI 통합으로 변경'], [], ['DGX Spark']),
  P('Cell type annotation', 'comp', '표지 유전자 기반 수동 주석', ['참조 아틀라스 전이 뒤 수동 검토로 변경'], [], ['DGX Spark']),
  P('Differential expression analysis', 'comp', '공여자 단위 의사 벌크 후 검정', [], [], ['분석 워크스테이션 WS-01']),
  P('Xenium neighborhood analysis', 'comp', '세포 분할 후 반경 30 µm 이웃 계산', ['반경 50 µm 병행'], [], ['DGX Spark']),
  P('Bulk RNA-seq alignment', 'comp', 'STAR 정렬 후 유전자 단위 계수', [], [], ['분석 워크스테이션 WS-01']),
  P('Flow gating analysis', 'comp', '게이트 템플릿 적용 후 수동 확인', [], [], ['분석 워크스테이션 WS-01']),
  P('Image quantification', 'comp', '분할 후 면적 · 개수 측정', [], [], ['분석 워크스테이션 WS-01']),
  P('GEO dataset curation', 'comp', '시리즈 메타데이터 정리와 조직 · 상태 분류', ['카테고리 표에 단일세포 플랫폼 열 추가'], [], ['분석 워크스테이션 WS-01']),
  P('Molecular docking', 'comp', '결합 부위 지정 후 도킹, 상위 포즈 9개', [], [], ['DGX Spark']),
  P('Connectome simulation', 'comp', '커넥톰 기반 신경 모델에 보상 신호 입력', ['학습률 일정 변경'], [], ['DGX Spark']),
  P('LLM benchmark evaluation', 'comp', '같은 텍스트 입력, 공식 배점 합산', ['수학 공통 문항 재사용 규칙 추가'], [], ['DGX Spark']),
  P('Causality assessment evaluation', 'comp', '합성 사례에 인과성 평가 기준 적용 후 전문가 기준과 대조', [], [], ['DGX Spark']),
  P('Clinical metadata harmonization', 'comp', '임상 변수 이름 · 단위 통일, 결측 표시', ['질환 활성도 지표 열 추가'], [], ['분석 워크스테이션 WS-01']),
  P('Manuscript figure assembly', 'comp', '패널 크기 · 글꼴 통일 후 조립', [], [], ['분석 워크스테이션 WS-01'])
];

// 분류별 따르는 SOP
export const CAT_SOP = { animal: 'SOP-01', micro: 'SOP-02', flow: 'SOP-03', comp: 'SOP-06', culture: 'SOP-02' };

// 실험 유형: p 프로토콜, s 대상 종류(마우스 · 사람 · 세포 배치), t 시료 쌍, r 관찰 메모({최소~최대:소수 자리}), a [분석 저장소, 분석 내용], dry면 계산 분석
const T = (p, s, t, r, a, extra = {}) => ({ p: p.map(x => x + ' protocol'), s, t, r, a, ...extra });
const B6 = 'C57BL/6 마우스';

// 과제: id, 제목, 책임, 참여, 시작(YYYY-MM), 끝(없으면 진행 중), 지원, 실행 수, 실험 유형
export const PROJECTS = [
  { id: 'P-01', title: '건선 모델에서 IL-17A 생성 γδ T 세포 동역학', lead: '오세린', members: ['이수아', '홍지후'], start: '2025-10', funder: '한국연구재단 중견연구', n: 80, templates: [
    T(['Imiquimod application', 'Skin digestion', 'T cell staining panel', 'Intracellular cytokine staining'], [B6, 'Tcrd 결손 마우스'], [['등 피부(이미퀴모드 5일차)', '등 피부(바셀린 대조)'], ['귀 피부(이미퀴모드 5일차)', '배액 림프절']], 'γδ T 세포 중 IL-17A 양성 {20~45:0}%, 대조 {2~6:0}%', ['flow-gating', 'IL-17A 양성 γδ T 세포 비율'], { eq: ['Cytek Aurora'] }),
    T(['Imiquimod application', 'Ear thickness measurement'], [B6], [['귀 피부(이미퀴모드 5일차)', '귀 피부(바셀린 대조)']], '귀 두께 {0.32~0.45:2} mm, 대조 {0.19~0.23:2} mm', ['ear-stats', '귀 두께 변화 통계']),
    T(['Imiquimod application', 'Blood serum collection', 'IL-17A ELISA'], [B6], [['혈청', '등 피부 균질액']], 'IL-17A {80~240:0} pg/mL', ['elisa-fit', 'IL-17A 농도 4PL 적합'])] },
  { id: 'P-02', title: 'MC903 아토피 모델 확립과 귀 두께 · TEWL 표준화', lead: '박지민', members: ['신가은', '임현우'], start: '2025-10', funder: '교내 연구비', n: 70, templates: [
    T(['MC903 application', 'Ear thickness measurement', 'TEWL measurement'], [B6], [['귀 피부(MC903 9일차)', '귀 피부(에탄올 대조)']], '귀 두께 {0.36~0.44:2} mm, TEWL {22~34:0} g/m²/h', ['ear-stats', '귀 두께 · TEWL 통계']),
    T(['MC903 application', 'FFPE embedding', 'H&E staining', 'Slide scanning'], [B6], [['귀 피부 FFPE 블록(MC903)', '귀 피부 FFPE 블록(대조)']], '표피 두께 {55~90:0} µm, 대조 {18~26:0} µm', ['image-quant', '표피 두께 정량']),
    T(['MC903 application', 'Blood serum collection', 'IgE ELISA'], [B6], [['혈청', '귀 피부 균질액']], '총 IgE {900~2400:0} ng/mL', ['elisa-fit', '총 IgE 농도 적합'])] },
  { id: 'P-03', title: '피부 ILC2의 IL-33/ST2 의존성', lead: '김하늘', members: ['문예린'], start: '2025-11', funder: '한국연구재단 기초연구실', n: 75, templates: [
    T(['Skin digestion', 'ILC staining panel'], ['Il33 결손 마우스', 'Il1rl1 결손 마우스', B6], [['귀 피부', '배액 림프절']], 'CD45 양성 세포 중 ILC2 {0.5~3.5:1}%, KLRG1 양성 {30~70:0}%', ['flow-gating', 'ILC2 비율'], { eq: ['Cytek Aurora'] }),
    T(['IL-33 intradermal injection', 'Skin digestion', 'ILC staining panel', 'Intracellular cytokine staining'], [B6], [['귀 피부(IL-33 주사)', '귀 피부(PBS 대조)']], 'IL-5 양성 ILC2 {15~48:0}%', ['flow-gating', 'IL-5 양성 ILC2 비율'], { eq: ['Cytek Aurora'] }),
    T(['Skin digestion', 'Cell sorting', 'RNA extraction', 'RT-qPCR'], [B6, 'Il33 결손 마우스'], [['분리한 ILC2', '분리한 CD4 T 세포']], 'Il13 발현 {2.0~9.0:1}배', ['qpcr-ddct', 'Il13 상대 발현'])] },
  { id: 'P-04', title: '조절 T 세포의 모낭 줄기세포 조절', lead: '이수아', members: ['강태윤'], start: '2025-12', funder: '한국연구재단 신진연구', n: 60, templates: [
    T(['Diphtheria toxin depletion', 'Epidermal sheet separation', 'Epidermal sheet staining', 'Confocal imaging'], ['Foxp3-DTR 마우스'], [['등 피부 표피 시트(DT 처리)', '등 피부 표피 시트(PBS 대조)']], '모낭당 조절 T 세포 {1.2~4.5:1}개, 휴지기 모낭 {35~70:0}%', ['image-quant', '모낭 주변 조절 T 세포 밀도']),
    T(['Skin digestion', 'T cell staining panel', 'Foxp3 transcription factor staining'], ['Foxp3-DTR 마우스', B6], [['등 피부', '배액 림프절']], 'CD4 T 세포 중 Foxp3 양성 {18~42:0}%', ['flow-gating', '조절 T 세포 비율'], { eq: ['Cytek Aurora'] })] },
  { id: 'P-05', title: '감각신경–면역 가려움 회로', lead: '최민재', members: ['정우람', '신가은'], start: '2025-11', funder: '한국연구재단 중견연구', n: 70, templates: [
    T(['MC903 application', 'Scratching behavior recording'], ['TRPV1-DTA 마우스', B6], [['행동 영상', '귀 피부']], '30분간 긁기 {40~160:0}회', ['behavior-count', '긁기 횟수 계수']),
    T(['DRG dissection', 'RNA extraction', 'cDNA synthesis', 'RT-qPCR'], ['TRPV1-DTA 마우스', B6], [['후근 신경절', '귀 피부']], 'Il31ra 발현 {0.2~1.4:1}배', ['qpcr-ddct', 'Il31ra 상대 발현']),
    T(['MC903 application', 'Skin digestion', 'T cell staining panel'], ['TRPV1-DTA 마우스', B6], [['귀 피부', '배액 림프절']], 'Th2 세포 {3~11:1}%', ['flow-gating', 'Th2 세포 비율'], { eq: ['Cytek Aurora'] })] },
  { id: 'P-06', title: '사람 아토피 병변 피부 단일세포 아틀라스', lead: '정우람', members: ['강태윤', '유다온'], start: '2025-10', funder: '보건산업진흥원', n: 55, templates: [
    T(['Human biopsy processing', 'Cell counting', 'Single-cell library', 'Library QC'], ['아토피 피부염 환자 공여자', '건강 대조 공여자'], [['병변 피부 생검', '비병변 피부 생검']], '세포 생존율 {78~93:0}%, 회수 세포 {6000~12000:0}개', null),
    T(['scRNA-seq preprocessing', 'scRNA-seq integration', 'Cell type annotation'], null, null, '품질 통과 세포 {5200~10800:0}개, 클러스터 {14~24:0}개', ['scrna-pipeline', '전처리 · 클러스터링'], { dry: true })] },
  { id: 'P-07', title: '아토피 피부염 모델 TSLP 반응 비교', lead: '최민재', members: ['박지민'], start: '2025-12', funder: '한국연구재단 중견연구', n: 45, templates: [
    T(['Skin digestion', 'T cell staining panel'], [B6], [['귀 피부', '반대쪽 귀 피부']], 'CD4 T 세포 {8~19:1}%', ['flow-gating', 'CD4+ T 세포 비율'], { eq: ['Cytek Aurora'] }),
    T(['MC903 application', 'TSLP ELISA'], [B6], [['귀 피부 균질액', '혈청']], 'TSLP {180~420:0} pg/mL', ['elisa-fit', 'TSLP 농도 4PL 적합'])] },
  { id: 'P-08', title: '황색포도상구균 집락과 표피 장벽', lead: '강태윤', members: ['배준호'], start: '2026-01', funder: '교내 연구비', n: 55, templates: [
    T(['S. aureus culture', 'S. aureus colonization', 'Skin swab collection', 'CFU plating'], ['Flg ft/ft 마우스', B6], [['등 피부 면봉', '등 피부 생검']], '집락 {1.0~9.0:1}×10^6 CFU/cm²', ['image-quant', '집락 수 계수']),
    T(['S. aureus colonization', 'RNA extraction', 'RT-qPCR'], ['Flg ft/ft 마우스', B6], [['등 피부(집락 5일차)', '등 피부(PBS 대조)']], 'Il1b {3.0~9.0:1}배, S100a8 {6~15:0}배', ['qpcr-ddct', '염증 유전자 상대 발현']),
    T(['S. aureus colonization', 'Epidermal sheet separation', 'Epidermal sheet staining', 'Confocal imaging'], ['Flg ft/ft 마우스'], [['표피 시트(집락)', '표피 시트(대조)']], '모낭 입구 균 응집 {3~12:0}곳', ['image-quant', '균 응집 위치 정량'])] },
  { id: 'P-09', title: '접촉과민 모델의 조직상주 기억 T 세포', lead: '오세린', members: ['문예린'], start: '2025-10', funder: '한국연구재단 기초연구실', n: 60, templates: [
    T(['DNFB sensitization', 'Skin digestion', 'T cell staining panel'], [B6], [['귀 피부(재노출 부위)', '배액 림프절']], 'CD8 CD103 양성 조직상주 기억 T 세포 {6~18:0}%', ['flow-gating', '조직상주 기억 T 세포 비율'], { eq: ['Cytek Aurora'] }),
    T(['Oxazolone challenge', 'Ear thickness measurement'], [B6], [['귀 피부(재노출)', '귀 피부(용매 대조)']], '귀 부종 {0.08~0.21:2} mm', ['ear-stats', '귀 부종 통계']),
    T(['DNFB sensitization', 'Cell sorting', 'Bulk RNA-seq library', 'Library QC'], [B6], [['분리한 조직상주 기억 T 세포', '분리한 순환 기억 T 세포']], 'RIN {7.8~9.6:1}, 라이브러리 {12~40:0} nM', ['bulk-rnaseq', '기억 T 세포 차등 발현'])] },
  { id: 'P-10', title: '상처 치유에서 대식세포 전환', lead: '최민재', members: ['홍지후'], start: '2026-02', funder: '한국연구재단 신진연구', n: 50, templates: [
    T(['Excisional wound', 'Skin digestion', 'Myeloid staining panel'], [B6], [['상처 가장자리(3일차)', '정상 피부(대조)'], ['상처 가장자리(7일차)', '정상 피부(대조)']], 'Ly6C 높은 단핵구 {35~65:0}%, Ly6C 낮은 대식세포 {20~55:0}%', ['flow-gating', '대식세포 전환 비율'], { eq: ['Cytek Aurora'] }),
    T(['Excisional wound', 'RNA extraction', 'RT-qPCR'], [B6], [['상처 조직(5일차)', '정상 피부(대조)']], 'Arg1 {2.0~6.0:1}배, Nos2 {0.2~1.5:1}배', ['qpcr-ddct', '대식세포 표지 유전자 발현']),
    T(['Excisional wound', 'FFPE embedding', 'Masson trichrome staining', 'Slide scanning'], [B6], [['상처 FFPE 블록(10일차)', '정상 피부 FFPE 블록']], '상처 폐쇄 {45~95:0}%', ['image-quant', '상처 폐쇄율 정량'])] },
  { id: 'P-11', title: '공간 전사체로 본 건선 병변의 세포 이웃', lead: '정우람', members: ['이수아'], start: '2026-03', funder: '한국연구재단 중견연구', n: 40, templates: [
    T(['Imiquimod application', 'FFPE embedding', 'Xenium section preparation', 'Xenium panel hybridization'], [B6], [['등 피부 FFPE 절편(이미퀴모드)', '등 피부 FFPE 절편(대조)']], '검출 전사체 {120~310:0}만 개, 세포 {4.0~11.0:1}만 개', null),
    T(['Xenium neighborhood analysis', 'Cell type annotation'], null, null, '세포 이웃 유형 {6~11:0}개, γδ T 세포–각질세포 인접 농축 {1.4~3.2:1}배', ['xenium-neighborhood', '세포 이웃 분석'], { dry: true })] },
  { id: 'P-12', title: '항-TSLP 항체 후보 비임상 효능 평가', lead: '김하늘', members: ['송미경', '임현우'], start: '2026-04', funder: '산학협력 과제', n: 55, templates: [
    T(['MC903 application', 'Antibody dosing', 'TSLP ELISA'], [B6], [['귀 피부 균질액', '혈청']], '후보 항체 {10~30:0} mg/kg에서 TSLP {80~200:0} pg/mL, 비히클 {320~420:0} pg/mL', ['elisa-fit', 'TSLP 억제율']),
    T(['MC903 application', 'Antibody dosing', 'Ear thickness measurement'], [B6], [['귀 피부(후보 항체)', '귀 피부(비히클)']], '귀 두께 증가 억제 {25~60:0}%', ['ear-stats', '귀 두께 억제율']),
    T(['Antibody dosing', 'Skin digestion', 'T cell staining panel'], [B6], [['귀 피부', '배액 림프절']], 'Th2 세포 {2.0~7.0:1}%', ['flow-gating', 'Th2 세포 비율'], { eq: ['Cytek Aurora'] })] },
  { id: 'P-13', title: '피부 수지상세포 이동과 림프절 프라이밍', lead: '박지민', members: ['배준호'], start: '2026-01', funder: '교내 연구비', n: 40, templates: [
    T(['FITC painting', 'Lymph node isolation', 'Myeloid staining panel'], [B6, 'Ccr7 결손 마우스'], [['배액 림프절', '귀 피부']], 'FITC 양성 이동 수지상세포 {0.4~6.0:1}%', ['flow-gating', '이동 수지상세포 비율'], { eq: ['BD LSRFortessa'] }),
    T(['Bone marrow isolation', 'BMDC culture', 'T cell activation'], ['BMDC 배양 배치'], [['공배양 세포', '공배양 상층액']], '분열한 T 세포 {30~80:0}%', ['flow-gating', 'T 세포 분열 비율'], { eq: ['BD LSRFortessa'] })] },
  { id: 'P-14', title: '노화 피부의 면역 감시 저하', lead: '강태윤', members: ['홍지후'], start: '2026-03', funder: '한국연구재단 중견연구', n: 45, templates: [
    T(['Skin digestion', 'T cell staining panel'], ['18개월령 C57BL/6 마우스', '2개월령 C57BL/6 마우스'], [['등 피부', '귀 피부']], 'CD8 조직상주 기억 T 세포 {3~10:1}%, 조절 T 세포 {22~40:0}%', ['flow-gating', '노화 피부 T 세포 구성'], { eq: ['Cytek Aurora'] }),
    T(['UVB irradiation', 'Epidermal sheet separation', 'Epidermal sheet staining', 'Confocal imaging'], ['18개월령 C57BL/6 마우스', '2개월령 C57BL/6 마우스'], [['표피 시트(UVB)', '표피 시트(비조사)']], '랑게르한스세포 {350~900:0}개/mm²', ['image-quant', '랑게르한스세포 밀도'])] },
  { id: 'P-15', title: '식이 섬유–단쇄지방산과 피부 염증', lead: '오세린', members: ['배준호'], start: '2026-04', funder: '교내 연구비', n: 40, templates: [
    T(['High-fiber diet feeding', 'MC903 application', 'Ear thickness measurement'], ['고섬유 식이 C57BL/6 마우스', '대조 식이 C57BL/6 마우스'], [['귀 피부', '맹장 내용물']], '귀 두께 {0.27~0.41:2} mm', ['ear-stats', '식이별 귀 두께 통계']),
    T(['High-fiber diet feeding', 'Bacterial DNA extraction', '16S rRNA amplicon library', 'Library QC'], ['고섬유 식이 C57BL/6 마우스', '대조 식이 C57BL/6 마우스'], [['맹장 내용물', '분변']], '라이브러리 {8~30:0} nM, 판독 {4.0~9.0:1}만 개', ['microbiome-16s', '군집 다양성'])] },
  { id: 'P-16', title: '유세포분석 30색 패널 표준화', lead: '송미경', members: ['신가은'], start: '2025-10', funder: '연구실 공통', n: 40, templates: [
    T(['Spleen dissociation', 'Compensation bead setup', 'Spectral unmixing QC', 'T cell staining panel'], ['비장 세포 대조 배치'], [['단일 염색 대조', '전체 염색 시료']], '스필오버 최대 {4~18:0}%, 유사도 지수 {0.60~0.90:2}', ['flow-gating', '패널 스필오버 평가'], { eq: ['Cytek Aurora'] })] },
  { id: 'P-17', title: '자외선 유도 면역억제와 랑게르한스세포', lead: '이수아', members: ['문예린'], start: '2026-05', funder: '한국연구재단 신진연구', n: 35, templates: [
    T(['UVB irradiation', 'Epidermal sheet separation', 'Epidermal sheet staining', 'Confocal imaging'], [B6], [['표피 시트(UVB)', '표피 시트(비조사)']], '랑게르한스세포 {300~850:0}개/mm²', ['image-quant', '랑게르한스세포 밀도']),
    T(['UVB irradiation', 'DNFB sensitization', 'Ear thickness measurement'], [B6], [['귀 피부(UVB 후 감작)', '귀 피부(비조사 감작)']], '귀 부종 억제 {20~65:0}%', ['ear-stats', '면역억제 정도'])] },
  { id: 'P-18', title: '블레오마이신 피부 섬유화와 섬유아세포 아형', lead: '최민재', members: ['문예린'], start: '2026-02', funder: '한국연구재단 중견연구', n: 45, templates: [
    T(['Bleomycin skin fibrosis', 'FFPE embedding', 'Masson trichrome staining', 'Slide scanning'], [B6], [['등 피부 FFPE 블록(블레오마이신)', '등 피부 FFPE 블록(식염수)']], '진피 두께 {280~520:0} µm', ['image-quant', '진피 두께 정량']),
    T(['Bleomycin skin fibrosis', 'Nuclei isolation', 'Single-nucleus library', 'Library QC'], [B6], [['동결 등 피부(섬유화)', '동결 등 피부(대조)']], '회수 핵 {5000~11000:0}개', null),
    T(['Bleomycin skin fibrosis', 'BCA protein assay', 'Western blot'], [B6], [['등 피부 단백질 추출물', '대조 추출물']], 'α-SMA/GAPDH {1.4~3.8:1}배', ['image-quant', '밴드 농도 정량'])] },
  { id: 'P-19', title: '사람 피부 오가노이드 염증 모델', lead: '강태윤', members: ['문예린'], start: '2026-06', funder: '보건산업진흥원', n: 35, templates: [
    T(['Skin organoid culture', 'Immunofluorescence staining', 'Confocal imaging'], ['피부 오가노이드 배치'], [['오가노이드(IL-4 · IL-13 처리)', '오가노이드(무처리)']], 'KRT10 양성 층 두께 {40~110:0} µm', ['image-quant', '분화 층 두께 정량']),
    T(['Skin organoid culture', 'Multiplex cytokine bead'], ['피부 오가노이드 배치'], [['배양 상층액(처리)', '배양 상층액(무처리)']], 'TSLP {50~300:0} pg/mL, IL-33 {20~140:0} pg/mL', ['elisa-fit', '사이토카인 농도 적합'])] },
  { id: 'P-20', title: 'CITE-seq 항체 패널 구축', lead: '송미경', members: ['정우람'], start: '2026-06', funder: '연구실 공통', n: 30, templates: [
    T(['PBMC isolation', 'Fc block', 'CITE-seq antibody staining', 'Cell hashing', 'Single-cell library'], ['건강 공여자'], [['말초혈액 단핵세포', '해시 표지 세포']], '항체 유래 태그 신호 대 잡음 {4~22:0}', null)] },
  // 아래 10개는 실제 연구 주제를 참고한 과제입니다(내용은 합성).
  { id: 'P-21', title: '면역매개 염증질환 환자 코호트 단일세포 분석', lead: '정우람', members: ['유다온', '송미경'], start: '2025-10', funder: '다기관 공동연구', n: 60, templates: [
    T(['PBMC isolation', 'Cell counting', 'Fixed RNA profiling', 'Library QC'], ['강직성 척추염 환자 공여자', '류마티스관절염 환자 공여자', '건선 환자 공여자', '건강 대조 공여자'], [['말초혈액 단핵세포', '혈장']], '세포 생존율 {80~95:0}%, 회수 세포 {7000~14000:0}개', null),
    T(['Clinical metadata harmonization', 'scRNA-seq preprocessing', 'scRNA-seq integration'], null, null, '통합 후 세포 {4.0~12.0:1}만 개, 배치 혼합 점수 {0.55~0.85:2}', ['scrna-pipeline', '질환별 세포 구성 비교'], { dry: true }),
    T(['Differential expression analysis'], null, null, '질환 대 대조 차등 발현 유전자 {120~900:0}개', ['scrna-pipeline', '질환별 차등 발현'], { dry: true })] },
  { id: 'P-22', title: '피부–뇌 전사체 아틀라스', lead: '정우람', members: ['유다온', '서지안'], start: '2025-10', funder: '한국연구재단 기초연구실', n: 60, templates: [
    T(['GEO dataset curation', 'scRNA-seq preprocessing'], null, null, '공개 시리즈 {1~3:0}개 정리, 품질 통과 세포 {3.0~40.0:1}만 개', ['atlas-build', '공개 데이터 전처리'], { dry: true, root: true }),
    T(['scRNA-seq integration', 'Cell type annotation'], null, null, '통합 세포 {80~528:0}만 개, 세포 유형 {40~90:0}개', ['atlas-build', '아틀라스 통합 · 주석'], { dry: true })] },
  { id: 'P-23', title: '피부 노화와 알츠하이머병의 공통 전사체 탐색', lead: '유다온', members: ['정우람'], start: '2026-05', funder: '한국연구재단 기초연구실', n: 35, from: 'P-22', templates: [
    T(['Differential expression analysis', 'Cell type annotation'], null, null, '노화 연관 유전자 {60~400:0}개, 두 조직 공통 {8~45:0}개', ['atlas-discovery', '조직 공통 유전자 탐색'], { dry: true })] },
  { id: 'P-24', title: 'AI 신약개발 실전가이드 집필과 실습 코드', lead: '김 교수', members: ['정우람', '유다온'], start: '2025-11', end: '2026-09', funder: '출판 계약', n: 25, templates: [
    T(['Molecular docking'], null, null, '실습 예제 {1~3:0}개 재현, 상위 포즈 결합 점수 {-9.5~-6.0:1} kcal/mol', ['aidd-book', '실습 코드 재현 점검'], { dry: true, root: true }),
    T(['Manuscript figure assembly'], null, null, '그림 {3~9:0}개 정리', ['aidd-book', '그림 조립 점검'], { dry: true, root: true })] },
  { id: 'P-25', title: '약물 부작용 인과성 평가 Bot', lead: '유다온', members: ['서지안', '김 교수'], start: '2026-08', funder: '해커톤 후속 과제', n: 30, templates: [
    T(['Causality assessment evaluation'], null, null, '합성 사례 {200~440:0}건 평가, 전문가 기준과 일치 {70~92:0}%', ['flygate-eval', '인과성 평가 일치도'], { dry: true, root: true })] },
  { id: 'P-26', title: '초파리 커넥톰 신경모델 기반 분자 탐색', lead: '서지안', members: ['유다온'], start: '2026-06', funder: '교내 연구비', n: 30, templates: [
    T(['Molecular docking', 'Connectome simulation'], null, null, '분자 {40~200:0}개 도킹, 선호 학습 후 상위 분자 점수 {-10.5~-7.0:1} kcal/mol', ['fddd-sim', '선호 학습 결과'], { dry: true, root: true })] },
  { id: 'P-27', title: '수능 벤치마크로 보는 로컬 · API 모델 평가', lead: '서지안', members: ['유다온'], start: '2026-01', funder: '교내 연구비', n: 25, templates: [
    T(['LLM benchmark evaluation'], null, null, '모델 {1~4:0}종 평가, 국어 {60~98:0}점 · 수학 {40~100:0}점', ['sat-bench', '과목별 점수 집계'], { dry: true, root: true })] },
  { id: 'P-28', title: 'ACTA2 양성 림프관 근육세포', lead: '오세린', members: ['임현우'], start: '2025-10', end: '2026-06', funder: '국제 공동연구', n: 35, templates: [
    T(['Lymphatic vessel whole-mount', 'Immunofluorescence staining', 'Confocal imaging'], ['Acta2 리포터 마우스', B6], [['귀 피부 홀마운트', '장간막']], '림프관 근육세포 피복 {35~80:0}%', ['image-quant', '근육세포 피복률 정량']),
    T(['Blood serum collection', 'Olink plasma proteomics', 'Albumin assay'], ['Acta2 리포터 마우스', B6], [['혈장', '림프액']], '검출 단백질 {70~92:0}종, 알부민 {2.6~4.1:1} g/dL', ['olink-npx', '단백질 발현 비교'])] },
  { id: 'P-29', title: 'IGFBP3 결손과 지방세포 분화', lead: '박지민', members: ['배준호'], start: '2026-03', funder: '국제 공동연구', n: 35, templates: [
    T(['3T3-L1 adipocyte differentiation', 'Oil Red O staining'], ['3T3-L1 배양 배치'], [['분화 4일차 세포', '분화 8일차 세포']], '지질 축적 {0.4~1.6:1}배', ['image-quant', '지질 축적 정량']),
    T(['siRNA transfection', 'RNA extraction', 'RT-qPCR'], ['3T3-L1 배양 배치'], [['Igfbp3 억제 세포', '대조 siRNA 세포']], 'Igfbp3 발현 {0.1~0.4:1}배, Pparg {0.5~1.8:1}배', ['qpcr-ddct', '분화 유전자 상대 발현']),
    T(['RNA extraction', 'Bulk RNA-seq library', 'Library QC', 'Sequencing submission'], ['3T3-L1 배양 배치'], [['분화 4일차 RNA', '미분화 RNA']], 'RIN {8.5~9.8:1}', null),
    T(['Bulk RNA-seq alignment', 'Differential expression analysis'], null, null, '차등 발현 유전자 {200~1500:0}개', ['bulk-rnaseq', '분화 차등 발현'], { dry: true })] },
  { id: 'P-30', title: '화장품 성분 안전성 근거 Bot', lead: '서지안', members: ['유다온'], start: '2026-10', funder: '해커톤 과제', n: 15, templates: [
    T(['LLM benchmark evaluation'], null, null, '성분 {50~180:0}종 근거 연결, 출처 일치 {75~95:0}%', ['beautygate-eval', '근거 연결 정확도'], { dry: true, root: true })] }
];

// 원고: [이름, 과제, 그림 라벨들]
export const MANUSCRIPTS = [
  ['TSLP 원고', 'P-07', ['1A', '3C']],
  ['건선 원고', 'P-01', ['1C', '1E', '2B', '4A']],
  ['건선 공간 원고', 'P-11', ['2A', '3A']],
  ['아토피 아틀라스 원고', 'P-06', ['1B', '2A', '5C']],
  ['ILC2 원고', 'P-03', ['1B', '2D', '3A']],
  ['항체 효능 보고서', 'P-12', ['4A', '4B', '5A']],
  ['상처 치유 원고', 'P-10', ['2D', '3B']],
  ['기억 T 세포 원고', 'P-09', ['1D', '2C', '4B']],
  ['섬유화 원고', 'P-18', ['1A', '2B']],
  ['림프관 원고', 'P-28', ['4A', '4C', '5B']],
  ['지방세포 원고', 'P-29', ['2A', '3C']],
  ['코호트 원고', 'P-21', ['1C', '2A', '3D']],
  ['피부–뇌 아틀라스 원고', 'P-22', ['1A', '2C', '4A']]
];

// 재고가 부족한 시약, 유효기간이 지났는데 재고가 남은 시약(점검에서 드러나야 할 문제)
export const LOW_STOCK = ['Anti-CD4 APC', 'Imiquimod 5% 크림', 'Chromium GEM-X 3′ 키트', 'TRIzol', 'Matrigel'];
export const EXPIRED_STOCK = { 'TSLP ELISA 키트': '2026-11-08', 'Anti-ST2 PE': '2026-10-20' };
// 유효기간이 한 주 안에 끝나는 재고(고침 11). 예시 연구실의 오늘(2026-11-12)에 미리 알리는 것을 보여 줍니다.
export const SOON_STOCK = { 'Anti-CD207 AF488': '2026-11-15', 'GM-CSF 재조합 단백질': '2026-11-17', 'TotalSeq-B 항체 칵테일': '2026-11-19', 'Trypsin-EDTA': '2026-11-14' };
