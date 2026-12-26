// 연구실 일정(2026-12-22 개편): 복잡한 간트(주별 · 일별) 대신 친숙한 달력을 기본으로 두고,
// Asana식 프로젝트별 기간 · 단계 · 담당자 관리와 마감 임박 확인("끝나가는데 다 끝냈나요?") · 기간 재설정을 제공합니다.
import { useMemo, useState, type FormEvent } from 'react';
import type { Phase, Workspace } from './types';
import type { Act } from './views';
import { today as labDay } from './sprites';
import { INSTRUMENT_TYPES } from '../shared/schema.mjs';
import { view } from '../shared/graph.mjs';
import { isSoon, lastLine, usesOf } from '../shared/usage.mjs';
import { PHASE_STATUS, addDays, addMonths, duePhases, linkedRunsForPhase, phaseDaysLeft, spanLabel } from '../shared/phases.mjs';
import { PersonFace } from './Shell';
import { Ic } from './icons';
import './schedule-phases.css';

const DAY = 86400000;
const parse = (s?: string) => { const t = Date.parse(String(s || '').slice(0, 10) + 'T00:00:00Z'); return Number.isNaN(t) ? null : t; };
const shortMd = (iso?: string) => { if (!iso) return ''; const m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10)); return `${m}/${d}`; };
const dotDate = (iso?: string) => iso ? iso.replace(/-/g, '.') : '';
const todayT = () => parse(labDay())!;

type Kind = 'run' | 'reservation' | 'calibration' | 'expiry' | 'deadline' | 'event';
type Item = { id: string; entityId: string; projectId?: string; kind: Kind; title: string; sub: string; t: number; end?: number; time?: string; status?: string; hot: boolean; flag?: string };
const isDue = (i: Item) => i.kind === 'calibration' || i.kind === 'expiry' || i.kind === 'deadline';

const STATUS_COLOR: Record<string, string> = { 계획: '#9aa3b2', 실행: '#c27c0e', 검토: '#6d5bd0', 완료: '#2f855a' };
const KIND_COLOR: Record<Kind, string> = { run: '#1f4fa0', reservation: '#64748b', calibration: '#c2410c', expiry: '#a16207', deadline: '#b42318', event: '#0f766e' };
const PROJ_PALETTE = ['#2563eb', '#0f766e', '#7c3aed', '#c2410c', '#0284c7', '#be185d'];
const projColor = (code: string) => {
  let h = 0;
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) | 0;
  return PROJ_PALETTE[Math.abs(h) % PROJ_PALETTE.length];
};
const color = (i: Item) => i.kind === 'run' ? STATUS_COLOR[i.status || '계획'] || KIND_COLOR.run : KIND_COLOR[i.kind];
const dueText = (left: number | null) => left === null ? '' : left < 0 ? `${Math.abs(left)}일 지남` : left === 0 ? '오늘 마감' : `${left}일 남음`;
const statusCls = (s: Phase['status']) => s === '완료' ? 'is-done' : s === '진행 중' ? 'is-doing' : 'is-todo';

const STORY = /Cytek Aurora|Anti-CD4|R-1181|TSLP/, PER_DAY = 2, LANES = 3;

function useItems(w: Workspace): Item[] {
  return useMemo(() => {
    const ents = w.onto.entities.filter(e => e.status === 'confirmed'), rels = w.onto.relations.filter(r => r.status === 'confirmed');
    const byId = new Map(ents.map(e => [e.id, e]));
    const out = (id: string, type: string) => rels.filter(r => r.from === id && r.type === type).map(r => byId.get(r.to)).filter(Boolean) as typeof ents;
    const inn = (id: string, type: string) => rels.filter(r => r.to === id && r.type === type).map(r => byId.get(r.from)).filter(Boolean) as typeof ents;
    const hot = new Set(w.issues.filter(i => !i.handled).flatMap(i => i.nodes));
    const list: Item[] = [];
    const add = (e: typeof ents[number], kind: Kind, title: string, sub: string, at?: string, extra: Partial<Item> = {}) => {
      const t = parse(at); if (t === null) return;
      list.push({ id: kind[0] + ':' + e.id + ':' + title, entityId: e.id, kind, title, sub, t, hot: hot.has(e.id), ...extra });
    };
    for (const p of ents.filter(e => e.type === 'project')) {
      for (const r of out(p.id, 'contains').filter(r => r.type === 'run' && parse(r.attrs?.date))) {
        list.push({
          id: 'r:' + r.id, entityId: r.id, projectId: p.id, kind: 'run', title: r.name, t: parse(r.attrs.date)!, status: r.attrs.status || '계획', hot: hot.has(r.id),
          sub: [p.name.split(' · ')[0], r.attrs.status || '계획', r.attrs.qc && 'QC ' + r.attrs.qc, out(r.id, 'performed_by').map(x => x.name).join(', ')].filter(Boolean).join(' · ')
        });
      }
    }
    const gv = view(w.onto);
    for (const rv of ents.filter(e => e.type === 'reservation' && parse(e.attrs?.start))) {
      const eq = out(rv.id, 'reserves')[0], who = out(rv.id, 'reserved_by')[0];
      list.push({ id: 'v:' + rv.id, entityId: rv.id, kind: 'reservation', title: (eq?.name || '장비') + ' 예약', sub: (who?.name || '') + ' ' + String(rv.attrs.start).slice(11) + '–' + String(rv.attrs.end || '').slice(11), t: parse(rv.attrs.start)!, time: String(rv.attrs.start).slice(11, 16), hot: hot.has(rv.id) });
    }
    for (const eq of ents.filter(e => INSTRUMENT_TYPES.includes(e.type) && parse(e.attrs?.calibration_due)))
      add(eq, 'calibration', eq.name + ' 교정 만료', eq.attrs.location || '', eq.attrs.calibration_due, { flag: eq.flags?.state });
    for (const lot of ents.filter(e => e.type === 'lot' && Number(e.attrs?.quantity) > 0 && !e.flags?.usage && isSoon(e, w.today)))
      add(lot, 'expiry', lot.name + ' 유효기간', '남은 ' + lot.attrs.quantity + ' ' + (lot.attrs.unit || '') + ' · ' + lastLine(usesOf(gv, lot.id, w.today)), lot.attrs.expiry);
    for (const e of ents) {
      const a = e.attrs || {};
      const pid = (out(e.id, 'supported_by')[0] || out(e.id, 'awarded_as')[0] || out(e.id, 'report_of')[0] || out(e.id, 'covers')[0])?.id;
      if (e.type === 'proposal' && ['작성 중', '준비'].includes(a.status)) add(e, 'deadline', e.name.split(' · ')[0] + ' 계획서 마감', a.status, a.due, { projectId: pid });
      if (e.type === 'grant_report' && a.status !== '제출 완료') add(e, 'deadline', e.name + ' 마감', a.status, a.due, { projectId: pid });
      if (e.type === 'manuscript' && a.due) add(e, 'deadline', e.name + ' 기한', a.status || '', a.due, { projectId: pid });
      if (e.type === 'abstract' && ['작성 중', '미제출'].includes(a.status)) add(e, 'deadline', e.name + ' 초록 마감', a.status, a.due, { projectId: pid });
      if (e.type === 'ethics') add(e, 'deadline', e.name + ' 승인 만료', '', a.expiry);
      if (e.type === 'action_item' && a.status === '열림') add(e, 'deadline', '후속 조치 · ' + e.name.split(' · ')[1], out(e.id, 'managed_by').map(x => x.name).join(', '), a.due);
      if (e.type === 'purchase' && a.due && a.status !== '입고 완료') add(e, 'event', e.name.split(' · ')[1] + ' 입고 예정', a.status || '', a.due);
      if (e.type === 'conference') add(e, 'event', e.name, (a.place || '') + ' · ' + (a.kind || ''), a.start, { end: parse(a.end) ?? undefined });
      if (e.type === 'lab_meeting') add(e, 'event', '랩미팅', inn(e.id, 'presented_at').flatMap(p => out(p.id, 'presented_by')).map(x => x.name).join(', '), a.date, { time: '10:00' });
      if (e.type === 'seminar') add(e, 'event', '세미나 · ' + e.name.split(' · ')[1], a.speaker || '', a.date, { time: '16:00' });
      if (e.type === 'lecture') add(e, 'event', e.name.replace(' · ', ' '), out(e.id, 'presented_by').map(x => x.name).join(', '), a.date);
    }
    // 하루 2~3건으로 정돈해 달력이 한눈에 읽히게 유지합니다.
    const today = todayT();
    const rank = (i: Item) => {
      const e = byId.get(i.entityId);
      if (e && e.createdBy !== 'seed') return 0;
      if (STORY.test(i.title + ' ' + i.sub) && (i.kind !== 'reservation' || i.t === today)) return 0;
      if (isDue(i) && i.hot) return 1;
      if (i.kind === 'deadline') return 2;
      if (i.kind === 'event') return 3;
      if (isDue(i)) return 4;
      if (i.kind === 'run') return 5;
      return 9;
    };
    const used = new Map<number, number>(), kept: Item[] = [];
    const ordered = list.map((i, k) => ({ i, k, r: rank(i) })).sort((a, b) => a.r - b.r || a.i.t - b.i.t || a.k - b.k);
    for (const { i, r } of ordered) {
      if (r > 5) continue;
      const days: number[] = []; for (let d = i.t; d <= (i.end ?? i.t); d += DAY) days.push(d);
      if (days.every(d => (used.get(d) || 0) < (r ? PER_DAY : LANES))) { days.forEach(d => used.set(d, (used.get(d) || 0) + 1)); kept.push(i); }
    }
    return kept;
  }, [w]);
}

export function Schedule({ w, open: openIt, act, tell }: {
  w: Workspace;
  open: (id: string) => void;
  act: Act;
  tell: (to: string, about: string, text: string) => void;
}) {
  const open = (id: string) => { window.dispatchEvent(new CustomEvent('labbing:seen', { detail: 'schedule:' + id })); openIt(id); };
  const [mode, setMode] = useState<'calendar' | 'phases'>('calendar');
  const [projFilter, setProjFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | Phase['status']>('all');
  const [editing, setEditing] = useState<Phase | { projectId?: string } | null>(null);
  const [extendId, setExtendId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string>('');

  const g = useMemo(() => view(w.onto), [w.onto]);
  const projects = useMemo(() => w.onto.entities.filter(e => e.type === 'project' && e.status === 'confirmed').sort((a, b) => a.name.localeCompare(b.name)), [w.onto.entities]);
  const people = useMemo(() => w.onto.entities.filter(e => e.type === 'person' && e.status === 'confirmed').sort((a, b) => a.name.localeCompare(b.name)), [w.onto.entities]);
  const phases = w.phases || [];
  const canEdit = w.lead || w.access?.project === 'edit';
  const dueList = useMemo(() => duePhases(phases, w.today) as (Phase & { left: number })[], [phases, w.today]);
  const items = useItems(w);
  const today = todayT();

  // 프로젝트 필터 칩 목록: 단계가 있는 프로젝트들을 우선 표시
  const phaseProjects = useMemo(() => {
    const ids = new Set(phases.map(p => p.projectId));
    return projects.filter(p => ids.has(p.id));
  }, [projects, phases]);

  const filteredPhases = useMemo(() => phases.filter(p => (projFilter === 'all' || p.projectId === projFilter) && (statusFilter === 'all' || p.status === statusFilter)), [phases, projFilter, statusFilter]);
  const filteredItems = useMemo(() => projFilter === 'all' ? items : items.filter(i => i.projectId === projFilter), [items, projFilter]);

  const hot = items.filter(i => i.hot).length;
  const soon = items.filter(i => isDue(i) && i.t >= today && i.t - today <= 14 * DAY).length;

  const quickComplete = async (p: Phase) => {
    if (!canEdit || busyId) return;
    setBusyId(p.id);
    await act('phase.update', { id: p.id, status: p.status === '완료' ? '진행 중' : '완료' }, p.status === '완료' ? '단계를 진행 중으로 되돌렸어요.' : '단계를 완료했어요.');
    setBusyId('');
  };
  const quickExtend = async (p: Phase, payload: { extendDays?: number; extendMonths?: number }, label: string) => {
    if (!canEdit || busyId) return;
    setBusyId(p.id);
    await act('phase.update', { id: p.id, ...payload }, `${p.title} 기간을 ${label} 연장했어요.`);
    setExtendId(null);
    setBusyId('');
  };
  const nudgeOwner = (p: Phase) => {
    if (!p.ownerId || p.ownerId === w.persona.id) return;
    tell(p.ownerId, p.projectId, `‘${p.title}’ 단계 마감(${p.end})이 다가왔어요. 다 끝났는지, 기간을 다시 잡아야 할지 알려 주세요.`);
  };

  return (
    <section className="schedule">
      <div className="onto-head">
        <div>
          <h1>연구실 일정</h1>
          <p className="sub">달력에서 연구실 일정을 보고, 프로젝트별 기간 · 단계 · 담당자를 관리해요.</p>
        </div>
        <div className="sch-head-acts">
          <div className="seg big">
            <button type="button" className={mode === 'calendar' ? 'on' : ''} onClick={() => setMode('calendar')}>달력</button>
            <button type="button" className={mode === 'phases' ? 'on' : ''} onClick={() => setMode('phases')}>프로젝트 단계{phases.length > 0 ? ` (${phases.length})` : ''}</button>
          </div>
          {canEdit && projects.length > 0 && (
            <button type="button" className="sch-add" onClick={() => setEditing({ projectId: projFilter !== 'all' ? projFilter : projects[0]?.id })}>
              <Ic name="plus" size={16} /><span>단계 추가</span>
            </button>
          )}
        </div>
      </div>

      {/* 마감 임박 · 지난 프로젝트 단계 확인 카드 ("끝나가는데 다 끝냈나요?") */}
      {dueList.length > 0 && (
        <div className="ph-checkin" role="region" aria-label="마감이 다가오는 프로젝트 단계">
          <div className="ph-checkin-head">
            <p className="ph-checkin-title">
              <i className={'ph-checkin-dot' + (dueList.some(x => x.left < 0) ? ' is-late' : '')} aria-hidden="true" />
              마감이 다가오는 단계 · 다 끝냈나요?
            </p>
            <span className="ph-checkin-cnt">{dueList.length}건</span>
          </div>
          <div className="ph-due-list">
            {dueList.map(p => (
              <div key={p.id} className="ph-due-item">
                <div className="ph-due-top">
                  <div className="ph-due-info">
                    <span className="ph-code"><i className="ph-dot" style={{ background: projColor(p.projectCode || p.projectId) }} />{p.projectCode || '과제'}</span>
                    <b>{p.title}</b>
                    <span className={'ph-badge ' + (p.left < 0 ? 'is-late' : 'is-soon')}>{dueText(p.left)}</span>
                    <span className="ph-due-meta">
                      <span>{shortMd(p.start)} ~ {shortMd(p.end)}</span>
                      {p.ownerName && <><span>·</span><PersonFace avatar={p.ownerAvatar} size={18} /><span>{p.ownerName}</span></>}
                    </span>
                  </div>
                  <div className="ph-due-acts">
                    {canEdit && <button type="button" className="primary sm" disabled={busyId === p.id} onClick={() => quickComplete(p)}>완료 처리</button>}
                    {canEdit && <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => setExtendId(extendId === p.id ? null : p.id)}>기간 다시 설정</button>}
                    {p.ownerId && p.ownerId !== w.persona.id && <button type="button" className="ghost sm" onClick={() => nudgeOwner(p)}>담당자 확인</button>}
                  </div>
                </div>
                {extendId === p.id && canEdit && (
                  <div className="ph-extend-bar">
                    <span>기간 연장:</span>
                    <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => quickExtend(p, { extendDays: 14 }, '2주')}>+2주</button>
                    <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => quickExtend(p, { extendMonths: 1 }, '1개월')}>+1개월</button>
                    <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => quickExtend(p, { extendMonths: 2 }, '2개월')}>+2개월</button>
                    <button type="button" className="ghost sm" onClick={() => { setExtendId(null); setEditing(p); }}>날짜 직접 선택</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="pills">
        <span>진행 중 단계 {phases.filter(p => p.status === '진행 중').length}건</span>
        <span className={hot ? 'warn' : ''}>확인이 필요한 일정 {hot}건</span>
        <span>2주 안에 다가오는 기한 {soon}건</span>
        {mode === 'calendar' && (
          <span className="legend-inline">
            {Object.entries(STATUS_COLOR).map(([k, c]) => <i key={k}><b style={{ background: c }} />{k}</i>)}
            <i><b className="dia" style={{ background: KIND_COLOR.calibration }} />교정 만료</i>
            <i><b className="dia" style={{ background: KIND_COLOR.expiry }} />유효기간</i>
            <i><b className="dia" style={{ background: KIND_COLOR.deadline }} />마감</i>
            <i><b style={{ background: KIND_COLOR.event }} />행사</i>
          </span>
        )}
      </div>

      {/* 프로젝트 필터 칩 */}
      {phaseProjects.length > 0 && (
        <div className="ph-filters" role="group" aria-label="프로젝트 필터">
          <button type="button" className={'ph-chip' + (projFilter === 'all' ? ' on' : '')} onClick={() => setProjFilter('all')}>전체 프로젝트</button>
          {phaseProjects.map(p => {
            const code = p.name.split(' · ')[0];
            return (
              <button key={p.id} type="button" className={'ph-chip' + (projFilter === p.id ? ' on' : '')} onClick={() => setProjFilter(projFilter === p.id ? 'all' : p.id)} title={p.name}>
                <i className="ph-dot" style={{ background: projColor(code) }} />
                <span className="ph-chip-name">{p.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {mode === 'calendar' ? (
        <Month
          items={filteredItems}
          phases={phases.filter(p => projFilter === 'all' || p.projectId === projFilter)}
          open={open}
          onPhase={p => setEditing(p)}
          today={today}
          todayIso={w.today}
        />
      ) : (
        <PhaseBoard
          phases={filteredPhases}
          projects={projects}
          projFilter={projFilter}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          g={g}
          todayIso={w.today}
          canEdit={canEdit}
          busyId={busyId}
          extendId={extendId}
          setExtendId={setExtendId}
          onToggle={quickComplete}
          onExtend={quickExtend}
          onEdit={p => setEditing(p)}
          onAdd={projectId => setEditing({ projectId })}
          onOpenProject={open}
          onNudge={nudgeOwner}
          myId={w.persona.id}
        />
      )}

      {editing && (
        <PhaseModal
          initial={'id' in editing ? editing : null}
          defaultProjectId={'id' in editing ? editing.projectId : (editing.projectId || projects[0]?.id || '')}
          projects={projects}
          people={people}
          todayIso={w.today}
          canEdit={canEdit}
          onClose={() => setEditing(null)}
          onSave={async data => {
            const ok = 'id' in editing
              ? await act('phase.update', { id: editing.id, ...data }, '프로젝트 단계를 저장했어요.')
              : await act('phase.add', data, '프로젝트 단계를 추가했어요.');
            if (ok !== null) setEditing(null);
          }}
          onDelete={'id' in editing ? async () => {
            const ok = await act('phase.delete', { id: editing.id }, '프로젝트 단계를 삭제했어요.');
            if (ok !== null) setEditing(null);
          } : undefined}
        />
      )}
    </section>
  );
}

// ── 달력 (기본 화면) ──
function Month({ items, phases, open, onPhase, today, todayIso }: {
  items: Item[];
  phases: Phase[];
  open: (id: string) => void;
  onPhase: (p: Phase) => void;
  today: number;
  todayIso: string;
}) {
  const [cursor, setCursor] = useState(() => { const d = new Date(today); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); });
  const [expanded, setExpanded] = useState<number | null>(null);
  const first = new Date(cursor), y = first.getUTCFullYear(), m = first.getUTCMonth();
  const monthStartIso = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const monthEndIso = `${y}-${String(m + 1).padStart(2, '0')}-${String(new Date(Date.UTC(y, m + 1, 0)).getUTCDate()).padStart(2, '0')}`;
  const monthPhases = useMemo(() => phases.filter(p => p.start <= monthEndIso && p.end >= monthStartIso), [phases, monthStartIso, monthEndIso]);

  const gridStart = cursor - first.getUTCDay() * DAY;
  const weeks = Math.ceil((first.getUTCDay() + new Date(Date.UTC(y, m + 1, 0)).getUTCDate()) / 7);
  const byDay = new Map<number, Item[]>();
  for (const i of items) for (let t = i.t; t <= (i.end ?? i.t); t += DAY) { if (!byDay.has(t)) byDay.set(t, []); byDay.get(t)!.push(i); }
  const order = (i: Item) => isDue(i) ? 0 : i.kind === 'event' && !i.time ? 1 : i.time ? 3 : 2;
  for (const list of byDay.values()) list.sort((a, b) => order(a) - order(b) || String(a.time).localeCompare(String(b.time)));

  // 해당 달에 종료되는 프로젝트 단계를 날짜 셀의 마감 표시로 매핑
  const phaseEndByDay = new Map<number, Phase[]>();
  for (const p of monthPhases) {
    const et = parse(p.end);
    if (et !== null) {
      if (!phaseEndByDay.has(et)) phaseEndByDay.set(et, []);
      phaseEndByDay.get(et)!.push(p);
    }
  }

  const move = (n: number) => { setCursor(Date.UTC(y, m + n, 1)); setExpanded(null); };
  return (
    <div className="month card">
      <div className="m-head">
        <b>{y}년 {m + 1}월</b>
        <span className="btns">
          <button type="button" className="ghost sm" onClick={() => move(-1)}>이전 달</button>
          <button type="button" className="ghost sm" onClick={() => { const d = new Date(today); setCursor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); }}>오늘</button>
          <button type="button" className="ghost sm" onClick={() => move(1)}>다음 달</button>
        </span>
      </div>

      {monthPhases.length > 0 && (
        <div className="m-phases">
          <div className="m-phases-head">
            <b>이달에 진행 중인 프로젝트 단계</b>
            <span>누르면 기간과 담당자를 바꿀 수 있어요</span>
          </div>
          <div className="m-phase-list">
            {monthPhases.map(p => {
              const left = p.status !== '완료' ? phaseDaysLeft(p.end, todayIso) : null;
              return (
                <button key={p.id} type="button" className={'m-phase-pill' + (p.status === '완료' ? ' is-done' : '')} onClick={() => onPhase(p)} title={`${p.projectName || ''} · ${p.start} ~ ${p.end}`}>
                  <i className="ph-dot" style={{ background: projColor(p.projectCode || p.projectId) }} />
                  <span>{p.projectCode}</span>
                  <b>{p.title}</b>
                  <small>{shortMd(p.start)}~{shortMd(p.end)}</small>
                  {p.ownerName && <PersonFace avatar={p.ownerAvatar} size={18} />}
                  <span className={'ph-badge ' + (left !== null && left < 0 ? 'is-late' : left !== null && left <= 7 ? 'is-soon' : statusCls(p.status))}>
                    {left !== null && left <= 7 ? dueText(left) : p.status}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="m-grid">
        {['일', '월', '화', '수', '목', '금', '토'].map(d => <div key={d} className="m-dow">{d}</div>)}
        {Array.from({ length: weeks * 7 }, (_, k) => {
          const t = gridStart + k * DAY, d = new Date(t), inMonth = d.getUTCMonth() === m;
          const dueHere = phaseEndByDay.get(t) || [];
          const list = byDay.get(t) || [];
          const cap = Math.max(1, LANES - dueHere.length);
          const show = expanded === t ? list : list.slice(0, cap), more = list.length - show.length;
          return (
            <div key={t} className={'m-cell' + (inMonth ? '' : ' out') + ([0, 6].includes(d.getUTCDay()) ? ' wkend' : '')}>
              <span className={'m-num' + (t === today ? ' today' : '')}>{d.getUTCDate()}</span>
              {dueHere.map(p => {
                const late = p.status !== '완료' && p.end < todayIso;
                return (
                  <button key={'ph:' + p.id} type="button" className={'m-bar is-phase-due' + (late ? ' is-late' : '')} onClick={() => onPhase(p)} title={`단계 마감 · ${p.projectCode} ${p.title} (${p.start}~${p.end})`}>
                    마감 · {p.title}
                  </button>
                );
              })}
              {show.map(i => i.time
                ? <button key={i.id} type="button" className={'m-timed' + (i.hot ? ' hot' : '')} onClick={() => open(i.entityId)} title={i.title + ' · ' + i.sub}><b style={{ background: color(i) }} />{i.time} {i.title.replace(/ 예약$/, '')}</button>
                : <button key={i.id} type="button" className={'m-bar' + (i.hot ? ' hot' : '')} style={{ background: color(i) }} onClick={() => open(i.entityId)} title={i.title + (i.sub ? ' · ' + i.sub : '')}>{i.kind === 'run' ? i.title + ' · ' + i.status : i.title}</button>)}
              {more > 0 && <button type="button" className="m-more" onClick={() => setExpanded(t)}>+{more}개 더</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── 프로젝트 단계 카드 목록 (간트 대신 단순 목록) ──
function PhaseBoard({ phases, projects, projFilter, statusFilter, setStatusFilter, g, todayIso, canEdit, busyId, extendId, setExtendId, onToggle, onExtend, onEdit, onAdd, onOpenProject, onNudge, myId }: {
  phases: Phase[];
  projects: Workspace['onto']['entities'];
  projFilter: string;
  statusFilter: 'all' | Phase['status'];
  setStatusFilter: (s: 'all' | Phase['status']) => void;
  g: ReturnType<typeof view>;
  todayIso: string;
  canEdit: boolean;
  busyId: string;
  extendId: string | null;
  setExtendId: (id: string | null) => void;
  onToggle: (p: Phase) => void;
  onExtend: (p: Phase, payload: { extendDays?: number; extendMonths?: number }, label: string) => void;
  onEdit: (p: Phase) => void;
  onAdd: (projectId?: string) => void;
  onOpenProject: (id: string) => void;
  onNudge: (p: Phase) => void;
  myId: string;
}) {
  const grouped = useMemo(() => {
    const map = new Map<string, { id: string; name: string; code: string; list: Phase[] }>();
    for (const p of phases) {
      if (!map.has(p.projectId)) {
        const ent = projects.find(x => x.id === p.projectId);
        const name = ent?.name || p.projectName || '프로젝트';
        map.set(p.projectId, { id: p.projectId, name, code: name.split(' · ')[0], list: [] });
      }
      map.get(p.projectId)!.list.push(p);
    }
    return [...map.values()];
  }, [phases, projects]);

  return (
    <div className="ph-board">
      <div className="ph-bar-top">
        <div className="ph-filters" style={{ marginBottom: 0 }}>
          {([['all', '전체 상태'], ['진행 중', '진행 중'], ['예정', '예정'], ['완료', '완료']] as const).map(([k, lbl]) => (
            <button key={k} type="button" className={'ph-chip' + (statusFilter === k ? ' on' : '')} onClick={() => setStatusFilter(k)}>{lbl}</button>
          ))}
        </div>
      </div>

      {!grouped.length ? (
        <div className="card empty">
          <p>조건에 맞는 프로젝트 단계가 아직 없어요.</p>
          {canEdit && projects.length > 0 && (
            <button type="button" className="primary sm" style={{ marginTop: 10 }} onClick={() => onAdd(projFilter !== 'all' ? projFilter : projects[0]?.id)}>첫 단계 추가하기</button>
          )}
        </div>
      ) : grouped.map(gr => {
        const doneN = gr.list.filter(x => x.status === '완료').length;
        return (
          <div key={gr.id} className="ph-proj">
            <div className="ph-proj-head">
              <div className="ph-proj-title">
                <i className="ph-dot" style={{ background: projColor(gr.code) }} />
                <b>{gr.name}</b>
                <small>{gr.list.length}단계 중 {doneN}완료</small>
              </div>
              <div className="ph-proj-acts">
                <button type="button" className="ghost sm" onClick={() => onOpenProject(gr.id)}>과제 기록</button>
                {canEdit && <button type="button" className="ghost sm" onClick={() => onAdd(gr.id)}>+ 단계</button>}
              </div>
            </div>

            <div className="ph-rows">
              {gr.list.map(p => {
                const left = p.status !== '완료' ? phaseDaysLeft(p.end, todayIso) : null;
                const runs = linkedRunsForPhase(g, p);
                const lastHist = p.history?.[0];
                return (
                  <div key={p.id} className={'ph-row' + (p.status === '완료' ? ' is-done' : '')}>
                    <div className="ph-row-main">
                      <div className="ph-row-l">
                        <button type="button" className={'ph-check' + (p.status === '완료' ? ' on' : '')} disabled={!canEdit || busyId === p.id} onClick={() => onToggle(p)} aria-label={p.status === '완료' ? '완료 해제' : '완료로 표시'} title={p.status === '완료' ? '진행 중으로 되돌리기' : '완료 처리'}>
                          <Ic name="check" size={14} />
                        </button>
                        <div className="ph-row-txt">
                          <div className="ph-row-name">
                            <span>{p.title}</span>
                            <span className={'ph-badge ' + statusCls(p.status)}>{p.status}</span>
                            {left !== null && left <= 7 && <span className={'ph-badge ' + (left < 0 ? 'is-late' : 'is-soon')}>{dueText(left)}</span>}
                          </div>
                          {p.note && <p className="ph-row-note">{p.note}</p>}
                          <div className="ph-row-sub">
                            {runs.total > 0 && (
                              <button type="button" className="ph-runs-link" onClick={() => onOpenProject(p.projectId)}>
                                연결 실험 {runs.inSpan > 0 ? `${runs.inSpan}건 (기간 내)` : `${runs.total}건`} · 완료 {runs.done}{runs.doing ? ` · 진행 ${runs.doing}` : ''}
                              </button>
                            )}
                            {lastHist && <span>기간 조정 {p.history!.length}회 (이전 {lastHist.from})</span>}
                          </div>
                        </div>
                      </div>

                      <div className="ph-row-r">
                        <div className="ph-period">
                          <span>{dotDate(p.start)} ~ {dotDate(p.end)}</span>
                          <small>{spanLabel(p.start, p.end)}</small>
                        </div>
                        {p.ownerName && (
                          <span className="ph-owner">
                            <PersonFace avatar={p.ownerAvatar} size={20} />
                            <span>{p.ownerName}</span>
                          </span>
                        )}
                        <div className="ph-row-btns">
                          {canEdit && p.status !== '완료' && (
                            <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => setExtendId(extendId === p.id ? null : p.id)}>기간 연장</button>
                          )}
                          {p.ownerId && p.ownerId !== myId && left !== null && left <= 7 && (
                            <button type="button" className="ghost sm" onClick={() => onNudge(p)}>확인 보내기</button>
                          )}
                          {canEdit && <button type="button" className="ghost sm" onClick={() => onEdit(p)}>수정</button>}
                        </div>
                      </div>
                    </div>

                    {extendId === p.id && canEdit && (
                      <div className="ph-extend-bar">
                        <span>기간 다시 설정:</span>
                        <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => onExtend(p, { extendDays: 14 }, '2주')}>+2주</button>
                        <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => onExtend(p, { extendMonths: 1 }, '1개월')}>+1개월</button>
                        <button type="button" className="ghost sm" disabled={busyId === p.id} onClick={() => onExtend(p, { extendMonths: 2 }, '2개월')}>+2개월</button>
                        <button type="button" className="ghost sm" onClick={() => { setExtendId(null); onEdit(p); }}>날짜 직접 선택</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── 단계 추가 / 수정 모달 ──
function PhaseModal({ initial, defaultProjectId, projects, people, todayIso, canEdit, onClose, onSave, onDelete }: {
  initial: Phase | null;
  defaultProjectId: string;
  projects: Workspace['onto']['entities'];
  people: Workspace['onto']['entities'];
  todayIso: string;
  canEdit: boolean;
  onClose: () => void;
  onSave: (data: { projectId: string; title: string; start: string; end: string; ownerId: string; status: Phase['status']; note: string }) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [projectId, setProjectId] = useState(initial?.projectId || defaultProjectId);
  const [title, setTitle] = useState(initial?.title || '');
  const [start, setStart] = useState(initial?.start || todayIso);
  const [end, setEnd] = useState(initial?.end || addMonths(todayIso, 2));
  const [ownerId, setOwnerId] = useState(initial?.ownerId || '');
  const [status, setStatus] = useState<Phase['status']>(initial?.status || '진행 중');
  const [note, setNote] = useState(initial?.note || '');
  const [busy, setBusy] = useState(false);

  const valid = !!projectId && title.trim().length > 0 && !!start && !!end && end >= start;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy || !canEdit) return;
    setBusy(true);
    try { await onSave({ projectId, title: title.trim(), start, end, ownerId, status, note: note.trim() }); }
    finally { setBusy(false); }
  };

  return (
    <div className="ph-modal-wrap" role="dialog" aria-modal="true" aria-label={initial ? '프로젝트 단계 수정' : '프로젝트 단계 추가'} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="ph-modal" onSubmit={submit}>
        <div className="ph-modal-head">
          <h2>{initial ? (canEdit ? '프로젝트 단계 수정' : '프로젝트 단계 보기') : '프로젝트 단계 추가'}</h2>
          <button type="button" className="tb-ic" aria-label="닫기" onClick={onClose}><Ic name="x" size={18} /></button>
        </div>

        <label className="ph-field">
          <span>프로젝트</span>
          <select value={projectId} disabled={!canEdit} onChange={e => setProjectId(e.target.value)}>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>

        <label className="ph-field">
          <span>단계 이름</span>
          <input value={title} disabled={!canEdit} maxLength={80} autoFocus placeholder="예: 세포 모델 구축 · 1차 유세포 검증" onChange={e => setTitle(e.target.value)} />
        </label>

        <div className="ph-dates">
          <label className="ph-field">
            <span>시작일</span>
            <input type="date" value={start} disabled={!canEdit} onChange={e => { const v = e.target.value; setStart(v); if (v > end) setEnd(addMonths(v, 1)); }} />
          </label>
          <label className="ph-field">
            <span>종료일</span>
            <input type="date" value={end} min={start} disabled={!canEdit} onChange={e => setEnd(e.target.value)} />
          </label>
        </div>

        {canEdit && (
          <div className="ph-presets">
            <button type="button" onClick={() => setEnd(addMonths(start, 1))}>1개월 구간</button>
            <button type="button" onClick={() => setEnd(addMonths(start, 2))}>2개월 구간</button>
            <button type="button" onClick={() => setEnd(addMonths(start, 3))}>3개월 구간</button>
            <button type="button" onClick={() => setEnd(addDays(end < todayIso ? todayIso : end, 14))}>+2주 연장</button>
            <button type="button" onClick={() => setEnd(addMonths(end < todayIso ? todayIso : end, 1))}>+1개월 연장</button>
          </div>
        )}

        <label className="ph-field">
          <span>담당자</span>
          <select value={ownerId} disabled={!canEdit} onChange={e => setOwnerId(e.target.value)}>
            <option value="">담당자 미지정</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name} ({p.attrs?.class || '구성원'})</option>)}
          </select>
        </label>

        <div className="ph-field">
          <span>상태</span>
          <div className="ph-status-seg">
            {(PHASE_STATUS as Phase['status'][]).map(st => (
              <button key={st} type="button" disabled={!canEdit} className={status === st ? 'on' : ''} onClick={() => setStatus(st)}>{st}</button>
            ))}
          </div>
        </div>

        <label className="ph-field">
          <span>메모 (선택)</span>
          <input value={note} disabled={!canEdit} maxLength={200} placeholder="예: 완료 기준이나 확인해야 할 실험 조건" onChange={e => setNote(e.target.value)} />
        </label>

        {initial?.history && initial.history.length > 0 && (
          <div className="ph-hist">
            <b>기간 변경 기록</b>
            {initial.history.slice(0, 3).map((h, idx) => (
              <span key={idx}>{h.by} · {h.from} → {h.to}</span>
            ))}
          </div>
        )}

        <div className="ph-modal-foot">
          {canEdit && onDelete && <button type="button" className="ghost sm is-del" disabled={busy} onClick={async () => { setBusy(true); try { await onDelete(); } finally { setBusy(false); } }}>삭제</button>}
          <button type="button" className="ghost sm" onClick={onClose}>닫기</button>
          {canEdit && <button type="submit" className="primary sm" disabled={!valid || busy}>{busy ? '저장 중…' : '저장'}</button>}
        </div>
      </form>
    </div>
  );
}
