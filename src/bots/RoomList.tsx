// 대화 목록(0.18.0). 개인 · 역할 · 만든 Bot · 단체방 · 대상 Bot이 폴더와 함께 놓이고, 우클릭(휴대전화는 길게 누르기)으로 정리합니다.
// 위에서부터 폴더 묶음 → 고정 → 새 답 → 대화 → 폴더별 목록 → 아직 말 걸지 않은 대상 Bot입니다.
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { parseRoom, roomWith } from '../../shared/roster.mjs';
import type { ChatMsg } from '../types';
import { toContact, useBx, type RoomItem } from './ctx';
import { ChannelDialog, ConfirmDialog } from './dialogs';
import { Cluster, Face } from './Face';
import { AppWindow, Bell, BellOff, Bot, ChevronDown, CircleDot, Copy, Folder as FolderIcon, FolderInput, FolderOpen, FolderPlus, Funnel, Hash, MessageCirclePlus, MoonStar, Pencil, Pin, PinOff, Plus, Search, Store, Sun, Trash2, X } from './icons';
import { Menu, useMenuTrigger, type MenuAt, type MenuEntry, type MenuItem } from './Menu';
import { copyText, flushRoster, lookOf, roster, useRoster, type Contact } from './store';
import type { Folder } from './types';

const clock = (at: string) => new Date(at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
export function ago(at: string) {
  const day = (d: Date) => d.toLocaleDateString('sv-SE'), d = new Date(at), now = new Date();
  return day(d) === day(now) ? clock(at) : day(d) === day(new Date(now.getTime() - 86400000)) ? '어제' : d.getMonth() + 1 + '월 ' + d.getDate() + '일';
}
export const preview = (m?: ChatMsg) => m ? (m.role === 'user' ? (m.routine ? '정기 작업: ' : '나: ') : '') + (m.attachment ? '파일 · ' + m.attachment.title : m.text) : '';
export type Entry = RoomItem & { last?: ChatMsg; unread: number; flagged: boolean; order: number };
const TARGETS = ['aide', 'equip', 'server', 'room', 'stock'];

// 우클릭 메뉴(목록과 방 머리의 더 보기가 함께 씁니다)
export function useContactMenu(ask: { edit: (c: Contact) => void; remove: (c: Contact) => void; newFolder: (forId: string) => void; unreadOf: (id: string) => number; markRead: (id: string) => void }) {
  const r = useRoster(), { openRoom, openBots, room, w } = useBx();
  return (c: Contact): MenuEntry[] => {
    const p = r.prefs[c.id] ?? {}, word = c.kind === 'channel' ? '단체방' : 'Bot', unread = !!p.unread || ask.unreadOf(c.id) > 0, here = room && parseRoom(room).base === c.id;
    const move: MenuItem[] = [
      { id: 'none', label: '폴더 없음', checked: !p.folder, onSelect: () => roster.setPref(c.id, { folder: undefined }) },
      ...r.folders.map((f): MenuItem => ({ id: f.id, label: f.name, icon: FolderIcon, checked: p.folder === f.id, onSelect: () => roster.setPref(c.id, { folder: f.id }) })),
      { id: 'new', label: '새 폴더로', icon: FolderPlus, onSelect: () => ask.newFolder(c.id) }
    ];
    return [
      { id: 'pin', label: p.pin ? '고정 풀기' : '고정', icon: p.pin ? PinOff : Pin, onSelect: () => roster.setPref(c.id, { pin: !p.pin }) },
      { id: 'unread', label: unread ? '읽음으로 표시' : '읽지 않음으로 표시', icon: CircleDot, onSelect: () => { if (unread) { roster.setPref(c.id, { unread: false }); ask.markRead(c.id); } else { roster.setPref(c.id, { unread: true }); if (here) openRoom(null); } } },
      { id: 'mute', label: p.mute ? '음소거 풀기' : word + ' 음소거', icon: p.mute ? Bell : BellOff, onSelect: () => roster.setPref(c.id, { mute: !p.mute }) },
      { id: 'thread', label: '새 스레드', icon: MessageCirclePlus, onSelect: () => { const t = roster.addThread(c.id); if (t) { openRoom(roomWith(c.id, t)); flushRoster(); } } },
      { id: 'window', label: '새 창에서 열기', icon: AppWindow, onSelect: () => { window.open('/?lab=' + encodeURIComponent(w.id) + '&chat=' + encodeURIComponent(c.id), 'labbing-' + c.id, 'width=460,height=780'); } },
      { id: 'move', label: '이동', icon: FolderInput, sub: move },
      { id: 'edit', label: word + ' 편집', icon: Pencil, onSelect: () => ask.edit(c) },
      ...(c.kind === 'channel' ? [] : [{ id: 'copy', label: 'Bot 복제', icon: Copy, onSelect: () => {
        const b = r.bots.find(x => x.id === c.id), { image: _i, ...look } = lookOf(c.id, TARGETS.includes(c.kind) ? c.kind : undefined);
        const id = roster.addBot({ name: c.name.slice(0, 27) + ' 복제', title: b?.title, purpose: b ? b.purpose : copyText(c.id, c.name, c.kind), look, folder: p.folder, config: r.config[c.id] });
        if (id) openBots({ page: 'edit', id });
      } } satisfies MenuItem]),
      { id: 'hide', label: p.hide ? '다시 보이기' : word + ' 숨기기', icon: p.hide ? Sun : MoonStar, disabled: c.id === 'me', hint: c.id === 'me' ? '개인 Bot은 숨길 수 없어요' : undefined, onSelect: () => { roster.setPref(c.id, { hide: !p.hide }); if (!p.hide && here) openRoom(null); } },
      'sep',
      { id: 'remove', label: word + ' 삭제', icon: Trash2, danger: true, disabled: c.kind !== 'custom' && c.kind !== 'channel', hint: c.kind !== 'custom' && c.kind !== 'channel' ? '연구실의 Bot은 지울 수 없어요. 목록에서 빼려면 숨기기를 쓰세요.' : undefined, onSelect: () => ask.remove(c) }
    ];
  };
}

function Row({ e, on, busy, onOpen, onMenu }: { e: Entry; on: boolean; busy: boolean; onOpen: () => void; onMenu: (x: number, y: number) => void }) {
  const trig = useMenuTrigger(onMenu), p = useRoster(s => s.prefs[e.id]);
  return (
    <button type="button" className={'room' + (on ? ' on' : '') + (p?.mute ? ' muted' : '')} onClick={onOpen} {...trig} data-id={e.id}>
      <span className="room-face"><Face item={e} size={42} /></span>
      <span className="room-main">
        <span className="room-top"><b className="truncate">{e.kind === 'channel' && <Hash size={13} />}{e.name}</b>{e.bad && <i className="dk-warn" title={e.sub} />}{p?.pin && <Pin size={11} aria-label="고정" />}{p?.mute && <BellOff size={11} aria-label="음소거" />}<span className={'room-time' + (busy ? ' live' : '')}>{busy ? '답하는 중' : e.last ? ago(e.last.at) : ''}</span></span>
        <span className={'room-sub' + (e.bad && !e.last ? ' bad' : '')}>{preview(e.last) || e.sub || '아직 나눈 말이 없어요'}</span>
      </span>
      {(e.unread > 0 || e.flagged) && <span className={'room-badge' + (e.unread > 0 ? '' : ' dot')} aria-label={e.unread > 0 ? '읽지 않은 답 ' + e.unread + '개' : '읽지 않음'}>{e.unread > 99 ? '99+' : e.unread > 0 ? e.unread : ''}</span>}
    </button>
  );
}

function FolderTile({ f, items, onOpen, onMenu }: { f: Folder; items: Entry[]; onOpen: () => void; onMenu: (x: number, y: number) => void }) {
  const trig = useMenuTrigger(onMenu), prefs = useRoster(s => s.prefs), channels = useRoster(s => s.channels);
  const n = items.reduce((a, e) => a + (prefs[e.id]?.mute ? 0 : e.unread + (e.flagged && !e.unread ? 1 : 0)), 0);
  const faces = items.flatMap(e => e.kind === 'channel' ? channels.find(c => c.id === e.id)?.members ?? [] : [e.id]);
  return (
    <button type="button" className="ftile" onClick={onOpen} {...trig} data-id={f.id}>
      <span className="ftile-pic">{faces.length ? <Cluster ids={[...new Set(faces)]} size={54} /> : <FolderIcon size={26} />}{n > 0 && <em className="room-badge">{n}</em>}</span>
      <span className="truncate">{f.name}</span>
    </button>
  );
}

const FOLDER_IDEAS = ['실험', '구매 · 재고', '데이터', '논문 · 과제', '회의'];
function NewFolder({ onDone, onCancel }: { onDone: (name: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(''), [open, setOpen] = useState(false), ref = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  const folders = useRoster(s => s.folders), ideas = FOLDER_IDEAS.filter(x => !folders.some(f => f.name === x) && (!v || x.includes(v)));
  useEffect(() => { ref.current?.focus(); }, []);
  const done = (name: string) => { const t = name.trim(); if (t) onDone(t); else onCancel(); };
  return (
    <div className="nfolder" ref={box} onBlur={e => { if (!box.current?.contains(e.relatedTarget as Node)) done(v); }}>
      <FolderPlus size={15} /><input ref={ref} value={v} maxLength={30} placeholder="폴더 이름" aria-label="새 폴더 이름" onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); done(v); } else if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } else if (e.key === 'ArrowDown') setOpen(true); }} />
      <button type="button" aria-label="추천 이름" aria-expanded={open} onMouseDown={e => e.preventDefault()} onClick={() => setOpen(!open)}><ChevronDown size={16} /></button>
      {open && ideas.length > 0 && <ul className="nfolder-ideas">{ideas.map(x => <li key={x}><button type="button" onMouseDown={e => e.preventDefault()} onClick={() => done(x)}>{x}</button></li>)}</ul>}
    </div>
  );
}

function FolderHead({ f, renaming, onRename, onMenu }: { f: Folder; renaming: boolean; onRename: (name: string | null) => void; onMenu: (x: number, y: number) => void }) {
  const trig = useMenuTrigger(onMenu), [v, setV] = useState(f.name);
  useEffect(() => { setV(f.name); }, [renaming]);
  if (renaming) return <h3 className="folder-head"><input className="input" autoFocus value={v} maxLength={30} aria-label="폴더 이름" onChange={e => setV(e.target.value)} onBlur={() => onRename(v.trim() || null)} onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') onRename(v.trim() || null); else if (e.key === 'Escape') { e.stopPropagation(); onRename(null); } }} /></h3>;
  return <h3 className="folder-head"><button type="button" aria-expanded={!f.closed} onClick={() => roster.editFolder(f.id, { closed: !f.closed })} {...trig}><span className="truncate">{f.name}</span>{f.closed ? <FolderIcon size={15} /> : <FolderOpen size={15} />}</button></h3>;
}

type Show = 'all' | 'unread' | 'pin' | 'hidden';
const SHOW_LABEL: Record<Show, string> = { all: '모두', unread: '읽지 않음', pin: '고정', hidden: '숨긴 것' };
const KINDS: [string, string][] = [['all', '전체'], ['custom', '내 Bot'], ['channel', '단체방'], ['role', '역할'], ['aide', '사람'], ['equip', '장비'], ['server', '서버'], ['room', '시설'], ['stock', '시약']];

export function RoomList({ msgsOf, roomsOf, unreadOf, markRead, busyRoom, total, onPick, asking, setAsking }: {
  msgsOf: (id: string) => ChatMsg[]; roomsOf: (base: string) => string[]; unreadOf: (base: string) => number; markRead: (base: string) => void; busyRoom: string | null; total: number; onPick: (id: string) => void;
  asking: string | null; setAsking: (id: string | null) => void;
}) {
  const r = useRoster(), { items, room, openBots } = useBx();
  const [q, setQ] = useState(''), [show, setShow] = useState<Show>('all'), [kind, setKind] = useState('all'), [menu, setMenu] = useState<MenuAt | null>(null), [rest, setRest] = useState(false), [peopleOpen, setPeopleOpen] = useState(true);
  const [making, setMaking] = useState<null | { forId?: string }>(null), [renaming, setRenaming] = useState<string | null>(null);
  const [channel, setChannel] = useState<null | { id?: string }>(null), [kill, setKill] = useState<Contact | null>(null), [killFolder, setKillFolder] = useState<Folder | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // 방 머리의 더 보기에서 '새 폴더로'를 골랐을 때 목록으로 와서 바로 이름을 적게 합니다.
  useEffect(() => { if (asking) { setMaking({ forId: asking }); setAsking(null); } }, [asking]);
  const menuOf = useContactMenu({ edit: c => c.kind === 'channel' ? setChannel({ id: c.id }) : openBots({ page: 'edit', id: c.id }), remove: setKill, newFolder: forId => setMaking({ forId }), unreadOf, markRead });

  const entries = useMemo(() => items.map((x, i): Entry => {
    const last = roomsOf(x.id).map(k => msgsOf(k).at(-1)).filter((m): m is ChatMsg => !!m).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    return { ...x, last, unread: unreadOf(x.id), flagged: !!r.prefs[x.id]?.unread, order: i };
  }).sort((a, b) => Number(b.id === 'me') - Number(a.id === 'me') || (b.last?.at || '').localeCompare(a.last?.at || '') || a.order - b.order), [items, r.prefs, msgsOf, roomsOf, unreadOf]);

  const words = q.trim().toLowerCase(), pref = (e: Entry) => r.prefs[e.id] ?? {}, isUnread = (e: Entry) => (e.unread > 0 && !pref(e).mute) || e.flagged;
  const visible = entries.filter(e => (show === 'hidden' ? pref(e).hide : !pref(e).hide) && (show === 'unread' ? isUnread(e) : show === 'pin' ? pref(e).pin : true) && (kind === 'all' || e.kind === kind || (kind === 'aide' && e.kind === 'me'))
    && (!words || (e.name + ' ' + e.sub + ' ' + preview(e.last)).toLowerCase().includes(words)));
  const flat = !!words || show !== 'all' || kind !== 'all';
  const pinned = visible.filter(e => pref(e).pin), news = visible.filter(e => !pref(e).pin && isUnread(e) && e.id !== 'me');
  const left = visible.filter(e => !pref(e).pin && !(isUnread(e) && e.id !== 'me'));
  // 0.20.0: 구성원마다 있는 개인 Bot은 늘 보이는 묶음으로 둡니다(접힌 묶음 속에 있어 없는 것처럼 보였습니다).
  // 아직 말 걸지 않은 장비 · 서버 · 시설 · 시약 Bot은 수가 많아 접어 둡니다.
  const people = left.filter(e => e.kind === 'aide' && !e.last && !pref(e).folder);
  const quiet = left.filter(e => TARGETS.includes(e.kind) && e.kind !== 'aide' && !e.last && !pref(e).folder), loose = left.filter(e => !pref(e).folder && !quiet.includes(e) && !people.includes(e));
  const inFolder = (f: Folder) => entries.filter(e => pref(e).folder === f.id && !pref(e).hide);
  const hiddenN = entries.filter(e => pref(e).hide).length;

  const openAt = (x: number, y: number, list: MenuEntry[], label: string) => setMenu({ x, y, items: list, label });
  const below = (ev: MouseEvent<HTMLElement>, list: MenuEntry[], label: string) => { const b = ev.currentTarget.getBoundingClientRect(); openAt(Math.max(8, b.right - 208), b.bottom + 6, list, label); };
  const addItems: MenuEntry[] = [
    { id: 'bot', label: '새 Bot', icon: Bot, onSelect: () => openBots({ page: 'new' }) },
    { id: 'channel', label: '새 단체방', icon: Hash, onSelect: () => setChannel({}) },
    { id: 'folder', label: '새 폴더', icon: FolderPlus, onSelect: () => { setShow('all'); setKind('all'); setQ(''); setMaking({}); } },
    'sep',
    { id: 'store', label: '추천 Bot 보기', icon: Store, onSelect: () => openBots({ page: 'list' }) }
  ];
  const showItems: MenuEntry[] = (Object.keys(SHOW_LABEL) as Show[]).map((k): MenuItem => ({ id: k, label: k === 'hidden' ? SHOW_LABEL[k] + ' ' + hiddenN : SHOW_LABEL[k], checked: show === k, onSelect: () => setShow(k) }));
  const folderMenu = (f: Folder): MenuEntry[] => [
    { id: 'rename', label: '이름 바꾸기', icon: Pencil, onSelect: () => setRenaming(f.id) },
    { id: 'fold', label: f.closed ? '펼치기' : '접기', icon: f.closed ? FolderOpen : FolderIcon, onSelect: () => roster.editFolder(f.id, { closed: !f.closed }) },
    'sep', { id: 'del', label: '폴더 삭제', icon: Trash2, danger: true, onSelect: () => setKillFolder(f) }
  ];
  const row = (e: Entry) => <Row key={e.id} e={e} on={!!room && parseRoom(room).base === e.id} busy={!!busyRoom && parseRoom(busyRoom).base === e.id} onOpen={() => onPick(e.id)} onMenu={(x, y) => openAt(x, y, menuOf(toContact(e)), e.name)} />;
  const section = (key: string, label: ReactNode, list: Entry[]) => list.length > 0 && <section key={key} className="room-sec">{label && <h3>{label}</h3>}{list.map(row)}</section>;
  const jump = (f: Folder) => { roster.editFolder(f.id, { closed: false }); requestAnimationFrame(() => scroller.current?.querySelector('[data-folder="' + f.id + '"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' })); };

  return (
    <div className="bx rooms-box">
      <header className="dk-head is-list"><h2>대화 <span>Bot {total + r.bots.length}</span></h2>
        <button type="button" className="btn ghost icon rooms-add" title="새로 만들기" aria-label="새로 만들기" aria-haspopup="menu" onClick={e => below(e, addItems, '새로 만들기')}><Plus /></button></header>
      <div className="rooms-bar">
        <label className="rooms-find"><Search size={15} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Bot과 대화 찾기" aria-label="Bot 찾기" />{q && <button type="button" aria-label="지우기" onClick={() => setQ('')}><X size={14} /></button>}</label>
        <button type="button" className={'btn ghost icon' + (show !== 'all' ? ' on' : '')} title="거르기" aria-label="거르기" aria-haspopup="menu" onClick={e => below(e, showItems, '거르기')}><Funnel /></button>
      </div>
      <div className="dk-kinds rooms-kinds" role="tablist" aria-label="Bot 종류">{KINDS.map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>
      <div className="rooms" ref={scroller} role="list" aria-label="대화 목록">
        {r.error && <div className="bx-note bad"><span>{r.error}</span><button className="btn ghost icon sm" aria-label="닫기" onClick={roster.clearError}><X /></button></div>}
        {!flat && r.folders.length > 0 && <div className="ftiles">{r.folders.map(f => <FolderTile key={f.id} f={f} items={inFolder(f)} onOpen={() => jump(f)} onMenu={(x, y) => openAt(x, y, folderMenu(f), f.name)} />)}</div>}
        {making && <NewFolder onCancel={() => setMaking(null)} onDone={name => { const id = roster.addFolder(name); if (id && making.forId) roster.setPref(making.forId, { folder: id }); setMaking(null); }} />}
        {flat ? (
          <section className="room-sec"><h3>{show !== 'all' ? SHOW_LABEL[show] : kind !== 'all' ? KINDS.find(([k]) => k === kind)![1] : '찾은 것'}<em>{visible.length}</em>{(show !== 'all' || kind !== 'all') && <button type="button" className="link-btn" onClick={() => { setShow('all'); setKind('all'); }}>모두 보기</button>}</h3>
            {visible.map(row)}
            {visible.length === 0 && <p className="rooms-none">{show === 'hidden' ? '숨긴 Bot이 없어요.' : kind === 'custom' ? '아직 만든 Bot이 없어요.' : kind === 'channel' ? '아직 만든 단체방이 없어요.' : '찾는 Bot이 없어요.'}</p>}
            {kind === 'custom' && <button type="button" className="rooms-make" onClick={() => openBots({ page: 'new' })}><Plus size={16} />새 Bot</button>}
            {kind === 'channel' && <button type="button" className="rooms-make" onClick={() => setChannel({})}><Plus size={16} />새 단체방</button>}
          </section>
        ) : (
          <>
            {section('pin', '고정', pinned)}
            {section('new', <>새 답<em>{news.length}</em></>, news)}
            {section('loose', pinned.length || news.length ? '대화' : null, loose)}
            {r.folders.map(f => {
              const list = left.filter(e => pref(e).folder === f.id), all = inFolder(f);
              return (
                <section key={f.id} className="room-sec" data-folder={f.id}>
                  <FolderHead f={f} renaming={renaming === f.id} onRename={name => { if (name) roster.editFolder(f.id, { name }); setRenaming(null); }} onMenu={(x, y) => openAt(x, y, folderMenu(f), f.name)} />
                  {!f.closed && (list.length ? list.map(row) : <p className="rooms-none">{all.length ? '이 폴더의 대화는 위의 고정 · 새 답에 있어요.' : '비어 있어요. Bot을 우클릭해 이동을 고르세요.'}</p>)}
                </section>
              );
            })}
            {people.length > 0 && <section className="room-sec" data-sec="people"><h3 className="folder-head"><button type="button" aria-expanded={peopleOpen} onClick={() => setPeopleOpen(!peopleOpen)}><span>구성원 개인 Bot {people.length}</span><ChevronDown size={15} className={peopleOpen ? 'up' : ''} /></button></h3>{peopleOpen && people.map(row)}</section>}
            {quiet.length > 0 && <section className="room-sec"><h3 className="folder-head"><button type="button" aria-expanded={rest} onClick={() => setRest(!rest)}><span>장비 · 시설 · 시약 Bot {quiet.length}</span><ChevronDown size={15} className={rest ? 'up' : ''} /></button></h3>{rest && quiet.map(row)}</section>}
          </>
        )}
      </div>
      {menu && <Menu at={menu} onClose={() => setMenu(null)} />}
      {channel && <ChannelDialog id={channel.id} onClose={() => setChannel(null)} />}
      {kill && <KillContact c={kill} onClose={() => setKill(null)} />}
      {killFolder && <ConfirmDialog title={killFolder.name + ' 폴더 삭제'} body="폴더만 지워져요. 안에 있던 Bot과 단체방은 폴더 밖으로 나와요." ok="삭제" onClose={() => setKillFolder(null)} onOk={() => roster.removeFolder(killFolder.id)} />}
    </div>
  );
}

// 지우기 확인(목록과 방 머리가 함께 씁니다)
export function KillContact({ c, onClose }: { c: Contact; onClose: () => void }) {
  const { room, openRoom } = useBx();
  return <ConfirmDialog title={c.name + ' 삭제'} body={c.kind === 'channel' ? '단체방과 거기서 나눈 대화가 지워져요. Bot은 남아요.' : '이 Bot과 나눈 대화 · 스레드 · 메모리 · 파일 · 정기 작업이 지워지고 단체방에서도 빠져요. 연구실의 기록은 그대로예요.'} ok="삭제" onClose={onClose}
    onOk={() => { if (room && parseRoom(room).base === c.id) openRoom(null); if (c.kind === 'channel') roster.removeChannel(c.id); else roster.removeBot(c.id); flushRoster(); }} />;
}
