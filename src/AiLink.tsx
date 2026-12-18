// 설정 > AI 연결(0.21.0). Bot의 답 글을 무엇으로 쓸지 고릅니다: Labbing 기본(서버의 API) · 내 Claude Code 구독 · 내 Codex 구독.
// 내 구독은 내 컴퓨터에서 연결 프로그램(/labbing-bridge.mjs)을 켜 둔 동안 씁니다. 그 프로그램이 서버에 먼저 연결해 할 일을 받아 가고,
// 내 컴퓨터의 공식 도구(claude · codex)가 자기 로그인으로 모델을 부릅니다. 로그인 정보는 서버로 오지 않습니다(server/bridge.mjs).
// 판정 모델(Jev)은 어느 쪽이든 서버가 부릅니다. 화면의 상태는 모두 서버의 /api/bridge 그대로입니다.
import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from './bots/icons';
import './bots/bots.css';

type Tool = { installed: boolean; loggedIn: boolean; version: string; plan: string };
type Provider = 'api' | 'claude' | 'codex';
export type BridgeState = { paired: boolean; code?: string; online: boolean; provider: Provider; status?: { claude: Tool; codex: Tool } | null; version?: string; old?: boolean; used?: number; ready: boolean };
type Health = { model: string; base?: string; ai: boolean; jev: boolean; judge: string; aiLeft?: number; aiCap?: number };

async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try { res = await fetch('/api' + path, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('서버에 연결하지 못했습니다.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.');
  return data as T;
}
const NAME: Record<Provider, string> = { api: 'Labbing 기본(API)', claude: '내 Claude Code 구독', codex: '내 Codex 구독' };
const TOOL: Record<'claude' | 'codex', { label: string; cmd: string; login: string }> = { claude: { label: 'Claude Code', cmd: 'claude', login: '터미널에서 claude를 실행해 로그인해 주세요' }, codex: { label: 'Codex', cmd: 'codex', login: '터미널에서 codex login을 실행해 주세요' } };

// 그 컴퓨터의 도구 하나가 어떤 상태인지: 글자와 좋음 · 나쁨 · 모름
function toolState(st: BridgeState, k: 'claude' | 'codex'): { text: string; tone: 'ok' | 'bad' | 'idle' } {
  const t = st.status?.[k];
  if (!st.paired) return { text: TOOL[k].label + '에 로그인한 내 컴퓨터에서 연결 프로그램을 켜면 써요', tone: 'idle' };
  if (!st.online || !t) return { text: '연결 프로그램이 꺼져 있어요', tone: 'idle' };
  if (!t.installed) return { text: '그 컴퓨터에 ' + TOOL[k].label + '(' + TOOL[k].cmd + ')가 없어요', tone: 'bad' };
  if (!t.loggedIn) return { text: '로그인이 필요해요 · ' + TOOL[k].login, tone: 'bad' };
  return { text: ['준비됨', t.plan ? t.plan + ' 로그인' : '로그인됨', t.version ? '버전 ' + t.version : ''].filter(Boolean).join(' · '), tone: 'ok' };
}

export function SettingsView({ toast }: { toast: (t: string) => void }) {
  const [st, setSt] = useState<BridgeState | null>(null), [health, setHealth] = useState<Health | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [copied, setCopied] = useState('');
  const seen = useRef('');
  // 상태가 바뀌면 위쪽 바의 엔진 점과 Bot 설정의 모델 이름도 다시 읽게 알립니다.
  const put = (next: BridgeState) => { setSt(next); const key = next.provider + ':' + next.ready; if (seen.current && seen.current !== key) window.dispatchEvent(new Event('labbing:engine')); seen.current = key; };
  const load = () => call<BridgeState>('GET', '/bridge').then(s => { put(s); setErr(''); }).catch(e => setErr((e as Error).message));
  useEffect(() => { load(); call<Health>('GET', '/health').then(setHealth).catch(() => {}); }, []);
  // 연결 코드를 받은 뒤에는 몇 초마다 상태를 다시 봅니다(연결 프로그램이 붙었는지 · 로그인됐는지 · 몇 번 썼는지).
  useEffect(() => { if (!st?.paired) return; const t = setInterval(() => { if (!document.hidden) load(); }, 3000); return () => clearInterval(t); }, [st?.paired]);
  useEffect(() => { if (!st) return; call<Health>('GET', '/health').then(setHealth).catch(() => {}); }, [st?.ready, st?.provider]);
  const run = async (f: () => Promise<BridgeState>, done?: string) => { if (busy) return; setBusy(true); setErr(''); try { put(await f()); if (done) toast(done); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  // 구독을 고르면 연결 코드가 없을 때 먼저 만듭니다.
  const pick = (p: Provider) => run(async () => { if (p !== 'api' && !st?.paired) await call<BridgeState>('POST', '/bridge/pair', {}); return call<BridgeState>('PUT', '/bridge/provider', { provider: p }); });
  const copy = async (key: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(c => c === key ? '' : c), 1600); } catch { toast('복사하지 못했어요. 글자를 직접 골라 복사해 주세요.'); } };
  if (!st) return <section className="bx bots bset ai"><h1 className="set-title">설정</h1>{err ? <div className="bx-note bad">{err}</div> : <div className="bx-skel" />}</section>;

  const origin = location.origin, code = st.code || '', one = 'curl -fsSLO ' + origin + '/labbing-bridge.mjs && node labbing-bridge.mjs ' + origin + ' ' + code, two = 'node labbing-bridge.mjs ' + origin + ' ' + code;
  const base = health?.base || '생성 모델(Claude API)', left = health?.aiLeft !== undefined ? ' · 오늘 남은 ' + health.aiLeft.toLocaleString() + '회를 모두와 함께 써요' : '';
  const chosen = st.provider, writer = st.ready ? (chosen === 'codex' ? 'Codex(내 구독)' : 'Claude Code(내 구독)') : base;
  const items: { v: Provider; d: string; tone: 'ok' | 'bad' | 'idle' }[] = [
    { v: 'api', d: base + ' · 서버의 API 키로 써요' + left, tone: 'idle' },
    { v: 'claude', ...(() => { const s = toolState(st, 'claude'); return { d: s.text, tone: s.tone }; })() },
    { v: 'codex', ...(() => { const s = toolState(st, 'codex'); return { d: s.text, tone: s.tone }; })() }
  ];
  const rows: [string, string, 'ok' | 'bad' | 'idle'][] = [
    // 예전 프로그램(1.0.0)은 일을 받았다고 알리지 않아, 꺼졌을 때 서버가 늦게 알아챕니다. 새로 받으라고 알립니다.
    ['연결 프로그램', st.online ? '연결됨' + (st.version ? ' · ' + st.version : '') + (st.old ? ' · 예전 프로그램이에요. 위 명령으로 새로 받아 주세요' : '') : '꺼짐', st.online ? (st.old ? 'bad' : 'ok') : 'idle'],
    ...(['claude', 'codex'] as const).map(k => { const s = toolState(st, k); return [TOOL[k].label, s.text, s.tone] as [string, string, 'ok' | 'bad' | 'idle']; }),
    ['이번 연결로 쓴 답', (st.used || 0).toLocaleString() + '번', 'idle']
  ];
  return (
    <section className="bx bots bset ai">
      <h1 className="set-title">설정</h1>
      <h2 id="ai-link">AI 연결</h2>
      <p className="set-lede">Bot의 답 글을 무엇으로 쓸지 골라요. 내 구독을 고르면, 연결 프로그램을 켜 둔 내 컴퓨터의 Claude Code나 Codex가 내 구독으로 글을 써요. 말뜻을 고르고 읽은 것을 확인하는 판정 모델은 어느 쪽이든 Labbing 서버가 맡아요.</p>
      {err && <div className="bx-note bad" role="alert">{err}</div>}
      <div className="set-choice" role="radiogroup" aria-label="답 글을 쓰는 모델">
        {items.map(x => (
          <button key={x.v} type="button" role="radio" aria-checked={chosen === x.v} className={chosen === x.v ? 'on' : ''} disabled={busy} onClick={() => { if (chosen !== x.v) pick(x.v); }}>
            <span><b>{NAME[x.v]}</b><small className={'ai-tone ' + x.tone}>{x.d}</small></span>{chosen === x.v && <Check />}
          </button>
        ))}
      </div>
      <p className="ai-now" role="status"><i className={'ai-dot ' + (st.ready ? 'ok' : 'idle')} aria-hidden="true" /><span>지금 답을 쓰는 모델: <b>{writer}</b>{!st.ready && chosen !== 'api' ? ' · 연결 프로그램이 준비되면 ' + NAME[chosen] + '으로 바뀌어요' : ''}</span></p>

      {st.paired && <>
        <h2>내 컴퓨터에서 연결하기</h2>
        <ol className="ai-steps">
          <li><b>1</b><div><p>Claude Code(<code>claude</code>)나 Codex(<code>codex</code>)에 로그인되어 있고 Node 20 이상이 있는 컴퓨터에서 터미널을 열어요.</p></div></li>
          <li><b>2</b><div><p>아래 명령을 붙여 넣어 실행해요. 연결 프로그램을 받아 바로 켜요.</p>
            <div className="ai-cmd"><code>{one}</code><button type="button" className="btn sm" onClick={() => copy('one', one)}>{copied === 'one' ? <><Check />복사됨</> : <><Copy />복사</>}</button></div>
            <p className="ai-alt">파일로 받으려면 <a href="/labbing-bridge.mjs" download="labbing-bridge.mjs">labbing-bridge.mjs 받기</a>를 누르고, 받은 폴더에서 <button type="button" className="link-btn" onClick={() => copy('two', two)}>{copied === 'two' ? '복사됨' : '실행 명령 복사'}</button>를 붙여 넣어요. 연결 코드는 <code className="ai-code">{code}</code>예요.</p></div></li>
          <li><b>3</b><div><p>터미널을 켜 둔 동안 연결돼요. 끄려면 그 터미널에서 Ctrl+C를 눌러요.</p></div></li>
        </ol>
        <div className="set-group" aria-live="polite">
          {rows.map(([label, text, tone]) => <div key={label} className="set-row fixed ai-row"><span>{label}</span><em className={'ai-tone ' + tone}><i className={'ai-dot ' + tone} aria-hidden="true" />{text}</em></div>)}
        </div>
        <div className="inline">
          <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => call<BridgeState>('POST', '/bridge/pair', {}), '새 연결 코드를 만들었어요. 앞의 코드는 이제 쓸 수 없어요.')}>새 코드 받기</button>
          <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => call<BridgeState>('DELETE', '/bridge/pair'), '연결을 끊었어요. Labbing 기본(API)으로 돌아가요.')}>연결 끊기</button>
        </div>
      </>}

      <ul className="ai-notes">
        <li>로그인 정보는 Labbing 서버로 오지 않아요. 내 컴퓨터의 공식 도구(claude · codex)가 자기 로그인으로 모델을 부르고, 연결 프로그램은 서버가 맡긴 글(Bot의 지침 · 대화 · 찾은 기록)과 그 답만 주고받아요.</li>
        <li>터미널에 API 키(ANTHROPIC_API_KEY 등)가 잡혀 있어도 연결 프로그램은 그 키를 도구에 넘기지 않아요. API 요금이 아니라 구독 로그인으로 쓰기 위해서예요. 아래 상태에 ‘구독 로그인’이 아니라 ‘API 키 로그인’이라고 나오면 그 도구는 API 키로 로그인된 거예요.</li>
        <li>연결 프로그램은 빈 임시 폴더에서 파일 · 명령 도구를 끈 채로 답만 쓰게 해요. 내 컴퓨터로 들어오는 문을 열지 않아요.</li>
        <li>연결 프로그램이 꺼지거나 답하지 못하면 그 차례는 Labbing 기본(API)이 이어서 쓰고, 답 아래에 이유를 한 줄 남겨요. 그림 · 도면 읽기는 늘 기본(API)이 맡아요.</li>
        <li>내 구독으로 쓴 답은 서버의 하루 AI 횟수에서 빼지 않아요. 대신 내 구독의 사용 한도를 써요. 명령줄 도구를 한 번씩 실행하므로 기본보다 답이 느릴 수 있어요.</li>
        <li>연결 코드는 비밀번호처럼 다뤄 주세요. 새 코드를 받거나 연결을 끊으면 앞의 코드는 쓸 수 없고, 서버가 다시 시작되면 새 코드를 받아야 해요.</li>
      </ul>
    </section>
  );
}
