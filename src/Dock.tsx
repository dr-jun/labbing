// 떠 있는 대화창입니다(0.15.0 메신저 도크 → 0.17.0 떠 있는 둥근 상자 → 0.18.0 만든 Bot · 채널 · 폴더 · 스레드). 대화와 Bot을 하나로 합쳤습니다.
// 화면은 둘입니다. ① 대화방 목록(src/bots/RoomList.tsx): 찾기 · 거르기 · 새로 만들기 · 폴더 · 우클릭 메뉴.
// ② 대화방: 말풍선(내 말은 오른쪽, Bot의 말은 왼쪽에 얼굴과 이름), 말풍선에 이어 붙는 카드, 아래에 추천 한마디와 입력 칸(파일 · 마이크 · 보내기).
// 방마다 그 방의 Bot과 1:1로 말합니다(0.21.0: 개인 Bot 방에서도 개인 Bot이 답합니다). 특정 Bot의 방에는 그 Bot에게 건 말과 답만 모입니다(방마다 따로 쌓입니다: server/chat.mjs의 roomOf).
// 접기: 위쪽 바 오른쪽 끝의 접기 단추(src/Shell.tsx의 FoldButton) 쪽으로 줄어들며 사라지고, 그 단추 자리에 개인 Bot 얼굴과 새 답 수가 남습니다.
import { EN, toKorean } from './i18n';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type CSSProperties, type DragEvent, type KeyboardEvent, type RefObject } from 'react';
import { api } from './api';
import { CardView, type Ctx, type Send } from './Chat';
import { withIds } from './views';
import { DmRow, dmLast, dmsWith, type Dm } from './Direct';
import type { TellTo } from './go';
import { Token, AgentFace, AGENT_NAMES, agentId } from './sprites';
import { botName } from '../shared/bots.mjs';
import { parseRoom, roomWith } from '../shared/roster.mjs';
import { Face, GlassFace } from './bots/Face';
import { toContact, useBx, type Kind, type RoomItem } from './bots/ctx';
import { KillContact, RoomList, useContactMenu } from './bots/RoomList';
import { ChannelDialog } from './bots/dialogs';
import { Menu, type MenuAt, type MenuItem } from './bots/Menu';
import { flushRoster, getRoster, roster, useRoster, type Contact } from './bots/store';
import { Ellipsis, MessageCirclePlus, MessagesSquare, Trash2 } from './bots/icons';
import './bots/bots.css';
import { readDroppedAll, readPdf, isPdf, ACCEPT, type Dropped } from './files';
import { isPlanFile, guessLook, keepFile, newRef, fileOf, PLAN_ACCEPT } from './floorplan/planbus';
import { COLOR_HEX } from '../shared/roster.mjs';
import type { ChatMsg, Entity, Workspace } from './types';
import { nim } from '../shared/text.mjs';

// 객체를 두고 물을 때의 추천 한마디(종류마다)
const ABOUT_TIPS: Record<string, string[]> = { person: ['최근에 뭐 했어?', '인수인계 문서 만들어 줘'], lot: ['얼마나 남았어?', '어디에 썼어?'], reagent: ['얼마나 남았어?', '어디에 썼어?'], figure: ['어떻게 나왔어?', 'Methods 초안 만들어 줘'], result: ['어떻게 나왔어?'], dataset: ['어디서 나왔어?'], sample: ['어디서 나왔어?'], run: ['어떻게 진행됐어?'], project: ['다음 실험 준비해 줘', '문제 있어?'], protocol: ['처음 배워요', '공개 논문과 조건 비교해 줘'], protocol_version: ['어디에 썼어?'] };

const COLOR = COLOR_HEX as Record<string, string>;
// 브라우저의 음성 인식입니다(Chrome · Edge · Safari). 없으면 마이크 버튼을 보이지 않습니다.
type Recog = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
const SR: (new () => Recog) | undefined = typeof window === 'undefined' ? undefined : (window as unknown as Record<string, new () => Recog>).SpeechRecognition || (window as unknown as Record<string, new () => Recog>).webkitSpeechRecognition;

const I = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
const Icon = {
  back: <svg viewBox="0 0 24 24" width="22" height="22" {...I}><path d="M15 5l-7 7 7 7" /></svg>,
  close: <svg viewBox="0 0 24 24" width="20" height="20" {...I}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  search: <svg viewBox="0 0 24 24" width="18" height="18" {...I}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>,
  clip: <svg viewBox="0 0 24 24" width="21" height="21" {...I}><path d="M20 11.5l-7.6 7.6a5 5 0 0 1-7.1-7.1l8-8a3.3 3.3 0 0 1 4.7 4.7l-7.9 7.9a1.7 1.7 0 0 1-2.4-2.4l7.2-7.2" /></svg>,
  mic: <svg viewBox="0 0 24 24" width="22" height="22" {...I}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>,
  send: <svg viewBox="0 0 24 24" width="21" height="21" {...I} strokeWidth={2.2}><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" /></svg>,
  out: <svg viewBox="0 0 24 24" width="18" height="18" {...I}><path d="M10 6H6v12h12v-4M14 5h5v5M19 5l-8 8" /></svg>
};

// 시각 표기: 대화방에서는 '오후 2:05', 목록에서는 오늘이면 시각 · 어제면 '어제' · 그 밖에는 날짜
const clock = (at: string) => new Date(at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const dayKey = (at: string) => new Date(at).toLocaleDateString('sv-SE');
// 예시 연구실의 오늘은 11월 12일로 멈춰 있어, 방금 나눈 말에 진짜 날짜를 쓰면 날짜가 둘로 보입니다. 그래서 오늘 나눈 말은 '오늘'이라고 씁니다.
const dayLabel = (at: string) => dayKey(at) === dayKey(new Date().toISOString()) ? '오늘' : new Date(at).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
function ago(at: string) {
  const d = dayKey(at), now = new Date(), today = now.toLocaleDateString('sv-SE'), yesterday = new Date(now.getTime() - 86400000).toLocaleDateString('sv-SE');
  return d === today ? clock(at) : d === yesterday ? '어제' : Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8)) + '일';
}
const who = (m: ChatMsg) => m.role === 'user' ? 'u' : (m.speaker ? m.speaker.kind + ':' + (m.speaker.bot || '') + ':' + m.speaker.id + ':' + (m.speaker.target || '') : 'a') + (m.to ? '>' + m.to : '');
// 어디까지 읽었는지는 이 브라우저에 적어 둡니다(방마다 마지막으로 본 말의 시각).
const seenKey = (w: Workspace) => 'labbing.seen.' + w.id + '.' + w.persona.id;
const loadSeen = (w: Workspace): Record<string, string> => { try { return JSON.parse(localStorage.getItem(seenKey(w)) || '{}'); } catch { return {}; } };
export const msgsIn = (w: Workspace, id: string): ChatMsg[] => id === 'me' ? w.chat : w.rooms?.[id] || [];

// 새 답: 방마다 마지막으로 본 시각 뒤에 온 Bot의 말을 셉니다. 보고 있는 방(viewing)은 바로 읽은 것으로 칩니다.
// 대화창 안(방 목록 · 뒤로 단추)과 바깥(접기 단추의 배지 · 알림 종)이 같은 수를 쓰도록 틀(App)에서 한 번만 셉니다.
const ASKS = ['choose', 'order', 'review', 'approvals', 'plan', 'import', 'run_status', 'setup', 'relay', 'tell'];
export function useUnread(w: Workspace, viewing: string) {
  const [seen, setSeen] = useState<Record<string, string>>(() => loadSeen(w)), prefs = useRoster(s => s.prefs);
  useEffect(() => { setSeen(loadSeen(w)); }, [w.id, w.persona.id]);
  // 음소거한 방은 세지 않고, '볼 일이 있을 때만'인 방은 누를 카드가 있는 답만 셉니다.
  const unread = (id: string) => { const from = seen[id] || '', p = prefs[parseRoom(id).base] ?? {}; return p.mute ? 0 : msgsIn(w, id).filter(m => m.role === 'agent' && m.at > from && (!p.alert || ASKS.includes(m.card?.kind || ''))).length; };
  const put = (patch: Record<string, string>) => { const next = { ...seen, ...patch }; setSeen(next); try { localStorage.setItem(seenKey(w), JSON.stringify(next)); } catch { /* 저장하지 못해도 화면은 그대로 씁니다 */ } };
  const lastAt = viewing ? msgsIn(w, viewing).at(-1)?.at || '' : '';
  useEffect(() => {
    if (!viewing) return;
    if (prefs[parseRoom(viewing).base]?.unread) roster.setPref(parseRoom(viewing).base, { unread: false });
    if (lastAt && seen[viewing] !== lastAt) put({ [viewing]: lastAt });
  }, [viewing, lastAt]);
  const all = ['me', ...Object.keys(w.rooms || {})];
  const markRead = (base: string) => put(Object.fromEntries(all.filter(k => parseRoom(k).base === base).map(k => [k, msgsIn(w, k).at(-1)?.at || ''])));
  const rooms = all.map(id => ({ id, n: unread(id) })).filter(x => x.n > 0);
  return { unread, markRead, rooms, total: rooms.reduce((n, x) => n + x.n, 0) };
}

export function Dock({ w, g, botTotal, setW, act, open, toast, isOpen, setOpen, room, setRoom, about, setAbout, unread, markRead, total, foldTo, fillRef, tell, told }: {
  tell?: TellTo | null; told?: () => void;
  w: Workspace; g: { byId: Map<string, Entity> }; botTotal: number; setW: (w: Workspace) => void; act: (type: string, payload: Record<string, unknown>, done?: string, room?: string) => Promise<string | null>;
  open: (id: string) => void; toast: (t: string) => void; isOpen: boolean; setOpen: (v: boolean) => void; room: string | null; setRoom: (id: string | null) => void; about?: string; setAbout: (id?: string) => void;
  unread: (id: string) => number; markRead: (base: string) => void; total: number; foldTo: RefObject<HTMLElement | null>; fillRef: RefObject<((t: string) => void) | null>;
}) {
  const byId = g.byId, { items, itemOf } = useBx(), threads = useRoster(s => s.threads);
  const msgsOf = useCallback((id: string): ChatMsg[] => msgsIn(w, id), [w]);
  // 목록에는 그 사람에게 직접 남긴 말과 답도 대화로 칩니다(고침 11)
  const listMsgs = useCallback((id: string): ChatMsg[] => { const own = msgsIn(w, id), dm = w.relays?.length ? dmLast(w, id) : []; return dm.length ? [...own, ...dm].sort((a, b) => a.at.localeCompare(b.at)) : own; }, [w]);
  // 한 Bot의 방들(본 대화와 스레드)
  const roomsOf = useCallback((base: string) => [base, ...threads.filter(t => t.bot === base).map(t => roomWith(base, t.id) as string)], [threads]);
  const unreadOf = (base: string) => roomsOf(base).reduce((n, k) => n + unread(k), 0);
  const [asking, setAsking] = useState<string | null>(null);      // 방 머리의 메뉴에서 고른 '새 폴더로'
  // 말풍선 속의 ID(R-1385 · lot A45-2730 …)를 누르면 본문이 그 객체로 갑니다. 이름이 하나로 정해지는 것만 잇습니다.
  const refs = useMemo(() => {
    const map = new Map<string, string | null>(), put = (k: string, id: string) => map.set(k, map.has(k) ? null : id);
    for (const e of w.onto.entities) { if (e.status !== 'confirmed') continue; const t = e.name.match(/^[A-Z][A-Z0-9]{0,3}-\d{2,5}(?:-\d{1,3})?[A-Z]?\b/)?.[0], lot = e.type === 'lot' ? e.name.match(/lot [A-Z0-9]+-\d+$/)?.[0] : undefined; if (t) put(t, e.id); if (lot) put(lot, e.id); }
    return map;
  }, [w.onto]);
  const link = (token: string) => { const id = refs.get(token); return id ? () => open(id) : undefined; };
  // 0.21.0 다른 Bot에게 넘긴 말은 그 Bot의 방에 있습니다. 답에 붙은 단추가 그 방을 엽니다.
  useEffect(() => { const on = (e: Event) => { setAbout(undefined); setRoom((e as CustomEvent<string>).detail); }; window.addEventListener('labbing:room', on); return () => window.removeEventListener('labbing:room', on); });

  // 말 보내기. 방 번호를 함께 보내 그 방에 쌓습니다. 답을 기다리는 동안 그 방에 '쓰는 중'을 보여 줍니다.
  const [pending, setPending] = useState<{ room: string; text: string; reading: boolean } | null>(null);
  const [draft, setDraft] = useState('');
  // 미션 1(src/Usability.tsx): [미션 시작]을 누르면 그 Bot의 방을 열고 물을 말을 입력 칸에 써 둡니다. 보내기는 사람이 누릅니다(2026-12-11, 시작한 사람의 절반이 첫 질문 전에 떠남).
  // 입력 칸에 커서를 두지 않습니다(휴대전화에서 자판이 올라와 [보내기]를 가리지 않게).
  useEffect(() => { const on = (e: Event) => { const d = (e as CustomEvent<{ room: string; text: string }>).detail; if (!d?.room) return; setAbout(undefined); setRoom(d.room); setOpen(true); setDraft(d.text || ''); }; window.addEventListener('labbing:ask', on); return () => window.removeEventListener('labbing:ask', on); });
  const busy = useRef(false);
  const sendIn = async (id: string, message: string, attachment?: Dropped, pick?: string, fact?: { kind: string; quantity?: number }) => {
    if ((!message.trim() && !attachment) || busy.current) return;
    // 영어판: 미션에서 보내는 말 · 빠른 질문을 영어로 쓰면, 서버의 규칙이 알아듣는 한국어로 되돌려 보냅니다(src/i18n). 모르는 말은 영어 그대로 보내고, 답은 영어로 오게 합니다.
    message = toKorean(message);
    const item = itemOf.get(parseRoom(id).base), reading = !!attachment || /^(기록|메모|방|장비|구성원|시약|과제|프로토콜)\s*[:：]|구조화|재고표/.test(message) || (message.includes('\n') && message.includes('\t'));
    busy.current = true; setPending({ room: id, text: attachment ? attachment.title : pick ? '' : message.length > 160 ? message.slice(0, 160) + '…' : message, reading }); setDraft('');
    // 방금 만든 Bot · 스레드 · 채널이면 서버가 먼저 알게 합니다. 이름 없는 스레드는 첫 말로 이름을 짓습니다.
    const th = parseRoom(id).thread; if (th && !threads.find(t => t.id === th)?.name && message.trim()) roster.nameThread(th, message.trim());
    await flushRoster();
    try { setW(await api<Workspace>('/workspaces/' + w.id + '/chat', { message, attachment, pick, fact, ...(EN ? { lang: 'en' } : {}), room: id === 'me' ? undefined : id, about: attachment || (item?.target && item.kind !== 'me') || item?.kind === 'custom' || item?.kind === 'channel' ? undefined : about })); }
    catch (x) { toast((x as Error).message); if (!attachment && !pick) setDraft(message); }
    finally { busy.current = false; setPending(null); }
  };
  // 파일을 그냥 던집니다. 여러 개면 차례로 읽습니다. 표는 표 가져오기로, 글은 기록으로 갑니다. 목록에서 던지면 개인 Bot이 받습니다.
  const [over, setOver] = useState(false);
  // 도면 · 방 사진(0.17.0, 이미지 · PDF): 그림은 이 브라우저에 두고 이름과 짐작(도면 · 사진)만 보내, 개인 Bot의 '배치 초안' 카드를 받습니다.
  const offerPlan = async (id: string, f: File) => {
    if (busy.current) return;
    busy.current = true; setPending({ room: id, text: f.name, reading: true });
    try { const ref = newRef(); keepFile(ref, f); setW(await api<Workspace>('/workspaces/' + w.id + '/floorplan/offer', { name: f.name, ref, look: await guessLook(f), room: id === 'me' ? undefined : id })); }
    catch (x) { toast((x as Error).message); }
    finally { busy.current = false; setPending(null); }
  };
  // 0.24.0 사진 · 스캔 PDF의 글자 읽기: 서버가 옮겨 적은 글을 받아 글 자료로 보냅니다(기록으로 읽고 사람이 확인합니다).
  const readText = async (id: string, ref: string, name: string) => {
    const f = fileOf(ref);
    if (!f) { toast('파일이 이 화면에 남아 있지 않아요. 다시 던져 주세요.'); return; }
    if (busy.current) return;
    busy.current = true; setPending({ room: id, text: name, reading: true });
    let got: { text: string; cut: boolean; model: string } | null = null;
    try {
      const b = new Uint8Array(await f.arrayBuffer()); let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      got = await api<{ text: string; cut: boolean; model: string }>('/workspaces/' + w.id + '/readimage', { name, data: btoa(s) });
    } catch (x) { toast((x as Error).message); }
    finally { busy.current = false; setPending(null); }
    if (got) await sendIn(id, '', { title: name.replace(/\.[^.]+$/, '') + ' · 읽은 글' + (got.cut ? ' (앞 20,000자)' : ''), text: got.text, table: false, kind: '그림에서 읽은 글' });
  };
  const sendFiles = async (files: File[]) => {
    const id = room || 'me'; if (!room) setRoom('me');
    // 0.22.0 PDF는 글이 있으면 자료로 읽고(논문 · 프로토콜 · 회의록), 글이 거의 없으면(도면 · 스캔본) 도면으로 받습니다.
    // 0.24.0 입력창에 '이 논문과 MC903 프로토콜 비교해 줘'처럼 적어 두고 파일을 던지면, 그 말을 첫 파일과 함께 보냅니다(논문 · 기록 조건 비교).
    let said = /비교|차이|대조|다른\s*점|compare/i.test(draft) ? draft.trim() : '';
    // 엑셀은 비어 있지 않은 시트마다 따로 보냅니다(0.24.0).
    for (const f of files.slice(0, 10)) { try { const doc = isPdf(f) ? await readPdf(f) : null; if (doc) await sendIn(id, said, doc); else if (isPlanFile(f)) await offerPlan(id, f); else for (const d of await readDroppedAll(f)) { await sendIn(id, said, d); said = ''; } said = ''; } catch (x) { toast((x as Error).message); } }
    if (files.length > 10) toast('한 번에 10개까지 받아요.');
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); sendFiles([...e.dataTransfer.files]); };
  // 찾기 창의 '표 가져오기'는 대화창을 열고 파일 고르기 창을 띄웁니다(누른 손길이 이어지는 동안 바로 엽니다).
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = () => { setOpen(true); if (!room) setRoom('me'); picker.current?.click(); };
    window.addEventListener('labbing:pick-files', on);
    return () => window.removeEventListener('labbing:pick-files', on);
  }, [room]);
  // 접고 펼 때의 기준점: 대화창이 접기 단추 쪽으로 줄어들고, 그 자리에서 커지도록 단추의 가운데를 대화창 좌표로 적어 둡니다.
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current, b = foldTo.current?.getBoundingClientRect();
      if (!el || !b || !b.width) return;
      el.style.setProperty('--fold-x', Math.round(b.left + b.width / 2 - el.offsetLeft) + 'px');
      el.style.setProperty('--fold-y', Math.round(b.top + b.height / 2 - el.offsetTop) + 'px');
    };
    place(); window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [isOpen]);

  const base = room ? parseRoom(room).base as string : null, item = base ? itemOf.get(base) : undefined, here = room && item ? room : null;
  // 0.22.0 격리 분석: 실행 카드의 [실행] · 결과 카드의 [다시 실행해 재현 확인]. 게이트웨이가 돌리는 동안(몇 초) 카드가 기다립니다.
  const analysisOp = async (op: 'run' | 'verify', b: Record<string, unknown>, inRoom: string) => {
    try { const r = await api<{ workspace: Workspace }>('/workspaces/' + w.id + '/analysis', { ...b, op, room: inRoom !== 'me' ? inRoom : undefined }); setW(r.workspace); return true; }
    catch (x) { toast((x as Error).message); return false; }
  };
  // 온보딩 카드나 본문에서 글을 입력 칸에 옮깁니다(보내지 않습니다).
  useEffect(() => { fillRef.current = t => { setOpen(true); if (!room) setRoom('me'); setDraft(t); setTimeout(() => { const el = document.querySelector<HTMLTextAreaElement>('.dk-composer textarea'); el?.focus(); el?.setSelectionRange(0, 0); el && (el.scrollTop = 0); }, 80); }; }, [room]);
  // 방이 사라졌으면(권한이 바뀌었거나 다른 사람으로 들어왔을 때) 목록으로 돌아갑니다.
  useEffect(() => { if (room && (!itemOf.has(parseRoom(room).base) || (parseRoom(room).thread && !threads.some(t => t.id === parseRoom(room).thread)))) setRoom(null); }, [room, itemOf, threads]);
  const aboutEnt = about && item && (item.kind === 'me' || item.kind === 'role' || item.kind === 'stock') ? byId.get(about) : undefined;
  return (
    <>
      <aside ref={box} className={'dock' + (isOpen ? '' : ' is-closed') + (over ? ' is-over' : '')} aria-label="대화창" aria-hidden={!isOpen} data-tour="dock" {...(isOpen ? {} : { inert: true })}
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={drop}>
        <div className="dock-in">
          {item && here
            ? <Room key={here} w={w} tell={tell && tell.to === here ? tell : null} told={told} room={here} item={item} msgs={msgsOf(here)} pending={pending?.room === here ? pending : null} waiting={!!pending} about={aboutEnt} clearAbout={() => setAbout(undefined)} others={total - unread(here)}
                draft={draft} setDraft={setDraft} send={(m, a, p, f) => sendIn(here, m, a, p, f)} sendFiles={sendFiles} link={link} roomsOf={roomsOf} msgsOf={msgsOf} unreadOf={unreadOf} markRead={markRead} askFolder={id => { setAsking(id); setRoom(null); }}
                ctx={{ w, act: (t, p, d) => act(t, p, d, here), send: (m, a, p, f) => sendIn(here, m, a, p, f), fill: t => fillRef.current?.(t), busy: !!pending, open, toast, analysis: (op, b) => analysisOp(op, b, here), readText: (ref, name) => { void readText(here, ref, name); } }}
                onBack={() => { setRoom(null); setAbout(undefined); }} open={open} toast={toast} />
            : <RoomList msgsOf={listMsgs} roomsOf={roomsOf} unreadOf={unreadOf} markRead={markRead} busyRoom={pending?.room || null} total={botTotal} onPick={id => { setAbout(undefined); setRoom(id); }} asking={asking} setAsking={setAsking} />}
          {over && <div className="dk-drop" aria-hidden="true"><b>여기에 놓으세요</b><span>표 · 글 · PDF · 도면 파일을 여러 개 던져도 돼요</span></div>}
        </div>
      </aside>
      {/* 접힌 대화창은 inert라 그 안의 파일 칸은 열리지 않으므로, 찾기 창의 '표 가져오기'가 쓰는 칸은 바깥에 둡니다. */}
      <input ref={picker} className="dk-picker" type="file" multiple accept={ACCEPT} hidden aria-label="표 가져오기 파일" tabIndex={-1} onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; sendFiles(f); }} />
    </>
  );
}

// ② 대화방
function Room({ w, tell, told, room, item, msgs, pending, waiting, about, clearAbout, others, draft, setDraft, send, sendFiles, link, ctx, onBack, open, toast, roomsOf, msgsOf, unreadOf, markRead, askFolder }: {
  w: Workspace; tell: TellTo | null; told?: () => void; room: string; item: RoomItem; msgs: ChatMsg[]; pending: { text: string; reading: boolean } | null; waiting: boolean; about?: Entity; clearAbout: () => void; others: number;
  draft: string; setDraft: (t: string) => void; send: Send; sendFiles: (files: File[]) => void; link: (token: string) => (() => void) | undefined; ctx: Ctx; onBack: () => void; open: (id: string) => void; toast: (t: string) => void;
  roomsOf: (base: string) => string[]; msgsOf: (id: string) => ChatMsg[]; unreadOf: (base: string) => number; markRead: (base: string) => void; askFolder: (id: string) => void;
}) {
  const { openRoom, openBots, itemOf } = useBx(), tint = useRoster(s => s.config[item.id]?.tint), threads = useRoster(s => s.threads).filter(t => t.bot === item.id), thread = threads.find(t => t.id === parseRoom(room).thread);
  const [menu, setMenu] = useState<MenuAt | null>(null), [kill, setKill] = useState<Contact | null>(null), [editing, setEditing] = useState(false);
  const menuOf = useContactMenu({ edit: c => c.kind === 'channel' ? setEditing(true) : openBots({ page: 'edit', id: c.id }), remove: setKill, newFolder: askFolder, unreadOf, markRead });
  const below = (el: HTMLElement) => { const b = el.getBoundingClientRect(); return { x: Math.max(8, b.right - 220), y: b.bottom + 6 }; };
  // 스레드: 본 대화와 따로 쌓이는 방들. 이름은 처음 한 말입니다.
  const threadItems = (): MenuItem[] => [
    { id: 'main', label: '본 대화', icon: MessagesSquare, checked: !thread, onSelect: () => openRoom(item.id) },
    ...threads.map((t): MenuItem => ({ id: t.id, label: t.name || '새 스레드', checked: t.id === thread?.id, onSelect: () => openRoom(roomWith(item.id, t.id)) })),
    { id: 'new', label: '새 스레드', icon: MessageCirclePlus, onSelect: () => { const t = roster.addThread(item.id); if (t) { openRoom(roomWith(item.id, t)); flushRoster(); } } },
    ...(thread ? [{ id: 'del', label: '이 스레드 지우기', icon: Trash2, danger: true, onSelect: () => { openRoom(item.id); roster.removeThread(thread.id); flushRoster(); } } satisfies MenuItem] : [])
  ];
  // 채널에서 @로 부르기
  const [at, setAt] = useState<{ from: number; q: string; i: number } | null>(null);
  const names = item.kind === 'channel' ? (item.members || []).map(id => itemOf.get(id)).filter((x): x is RoomItem => !!x) : [];
  const hits = at ? names.filter(x => x.name.toLowerCase().includes(at.q.toLowerCase())).slice(0, 8) : [];
  const look = (v: string, caret: number) => { const m = names.length ? v.slice(0, caret).match(/(?:^|\s)@([^\s@]*)$/) : null; setAt(m ? { from: caret - m[1].length - 1, q: m[1], i: 0 } : null); };
  const mention = (x: RoomItem) => { if (!at) return; const v = draft.slice(0, at.from) + '@' + x.name + ' ' + draft.slice(at.from + 1 + at.q.length); setDraft(v); setAt(null); ta.current?.focus(); };
  // 답이 늦어지면 무엇을 하는 중인지 알려 줍니다.
  const [slow, setSlow] = useState(false);
  useEffect(() => { setSlow(false); if (!pending) return; const t = setTimeout(() => setSlow(true), 2500); return () => clearTimeout(t); }, [!!pending]);
  const body = useRef<HTMLDivElement>(null), ta = useRef<HTMLTextAreaElement>(null), rec = useRef<Recog | null>(null);
  const [hearing, setHearing] = useState(false);
  // 방에 들어온 뒤에 생긴 말만 올라오는 움직임을 줍니다.
  const base = useRef(msgs.length);
  const ent = (id?: string) => id ? w.onto.entities.find(e => e.id === id) : undefined;
  // 새 말이 오면 아래로 내립니다. 답이 한 화면보다 길면 내가 한 말이 위에 오게 해서 답을 처음부터 읽게 합니다.
  useLayoutEffect(() => {
    const el = body.current; if (!el) return;
    const mine = [...el.querySelectorAll<HTMLElement>('.dk-msg.is-me')].pop();
    el.scrollTop = mine && el.scrollHeight - mine.offsetTop > el.clientHeight ? mine.offsetTop - 12 : el.scrollHeight;
  }, [msgs.length, !!pending]);
  // 입력 칸은 내용에 맞춰 네 줄까지 늘어납니다.
  useLayoutEffect(() => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 108) + 'px'; }, [draft]);
  // 고침 11: 구성원의 개인 Bot 방에서는 'Bot에게 묻기'와 '그 사람에게 말 남기기'를 고릅니다. 남긴 말과 답은 이 방에 시각과 함께 쌓입니다.
  const person = item.kind === 'aide' && !parseRoom(room).thread && w.personas.some(p => p.id === item.target?.id) ? item.target : undefined, [direct, setDirect] = useState(false), [topic, setTopic] = useState<string | undefined>(), [sending, setSending] = useState(false);
  useEffect(() => { if (!tell || !person) return; setDirect(true); setTopic(tell.about); if (tell.text) setDraft(tell.text); told?.(); setTimeout(() => ta.current?.focus({ preventScroll: true }), 60); }, [tell]);
  const dms = useMemo(() => dmsWith(w, person?.id, msgs), [w.relays, person?.id, msgs]);
  const rows = useMemo(() => { const list: ({ m: ChatMsg } | { d: Dm })[] = [...msgs.map(m => ({ m })), ...dms.map(d => ({ d }))]; return dms.length ? list.sort((a, b) => ('m' in a ? a.m.at : a.d.at).localeCompare('m' in b ? b.m.at : b.d.at)) : list; }, [msgs, dms]);
  useLayoutEffect(() => { const el = body.current; if (el && dms.length) el.scrollTop = el.scrollHeight; }, [dms.length]);
  const leave = async () => { if (sending || !person) return; const text = draft.trim(); setSending(true); const ok = await ctx.act('relay.send', { to: person.id, text, about: topic ? [topic] : [] }, nim(person.name) + '에게 남겼어요.'); setSending(false); if (ok) { setDraft(''); setTopic(undefined); } };
  const submit = () => { if (!draft.trim() || waiting) return; if (direct && person) leave(); else send(draft); };
  // 한글을 조합하는 중의 Enter는 보내지 않습니다. Shift+Enter는 줄을 바꿉니다.
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (at && hits.length && !e.nativeEvent.isComposing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt({ ...at, i: (at.i + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length }); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); mention(hits[at.i] || hits[0]); return; }
      if (e.key === 'Escape') { e.stopPropagation(); setAt(null); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };
  // 긴 글이나 표를 붙여 넣으면 입력 칸에 넣지 않고 자료로 받습니다.
  const paste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const t = e.clipboardData.getData('text');
    if (t.length > 600 || t.split('\n').filter(l => l.trim()).length >= 4) { e.preventDefault(); send('', { title: '붙여 넣은 글 · ' + w.today, text: t.slice(0, 60000), table: false }); }
  };
  // 말하기: 듣는 동안 받아 적은 말을 보여 주고, 말이 끝나면 그대로 보냅니다.
  const listen = () => {
    if (hearing) { rec.current?.stop(); return; }
    if (!SR) return;
    const r = new SR(); let heard = '';
    rec.current = r; r.lang = 'ko-KR'; r.interimResults = true; r.continuous = false;
    r.onresult = e => { heard = Array.from(e.results, x => x[0].transcript).join(''); setDraft(heard); };
    r.onerror = e => { if (['not-allowed', 'service-not-allowed'].includes(e.error)) toast('마이크를 쓸 수 있게 허용해 주세요.'); else if (!['no-speech', 'aborted'].includes(e.error)) toast('잘 듣지 못했어요. 다시 말해 주세요.'); };
    r.onend = () => { setHearing(false); rec.current = null; if (heard.trim() && !direct) send(heard.trim()); };
    setDraft(''); setHearing(true);
    try { r.start(); } catch { setHearing(false); }
  };
  useEffect(() => () => rec.current?.abort(), []);
  // 목록에서 방을 골라 들어왔으면 바로 적을 수 있게 입력 칸에 들어갑니다(휴대전화에서는 자판이 화면을 가리므로 하지 않습니다).
  useEffect(() => { if (matchMedia('(min-width: 760px)').matches && body.current?.closest('.dock')?.contains(document.activeElement)) ta.current?.focus({ preventScroll: true }); }, []);

  const last = msgs[msgs.length - 1];
  const chips = waiting || direct ? [] : last?.role === 'agent' && last.suggestions?.length ? last.suggestions.slice(0, 3) : about ? ABOUT_TIPS[about.type] || ['소개해 줘'] : msgs.length === 0 ? item.tips : [];
  const typing = draft.trim().length > 0;
  return (
    <div className={'dk-room-in' + (tint ? ' dk-tint dk-tint-' + tint : '')} style={tint ? { '--dk-me': COLOR[tint] } as CSSProperties : undefined}>
      <header className="dk-head">
        <button className="dk-ic dk-back" onClick={onBack} aria-label="대화방 목록" title="대화방 목록">{Icon.back}{others > 0 && <em>{others > 99 ? '99+' : others}</em>}</button>
        <span className="dk-head-face"><Face item={item} size={38} /></span>
        <span className="dk-head-main"><b>{item.name}</b>{threads.length ? <button type="button" className="dk-threads" aria-haspopup="menu" onClick={e => setMenu({ ...below(e.currentTarget), items: threadItems(), label: '스레드' })}><span>{thread ? thread.name || '새 스레드' : '본 대화 · 스레드 ' + threads.length}</span>▾</button> : <small className={item.bad ? 'is-bad' : ''}>{item.sub}</small>}</span>
        {item.target && item.kind !== 'me' && <button className="dk-ic" onClick={() => open(item.target!.id)} aria-label={item.target.name + ' 기록 보기'} title="기록 보기">{Icon.out}</button>}
        <button className="dk-ic" aria-label="더 보기" title="더 보기" aria-haspopup="menu" onClick={e => setMenu({ ...below(e.currentTarget), items: menuOf(toContact(item)), label: item.name })}><Ellipsis size={20} /></button>
      </header>
      <div className="dk-body" ref={body}>
        {rows.length === 0 && !pending && (
          <div className="dk-intro">
            <Face item={item} size={72} />
            <b>{item.name}</b>
            <p>{item.kind === 'me' ? '말하거나, 적거나, 파일을 던지세요.' : item.kind === 'aide' ? (person && direct ? '여기에 남긴 말은 본인에게 전해지고, 언제 보고 답했는지 기록으로 남아요.' : person ? 'Bot은 기록에서 답해요. 본인에게 할 말은 아래에서 "말 남기기"를 눌러 주세요.' : '기록에서 답해요. 본인이 아니에요.') : item.kind === 'channel' ? '그냥 말하면 알맞은 Bot이 답해요. @이름으로 부를 수도 있어요.' : item.sub || '무엇이든 물어보세요.'}</p>
          </div>
        )}
        {rows.map((row, i) => {
          const before = rows[i - 1], after = rows[i + 1], at0 = 'm' in row ? row.m.at : row.d.at, day = dayKey(at0), newDay = !before || dayKey('m' in before ? before.m.at : before.d.at) !== day;
          if ('d' in row) return <div key={row.d.key} className="dm-wrap">{newDay && <div className="dk-day" role="separator"><span>{dayLabel(at0)}</span></div>}<DmRow d={row.d} w={w} ctx={ctx} face={person?.attrs?.avatar} /></div>;
          const m = row.m, prev = before && 'm' in before ? before.m : undefined, next = after && 'm' in after ? after.m : undefined;
          // 시각은 같은 분에 이어진 말의 마지막에만 붙입니다(여러 Bot이 차례로 답해도 한 번).
          const first = newDay || !prev || who(prev) !== who(m), end = !next || next.role !== m.role || dayKey(next.at) !== day || clock(next.at) !== clock(m.at);
          return <Bubble key={m.id} m={m} first={first} end={end} day={newDay ? dayLabel(m.at) : ''} fresh={msgs.indexOf(m) >= base.current} inRoom={item.kind} ent={ent} link={link} ctx={ctx} />;
        })}
        {pending && pending.text && <div className="dk-msg is-me is-first is-new"><div className="dk-bubble">{pending.text}</div></div>}
        {pending && <div className="dk-msg is-bot is-first is-new"><span className="dk-av"><Face item={item} size={34} /></span><div className="dk-col"><span className="dk-name">{item.name}</span><div className="dk-line"><div className="dk-bubble dk-typing" role="status" aria-label={pending.reading ? '읽는 중' : '쓰는 중'}><i /><i /><i /></div>{pending.reading ? <time>읽는 중</time> : slow && <time className="dk-wait">기록을 찾아 답을 쓰는 중</time>}</div></div></div>}
      </div>
      <footer className="dk-foot">
        {at && hits.length > 0 && <div className="dk-mention bx" role="listbox" aria-label="부를 Bot">{hits.map((x, i) => <button key={x.id} type="button" role="option" aria-selected={i === at.i} className={i === at.i ? 'on' : ''} onMouseDown={e => { e.preventDefault(); mention(x); }}><Face item={x} size={24} still /><b>{x.name}</b></button>)}</div>}
        {chips.length > 0 && <div className="dk-chips">{chips.map(s => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>}
        {person && <div className="dm-mode" role="group" aria-label="누구에게"><button type="button" aria-pressed={!direct} onClick={() => setDirect(false)}>Bot에게 묻기</button><button type="button" aria-pressed={direct} onClick={() => setDirect(true)}>{nim(person.name)}에게 말 남기기</button></div>}
        {direct && topic && ent(topic) && <div className="dk-about"><Token e={ent(topic)!} size={22} bare /><span><b>{ent(topic)!.name}</b>에 대해</span><button className="dk-ic sm" onClick={() => setTopic(undefined)} aria-label="대상 지우기" title="대상 지우기">{Icon.close}</button></div>}
        {about && <div className="dk-about"><Token e={about} size={22} bare /><span><b>{about.name}</b>에 대해</span><button className="dk-ic sm" onClick={clearAbout} aria-label="대상 지우기" title="대상 지우기">{Icon.close}</button></div>}
        <form className={'dk-composer' + (hearing ? ' is-hearing' : '')} onSubmit={e => { e.preventDefault(); submit(); }}>
          <label className="dk-ic dk-clip" hidden={direct} title="파일 던지기(여러 개도 돼요)">{Icon.clip}<input type="file" multiple accept={ACCEPT + ',' + PLAN_ACCEPT} aria-label="파일 던지기" hidden onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; sendFiles(f); }} /></label>
          <textarea ref={ta} rows={1} value={draft} onChange={e => { setDraft(e.target.value); look(e.target.value, e.target.selectionStart); }} onBlur={() => setTimeout(() => setAt(null), 150)} onKeyDown={key} onPaste={paste} placeholder={hearing ? '듣는 중이에요…' : direct && person ? nim(person.name) + '에게 남길 말' : item.kind === 'me' ? '말하거나, 적거나, 파일을 던지세요' : item.kind === 'channel' ? item.name + '에 말하기' : item.name + '에게 말하기'} aria-label="메시지" maxLength={8000} disabled={waiting} />
          {SR && (!typing || hearing) && <button type="button" className={'dk-go dk-mic' + (hearing ? ' on' : '')} onClick={listen} disabled={waiting} aria-label={hearing ? '듣기 멈추기' : '말하기'} aria-pressed={hearing} title={hearing ? '듣는 중 · 누르면 멈춰요' : '말하기'}>{Icon.mic}</button>}
          {(!SR || (typing && !hearing)) && <button className="dk-go" disabled={waiting || sending || !typing} aria-label="보내기" title="보내기">{Icon.send}</button>}
        </form>
      </footer>
      {menu && <Menu at={menu} onClose={() => setMenu(null)} />}
      {kill && <KillContact c={kill} onClose={() => setKill(null)} />}
      {editing && <ChannelDialog id={item.id} onClose={() => setEditing(false)} />}
    </div>
  );
}

// 말풍선 하나. 같은 Bot이 이어 말하면 얼굴과 이름은 처음 한 번만 보여 주고, 시각은 같은 분의 마지막 말에만 붙입니다.
function Bubble({ m, first, end, day, fresh, inRoom, ent, link, ctx }: { m: ChatMsg; first: boolean; end: boolean; day: string; fresh: boolean; inRoom: Kind; ent: (id?: string) => Entity | undefined; link: (token: string) => (() => void) | undefined; ctx: Ctx }) {
  const cls = (first ? ' is-first' : '') + (fresh ? ' is-new' : '');
  const sep = day ? <div className="dk-day" role="separator"><span>{day}</span></div> : null;
  if (m.role === 'user') return (
    <>{sep}
      <div className={'dk-msg is-me' + cls}>
        {end && <time>{clock(m.at)}</time>}
        <div className="dk-bubble">{m.routine && <span className="dk-routine">정기 작업 · {m.routine}</span>}{m.about && !['aide', 'equip', 'server', 'room'].includes(inRoom) && <span className="dk-to">{m.about.name}에게</span>}{m.attachment ? <span className="dk-file">{Icon.clip}<span>{m.attachment.title}</span><small>{m.attachment.kind || m.attachment.chars.toLocaleString() + '자'}</small></span> : m.text}</div>
      </div>
    </>
  );
  const sp = m.speaker, rec = sp?.kind === 'record' ? ent(sp.id) : undefined, target = sp?.kind === 'bot' ? ent(sp.target) : undefined;
  // 답한 Bot의 얼굴과 이름입니다. 대상 Bot은 캐릭터 옆에 맡은 대상의 그림이 붙습니다. 0.12.0까지의 '기록' 화자도 그대로 보여 줍니다.
  const face = sp?.kind === 'custom' ? <GlassFace id={sp.id} size={34} title={sp.name} /> : sp?.kind === 'bot' ? <GlassFace id={sp.id} kind={sp.id === 'me' ? undefined : sp.bot || 'aide'} target={target} size={34} title={sp.name} /> : rec ? <Token e={rec} size={34} bare /> : <AgentFace id={sp?.kind === 'agent' ? sp.id : 'check'} size={34} />;
  const name = sp?.kind === 'custom' ? getRoster().bots.find(b => b.id === sp.id)?.name || sp.name || '지운 Bot' : sp?.kind === 'bot' ? botName(sp.name) : rec ? rec.name + '의 기록' : AGENT_NAMES[agentId(sp?.id || 'check')]?.name || '점검 Bot';
  // 전해 받은 말은 바로 아래 카드에 있으므로 말풍선에는 누가 전했는지만 적습니다.
  const text = m.intent === 'relay' && m.from && m.card?.kind === 'relay' ? m.text.split('\n')[0] : m.text;
  // 사람이 눌러서 돌아온 알림(확인 · 답)은 그 사람의 말이므로 '본인 아님'을 붙이지 않습니다.
  const notMe = m.intent !== 'relay' && ((sp?.kind === 'bot' && sp.bot === 'aide' && sp.id !== 'me') || rec?.type === 'person');
  return (
    <>{sep}
      <div className={'dk-msg is-bot' + cls}>
        <span className="dk-av">{first && face}</span>
        <div className="dk-col">
          {first && <span className="dk-name">{name}{m.to && <i className="dk-arrow">→ {m.to}</i>}{notMe && <em>기록에서 답함 · 본인 아님</em>}</span>}
          <div className="dk-line"><div className="dk-bubble">{withIds(text, link)}</div>{end && !m.card && <time>{clock(m.at)}</time>}</div>
          {m.refs && m.refs.length > 0 && <div className="dk-refs">{m.refs.map(x => { const e = ent(x.id); return <button key={x.id} type="button" disabled={!e} title={x.name + ' 열기'} onClick={() => ctx.open(x.id)}>{e && <Token e={e} size={20} bare />}<span className="nm">{x.name}</span></button>; })}</div>}
          {m.handoffs && m.handoffs.length > 0 && <div className="dk-hand">{m.handoffs.map(h => <button key={h.room} type="button" title={botName(h.name) + ' 방 열기'} onClick={() => window.dispatchEvent(new CustomEvent('labbing:room', { detail: h.room }))}><GlassFace id={h.room} kind={h.room === 'me' ? undefined : h.kind} size={20} still /><span>{botName(h.name)}</span><i aria-hidden="true">방 열기 ›</i></button>)}</div>}
          {m.intent === 'talk' && m.router && m.router !== 'rule' && m.router !== 'bot' && <span className={'dk-by' + (m.looked?.length ? ' is-grounded' : ' is-ungrounded')}>{m.looked?.length ? '기록 ' + m.looked.length + '건 확인 후 작성' : '연구실 기록 미조회 · 일반 설명'}</span>}
          {m.notice && <span className="dk-by dk-notice">{m.notice}</span>}
          {m.card && <div className="dk-card"><CardView card={m.card} ctx={ctx} /></div>}
          {end && m.card && <time className="dk-under">{clock(m.at)}</time>}
        </div>
      </div>
    </>
  );
}
