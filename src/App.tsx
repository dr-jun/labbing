// Labbing 0.18.0 화면입니다. 가입 · 로그인 없이 바로 예시 연구실로 들어갑니다. 들어갈 때 누구로 볼지 고르고, 그 사람에게 허가된 것만 봅니다(서버가 걸러 보냅니다).
// 틀(0.17.0, src/Shell.tsx): 왼쪽 세로 메뉴, 본문 위쪽 바(연구실 · 찾기 · 엔진 · 밝기 · 안내 · 알림 · 사람 칩 · 대화창 접기), 가운데 본문, 오른쪽에 떠 있는 대화창(src/Dock.tsx).
// 넓은 화면에서는 본문이 대화창만큼 비켜 나고, 좁은 화면에서는 대화창이 본문 위에 겹칩니다. 휴대전화에서는 대화창이 전체 화면이 되고 아래 탭으로 본문에 갑니다.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Dock, useUnread } from './Dock';
import { Access, PersonaPick } from './Access';
import { SetupWelcome, StartBlank } from './Setup';
import BotsView from './bots/BotsView';
import { SettingsView } from './AiLink';
import { Bx, type BxCtx } from './bots/ctx';
import { useRoomItems, type BotList } from './bots/items';
import { bindRoster, botApi, flushRoster, setOnWorkspace, syncRoutine, useRoster } from './bots/store';
import { hasPending } from './floorplan/planbus';
import type { BotPage } from './bots/types';
import { view } from '../shared/graph.mjs';
import { listBots, botFor } from '../shared/bots.mjs';
import { Ontology, Log, type Act } from './views';
import { NotebookView } from './Notebook';
import { UsageReport } from './Usage';
import { FACE_ON, want2, type TellTo } from './go';
import { Schedule } from './Schedule';
import { LabMap } from './Lab';
import { buildScene } from './lab/scene';
import { setToday } from './sprites';
import { Rail, TopBar, MobileTabs, type Tab, type Pop, type BotRef, type LabRef } from './Shell';
import { Palette, type Action } from './Palette';
import { Tour } from './Tour';
import { Approvals, waitingFor } from './Approvals';
import { duePhases } from '../shared/phases.mjs';
import { EvalGate, evalPick, evalStart, evalDrop, Usability } from './Usability';
import { AdvancedGuide } from './AdvancedGuide';
import { Intro, introSeen, markIntro, type IntroAction } from './Intro';
import { Choose, wantsChoose } from './Choose';
import { Ic } from './icons';
import { useTheme } from './theme';
import type { Entity, User, Workspace } from './types';
import './dock.css';
import './shell.css';

// 휴대전화 폭인지(대화창이 전체 화면이 되는 폭)
const narrow = () => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 759px)').matches;
const remember = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* 기억하지 못해도 지금 화면은 그대로 씁니다 */ } };
const recall = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };

// 아바타 편집기는 열 때 받습니다(고침 14).
const FaceEditor = lazy(() => import('./face/FaceEditor').then(m => ({ default: m.FaceEditor })));

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState(false);
  const [err, setErr] = useState('');
  // 데모라 가입 · 로그인 단계가 없습니다(0.17.0). 처음 오면 체험용 계정(하루짜리)을 받아 예시 연구실 사본으로 바로 들어갑니다.
  // 이미 들어와 있던 사람(쿠키가 살아 있음)은 그 연구실로 돌아갑니다.
  const busy = useRef(false);
  const start = async () => {
    if (busy.current) return; busy.current = true; setErr('');
    try {
      const me = await api<{ user: User | null; guest?: boolean }>('/auth/me');
      if (me.user) { setGuest(!!me.guest); setUser(me.user); }
      else { const r = await api<{ user: User }>('/auth/guest', {}); setGuest(true); setUser(r.user); }
    } catch (x) { setErr((x as Error).message); }
    finally { busy.current = false; }
  };
  useEffect(() => { start(); }, []);
  // 처음 상태로: 체험용 계정과 그 사본을 지우고 새 사본으로 다시 시작합니다.
  const reset = async () => { await api('/auth/logout', {}).catch(() => {}); setUser(null); setGuest(false); start(); };
  if (err) return <div className="boot"><div className="boot-err"><p>{err}</p><button type="button" className="primary" onClick={start}>다시 시도</button></div></div>;
  if (!user) return <div className="boot">예시 연구실을 준비하고 있어요…</div>;
  return <Lab key={user.id} user={user} guest={guest} onLogout={reset} />;
}

function Lab({ user, guest, onLogout }: { user: User; guest: boolean; onLogout: () => void }) {
  const [w, put] = useState<Workspace | null>(null);
  // 여러 요청의 답이 순서를 바꿔 와도 더 새것을 지킵니다(같은 연구실 · 같은 사람일 때).
  const setW = useCallback((next: Workspace) => put(prev => prev && prev.id === next.id && prev.persona?.id === next.persona?.id && next.rev < prev.rev ? prev : next), []);
  const [toast, setToast] = useState('');
  const [err, setErr] = useState('');
  // 대상 Bot은 온톨로지 객체에서 계산합니다(객체가 바뀔 때만 다시 셉니다).
  const g = useMemo(() => w && !w.needPersona ? view(w.onto) : null, [w?.onto]);
  const bots = useMemo(() => g ? listBots(g) as BotList : null, [g]);
  // 들어갈 수 있는 연구실(예시 연구실 · 빈 연구실에서 시작한 우리 연구실)과, 연구실 만들기 화면을 보고 있는지
  const [labs, setLabs] = useState<LabRef[]>([]), [making, setMaking] = useState(false);
  const loadLabs = async () => { const list = await api<LabRef[]>('/workspaces'); setLabs(list); return list; };
  const goLab = async (id: string) => { try { await flushRoster(); setW(await api<Workspace>('/workspaces/' + id)); remember('labbing.lab', id); setMaking(false); } catch (x) { setToast((x as Error).message); } };
  useEffect(() => {
    (async () => {
      // 초대 링크로 들어왔으면 먼저 참여합니다.
      const q = new URLSearchParams(location.search), invite = q.get('invite');
      let target: string | null = q.get('lab') || recall('labbing.lab');
      if (invite) { try { target = (await api<{ workspaceId: string }>('/invitations/accept', { token: invite })).workspaceId; history.replaceState(null, '', '/'); } catch (x) { setToast((x as Error).message); } }
      const list = await loadLabs();
      const pick = list.find(x => x.id === target) || list.find(x => x.demo) || list[0];
      if (pick) setW(await api<Workspace>('/workspaces/' + pick.id));
    })().catch(x => setErr((x as Error).message));
  }, []);
  // 시작 인트로: 아직 누구로 볼지 고르지 않은 사람에게 한 번, 그리고 '인트로 다시 보기'를 눌렀을 때 나옵니다. 네 단추: 미션 시작 · 둘러보기 · 다른 사람 · 우리 연구실
  const [again, setAgain] = useState(false), [going, setGoing] = useState(false), [, seen] = useState(0), [chose, setChose] = useState(false);
  useEffect(() => { const on = () => setAgain(true); window.addEventListener('labbing:intro', on); return () => window.removeEventListener('labbing:intro', on); }, []);
  // 빈 연구실 만들기: 만들면 책임자로 바로 들어갑니다.
  const makeBlank = async (v: { name: string; pi: string; topic: string; replace?: boolean }) => { const made = await api<Workspace>('/workspaces/blank', v); await loadLabs(); remember('labbing.lab', made.id); setW(made); setMaking(false); };
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);
  // 누구로 볼지 고릅니다. 고르면 서버가 그 사람에게 허가된 것만 보내고, 대화도 그 사람의 것으로 바뀝니다. 비우면 고르는 화면으로 돌아갑니다.
  const enter = useCallback(async (personId: string | null) => {
    if (!w) return;
    try { await flushRoster(); setW(await api<Workspace>('/workspaces/' + w.id + '/persona', { personId })); }
    catch (x) { setToast((x as Error).message); }
  }, [w?.id, setW]);
  const first = !!w && !!w.needPersona && w.demo && !introSeen(w.id) && !new URLSearchParams(location.search).get('chat');
  const lead = w?.personas.find(p => p.class === '교수');
  // ?mode=browse / ?mode=own 직접 진입 지원
  useEffect(() => {
    const mode = new URLSearchParams(location.search).get('mode');
    if (!first || !w || !mode || going) return;
    if (mode === 'own') { evalDrop(); markIntro(w.id); setChose(true); setMaking(true); }
    else if (mode === 'browse' && lead) { evalDrop(); setGoing(true); enter(lead.id).finally(() => { markIntro(w.id); setChose(true); setGoing(false); }); }
  }, [first, w?.id, lead?.id]);
  if (err) return <div className="boot">{err}</div>;
  if (!w) return <div className="boot">연구실을 불러오는 중입니다…</div>;
  const note = toast && <div className="toast" role="status">{toast}</div>;
  const mine = labs.find(x => x.blank && x.id !== w.id);
  // 처음 들어온 사람에게는 게임형 미션 데모 · 실험실 살펴보기(일반 데모) · 우리 랩 만들기 중 고르게 합니다(src/Choose.tsx).
  if (first && !again && !making && !chose && wantsChoose()) {
    const browse = async () => {
      if (going) return;
      evalDrop();
      if (!lead) { markIntro(w.id); setChose(true); return; }
      setGoing(true);
      await enter(lead.id);
      markIntro(w.id);
      setChose(true);
      setGoing(false);
      setToast('자유 살펴보기 모드예요. 왼쪽 메뉴와 Bot 방에서 모든 기능을 둘러볼 수 있어요.');
    };
    return <><Choose
      onMission={() => setChose(true)}
      onBrowse={browse}
      onOwn={() => { evalDrop(); markIntro(w.id); setChose(true); setMaking(true); }}
      onOther={() => { evalDrop(); markIntro(w.id); setChose(true); }}
      blank={mine ? { name: mine.name, open: () => { evalDrop(); markIntro(w.id); setChose(true); goLab(mine.id); } } : undefined}
      wait={going ? '연구실로 들어가고 있어요…' : undefined}
    />{note}</>;
  }
  if (again || (first && !making)) {
    const done = () => { markIntro(w.id); setAgain(false); setGoing(false); seen(n => n + 1); };
    const go = async (a: IntroAction) => {
      if (going) return;
      if (a === 'own') { evalDrop(); done(); setMaking(true); return; }
      if (a === 'other' || !lead) { const back = !w.needPersona; done(); if (back && a === 'other') await enter(null); return; }
      // 교수로 들어갑니다. 이미 교수로 보고 있으면 그대로 두고 미션만 엽니다.
      if (a === 'start') evalStart(); else evalDrop();
      if (w.needPersona || w.persona.id !== lead.id) { setGoing(true); await enter(lead.id); }
      done();
    };
    return <><Intro onAction={go} wait={going ? '김 교수로 들어가고 있어요…' : undefined} />{note}</>;
  }
  if (making) return <><StartBlank onMake={makeBlank} onBack={() => setMaking(false)} has={labs.some(x => x.blank)} />{note}</>;
  if (w.needPersona) return <><PersonaPick lab={w.name} personas={w.personas} onPick={id => { evalPick(w.personas, id); enter(id); }} onLogout={onLogout} user={guest ? '' : user.name} onBlank={() => setMaking(true)} blank={mine ? { name: mine.name, open: () => goLab(mine.id) } : undefined} onIntro={w.demo ? () => setAgain(true) : undefined} /><EvalGate personas={w.personas} enter={enter} />{note}</>;
  if (!g || !bots) return <div className="boot">연구실을 불러오는 중입니다…</div>;
  // 오늘은 서버가 정합니다(예시 연구실은 기록이 멈춘 기준일, 빈 연구실은 오늘). 화면의 교정 · 유효기간 · 오늘 일정 계산이 모두 이 날짜를 따릅니다.
  setToday(w.today);
  // 다른 사람으로 바꾸면 틀을 새로 그립니다(본문은 연구실, 방은 개인 Bot 방에서 다시 시작합니다).
  return <><Main key={w.id + w.persona.id} labs={labs} goLab={goLab} newBlank={() => setMaking(true)} w={w} setW={setW} g={g} bots={bots} guest={guest} userName={user.name} onLogout={onLogout} enter={enter} toast={setToast} />{note}</>;
}

type G = ReturnType<typeof view>;
function Main({ w, setW, g, bots, guest, userName, onLogout, enter, toast, labs, goLab, newBlank }: {
  labs: LabRef[]; goLab: (id: string) => void; newBlank: () => void; w: Workspace; setW: (w: Workspace) => void; g: G; bots: BotList; guest: boolean; userName: string; onLogout: () => void; enter: (id: string | null) => void; toast: (t: string) => void;
}) {
  // 만든 Bot · 채널 · 설정(사람마다)을 싣습니다. 서버가 연구실을 새로 보내면(루틴 실행 등) 화면에 반영합니다.
  bindRoster(w);
  const solo = useMemo(() => new URLSearchParams(location.search).get('chat'), []);
  const [tab, setTab] = useState<Tab>('lab');
  const [botPage, setBotPage] = useState<BotPage>({ page: 'list' });
  const [focus, setFocus] = useState<string | undefined>();
  // 대화창: 열림 · 닫힘은 이 브라우저가 기억합니다. 처음에는 열려 있고, 휴대전화에서는 늘 대화가 첫 화면입니다.
  const [dock, setDockState] = useState(() => !!solo || narrow() || recall('labbing.dock') !== '0');
  const setDock = (v: boolean) => { setDockState(v); remember('labbing.dock', v ? '1' : '0'); };
  // 지금 들어가 있는 방(null이면 대화방 목록)과, 개인 Bot · 역할 Bot · 시약 Bot에게 물을 때의 대상 객체
  const [room, setRoom] = useState<string | null>(solo || 'me');
  const [about, setAbout] = useState<string | undefined>();
  // 위쪽 바의 작은 창 · 찾기 창 · 둘러보기 · 왼쪽 메뉴 접기
  const [pop, setPop] = useState<Pop>(null);
  const [finding, setFinding] = useState(false);
  const [touring, setTouring] = useState(false);
  const [slim, setSlimState] = useState(() => recall('labbing.rail') === 'slim');
  const setSlim = (v: boolean) => { setSlimState(v); remember('labbing.rail', v ? 'slim' : 'wide'); };
  const { theme, toggle } = useTheme();
  const foldRef = useRef<HTMLButtonElement>(null);
  const byId = g.byId as Map<string, Entity>, me = byId.get(w.persona.id);
  // 새 답은 틀에서 한 번만 셉니다(대화창 안 · 접기 단추의 배지 · 알림 종이 같은 수를 씁니다). 보고 있는 방은 읽은 것으로 칩니다.
  const { unread, markRead, rooms: unreadRooms, total } = useUnread(w, dock && room ? room : '');
  const items = useRoomItems(w, bots, byId), itemOf = useMemo(() => new Map(items.map(x => [x.id, x])), [items]);
  const fillRef = useRef<((t: string) => void) | null>(null);
  useEffect(() => { syncRoutine(w); }, [w]);
  useEffect(() => { setOnWorkspace(next => { if (next.id === w.id) setW(next); }); }, [w.id]);
  // 루틴: 이 화면이 열려 있는 동안 정한 때가 되면 서버에 알려 실행합니다. 닫혀 있던 사이에 지난 것은 열 때 한 번 실행됩니다.
  const routineAt = useRoster(s => s.routineAt);
  useEffect(() => {
    if (!routineAt) return;
    let off = false;
    const t = setTimeout(() => { if (!off) botApi.tick().catch(() => {}); }, Math.min(Math.max(routineAt - Date.now() + 800, 1500), 2147000000));
    return () => { off = true; clearTimeout(t); };
  }, [routineAt]);
  // 방 번호 → Bot 이름 · 종류(알림 · 찾기 창에서 얼굴과 이름을 그립니다). 내 기록의 Bot은 곧 개인 Bot입니다.
  const botIndex = useMemo(() => new Map<string, BotRef>(items.map(x => [x.id, { name: x.name, kind: x.kind, target: x.target?.id }])), [items]);
  // 왼쪽 메뉴 '연구실'의 숫자는 연구실 화면 머리말의 '확인할 것'과 같은 셈입니다(src/lab/scene.ts).
  const labCount = useMemo(() => { try { return w.layout ? buildScene(w, w.layout, false).issues : 0; } catch { return 0; } }, [w]);
  // 본문의 화면을 바꾸면 맨 위에서 시작합니다.
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);
  // ⌘K(Ctrl K)로 찾기 창을 엽니다.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setPop(null); setFinding(f => !f); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // 카드와 본문의 버튼은 모두 이 길로 갑니다. 서버가 바꾼 뒤 Bot이 이어서 말합니다(카드를 누른 방에, 본문에서 눌렀으면 개인 Bot 방에).
  const act = async (type: string, payload: Record<string, unknown>, done?: string, inRoom?: string) => {
    try { const r = await api<{ result: string; workspace: Workspace }>('/workspaces/' + w.id + '/actions', { type, payload, chat: true, room: inRoom && inRoom !== 'me' ? inRoom : undefined }); setW(r.workspace); if (done) toast(done); return r.result; }
    catch (x) { toast((x as Error).message); return null; }
  };
  // 객체를 열면 본문이 그 객체로 갑니다(답 속의 객체 · 찾기 창 · 알림). 대화창은 그대로 두고, 휴대전화에서는 본문으로 넘어갑니다.
  const open = (id: string) => { setFocus(id); setTab('graph'); if (narrow()) setDockState(false); };
  // 본문에서 객체를 누르면 대화창이 열리며 그 객체를 맡은 Bot의 방으로 들어갑니다. 맡은 Bot이 없는 객체(그림 · 과제 등)는 개인 Bot 방에서 그 객체를 두고 묻습니다.
  const talk = (id: string) => {
    const e = byId.get(id), bot = e && botFor(e, g) as { bot: string; id: string } | null;
    if (!e) return;
    if (bot && bot.bot !== 'stock') { setRoom(e.id === w.persona.id ? 'me' : e.id); setAbout(undefined); }
    else { setRoom(bot ? bot.id : 'me'); setAbout(e.id); }
    setDock(true);
  };
  const openRoom = (id: string) => { setRoom(id === w.persona.id ? 'me' : id); setAbout(undefined); setDock(true); };
  // 화면 바꾸기. 휴대전화에서는 대화가 화면을 덮고 있으므로 본문으로 넘어갑니다.
  const go = (t: Tab) => { if (t === 'bots' && tab === 'bots') setBotPage({ page: 'list' }); setTab(t); if (narrow()) setDockState(false); };
  // 설정(AI 연결)은 왼쪽 메뉴 · 사람 칩 · 엔진 창 · 찾기 창 · Bot 설정의 모델 줄에서 엽니다.
  // 고침 11: 실험노트 · 시약 사용 보고서 · 지도에서 사람 찾기 · 사람에게 말 남기기 · 관계도의 자리로 바로 가기(src/go.ts)
  const [note, setNote] = useState<{ id?: string; filter?: string } | null>(null), [report, setReport] = useState<{ months?: number; project?: string } | null>(null), [tell, setTell] = useState<TellTo | null>(null), [facing, setFacing] = useState(''), [spot, setSpot] = useState<{ area?: string; sub?: string; progress?: boolean } | null>(null);
  const tellTo = (o: TellTo) => { if (o.to === w.persona.id) return; setRoom(o.to); setAbout(undefined); setTell({ ...o }); setDock(true); };
  useEffect(() => {
    const leave = () => { if (narrow()) setDockState(false); };
    const on: Record<string, (d: never) => void> = {
      note: (d: { id?: string; filter?: string }) => { setNote(d); setTab('notebook'); leave(); }, usage: (d: { months?: number; project?: string }) => setReport(d || {}), face: (d: string) => { setPop(null); setFacing(d); }, tell: (d: TellTo) => tellTo(d),
      person: (d?: string) => { want2.put(d || ''); setTab('lab'); leave(); window.dispatchEvent(new Event('labbing:locate')); }, area: (d: { area?: string; sub?: string; progress?: boolean }) => { setFocus(undefined); setSpot({ ...d }); setTab('graph'); leave(); },
      approve: () => { setTab('approve'); leave(); }, schedule: () => { setTab('schedule'); leave(); }
    };
    const subs = Object.entries(on).map(([k, f]) => { const h = (e: Event) => f((e as CustomEvent).detail as never); window.addEventListener('labbing:go-' + k, h); return () => window.removeEventListener('labbing:go-' + k, h); });
    return () => subs.forEach(f => f());
  });
  // 태블릿 너비에서는 대화창이 본문을 덮습니다. 본문에서 하는 미션이 시작되면 닫습니다(src/Usability.tsx).
  useEffect(() => { const off = () => setDockState(false); window.addEventListener('labbing:undock', off); return () => window.removeEventListener('labbing:undock', off); }, []);
  const openSettings = () => { setTab('settings'); if (narrow() || matchMedia('(max-width: 1179px)').matches) setDockState(false); };
  useEffect(() => { window.addEventListener('labbing:settings', openSettings); return () => window.removeEventListener('labbing:settings', openSettings); });
  const openBots = (p: BotPage) => { setBotPage(p); setTab('bots'); if (narrow() || matchMedia('(max-width: 1179px)').matches) setDockState(false); };
  // 빈 연구실의 첫 화면. 방이 생기거나 도면을 올리면 지도로 바뀝니다.
  const [mapOn, setMapOn] = useState(() => hasPending());
  // 전한 말 카드의 '○○으로 들어가 보기'(체험에서 받는 사람의 화면을 바로 봅니다)
  useEffect(() => { const on = (e: Event) => enter((e as CustomEvent<string>).detail); window.addEventListener('labbing:enter', on); return () => window.removeEventListener('labbing:enter', on); });
  useEffect(() => { const on = () => setMapOn(true); window.addEventListener('labbing:plan', on); return () => window.removeEventListener('labbing:plan', on); }, []);
  const welcome = !!w.setup && !mapOn && Object.keys(w.layout?.rooms || {}).length === 0;
  const [model, setModel] = useState('생성 모델(Claude API)');
  // 글 쓰는 모델의 이름: 설정 > AI 연결에서 내 구독으로 바꾸면 다시 읽습니다.
  useEffect(() => { const load = () => api<{ model: string }>('/health').then(h => setModel(h.model)).catch(() => {}); load(); window.addEventListener('labbing:engine', load); return () => window.removeEventListener('labbing:engine', load); }, []);
  const bx: BxCtx = { w, items, itemOf, room, openRoom: id => { setRoom(id); setAbout(undefined); if (id) setDock(true); }, openBots, toast };
  // 권한 화면은 책임자로 들어갔을 때만 있습니다.
  const tabs: [Tab, string][] = [['lab', '연구실'], ['schedule', '일정'], ['approve', '승인'], ['notebook', '실험노트'], ['graph', '관계도'], ['bots', 'Bot'], ['log', '기록'], ...(w.lead ? [['access', '권한'] as [Tab, string]] : []), ['settings', '설정']];
  const now = tabs.some(([k]) => k === tab) ? tab : 'lab';
  // 찾기 창의 행동: 지금 앱에 실제로 있는 것만 둡니다.
  const actions: Action[] = [
    { key: 'persona', title: '누구로 볼지 바꾸기', words: '사람 다른 권한 보기', icon: <Ic name="people" size={18} />, run: () => setPop('persona') },
    ...(FACE_ON ? [{ key: 'face', title: '내 아바타 꾸미기', sub: '눈 · 코 · 입 · 머리 · 안경 · 옷', words: '얼굴 아바타 프로필 사진 캐릭터 안경 선글라스 수염 모자 꾸미기', icon: <Ic name="pen" size={18} />, run: () => setFacing(w.persona.id) }] : []),
    { key: 'theme', title: theme === 'dark' ? '밝게 보기' : '어둡게 보기', words: '밝기 테마 다크 라이트 어둡게 밝게', icon: <Ic name={theme === 'dark' ? 'sun' : 'moon'} size={18} />, run: toggle },
    { key: 'import', title: '표 가져오기', sub: '파일 고르기', words: '엑셀 csv xlsx 재고표 명부 장비 목록 파일 던지기', icon: <Ic name="table" size={18} />, run: () => window.dispatchEvent(new Event('labbing:pick-files')) },
    { key: 'people', title: '누가 어디에서 뭐 하나', sub: '근무 현황', words: '출근 재택 휴가 사람 위치 구성원 현황', icon: <Ic name="people" size={18} />, run: () => { want2.put(''); setTab('lab'); if (narrow()) setDockState(false); window.dispatchEvent(new Event('labbing:locate')); } },
    { key: 'usage', title: '시약 사용 보고서', sub: '월별 · 과제별', words: '시약 자주 안 쓰는 사용량 재고 정리 표 리포트', icon: <Ic name="chart" size={18} />, run: () => setReport({}) },
    { key: 'progress', title: '과제별 진행 보기', sub: '원고 · 계획서 · 보고서', words: '논문 원고 섹션 진행 상황 마감 과제 프로젝트', icon: <Ic name="board" size={18} />, run: () => { setFocus(undefined); setSpot({ progress: true }); go('graph'); } },
    { key: 'rooms', title: 'Bot 방 열기', sub: '대화방 목록', words: '대화 메신저 봇', icon: <Ic name="chat" size={18} />, run: () => { setRoom(null); setAbout(undefined); setDock(true); } },
    { key: 'newbot', title: '새 Bot 만들기', words: '봇 에이전트 추가 비서', icon: <Ic name="chat" size={18} />, run: () => openBots({ page: 'new' }) },
    { key: 'ai', title: 'AI 연결', sub: '내 Claude Code · Codex 구독으로 쓰기', words: '설정 구독 모델 claude codex 클로드 코덱스 연결 프로그램 브리지 api', icon: <Ic name="gear" size={18} />, run: openSettings },
    { key: 'botlist', title: '추천 Bot 보기', words: '봇 목록 에이전트', icon: <Ic name="chat" size={18} />, run: () => openBots({ page: 'list' }) },
    { key: 'blank', title: labs.some(x => x.blank) ? '우리 랩 다시 만들기' : '우리 랩 만들기', sub: '빈 연구실에서 10단계로 시작', words: '우리 랩 만들기 시작 안내 온보딩 새 연구실 빈 연구실', icon: <Ic name="plus" size={18} />, run: newBlank },
    { key: 'fold', title: dock ? '대화창 접기' : '대화창 펴기', words: '대화 메신저', icon: <Ic name="foldRight" size={18} />, run: () => setDock(!dock) },
    { key: 'tour', title: '둘러보기', words: '안내 도움말 사용법', icon: <Ic name="compass" size={18} />, run: () => setTouring(true) },
    { key: 'eval', title: '초보자 가이드 (미션 10개)', sub: '이야기를 따라 핵심 체험 · 15분 안쪽', words: '초보 평가 설문 sus 사용성 테스트 미션 가이드', icon: <Ic name="check" size={18} />, run: () => window.dispatchEvent(new Event('labbing:eval')) },
    { key: 'advanced', title: '심화 가이드 (전체 기능 6가지)', sub: '권한 · 실험노트 · 소통 · 논문 비교 · 보고서 · 내 연구실', words: '심화 고급 가이드 기능 체험 권한 실험노트 논문 비교', icon: <Ic name="compass" size={18} />, run: () => window.dispatchEvent(new Event('labbing:advanced')) },
    guest ? { key: 'reset', title: '처음 상태로', sub: '바꾼 것을 지워요', words: '초기화 리셋 새로', icon: <Ic name="reset" size={18} />, run: onLogout }
      : { key: 'logout', title: '로그아웃', words: '나가기', icon: <Ic name="out" size={18} />, run: onLogout }
  ];
  const dockEl = <Dock w={w} g={g as unknown as { byId: Map<string, Entity> }} botTotal={bots.total} setW={setW} act={act} open={open} toast={toast} isOpen={solo ? true : dock} setOpen={setDock} room={room} setRoom={setRoom} about={about} setAbout={setAbout} unread={unread} markRead={markRead} total={total} foldTo={foldRef} fillRef={fillRef} tell={tell} told={() => setTell(null)} />;
  // 새 창에서 연 대화
  if (solo) return <Bx.Provider value={{ ...bx, openBots: () => { window.opener?.focus?.(); toast('Bot 설정은 원래 창에서 열어 주세요.'); } }}><div className="solo">{dockEl}</div></Bx.Provider>;
  const duePhaseCount = useMemo(() => duePhases(w.phases || [], w.today).length, [w.phases, w.today]);
  return (
    <Bx.Provider value={bx}>
    <div className={'shell' + (dock ? ' has-dock' : '') + (slim ? ' is-slim' : '')}>
      <Rail tabs={tabs} now={now} go={go} badge={{ lab: labCount, schedule: duePhaseCount, approve: waitingFor(w).length, notebook: w.notebook?.todo || 0 }} slim={slim} setSlim={setSlim} w={w} labs={labs} goLab={goLab} newBlank={newBlank} />
      <div className="col">
        <TopBar w={w} me={me} byId={byId} bots={botIndex} guest={guest} userName={userName} onReset={onLogout} enter={id => enter(id)} labs={labs} goLab={goLab} newBlank={newBlank}
          theme={theme} toggleTheme={toggle} pop={pop} setPop={setPop} openFind={() => { setPop(null); setFinding(true); }} startTour={() => setTouring(true)}
          unreadRooms={unreadRooms} total={total} openRoom={openRoom} open={open} dock={dock} toggleDock={() => setDock(!dock)} foldRef={foldRef} openSettings={openSettings} />
        <div className="work">
          <main className="page wide">
            {now === 'lab' && (welcome ? <SetupWelcome w={w} openChat={() => { setRoom('setup'); setDock(true); }} fill={t => fillRef.current?.(t)} /> : <LabMap w={w} talk={talk} act={act as Act} />)}
            {now === 'schedule' && <Schedule w={w} open={open} act={act as Act} tell={(to, about, text) => tellTo({ to, about, text })} />}
            {now === 'approve' && <Approvals w={w} act={act as Act} open={open} />}
            {now === 'notebook' && <NotebookView w={w} act={act as Act} open={open} pick={note} onPick={() => {}} tell={(to, about, text) => tellTo({ to, about, text })} plan={() => { setRoom('me'); setAbout(undefined); setDock(true); setTimeout(() => fillRef.current?.('다음 실험 준비해 줘: '), 60); }} toast={toast} />}
            {now === 'graph' && <Ontology w={w} focus={focus} setFocus={setFocus} talk={talk} want={spot} />}
            {now === 'bots' && <BotsView page={botPage} model={model} />}
            {now === 'log' && <Log w={w} open={open} />}
            {now === 'access' && <Access w={w} act={act as Act} />}
            {now === 'settings' && <SettingsView toast={toast} />}
          </main>
        </div>
      </div>
      {dockEl}
      {/* 휴대전화: 아래 탭. 대화가 첫 화면이고, 나머지는 본문으로 갑니다. */}
      <MobileTabs tabs={tabs} now={now} dock={dock} go={go} openChat={() => setDockState(true)} total={total} me={me} />
      <Palette open={finding} setOpen={setFinding} w={w} byId={byId} bots={botIndex} tabs={tabs} go={go} openObj={open} openRoom={openRoom} actions={actions} enter={id => enter(id)} />
      <Tour on={touring} done={() => setTouring(false)} />
      {facing && <Suspense fallback={null}><FaceEditor w={w} id={facing} setW={setW} toast={toast} close={() => setFacing('')} /></Suspense>}
      {report && <UsageReport w={w} start={report} close={() => setReport(null)} open={open} />}
      <Usability w={w} enter={id => enter(id)} go={go} newBlank={newBlank} toast={toast} />
      <AdvancedGuide w={w} tab={now} reportOpen={!!report} enter={id => enter(id)} go={go} newBlank={newBlank} />
    </div>
    </Bx.Provider>
  );
}
