#!/usr/bin/env node
// Labbing 구독 연결(labbing-bridge) 1.1.2
// 내 컴퓨터에서 내 Claude Code · Codex 구독으로 Labbing의 답을 씁니다. API 키를 쓰지 않습니다.
//
//   node labbing-bridge.mjs <사이트 주소> <연결 코드>
//   예) node labbing-bridge.mjs https://demo.labbing.app ABCD-EFGH-JKLM
//
// 하는 일
// - 이 프로그램이 Labbing 서버에 먼저 연결해(바깥으로 나가는 요청만) 할 일을 기다립니다. 내 컴퓨터로 들어오는 문을 열지 않습니다.
// - 할 일이 오면 이 컴퓨터에 설치된 공식 명령줄 도구를 그대로 실행합니다: `claude -p`(Claude Code) 또는 `codex exec`(Codex).
//   로그인은 그 도구가 이미 가진 것을 씁니다. 이 프로그램은 로그인 정보(토큰)를 읽지도 보내지도 않습니다.
// - 도구는 빈 임시 폴더에서, 파일 · 명령 도구를 끈 채로(Claude) 또는 읽기 전용으로(Codex) 실행합니다. 받은 글에 답만 씁니다.
// - 연결 코드는 화면의 설정 > AI 연결에서 받습니다. 그 화면에서 연결을 끊으면 이 프로그램도 멈춥니다.
//
// 필요한 것: Node 20 이상, 그리고 `claude`(로그인됨) 또는 `codex`(로그인됨).
// - 터미널에 API 키(ANTHROPIC_API_KEY · OPENAI_API_KEY 등)가 잡혀 있어도 도구에 넘기지 않습니다. 그래야 API 요금이 아니라 구독 로그인으로 답을 씁니다(1.1.2).
//   API 키로 쓰려는 것이면 LABBING_BRIDGE_KEEP_KEYS=1 을 주십시오.
// 환경 변수(선택): LABBING_CLAUDE_MODEL(기본 sonnet) · LABBING_CODEX_MODEL(기본: Codex 설정의 모델) · LABBING_BRIDGE_TIMEOUT(초, 기본 150)
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const VERSION = '1.1.2';
const TIMEOUT = Number(process.env.LABBING_BRIDGE_TIMEOUT || 150) * 1000;
// 도구에 넘길 환경: API 키와 토큰을 뺍니다. 키가 있으면 도구가 구독 로그인 대신 그 키로(API 요금으로) 부르기 때문입니다.
export const KEY_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
export const toolEnv = (env = process.env) => { if (env.LABBING_BRIDGE_KEEP_KEYS === '1') return env; const e = { ...env }; for (const k of KEY_VARS) delete e[k]; return e; };
const ACT_SCHEMA = { type: 'object', additionalProperties: false, required: ['answer', 'tool_calls'], properties: {
  answer: { type: ['string', 'null'] },
  tool_calls: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'input_json'], properties: { name: { type: 'string' }, input_json: { type: 'string' } } } } } };

// 명령을 실행하고 표준 출력 · 오류와 끝난 값을 돌려줍니다. 시간이 넘으면 멈춥니다.
export function run(cmd, args, { input = '', cwd, timeoutMs = TIMEOUT } = {}) {
  return new Promise(resolve => {
    let out = '', err = '', done = false;
    const end = r => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    let child;
    try { child = spawn(cmd, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: toolEnv() }); }
    catch (e) { return end({ code: -1, out, err: String(e.message || e), missing: true }); }
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* 이미 끝남 */ } end({ code: -1, out, err, timedOut: true }); }, timeoutMs);
    child.on('error', e => end({ code: -1, out, err: String(e.message || e), missing: e.code === 'ENOENT' }));
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; });
    child.on('close', code => end({ code, out, err }));
    child.stdin.on('error', () => { /* 도구가 먼저 닫음 */ });
    child.stdin.end(input);
  });
}

// ── 요청(Anthropic Messages 모양)을 한 번의 글로 옮깁니다 ──
const textOf = c => typeof c === 'string' ? c : (c || []).map(b => b.type === 'text' ? b.text
  : b.type === 'tool_use' ? '(도구 호출 ' + b.id + ') ' + b.name + ' ' + JSON.stringify(b.input)
  : b.type === 'tool_result' ? '[tool_result ' + b.tool_use_id + (b.is_error ? ' error' : '') + ']\n' + (typeof b.content === 'string' ? b.content : JSON.stringify(b.content))
  : '').filter(Boolean).join('\n');
const systemOf = s => typeof s === 'string' ? s : (s || []).map(b => b.text || '').join('\n');
export function promptOf(req) {
  const tools = req.toolChoice?.type === 'none' ? [] : req.tools || [];
  let system = systemOf(req.system);
  if (req.schema) system += '\n\n# 답하는 모양\n정해진 JSON 모양 하나로만 답하십시오. 다른 글을 붙이지 마십시오.';
  else system += '\n\n# 이 대화에서 답하는 방법(전달 규약)\n- 이 대화에서는 도구를 직접 부를 수 없습니다. JSON 객체 하나로만 답하십시오.\n'
    + (tools.length ? '- 도구를 쓰려면: {"answer": null, "tool_calls": [{"name": "<도구 이름>", "input_json": "<입력을 JSON으로 적은 문자열>"}]} — 여러 개를 한 번에 불러도 됩니다. 결과는 다음 차례에 [tool_result …]로 옵니다.\n- 사람에게 답하려면: {"answer": "<답>", "tool_calls": []}\n- 둘을 함께 쓰지 마십시오. 아래에 있는 도구만, 입력 모양에 맞게 쓰십시오. 앞선 대화의 "(도구 호출 …)" 줄은 기록일 뿐이니 따라 쓰지 마십시오.\n## 도구\n' + tools.map(t => '### ' + t.name + '\n' + (t.description || '') + '\n입력 모양: ' + JSON.stringify(t.input_schema)).join('\n\n')
      : '- 사람에게 답하십시오: {"answer": "<답>", "tool_calls": []}');
  system += '\n- 이 컴퓨터의 파일을 읽거나 명령을 실행하지 마십시오. 받은 글만 보고 답하십시오.';
  const talk = (req.messages || []).map(m => '[' + (m.role === 'assistant' ? 'assistant' : 'user') + ']\n' + textOf(m.content)).join('\n\n');
  return { system, user: talk + '\n\n[assistant]\n(이 차례의 JSON 객체 하나만 쓰십시오.)', schema: req.schema || ACT_SCHEMA, structured: !!req.schema, tools };
}
// 도구가 낸 JSON을 Anthropic Messages의 답 모양으로 바꿉니다.
export function responseOf(obj, p, meta = {}) {
  const usage = { input_tokens: meta.input || 0, output_tokens: meta.output || 0 }, base = { role: 'assistant', model: meta.model || '', usage };
  if (p.structured) return { ...base, content: [{ type: 'text', text: JSON.stringify(obj) }], stop_reason: 'end_turn' };
  const names = new Set(p.tools.map(t => t.name));
  const calls = (Array.isArray(obj?.tool_calls) ? obj.tool_calls : []).filter(c => names.has(c?.name)).slice(0, 8).map((c, i) => {
    let input = {}; try { const v = JSON.parse(c.input_json || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) input = v; } catch { /* 빈 입력으로 부릅니다(도구가 무엇이 빠졌는지 알려 줍니다) */ }
    return { type: 'tool_use', id: 'toolu_b' + Date.now().toString(36) + i, name: c.name, input };
  });
  if (calls.length) return { ...base, content: calls, stop_reason: 'tool_use' };
  return { ...base, content: [{ type: 'text', text: String(obj?.answer ?? '').trim() }], stop_reason: 'end_turn' };
}
const parseJson = text => { try { return JSON.parse(text); } catch { const m = String(text).match(/\{[\s\S]*\}/); if (m) { try { return JSON.parse(m[0]); } catch { /* 아래로 */ } } return null; } };

async function inTemp(fn) { const dir = await mkdtemp(path.join(os.tmpdir(), 'labbing-bridge-')); try { return await fn(dir); } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); } }

// ── Claude Code: claude -p (도구 없음 · 세션 저장 없음 · 내 설정과 훅을 읽지 않음) ──
export async function viaClaude(req, exec = run) {
  const p = promptOf(req);
  return inTemp(async dir => {
    const sys = path.join(dir, 'system.txt'); await writeFile(sys, p.system);
    const r = await exec('claude', ['-p', '--system-prompt-file', sys, '--tools', '', '--strict-mcp-config', '--setting-sources', 'project,local', '--disable-slash-commands', '--no-session-persistence',
      '--output-format', 'json', '--json-schema', JSON.stringify(p.schema), '--model', process.env.LABBING_CLAUDE_MODEL || 'sonnet'], { input: p.user, cwd: dir });
    if (r.missing) throw new Error('이 컴퓨터에 Claude Code(claude)가 없습니다.');
    if (r.timedOut) throw new Error('Claude Code가 제한 시간 안에 답하지 않았습니다.');
    const data = parseJson(r.out), list = Array.isArray(data) ? data : data ? [data] : [], res = list.findLast?.(x => x?.type === 'result') || list.at(-1);
    if (!res) throw new Error('Claude Code의 답을 읽지 못했습니다' + (r.err ? ': ' + r.err.trim().split('\n').at(-1).slice(0, 200) : '.'));
    if (res.is_error || (res.subtype && res.subtype !== 'success')) throw new Error(/login|auth|credential|401/i.test(String(res.result || '') + r.err) ? 'Claude Code에 로그인되어 있지 않습니다. 터미널에서 claude 를 실행해 로그인해 주세요.' : /limit|quota|usage/i.test(String(res.result || '')) ? '구독 사용 한도에 닿았습니다: ' + String(res.result).slice(0, 160) : 'Claude Code가 답하지 못했습니다: ' + String(res.result || res.subtype || (res.errors || []).join(' ')).slice(0, 200));
    const obj = res.structured_output ?? parseJson(res.result);
    if (!obj) throw new Error('Claude Code가 정해진 모양으로 답하지 않았습니다.');
    const u = res.usage || {}, model = Object.keys(res.modelUsage || {}).find(k => !/haiku/.test(k)) || Object.keys(res.modelUsage || {})[0] || 'claude';
    return responseOf(obj, p, { input: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), output: u.output_tokens || 0, model });
  });
}
// ── Codex: codex exec (읽기 전용 · 세션 저장 없음 · 내 설정과 훅을 읽지 않음) ──
// Codex의 정해진 모양은 모든 키가 필수여야 합니다. 그렇지 않은 모양은 글로 알려 주고 받은 답을 읽습니다.
const strictOk = n => !n || typeof n !== 'object' ? true : Array.isArray(n) ? n.every(strictOk) : (n.type !== 'object' || (n.additionalProperties === false && Object.keys(n.properties || {}).every(k => (n.required || []).includes(k)))) && Object.values(n).every(strictOk);
export async function viaCodex(req, exec = run) {
  const p = promptOf(req), strict = strictOk(p.schema);
  return inTemp(async dir => {
    const schema = path.join(dir, 'schema.json'), last = path.join(dir, 'last.txt'); await writeFile(schema, JSON.stringify(p.schema));
    const input = '# 지침\n' + p.system + (strict ? '' : '\n\n# JSON 모양\n' + JSON.stringify(p.schema)) + '\n\n# 대화\n' + p.user;
    const model = process.env.LABBING_CODEX_MODEL;
    const r = await exec('codex', ['exec', '--ignore-user-config', '--skip-git-repo-check', '--sandbox', 'read-only', '--ephemeral', ...(strict ? ['--output-schema', schema] : []), '-o', last, ...(model ? ['-m', model] : []), '-'], { input, cwd: dir });
    if (r.missing) throw new Error('이 컴퓨터에 Codex(codex)가 없습니다.');
    if (r.timedOut) throw new Error('Codex가 제한 시간 안에 답하지 않았습니다.');
    const text = await readFile(last, 'utf8').catch(() => ''), obj = parseJson(text);
    if (!obj) throw new Error(/not logged in|login|401|unauthorized/i.test(r.err) ? 'Codex에 로그인되어 있지 않습니다. 터미널에서 codex login 을 실행해 주세요.' : /usage limit|rate limit|quota/i.test(r.err) ? '구독 사용 한도에 닿았습니다.' : 'Codex가 답하지 못했습니다' + (r.err ? ': ' + r.err.trim().split('\n').filter(l => /error/i.test(l)).at(-1)?.slice(0, 200) : '.'));
    const tokens = Number((r.err.match(/tokens used\s*\n\s*([\d,]+)/) || [])[1]?.replace(/,/g, '') || 0);
    return responseOf(obj, p, { input: tokens, output: 0, model: (r.err.match(/^model:\s*(\S+)/m) || [])[1] || 'codex' });
  });
}
export const complete = (provider, req, exec) => provider === 'codex' ? viaCodex(req, exec) : viaClaude(req, exec);

// ── 이 컴퓨터의 도구 상태(설치 · 로그인) ──
export async function toolStatus(exec = run) {
  const [cv, ca, xv, xs] = await Promise.all([exec('claude', ['--version'], { timeoutMs: 15000 }), exec('claude', ['auth', 'status'], { timeoutMs: 15000 }), exec('codex', ['--version'], { timeoutMs: 15000 }), exec('codex', ['login', 'status'], { timeoutMs: 15000 })]);
  const auth = parseJson(ca.out) || {};
  // 계정 이름 · 메일은 보내지 않습니다. 로그인 여부와 방식만 보냅니다.
  return {
    claude: { installed: cv.code === 0, version: cv.code === 0 ? cv.out.trim().split(/\s/)[0] : '', loggedIn: ca.code === 0 && auth.loggedIn !== false, plan: auth.authMethod === 'claude.ai' ? '구독' : auth.authMethod ? 'API 키' : '' },
    codex: { installed: xv.code === 0, version: xv.code === 0 ? xv.out.trim().split(/\s/).at(-1) : '', loggedIn: xs.code === 0, plan: /chatgpt/i.test(xs.out + xs.err) ? '구독' : /api key/i.test(xs.out + xs.err) ? 'API 키' : '' }
  };
}

// ── 서버에 연결해 할 일을 기다립니다 ──
export async function serve(site, code, { log = console.log, fetchFn = fetch, exec, once = false } = {}) {
  const base = site.replace(/\/+$/, ''), head = { authorization: 'Bearer ' + code, 'content-type': 'application/json' };
  let status = await toolStatus(exec), checked = Date.now(), fails = 0;
  log('Labbing 구독 연결 ' + VERSION + ' → ' + base);
  log('  Claude Code: ' + (status.claude.installed ? (status.claude.loggedIn ? '준비됨(' + (status.claude.plan || '로그인됨') + ')' : '로그인 필요 — 터미널에서 claude 실행') : '없음'));
  log('  Codex:       ' + (status.codex.installed ? (status.codex.loggedIn ? '준비됨(' + (status.codex.plan || '로그인됨') + ')' : '로그인 필요 — codex login') : '없음'));
  log('연결을 기다립니다. 멈추려면 Ctrl+C.');
  for (;;) {
    if (Date.now() - checked > 10 * 60000) { status = await toolStatus(exec); checked = Date.now(); }
    let res;
    try { res = await fetchFn(base + '/api/bridge/poll', { method: 'POST', headers: head, body: JSON.stringify({ v: VERSION, status }), signal: AbortSignal.timeout(40000) }); }
    catch { if (once) return 'offline'; fails++; await new Promise(r => setTimeout(r, Math.min(30000, 2000 * fails))); continue; }
    if (res.status === 401 || res.status === 404) { log('연결 코드가 맞지 않거나 연결이 끊겼습니다. 화면의 설정 > AI 연결에서 새 코드를 받아 다시 실행해 주세요.'); return 'unpaired'; }
    if (!res.ok) { if (once) return 'error'; fails++; await new Promise(r => setTimeout(r, Math.min(30000, 2000 * fails))); continue; }
    fails = 0;
    const { job } = await res.json().catch(() => ({}));
    if (job) {
      // 받았다고 먼저 알립니다. 이 신호가 없으면 서버는 이 프로그램이 꺼진 것으로 보고 기다리지 않습니다(1.1.0).
      fetchFn(base + '/api/bridge/ack', { method: 'POST', headers: head, body: JSON.stringify({ id: job.id }), signal: AbortSignal.timeout(8000) }).catch(() => {});
      const started = Date.now(); let body;
      try { const response = await complete(job.provider, job.request, exec); body = { id: job.id, ok: true, response }; log('  답함 · ' + (job.provider === 'codex' ? 'Codex' : 'Claude Code') + ' · ' + ((Date.now() - started) / 1000).toFixed(1) + '초' + (response.stop_reason === 'tool_use' ? ' · 도구 ' + response.content.length + '개 요청' : '')); }
      catch (e) { body = { id: job.id, ok: false, error: String(e.message || e).slice(0, 300) }; log('  실패 · ' + body.error); }
      await fetchFn(base + '/api/bridge/done', { method: 'POST', headers: head, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => {});
    }
    if (once) return job ? 'done' : 'idle';
  }
}

// 바로 실행했을 때만 돕니다. 바로가기(심볼릭 링크)가 낀 경로로 실행해도 알아보도록 실제 경로로 견줍니다(1.1.1: macOS 의 /tmp 등에서 아무 말 없이 끝나던 것).
const direct = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } })();
if (direct) {
  const [site, code] = process.argv.slice(2);
  if (!site || !code || !/^https?:\/\//.test(site)) { console.log('사용법: node labbing-bridge.mjs <사이트 주소> <연결 코드>\n예)    node labbing-bridge.mjs https://demo.labbing.app ABCD-EFGH-JKLM\n연결 코드는 화면의 설정 > AI 연결에서 받습니다.'); process.exit(1); }
  serve(site, code).then(r => process.exit(r === 'unpaired' ? 2 : 0));
}
