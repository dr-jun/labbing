// 도면 → 배치 초안(0.17.0)의 화면입니다. 연구실 편집의 '도면 올리기'를 누르면 src/Lab.tsx가 이 부품을 불러 카드 자리에 붙입니다.
// 흐름: 올리기(파일 · 끌어 놓기 · 예시 도면) → 진행(도면 읽는 중 → 방 맞추는 중 → 장비 맞추는 중, 취소) → 확인 카드(묶음별 선택) → '이대로 적용'.
// 서버가 그림을 AI로 읽고(server/floorplan.mjs), 맞추기와 배치는 화면과 서버가 같은 계산(shared/floorplan.mjs)을 씁니다.
// 고른 값이 바뀌면 화면이 바로 다시 계산해 판의 미리보기(onPreview)를 고치고, 적용할 때는 서버가 최신 연구실로 한 번 더 계산해 저장합니다(lab.floorplan).
// 적용하면 편집 모드에 그대로 남아 바로 다듬을 수 있고, 도구 막대의 '되돌리기' 한 번이면 이전 배치로 돌아갑니다.
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { api } from '../api';
import { planDraft } from '../../shared/floorplan.mjs';
import { isPlanFile, takePending, PLAN_ACCEPT } from './planbus';
import type { Entity, LabItem, LabLayout, LabRoom, LabSpot, Workspace } from '../types';
import './floorplan.css';

type Act = (type: string, payload: Record<string, unknown>, done?: string) => Promise<string | null>;
type Opt = { v: string; label: string; sub?: string };
type Row = { key: string; kind: 'room' | 'equip'; label: string; why: string; whyText: string; value: string; target: string; options: Opt[]; room?: string; id?: string };
type Miss = { key: string; kind: 'room' | 'equip'; id: string; label: string; sub: string; value: string; options: Opt[]; locked?: boolean };
type Added = { id: string; type: string; name: string; room?: string; attrs: Record<string, string> };
export type Hall = { name: string; x: number; y: number; w: number; h: number };
type Draft = {
  kind: string; cell: number; notes: string[];
  groups: { sure: Row[]; check: Row[]; missing: Miss[] };
  counts: { rooms: number; equip: number; sure: number; check: number; missing: number };
  layout: { rooms: Record<string, LabRoom>; spots: Record<string, LabSpot>; items: LabItem[]; halls?: Hall[] };
  add: Added[]; moves: { id: string; room: string }[]; store: { rooms: string[]; equip: string[] }; marks: Record<string, string>;
};
// src/Lab.tsx의 FloorPreview와 같은 모양입니다(halls · extra · focus는 받는 쪽이 쓰면 그립니다).
export type FloorPreview = { rooms: Record<string, LabRoom & { name?: string }>; spots: Record<string, LabSpot>; items: LabItem[]; changed: { rooms: string[]; things: string[] }; halls?: Hall[]; extra?: Entity[]; focus?: string };
type Job = {
  id: string; state: 'running' | 'done' | 'failed' | 'canceled' | 'need_room'; step: string; name: string; sample: boolean; elapsed: number;
  model: string; ms: number; asked: number; fallback: { reason: string; model: string; ms: number; at: string } | null;
  progress: { rooms?: number; roomsSure?: number; equip?: number; equipSure?: number }; error: string; kind: string; reading?: unknown;
};
type Phase = 'pick' | 'read' | 'room' | 'review' | 'fail';
const MAX = 8 * 1024 * 1024;
const toBase64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => no(new Error('파일을 읽지 못했어요.')); r.readAsDataURL(f); });
const STEPS: [string, string][] = [['read', '도면 읽는 중'], ['rooms', '방 맞추는 중'], ['equip', '장비 맞추는 중']];
const sec = (ms: number) => Math.max(0, Math.round(ms / 1000)) + '초';
const scaleLine = (r: { scale?: { basis?: string; fixed?: string } } | undefined) => {
  const b = r?.scale?.basis, f = r?.scale?.fixed;
  if (f === 'assumed' || b === 'assumed' || b === 'none') return '축척을 찾지 못해 방 깊이를 6 m로 가정했어요 · 1칸 = 1.2 m';
  return (b === 'scale_bar' ? '축척 막대' : b === 'dimension' ? '치수선' : b === 'area' ? '면적 표기' : '도면') + '로 크기를 쟀어요' + (f === 'pixels' ? '(픽셀 좌표를 m로 바꿈)' : '') + ' · 1칸 = 1.2 m';
};

export function FloorplanFlow({ w, act, onPreview, onClose }: { w: Workspace; act: Act; onPreview: (p: FloorPreview | null) => void; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('pick');
  const [job, setJob] = useState<Job | null>(null);
  const [room, setRoom] = useState<string | undefined>();
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [thumb, setThumb] = useState<{ url: string; pdf: boolean; name: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState('');
  const [now, setNow] = useState(0);
  const [over, setOver] = useState(false), [all, setAll] = useState(false);
  const file = useRef<HTMLInputElement>(null), jobRef = useRef<Job | null>(null), t0 = useRef(0);
  jobRef.current = job;
  const base = '/workspaces/' + w.id + '/floorplan';
  const freeThumb = () => setThumb(t => { if (t?.url.startsWith('blob:')) URL.revokeObjectURL(t.url); return null; });
  useEffect(() => () => freeThumb(), []);

  const start = useCallback(async (src: File | 'sample', inRoom?: string) => {
    setErr(''); setChoices({}); setFocus(''); setRoom(inRoom); setAll(false);
    let payload: Record<string, unknown>;
    if (src === 'sample') { payload = { sample: true }; freeThumb(); setThumb({ url: '/samples/floorplan-sample.png', pdf: false, name: '예시 도면' }); }
    else {
      if (!isPlanFile(src)) { setErr(src.name + ': 이미지(png · jpg · webp)나 PDF만 읽어요.'); setPhase('fail'); return; }
      if (src.size > MAX) { setErr(src.name + ': 8MB보다 큰 파일은 읽지 못해요.'); setPhase('fail'); return; }
      const pdf = src.type === 'application/pdf' || /\.pdf$/i.test(src.name);
      freeThumb(); setThumb({ url: pdf ? '' : URL.createObjectURL(src), pdf, name: src.name });
      payload = { name: src.name, data: await toBase64(src), room: inRoom };
    }
    setPhase('read'); setBusy(true); setJob(null); setNow(0);
    try { const j = await api<Job>(base, payload); t0.current = Date.now() - j.elapsed; setJob(j); }
    catch (x) { setErr((x as Error).message); setPhase('fail'); }
    finally { setBusy(false); }
  }, [base]);
  const close = useCallback(async () => {
    const j = jobRef.current;
    onPreview(null); onClose();
    if (j && j.state === 'running') { try { await api(base + '/' + j.id + '/cancel', {}); } catch { /* 이미 끝난 작업이면 그대로 둡니다 */ } }
  }, [base, onPreview, onClose]);
  const cancel = useCallback(async () => {
    const j = jobRef.current;
    setJob(null); setPhase('pick'); freeThumb();
    if (j && j.state === 'running') { try { await api(base + '/' + j.id + '/cancel', {}); } catch { /* 이미 끝난 작업이면 그대로 둡니다 */ } }
  }, [base]);
  const pickRoom = useCallback(async (id: string) => {
    const j = jobRef.current; if (!j) return;
    setRoom(id); setPhase('read'); setBusy(true);
    try { setJob(await api<Job>(base + '/' + j.id + '/room', { room: id })); } catch (x) { setErr((x as Error).message); setPhase('fail'); } finally { setBusy(false); }
  }, [base]);

  // 진행을 받아 옵니다(0.9초마다). 끝나면 세 단계가 모두 끝난 모습을 잠깐 보여 주고 확인 카드로 넘어갑니다.
  useEffect(() => {
    if (!job || phase !== 'read') return;
    if (job.state === 'done') { const t = window.setTimeout(() => setPhase('review'), 650); return () => window.clearTimeout(t); }
    if (job.state === 'need_room') { setPhase('room'); return; }
    if (job.state === 'failed') { setErr(job.error || '도면을 읽지 못했어요.'); setPhase('fail'); return; }
    if (job.state !== 'running') return;
    const t = window.setTimeout(async () => { try { setJob(await api<Job>(base + '/' + job.id)); } catch (x) { setErr((x as Error).message); setPhase('fail'); } }, 900);
    return () => window.clearTimeout(t);
  }, [job, phase, base]);
  useEffect(() => { if (phase !== 'read') return; const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, [phase]);
  // 메신저의 카드나 판에 끌어 놓은 파일을 받습니다(열릴 때 한 번, 그 뒤로는 알림마다).
  useEffect(() => {
    const take = () => { const p = takePending(); if (p) void start(p.file); };
    take();
    window.addEventListener('labbing:plan', take);
    return () => window.removeEventListener('labbing:plan', take);
  }, [start]);

  // 초안: 고른 값이 바뀔 때마다 다시 계산합니다(서버와 같은 계산).
  const draft = useMemo(() => {
    if (phase !== 'review' || !job?.reading || !w.layout) return null;
    try { return planDraft(job.reading, w.onto.entities, w.layout, choices, { room }) as unknown as Draft; }
    catch { return null; }
  }, [phase, job, w.onto, w.layout, choices, room]);
  // 판의 미리보기: 초안 배치 + 새로 들일 방의 이름 · 임시 객체 + 달라지는 방 · 물건.
  useEffect(() => {
    if (!draft) { onPreview(null); return; }
    const named = (id: string) => draft.add.find(a => a.id === id)?.name;
    const rooms = Object.fromEntries(Object.entries(draft.layout.rooms).map(([id, r]) => [id, named(id) ? { ...r, name: named(id) } : r]));
    const roomName = (id: string) => named(id) || w.onto.entities.find(e => e.id === id)?.name || '';
    const extra = draft.add.map(a => ({ id: a.id, type: a.type, name: a.name, attrs: { ...a.attrs, ...(a.room ? { location: roomName(a.room) } : {}) }, status: 'confirmed', sources: [], createdBy: '', history: [] }) as Entity);
    const marked = Object.keys(draft.marks).filter(id => draft.marks[id] !== 'missing');
    onPreview({ rooms, spots: draft.layout.spots, items: draft.layout.items, halls: draft.layout.halls, extra, focus: focus || undefined,
      changed: { rooms: marked.filter(id => draft.layout.rooms[id]), things: marked.filter(id => draft.layout.spots[id]) } });
  }, [draft, focus, w.onto, onPreview]);
  const apply = useCallback(async () => {
    if (!job || !draft) return;
    setBusy(true);
    const id = await act('lab.floorplan', { job: job.id, choices, ...(room ? { room } : {}) }, '도면대로 배치했어요 · 되돌리기 한 번이면 이전 배치로 돌아가요');
    setBusy(false);
    if (id) { freeThumb(); onPreview(null); onClose(); }
  }, [act, job, draft, choices, room, onPreview, onClose]);
  const choose = (key: string, v: string) => setChoices(c => ({ ...c, [key]: v }));
  const elapsed = phase === 'read' && job?.state === 'running' ? Math.max(0, (now || Date.now()) - t0.current) : job?.elapsed || 0;

  const head = (title: string, x = '닫기') => <div className="pc-head"><b>{title}</b><button type="button" className="pal-x" onClick={() => void close()} aria-label={x} title={x}>×</button></div>;

  if (phase === 'pick' || phase === 'fail') {
    const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) void start(f); };
    return (
      <aside className="plan-card is-pick" aria-label="도면으로 배치 만들기">
        {head(phase === 'fail' ? '도면을 읽지 못했어요' : '도면으로 배치 만들기')}
        {err ? <p className="ps-err" role="alert">{err}</p> : <p className="pc-line">평면도나 방 사진을 올리면 이 연구실에 맞춘 초안을 만들어요</p>}
        <button type="button" className={'ps-drop' + (over ? ' is-over' : '')} onClick={() => file.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14" /></svg>
          <b>{phase === 'fail' ? '다른 파일 올리기' : '파일 고르기'}</b><small>이미지 · PDF · 8MB까지 · 끌어 놓아도 돼요</small>
        </button>
        <input ref={file} type="file" accept={PLAN_ACCEPT} hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void start(f); }} />
        <button type="button" className="link ps-sample" onClick={() => void start('sample')}>예시 도면으로 해 보기</button>
      </aside>
    );
  }

  if (phase === 'read') {
    const at = job?.step === 'again' ? 'read' : job?.state === 'done' ? 'done' : job?.step || 'read', i = at === 'done' ? 3 : Math.max(0, STEPS.findIndex(s => s[0] === at)), p = job?.progress || {};
    const sub = (k: string) => k === 'read' ? (i > 0 ? sec(job?.ms || job?.elapsed || 0) : sec(elapsed) + (job?.step === 'again' ? ' · 단위를 다시 묻는 중' : '')) : k === 'rooms' && p.rooms !== undefined ? '방 ' + p.roomsSure + '/' + p.rooms : k === 'equip' && p.equip !== undefined ? '장비 ' + p.equipSure + '/' + p.equip : '';
    return (
      <aside className="plan-card is-progress" aria-label="도면 읽는 중" aria-busy="true">
        <div className="pc-thumb">{thumb?.url ? <img src={thumb.url} alt="" /> : <span>PDF</span>}</div>
        <b className="pc-name">{thumb?.name || '도면'}</b>
        <ol className="pc-steps">{STEPS.map(([k, label], n) => <li key={k} className={n < i ? 'is-done' : n === i ? 'is-now' : ''}><i aria-hidden="true" /><span>{label}</span><small>{sub(k)}</small></li>)}</ol>
        <p className="pc-note">강한 모델로 읽어요 · 보통 1분쯤 걸려요</p>
        <div className="pc-foot"><button type="button" className="ghost sm" onClick={() => void cancel()}>취소</button></div>
      </aside>
    );
  }

  if (phase === 'room') {
    const rooms = w.onto.entities.filter(e => e.type === 'room' && e.status === 'confirmed' && w.layout?.rooms[e.id]);
    return (
      <aside className="plan-card" aria-label="어느 방 사진인가요">
        {head('어느 방 사진인가요?')}
        <p className="pc-line">방 사진으로 보여요. 고른 방의 장비 자리만 다시 놓아요.</p>
        <div className="pc-rooms">{rooms.map(r => <button type="button" key={r.id} className="plan-chip" disabled={busy} onClick={() => void pickRoom(r.id)}>{r.name}</button>)}</div>
      </aside>
    );
  }

  if (!draft) return <aside className="plan-card">{head('도면 초안')}<p className="ps-err">초안을 만들지 못했어요. 다시 올려 주세요.</p></aside>;
  const c = draft.counts, g = draft.groups, reading = job?.reading as { scale?: { basis?: string; fixed?: string } } | undefined;
  const choice = (row: { key: string; value: string; options: Opt[]; locked?: boolean }) => row.locked ? <span className="plan-state">방과 함께 보관</span> : row.options.length <= 3
    ? <span className="plan-seg" role="radiogroup">{row.options.map(o => <button type="button" key={o.v} role="radio" aria-checked={row.value === o.v} className={row.value === o.v ? 'on' : ''} title={o.sub || undefined} onClick={() => choose(row.key, o.v)}>{o.label}</button>)}</span>
    : <select className="plan-select" value={row.value} onChange={e => choose(row.key, e.target.value)} aria-label="후보 고르기">{row.options.map(o => <option key={o.v} value={o.v}>{o.label}{o.sub ? ' · ' + o.sub : ''}</option>)}</select>;
  const hover = (id?: string) => ({ onMouseEnter: () => setFocus(id || ''), onMouseLeave: () => setFocus('') });
  return (
    <aside className="plan-card is-review" aria-label="도면 초안">
      {head(draft.kind === 'room_photo' ? '방 사진 초안' : '도면 초안', '그만두기')}
      <p className="pc-sum"><b>{draft.kind === 'room_photo' ? '장비 ' + c.equip : '방 ' + c.rooms + ' · 장비 ' + c.equip}</b></p>
      <p className="pc-tally"><span>그대로 {c.sure}</span>{c.check > 0 && <em>확인할 것 {c.check}</em>}{c.missing > 0 && <span>도면에 없는 것 {c.missing}</span>}</p>
      {job?.fallback && <p className="pc-warn" role="status">미리 읽어 둔 결과예요 · {job.fallback.reason}</p>}
      <p className="pc-line">{draft.kind === 'room_photo' ? '사진으로 장비 종류와 벽 기준 자리를 짐작했어요' : scaleLine(reading)}</p>
      <div className="pc-scroll">
        {g.check.length > 0 && <section className="pc-group"><h3>확인할 것 {g.check.length}</h3>
          {g.check.map(r => <div key={r.key} className={'plan-row' + (r.id && focus === r.id ? ' is-focus' : '')} data-key={r.key} {...hover(r.id)}>
            <div className="pr-main"><b>{r.label}</b><small>{r.whyText}{r.room ? ' · ' + r.room : ''}</small></div>{choice(r)}
          </div>)}
        </section>}
        {g.missing.length > 0 && <section className="pc-group"><h3>도면에 없는 것 {g.missing.length}</h3>
          {g.missing.map(m => <div key={m.key} className={'plan-row' + (focus === m.id ? ' is-focus' : '')} data-key={m.key} {...hover(m.id)}>
            <div className="pr-main"><b>{m.label}</b><small>{m.kind === 'room' ? '방 · 판의 빈자리에' : m.sub}</small></div>{choice(m)}
          </div>)}
        </section>}
        <section className="pc-group is-sure"><button type="button" className="pc-fold" aria-expanded={all} onClick={() => setAll(!all)}>그대로 놓을 것 {g.sure.length}<i aria-hidden="true">{all ? '접기' : '펼치기'}</i></button>
          {all && <ul className="pc-sure">{g.sure.map(r => <li key={r.key} {...hover(r.id)}><span>{r.label}</span><i aria-hidden="true">→</i><b>{r.target}</b></li>)}</ul>}
        </section>
        {draft.notes.map(n => <p key={n} className="pc-note">{n}</p>)}
      </div>
      <div className="pc-foot is-apply"><button type="button" className="primary" disabled={busy} onClick={() => void apply()}>{busy ? '적용하는 중…' : '이대로 적용'}</button></div>
    </aside>
  );
}
