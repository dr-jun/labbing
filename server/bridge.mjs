// 구독 연결(0.21.0): API 키 대신, 그 사람의 컴퓨터에 설치된 Claude Code · Codex(구독 로그인)로 글을 씁니다.
// - 그 사람이 자기 컴퓨터에서 연결 프로그램(public/labbing-bridge.mjs)을 실행하면, 그 프로그램이 서버에 먼저 연결해 할 일을 기다립니다(바깥으로 나가는 요청만).
// - 서버는 모델에 보낼 요청을 그 프로그램에 맡기고 답을 받습니다. 로그인 정보는 서버에 오지 않습니다(공식 명령줄 도구가 자기 로그인으로 부릅니다).
// - 판정(Jev)은 지금처럼 서버의 API로 부릅니다.
// - 연결은 계정마다 하나이고 메모리에만 둡니다(서버가 다시 뜨면 화면에서 새 코드를 받습니다).
import { randomBytes } from 'node:crypto';
import { ApiError, check } from './domain.mjs';

export const PROVIDERS = { api: 'Labbing 기본(API)', claude: '내 Claude Code 구독', codex: '내 Codex 구독' };
// 꺼졌는지 아는 법(연결 프로그램 1.1.0부터, ontology.labbing.app과 같은 규약):
// - 프로그램은 일을 받으면 곧바로 받았다고 알립니다(POST /api/bridge/ack {id}). ACK_MS 안에 소식이 없으면 그 일을 실패시키고 연결을 꺼진 것으로 둡니다.
//   (앞단을 거치면 프로그램이 꺼져도 기다리던 요청이 한동안 살아 있는 것처럼 보여, 죽은 요청에 일을 넘기고 오래 기다린 적이 있습니다.)
// - 기다리는 요청도 하고 있는 일도 없는데 PICK_MS 안에 일을 넘기지 못해도 같은 식으로 빨리 실패시킵니다.
// - 켜져 있음: 마지막으로 물은 지 ONLINE_MS 안이거나, 받았다고 알린 일을 하고 있을 때.
// 실패는 503으로 알리고, 부르는 쪽(server/models.mjs)이 그 차례를 Labbing 기본(API)으로 이어 씁니다.
const ONLINE_MS = 40000, POLL_MS = 25000, PICK_MS = 6000, ACK_MS = 8000, ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', GONE = '연결 프로그램이 응답하지 않습니다(꺼진 것 같습니다).';
const newCode = () => { const b = randomBytes(12); return [0, 4, 8].map(i => [...b.subarray(i, i + 4)].map(x => ALPHA[x % ALPHA.length]).join('')).join('-'); };
const cleanStatus = s => { const one = x => ({ installed: !!x?.installed, loggedIn: !!x?.loggedIn, version: String(x?.version || '').slice(0, 24), plan: String(x?.plan || '').slice(0, 12) }); return { claude: one(s?.claude), codex: one(s?.codex) }; };
// 버전 견주기: '1.1.0' 이상인지
export const atLeast = (v, min) => { const a = String(v || '').split('.').map(x => parseInt(x, 10) || 0), b = min.split('.').map(Number); for (let i = 0; i < b.length; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i]; return true; };

export function createBridges({ now = () => Date.now(), pollMs = POLL_MS, pickMs = PICK_MS, ackMs = ACK_MS } = {}) {
  const byUser = new Map(), byCode = new Map();
  const of = code => byUser.get(byCode.get(code));
  const acks = b => atLeast(b.version, '1.1.0');
  // 맡아서 하고 있는 일: 받았다고 알린 일(예전 프로그램은 알리지 않으므로 넘긴 일)
  const busy = b => [...b.jobs.values()].some(j => j.handed && (j.acked || !acks(b)));
  const online = b => !!b && b.lastPoll > 0 && (now() - b.lastPoll < ONLINE_MS || busy(b));
  const usable = b => online(b) && b.provider !== 'api' && b.status?.[b.provider]?.installed && b.status[b.provider].loggedIn;
  const settle = (b, job) => { b.jobs.delete(job.id); clearTimeout(job.timer); clearTimeout(job.pick); clearTimeout(job.ack); b.queue = b.queue.filter(x => x !== job); };
  const drop = userId => { const b = byUser.get(userId); if (!b) return; byCode.delete(b.code); byUser.delete(userId); b.waiter?.(null); for (const j of [...b.jobs.values()]) { settle(b, j); j.reject(new ApiError('구독 연결을 끊었어요.', 503)); } };
  // 응답이 없는 연결: 꺼진 것으로 두고(다시 물으면 켜집니다) 이 일을 바로 실패시킵니다. 오래 기다리게 두지 않습니다.
  const dead = (b, job) => { if (b.jobs.get(job.id) !== job) return; settle(b, job); b.lastPoll = 0; job.reject(new ApiError(GONE, 503)); };
  const hand = b => {
    if (!b.waiter || !b.queue.length) return;
    const job = b.queue.shift(), w = b.waiter; b.waiter = null; job.handed = true; clearTimeout(job.pick);
    // 받았다고 알리는 프로그램이면 그 소식을 기다립니다. 끊긴 대기 요청에 넘긴 일은 여기서 걸러집니다.
    if (acks(b)) { job.ack = setTimeout(() => { if (!job.acked) dead(b, job); }, ackMs); job.ack.unref?.(); }
    w({ id: job.id, provider: job.provider, request: job.request });
  };
  return {
    // 화면에서: 연결 코드 만들기(있던 연결은 끊습니다. 고른 구독은 그대로) · 끊기 · 상태 · 어느 구독으로 쓸지
    pair(userId) { const was = byUser.get(userId)?.provider; drop(userId); const b = { code: newCode(), provider: was && was !== 'api' ? was : 'claude', lastPoll: 0, status: null, version: '', queue: [], jobs: new Map(), waiter: null, used: 0 }; byUser.set(userId, b); byCode.set(b.code, userId); return b.code; },
    unpair: drop,
    setProvider(userId, provider) { check(Object.hasOwn(PROVIDERS, provider), '고를 수 없는 연결입니다.'); const b = byUser.get(userId); check(b || provider === 'api', '먼저 연결 코드를 만들어 주세요.', 409); if (b) b.provider = provider; },
    state(userId) { const b = byUser.get(userId); return b ? { paired: true, code: b.code, online: online(b), provider: b.provider, status: b.status, version: b.version, old: !!b.version && !acks(b), used: b.used, ready: !!usable(b) } : { paired: false, online: false, provider: 'api', ready: false }; },
    // 지금 이 사람의 글을 구독으로 쓸 수 있으면 그 연결을 돌려줍니다.
    active(userId) { const b = byUser.get(userId); return usable(b) ? b : null; },
    // 연결 프로그램에서: 할 일 기다리기(없으면 pollMs 뒤 빈 답). 기다리다 연결이 닫히면(signal) 바로 꺼진 것으로 둡니다(앞단이 알려 줄 때만 압니다).
    poll(code, body = {}, { signal } = {}) {
      const b = of(code); if (!b) throw new ApiError('연결 코드가 맞지 않습니다.', 401);
      b.lastPoll = now(); b.status = cleanStatus(body.status); b.version = String(body.v || '').slice(0, 12);
      b.waiter?.(null);
      // 연결 프로그램은 한 번에 한 가지 일만 합니다. 맡은 일을 돌려주지 않고 다시 물으면 그 일은 잃은 것입니다(프로그램이 다시 켜졌거나 돌려주는 요청이 실패). 기다리던 쪽에 바로 알립니다.
      for (const j of [...b.jobs.values()]) if (j.handed) { settle(b, j); j.reject(new ApiError('구독 연결 프로그램이 맡은 일을 끝내지 못했어요.', 503)); }
      return new Promise(resolve => {
        const timer = setTimeout(() => { if (b.waiter === done) b.waiter = null; resolve(null); }, pollMs);
        const done = job => { clearTimeout(timer); signal?.removeEventListener?.('abort', gone); if (b.lastPoll) b.lastPoll = now(); resolve(job); };
        const gone = () => { clearTimeout(timer); if (b.waiter === done) { b.waiter = null; if (!busy(b)) b.lastPoll = 0; } resolve(null); };
        if (signal?.aborted) return gone(); signal?.addEventListener?.('abort', gone, { once: true });
        b.waiter = done; hand(b);
      });
    },
    // 연결 프로그램에서: 일을 받았다고 알리기(1.1.0부터)
    ack(code, body = {}) {
      const b = of(code); if (!b) throw new ApiError('연결 코드가 맞지 않습니다.', 401);
      const j = b.jobs.get(body.id); b.lastPoll = now();
      if (!j || !j.handed) return false;
      j.acked = true; clearTimeout(j.ack); return true;
    },
    // 연결 프로그램에서: 끝낸 일 돌려주기
    done(code, body = {}) {
      const b = of(code); if (!b) throw new ApiError('연결 코드가 맞지 않습니다.', 401);
      const j = b.jobs.get(body.id); b.lastPoll = now(); if (!j) return false;
      settle(b, j);
      if (body.ok && Array.isArray(body.response?.content)) { b.used++; j.resolve(body.response); } else j.reject(new ApiError(String(body.error || '구독 연결이 답하지 못했어요.').slice(0, 300), 502));
      return true;
    },
    // 서버에서: 모델 요청 하나를 맡기고 답을 기다립니다.
    complete(userId, request, { timeoutMs = 170000 } = {}) {
      const b = byUser.get(userId); if (!usable(b)) return Promise.reject(new ApiError('구독 연결이 꺼져 있어요. 내 컴퓨터에서 연결 프로그램을 실행해 주세요.', 503));
      return new Promise((resolve, reject) => {
        const id = randomBytes(8).toString('hex'), job = { id, provider: b.provider, request, resolve, reject, handed: false, acked: false };
        job.timer = setTimeout(() => { settle(b, job); reject(new ApiError('구독 연결이 제한 시간 안에 답하지 않았어요.', 504)); }, timeoutMs); job.timer.unref?.();
        b.jobs.set(id, job); b.queue.push(job); hand(b);
        // 넘길 곳이 없으면 잠깐만 기다립니다. 프로그램은 일이 없을 때 늘 기다리고 있으므로, 다른 일을 하는 중도 아닌데 못 넘기면 꺼진 것입니다(하는 중이면 끝날 때까지 다시 봅니다).
        if (!job.handed) { const look = () => { if (job.handed || b.jobs.get(id) !== job) return; if (busy(b)) { job.pick = setTimeout(look, pickMs); job.pick.unref?.(); } else dead(b, job); }; job.pick = setTimeout(look, pickMs); job.pick.unref?.(); }
      });
    },
    // 이 요청에서 쓸 AI 설정: 구독으로 쓸 수 있으면 글 쓰는 모델만 연결로 돌립니다(판정 모델은 그대로).
    // 서버의 키(key)는 따로 남겨 둡니다: 그림 · 도면처럼 연결로 보낼 수 없는 것과, 구독 연결이 실패한 차례는 기본 API가 이어 씁니다(turn.failed에 이유를 적어 둡니다).
    wrap(userId, ai, key = '') { const b = this.active(userId); return b ? { ...ai, claudeKey: 'bridge', apiClaudeKey: key, apiModel: ai.model, model: b.provider === 'codex' ? 'codex-subscription' : 'claude-code-subscription', turn: { failed: '' }, bridge: request => this.complete(userId, request) } : ai; }
  };
}
