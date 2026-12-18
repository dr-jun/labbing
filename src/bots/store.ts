// 대화 목록의 구성(만든 Bot · 단체방 · 폴더 · 스레드 · 설정)을 들고 있다가, 바뀌면 잠깐 모아 서버에 통째로 저장합니다(0.18.0).
// 사람(계정이 고른 구성원)마다 따로입니다. 다른 사람으로 들어가거나 다른 연구실로 옮기면 App이 bindRoster로 새로 싣습니다.
import { fillOnto, ontoHead } from '../api';
import { useSyncExternalStore } from 'react';
import { autoColor as auto0, COLORS, EMPTY_ROSTER, FACES, isChannel, isCustom, LAB_LOOKS as LOOKS, LIMITS, newId } from '../../shared/roster.mjs';
import { ROLE_BOTS, TARGET_BOTS } from '../../shared/bots.mjs';
import type { Workspace } from '../types';
import type { BotConfig, BotData, BotsView, Channel, CustomBot, Look, Pref, Published, Roster, Skill } from './types';

const autoColor = auto0 as (name: string) => string;
export const LAB_LOOKS = LOOKS as Record<string, Look>;

type State = Roster & { wid: string; who: string; error: string | null; published: Published[]; routineAt: number | null };
let state: State = { ...(EMPTY_ROSTER as Roster), wid: '', who: '', error: null, published: [], routineAt: null };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; subs.forEach(f => f()); };
export const getRoster = () => state;
export function useRoster<T = State>(pick: (s: State) => T = s => s as unknown as T): T { return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => pick(state)); }

// ── 서버 ──
export class CallError extends Error {}
async function call<T>(method: string, path: string, body?: unknown, raw?: Blob): Promise<T> {
  let res: Response;
  try { res = await fetch('/api/workspaces/' + state.wid + '/bots' + path, { method, headers: { ...ontoHead(), ...(raw ? { 'Content-Type': raw.type } : body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }); }
  catch { throw new CallError('서버에 연결하지 못했습니다.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new CallError((data as { error?: string }).error || '요청을 처리하지 못했습니다.');
  fillOnto(data);
  return data as T;
}
// 응답에 연구실이 함께 오면(루틴 실행 · 온보딩 안내) 화면에 반영합니다. App이 정합니다.
let onWorkspace: (w: Workspace) => void = () => {};
export const setOnWorkspace = (f: (w: Workspace) => void) => { onWorkspace = f; };
const take = <T extends { workspace?: Workspace | null; routineAt?: number | null }>(r: T): T => { if (r.workspace) onWorkspace(r.workspace); if (r.routineAt !== undefined) set({ routineAt: r.routineAt }); return r; };
const at = (id: string) => '/' + encodeURIComponent(id);
export const botApi = {
  data: (id: string) => call<BotData>('GET', at(id)),
  send: async (id: string, method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => take(await call<BotData & { workspace?: Workspace; routineAt?: number | null }>(method, at(id) + '/' + path, body ?? (method === 'DELETE' ? undefined : {}))),
  file: (id: string, fid: string) => call<{ text: string }>('GET', at(id) + '/files/' + fid),
  putImage: (id: string, blob: Blob) => call<{ image: number }>('PUT', at(id) + '/image', undefined, blob),
  dropImage: (id: string) => call<{ ok: true }>('DELETE', at(id) + '/image'),
  publish: async (id: string, on: boolean) => { const { list, ...d } = await call<BotData & { list: Published[] }>('POST', at(id) + '/publish', { on }); set({ published: list }); return d; },
  tick: async () => take(await call<{ ran: number; workspace: Workspace | null; routineAt: number | null }>('POST', '/tick', {})),
  clearRoom: async (room: string) => onWorkspace(await call<Workspace>('DELETE', '/room/' + encodeURIComponent(room)))
};
export const botImage = (id: string, n?: number) => n ? '/api/workspaces/' + state.wid + '/bots' + at(id) + '/image?v=' + n : undefined;

// ── 저장 ──
const plain = (): Roster => ({ bots: state.bots, channels: state.channels, folders: state.folders, threads: state.threads, prefs: state.prefs, skills: state.skills, config: state.config });
let timer: ReturnType<typeof setTimeout> | undefined, pending = false, saving: Promise<void> = Promise.resolve();
// 모아 둔 변경을 지금 저장합니다(만든 Bot에게 바로 말을 걸 때, 서버가 그 Bot을 알고 있어야 합니다).
export function flushRoster(): Promise<void> {
  clearTimeout(timer);
  if (!pending) return saving;
  pending = false;
  const body = { roster: plain() };
  saving = saving.then(() => call<BotsView & { workspace?: Workspace }>('PUT', '/roster', body)).then(r => { set({ error: null, published: r.published, routineAt: r.routineAt }); if (r.workspace) onWorkspace(r.workspace); }, (e: Error) => set({ error: '저장하지 못했어요. ' + e.message }));
  return saving;
}
const change = (patch: Partial<Roster>) => { set(patch); pending = true; clearTimeout(timer); timer = setTimeout(() => { flushRoster(); }, 900); };
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { if (pending && state.wid) { pending = false; fetch('/api/workspaces/' + state.wid + '/bots/roster', { method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roster: plain() }) }).catch(() => {}); } });

// 연구실이나 사람이 바뀌면 새로 싣습니다(그리기 전에 부르므로 알리지 않습니다: 새 화면이 처음 그릴 때 읽습니다).
// 같은 사람이면 화면에서 고친 것이 최신이라 그대로 두고, 다음 루틴 시각만 맞춥니다(syncRoutine).
export function bindRoster(w: Workspace) {
  if (state.wid === w.id && state.who === w.persona.id) return;
  clearTimeout(timer); pending = false;
  state = { ...state, ...(EMPTY_ROSTER as Roster), ...(w.bots?.roster || {}), wid: w.id, who: w.persona.id, error: null, published: w.bots?.published || [], routineAt: w.bots?.routineAt ?? null };
}
export function syncRoutine(w: Workspace) { if (state.wid === w.id && w.bots && w.bots.routineAt !== state.routineAt) set({ routineAt: w.bots.routineAt }); }

const full = (what: string, max: number) => { set({ error: what + '은(는) ' + max + '개까지 만들 수 있어요.' }); return null; };
const dropPrefs = (ids: string[]) => Object.fromEntries(Object.entries(state.prefs).filter(([k]) => !ids.includes(k)));
export const roster = {
  clearError: () => set({ error: null }),
  setConfig(id: string, patch: Partial<BotConfig>) {
    const next = { ...state.config[id], ...patch } as Record<string, unknown>;
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '') delete next[k];
    change({ config: { ...state.config, [id]: next as BotConfig } });
  },
  resetConfig: (id: string) => change({ config: Object.fromEntries(Object.entries(state.config).filter(([k]) => k !== id)) }),
  saveSkill(s: Omit<Skill, 'id'>, id?: string) {
    if (id) { change({ skills: state.skills.map(x => x.id === id ? { ...x, ...s } : x) }); return id; }
    if (state.skills.length >= LIMITS.skills) return full('스킬', LIMITS.skills);
    const made = newId('s') as string; change({ skills: [...state.skills, { id: made, ...s }] }); return made;
  },
  removeSkill: (id: string) => change({ skills: state.skills.filter(x => x.id !== id), config: Object.fromEntries(Object.entries(state.config).map(([k, c]) => [k, c.skills?.includes(id) ? { ...c, skills: c.skills.filter(x => x !== id) } : c])) }),
  setPref(id: string, patch: Partial<Pref>) {
    const next = { ...state.prefs[id], ...patch } as Record<string, unknown>;
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === false) delete next[k];
    change({ prefs: { ...state.prefs, [id]: next as Pref } });
  },
  addBot({ folder, config, ...b }: { name: string; title?: string; purpose: string; look: Look; folder?: string; config?: BotConfig }): string | null {
    if (state.bots.length >= LIMITS.bots) return full('Bot', LIMITS.bots);
    const id = newId('b') as string;
    change({ bots: [...state.bots, { id, ...b, createdAt: Date.now() }], ...(folder ? { prefs: { ...state.prefs, [id]: { folder } } } : {}), ...(config && Object.keys(config).length ? { config: { ...state.config, [id]: config } } : {}) });
    return id;
  },
  editBot(id: string, patch: { name?: string; title?: string; purpose?: string; look?: Look }) {
    if (isCustom(id)) change({ bots: state.bots.map(b => { if (b.id !== id) return b; const next: CustomBot = { ...b, ...patch }; return next.look.auto ? { ...next, look: { ...next.look, color: autoColor(next.name) } } : next; }) });
    else if (patch.look) roster.setPref(id, { look: patch.look });
  },
  removeBot: (id: string) => change({
    bots: state.bots.filter(b => b.id !== id), threads: state.threads.filter(t => t.bot !== id), prefs: dropPrefs([id]), config: Object.fromEntries(Object.entries(state.config).filter(([k]) => k !== id)),
    channels: state.channels.map(c => ({ ...c, members: c.members.filter(m => m !== id) })).filter(c => c.members.length > 0)
  }),
  addChannel(name: string, members: string[]) { if (state.channels.length >= LIMITS.channels) return full('단체방', LIMITS.channels); const id = newId('c') as string; change({ channels: [...state.channels, { id, name, members, createdAt: Date.now() }] }); return id; },
  editChannel: (id: string, patch: Partial<Pick<Channel, 'name' | 'members'>>) => change({ channels: state.channels.map(c => c.id === id ? { ...c, ...patch } : c) }),
  removeChannel: (id: string) => change({ channels: state.channels.filter(c => c.id !== id), threads: state.threads.filter(t => t.bot !== id), prefs: dropPrefs([id]) }),
  addFolder(name: string) {
    const same = state.folders.find(f => f.name === name);
    if (same) return same.id;
    if (state.folders.length >= LIMITS.folders) return full('폴더', LIMITS.folders);
    const id = newId('f') as string; change({ folders: [...state.folders, { id, name }] }); return id;
  },
  editFolder: (id: string, patch: { name?: string; closed?: boolean }) => change({ folders: state.folders.map(f => f.id === id ? { ...f, ...patch, ...(patch.closed === false ? { closed: undefined } : {}) } : f) }),
  removeFolder: (id: string) => change({ folders: state.folders.filter(f => f.id !== id), prefs: Object.fromEntries(Object.entries(state.prefs).map(([k, p]) => [k, p.folder === id ? { ...p, folder: undefined } : p])) }),
  addThread(bot: string) { if (state.threads.length >= LIMITS.threads) return full('스레드', LIMITS.threads); const id = newId('t') as string; change({ threads: [...state.threads, { id, bot, createdAt: Date.now() }] }); return id; },
  nameThread: (id: string, name: string) => change({ threads: state.threads.map(t => t.id === id ? { ...t, name: name.slice(0, LIMITS.name) } : t) }),
  removeThread: (id: string) => change({ threads: state.threads.filter(t => t.id !== id) })
};

// ── 모습 ──
const hash = (s: string) => [...s].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
const fallback = (id: string): Look => ({ ...(FACES as Look[])[hash(id) % FACES.length], color: (COLORS as string[])[hash(id + '!') % COLORS.length] });
// id: 방 번호(me · 역할 Bot · stock:… · 대상 번호 · b_…). kind: 대상 Bot의 종류(장비 · 시설 · 시약 · 사람)일 때 그 종류의 기본 모습
const pickLook = (s: Pick<Roster, 'prefs' | 'bots'>, id: string, kind?: string): Look => s.prefs[id]?.look ?? s.bots.find(b => b.id === id)?.look ?? LAB_LOOKS[id] ?? (kind ? LAB_LOOKS[kind === 'aide' ? 'person' : kind] : undefined) ?? (id.startsWith('stock:') ? LAB_LOOKS.stock : undefined) ?? fallback(id);
const OFFICIAL_BOT_ART: Record<string, string> = {
  me: '/bots-v140/bot-aide.webp',
  aide: '/bots-v140/bot-aide.webp',
  person: '/bots-v140/bot-aide.webp',
  onto: '/bots-v140/bot-onto.webp',
  prep: '/bots-v140/bot-prep.webp',
  check: '/bots-v140/bot-check.webp',
  bit: '/bots-v140/bot-bit.webp',
  memo: '/bots-v140/bot-memo.webp',
  tutor: '/bots-v140/bot-tutor.webp',
  buy: '/bots-v140/bot-buy.webp',
  setup: '/bots-v140/bot-setup.webp',
  equip: '/bots-v140/bot-equip.webp',
  server: '/bots-v140/bot-equip.webp',
  room: '/bots-v140/bot-room.webp',
  stock: '/bots-v140/bot-stock.webp',
};
const pickArt = (s: Pick<Roster, 'prefs' | 'bots'>, id: string, kind?: string): string | undefined => {
  if (s.prefs[id]?.look || s.bots.some(b => b.id === id)) return undefined;
  if (OFFICIAL_BOT_ART[id]) return OFFICIAL_BOT_ART[id];
  if (kind && OFFICIAL_BOT_ART[kind]) return OFFICIAL_BOT_ART[kind];
  if (id.startsWith('stock:')) return OFFICIAL_BOT_ART.stock;
  return undefined;
};
export const useOfficialArt = (id: string, kind?: string): string | undefined => { const s = useRoster(); return pickArt(s, id, kind); };
export const lookOf = (id: string, kind?: string) => pickLook(state, id, kind);
export const useLook = (id: string, kind?: string): Look => { const s = useRoster(); return pickLook(s, id, kind); };
export const firstLook = (id: string, kind?: string): Look => pickLook({ prefs: {}, bots: state.bots }, id, kind);

// 대화방 하나의 이름 · 설명입니다(화면의 목록 · 단체방 · 메뉴가 함께 씁니다).
export type Contact = { id: string; kind: 'me' | 'role' | 'aide' | 'equip' | 'server' | 'room' | 'stock' | 'custom' | 'channel'; name: string; about: string };
export function customContact(s: Pick<Roster, 'bots' | 'channels'>, id: string): Contact | undefined {
  if (isChannel(id)) { const c = s.channels.find(x => x.id === id); return c && { id, kind: 'channel', name: c.name, about: 'Bot ' + c.members.length + '개' }; }
  const b = s.bots.find(x => x.id === id);
  return b && { id, kind: 'custom', name: b.name, about: b.title || b.purpose };
}
// 역할 · 대상 Bot을 복제해 내 Bot으로 만들 때의 설명입니다.
export function copyText(id: string, name: string, kind: Contact['kind']) {
  const r = (ROLE_BOTS as Record<string, { does: string }>)[id];
  if (r) return r.does + ' 일을 맡아 주세요.';
  const t = (TARGET_BOTS as unknown as Record<string, { does: string }>)[kind === 'me' ? 'aide' : kind];
  return name.replace(/ Bot$/, '') + (t ? ' · ' + t.does : '') + '을(를) 챙겨 주세요.';
}
