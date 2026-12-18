// 0.22.0 격리 분석 실행과 재현성(수행계획서: 원자료는 격리된 실행 환경에서만 분석하고, 결과는 재현 기록과 함께 남깁니다).
// Labbing 서버는 원자료를 갖지 않습니다. 분석 게이트웨이(Cloud Run labbing-analysis, tools/analysis-gateway)에 코드를 보내고,
// 출구 검사를 지난 집계만 받습니다. 게이트웨이는 실행마다 새 임시 폴더 · 권한 없는 사용자 · seccomp(네트워크 · 다른 프로그램 실행 차단) ·
// 시간 · 메모리 상한을 겁니다.
// - Bot은 코드를 제안만 합니다(실행 카드). 사람이 [실행]을 눌러야 돌아갑니다.
// - 실행마다 지문(코드 · 데이터 · 조건 · 씨앗 · 환경 · 결과의 SHA-256)을 남깁니다. [다시 실행]은 같은 조건으로 다시 돌려 결과 지문이 같은지 봅니다.
// - 등록된 분석 코드(코드 버전, 예: elisa-fit b361f69)는 게이트웨이가 이미지를 만들 때 계산해 둔 기준 지문과 비교합니다.
// - 결과 기록(result)으로 남기는 것은 데이터 영역을 바꿀 수 있는 사람만 합니다(analysis.save).
import { ApiError, check, uid, stamp, audit } from './domain.mjs';
import { entityKey } from '../shared/schema.mjs';

const LAB = 'demo';
const gatewayUrl = () => String(process.env.ANALYSIS_GATEWAY_URL || '').trim().replace(/\/+$/, '');
export const analysisOn = () => /^https?:\/\//.test(gatewayUrl());
// 사람마다 하루에 돌릴 수 있는 횟수(다시 실행 포함)
export const DAILY_RUNS = 30;
const KEEP = 60, CODE_MAX = 12000, RESULT_MAX = 40000;

// 게이트웨이를 부릅니다. 토큰은 머리말로만 보내고 어디에도 적지 않습니다.
export async function gateway(tool, args = {}, timeoutMs = 120000) {
  check(analysisOn(), '분석 서버가 연결되어 있지 않습니다.', 503);
  const token = process.env.ANALYSIS_GATEWAY_TOKEN || '';
  let res;
  try {
    res = await fetch(gatewayUrl() + '/v1/' + tool, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { 'x-gateway-token': token } : {}) }, body: JSON.stringify(args), signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) { throw new ApiError('분석 실행 환경에 닿지 못했어요' + (e?.name === 'TimeoutError' ? '(시간 초과)' : '') + '. 잠시 뒤 다시 해 주세요.', 502); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError('분석 실행 환경이 받지 않았어요' + (data?.error ? ': ' + String(data.error).slice(0, 160) : '(' + res.status + ')') + '.', 502);
  return data;
}

// 목록과 등록된 코드는 자주 바뀌지 않으므로 10분 동안 기억합니다.
let catalog = { at: 0, value: null };
const codes = new Map();
export async function datasets() {
  if (catalog.value && Date.now() - catalog.at < 600000) return catalog.value;
  catalog = { at: Date.now(), value: await gateway('list_datasets', { lab: LAB }, 20000) };
  return catalog.value;
}
export async function pipelineCode(name) {
  if (!codes.has(name)) codes.set(name, await gateway('pipeline_code', { name }, 20000));
  return codes.get(name);
}
export const forgetCatalog = () => { catalog = { at: 0, value: null }; codes.clear(); };

// 이 사람이 볼 수 있는 데이터만 고릅니다: 게이트웨이의 데이터셋은 앱의 데이터 기록(D-0379 …)에 묶여 있고, 그 기록이 보여야 씁니다.
export function visibleSets(cat, onto) {
  const byName = new Map(onto.entities.filter(e => e.type === 'dataset' && e.status === 'confirmed').map(e => [e.name, e]));
  const res = new Map(onto.entities.filter(e => e.type === 'result' && e.status === 'confirmed').map(e => [e.name, e]));
  return (cat?.datasets || []).filter(d => d.entity && byName.has(d.entity)).map(d => ({
    ...d, record: byName.get(d.entity),
    registered: (cat.pipelines || []).filter(p => p.dataset === d.id).map(p => ({ ...p, resultRecord: res.get(p.result) || null }))
  }));
}

// 실행 카드에서 보낸 것인지 확인합니다: 카드는 이 사람의 대화(어느 방이든)에만 있습니다. 카드의 코드를 그대로 씁니다(화면에서 고친 코드는 받지 않습니다).
export function cardOf(w, chatKey, ref) {
  for (const [key, list] of Object.entries(w.chats || {})) {
    if (key !== chatKey && !key.startsWith(chatKey + '#')) continue;
    const m = list.find(x => x.card?.kind === 'analysis' && x.card.ref === ref);
    if (m) return { card: m.card, room: key };
  }
  return null;
}
export const runsToday = (w, by) => { const day = new Date().toISOString().slice(0, 10); return (w.analyses || []).reduce((n, a) => n + (a.by === by && a.at.slice(0, 10) === day ? 1 : 0) + (a.verifies || []).filter(v => v.by === by && v.at.slice(0, 10) === day).length, 0); };

// 결과는 화면에 보일 만큼만 남깁니다(표 12개, 줄 40개, 그래프 막대 24개).
function tidyResult(r) {
  if (!r || typeof r !== 'object') return { summary: String(r ?? '') };
  const s = v => String(v ?? '').slice(0, 400), cell = v => typeof v === 'number' ? v : s(v).slice(0, 80);
  const tables = Array.isArray(r.tables) ? r.tables.slice(0, 12).filter(t => Array.isArray(t?.columns) && Array.isArray(t?.rows)).map(t => ({ title: s(t.title).slice(0, 80), columns: t.columns.slice(0, 10).map(c => s(c).slice(0, 40)), rows: t.rows.slice(0, 40).map(row => (Array.isArray(row) ? row : [row]).slice(0, 10).map(cell)) })) : [];
  const c = r.chart, nums = a => Array.isArray(a) ? a.slice(0, 24).map(Number) : [];
  const chart = c && c.kind === 'bar' && Array.isArray(c.labels) && Array.isArray(c.values) ? { kind: 'bar', title: s(c.title).slice(0, 80), unit: s(c.unit).slice(0, 20), labels: c.labels.slice(0, 24).map(x => s(x).slice(0, 30)), values: nums(c.values), errors: nums(c.errors), error: s(c.error).slice(0, 20) } : null;
  const stats = r.stats && typeof r.stats === 'object' ? Object.fromEntries(Object.entries(r.stats).slice(0, 12).map(([k, v]) => [s(k).slice(0, 30), cell(v)])) : null;
  // 정해진 모양이 아니면 그대로 보이되 크기를 묶습니다.
  const known = new Set(['title', 'summary', 'tables', 'chart', 'stats']), rest = Object.fromEntries(Object.entries(r).filter(([k]) => !known.has(k)));
  const extra = Object.keys(rest).length ? JSON.stringify(rest).slice(0, 4000) : '';
  return { title: s(r.title).slice(0, 120), summary: s(r.summary), tables, ...(chart ? { chart } : {}), ...(stats ? { stats } : {}), ...(extra ? { extra } : {}) };
}
const short = sha => String(sha || '').slice(0, 8);
// 실행 환경 한 줄: Python 3.11.2 · numpy 1.24.2 · pandas 1.5.3 · scipy 1.10.1 · statsmodels 0.13.5 · Linux x86_64
export const envText = env => ['Python ' + (env?.python || '?'), ...['numpy', 'pandas', 'scipy', 'statsmodels'].filter(k => env?.[k]).map(k => k + ' ' + env[k]), env?.os || ''].filter(Boolean).join(' · ');

// 게이트웨이의 답을 실행 기록으로 바꿉니다.
export function runRecord({ card, out, by, chatKey, sc }) {
  const fp = out.fingerprint || {};
  return {
    id: uid(), at: stamp(), by, chatKey, person: sc.person.id, ref: card.ref, dataset: card.dataset, record: card.record, title: card.title, purpose: card.purpose,
    pipeline: card.pipeline || null, resultRecord: card.resultRecord || null, code: card.code,
    ok: !!out.ok, ...(out.ok ? { result: tidyResult(out.result) } : { error: String(out.blocked ? '출구 검사에서 막혔어요: ' + out.blocked : out.error || '실행하지 못했어요.').slice(0, 400), blocked: !!out.blocked }),
    fingerprint: { code: fp.code || '', data: fp.data || '', params: fp.params || '', seed: fp.seed ?? 0, env: fp.env || '', result: fp.result || '', revision: fp.revision || '', environment: fp.environment || {} },
    isolation: Array.isArray(out.isolation) ? out.isolation.slice(0, 10).map(x => String(x).slice(0, 160)) : [], ms: Number(out.ms) || 0,
    // 등록된 분석 코드면 기준 지문과 같은지(같은 코드 · 같은 데이터 · 같은 결과)
    ...(card.pipeline ? { reference: out.reference ? { result: out.reference.result || '', code: out.reference.code || '', data: out.reference.data || '' } : null, matchesReference: out.reproduced === true } : {}),
    verifies: []
  };
}
export function verifyRecord({ run, out, by }) {
  const got = out.fingerprint?.result || '';
  return { at: stamp(), by, ok: !!out.ok, result: got, reproduced: !!(out.ok && got && got === run.fingerprint.result), ms: Number(out.ms) || 0, revision: out.fingerprint?.revision || '', env: out.fingerprint?.env || '', ...(out.ok ? {} : { error: String(out.blocked || out.error || '').slice(0, 200) }) };
}

// 실행 카드를 만듭니다(Bot의 도구가 부릅니다). 코드와 대상은 카드에 담기고, 실행은 사람이 누를 때 합니다.
export function proposal({ set, purpose, code, pipeline, title }) {
  return { kind: 'analysis', ref: uid(), dataset: set.id, record: set.record.id, recordName: set.record.name, title: String(title || set.title).slice(0, 120), purpose: String(purpose || '').slice(0, 300), code: String(code).slice(0, CODE_MAX), ...(pipeline ? { pipeline: pipeline.name, resultRecord: pipeline.resultRecord?.id || null, resultName: pipeline.result || '', figure: pipeline.figure || '' } : {}) };
}
export const codeTooLong = code => String(code || '').length > CODE_MAX;

// 실행 · 재현 확인 · 결과 남기기. 실행과 재현 확인은 /analysis 길에서 게이트웨이의 답(p.record)을 받아 기록만 합니다(/actions로는 받지 않습니다).
export function analysisAction(w, actor, type, p = {}) {
  w.analyses ||= [];
  if (type === 'analysis.run') {
    const r = p.record; check(r?.id && r.fingerprint, '실행 기록이 올바르지 않습니다.');
    if (JSON.stringify(r.result || {}).length > RESULT_MAX) r.result = { ...r.result, tables: (r.result.tables || []).slice(0, 3), extra: '' };
    w.analyses.unshift(r); if (w.analyses.length > KEEP) w.analyses.length = KEEP;
    audit(w, actor, r.record, '격리 분석 실행', (r.pipeline ? '등록된 코드 ' + r.pipeline : '제안 코드') + ' · ' + (r.ok ? '결과 ' + short(r.fingerprint.result) : '실패') + ' · 코드 ' + short(r.fingerprint.code) + ' · 데이터 ' + short(r.fingerprint.data));
    return r.id;
  }
  const run = w.analyses.find(a => a.id === p.id);
  check(run, '실행 기록을 찾을 수 없습니다.', 404);
  if (type === 'analysis.verify') {
    const v = p.verify; check(v?.at, '재현 확인 기록이 올바르지 않습니다.');
    run.verifies = [v, ...(run.verifies || [])].slice(0, 10);
    audit(w, actor, run.record, '재현 확인', (v.reproduced ? '같음' : '다름') + ' · 결과 ' + short(v.result) + ' (기준 ' + short(run.fingerprint.result) + ')');
    return run.id;
  }
  if (type === 'analysis.save') {
    // 결과를 기록으로 남깁니다. 등록된 코드를 다시 돌린 것이면 그 결과(A-0203 …)에 재현 기록을 붙이고, 새 분석이면 새 결과 기록을 만듭니다.
    check(run.ok, '실패한 실행은 남길 수 없습니다.', 409);
    check(!run.saved, '이미 기록으로 남겼습니다.', 409);
    const o = w.onto, ds = o.entities.find(e => e.id === run.record && e.status === 'confirmed');
    check(ds, '데이터 기록을 찾을 수 없습니다.', 404);
    const day = run.at.slice(0, 10), fp = run.fingerprint, env = fp.environment || {}, last = (run.verifies || [])[0];
    const repro = run.pipeline ? (run.matchesReference ? '등록된 기준과 같음' : '등록된 기준과 다름') : last ? (last.reproduced ? '다시 실행해 같음' : '다시 실행해 다름') : '다시 실행 전';
    const envLine = envText(env);
    const target = run.resultRecord ? o.entities.find(e => e.id === run.resultRecord && e.status === 'confirmed') : null;
    const name = target ? target.name : nextResult(o);
    const lines = [
      (target ? '재현 기록 ' : '분석 결과 ') + name + ': ' + ds.name + '을(를) 격리된 실행 환경에서 분석(' + day + ').',
      '목적: ' + (run.purpose || run.title),
      run.result?.summary ? '요약: ' + run.result.summary : '',
      run.result?.stats ? '통계: ' + Object.entries(run.result.stats).map(([k, v]) => k + ' ' + v).join(', ') : '',
      (run.pipeline ? '코드: 등록된 분석 코드 ' + run.pipeline : '코드: 제안 코드(확인 번호 ' + short(fp.code) + ')') + '. 데이터 확인 번호 ' + short(fp.data) + ', 씨앗 ' + fp.seed + '.',
      '결과 확인 번호 ' + short(fp.result) + ' · 재현: ' + repro + '.',
      '실행 환경: ' + envLine + ' · 실행본 ' + (fp.revision || 'local') + '.'
    ].filter(Boolean);
    const doc = { id: uid(), title: (target ? '재현 기록 · ' : '분석 노트 · ') + name + ' · ' + day, kind: 'analysis', text: lines.join('\n'), synthetic: false, version: 1, createdAt: stamp(), authorId: actor, structured: true };
    o.documents.unshift(doc);
    const src = line => { const start = doc.text.indexOf(line); return { docId: doc.id, quote: line, start, end: start + line.length }; };
    const mark = 'reproduced';
    let res = target;
    if (target) {
      target.history.push({ at: stamp(), by: actor, attrs: target.attrs });
      target.attrs = { ...target.attrs, [mark]: repro + ' · ' + day, fingerprint: short(fp.result) };
      target.sources.push(src(lines[0]));
    } else {
      res = { id: uid(), type: 'result', name, key: entityKey('result', name), attrs: { [mark]: repro + ' · ' + day, fingerprint: short(fp.result) }, status: 'confirmed', sources: [src(lines[0])], createdAt: stamp(), createdBy: actor, confirmedBy: actor, history: [] };
      o.entities.push(res);
      const rel = (t, from, to, line) => o.relations.push({ id: uid(), type: t, from, to, status: 'confirmed', sources: [src(line)], createdAt: stamp(), createdBy: actor, confirmedBy: actor });
      rel('analyzed_into', ds.id, res.id, lines[0]);
      // 제안 코드는 그 지문을 코드 버전으로 남겨, 결과가 어떤 코드로 나왔는지 이어 둡니다.
      const codeName = '격리 분석 ' + short(fp.code), codeLine = lines.find(l => l.startsWith('코드:'));
      let cv = o.entities.find(e => e.type === 'code_version' && e.name === codeName && e.status === 'confirmed');
      if (!cv) { cv = { id: uid(), type: 'code_version', name: codeName, key: entityKey('code_version', codeName), attrs: { commit: short(fp.code) }, status: 'confirmed', sources: [src(codeLine)], createdAt: stamp(), createdBy: actor, confirmedBy: actor, history: [] }; o.entities.push(cv); }
      rel('reproduced_by', res.id, cv.id, codeLine);
    }
    run.saved = res.id;
    audit(w, actor, res.id, target ? '재현 기록 남김' : '분석 결과 기록', name + ' · ' + repro + ' · 결과 ' + short(fp.result));
    return res.id;
  }
  check(false, '지원하지 않는 작업입니다.');
}
// 다음 결과 번호(A-0697 …)
function nextResult(o) {
  const n = o.entities.filter(e => e.type === 'result').map(e => Number(e.name.match(/^A-(\d+)$/)?.[1] || 0)).reduce((a, b) => Math.max(a, b), 0);
  return 'A-' + String(n + 1).padStart(4, '0');
}

// 실행 뒤 Bot이 하는 말입니다. 수치는 분석 코드가 만든 요약을 카드가 그대로 보여 주고, 여기서는 해석하지 않습니다.
const secs = ms => (Math.round(ms / 100) / 10) + '초';
export function runText(r) {
  if (!r.ok) return (r.blocked ? '결과를 돌려받지 않았어요. ' : '실행하지 못했어요. ') + r.error + (r.blocked ? ' 원자료가 바깥으로 나가지 않게 막은 거예요.' : '');
  const head = (r.pipeline ? '등록된 분석 코드 ' + r.pipeline + '를 격리된 실행 환경에서 다시 돌렸어요' : '격리된 실행 환경에서 돌렸어요') + '(' + secs(r.ms) + '). 원자료는 나오지 않고 집계만 돌아왔어요.';
  if (!r.pipeline) return head + ' 같은 결과가 다시 나오는지 보려면 [다시 실행해 재현 확인]을 눌러 주세요.';
  return head + (r.matchesReference ? ' 등록할 때 계산해 둔 기준 결과와 확인 번호가 같아요(재현됨).' : r.reference ? ' 기준 결과와 확인 번호가 달라요. 코드나 데이터가 바뀌었는지 확인이 필요해요.' : ' 이 코드는 기준 결과가 등록돼 있지 않아요.');
}
export function verifyText(v, run) {
  if (!v.ok) return '다시 실행하지 못했어요. ' + (v.error || '');
  return v.reproduced
    ? '같은 코드 · 데이터 · 조건으로 다시 돌려 결과 확인 번호가 같았어요(재현됨 · ' + short(v.result) + ' · ' + secs(v.ms) + ').'
    : '다시 돌렸더니 결과 확인 번호가 달라요(처음 ' + short(run.fingerprint.result) + ' · 이번 ' + short(v.result) + '). 난수나 실행 순서에 따라 달라지는 부분이 있는지 봐야 해요.';
}

// 분석을 해 달라는 말입니다(검정 · 통계 · 재현 · 다시 돌리기). 이런 말은 정해진 계산 대신 Bot이 분석 도구로 받습니다.
export const ASKS_ANALYSIS = /(통계|검정|유의(성|한|하|미)|p\s*값|p-?value|t-?test|anova|분산\s*분석|회귀|상관\s*(분석|관계)|재현(성|\s*확인|되는지|돼|해\s*봐|할\s*수)|다시\s*(돌려|실행|분석)|재실행|재분석해|원자료.{0,12}(분석|돌려)|분석(해\s*(줘|봐|주)|\s*돌려|\s*실행|\s*코드)|돌려\s*(봐|줘|볼래|보자))/i;

// 화면에 보내는 실행 기록입니다: 그 사람(고른 구성원)이 한 것 가운데 그 데이터를 지금도 볼 수 있는 것만.
export const analysesView = (w, sc) => (w.analyses || []).filter(a => a.chatKey === sc.chatKey && sc.visible.has(a.record)).slice(0, 20).map(({ chatKey, ...a }) => a);
