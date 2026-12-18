// 고른 것의 정보 카드입니다(0.17.0). 넓은 화면에서는 판의 오른쪽 위에, 휴대전화에서는 아래에서 올라오는 시트로 뜹니다.
// 보기에서는 요약과 주행동 하나('… Bot에게 말하기'), 편집에서는 그것을 고치는 단추들이 나옵니다.
import { useEffect, useState } from 'react';
import { BotFace, ownFace, spriteOf, spriteSrc } from '../sprites';
import { ROOM_KINDS, ROOM_KIND_IDS } from '../../shared/lab-layout.mjs';
import { Ic } from '../icons';
import { EditFace } from '../Shell';
import { FACE_ON, nav } from '../go';
import { MiniShape } from './Mini';
import { Booking, MouseOrder, Repair, EntryLine } from './Facility';
import { BOOKABLE_ROOMS } from '../../shared/facility.mjs';
import { INSTRUMENT_TYPES } from '../../shared/schema.mjs';
import type { RoomView, Scene, Thing } from './scene';
import type { LabLayout, Workspace } from '../types';
import { nim } from '../../shared/text.mjs';

type Sel = { kind: 'room' | 'thing'; id: string } | null;
type Run = (type: string, payload: Record<string, unknown>, ahead?: (L: LabLayout) => void) => Promise<string | null>;
const KINDS = ROOM_KINDS as Record<string, { label: string; size: number[]; use: string }>;
const STATE: Record<string, string> = { bad: '문제', warn: '주의', busy: '사용 중', ok: '정상', none: '' };
const Face = ({ sprite, size = 28 }: { sprite: string; size?: number }) => <span className="lc-face" style={{ width: size, height: size }}><img className={ownFace(sprite)} src={spriteSrc(sprite)} alt="" /></span>;

export function Card({ w, scene, thing, room, editing, talk, run, busy, rename, setRename, close, turnItem, dropItem, setSel, focus }: {
  w: Workspace; scene: Scene; thing?: Thing; room?: RoomView; editing: boolean; talk: (id: string) => void; busy: boolean; rename: string; setRename: (id: string) => void; close: () => void;
  run: Run; turnItem: (th: Thing) => unknown; dropItem: (th: Thing) => unknown; setSel: (s: Sel) => void; focus: (roomId: string) => void;
}) {
  const [name, setName] = useState(room?.e.name || '');
  useEffect(() => { setName(room?.e.name || ''); }, [room?.id, room?.e.name]);
  // 방 옮기기 목록은 건물 안의 자리 순서(북쪽 줄부터, 서쪽부터)입니다.
  const allRooms = [...scene.rooms.values()].sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x);
  const pick = (id: string) => setSel({ kind: 'thing', id });
  const [all, setAll] = useState(false);      // 방의 장비 목록을 모두 펼쳤는지
  if (room) {
    const saveName = () => { const n = name.trim(); setRename(''); if (n && n !== room.e.name) void run('lab.editroom', { id: room.id, name: n }); else setName(room.e.name); };
    const here = room.things.filter(t => t.kind === 'equip' || t.kind === 'cab').sort((a, b) => rank(a) - rank(b));
    const people = room.things.filter(t => t.kind === 'person'), mgr = room.manager && scene.things.get(room.manager.id);
    return (
      <aside className="lab-card" aria-label={room.name}>
        <button type="button" className="lc-x" onClick={close} aria-label="닫기">×</button>
        <div className="lc-top">
          <span className={'lc-code k-' + room.r.kind}>{room.code || KINDS[room.r.kind]?.label.slice(0, 2)}</span>
          <div><small>{KINDS[room.r.kind]?.label}{room.use ? ' · ' + room.use : ''}</small><b>{room.name}</b></div>
        </div>
        {editing ? (
          <>
            <label>이름<input value={name} onChange={e => setName(e.target.value)} onBlur={saveName} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} autoFocus={rename === room.id} onFocus={e => { if (rename === room.id) e.currentTarget.select(); }} maxLength={40} /></label>
            <label>종류<select value={room.r.kind} onChange={e => void run('lab.editroom', { id: room.id, kind: e.target.value })}>{(ROOM_KIND_IDS as string[]).map(k => <option key={k} value={k}>{KINDS[k].label}</option>)}</select></label>
            <p className="lc-note">{room.r.w} × {room.r.h}칸 · 바닥을 끌어 옮기고, 오른쪽 · 앞 변의 손잡이로 크기를 바꿔요. 다른 방과 벽을 맞대도 돼요.</p>
            <div className="lc-row"><button type="button" className="ghost sm is-danger" disabled={busy} onClick={async () => { if (await run('lab.droproom', { id: room.id })) close(); }}>방 치우기</button></div>
          </>
        ) : (
          <>
            {(room.badge === 'BSL-2' || room.issues > 0) && <div className="lc-pills">{room.badge === 'BSL-2' && <span className="pill warn">BSL-2</span>}{room.issues > 0 && <span className="pill warn">확인할 것 {room.issues}</span>}</div>}
            <EntryLine x={w.entry?.[room.id]} />
            {room.manager && <div className="lc-kv"><span>책임자</span>{mgr ? <button type="button" className="lc-who" onClick={() => pick(mgr.key)}><Face sprite={mgr.sprite} size={22} />{room.manager.name}</button> : <span className="lc-who">{room.manager.name}</span>}</div>}
            <div className="lc-kv"><span>지금 있는 사람{people.length > 1 ? ' ' + people.length : ''}</span>{!people.length && <span className="muted0">없음</span>}</div>
            {people.length > 0 && <ul className="lc-list lc-here">{people.slice(0, 5).map(t => <li key={t.key}><button type="button" onClick={() => pick(t.key)}><Face sprite={t.sprite} size={24} /><b>{t.name}</b><small>{t.doing || ''}</small></button></li>)}{people.length > 5 && <li className="more">외 {people.length - 5}명</li>}</ul>}
            {here.length > 0 && <ul className="lc-list">{(all ? here : here.slice(0, 6)).map(t => <li key={t.key}><button type="button" onClick={() => pick(t.key)}><i className={'t-' + t.tone} /><span>{t.name}</span>{t.kind === 'cab' ? <small>{t.lots!.low + t.lots!.bad + (t.lots!.soon || 0) ? t.label : 'Lot ' + t.lots!.total}</small> : t.level === 'bad' || t.level === 'warn' ? <small className={'is-' + t.level}>{t.label + (t.user ? ' · 사용 중' : '')}</small> : <small>{t.user ? '사용 중' : STATE[t.tone]}</small>}</button></li>)}{here.length > 6 && <li className="more"><button type="button" onClick={() => setAll(!all)}>{all ? '접기' : '나머지 ' + (here.length - 6) + '개 보기'}</button></li>}</ul>}
            {room.volumes.length > 0 && <ul className="lc-list is-bars">{[...room.volumes].sort((a, b) => Number(b.attrs.used_tb) / Number(b.attrs.capacity_tb) - Number(a.attrs.used_tb) / Number(a.attrs.capacity_tb)).slice(0, 4).map(v => { const f = Number(v.attrs.used_tb) / Number(v.attrs.capacity_tb) || 0; return <li key={v.id}><span>{v.name.split(' ')[0]}</span><span className="bar"><i className={f >= 0.95 ? 'bad' : f >= 0.9 ? 'warn' : ''} style={{ width: Math.round(f * 100) + '%' }} /></span><small>{Math.round(f * 100)}%</small></li>; })}</ul>}
            {(BOOKABLE_ROOMS as string[]).includes(room.r.kind) && room.e.status === 'confirmed' && <Booking w={w} target={room.id} name={room.name} blocked={entryBlock(w, room.id)} run={run} busy={busy} />}
            {room.r.kind === 'animal' && w.entry?.[room.id]?.ok && <MouseOrder w={w} run={run} busy={busy} />}
            <div className="lc-row"><button type="button" className="ghost sm" onClick={() => focus(room.id)}>이 방으로 확대</button><button type="button" className="primary sm" onClick={() => talk(room.id)}>시설 Bot에게 말하기</button></div>
          </>
        )}
      </aside>
    );
  }
  if (!thing) return null;
  // 고침 11(공동연구자 의견 1): 장비를 고른 뒤 방으로 돌아가거나 같은 방의 다른 것으로 바로 넘어갑니다(지도에서 방을 다시 고르지 않아도 되게).
  const around = (scene.rooms.get(thing.room)?.things || []).filter(t => thing.kind === 'person' ? t.kind === 'person' : t.kind === 'equip' || t.kind === 'cab').sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko')), n = around.findIndex(t => t.key === thing.key), step = (d: number) => pick(around[(n + d + around.length) % around.length].key);
  const at = scene.rooms.get(thing.room), movable = thing.kind === 'equip' || thing.kind === 'person', seat = thing.e && w.layout?.spots[thing.key];
  return (
    <aside className="lab-card" aria-label={thing.name}>
      <button type="button" className="lc-x" onClick={close} aria-label="닫기">×</button>
      {at && <div className="lc-nav"><button type="button" className="lc-back" onClick={() => setSel({ kind: 'room', id: thing.room })}><Ic name="left" size={16} />{at.name}</button>
        {n >= 0 && around.length > 1 && <span className="lc-step"><button type="button" onClick={() => step(-1)} aria-label={'이 방의 앞 ' + (thing.kind === 'person' ? '사람' : '장비')} title={around[(n - 1 + around.length) % around.length].name}><Ic name="left" size={15} /></button><i>{n + 1}/{around.length}</i><button type="button" onClick={() => step(1)} aria-label={'이 방의 다음 ' + (thing.kind === 'person' ? '사람' : '장비')} title={around[(n + 1) % around.length].name}><Ic name="right" size={15} /></button></span>}</div>}
      <div className="lc-top">
        {thing.kind === 'person' ? (FACE_ON && w.myRole !== 'viewer' && (w.lead || thing.key === w.persona.id) ? <EditFace avatar={thing.sprite} size={46} name={thing.name} go={() => nav.face(thing.key)} /> : <Face sprite={thing.sprite} size={44} />) : <span className="lc-art"><MiniShape shape={thing.shape} sub={thing.sub} w={thing.turn ? thing.h : thing.w} h={thing.turn ? thing.w : thing.h} tone={thing.kind === 'item' ? undefined : thing.tone} size={48} /></span>}
        <div><small>{thing.kind === 'person' ? thing.label : thing.kind === 'equip' ? [at?.name, thing.e?.attrs?.class || thing.e?.attrs?.kind].filter(Boolean).join(' · ') : at?.name}</small><b>{thing.name}</b></div>
      </div>
      {thing.kind === 'equip' && thing.label && <p className={'lc-state t-' + (thing.level || 'none')}><i />{thing.label}{thing.e?.attrs?.calibration_due ? <span>교정 기한 {thing.e.attrs.calibration_due}</span> : null}</p>}
      {thing.kind === 'cab' && <p className={'lc-state t-' + (thing.level || 'none')}><i />{thing.label}{thing.lots && (thing.lots.low + thing.lots.bad + (thing.lots.soon || 0) > 0) ? <span>Lot {thing.lots.total}개 가운데</span> : null}</p>}
      {thing.kind === 'person' && <p className="lc-sum">{thing.doing ? thing.doing : '자리 · ' + (scene.rooms.get(seat?.room || thing.room)?.name || '')}</p>}
      {thing.kind === 'equip' && thing.user && <p className="lc-sum">지금 {nim(thing.user)}이 쓰는 중</p>}
      {!editing && thing.bot && <p className="lc-bot"><BotFace bot={thing.bot} size={22} id={thing.talk} /><span>{thing.bot === 'stock' ? '시약 Bot' : thing.bot === 'equip' ? '장비 Bot' : thing.bot === 'server' ? '서버 Bot' : '점검 Bot'}이 알리고 있어요</span></p>}
      {editing ? (
        <>
          {movable && <label>{thing.kind === 'person' ? '자리 옮기기' : '방 옮기기'}<select value={thing.room} disabled={busy} onChange={async e => { const to = e.target.value; if (await run('lab.place', { id: thing.key, room: to })) setSel({ kind: 'thing', id: thing.key }); }}>{allRooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
          {movable && <p className="lc-note">끌어서 옮길 수도 있어요.{thing.kind === 'equip' ? ' 다른 방으로 옮기면 기록의 위치도 함께 바뀌어요.' : ''}</p>}
          {!movable && <div className="lc-row"><button type="button" className="ghost sm" disabled={busy} onClick={() => void turnItem(thing)}>돌리기</button><button type="button" className="ghost sm is-danger" disabled={busy} onClick={() => void dropItem(thing)}>치우기</button></div>}
        </>
      ) : null}
      {!editing && thing.kind === 'equip' && thing.e && (INSTRUMENT_TYPES as string[]).includes(thing.e.type) && <>
        <Booking w={w} target={thing.e.id} name={thing.name} blocked={entryBlock(w, thing.room)} run={run} busy={busy} />
        <Repair w={w} e={thing.e} run={run} busy={busy} />
      </>}
      {editing ? null : thing.talk ? (
        <div className="lc-row">{thing.kind === 'cab' && <button type="button" className="ghost sm" onClick={() => nav.usage()}>사용 보고서</button>}{thing.kind === 'person' && thing.key !== w.persona.id && <button type="button" className="ghost sm" onClick={() => nav.tell({ to: thing.key })}>말 남기기</button>}<button type="button" className="primary sm" onClick={() => talk(thing.talk!)}>{thing.kind === 'person' ? '개인 Bot에게 묻기' : thing.kind === 'cab' ? '시약 Bot에게 말하기' : 'Bot에게 말하기'}</button></div>
      ) : null}
    </aside>
  );
}
// 들어갈 교육이 없거나 끝난 방(그 방의 장비 포함)은 예약 단추 대신 이유를 보여 줍니다.
const entryBlock = (w: Workspace, roomId: string) => { const x = w.entry?.[roomId]; return x && !x.ok ? (x.expired ? x.need + '이 ' + x.expired + '에 끝나서 예약할 수 없어요.' : x.need + '을 받은 사람만 예약할 수 있어요.') : undefined; };
// 방 카드의 목록 순서: 문제 → 주의 → 사용 중 → 나머지. 문제 · 주의는 점 색만이 아니라 글(교정 만료 · 사용 중)로도 보입니다(사용자 의견 2026-12-10 "빨간 점밖에 없는데 보는 사람이 어떻게 알겠냐").
const rank = (t: Thing) => t.tone === 'bad' ? 0 : t.tone === 'warn' ? 1 : t.user ? 2 : 3;
