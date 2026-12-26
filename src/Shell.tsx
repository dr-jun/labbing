// 앱 틀(0.17.0): 왼쪽 세로 메뉴 · 본문 위쪽 바 · 휴대전화의 아래 탭.
// 위쪽 바는 왼쪽에 연구실 이름과 날짜, 가운데에 찾기 칸, 오른쪽에 엔진 점 · 밝기 · 안내 · 알림 · 사람 칩 · 대화창 접기 단추를 둡니다.
// 화면에 나오는 숫자와 상태는 모두 실제 자료(점검 결과 · 새 답 · /api/health)에서 옵니다. 없는 기능은 보여 주지 않습니다.
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { api } from './api';
import { Ic, type IconName } from './icons';
import { AgentFace, BotFace, ownFace, spriteSrc, Token } from './sprites';
import { FaceOf, GlassFace } from './bots/Face';
import { msgsIn } from './Dock';
import { expiringLots, leftText, usedLine } from './Usage';
import { duePhases } from '../shared/phases.mjs';
import { FACE_ON, nav } from './go';
import { josa, nim } from '../shared/text.mjs';
import type { Entity, Issue, Persona, Workspace } from './types';
import type { Theme } from './theme';
import { EN, switchLang } from './i18n';

export type Tab = 'lab' | 'schedule' | 'approve' | 'notebook' | 'graph' | 'bots' | 'log' | 'access' | 'settings';
export type Pop = 'engine' | 'help' | 'bell' | 'persona' | null;
export type BotRef = { name: string; kind: string; target?: string };
export const TAB_ICON: Record<Tab, IconName> = { lab: 'lab', schedule: 'schedule', approve: 'approve', notebook: 'note', graph: 'graph', bots: 'chat', log: 'log', access: 'access', settings: 'gear' };
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const KEY_FIND = MAC ? '⌘K' : 'Ctrl K';
const n99 = (n: number) => n > 99 ? '99+' : String(n);

// 사람 얼굴(구성원 그림)
export const PersonFace = ({ avatar, size = 28 }: { avatar?: string; size?: number }) => <span className="token is-person" style={{ width: size, height: size }}><img className={ownFace(avatar)} src={spriteSrc(avatar)} alt="" width={size} height={size} /></span>;

// 바꿀 수 있는 사람에게는 얼굴이 단추가 됩니다(아바타 편집기).
export const EditFace = ({ avatar, size, name, go, quiet }: { avatar?: string; size: number; name: string; go: () => void; quiet?: boolean }) => <button type="button" className={'face-edit' + (quiet ? ' is-quiet' : '')} onClick={go} aria-label={name + ' 아바타 꾸미기'} title="아바타 꾸미기"><PersonFace avatar={avatar} size={size} /><i><Ic name="pen" size={11} /></i></button>;

// Bot의 얼굴: 개인 Bot은 내 얼굴을, 대상 Bot은 맡은 대상의 그림을 작게 붙입니다.
export function BotAvatar({ id, bots, byId, size = 32 }: { id: string; bots: Map<string, BotRef>; byId: Map<string, Entity>; size?: number }) {
  const b = bots.get(id.split('~')[0]);
  if (!b) return <AgentFace id="check" size={size} />;
  if (b.kind === 'role') return <AgentFace id={id} size={size} />;
  if (b.kind === 'custom' || b.kind === 'channel') return <FaceOf id={id.split('~')[0]} size={size} />;
  return <GlassFace id={id.split('~')[0]} kind={b.kind === 'me' ? undefined : b.kind} target={b.target ? byId.get(b.target) : undefined} size={size} title={b.name} />;
}

// 위쪽 바의 작은 창(엔진 · 안내 · 알림 · 사람). 바깥을 누르거나 Esc를 누르면 닫힙니다.
type Trigger = { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'dialog' };
function Popover({ id, pop, setPop, button, children, className = '', label }: { id: Exclude<Pop, null>; pop: Pop; setPop: (p: Pop) => void; button: (t: Trigger) => ReactNode; children: ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null), on = pop === id;
  useEffect(() => {
    if (!on) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setPop(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPop(null); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [on]);
  return (
    <div className="pop-wrap" ref={ref} data-tour={id}>
      {button({ onClick: () => setPop(on ? null : id), 'aria-expanded': on, 'aria-haspopup': 'dialog' })}
      {on && <div className={'pop ' + className} role="dialog" aria-label={label}>{children}</div>}
    </div>
  );
}

// ───────── 왼쪽 세로 메뉴 ─────────
// 묶음: 오늘(연구실 · 일정) · 지식(온톨로지) · 관리(기록 · 권한 · 설정). 권한은 책임자일 때만 있습니다. 설정(0.21.0)에는 AI 연결이 있습니다.
const GROUPS: { label: string; tabs: Tab[] }[] = [{ label: '오늘', tabs: ['lab', 'schedule', 'approve'] }, { label: '지식', tabs: ['notebook', 'graph'] }, { label: '도우미', tabs: ['bots'] }, { label: '관리', tabs: ['log', 'access', 'settings'] }];
export function Rail({ tabs, now, go, badge, slim, setSlim, w, labs, goLab, newBlank }: { tabs: [Tab, string][]; now: Tab; go: (t: Tab) => void; badge: Partial<Record<Tab, number>>; slim: boolean; setSlim: (v: boolean) => void; w: Workspace; labs: LabRef[]; goLab: (id: string) => void; newBlank: () => void }) {
  const label = new Map(tabs);
  const mine = labs.find(x => x.blank && x.id !== w.id);
  const demoLab = labs.find(x => x.demo && x.id !== w.id);
  return (
    <nav className="rail" aria-label="화면" data-tour="rail">
      <div className="rail-logo"><img src="/labbing-trio.webp" alt="" width={34} height={29} style={{ objectFit: 'contain' }} /><b>Labbing</b></div>
      {w.blank && demoLab ? (
        <button type="button" className="rail-own is-demo" onClick={() => goLab(demoLab.id)} title="예시 연구실로 돌아가기" aria-label="예시 연구실로 돌아가기">
          <Ic name="lab" size={18} /><span>예시 연구실</span>
        </button>
      ) : mine ? (
        <button type="button" className="rail-own" onClick={() => goLab(mine.id)} title={mine.name} aria-label={mine.name}>
          <Ic name="lab" size={18} /><span>우리 랩</span>
        </button>
      ) : (
        <button type="button" className="rail-own" onClick={newBlank} title="빈 연구실에서 우리 랩을 10단계로 만들어요" aria-label="우리 랩 만들기">
          <Ic name="plus" size={18} /><span>우리 랩 만들기</span>
        </button>
      )}
      <div className="rail-scroll">
        {GROUPS.map(g => {
          const items = g.tabs.filter(t => label.has(t));
          if (!items.length) return null;
          return (
            <div className="rail-group" key={g.label}>
              <span className="rail-label">{g.label}</span>
              {items.map(t => (
                <button key={t} className={'rail-item' + (now === t ? ' on' : '')} onClick={() => go(t)} aria-current={now === t ? 'page' : undefined} title={label.get(t)}>
                  <Ic name={TAB_ICON[t]} /><span>{label.get(t)}</span>{!!badge[t] && <em aria-label={'확인할 것 ' + badge[t]}>{n99(badge[t]!)}</em>}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <button className="rail-item rail-fold" onClick={() => setSlim(!slim)} aria-label={slim ? '메뉴 펴기' : '메뉴 접기'} title={slim ? '메뉴 펴기' : '메뉴 접기'}><Ic name={slim ? 'openLeft' : 'foldLeft'} /><span>메뉴 접기</span></button>
    </nav>
  );
}

// ───────── 위쪽 바 ─────────
type Health = { ok: boolean; version: string; public: boolean; ai: boolean; jev: boolean; model: string; judge: string; writer?: 'api' | 'claude' | 'codex'; aiLeft?: number; aiCap?: number; privacy?: { mask: boolean; today: number } };
const dayText = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });

export type LabRef = { id: string; name: string; demo: boolean; blank?: boolean };
export type TopProps = {
  w: Workspace; me?: Entity; byId: Map<string, Entity>; bots: Map<string, BotRef>;
  guest: boolean; userName: string; onReset: () => void; enter: (personId: string) => void; labs: LabRef[]; goLab: (id: string) => void; newBlank: () => void;
  theme: Theme; toggleTheme: () => void; pop: Pop; setPop: (p: Pop) => void; openFind: () => void; startTour: () => void;
  unreadRooms: { id: string; n: number }[]; total: number; openRoom: (id: string) => void; open: (id: string) => void;
  dock: boolean; toggleDock: () => void; foldRef: RefObject<HTMLButtonElement | null>; openSettings: () => void;
};

export function TopBar(p: TopProps) {
  const { w, pop, setPop } = p;
  const today = w.today;
  const mine = p.labs.find(x => x.blank && x.id !== w.id);
  const demoLab = p.labs.find(x => x.demo && x.id !== w.id);
  return (
    <header className="top">
      <div className="tb-lab" title={w.demo ? '예시 연구실의 오늘은 ' + w.today + '로 고정되어 있어요' : undefined}>
        <b>{w.name}</b><time dateTime={today}>{dayText(today)}</time>
      </div>
      {w.blank && demoLab ? (
        <button type="button" className="tb-own is-demo" onClick={() => p.goLab(demoLab.id)} title="예시 연구실로 돌아가기" aria-label="예시 연구실로 돌아가기">
          <Ic name="lab" size={16} /><span>예시 연구실</span>
        </button>
      ) : mine ? (
        <button type="button" className="tb-own" onClick={() => p.goLab(mine.id)} title={mine.name} aria-label={mine.name}>
          <Ic name="lab" size={16} /><span>우리 랩</span>
        </button>
      ) : (
        <button type="button" className="tb-own" onClick={p.newBlank} title="우리 랩 만들기" aria-label="우리 랩 만들기">
          <Ic name="plus" size={16} /><span>우리 랩 만들기</span>
        </button>
      )}
      <button className="tb-find" onClick={p.openFind} data-tour="find" aria-label={'기록, 화면, 행동 찾기 ' + KEY_FIND}>
        <Ic name="search" size={17} /><span>기록, 화면, 행동 찾기</span><kbd>{KEY_FIND}</kbd>
      </button>
      <div className="tb-tools">
        <Engine pop={pop} setPop={setPop} openSettings={p.openSettings} />
        <button className="tb-ic tb-lang" data-i18n-skip onClick={() => switchLang(EN ? 'ko' : 'en')} aria-label={EN ? '한국어로 보기 (Korean)' : 'View in English'} title={EN ? '한국어로 보기 (Korean)' : 'View in English'}>{EN ? '한' : 'EN'}</button>
        <button className="tb-ic" onClick={p.toggleTheme} aria-label={p.theme === 'dark' ? '밝게 보기' : '어둡게 보기'} title={p.theme === 'dark' ? '밝게 보기' : '어둡게 보기'}><Ic name={p.theme === 'dark' ? 'sun' : 'moon'} /></button>
        <Help {...p} />
        <Bell {...p} />
        <PersonChip {...p} />
        <button ref={p.foldRef} className={'tb-fold' + (p.dock ? '' : ' is-closed')} onClick={p.toggleDock} aria-expanded={p.dock} data-tour="fold"
          aria-label={p.dock ? '대화창 접기' : '대화창 펴기' + (p.total ? ' · 새 답 ' + p.total + '개' : '')} title={p.dock ? '대화창 접기' : '대화창 펴기'}>
          {p.dock ? <Ic name="foldRight" /> : <span className="tb-fold-face" key="face"><BotFace bot="aide" target={p.me} size={32} />{p.total > 0 && <em>{n99(p.total)}</em>}</span>}
        </button>
      </div>
    </header>
  );
}

// 엔진 점 세 개: 우리 엔진이 실제로 하는 일 셋입니다. 판정(말을 어느 일로 넘길지 · 읽은 것이 맞는지)은 Jev가, 읽기와 정해진 답이 없는 질문은 Sonnet이,
// 답 · 점검 · 권한은 코드가 기록에서 만듭니다. 켜짐 · 꺼짐과 모델 이름은 서버의 /api/health 그대로입니다.
function Engine({ pop, setPop, openSettings }: { pop: Pop; setPop: (p: Pop) => void; openSettings: () => void }) {
  const [h, setH] = useState<Health | null | 'err'>(null);
  const load = () => api<Health>('/health').then(setH).catch(() => setH('err'));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (pop === 'engine') load(); }, [pop]);
  // 설정 > AI 연결에서 글 쓰는 모델이 바뀌면 다시 읽습니다.
  useEffect(() => { window.addEventListener('labbing:engine', load); return () => window.removeEventListener('labbing:engine', load); }, []);
  // 내 구독으로 쓰는 동안에는 서버의 하루 횟수가 다 돼도 글을 씁니다(판정은 서버의 횟수를 따릅니다).
  const ok = h && h !== 'err', left = ok && (h.aiLeft === undefined || h.aiLeft > 0), mine = ok && !!h.writer && h.writer !== 'api', ai = (left || mine) && ok && h.ai, judge = left && h.jev;
  const rows: { key: string; on: boolean; title: string; by: string; does: string; off: string }[] = [
    { key: 'hear', on: !!judge, title: '판정', by: ok ? h.judge : '판정 모델', does: '말을 어느 일로 넘길지, 읽은 것이 근거 기록과 맞는지 정해요', off: '꺼짐 · 낱말 규칙으로 대신 알아들어요' },
    { key: 'read', on: !!ai, title: '읽기 · 대화', by: ok ? h.model : '생성 모델', does: '기록 · 도면을 읽고, 정해진 답이 없는 질문에 기록을 찾아 답해요', off: '꺼짐 · ID와 표현 규칙으로만 읽어요' },
    { key: 'code', on: true, title: '답 · 점검', by: '코드', does: '답 글 · 점검 · 권한은 기록에서 규칙으로 만들어요', off: '' }
  ];
  const title = h === 'err' ? '엔진 상태를 받지 못했어요' : rows.map(r => r.title + ': ' + (r.on ? r.by : '꺼짐')).join('\n');
  return (
    <Popover id="engine" pop={pop} setPop={setPop} label="엔진" className="pop-engine"
      button={t => <button {...t} className="tb-ic tb-dots" aria-label="엔진 상태" title={title}>{rows.map(r => <i key={r.key} className={'dot-' + r.key + (r.on && ok ? '' : ' is-off')} />)}</button>}>
      <p className="pop-title">엔진</p>
      {h === 'err' ? <p className="pop-note">엔진 상태를 받지 못했어요.</p> : (
        <ul className="eng">
          {rows.map(r => (
            <li key={r.key}><i className={'dot-' + r.key + (r.on && ok ? '' : ' is-off')} />
              <span className="pt"><b><span>{r.title}</span><small>{r.on ? r.by : ''}</small></b><span>{r.on ? r.does : r.off}</span></span></li>
          ))}
        </ul>
      )}
      {ok && h.privacy?.mask && <p className="pop-note">AI에 보내기 전 개인 식별자(이메일 · 전화 · 주민등록 · 카드 · 환자 번호 · 생년월일)를 가리고, 답에서 되돌려요{h.privacy.today ? ' · 오늘 ' + h.privacy.today.toLocaleString() + '개 가림' : ''}. 그림 · PDF 파일은 그대로 보내요.</p>}
      {ok && h.aiLeft !== undefined && <p className="pop-note">오늘 남은 AI {h.aiLeft.toLocaleString()} / {h.aiCap?.toLocaleString()}회 · {mine ? '내 구독으로 쓴 답은 세지 않아요' : '다 쓰면 규칙으로만 답해요'}</p>}
      <button className="pop-more" onClick={() => { setPop(null); openSettings(); }}>{mine ? 'AI 연결 설정' : '내 Claude Code · Codex 구독으로 쓰기'}<Ic name="right" size={16} /></button>
    </Popover>
  );
}

// 안내(?): 화면 다섯 곳만 짚는 짧은 둘러보기와 단축키
function Help({ w, pop, setPop, startTour, openRoom, newBlank, labs }: TopProps) {
  return (
    <Popover id="help" pop={pop} setPop={setPop} label="안내" className="pop-help"
      button={t => <button {...t} className="tb-ic" aria-label="안내" title="안내"><Ic name="help" /></button>}>
      <ul className="pop-list">
        <li><button onClick={() => { setPop(null); window.dispatchEvent(new Event('labbing:eval')); }}><span className="pop-ic"><Ic name="check" size={18} /></span><span className="pt"><b>초보자 가이드 (미션 10개)</b><small>이야기를 따라 핵심 체험 · 15분 안쪽</small></span></button></li>
        <li><button onClick={() => { setPop(null); window.dispatchEvent(new Event('labbing:advanced')); }}><span className="pop-ic"><Ic name="compass" size={18} /></span><span className="pt"><b>심화 가이드 (전체 기능 6가지)</b><small>권한 · 실험노트 · 소통 · 논문 비교 · 보고서</small></span></button></li>
        <li><button onClick={() => { setPop(null); newBlank(); }}><span className="pop-ic"><Ic name="plus" size={18} /></span><span className="pt"><b>{labs.some(x => x.blank) ? '우리 랩 다시 만들기' : '우리 랩 만들기'}</b><small>빈 연구실에서 10단계로 시작해요</small></span></button></li>
        <li><button onClick={() => { setPop(null); startTour(); }}><span className="pop-ic"><Ic name="compass" size={18} /></span><span className="pt"><b>둘러보기</b><small>화면 다섯 곳을 짚어요</small></span></button></li>
        <li><button onClick={() => { setPop(null); openRoom('tutor'); }}><AgentFace id="tutor" size={30} /><span className="pt"><b>교육 Bot에게 묻기</b><small>"사용법 알려 줘"</small></span></button></li>
        {w.demo && <li><button onClick={() => { setPop(null); window.dispatchEvent(new Event('labbing:intro')); }}><span className="pop-ic"><Ic name="play" size={18} /></span><span className="pt"><b>인트로 다시 보기</b><small>네 장면 · 건너뛸 수 있어요</small></span></button></li>}
      </ul>
      <p className="pop-keys"><span><kbd>{KEY_FIND}</kbd> 찾기</span><span><kbd>Esc</kbd> 닫기</span></p>
    </Popover>
  );
}

// 알림 종: 새 Bot 답(방마다)과 확인할 것(점검 결과). 처음 보는 확인할 것이나 새 답이 있으면 점이 붙습니다.
const issueKey = (w: Workspace) => 'labbing.issues.' + w.id + '.' + w.persona.id;
const loadIssues = (w: Workspace) => { try { return new Set<string>(JSON.parse(localStorage.getItem(issueKey(w)) || '[]')); } catch { return new Set<string>(); } };
function Bell({ w, pop, setPop, unreadRooms, bots, byId, openRoom, open }: TopProps) {
  const [seen, setSeen] = useState(() => loadIssues(w)), [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => { setSeen(loadIssues(w)); }, [w.id, w.persona.id]);
  const issues = w.issues.filter(i => !i.handled).sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'));
  const unseen = issues.filter(i => !seen.has(i.id));
  // 종을 열면 지금 보이는 확인할 것을 본 것으로 적고, 이번에 처음 본 것에는 '새' 표시를 남깁니다.
  useEffect(() => {
    if (pop !== 'bell') return;
    setFresh(new Set(unseen.map(i => i.id)));
    const all = new Set([...seen, ...issues.map(i => i.id)]); setSeen(all);
    try { localStorage.setItem(issueKey(w), JSON.stringify([...all].slice(-400))); } catch { /* 기억하지 못해도 목록은 그대로 보입니다 */ }
  }, [pop]);
  // 고침 11: 새로 낸(또는 확인받은) 실험노트와, 일주일 안에 끝나는 시약 · 마감 다가오는 프로젝트 단계를 먼저 보여 줍니다.
  const noteKey = 'labbing.notes.' + w.id + '.' + w.persona.id, news = w.notebook?.news || [], soon = useMemo(() => expiringLots(w).soon, [w.onto, w.today]);
  const soonPhases = useMemo(() => duePhases(w.phases || [], w.today) as { id: string; title: string; projectCode?: string; ownerName?: string; ownerAvatar?: string; end: string; left: number }[], [w.phases, w.today]);
  const [read, setRead] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(noteKey) || '[]'); } catch { return []; } }), [newNotes, setNewNotes] = useState<string[]>([]), unread = news.filter(x => !read.includes(x.key));
  useEffect(() => { if (pop !== 'bell') return; setNewNotes(unread.map(x => x.key)); const all = [...new Set([...read, ...news.map(x => x.key)])].slice(-300); setRead(all); try { localStorage.setItem(noteKey, JSON.stringify(all)); } catch { /* 기억하지 못해도 목록은 그대로 보입니다 */ } }, [pop]);
  const others = issues.filter(i => i.kind !== 'lot_expiring');
  const dot = unreadRooms.length > 0 || unseen.length > 0 || unread.length > 0 || soonPhases.length > 0, go = (f: () => void) => { setPop(null); f(); };
  const lastBot = (id: string) => msgsIn(w, id).filter(m => m.role === 'agent').at(-1)?.text || '';
  const goIssue = (i: Issue) => go(() => i.nodes[0] ? open(i.nodes[0]) : openRoom('check'));
  return (
    <Popover id="bell" pop={pop} setPop={setPop} label="알림" className="pop-bell"
      button={t => <button {...t} className="tb-ic" aria-label={'알림' + (dot ? ' · 새 소식 있음' : '')} title="알림"><Ic name="bell" />{dot && <i className="tb-dot" />}</button>}>
      {unreadRooms.length > 0 && <>
        <p className="pop-title">새 답</p>
        <ul className="pop-list">{unreadRooms.map(r => (
          <li key={r.id}><button onClick={() => go(() => openRoom(r.id))}><BotAvatar id={r.id} bots={bots} byId={byId} size={30} />
            <span className="pt"><b>{bots.get(r.id.split('~')[0])?.name || 'Bot'}<em className="pill">{r.n}</em></b><small>{lastBot(r.id)}</small></span></button></li>
        ))}</ul>
      </>}
      {soonPhases.length > 0 && <>
        <p className="pop-title">마감 임박 단계 <span>{soonPhases.length}</span></p>
        <ul className="pop-list">{soonPhases.slice(0, 4).map(p => (
          <li key={p.id}><button onClick={() => go(() => nav.schedule())}>
            {p.ownerAvatar ? <PersonFace avatar={p.ownerAvatar} size={30} /> : <span className="pop-ic"><Ic name="schedule" size={18} /></span>}
            <span className="pt">
              <b><span className="cut">{p.title}</span><em className="pp-left">{p.left < 0 ? Math.abs(p.left) + '일 지남' : p.left === 0 ? '오늘 마감' : p.left + '일 남음'}</em></b>
              <small>{[p.projectCode, p.ownerName, p.end + ' 마감 · 완료 또는 기간 재설정'].filter(Boolean).join(' · ')}</small>
            </span>
          </button></li>
        ))}</ul>
      </>}
      {news.length > 0 && <>
        <p className="pop-title">실험노트 <span>{news.length}</span></p>
        <ul className="pop-list">{news.slice(0, 4).map(x => <li key={x.key}><button onClick={() => go(() => nav.note(x.id))}><PersonFace avatar={byId.get(x.by)?.attrs?.avatar} size={30} /><span className="pt"><b><span className="cut">{nim(x.byName)}이 {x.kind === 'submitted' ? '노트를 냈어요' : '확인하고 잠갔어요'}</span>{newNotes.includes(x.key) && <em className="pill new">새</em>}</b><small>{x.title}</small></span></button></li>)}</ul>
        {w.notebook.todo > 0 && <button className="pop-more" onClick={() => go(() => nav.note(undefined, 'todo'))}>내가 확인하거나 낼 노트 {w.notebook.todo}장<Ic name="right" size={16} /></button>}
      </>}
      {soon.length > 0 && <>
        <p className="pop-title">유효기간 임박 <span>{soon.length}</span></p>
        <ul className="pop-list">{soon.map(l => <li key={l.id}><button onClick={() => go(() => open(l.id))}><Token e={l} size={30} bare /><span className="pt"><b><span className="cut">{l.name.replace(/ lot .*$/, '')}</span><em className="pp-left">{leftText(l.attrs.expiry, w.today)}</em></b><small>{usedLine(w, l.id)}</small></span></button></li>)}</ul>
      </>}
      <p className="pop-title">확인할 것 <span>{others.length}</span></p>
      {others.length === 0 ? <p className="pop-note">지금 확인할 것이 없어요.</p> : (
        <ul className="pop-list">{others.slice(0, 6).map(i => {
          const e = i.nodes[0] ? byId.get(i.nodes[0]) : undefined;
          return (
            <li key={i.id}><button onClick={() => goIssue(i)}>
              {e ? <Token e={e} size={30} bare /> : <span className="pop-alert"><Ic name="alert" size={18} /></span>}
              <span className="pt"><b><i className={'sev ' + i.severity} />{i.title}{fresh.has(i.id) && <em className="pill new">새</em>}</b><small>{i.detail}</small></span></button></li>
          );
        })}</ul>
      )}
      {others.length > 6 && <button className="pop-more" onClick={() => go(() => openRoom('check'))}>점검 Bot에게 나머지 {others.length - 6}개 묻기<Ic name="right" size={16} /></button>}
    </Popover>
  );
}

// 사람 칩: 지금 누구의 눈으로 보는지(얼굴 · 이름 · 직군). 펼치면 다른 사람으로 보기와 처음 상태로.
function PersonChip({ w, pop, setPop, enter, guest, userName, onReset, labs, goLab, newBlank, openSettings }: TopProps) {
  const [more, setMore] = useState(false);
  const me = w.personas.find(p => p.id === w.persona.id);
  const role = w.lead ? (w.persona.class === '교수' ? '연구책임자' : w.persona.class + ' · 책임자') : w.persona.class;
  const first = w.personas.filter(p => p.featured || p.id === w.persona.id), rest = w.personas.filter(p => !p.featured && p.id !== w.persona.id);
  // 0.23.0 안 보이는 영역의 수는 적지 않고, 그 사람이 맡은 일을 적습니다.
  const sees = (p: Persona) => p.role && p.role !== p.class ? p.role : p.edits === Object.keys(w.access).length ? '모든 기록을 보고 바꿔요' : '맡은 일에 맞는 기록을 봐요';
  const row = (p: Persona) => (
    <li key={p.id}><button className={p.id === w.persona.id ? 'on' : ''} aria-current={p.id === w.persona.id} onClick={() => { setPop(null); if (p.id !== w.persona.id) enter(p.id); }}>
      <PersonFace avatar={p.avatar} size={30} /><span className="pt"><b>{p.name}<small className="inline">{p.class}</small></b><small>{sees(p)}</small></span>
      {p.id === w.persona.id && <span className="pop-check"><Ic name="check" size={16} /></span>}</button></li>
  );
  return (
    <Popover id="persona" pop={pop} setPop={setPop} label="누구로 보는지" className="pop-persona"
      button={t => <button {...t} className="tb-chip" aria-label={'나 · ' + w.persona.name + ' · ' + josa(role, '으로/로') + ' 보는 중 · 바꾸기'}><PersonFace avatar={me?.avatar} size={30} /><span><b><i>나</i> {w.persona.name}</b><small>{role}</small></span><Ic name="down" size={15} /></button>}>
      <div className="pop-me">{!FACE_ON || w.myRole === 'viewer' ? <PersonFace avatar={me?.avatar} size={44} /> : <EditFace avatar={me?.avatar} size={48} name="내" go={() => { setPop(null); nav.face(w.persona.id); }} />}<span className="pt"><b>{w.persona.name}</b><small>{josa(role, '으로/로')} 보는 중</small></span></div>
      {FACE_ON && w.myRole !== 'viewer' && <ul className="pop-list"><li><button onClick={() => { setPop(null); nav.face(w.persona.id); }}><span className="pop-ic"><Ic name="pen" size={18} /></span><span className="pt"><b>내 아바타 꾸미기</b><small>눈 · 코 · 입 · 머리 · 안경 · 옷까지 골라요</small></span></button></li></ul>}
      {w.personas.length > 1 && <p className="pop-title">다른 사람으로 보기</p>}
      <ul className="pop-list">
        {first.map(row)}
        {more ? rest.map(row) : rest.length > 0 && <li><button className="pop-more-row" onClick={() => setMore(true)}><span className="pop-ic"><Ic name="people" size={18} /></span><span className="pt"><b>다른 사람 {rest.length}명</b></span><Ic name="down" size={16} /></button></li>}
      </ul>
      <div className="pop-sep" />
      <ul className="pop-list">
        {labs.filter(x => x.id !== w.id).map(x => <li key={x.id}><button onClick={() => { setPop(null); goLab(x.id); }}><span className="pop-ic"><Ic name="lab" size={18} /></span><span className="pt"><b>{x.demo ? '예시 연구실로 가기' : x.name + '(으)로 가기'}</b><small>{x.demo ? '기록이 가득한 연구실을 둘러봐요' : x.blank ? '빈 연구실에서 시작한 우리 연구실' : ''}</small></span></button></li>)}
        <li><button onClick={() => { setPop(null); newBlank(); }}><span className="pop-ic"><Ic name="plus" size={18} /></span><span className="pt"><b>{labs.some(x => x.blank) ? '우리 랩 다시 만들기' : '우리 랩 만들기'}</b><small>빈 연구실에서 10단계로 시작해요</small></span></button></li>
        <li><button onClick={() => { setPop(null); openSettings(); }}><span className="pop-ic"><Ic name="gear" size={18} /></span><span className="pt"><b>설정</b><small>AI 연결 · 내 Claude Code · Codex 구독으로 쓰기</small></span></button></li>
        {guest
          ? <li><button onClick={() => { setPop(null); onReset(); }}><span className="pop-ic"><Ic name="reset" size={18} /></span><span className="pt"><b>처음 상태로</b><small>만든 연구실과 바꾼 것을 지우고 예시 연구실을 새로 받아요</small></span></button></li>
          : <li><button onClick={() => { setPop(null); onReset(); }}><span className="pop-ic"><Ic name="out" size={18} /></span><span className="pt"><b>로그아웃</b><small>{userName}</small></span></button></li>}
      </ul>
    </Popover>
  );
}

// ───────── 휴대전화: 아래 탭 ─────────
export function MobileTabs({ tabs, now, dock, go, openChat, total, me }: { tabs: [Tab, string][]; now: Tab; dock: boolean; go: (t: Tab) => void; openChat: () => void; total: number; me?: Entity }) {
  return (
    <nav className="mtabs" aria-label="화면">
      <button className={dock ? 'on' : ''} onClick={openChat} aria-label={'대화' + (total && !dock ? ' · 새 답 ' + total + '개' : '')}>
        <span className="mt-ic"><BotFace bot="aide" target={me} size={26} />{total > 0 && !dock && <em>{n99(total)}</em>}</span><span>대화</span>
      </button>
      {tabs.filter(([k]) => k !== 'bots' && k !== 'settings').map(([k, l]) => <button key={k} className={!dock && now === k ? 'on' : ''} onClick={() => go(k)}><span className="mt-ic"><Ic name={TAB_ICON[k]} size={22} /></span><span>{l}</span></button>)}
    </nav>
  );
}
