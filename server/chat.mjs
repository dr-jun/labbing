// 대화형 에이전트입니다. 연구실의 모든 일(온보딩, 자료 넣기·구조화, 검토, 질문·점검, 실험 준비·진행 기록, 승인, 초대)을 대화로 합니다.
// 0.13.0: 말을 받는 창구는 '개인 Bot'이고, 답에는 실제로 일한 Bot(역할 Bot 또는 그 객체를 맡은 대상 Bot)이 화자로 나옵니다.
// 말로 알린 사실(재고 · 장비 상태)은 바로 반영하고 되돌리기를 줍니다. 돈이 드는 일(주문)은 초안만 만들고 사람에게 묻습니다.
// 흐름은 수행계획서 그대로입니다: 목표·자료 → 질문·계획 → 사람 승인 → 제한된 실행 → 검토·기록.
// 판정 모델(Jev)은 말의 의도와 대상만 고릅니다. 답의 내용은 온톨로지에서 계산하고, 바꾸는 일은 카드의 버튼(사람의 확인)으로만 합니다.
// 0.18.0: 정해진 계산이 없는 말(talk)과 사람이 만든 Bot의 답은 Sonnet이 도구로 기록을 찾아 씁니다(server/talk.mjs).
import { uid, stamp } from './domain.mjs';
import { models, askJev, choice, noul, jevChoice, jevNoul, modelName } from './models.mjs';
import { view, findIssues, dayOf } from '../shared/graph.mjs';
import { agenda } from '../shared/agenda.mjs';
import { dossierLines } from '../shared/dossier.mjs';
import { planRun, planLotCheck, asksLotCheck } from '../shared/plan.mjs';
import { deployPlan, tutorial, methodsDraft, handoverReport, prepDoc } from '../shared/lab.mjs';
import { pickByRules, compose } from './agent.mjs';
import { RUN_STATUS, TERMS, TYPES, INSTRUMENT_TYPES, CLASSES, UNCLASSED } from '../shared/schema.mjs';
import { ROLE_BOTS, TARGET_BOTS, botFor, myAide, kindOfType } from '../shared/bots.mjs';
import { check } from './domain.mjs';
import { readCapture, findLots, findEquipment, findLoose, findFigures, quantityFor, plannedRuns, upcomingReservations, orderNeed } from '../shared/capture.mjs';
import { importView, TABLES } from './import.mjs';
import { asksCompare } from './compare.mjs';
import { readDaily, dailyReply, DAILY } from './daily.mjs';
import { asksRunDiff, compareRuns } from '../shared/rundiff.mjs';
import { AREA_LABEL, areaOfType, areasIn, roleOf, isLead } from '../shared/access.mjs';
import { fitTips, knowsIn } from '../shared/setup.mjs';
import { josa } from '../shared/text.mjs';
export { josa };
import { EMPTY_ROSTER, parseRoom, roomWith, isCustom, isChannel, roomAlive } from '../shared/roster.mjs';

// 스키마가 이미 아는 말(종류 이름 · 라벨 · 용어)은 '모르는 개념'이 아닙니다. 모델이 그런 말을 모른다고 돌려주면 걸러 냅니다.
const KNOWN_WORDS = new Set([...Object.keys(TYPES), ...Object.values(TYPES).map(t => t.label), ...Object.keys(TERMS), ...Object.values(TERMS).flatMap(t => t.synonyms || [])].map(x => String(x).toLowerCase()));
const reallyMissing = list => (Array.isArray(list) ? list : []).filter(x => typeof x === 'string' && x.trim() && !KNOWN_WORDS.has(x.trim().toLowerCase())).slice(0, 5);

export const INTENTS = {
  onboarding: '사용법 안내, 처음 시작, 무엇을 할 수 있는지',
  issues: '연구실 점검(누락·충돌·재고·교정·예약 문제)',
  lineage: '결과·데이터·시료의 출처 추적(어떻게 나왔는지)',
  impact: '로트·장비·프로토콜 버전을 쓴 실행과 결과(영향 범위)',
  handover: '사람의 인수인계 목록',
  search: '객체 찾기',
  plan_run: '다음 실험 준비·계획(프로토콜·시약·장비·담당자 확인)',
  run_status: '실행의 상태 변경(시작, 끝남, 검토, 완료)',
  record: '실험 중 기록을 남기기(메시지 자체가 기록 내용)',
  structure: '이미 올린 자료를 구조화하기',
  review: 'AI 제안 검토',
  approvals: '승인 대기 조치 보기',
  docs: '자료 목록 보기',
  invite: '구성원 초대',
  deploy: '이 연구실에 맞게 Bot을 배치 · 설정 · 시연하기',
  learn: '신입 교육 · 처음 하는 실험 배우기 · 튜토리얼',
  report: 'Methods 초안 · 인수인계 보고서 · 실험 준비 문서 같은 결과 문서 만들기',
  profile: '객체 하나를 한눈에: 소개, 구성(무엇이 들어갔는지 · 누가 했는지), 이어진 것. 그림 · 원고 · 계획서 · 학회 · 서버 · 현미경 등',
  deadlines: '다가오는 마감 · 기한 · 일정(계획서 접수, 보고서, 원고, 초록, 학회, 윤리 승인, 랩미팅, 강의)',
  capture: '말로 알린 사실을 반영하기: 시약을 다 썼다 · 몇 개 남았다, 장비가 고장났다 · 이상하다 · 고쳤다(질문이 아니라 사실 보고)',
  stock: '시약 재고를 묻기(얼마나 남았는지, 부족한 것)',
  add: '연구실에 새로 생겼거나 원래 있는 것을 목록에 넣어 달라고 알리기: 구성원 · 방 · 장비가 들어왔다 · 시약을 샀다 · 과제 · 프로토콜(이름을 말함)',
  compare: '논문(PMID · PMCID · DOI · 제목)의 실험 조건을 우리 프로토콜 · 실험 기록과 비교하기(같은 점 · 다른 점 · 빠진 정보)',
  relay: '다른 사람이나 다른 Bot에게 말을 전하거나 알리거나 시키거나 물어봐 달라는 부탁(○○에게 알려 줘 · 하라고 해 · 물어봐 줘 · 상의해 줘)',
  presence: '누가 출근했는지 · 지금 누가 어디에서 무엇을 하는지(근무 현황), 내 출근 · 재택 · 퇴근 알리기',
  usage: '시약을 얼마나 자주 썼는지 월별 · 과제별로 정리한 보고서(자주 쓰는 것과 안 쓰는 것)',
  expiring: '유효기간이 곧 끝나거나 지난 시약 목록',
  notes: '실험노트 보기: 새로 낸 노트, 확인할 노트, 아직 안 낸 사람',
  talk: '위의 어느 일도 아닌 질문이나 부탁: 설명 · 비교 · 의견 · 글 다듬기 · 실험 설계 상담 · 잡담'
};
// 정해진 카드(목록 · 소개)로 답하는 일입니다(0.19.0). 카드를 통째로 보여 달라는 말이면 카드로, 특정 사실을 묻는 말이면 기록을 찾아 물은 것에 답합니다.
// 예전에는 대상을 두고 물은 말("nas01 용량 얼마나 찼어?")을 모두 소개 카드로 답해, 질문에 답하지 않았습니다.
const INTRO = /소개|요약|한눈에|구성|자세히|정리해|들어[가간갔]|어떤 (사람|장비|객체|서버|시약|방)|현황|진행 ?상황|안녕/;
const CARDS = ['profile', 'issues', 'deadlines', 'search', 'docs', 'lineage', 'impact', 'handover', 'stock'];

// 누구에게 전하라는 말이 분명한지(규칙). 애매한 말은 판정 모델이 봅니다.
export const asksRelay = message => /(에게|한테|께)[^?]{0,60}?(라고|다고|달라고|자고|냐고|으라고)\s*(좀\s*)?(알려|전해|전달|말해|말씀|얘기|이야기|부탁|시켜|요청|해\s*줘|해$|물어)/.test(message) || /(에게|한테|께)\s*(좀\s*)?(알려|전해|전달해|물어\s*봐|물어봐)/.test(message) && !/(나|저|내)(에게|한테)/.test(message);

// 이름으로 부르는 종류입니다. 질문에 이름의 일부만 나와도(예: "Keystone", "세종과학펠로우십") 하나로 좁혀지면 그 객체로 봅니다.
const NAMED = ['conference', 'proposal', 'manuscript', 'course', 'grant_call', 'agency', 'partner', 'journal', 'seminar', 'ai_model', 'pipeline', 'environment', 'reference', 'storage', 'service', 'repository', 'ethics', 'microscope', 'server'];

// 역할 Bot 여덟입니다(shared/bots.mjs). 같은 연구실의 일을 역할로 나눠, 누가 답하는지 보이게 합니다.
export const AGENTS = ROLE_BOTS;
const INTENT_AGENT = { issues: 'check', approvals: 'check', deadlines: 'check', locate: 'check', calib: 'check', plan_run: 'prep', run_status: 'prep', lineage: 'bit', impact: 'bit', diff: 'bit', profile: 'onto', search: 'onto', structure: 'onto', review: 'onto', import: 'onto', docs: 'memo', record: 'memo', add: 'onto', report: 'memo', handover: 'tutor', learn: 'tutor', presence: 'check', usage: 'buy', expiring: 'buy', notes: 'memo', onboarding: 'setup', setup: 'setup', deploy: 'setup', invite: 'tutor', stock: 'buy', compare: 'memo' };
const ACTION_AGENT = { 'review.extraction': 'onto', 'entity.review': 'onto', 'config.approve': 'setup', 'training.set': 'tutor', 'purchase.request': 'buy', 'import.apply': 'onto', 'import.resolve': 'onto', 'import.undo': 'onto', 'analysis.save': 'bit' };
const role = id => ({ kind: 'agent', id });
// 개인 Bot입니다. 누구로 들어왔는지 알면(0.14.0) 그 사람의 개인 Bot으로 나옵니다.
const aideOf = w => myAide(w?.persona?.id);
export const speakerFor = intent => role(INTENT_AGENT[intent] || 'check');

// 객체의 '기록'과 대화할 때: 말이 막연하면 그 종류에 맞는 기본 질의로 돌립니다.
// 사람의 기록이 답할 때도 그 사람이 말하는 것이 아니라 기록에서 계산한 답입니다(화면에 '본인 아님'을 표시합니다).
export function withAbout(routed, entity, message) {
  // 대상이 정해져 있으니 '모르는 개념'은 따지지 않습니다(말 속의 '누가' · '어디'는 이 객체의 기록에서 찾습니다).
  const r = { ...routed, about: entity.id, missing: [] };
  // 판정 모델이 이미 '이 카드로 답이 되는 질문'이라고 본 것이면(fit) 그 일을 이 대상에 대해 합니다.
  if (r.fit) return { ...r, target: r.target || entity.id };
  if (/점검|문제|이상 ?없|괜찮/.test(message)) return { ...r, intent: 'issues' };
  // 말에서 다른 객체를 분명히 가리켰으면 그 뜻을 따릅니다.
  if (r.target && r.target !== entity.id && ['lineage', 'impact', 'handover', 'plan_run', 'run_status', 'report', 'learn'].includes(r.intent)) return r;
  // 이 종류의 객체에 물을 수 있는 일인지 봅니다. 장비에게 '실행 상태 변경'을, 시약에게 '인수인계'를 묻는 식이면 맞지 않습니다.
  const fits = { lineage: ['figure', 'result', 'dataset', 'sample', 'run'], impact: ['lot', 'reagent', 'equipment', 'microscope', 'protocol', 'protocol_version', 'sample', 'dataset', 'code_version', 'environment', 'reference', 'pipeline', 'imaging_setup', 'stain_panel'], deadlines: null, report: null, handover: ['person'], plan_run: ['project', 'person'], run_status: ['run'], learn: ['protocol', 'protocol_version'] };
  if (r.intent in fits && (!fits[r.intent] || fits[r.intent].includes(entity.type))) return { ...r, target: entity.id };
  if (['search', 'onboarding', 'issues', 'profile'].includes(r.intent) || r.intent in fits) {
    // 소개를 청한 말이면 소개 카드를, 그 밖의 막연한 말이면 종류에 맞는 기본 질의를 씁니다.
    const byType = { person: 'handover', lot: 'impact', equipment: 'impact', microscope: 'impact', protocol_version: 'impact', reagent: 'impact', figure: 'lineage', result: 'lineage', dataset: 'lineage', sample: 'lineage', run: 'lineage' };
    const intro = /소개|안녕|누구|요약|뭐야|어떤 (사람|장비|객체)|한눈에|구성|들어[가간갔]|자세히|정리/.test(message);
    return { ...r, intent: intro ? 'profile' : byType[entity.type] || 'profile', target: entity.id };
  }
  return r;
}

const has = (q, re) => re.test(q);
const tokenOf = n => n.name.match(/\b[A-Z][A-Z0-9]{0,3}-\d{2,5}(?:-\d{1,3})?\b/)?.[0]?.toLowerCase();
// 번호 뒤에 -2가 더 붙은 이름(R-1181-2)을 말했을 때 앞 번호(R-1181)까지 가리킨 것으로 보지 않습니다.
const said = (q, s) => { for (let i = q.indexOf(s); i >= 0; i = q.indexOf(s, i + 1)) if (!/^-\d/.test(q.slice(i + s.length))) return true; return false; };
const exact = (q, nodes) => nodes.filter(n => said(q, n.name.toLowerCase()) || (tokenOf(n) && said(q, tokenOf(n))));
// 이름을 다 적지 않아도, 질문의 낱말이 '이름으로 부르는 종류' 가운데 하나로 좁혀지면 그 객체를 가리킨 것으로 봅니다.
function byWord(q, nodes) {
  const words = [...new Set(q.split(/[^0-9a-z가-힣–]+/).map(x => x.replace(/(은|는|이|가|을|를|의|에|에서|으로|로|와|과|도|만)$/, '')).filter(x => x.length >= 3))];
  let best = [], len = 0;
  for (const w of words) { const hit = nodes.filter(n => NAMED.includes(n.type) && n.name.toLowerCase().includes(w)); if (hit.length === 1 && w.length > len) { best = hit; len = w.length; } }
  return best;
}
const mentioned = (q, nodes) => { const m = exact(q, nodes); return m.length ? m : byWord(q, nodes); };

// 날짜: 2026-11-12, 11/12, 11월 12일, 오늘, 내일, 모레
export function parseDate(text, today) {
  const t = String(text), base = new Date(today + 'T00:00:00Z');
  const iso = t.match(/(20\d{2})-(\d{1,2})-(\d{1,2})/);
  const fmt = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  if (iso) return fmt(iso[1], iso[2], iso[3]);
  const md = t.match(/(\d{1,2})\s*(?:\/|월\s*)(\d{1,2})\s*일?/);
  if (md) return fmt(base.getUTCFullYear(), md[1], md[2]);
  const rel = { 오늘: 0, 내일: 1, 모레: 2 };
  for (const [k, v] of Object.entries(rel)) if (t.includes(k)) return new Date(base.getTime() + v * 86400000).toISOString().slice(0, 10);
  return null;
}

// 시약 분류를 가리키는 말입니다("항체 재고 알려 줘").
const STOCK_WORDS = { 항체: '항체', 효소: '효소 · 단백질', 단백질: '효소 · 단백질', 키트: '키트 · 패널', 패널: '키트 · 패널', 화합물: '화합물 · 염색 시약', 염색: '화합물 · 염색 시약', 배지: '배지 · 기타' };
// 재고를 묻는 말인지 봅니다. 시약 이름을 말했으면 그 시약, 분류를 말했으면 그 묶음, 아니면 전체입니다.
function stockAsk(message, g) {
  const q = message.toLowerCase();
  if (!/얼마나\s*남|몇\s*(개|병|통|ml|test)?\s*(나\s*)?(남|있)|재고|부족한|모자란|떨어져\s*가/.test(q)) return null;
  const f = findLots(message, g);
  // 로트 번호로 가리켰으면 그 로트의 시약으로 답합니다.
  const byLot = f.reagents.length ? [] : [...new Set(f.lots.map(l => g.out(l.id).find(e => e.type === 'lot_of')?.to).filter(Boolean))];
  if (f.reagents.length || byLot.length) return { intent: 'stock', reagents: f.reagents.length ? f.reagents.map(r => r.id) : byLot };
  const word = Object.keys(STOCK_WORDS).find(k => q.includes(k));
  if (word) return { intent: 'stock', group: STOCK_WORDS[word] };
  return /시약|재고/.test(q) && /부족|모자|떨어져|재고\s*(알려|보여|어때|확인|현황|는|가)/.test(q) ? { intent: 'stock' } : null;
}

export function routeByRules(message, o) {
  const q = message.toLowerCase(), g = view(o), nodes = g.nodes;
  let m = mentioned(q, nodes);
  const run = m.find(n => n.type === 'run');
  if (has(q, /^(기록|메모)\s*[:：]/) || (message.length > 80 && /\b[A-Z]-\d{2,4}\b/.test(message) && !/\?$/.test(message.trim()))) return { intent: 'record' };
  if (has(q, /예시\s*(재고표|표)|샘플\s*(재고표|표)/)) return { intent: 'sample_table' };
  // 말로 추가: 목록의 제목을 앞에 적었거나("구성원: …") 등록해 달라고 한 말입니다. 자료로 남기고 읽어, 사람이 확인한 뒤에 들어갑니다.
  if (has(q, /^(연구실|구성원|연구원|멤버|방|공간|장비|기기|시약|재고|항체|연구 과제|과제|프로젝트|프로토콜|절차)(\s*(소개|목록|명단|현황))?\s*[:：]/) || (message.length > 12 && has(q, /(등록|추가)\s*(해\s*(줘|주세요)|할게)/) && !/\?$/.test(message.trim()))) return { intent: 'add' };
  // 장비가 어디 있는지 · 그 장비의 교정 기한을 물은 말입니다. 점검 Bot이 그 장비의 기록에서 찾아 답합니다(locate · calib).
  // 미션도 사람이 지도 · 일정을 뒤지지 않고 Bot이 찾아 알려 주게 했습니다(사용자 의견 2026-12-10).
  const gear = m.find(n => INSTRUMENT_TYPES.includes(n.type) || n.type === 'equipment');
  if (gear && has(q, /교정/) && has(q, /기한|언제|만료|지났|지나|괜찮|안이|안에|안었|잰 날|쟀/)) return { intent: 'calib', target: gear.id };
  if (gear && has(q, /어디\s*(에\s*)?(있|둬|뒀|놓|야|예요|에요)|위치|어느\s*방|무슨\s*방|지도에서/)) return { intent: 'locate', target: gear.id };
  // 날마다 묻는 것(고침 11): 누가 어디에 있나 · 시약 사용 정리 · 유효기간 임박 · 실험노트.
  const daily = readDaily(message, g);
  if (daily) return daily;
  // 그냥 던지기: 질문이 아니라 사실을 알린 말이면(다 썼다 · 한 병 남았다 · 고장났다) 반영할 것으로 읽습니다.
  const cap = readCapture(message, g);
  if (cap) return { intent: 'capture', capture: cap };
  const st = stockAsk(message, g);
  if (st) return st;
  if (asksRelay(message)) return { intent: 'relay' };
  // 두 실험의 조건을 견주어 달라는 말(실행 · 데이터 · 결과를 둘 말함)과, 한 시약의 두 Lot을 나란히 비교할 실험을 준비해 달라는 말입니다(고침 9).
  const pair = asksRunDiff(message, g, m);
  if (pair) return { intent: 'diff', pair };
  const lotCheck = asksLotCheck(message, g);
  if (lotCheck) return { intent: 'plan_run', reagent: lotCheck, target: null };
  // 0.24.0 논문과 우리 기록의 조건을 비교해 달라는 말입니다(PMID · PMCID · DOI · 제목, 또는 논문이라는 말과 비교).
  if (asksCompare(message)) return { intent: 'compare' };
  // 이름을 줄여 부른 대상("Figure 2B" · "세포배양실" · "SP8")을 찾습니다. 하나로 좁혀지면 그 객체로 보고,
  // 여럿이면 추측하지 않고 대상이 필요한 질문에서 후보를 보여 줍니다(which).
  let many = [];
  // 그림 번호를 말했으면("TSLP Figure 2B") 원고 이름의 낱말이 원고로 읽히더라도 그림을 가리킨 것으로 봅니다.
  const figs = m.some(n => n.type === 'figure') ? [] : findFigures(message, g);
  if (figs.length === 1) m = figs; else if (figs.length) { m = []; many = figs; }
  else if (!m.length) { const l = findLoose(message, g); if (l.length === 1) m = l; else many = l; }
  const which = () => ({ intent: 'pick', options: many.slice(0, 6).map(n => n.id) });
  if (has(q, /배치|우리 랩에 맞게|우리 연구실에 맞게|설정해|구성해|세팅/)) return { intent: 'deploy' };
  if (has(q, /처음 (해|배|하)|배우|배워|신입|교육|튜토리얼|가르쳐|익히/)) return { intent: 'learn', target: m.find(n => n.type === 'protocol' || n.type === 'protocol_version')?.id || null };
  if (has(q, /methods|메소드|보고서|문서로|문서 만들|초안|준비 문서/)) return many.some(n => n.type === 'figure') ? which() : { intent: 'report', target: m.find(n => ['result', 'figure', 'dataset', 'person', 'run'].includes(n.type))?.id || null };
  if (has(q, /온보딩|시작 안내|시작하려|사용법|어떻게 써|뭘 할 수|무엇을 할 수|도와줄 수|도움말|안녕/)) return { intent: 'onboarding' };
  if (has(q, /초대/)) return { intent: 'invite' };
  if (run && has(q, /시작|들어가|끝났|끝냈|마쳤|완료|검토로|측정 끝/)) return { intent: 'run_status', target: run.id };
  if (has(q, /마감|기한|언제까지|d-day|다가오는|학회 일정|이번 달 일정|다음 달 일정|일정 알려|일정 보여/) && !has(q, /다음 실험|실험 준비/)) return { intent: 'deadlines' };
  // 구성 · 들어간 것 · 한눈에 보기를 물으면 그 객체의 구성을 답합니다(그림에 들어간 논문 · 프로토콜 · 사람 · 시약 · 시료 등).
  const thing = m.find(n => n.type !== 'person' && n.type !== 'run');
  if (thing && has(q, /구성|들어[가간갔]|한눈에|자세히|정리해|누가 (했|만들)|뭐가 (쓰|들)|무엇이 (쓰|들)|상태|진행 상황|어디까지|남은 일|현황/) && !has(q, /준비해|초안|methods|인수인계/)) return { intent: 'profile', target: thing.id };
  if (has(q, /준비|계획서 말고|다음 실험|다음 실행|실험하려|실험할/) || (has(q, /계획/) && !m.some(n => n.type === 'proposal'))) return { intent: 'plan_run', target: m.find(n => n.type === 'project' || n.type === 'person')?.id || null };
  if (has(q, /구조화|읽어서 넣|정리해서 넣/)) return { intent: 'structure' };
  if (has(q, /승인/)) return { intent: 'approvals' };
  if (has(q, /검토|제안/)) return { intent: 'review' };
  if (has(q, /자료|문서|노트 목록/) && !m.length) return { intent: 'docs' };
  if (many.length) return which();
  const pick = pickByRules(message, nodes, m);
  // 이름만 부른 객체(원고 · 계획서 · 학회 · 서버 등)는 찾기 목록이 아니라 그 객체의 구성으로 답합니다.
  const named = pick.tool === 'issues' && !/점검|문제|누락|충돌|확인할|위험|이상/.test(q) ? m[0] : pick.tool === 'search' ? nodes.find(n => n.id === pick.target) || m[0] : null;
  if (named && !['person', 'run', 'sample', 'dataset', 'result', 'lot', 'reagent'].includes(named.type)) return { intent: 'profile', target: named.id };
  return { intent: pick.tool, target: pick.target, ...(pick.clear ? { clear: true } : {}) };
}

// 남은 수량은 모델이 지어내지 않게 말에 적힌 것만 읽습니다(숫자 또는 한 · 두 · 세 …).
const COUNT_WORDS = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
function saidQuantity(message) {
  const n = message.match(/(\d+(?:\.\d+)?)\s*(?:개|병|통|바이알|vial|ml|mL|μl|ul|test|테스트|mg|g|박스|키트|남)/i) || message.match(/(\d+(?:\.\d+)?)\s*(?:정도\s*)?남/);
  if (n) return Number(n[1]);
  const w = message.match(/(한|하나|두|둘|세|셋|네|넷|다섯|여섯|일곱|여덟|아홉|열)\s*(?:개|병|통|바이알|박스|키트)/);
  return w ? COUNT_WORDS[w[1]] : null;
}
const PARTICLE = /(은|는|이|가|을|를|의|에|에서|으로|로|와|과|도|만|까지|부터|랑|이랑|에게|한테|께서|이나|나)$/;
// 질문의 낱말 가운데 스키마도 기록도 모르는 것(모르는 개념 후보)입니다.
function strangeWords(message, g) {
  const low = [...KNOWN_WORDS], words = [...new Set(message.split(/[^0-9A-Za-z가-힣–-]+/).map(x => x.replace(PARTICLE, '')).filter(x => x.length >= 2 && !/^\d+$/.test(x)))];
  return words.filter(x => { const q = x.toLowerCase(); return !low.some(k => k.includes(q) || q.includes(k)) && !g.nodes.some(n => n.name.toLowerCase().includes(q)); }).slice(0, 10);
}

async function routeByModel(message, o, ai) {
  return typeof ai?.routeAdapter === 'function' ? await ai.routeAdapter(message, o) : null;
}

// Resolve partial names("CD45 항체 어디에 썼어?")은 시약 · 장비 이름의 낱말로 한 번 더 찾습니다. 하나로 좁혀질 때만 씁니다.
function loose(r, message, o) {
  // 시약 · 로트 · 장비는 '어디서 나왔는지'가 아니라 '어디에 썼는지'를 답합니다(모델이 출처 추적으로 돌려도 영향 범위로 바꿉니다).
  if (r.target && r.intent === 'lineage' && ['reagent', 'lot', ...INSTRUMENT_TYPES].includes(o.entities.find(e => e.id === r.target)?.type)) return { ...r, intent: 'impact' };
  if (r.target || !['impact', 'lineage', 'search', 'profile'].includes(r.intent)) return r;
  const g = view(o), reagents = findLots(message, g).reagents, eq = reagents.length ? [] : findEquipment(message, g);
  const hit = reagents.length === 1 ? reagents[0] : eq.length === 1 ? eq[0] : null;
  return hit ? { ...r, target: hit.id, intent: r.intent === 'profile' ? 'profile' : 'impact', missing: [] } : r;
}

// 정해진 계산이 없는 말을 Sonnet에 넘길 수 있는지 봅니다. 넘길 수 없으면 지금까지처럼 안내로 답합니다.
async function pickRoute(message, o, ai = {}) {
  const m0 = models(ai), rules = routeByRules(message, o), free = !!m0.claudeKey;
  // 기록과 사실 보고는 규칙이 분명하게 알아본 경우를 우선합니다(질문을 기록으로 저장하거나, 없는 사실을 반영하지 않도록).
  if (['record', 'capture', 'sample_table', 'stock', 'add', 'relay', 'diff', 'locate', 'calib', ...DAILY].includes(rules.intent) || rules.reagent || (rules.intent === 'pick' && !free) || !m0.jevKey) return loose({ ...rules, router: 'rule' }, message, o);
  const m = await routeByModel(message, o, ai);
  if (!m) return loose({ ...rules, router: 'rule' }, message, o);
  const router = m.router;
  // 누구에게 전해 달라는 말이면 그 일을 먼저 합니다.
  // 받을 사람이나 전하는 말이 글에 있을 때만입니다("인수인계 정리해 줘"를 판정 모델이 전하기로 본 일이 있었습니다).
  const toSomeone = /(에게|한테|께)(?!서)|더러|보고\s*(좀|말|하라|해)|전해|전달|일러|시켜|부탁|공유해|넣어\s*(줘|주)|얘기|이야기해|말해\s*(줘|주)|말씀/.test(message), named = /(에게|한테|께)(?!서)/.test(message);
  if ((m.intent === 'relay' || m.tell > 0.75) && toSomeone && (named || !rules.clear)) return { intent: 'relay', target: m.target, router };
  if (m.intent === 'relay') m.intent = 'talk';
  // 이름을 줄여 불러 여럿에 맞을 때: 대상을 정해야 하는 카드면 고르게 하고, 아니면 이야기로 답합니다.
  if (rules.intent === 'pick') return m.intent === 'talk' ? { intent: 'talk', router } : { ...rules, router: 'rule' };
  // 이 일의 카드로 답이 되는지(fit). 모르면(null) 예전처럼 카드로 답합니다.

  // 짧은 잡담을 모델이 기록으로 돌리면 저장하지 않고 이야기로 답합니다.
  if (m.intent === 'record' && message.length < 40 && !/\b[A-Z]{1,3}-\d{2,5}\b|\d{4}-\d{2}-\d{2}/.test(message)) return { intent: free ? 'talk' : 'help', router };
  // 특정 객체를 가리켜 물었는데 모델이 대상 없는 일반 의도(마감 목록 · 전체 점검 · 찾기)로 돌리면, 그 객체에 대해 답하는 규칙을 따릅니다.
  const general = ['deadlines', 'issues', 'search', 'onboarding', 'docs'];
  if (rules.intent === 'profile' && rules.target && general.includes(m.intent)) return { ...rules, router: 'rule', form: m.form };
  if (rules.intent === 'deadlines' && general.includes(m.intent)) return { ...rules, router: 'rule', form: m.form };
  // "누가 썼어?" · "어떻게 나왔어?"처럼 규칙이 대상과 묻는 것을 분명히 알아봤는데 모델이 그 객체의 소개나 이야기로 돌리면, 물은 것에 답하는 규칙을 따릅니다.
  // (둘 이상을 견주어 묻는 말은 한 대상의 답으로 줄이지 않고 이야기로 답합니다.)
  const hits = exact(message.toLowerCase(), view(o).nodes), many = hits.filter(n => !hits.some(x => x !== n && x.name.includes(n.name))).length > 1;
  // '지금 점검할 문제 있어?'처럼 점검을 청한 말은 점검 카드입니다.
  if (rules.intent === 'issues' && rules.clear && !/가장|제일|몇/.test(message)) return { ...rules, router: 'rule', form: m.form };
  if (['impact', 'lineage', 'handover'].includes(rules.intent) && rules.target && rules.clear && !many && !/가장|제일|몇\s*(개|건|명|번)/.test(message) && [...general, 'profile', 'talk', 'lineage', 'impact', 'handover'].includes(m.intent)) return { ...rules, router: 'rule', form: m.form };
  // 실행을 말하지 않았으면 실행 상태를 바꾸자고 하지 않습니다("백업이 실패하고 있어?"를 실행 상태로 읽는 일이 있었습니다).
  if (m.intent === 'run_status' && rules.intent !== 'run_status' && !hits.some(n => n.type === 'run')) return free ? { intent: 'talk', router } : { ...rules, router: 'rule' };
  // 실행의 상태를 바꾸라는 말이 아니라 물어본 말이면, 물은 것에 답합니다.
  if (m.intent === 'run_status' && rules.intent !== 'run_status' && rules.target && /\?\s*$|어떻게|언제|누가|왜|뭐/.test(message)) return { ...rules, router: 'rule', form: m.form };
  // 실행이 아닌 것의 상태를 물은 말이나, 대상이 분명한데 이야기인지 뚜렷하지 않은 말은 그 대상의 기록으로 답합니다.
  const vague = m.intent === 'talk' && m.sure < 0.75 && !many || m.intent === 'run_status' && o.entities.find(e => e.id === m.target)?.type !== 'run' && rules.intent !== 'run_status';
  if (vague && rules.intent === 'profile' && rules.target) return { ...rules, router: 'rule', form: m.form };
  // 개수 · 순위 · 비교를 물은 말은 목록을 통째로 보여 주는 답(점검 · 마감 · 소개 …)으로 줄이지 않고, 기록을 찾아 물은 것에 답합니다.
  const exactAsk = /가장|제일|몇\s*(개|건|명|대|종|편|번|가지)|누가 더|얼마나 많|평균|순위|모두 알려|전부 알려/.test(message) && !/점검|문제|누락|충돌|위험|확인할/.test(message);
  if (free && exactAsk && [...general, 'profile'].includes(m.intent)) return { intent: 'talk', target: m.target, router };
  // 이야기로 답할 수 없으면(키 없음 · 상한) 규칙이 고른 일로 답합니다.
  if (m.intent === 'talk') return free ? { intent: 'talk', target: m.target, router } : loose({ ...rules, router: 'rule' }, message, o);
  const out = m.intent === 'capture' ? m : loose({ ...m, target: m.target || rules.target || null, missing: !m.target && rules.target ? [] : m.missing }, message, o);
  // 계산으로 답할 것이 없는 말(찾는 대상을 못 정한 찾기 · 소개)은 이야기로 넘깁니다.
  if (free && ['search', 'profile'].includes(out.intent) && !out.target && !out.missing?.length) return { intent: 'talk', router };
  return { ...out, form: m.form, ...(rules.clear && out.intent === rules.intent ? { clear: true } : {}) };
}

// 카드로 답할 말인지, 기록을 찾아 문장으로 답할 말인지 가릅니다(0.19.0).
export async function route(message, o, ai = {}) {
  const { form, ...r } = await pickRoute(message, o, ai);
  if (!models(ai).claudeKey || !form || !CARDS.includes(r.intent)) return r;
  // 규칙이 묻는 것과 대상을 분명히 알아본 말(어떻게 나왔어 · 어디에 썼어 · 인수인계)은 그 카드가 답입니다.
  if (r.clear) return { ...r, fit: true };
  // 소개 카드는 소개 · 구성 · 현황을 청한 말에만, 영향 범위 카드는 규칙이 알아본 말에만 씁니다. 그 밖의 물음에는 물은 것에 답합니다.
  if (r.intent === 'profile' ? INTRO.test(message) : form.is === 'list' && !['impact', 'search'].includes(r.intent)) return { ...r, fit: true };
  return { intent: 'talk', target: r.target, router: 'decision-adapter' };
}

export const msg = (role, text, extra = {}) => ({ id: uid(), at: stamp(), role, text, ...extra });

// 온보딩 단계입니다. 완료 여부는 연구실 상태에서 계산합니다.
export function onboarding(w, actor) {
  // 대화는 계정이 고른 사람(페르소나)마다 따로 둡니다(w.chatKey). 한 일은 계정(actor)으로 셉니다.
  // 0.15.0: 어느 Bot의 방에서 물었든 해 본 것으로 칩니다(개인 Bot 방과 그 밖의 방을 함께 봅니다).
  const mine = w.chatKey || actor, chat = Object.entries(w.chats || {}).filter(([k]) => k === mine || k.startsWith(mine + '#')).flatMap(([, list]) => list);
  const o = w.onto, asked = k => chat.some(m => m.intent === k);
  const pendingDoc = o.documents.find(d => !d.structured), st = w.story || {};
  // need: 그 단계에 필요한 권한입니다([바꿈|봄, 영역] 또는 'lead'). 권한이 없는 단계는 보여 주지 않습니다.
  const can = need => !w.see || !need || (need === 'lead' ? isLead(w.persona) : need[0] === 'edit' ? w.see[need[1]] === 'edit' : w.see[need[1]] !== 'none');
  return [
    { key: 'say', label: '말로 재고 알리기', say: 'Anti-CD45 BV510 다 썼네', need: ['edit', 'stock'], done: (w.captures || []).some(c => c.by === actor) },
    { key: 'table', label: '표를 그냥 던져 넣기', say: '예시 재고표 넣어 줘', need: ['edit', 'stock'], done: (w.imports || []).some(i => i.by === actor && i.state !== 'proposed') },
    { key: 'deploy', label: '우리 연구실에 맞게 배치하기', say: '우리 랩에 맞게 설정해 줘', need: 'lead', done: (w.configs || []).length > 0 },
    { key: 'look', label: '연구실 점검해 보기', say: '지금 점검할 문제 있어?', done: asked('issues') },
    { key: 'record', label: '자료 넣고 AI로 연결하기', say: (pendingDoc ? pendingDoc.title.split(' · ')[0] : '새 연구노트') + ' 구조화해 줘', need: ['edit', 'experiment'], done: o.extractions.some(e => e.by === actor) },
    { key: 'trace', label: '그림의 출처 따라가기', say: (st.figure || 'Figure') + '는 어떻게 나왔어?', need: ['view', 'data'], done: asked('lineage') || asked('impact') },
    { key: 'plan', label: '다음 실험 준비하기', say: '내일 P-07 다음 실험 준비해 줘', need: ['edit', 'experiment'], done: o.entities.some(e => e.type === 'run' && e.createdBy === actor) },
    { key: 'approve', label: '조치 요청하고 승인하기', say: '승인할 조치 보여 줘', need: ['edit', 'stock'], done: o.actions.some(a => a.requestedBy === actor || a.decidedBy === actor) },
    { key: 'learn', label: '신입 교육 받아 보기', say: 'Skin digestion protocol 처음 배워요', need: ['view', 'experiment'], done: asked('learn') },
    { key: 'invite', label: '동료 초대하기', say: '동료 초대하고 싶어', need: 'lead', done: (w.audit || []).some(a => a.actorId === actor && a.action === '초대 생성') }
  ].filter(s => can(s.need)).map(({ need, ...s }) => s);
}

// 0.21.0 처음 시작하는 안내는 온보딩 Bot의 방에 있습니다. 개인 Bot은 인사하고 그 방을 알려 줍니다(greeting), 안내 카드는 시작 안내 Bot이 올립니다(setupGreeting). 예시 연구실에는 이미 다 들어 있으므로 시작 안내 Bot을 부르지 않습니다(고침 13).
const TO_SETUP = [{ room: 'setup', name: ROLE_BOTS.setup.name }];
export function setupGreeting(w, actor) {
  if (w.blank) return msg('agent', josa(w.name, '이/가') + ' 만들어졌어요. 지금은 비어 있어요. 아래 순서대로 하나씩 하면 열 단계로 연구실이 채워져요.', { intent: 'setup', speaker: role('setup'), card: { kind: 'onboarding' } });
  return msg('agent', '처음이시면 아래 순서대로 하나씩 해 보세요. 예시를 그대로 보내 봐도 돼요.', { intent: 'onboarding', speaker: role('setup'), card: { kind: 'onboarding' } });
}
export function greeting(w, actor) {
  if (w.blank) return msg('agent', josa(w.name, '이/가') + ' 만들어졌어요. 지금은 비어 있어요. 시작 안내 Bot이 열 단계로 안내해요.', { intent: 'setup', speaker: aideOf(w), handoffs: TO_SETUP });
  const s = view(w.onto), issues = findIssues(w.onto, dayOf(w.onto)).filter(i => !i.handled).length;
  const text = s.nodes.length
    ? '안녕하세요. 말이나 파일을 그냥 주세요. 제가 받아 정리해요. 지금 확인할 문제는 ' + issues + '건이에요. 처음이시면 시작 안내 Bot이 안내해요.'
    : '안녕하세요. 말이나 파일을 그냥 주세요. 제가 받아 정리해요. 처음이시면 시작 안내 Bot이 안내해요.';
  return msg('agent', w.demo ? text.replace(' 처음이시면 시작 안내 Bot이 안내해요.', '') : text, { intent: 'onboarding', speaker: aideOf(w), ...(w.demo ? {} : { handoffs: TO_SETUP }), suggestions: [...(w.persona && isLead(w.persona) ? ['다들 출근했어?'] : []), '지금 점검할 문제 있어?', '다가오는 마감 알려 줘'] });
}

// 의도에 맞는 답을 만듭니다(자료를 읽는 record·structure는 index.mjs가 따로 처리합니다).
export function reply(w, actor, routed, message, today) {
  const o = w.onto, g = view(o), nodes = g.nodes, get = id => g.byId.get(id);
  const about = routed.about && get(routed.about);
  // 객체에 말을 걸었으면 그 객체를 맡은 Bot(장비 Bot · 개인 Bot · 시설 Bot · 시약 Bot)이, 아니면 일을 맡은 역할 Bot이 답합니다.
  // 맡은 Bot이 없는 종류(그림 · 과제 등)는 역할 Bot이 그 객체의 기록으로 답합니다.
  const base = { intent: routed.intent, router: routed.router, speaker: (about && botFor(about, g)) || speakerFor(routed.intent) };
  switch (routed.intent) {
    case 'onboarding': {
      if (w.blank) return msg('agent', '지금까지 된 것과 다음에 할 일이에요.', { ...base, card: { kind: 'onboarding' } });
      const steps = onboarding(w, actor), next = steps.filter(s => !s.done);
      return msg('agent', next.length ? '다음은 이거예요.' : '다 해 보셨어요. 이제 편하게 물어보세요.', { ...base, card: { kind: 'onboarding' }, suggestions: next.slice(0, 3).map(s => s.say) });
    }
    case 'profile': {
      const e = about || get(routed.target);
      if (!e) return msg('agent', '어떤 객체인지 모르겠어요.', base);
      // 이름을 불러 물은 것도 그 객체를 맡은 Bot이 답합니다(방 → 시설 Bot, 장비 → 장비 Bot).
      base.speaker = botFor(e, g) || base.speaker;
      if (e.type === 'room') {
        // 시설 Bot: 방에 있는 장비와 쓰임
        const inside = g.inn(e.id).filter(x => x.type === 'located_in').map(x => g.byId.get(x.from)).filter(Boolean), name = e.name.replace(/\s*\([^)]*\)\s*$/, '');
        const state = x => x.flags?.state ? '점검 필요' : x.attrs?.calibration_due && x.attrs.calibration_due < today ? '교정 만료' : x.attrs?.kind || x.attrs?.class || TYPES[x.type].label;
        const check = inside.filter(x => ['점검 필요', '교정 만료'].includes(state(x))).length;
        const text = (inside.length ? name + '에는 장비 ' + inside.length + '대가 있어요.' : name + '에는 기록된 장비가 없어요.') + (e.attrs?.use ? ' ' + e.attrs.use + '에 쓰는 방이에요.' : '') + (check ? ' 확인할 장비가 ' + check + '대 있어요.' : '');
        return msg('agent', text, { ...base, card: inside.length ? { kind: 'list', items: inside.map(x => ({ id: x.id, title: x.name, sub: state(x) })) } : undefined, suggestions: about ? ['문제 있어?'] : [] });
      }
      const tips = { person: ['최근에 뭐 했어?', '인수인계 문서 만들어 줘'], equipment: ['요즘 누가 썼어?', '문제 있어?'], microscope: ['요즘 누가 썼어?', '문제 있어?'], reagent: ['얼마나 남았어?', '어디에 썼어?'], lot: ['어디에 썼어?', '문제 있어?'], run: ['어떻게 진행됐어?'], figure: ['어떻게 나왔어?', 'Methods 초안 만들어 줘'], result: ['어떻게 나왔어?'], dataset: ['어디서 나왔어?'], project: ['다음 실험 준비해 줘', '문제 있어?'], protocol: ['처음 배워요'], protocol_version: ['어디에 썼어?'], sample: ['어디서 나왔어?'] };
      const open = findIssues(o, today).filter(i => !i.handled && i.nodes.includes(e.id)).length, parts = dossierLines(o, e.id).length;
      const say = e.type === 'person' ? e.name + '님의 기록이에요. 본인이 아니라 기록에서 답해요.' : about ? e.name + '의 기록이에요.' + (e.flags?.state ? ' 지금 ' + e.flags.state.split(' · ')[0] + ' 상태예요.' : '') : e.name + (parts ? '에 이어진 것을 ' + parts + '가지로 묶었어요.' : '의 기록이에요.') + (open ? ' 확인할 문제가 ' + open + '건 있어요.' : '');
      return msg('agent', say, { ...base, card: { kind: 'profile', id: e.id }, suggestions: tips[e.type] || (open ? [e.name.split(' · ')[0] + ' 문제 있어?'] : ['다가오는 마감 알려 줘']) });
    }
    case 'deadlines': {
      const list = agenda(o, today, 45), due = list.filter(x => x.kind === 'deadline'), late = due.filter(x => x.left < 0).length, week = due.filter(x => x.left >= 0 && x.left <= 14).length;
      return msg('agent', due.length ? '앞으로 45일 안의 마감이 ' + due.filter(x => x.left >= 0).length + '건이에요. 2주 안에 ' + week + '건' + (late ? ', 이미 지난 것 ' + late + '건' : '') + '.' : '다가오는 마감이 없어요.', { ...base, card: { kind: 'deadlines', items: list.slice(0, 40) }, suggestions: ['지금 점검할 문제 있어?'] });
    }
    case 'issues': {
      if (about) {
        const mine = findIssues(o, today).filter(i => i.nodes.includes(about.id));
        return msg('agent', mine.length ? about.name + '와(과) 이어진 문제 ' + mine.length + '건이에요.' : about.name + '와(과) 이어진 문제는 없어요.', { ...base, card: mine.length ? { kind: 'issues', about: about.id } : undefined });
      }
      const issues = findIssues(o, today), open = issues.filter(i => !i.handled);
      return msg('agent', open.length ? '확인할 문제 ' + open.length + '건이에요.' : '지금은 문제가 없어요.', { ...base, card: { kind: 'issues' }, suggestions: ['내일 P-07 다음 실험 준비해 줘'] });
    }
    case 'lineage': case 'impact': case 'handover': case 'search': {
      const unknownIds = [...new Set((message.match(/\b[A-Z][A-Z0-9]{0,3}-\d{2,5}\b/g) || []))].filter(t => !nodes.some(n => n.name.includes(t)));
      if (unknownIds.length || routed.missing?.length) {
        const what = [...unknownIds, ...(routed.missing || [])];
        return msg('agent', what.join(', ') + '은(는) 아직 연구실 기록에 없어요. 지어내지 않을게요.', { ...base, card: { kind: 'unknown', items: what.map(x => ({ name: x, state: unknownIds.includes(x) ? '없음 또는 아직 기록 안 됨' : 'Labbing이 아직 모르는 개념' })) }, suggestions: ['자료 보여 줘'] });
      }
      const a = compose(o, { tool: routed.intent, target: routed.target, query: message }, today);
      const t = get(routed.target);
      const follow = routed.intent === 'lineage' ? [(t?.name || w.story?.figure || '그림') + ' Methods 초안 만들어 줘', '지금 점검할 문제 있어?'] : routed.intent === 'handover' ? ['내일 P-07 다음 실험 준비해 줘'] : ['지금 점검할 문제 있어?'];
      return msg('agent', a.title + '.', { ...base, card: { kind: 'answer', answer: { question: message, tool: routed.intent, target: t?.id || null, router: routed.router, ...a } }, suggestions: follow });
    }
    // 장비가 있는 방(locate)과 교정 기한(calib): 그 장비의 기록(located_in · calibration_due · 이 장비를 쓴 실행)에서 찾아 답합니다.
    case 'locate': case 'calib': {
      const e = get(routed.target);
      if (!e) return msg('agent', '어느 장비인가요? 예: "Cytek Aurora 어디 있어?"', base);
      const md = d => d ? Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일' : '', due = String(e.attrs?.calibration_due || '');
      const gap = due ? Math.round((Date.parse(today) - Date.parse(due)) / 86400000) : 0, late = !!due && gap > 0;
      if (routed.intent === 'locate') {
        const room = g.out(e.id).filter(x => x.type === 'located_in').map(x => get(x.to)).find(Boolean), where = room?.name;
        const text = room ? '찾았어요. ' + e.name + ', ' + where + '에 있어요.' + (late ? ' 그런데 교정 기한(' + md(due) + ')이 ' + gap + '일 지났어요.' : '') : e.name + '이 있는 방은 기록에 없어요.';
        return msg('agent', text, { ...base, card: room ? { kind: 'locate', id: e.id, room: room.id, due: due || null, late } : undefined });
      }
      if (!due) return msg('agent', e.name + '의 교정 기한은 기록에 없어요.', base);
      // 말에 적은 실행이 있으면 그 실행들을, 없으면 이 장비를 쓴 최근 실행 4건을 견줍니다.
      const at = n => String(n.attrs?.date || ''), used = g.inn(e.id).filter(x => x.type === 'uses').map(x => get(x.from)).filter(n => n?.type === 'run' && at(n) && at(n) <= today); // 앞으로 할(계획) 실행은 빼고 이미 잰 것만
      const said = (message.match(/\b[A-Z]{1,3}-\d{2,5}(?:-\d+)?\b/g) || []).map(t => used.find(n => n.name === t)).filter(Boolean);
      const runs = (said.length ? [...new Set(said)] : [...used].sort((a, b) => at(b).localeCompare(at(a))).slice(0, 4)).sort((a, b) => at(a).localeCompare(at(b)));
      const rows = runs.map(n => ({ id: n.id, name: n.name, date: at(n), ok: at(n) <= due })), good = rows.filter(r => r.ok), bad = rows.filter(r => !r.ok);
      const names = list => list.map(r => r.name + '(' + md(r.date) + ')').join(' · ');
      const head = e.name + ' 교정 기한은 ' + md(due) + '이에요' + (late ? '(오늘로 ' + gap + '일 지남).' : '.');
      const tail = !rows.length ? '' : bad.length ? (good.length ? ' 기한 안에 잰 것: ' + names(good) + '.' : '') + ' 기한이 지난 뒤에 잰 것: ' + names(bad) + '.' : ' ' + names(rows) + (rows.length > 1 ? ' 모두' : '') + ' 기한 안에 쟀어요.';
      return msg('agent', head + tail, { ...base, card: { kind: 'calib', id: e.id, due, late, runs: rows } });
    }
    case 'diff': {
      const d = compareRuns(o, routed.pair || []);
      if (!d) return msg('agent', '견줄 두 실험을 찾지 못했어요. 예: "R-1181이랑 R-1181-2 비교해 줘"', base);
      return msg('agent', d.title + '.', { ...base, card: { kind: 'answer', answer: { question: message, tool: 'diff', target: null, router: routed.router, title: d.title, lines: d.lines, nodeIds: d.nodeIds, edges: d.edges, checks: d.checks, caveats: d.caveats, pair: d.pair } }, suggestions: ['지금 점검할 문제 있어?'] });
    }
    case 'plan_run': {
      if (routed.reagent) {
        const plan = planLotCheck(o, { reagentId: routed.reagent, date: parseDate(message, today) || new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10), today });
        if (!plan) return msg('agent', '나란히 비교할 Lot이 두 개 남아 있지 않아요.', base);
        const open = plan.checks.filter(c => c.level !== 'ok').length;
        return msg('agent', plan.runName + ' ' + plan.title + ' 준비했어요. ' + (open ? '확인할 점 ' + open + '건만 봐 주세요.' : '확인할 점이 없어요.'), { ...base, card: { kind: 'plan', plan } });
      }
      const target = get(routed.target);
      const plan = planRun(o, { projectId: target?.type === 'project' ? target.id : undefined, personId: target?.type === 'person' ? target.id : undefined, date: parseDate(message, today) || new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10), today });
      if (!plan) return msg('agent', w.blank ? '아직 과제가 없어요. 과제를 먼저 넣어 주세요.' : '프로젝트가 나오는 연구노트를 먼저 첨부해 주세요.', base);
      const block = plan.checks.filter(c => c.level === 'block').length, warn = plan.checks.filter(c => c.level === 'warn').length;
      return msg('agent', plan.runName + ' 준비했어요. ' + (block + warn ? '확인할 점 ' + (block + warn) + '건만 봐 주세요.' : '확인할 점이 없어요.'), { ...base, card: { kind: 'plan', plan } });
    }
    case 'run_status': {
      const run = get(routed.target) || [...nodes].reverse().find(n => n.type === 'run');
      if (!run || run.type !== 'run') return msg('agent', '어느 실행인가요? 예: "R-017 시작했어"', base);
      const q = message;
      const status = /완료|마무리/.test(q) ? '완료' : /검토|끝났|끝냈|마쳤|측정 끝/.test(q) ? '검토' : '실행';
      const cur = run.attrs?.status || '계획';
      if (RUN_STATUS.indexOf(status) <= RUN_STATUS.indexOf(cur)) return msg('agent', run.name + '은(는) 이미 ' + cur + ' 상태예요.', base);
      return msg('agent', josa(run.name, '을/를') + ' ' + josa(status, '으로/로') + ' 바꿀까요?', { ...base, card: { kind: 'run_status', runId: run.id, status } });
    }
    case 'review': {
      const n = o.entities.filter(e => e.status === 'proposed').length + o.relations.filter(r => r.status === 'proposed').length;
      return msg('agent', n ? '확인할 제안 ' + n + '건이에요.' : '확인할 제안이 없어요.', { ...base, card: n ? { kind: 'review' } : undefined, suggestions: n ? [] : ['R-016 연구노트 구조화해 줘'] });
    }
    case 'approvals': {
      const n = o.actions.filter(a => a.status === 'pending' || a.status === 'approved').length;
      return msg('agent', n ? '처리할 조치 ' + n + '건이에요.' : '승인할 조치가 없어요.', { ...base, card: n ? { kind: 'approvals' } : undefined, suggestions: n ? [] : ['지금 점검할 문제 있어?'] });
    }
    case 'docs':
      return msg('agent', '자료 ' + o.documents.length + '건이에요.', { ...base, card: { kind: 'docs' } });
    case 'deploy': {
      const plan = deployPlan(o, today);
      return msg('agent', '연구실 자료 ' + plan.profile.documents + '건을 읽었어요. 이렇게 일하겠습니다. 과거 기록으로 먼저 시연해 볼게요.', { ...base, card: { kind: 'deploy', plan } });
    }
    case 'learn': {
      const target = get(routed.target), protoId = target?.type === 'protocol' ? target.id : target?.type === 'protocol_version' ? o.relations.find(r => r.type === 'version_of' && r.from === target.id)?.to : undefined;
      const t = tutorial(o, protoId, today);
      if (!t) return msg('agent', '아직 프로토콜 기록이 없어요. 프로토콜 문서를 첨부해 주세요.', base);
      return msg('agent', t.protocol.name + '을(를) 처음 하시는군요. 연구실 기록에서 꼭 알아야 할 것만 모았어요.', { ...base, card: { kind: 'learn', tutorial: t } });
    }
    case 'report': {
      const t = get(routed.target);
      let rep = null;
      if (t && ['result', 'figure', 'dataset'].includes(t.type)) rep = methodsDraft(o, t.id);
      else if (t?.type === 'person') rep = handoverReport(o, t.id);
      else if (t?.type === 'run') rep = prepDoc(o, t.id);
      else if (/인수인계/.test(message)) { const p = nodes.find(n => n.type === 'person'); rep = p && handoverReport(o, p.id); }
      else { const f = nodes.find(n => n.name === w.story?.figure) || nodes.find(n => n.type === 'figure'); rep = f && methodsDraft(o, f.id); }
      if (!rep) return msg('agent', '무엇에 대한 문서인가요? 예: "' + (w.story?.figure || '그림') + ' Methods 초안", "박지민 인수인계 보고서"', base);
      return msg('agent', rep.title + '을(를) 실제 기록으로 썼어요.' + (rep.gaps.length ? ' 비어 있는 곳 ' + rep.gaps.length + '군데를 표시했어요.' : ''), { ...base, card: { kind: 'report', report: rep } });
    }
    case 'invite': {
      const email = message.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] || '';
      return msg('agent', '누구를 초대할까요?', { ...base, card: { kind: 'invite', email } });
    }
    case 'relay': return msg('agent', '누구에게 전할지 이름을 함께 말해 주세요.', { ...base, speaker: aideOf(w) });
    case 'stock': return stockReply(w, routed, base, today);
    case 'presence': case 'usage': case 'expiring': case 'notes': { const { text, ...rest } = dailyReply(w, routed, today); return msg('agent', text, { ...base, ...rest }); }
    case 'pick': {
      // 줄여 부른 이름이 여럿에 맞습니다. 추측하지 않고 후보를 보여 한 번만 고르게 합니다(고르면 같은 말을 그 대상에게 다시 보냅니다).
      const opts = (routed.options || []).map(get).filter(Boolean), what = opts.every(e => INSTRUMENT_TYPES.includes(e.type)) ? '장비' : opts.every(e => e.type === 'figure') ? 'Figure' : '것';
      return msg('agent', '어느 ' + what + '인가요?', { ...base, speaker: aideOf(w), card: { kind: 'choose', say: message, options: opts.map(e => ({ id: e.id, name: e.name, sub: [e.attrs?.kind || (e.type === 'figure' ? '' : TYPES[e.type].label), e.attrs?.location].filter(Boolean).join(' · ') })) } });
    }
    default:
      return msg('agent', '이렇게 말씀해 보세요.', { ...base, speaker: aideOf(w), suggestions: ['지금 점검할 문제 있어?', '내일 P-07 다음 실험 준비해 줘', '사용법 알려 줘'] });
  }
}

// 카드의 버튼으로 바꾼 뒤 에이전트가 이어서 하는 말입니다.
export function followUp(w, type, result) {
  const m = followUpBody(w, type, result);
  return m && { speaker: role(ACTION_AGENT[type] || 'check'), ...m };
}

function followUpBody(w, type, result) {
  const o = w.onto, e = id => o.entities.find(x => x.id === id);
  switch (type) {
    case 'review.extraction': {
      const ex = o.extractions.find(x => x.id === result), run = ex && o.entities.find(x => x.extractionId === ex.id && x.type === 'run' && x.status === 'confirmed');
      return msg('agent', '반영했어요.', { suggestions: [run ? run.name + '은 어떻게 진행됐어?' : 'A-09는 어떻게 나왔어?', '지금 점검할 문제 있어?'] });
    }
    case 'action.propose': return msg('agent', ((w.access || []).filter(a => a.role !== 'viewer').length >= 2 ? '요청했어요. 다른 담당자가 [승인] 화면에서 승인하면 실행돼요.' : '요청했어요. [승인] 화면에서 승인할 수 있어요.'), { card: { kind: 'approvals', ids: [result] } });
    case 'action.execute': {
      const a = o.actions.find(x => x.id === result), n = a?.receipt?.reviewed || 0;
      return msg('agent', '처리했어요. 외부로 보낸 것은 없어요.' + (n ? ' 이 로트에서 나온 데이터 · 결과 · 그림 ' + n + '건은 무효로 하지 않고 검토 대상으로 표시했어요.' : ''), { card: n ? { kind: 'reviewlist' } : undefined, suggestions: n ? [] : ['지금 점검할 문제 있어?'] });
    }
    case 'entity.review': return msg('agent', '검토 판단을 기록했어요.', {});
    case 'config.approve': return msg('agent', '이 구성으로 배치했어요(구성 v' + result + '). 바꾸고 싶으면 언제든 다시 설정해 달라고 하세요.', { suggestions: ['지금 점검할 문제 있어?'] });
    case 'training.set': return msg('agent', '학습 기록을 남겼어요. 읽은 것과 직접 해 본 것은 따로 기록돼요.', {});
    case 'capture.undo': {
      const cap = (w.captures || []).find(c => c.id === result), t = cap && e(cap.target);
      return msg('agent', '되돌렸어요. ' + (cap?.kind === 'stock' ? '재고는 다시 ' + cap.from + ' ' + cap.unit + '예요.' : '상태는 다시 ' + (cap?.from || '정상') + '이에요.'), { speaker: (t && botFor(t, view(o))) || aideOf(w) });
    }
    case 'purchase.request': return msg('agent', ((w.access || []).filter(a => a.role !== 'viewer').length >= 2 ? '주문 요청을 올렸어요. 다른 담당자가 [승인] 화면에서 승인하면 요청됨으로 표시돼요.' : '주문 요청을 올렸어요. [승인] 화면에서 승인할 수 있어요.') + ' 주문을 대신 넣지는 않아요.', { card: { kind: 'approvals', ids: [result] } });
    case 'import.resolve': {
      // 묶음을 정할 때마다 결과 카드를 또 붙이지 않습니다. 위의 카드가 지금 상태를 보여 줍니다.
      const imp = (w.imports || []).find(x => x.id === result), c = imp.counts, unit = TABLES[imp.kind].unit;
      return msg('agent', c.check ? '정했어요. 볼 것이 ' + c.check + unit + ' 남았어요.' : '모두 정했어요. ' + imp.total + unit + ' 중 ' + (c.added + c.updated + c.same) + unit + '을 넣었어요.', { intent: 'import' });
    }
    case 'import.apply': {
      const imp = (w.imports || []).find(x => x.id === result), c = imp.counts, unit = TABLES[imp.kind].unit, put = c.added + c.updated + c.same;
      const text = c.check ? imp.total + unit + ' 중 ' + put + unit + '은 그대로 넣었고 ' + c.check + unit + '만 봐 주세요.' : imp.total + unit + ' 중 ' + put + unit + '을 넣었어요.' + (c.skipped ? ' 겹치거나 뺀 것은 ' + c.skipped + unit + '이에요.' : '');
      return msg('agent', text, { intent: 'import', card: { kind: 'import', id: imp.id } });
    }
    case 'analysis.save': {
      // 0.22.0 격리 분석 결과를 기록으로 남김(server/analysis.mjs)
      const r = e(result), run = (w.analyses || []).find(a => a.saved === result), again = !!run?.resultRecord;
      return msg('agent', (again ? r?.name + '에 재현 기록을 붙였어요' : '분석 결과를 ' + r?.name + '(으)로 남겼어요') + '. 코드 · 데이터 · 결과 확인 번호와 실행 환경은 분석 노트에 함께 남겼어요.', { intent: 'analysis', suggestions: [r?.name + ' 어떻게 나왔어?'] });
    }
    case 'import.undo': return msg('agent', '표 가져오기를 되돌렸어요. 새로 넣은 것은 빼고, 바꾼 값은 이전 값으로 돌렸어요.', { intent: 'import' });
    case 'run.qc': case 'run.science': { const r = e(result); return msg('agent', r?.name + ' · 실행 ' + (r?.attrs?.status || '') + ' · QC ' + (r?.attrs?.qc || '미확인') + ' · 과학적 검토 ' + (r?.attrs?.review || '미검토') + '. 셋은 서로 다른 판단이에요.', {}); }
    // 계획으로 등록하면 담당 연구원이 실행의 '수행자'로 정해집니다(사용자 질문 2026-12-10 "담당 연구원이 배정되는 거야?"). 답에 함께 밝힙니다.
    case 'run.plan': { const r = e(result), by = r && e(o.relations.find(x => x.type === 'performed_by' && x.from === r.id)?.to); return msg('agent', (r?.name || '실행') + ' 계획으로 등록했어요.' + (by ? ' 담당 연구원은 ' + by.name + ' 님으로 정했어요.' : '') + ' 시작하면 알려 주세요.', { suggestions: [(r?.name || 'R-017') + ' 시작했어', '지금 점검할 문제 있어?'] }); }
    case 'run.status': { const r = e(result); return msg('agent', (r?.name || '실행') + ' ' + (r?.attrs?.status || '') + ' 중이에요.' + (r?.attrs?.status === '실행' ? ' 진행 내용은 "기록: …"으로 남겨 주세요.' : ''), { suggestions: r?.attrs?.status === '실행' ? ['기록: ' + (r?.name || '') + ' 시료 S-041 채취, 45분 처리 완료', (r?.name || '') + ' 측정 끝났어'] : ['지금 점검할 문제 있어?'] }); }
    default: return null;
  }
}

// ── 대화방(0.15.0) ──
// 대화는 방마다 따로 쌓입니다. 개인 Bot 방('me')이 기본이고(0.21.0부터 어느 방이든 그 방의 Bot이 답합니다: roomSpeaker),
// 특정 Bot의 방에는 그 Bot에게 건 말과 답만 모입니다. 방 번호는 역할 Bot의 이름(onto · check …), 시약 Bot의 묶음('stock:항체'),
// 또는 대상 객체의 번호(사람 · 장비 · 현미경 · 방)입니다. 0.14.0까지의 기록은 그대로 개인 Bot 방입니다.
export const roomKey = (chatKey, room) => !room || room === 'me' ? chatKey : chatKey + '#' + room;
const STOCK_GROUPS = [...CLASSES.reagent, UNCLASSED];
// 요청에 실린 방 번호를 확인합니다. 볼 수 없는 객체의 방이나 없는 방은 받지 않습니다.
// 돌려주는 값: { id, base, thread?, about?: 그 방의 대상 객체, group?: 시약 묶음, role?: 역할 Bot, custom?: 만든 Bot, channel?: 채널 }
export function roomOf(scope, id, roster = EMPTY_ROSTER) {
  if (id === undefined || id === null || id === '' || id === 'me') return { id: 'me', base: 'me' };
  check(typeof id === 'string' && id.length <= 100, '없는 대화방입니다.', 404);
  const { base, thread } = parseRoom(id);
  if (thread) {
    const r = roomOf(scope, base, roster);
    check(roster.threads.some(t => t.id === thread && t.bot === r.base), '없는 스레드입니다.', 404);
    return { ...r, id: roomWith(r.base, thread), thread };
  }
  if (isCustom(id)) { const custom = roster.bots.find(b => b.id === id); check(custom, '없는 Bot입니다.', 404); return { id, base: id, custom }; }
  if (isChannel(id)) { const channel = roster.channels.find(c => c.id === id); check(channel, '없는 단체방입니다.', 404); return { id, base: id, channel }; }
  if (Object.hasOwn(ROLE_BOTS, id)) return { id, base: id, role: id };
  if (id.startsWith('stock:')) {
    const group = id.slice(6);
    check(STOCK_GROUPS.includes(group), '없는 대화방입니다.', 404); check(scope.see.stock !== 'none', '볼 권한이 없는 대화방입니다.', 403);
    return { id, base: id, group };
  }
  const e = scope.onto.entities.find(x => x.id === id && x.status === 'confirmed');
  check(e, '볼 권한이 없거나 없는 대화방입니다.', 403);
  check(kindOfType(e.type) && !TARGET_BOTS[kindOfType(e.type)].group, '이 객체에는 Bot이 없습니다.', 404);
  // 내 기록의 방은 곧 개인 Bot 방입니다.
  return e.id === scope.person.id ? { id: 'me', base: 'me' } : { id: e.id, base: e.id, about: e };
}
// 이 사람의 방들입니다(개인 Bot 방은 따로 보냅니다). 대상이 더는 보이지 않는 방, 지운 Bot · 스레드의 방은 보내지 않습니다.
export function roomsOf(w, scope, roster = EMPTY_ROSTER) {
  const out = {}, prefix = scope.chatKey + '#';
  for (const [k, list] of Object.entries(w.chats || {})) {
    if (!k.startsWith(prefix) || !list.length) continue;
    const id = k.slice(prefix.length), { base, thread } = parseRoom(id);
    if (!roomAlive(roster, id)) continue;
    if (base === 'me' || isCustom(base) || isChannel(base) || Object.hasOwn(ROLE_BOTS, base) || (base.startsWith('stock:') ? scope.see.stock !== 'none' : scope.visible.has(base))) out[thread ? id : base] = list;
  }
  return out;
}

// 0.21.0 Bot의 방은 그 Bot과 1:1입니다. 채널이 아닌 방의 화자는 그 방의 Bot입니다. key는 대화 열쇠(계정~사람[#방])입니다.
export function roomSpeaker(w, key) {
  const at = String(key).indexOf('#'), chatKey = at < 0 ? String(key) : key.slice(0, at), { base } = parseRoom(at < 0 ? 'me' : key.slice(at + 1));
  if (base === 'me') return myAide(chatKey.split('~')[1]);
  if (isChannel(base)) return null;
  if (isCustom(base)) return { kind: 'custom', id: base };
  if (Object.hasOwn(ROLE_BOTS, base)) return role(base);
  if (base.startsWith('stock:')) return { kind: 'bot', bot: 'stock', id: base, name: TARGET_BOTS.stock.nameOf(base.slice(6)) };
  const e = w.onto?.entities?.find(x => x.id === base), kind = e && kindOfType(e.type);
  return kind ? { kind: 'bot', bot: kind, id: e.id, name: TARGET_BOTS[kind].nameOf(e), target: e.id } : null;
}
// 다른 Bot이 넘긴 말(to)과 사람이 전한 말(from)은 누가 건넸는지 보여야 하므로 그대로 둡니다.
const inRoom = (m, own) => !own || m.role !== 'agent' || m.to || m.from || (m.speaker && m.speaker.id === own.id && m.speaker.kind === own.kind) ? m : { ...m, speaker: own };
export function pushChat(w, actor, ...messages) {
  w.chats ||= {};
  const list = (w.chats[actor] ||= []), own = roomSpeaker(w, actor);
  messages = messages.filter(Boolean).map(m => inRoom(m, own));
  // 예시 연구실의 이름이 들어간 추천 말은 빈 연구실에서 보여 주지 않습니다.
  const knows = w.blank ? knowsIn(w.onto) : null;
  list.push(...messages.filter(Boolean).map(m => knows && m.suggestions ? { ...m, suggestions: fitTips(m.suggestions, knows) } : m));
  if (list.length > 80) list.splice(0, list.length - 80);
}

const num = v => Number(v);
const qty = l => (l.attrs?.quantity ?? '?') + ' ' + (l.attrs?.unit || '');
const stockBot = (g, group) => ({ kind: 'bot', bot: 'stock', id: 'stock:' + group, name: TARGET_BOTS.stock.nameOf(group) });

// 재고를 물었을 때의 답입니다. 시약 하나를 물으면 그 시약의 로트를, 묶음이나 전체를 물으면 부족하거나 유효기간이 지난 것만 보여 줍니다.
function stockReply(w, routed, base, today) {
  const o = w.onto, g = view(o), lotsOf = r => g.inn(r.id).filter(e => e.type === 'lot_of').map(e => g.byId.get(e.from)).filter(Boolean);
  const live = l => num(l.attrs?.quantity) > 0 && !l.flags?.usage;
  const bad = l => live(l) && ((l.attrs?.expiry && l.attrs.expiry < today) || (num(l.attrs?.minimum) > 0 && num(l.attrs.quantity) < num(l.attrs.minimum)));
  if (routed.reagents?.length) {
    const r = g.byId.get(routed.reagents[0]);
    if (!r) return msg('agent', '어느 시약인가요?', { ...base, speaker: aideOf(w) });
    const all = lotsOf(r), have = all.filter(live), speaker = botFor(r, g);
    if (routed.reagents.length > 1) return msg('agent', '어느 시약인가요?', { ...base, speaker: aideOf(w), card: { kind: 'choose', say: '', options: routed.reagents.slice(0, 6).map(id => ({ id, name: g.byId.get(id).name, sub: '', ask: g.byId.get(id).name + ' 얼마나 남았어?' })) } });
    if (!have.length) return msg('agent', r.name + ' 재고는 남은 것이 없어요.', { ...base, speaker, card: all.length ? { kind: 'stock', lots: all.slice(-3).map(l => l.id) } : undefined });
    const min = have.map(l => num(l.attrs?.minimum)).find(n => n > 0);
    const text = have.length === 1 ? r.name + ' 재고는 lot ' + have[0].name.split(' lot ')[1] + '에 ' + qty(have[0]) + ' 남아 있어요' + (min ? '(최소 보유량 ' + min + ' ' + (have[0].attrs?.unit || '') + ').' : '.') : r.name + ' 재고는 Lot ' + have.length + '개에 남아 있어요.';
    return msg('agent', text, { ...base, speaker, card: { kind: 'stock', lots: have.map(l => l.id) } });
  }
  const reagents = g.nodes.filter(n => n.type === 'reagent' && (!routed.group || (n.attrs?.class || '') === routed.group));
  const flagged = reagents.flatMap(lotsOf).filter(bad);
  const speaker = routed.group ? stockBot(g, routed.group) : base.speaker, what = routed.group || '시약';
  return msg('agent', flagged.length ? what + ' ' + reagents.length + '종 가운데 부족하거나 유효기간이 지난 Lot이 ' + flagged.length + '개예요.' : what + ' ' + reagents.length + '종 모두 넉넉해요.', { ...base, speaker, card: flagged.length ? { kind: 'stock', lots: flagged.slice(0, 8).map(l => l.id) } : undefined });
}

// 그냥 던지기: 말로 알린 사실을 반영하고, 일한 Bot들이 차례로 한 줄씩 말합니다(시약 Bot → 점검 Bot → 구매 Bot).
// apply(type, payload)는 실제로 바꾸는 길입니다(server/ontology.mjs). 대상이 애매하거나 기록에 없으면 아무것도 바꾸지 않습니다.
export function captureTurn(w, actorRole, cap, message, today, apply) {
  const o = w.onto, g = view(o), aide = aideOf(w), base = { intent: 'capture', router: cap.router || 'rule' };
  const say = (speaker, text, extra = {}) => msg('agent', text, { ...base, speaker, ...extra });
  // 규칙이 분명히 알아본 말은 바로 반영합니다. AI만 알아본 말은 틀릴 수 있어, 무엇을 어떻게 고칠지 보여 주고 한 번 확인받습니다.
  const unsure = base.router !== 'rule' && !cap.fact.confirmed, fact = base.router !== 'rule' ? { kind: cap.fact.kind, quantity: cap.fact.quantity } : undefined;
  if (cap.unknown) return [say(aide, josa(cap.unknown, '은/는') + ' 아직 연구실 기록에 없어요. 지어내지 않을게요.', { card: { kind: 'unknown', items: [{ name: cap.unknown, state: '기록에 없음' }] } })];
  if (actorRole === 'viewer') return [say(aide, '열람 권한으로는 기록을 바꿀 수 없어요.')];
  // 누구로 보는지에 따라(0.14.0): 그 영역을 바꿀 수 없는 사람이 알린 사실은 반영하지 않고 이유를 말합니다.
  const area = cap.target === 'stock' ? 'stock' : areaOfType((cap.options[0] || {}).type) || 'equipment';
  if (w.see && w.see[area] !== 'edit') return [say(aide, josa(AREA_LABEL[area], '은/는') + ' 볼 수만 있어요. 바꿀 권한이 없어 반영하지 않았어요. 담당자나 책임자에게 알려 주세요.', { intent: 'denied' })];
  const d = v => { const m = String(v || '').match(/\d{4}-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/); return m ? Number(m[1]) + '/' + Number(m[2]) + (m[3] ? ' ' + m[3] : '') : ''; };
  const who = id => { const p = g.byId.get(g.out(id).find(e => e.type === 'performed_by')?.to); return p ? p.name : ''; };

  if (cap.target === 'stock') {
    if (!cap.options.length) {
      const r = cap.reagents[0];
      return [say(botFor(r, g), r.name + ' 재고는 이미 0으로 적혀 있어요.', { card: cap.spent.length ? { kind: 'stock', lots: cap.spent.slice(-3).map(l => l.id) } : undefined })];
    }
    if (cap.options.length > 1) return [say(aide, '어느 Lot인가요?', { card: { kind: 'choose', say: message, fact, options: cap.options.slice(0, 6).map(l => ({ id: l.id, name: l.name, sub: qty(l) + ' 남음' + (l.attrs?.expiry && l.attrs.expiry < today ? ' · 유효기간 지남' : '') })) } })];
    const lot = cap.options[0], bot = botFor(lot, g), unit = lot.attrs?.unit || '';
    if (unsure && cap.fact.kind !== 'stock_ask') return [say(aide, '이렇게 고칠까요?', { card: { kind: 'choose', say: message, fact, options: [{ id: lot.id, name: lot.name, sub: qty(lot) + ' → ' + cap.fact.quantity + ' ' + unit }] } })];
    if (cap.fact.kind === 'stock_ask') return [say(bot, '얼마나 남았나요? 지금 기록은 ' + lot.name + ' ' + qty(lot) + '.')];
    const q = quantityFor(lot, cap.fact);
    if (!q.ok) return [say(bot, '이 Lot은 ' + q.unit + ' 단위로 적혀 있어요. 몇 ' + q.unit + ' 남았나요? 지금 기록은 ' + qty(lot) + '.', { card: { kind: 'stock', lots: [lot.id] } })];
    if (num(lot.attrs?.quantity) === q.quantity) return [say(bot, '이미 그렇게 적혀 있어요.', { card: { kind: 'stock', lots: [lot.id] } })];
    const capId = apply('capture.apply', { id: lot.id, quantity: q.quantity, say: message });
    const g2 = view(o), lot2 = g2.byId.get(lot.id), runs = plannedRuns(g2, lot.id), need = orderNeed(g2, lot2, q.quantity, today);
    const out = [say(bot, lot.name + ' 남은 수량을 ' + josa(q.quantity, '으로/로') + ' 고쳤어요.', { card: { kind: 'capture', id: capId } })];
    // 재고가 넉넉하면 더 말하지 않습니다. 부족해졌을 때만 걸린 실험과 주문을 이어서 알립니다.
    if (need.low && runs.length) out.push(say(role('check'), '이 Lot을 쓰기로 한 실험이 ' + runs.length + '건 있어요.', { card: { kind: 'list', items: runs.slice(0, 6).map(r => ({ id: r.id, title: r.name, sub: [d(r.attrs?.date), who(r.id)].filter(Boolean).join(' · ') })) } }));
    if (need.low) {
      const pendingIds = o.actions.filter(a => a.target === lot.id && a.kind === 'reorder' && ['pending', 'approved'].includes(a.status)).map(a => a.id), pending = pendingIds.length > 0;
      const others = need.others.length ? ' 같은 시약의 다른 Lot ' + need.others.length + '개에 재고가 남아 있어요.' : '';
      const why = q.quantity === 0 ? '남은 재고가 없어요.' : need.minimum ? '최소 보유량 ' + need.minimum + ' ' + unit + '보다 적어요. 주문해야 합니다.' : '얼마 남지 않았어요. 주문해야 합니다.';
      if (need.buying.length) out.push(say(role('buy'), '이미 주문이 들어가 있어요.', { card: { kind: 'list', items: need.buying.slice(0, 3).map(p => ({ id: p.id, title: p.name, sub: [p.attrs?.status, p.attrs?.due ? '입고 예정 ' + d(p.attrs.due) : ''].filter(Boolean).join(' · ') })) } }));
      else if (pending || need.requested) out.push(say(role('buy'), why + ' 주문 요청은 이미 올라가 있어요.', { card: pending ? { kind: 'approvals', ids: pendingIds } : { kind: 'order', lotId: lot.id } }));
      else out.push(say(role('buy'), why + others + ' 주문 요청을 만들까요?', { card: { kind: 'order', lotId: lot.id } }));
    }
    return out;
  }

  // 장비
  if (cap.options.length > 1) return [say(aide, '어느 장비인가요?', { card: { kind: 'choose', say: message, fact, options: cap.options.slice(0, 6).map(e => ({ id: e.id, name: e.name, sub: [e.attrs?.kind, e.attrs?.location].filter(Boolean).join(' · ') })) } })];
  const eq = cap.options[0], bot = botFor(eq, g), down = cap.fact.kind === 'equip_down';
  if (unsure && down !== !!eq.flags?.state) return [say(aide, '이렇게 표시할까요?', { card: { kind: 'choose', say: message, fact, options: [{ id: eq.id, name: eq.name, sub: (down ? '정상 → 점검 필요' : '점검 필요 → 정상') }] } })];
  if (down === !!eq.flags?.state) return [say(bot, down ? '이미 점검 필요로 표시돼 있어요.' : '지금도 정상으로 적혀 있어요.')];
  const capId = apply('capture.apply', { id: eq.id, state: down ? 'down' : 'ok', say: message });
  const out = [say(bot, down ? '점검 필요로 표시했어요.' : '정상으로 돌려놨어요.', { card: { kind: 'capture', id: capId } })];
  if (down) {
    const booked = upcomingReservations(g, eq.id, today, 7), runs = plannedRuns(g, eq.id).filter(r => String(r.attrs?.date || '') >= today).slice(0, 4);
    const items = [...booked.map(x => ({ id: x.reservation.id, title: (x.person?.name || '예약') + ' 예약', sub: d(x.reservation.attrs?.start) })), ...runs.map(r => ({ id: r.id, title: r.name, sub: [d(r.attrs?.date), who(r.id)].filter(Boolean).join(' · ') }))];
    if (items.length) out.push(say(role('check'), '앞으로 7일 안의 예약 ' + booked.length + '건' + (runs.length ? '과 예정된 실험 ' + runs.length + '건' : '') + '이 걸려 있어요. 예약자에게 따로 알리지는 않았어요.', { card: { kind: 'list', items } }));
  }
  return out;
}

// 표를 받았을 때의 첫 말입니다. 어떤 표로 읽었는지와 열 대응을 보여 주고, 한 번 확인받습니다.
export function importOffer(w, imp) {
  const v = importView(w, imp);
  const text = v.kind ? v.kindLabel + ' 표로 읽었어요. ' + v.total + v.unit + '이고, 열을 이렇게 맞췄어요.' : '표 ' + v.total + '줄을 읽었어요. 어떤 표인지 골라 주세요.';
  return msg('agent', text, { intent: 'import', router: 'rule', speaker: role('onto'), card: { kind: 'import', id: imp.id, step: 'offer' } });
}

// 권한 밖을 물었는지 봅니다(0.14.0). 말이 가리키는 대상을 연구실 전체에서 찾아, 그것이 모두 볼 수 없는 영역에 있으면 그 영역들을 돌려줍니다.
// 대상 이름 없이 영역의 낱말만 말했을 때도("연구비 얼마 남았어?") 같습니다. 볼 수 있는 대상이나 영역이 하나라도 걸리면 그쪽으로 답하게 둡니다.
export function deniedBy(message, fullOnto, scope) {
  if (scope.all) return null;
  const g = view(fullOnto), q = String(message).toLowerCase();
  const hits = [...mentioned(q, g.nodes), ...findLoose(message, g)], shown = hits.filter(n => scope.visible.has(n.id)), hidden = hits.filter(n => !scope.visible.has(n.id));
  if (shown.length) {
    // 대상은 보이지만 물은 것이 닫힌 영역의 일이면("P-07 연구비 얼마 남았어?") 그 영역을 볼 수 없다고 답합니다.
    const own = new Set(shown.map(n => areaOfType(n.type))), asked = areasIn(message).filter(a => !own.has(a));
    return asked.length && asked.every(a => scope.see[a] === 'none') ? asked : null;
  }
  if (hidden.length) return [...new Set(hidden.map(n => areaOfType(n.type)))];
  const said = areasIn(message), closed = said.filter(a => scope.see[a] === 'none');
  return closed.length && closed.length === said.length ? closed : null;
}
// 그때의 답입니다. 지어내지도 "기록에 없다"고 하지도 않고, 볼 권한이 없다고 분명히 말합니다. 대상의 이름이나 내용은 되풀이하지 않습니다.
export function deniedReply(w, areas) {
  const draft = a => !!w.perm?.drafts?.[a];
  const text = josa(areas.map(a => AREA_LABEL[a]).join(', '), '은/는') + (areas.every(draft) ? ' 다듬는 중이라 아직 볼 수 없어요. 공개되면 답할 수 있어요.' : ' 지금 ' + roleOf(w.persona) + ' 권한으로는 볼 수 없어요. 책임자가 열어 주면 답할 수 있어요.');
  return msg('agent', text, { intent: 'denied', router: 'rule', speaker: aideOf(w), card: { kind: 'unknown', items: areas.map(a => ({ name: AREA_LABEL[a], state: draft(a) ? '다듬는 중 · 아직 공개 전' : '볼 권한 없음' })) } });
}
