// 연구실 일정입니다. 온톨로지의 실행 · 장비 예약 · 교정 만료 · 시약 유효기간, 그리고 마감(계획서 · 보고서 · 원고 · 초록 · 윤리 승인)과 행사(학회 · 랩미팅 · 세미나 · 강의)를 간트와 달력 두 가지로 보여 줍니다.
// 처음에는 달력이 열립니다. 줄로 늘어놓아 보는 표는 [주별](최근 3주 · 앞으로 5주) · [일별](지난 3일 · 앞으로 11일) 탭이고, 화면에 '간트'라는 말은 쓰지 않습니다(사용자 의견 2026-12-11).
// 주별 · 일별 표는 날짜 칸 폭을 화면 폭에 맞춰 계산해 전체 기간이 가로 스크롤 없이 한눈에 보이게 합니다(일별은 날짜를 읽을 수 있게 칸을 넓게 두고, 좁은 화면에서는 가로로 넘깁니다).
// 달력은 종일 일정을 색 막대로, 시간 일정을 점과 시각으로 보여 주고, 넘치는 날은 '+N개 더'로 묶습니다.
// 일정은 온톨로지에서 계산할 뿐 화면에서 고치지 않습니다(바꾸는 일은 대화와 승인으로 합니다).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Workspace } from './types';
import { today as labDay } from './sprites';
import { INSTRUMENT_TYPES } from '../shared/schema.mjs';
import { view } from '../shared/graph.mjs';
import { isSoon, lastLine, usesOf } from '../shared/usage.mjs';

const DAY = 86400000;
const parse = (s?: string) => { const t = Date.parse(String(s || '').slice(0, 10) + 'T00:00:00Z'); return Number.isNaN(t) ? null : t; };
const md = (t: number) => { const d = new Date(t); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
const todayT = () => parse(labDay())!;

type Kind = 'run' | 'reservation' | 'calibration' | 'expiry' | 'deadline' | 'event';
// end가 있으면 여러 날에 걸친 일정(학회)입니다. done은 이미 끝낸 마감입니다.
type Item = { id: string; entityId: string; kind: Kind; title: string; sub: string; t: number; end?: number; time?: string; status?: string; hot: boolean; flag?: string };
const isDue = (i: Item) => i.kind === 'calibration' || i.kind === 'expiry' || i.kind === 'deadline';
type Group = { id: string; title: string; items: Item[] };

const STATUS_COLOR: Record<string, string> = { 계획: '#9aa3b2', 실행: '#c27c0e', 검토: '#6d5bd0', 완료: '#2f855a' };
const KIND_COLOR: Record<Kind, string> = { run: '#1f4fa0', reservation: '#64748b', calibration: '#c2410c', expiry: '#a16207', deadline: '#b42318', event: '#0f766e' };
const color = (i: Item) => i.kind === 'run' ? STATUS_COLOR[i.status || '계획'] || KIND_COLOR.run : KIND_COLOR[i.kind];

// D-day: 교정 만료 · 유효기간처럼 기한이 있는 일정에 붙입니다.
function dday(t: number, today: number) {
  const n = Math.round((t - today) / DAY);
  return n === 0 ? 'D-day' : n > 0 ? 'D-' + n : 'D+' + -n + ' 지남';
}

function useItems(w: Workspace): Group[] {
  return useMemo(() => {
    const ents = w.onto.entities.filter(e => e.status === 'confirmed'), rels = w.onto.relations.filter(r => r.status === 'confirmed');
    const byId = new Map(ents.map(e => [e.id, e]));
    const out = (id: string, type: string) => rels.filter(r => r.from === id && r.type === type).map(r => byId.get(r.to)).filter(Boolean) as typeof ents;
    const hot = new Set(w.issues.filter(i => !i.handled).flatMap(i => i.nodes));
    const groups: Group[] = [];
    for (const p of ents.filter(e => e.type === 'project')) {
      const items = out(p.id, 'contains').filter(r => r.type === 'run' && parse(r.attrs?.date)).map(r => ({
        id: 'r:' + r.id, entityId: r.id, kind: 'run' as Kind, title: r.name, t: parse(r.attrs.date)!, status: r.attrs.status || '계획', hot: hot.has(r.id),
        sub: [r.attrs.status || '계획', r.attrs.qc && 'QC ' + r.attrs.qc, out(r.id, 'performed_by').map(x => x.name).join(', ')].filter(Boolean).join(' · ')
      })).sort((a, b) => a.t - b.t);
      if (items.length) groups.push({ id: p.id, title: p.name, items });
    }
    const ops: Item[] = [], gv = view(w.onto);
    for (const rv of ents.filter(e => e.type === 'reservation' && parse(e.attrs?.start))) {
      const eq = out(rv.id, 'reserves')[0], who = out(rv.id, 'reserved_by')[0];
      ops.push({ id: 'v:' + rv.id, entityId: rv.id, kind: 'reservation', title: (eq?.name || '장비') + ' 예약', sub: (who?.name || '') + ' ' + String(rv.attrs.start).slice(11) + '–' + String(rv.attrs.end || '').slice(11), t: parse(rv.attrs.start)!, time: String(rv.attrs.start).slice(11, 16), hot: hot.has(rv.id) });
    }
    for (const eq of ents.filter(e => INSTRUMENT_TYPES.includes(e.type) && parse(e.attrs?.calibration_due)))
      ops.push({ id: 'c:' + eq.id, entityId: eq.id, kind: 'calibration', title: eq.name + ' 교정 만료', sub: eq.flags?.calibration || '', t: parse(eq.attrs.calibration_due)!, hot: hot.has(eq.id), flag: eq.flags?.calibration });
    for (const lot of ents.filter(e => e.type === 'lot' && parse(e.attrs?.expiry)))
      ops.push({ id: 'x:' + lot.id, entityId: lot.id, kind: 'expiry', title: lot.name.replace(/^(.*) lot .*$/, '$1') + ' 유효기간', sub: [lot.name.match(/lot .*$/)?.[0], lot.flags?.usage || (isSoon(lot, w.today) ? lastLine(usesOf(gv, lot.id, w.today)) : '')].filter(Boolean).join(' · '), t: parse(lot.attrs.expiry)!, hot: hot.has(lot.id), flag: lot.flags?.usage });
    // 장비 · 시약은 과제보다 앞에 둡니다(맨 아래에 있어 찾기 어렵다는 의견, 2026-12-10).
    if (ops.length) groups.unshift({ id: 'ops', title: '장비 · 시약', items: ops.sort((a, b) => a.t - b.t) });
    // 마감: 아직 끝내지 않은 것만 올립니다. 끝낸 마감은 일정이 아니라 기록입니다.
    const due: Item[] = [], inn = (id: string, type: string) => rels.filter(r => r.to === id && r.type === type).map(r => byId.get(r.from)).filter(Boolean) as typeof ents;
    const add = (list: Item[], e: (typeof ents)[number], kind: Kind, title: string, sub: string, date?: string, extra: Partial<Item> = {}) => { const t = parse(date); if (t !== null) list.push({ id: kind[0] + ':' + e.id + ':' + title, entityId: e.id, kind, title, sub, t, hot: hot.has(e.id), ...extra }); };
    for (const e of ents) {
      const a = e.attrs || {};
      if (e.type === 'proposal' && ['작성 중', '준비'].includes(a.status)) add(due, e, 'deadline', e.name.split(' · ')[0] + ' 계획서 접수 마감', a.status + (a.progress ? ' · 작성 ' + a.progress : ''), a.due);
      if (e.type === 'grant_report' && a.status !== '제출 완료') add(due, e, 'deadline', e.name + ' 마감', a.status, a.due);
      if (e.type === 'manuscript' && a.due) add(due, e, 'deadline', e.name + (a.status === '수정 중' ? ' 수정본 기한' : ' 기한'), a.status, a.due);
      if (e.type === 'abstract' && ['작성 중', '미제출'].includes(a.status)) add(due, e, 'deadline', out(e.id, 'submitted_to').map(x => x.name.split(' ').slice(0, 2).join(' ')).join('') + ' 초록 마감', e.name.split(' · ')[0] + ' · ' + a.status, a.due);
      if (e.type === 'ethics') add(due, e, 'deadline', e.name.split(' ').slice(0, 2).join(' ') + ' 윤리 승인 만료', '적용 과제 ' + inn(e.id, 'approved_under').filter(x => x.type === 'project').length + '개', a.expiry);
      if (e.type === 'evaluation' && a.result === '예정') add(due, e, 'deadline', e.name, a.kind + ' 평가', a.date);
      if (e.type === 'server' && a.warranty) add(due, e, 'deadline', e.name + ' 보증 만료', a.kind || '', a.warranty);
      if (e.type === 'degree_milestone' && a.status === '예정') add(due, e, 'deadline', e.name, '학위 과정', a.date);
      if (e.type === 'license') add(due, e, 'deadline', e.name + ' 만료', a.seats || '', a.expiry);
      if (e.type === 'agreement') add(due, e, 'deadline', e.name + ' 만료', a.kind || '', a.expiry);
      if (e.type === 'training' && a.expiry) add(due, e, 'deadline', e.name.replace(' · ', ' ') + ' 만료', '교육 이수', a.expiry);
      if (e.type === 'fund' && Number(String(a.rate).replace('%', '')) < 60) add(due, e, 'deadline', e.name + ' 집행 마감', '집행률 ' + a.rate, a.due);
      if (e.type === 'conference' && inn(e.id, 'attends').some(x => x.type === 'registration' && x.attrs?.status === '미등록')) add(due, e, 'deadline', e.name.split(' ').slice(0, 2).join(' ') + ' 사전등록 마감', '미등록 ' + inn(e.id, 'attends').filter(x => x.type === 'registration' && x.attrs?.status === '미등록').length + '명', a.early_due);
    }
    if (due.length) groups.unshift({ id: 'due', title: '마감 · 기한', items: due.sort((a, b) => a.t - b.t) });
    // 행사: 학회(기간) · 랩미팅 · 세미나 · 강의
    const events: Item[] = [];
    for (const e of ents) {
      const a = e.attrs || {};
      if (e.type === 'purchase' && a.due && a.status !== '입고 완료') add(events, e, 'event', e.name.split(' · ')[1] + ' 입고 예정', e.name.split(' · ')[0] + ' · ' + a.status, a.due);
      if (e.type === 'conference') add(events, e, 'event', e.name, a.place + ' · ' + a.kind, a.start, { end: parse(a.end) ?? undefined });
      if (e.type === 'lab_meeting') add(events, e, 'event', '랩미팅', inn(e.id, 'presented_at').flatMap(p => out(p.id, 'presented_by')).map(x => x.name).join(', '), a.date, { time: '10:00' });
      if (e.type === 'seminar') add(events, e, 'event', '세미나 · ' + e.name.split(' · ')[1], a.speaker || '', a.date, { time: '16:00' });
      if (e.type === 'lecture') add(events, e, 'event', e.name.replace(' · ', ' '), out(e.id, 'presented_by').map(x => x.name).join(', ') + ' · ' + (a.status || ''), a.date);
    }
    if (events.length) groups.push({ id: 'events', title: '학회 · 랩미팅 · 강의 · 입고', items: events.sort((a, b) => a.t - b.t) });
    return fit(groups, byId);
  }, [w]);
}
// 데모용 일정 줄이기(사용자 의견 2026-12-11 "일정에 안 쓰는 정보가 너무 많아 … 더 보기 안 눌러도 될 정도로만 일정을 줄여 볼까?").
// 하루 2~3개까지만 남기고 나머지는 일정 화면에서 뺍니다("너무 많을 필요가 없어요" → "하루 한 건은 너무 적어요, 두세 건"). 기록 · 관계도 · Bot 답에는 그대로 있습니다.
// 남기는 것: 내가 만든 일정과 이야기에 나오는 것(Cytek Aurora · Anti-CD4 · R-1181 · TSLP, 장비 예약은 오늘 것만)은 하루 3개까지 →
// 그 밖에는 확인이 필요한 기한 → 마감 → 행사(학회 · 랩미팅 · 세미나) → 그 밖의 기한 → 실행 순으로 하루 2개. 다른 날의 장비 예약은 뺍니다.
// 여러 날에 걸친 일정(학회)은 걸친 날이 모두 비어 있을 때만 남깁니다.
const STORY = /Cytek Aurora|Anti-CD4|R-1181|TSLP/, PER_DAY = 2;
function fit(groups: Group[], byId: Map<string, Workspace['onto']['entities'][number]>): Group[] {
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
  const used = new Map<number, number>(), keep = new Set<string>();
  const order = groups.flatMap(g => g.items).map((i, k) => ({ i, k, r: rank(i) })).sort((a, b) => a.r - b.r || a.i.t - b.i.t || a.k - b.k);
  for (const { i, r } of order) {
    if (r > 5) continue;
    const days: number[] = []; for (let d = i.t; d <= (i.end ?? i.t); d += DAY) days.push(d);
    if (days.every(d => (used.get(d) || 0) < (r ? PER_DAY : LANES))) { days.forEach(d => used.set(d, (used.get(d) || 0) + 1)); keep.add(i.id); }
  }
  // 남은 실행은 과제마다 한두 건이라, 과제별 묶음 대신 '실험 실행' 한 묶음으로 모읍니다(주별 · 일별 줄이 열 줄 넘게 늘어나지 않게). 과제 번호는 설명 앞에 붙입니다.
  const heads = new Set(['ops', 'due', 'events']), left = groups.map(g => ({ ...g, items: g.items.filter(i => keep.has(i.id)) })).filter(g => g.items.length);
  const runs = left.filter(g => !heads.has(g.id)).flatMap(g => g.items.map(i => ({ ...i, sub: g.title.split(' · ')[0] + ' · ' + i.sub }))).sort((a, b) => a.t - b.t);
  const others = left.filter(g => heads.has(g.id)), at = others.findIndex(g => g.id === 'events');
  if (runs.length) others.splice(at < 0 ? others.length : at, 0, { id: 'runs', title: '실험 실행', items: runs });
  return others;
}

export function Schedule({ w, open: openIt }: { w: Workspace; open: (id: string) => void }) {
  // 일정에서 무엇을 눌렀는지 사용성 평가 창에 알립니다(src/Usability.tsx '일정' 과업).
  const open = (id: string) => { window.dispatchEvent(new CustomEvent('labbing:seen', { detail: 'schedule:' + id })); openIt(id); };
  const [mode, setMode] = useState<'calendar' | 'week' | 'day'>('calendar');
  // 13개월치를 다 펼치지 않고, 주별은 최근 3주와 앞으로 5주, 일별은 지난 3일과 앞으로 11일만 봅니다(마감은 앞쪽이 중요합니다). 그 밖의 일정은 달력에서 달을 넘겨 봅니다.
  const [back, ahead] = mode === 'day' ? [3, 11] : [21, 35];
  const every = useItems(w), today = todayT(), from = today - back * DAY, to = today + ahead * DAY;
  const groups = every.map(g => ({ ...g, items: g.items.filter(i => (i.end ?? i.t) >= from && i.t <= to) })).filter(g => g.items.length);
  const all = groups.flatMap(g => g.items), outside = every.flatMap(g => g.items).length - all.length;
  const hot = all.filter(i => i.hot).length, soon = all.filter(i => isDue(i) && i.t >= today && i.t - today <= 14 * DAY).length;
  return (
    <section className="schedule">
      <div className="onto-head">
        <div>
          <h1>연구실 일정</h1>
          <p className="sub">실행 · 예약 · 교정과 유효기간, 계획서 · 보고서 · 원고 · 초록 마감, 학회 · 랩미팅 · 강의를 관계도에서 모았습니다.</p>
        </div>
        <div className="seg big">{([['calendar', '달력'], ['week', '주별'], ['day', '일별']] as const).map(([k, label]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{label}</button>)}</div>
      </div>
      <div className="pills">
        <span>{mode === 'day' ? '지난 3일 · 앞으로 11일' : '최근 3주 · 앞으로 5주'} 일정 {all.length}건</span>
        <span className={hot ? 'warn' : ''}>확인이 필요한 일정 {hot}건</span>
        <span>2주 안에 다가오는 기한 {soon}건</span>
        <span className="legend-inline">{Object.entries(STATUS_COLOR).map(([k, c]) => <i key={k}><b style={{ background: c }} />{k}</i>)}<i><b className="dia" style={{ background: KIND_COLOR.calibration }} />교정 만료</i><i><b className="dia" style={{ background: KIND_COLOR.expiry }} />유효기간</i><i><b style={{ background: KIND_COLOR.reservation }} />예약</i><i><b className="dia" style={{ background: KIND_COLOR.deadline }} />마감</i><i><b style={{ background: KIND_COLOR.event }} />행사</i></span>
      </div>
      {mode === 'calendar' ? <Month items={every.flatMap(g => g.items)} open={open} today={today} /> : <Gantt scale={mode} groups={groups} open={open} today={today} from={from} to={to} />}
      {mode !== 'calendar' && <p className="hint">묶음 줄을 누르면 그 안의 일정이 펼쳐집니다. 이 기간 밖의 일정 {outside.toLocaleString()}건은 달력에서 볼 수 있습니다.</p>}
    </section>
  );
}

// ── 주별 · 일별 표 ──
const ROW = 44, HEAD = 52;

function Gantt({ scale, groups, open, today, from, to }: { scale: 'week' | 'day'; groups: Group[]; open: (id: string) => void; today: number; from: number; to: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1100), LEFT = width > 900 ? 440 : 360;   // 넓으면 이름 칸을 넓힙니다

  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  // 처음에는 모든 묶음을 접어 둡니다(한 줄에 작은 막대로). 누르면 펼쳐집니다(사용자 의견 2026-12-11 "예시 일정들은 다 접어 놓은 상태로 첫 보여 주기").
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // 표가 화면보다 넓으면(좁은 화면의 일별) 오늘이 보이는 자리에서 엽니다.
  const todayX = useRef(0);
  useEffect(() => { const r = box.current?.querySelector<HTMLElement>('.g-right'); if (r && r.scrollWidth > r.clientWidth + 2) r.scrollLeft = Math.max(0, todayX.current - r.clientWidth / 3); }, [scale, width]);
  const closed = (id: string) => !opened[id];
  const all = groups.flatMap(g => g.items);
  if (!all.length) return <div className="card empty">아직 날짜가 있는 일정이 없습니다. 연구노트나 재고 · 장비 현황을 첨부해 주세요.</div>;
  const start = from, end = to;
  const days = Math.round((end - start) / DAY) + 1;
  // 날짜 칸 폭을 남은 폭에 맞춥니다. 너무 좁아지면 최소 폭을 두고 그때만 가로로 넘칩니다.
  // 주별은 8주가 가로로 한눈에 들어오게 날짜 칸을 좁게(최소 6px) 둡니다. 일별은 날짜 · 요일을 읽을 수 있게 넓게(최소 40px) 둡니다.
  const dw = Math.max(scale === 'day' ? 40 : 6, (width - LEFT - 2) / days), x = (t: number) => ((t - start) / DAY) * dw;
  todayX.current = x(today);
  type Row = { kind: 'group'; g: Group } | { kind: 'item'; i: Item; g: Group };
  const rows: Row[] = [];
  groups.forEach(g => { rows.push({ kind: 'group', g }); if (!closed(g.id)) g.items.forEach(i => rows.push({ kind: 'item', i, g })); });
  const yOf = new Map<string, number>(); rows.forEach((r, k) => r.kind === 'item' && yOf.set(r.i.id, k * ROW + ROW / 2));
  const svgW = days * dw, svgH = rows.length * ROW;
  const ticks = Array.from({ length: days }, (_, k) => start + k * DAY);
  // 일별은 날마다 날짜와 요일을, 주별은 월요일마다 그 주의 첫날을 적습니다.
  const WD = '일월화수목금토';
  const label = (d: Date) => scale === 'day' ? d.getUTCDate() + ' ' + WD[d.getUTCDay()] : d.getUTCDay() === 1 ? (d.getUTCMonth() + 1) + '/' + d.getUTCDate() : '';
  // 같은 프로젝트의 실행을 시간 순서로 잇는 직각 연결선
  const links = groups.filter(g => !['ops', 'due', 'events', 'runs'].includes(g.id) && !closed(g.id)).flatMap(g => g.items.slice(1).map((i, k) => [g.items[k], i] as const));
  // 묶음으로 바로 가기: 줄이 많아 아래 묶음이 어디 있는지 모르는 일이 없게, 묶음 이름을 위에 늘어놓습니다.
  const jump = (id: string) => { setOpened(o => ({ ...o, [id]: true })); requestAnimationFrame(() => box.current?.querySelector('[data-group="' + id + '"]')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })); };
  const heads = groups.filter(g => ['ops', 'due', 'events'].includes(g.id)), runs = groups.filter(g => !heads.includes(g));
  const jumps = [...heads.filter(g => g.id !== 'events'), ...(runs.length ? [{ id: runs[0].id, title: runs.length === 1 ? runs[0].title : '과제별 실행', items: runs.flatMap(g => g.items) }] : []), ...heads.filter(g => g.id === 'events')];
  return (<>
    <nav className="g-jump" aria-label="묶음 바로 가기">{jumps.map(g => <button key={g.id} type="button" onClick={() => jump(g.id)}>{g.title}<em>{g.items.length}</em></button>)}</nav>
    <div className="gantt card" ref={box}>
      <div className="g-left" style={{ width: LEFT }}>
        <div className="g-head g-cols" style={{ height: HEAD }}><span>번호</span><span>일정</span><span>날짜</span><span>상태</span></div>
        {rows.map((r, k) => r.kind === 'group'
          ? <button key={r.g.id} data-group={r.g.id} className="g-row g-group" style={{ height: ROW }} onClick={() => setOpened({ ...opened, [r.g.id]: !opened[r.g.id] })}><span>{closed(r.g.id) ? '▸' : '▾'} {groups.indexOf(r.g) + 1}</span><span className="g-name">{r.g.title}</span><span>{r.g.items.length}건</span><span>{r.g.items.some(i => i.hot) && <em className="tag late">확인 {r.g.items.filter(i => i.hot).length}</em>}</span></button>
          : <button key={r.i.id} className={'g-row g-cols' + (r.i.hot ? ' is-hot' : '')} style={{ height: ROW }} onClick={() => open(r.i.entityId)} title="관계도에서 보기">
              <span className="g-wbs">{groups.indexOf(r.g) + 1}.{r.g.items.indexOf(r.i) + 1}</span>
              <span className={'g-name' + (r.i.sub ? '' : ' is-two')} title={r.i.title}>{r.i.title}{r.i.sub && <small>{r.i.sub}</small>}</span>
              <span className="g-date">{md(r.i.t)}</span>
              <span>{r.i.kind === 'run' ? <em className="tag" style={{ color: color(r.i), borderColor: color(r.i) }}>{r.i.status}</em> : isDue(r.i) ? <em className={'tag' + (r.i.t < today ? ' late' : '')}>{r.i.flag ? '처리됨' : dday(r.i.t, today)}</em> : <em className="tag">{r.i.time || (r.i.end ? Math.round((r.i.end - r.i.t) / DAY) + 1 + '일' : '종일')}</em>}</span>
            </button>)}
      </div>
      <div className="g-right">
        <svg width={svgW} height={HEAD + svgH} className="g-svg" role="img" aria-label={'연구실 일정 ' + (scale === 'day' ? '일별' : '주별') + ' 표'}>
          {ticks.map((t, k) => {
            const d = new Date(t), weekend = [0, 6].includes(d.getUTCDay()), first = d.getUTCDate() === 1 || (k === 0 && d.getUTCDate() <= 24);
            return (
              <g key={t}>
                {weekend && <rect x={k * dw} y={HEAD} width={dw} height={svgH} className="g-weekend" />}
                <line x1={k * dw} x2={k * dw} y1={HEAD - 18} y2={HEAD + svgH} className={first ? 'g-month-line' : 'g-grid'} />
                {first && <text x={k * dw + 4} y={18} className="g-month">{d.getUTCMonth() + 1}월</text>}
                {label(d) && <text x={scale === 'day' ? k * dw + dw / 2 : k * dw + 2} y={HEAD - 8} textAnchor={scale === 'day' ? 'middle' : 'start'} className="g-day">{label(d)}</text>}
              </g>
            );
          })}
          {rows.map((r, k) => r.kind === 'group' && <rect key={r.g.id} x={0} y={HEAD + k * ROW} width={svgW} height={ROW} className="g-group-bg" />)}
          {links.map(([a, b]) => {
            const ya = yOf.get(a.id), yb = yOf.get(b.id);
            if (ya === undefined || yb === undefined) return null;
            const x1 = x(a.t) + Math.max(dw - 3, 10), x2 = x(b.t) + 2, mid = x1 + Math.max(8, (x2 - x1) / 2);
            return <path key={a.id + b.id} d={`M${x1},${HEAD + ya} H${mid} V${HEAD + yb} H${x2}`} className="g-link" markerEnd="url(#g-arrow)" />;
          })}
          <defs><marker id="g-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 10 5 0 10z" fill="#8aa0b4" /></marker></defs>
          {rows.map((r, k) => {
            const cy = HEAD + k * ROW + ROW / 2;
            if (r.kind === 'group') {
              const a = x(r.g.items[0].t), b = x(r.g.items[r.g.items.length - 1].t) + dw;
              // 접힌 과제는 그 안의 실행을 작은 막대로 한 줄에 보여 줍니다.
              return closed(r.g.id)
                ? <g key={'gb' + r.g.id}>{r.g.items.map(i => !isDue(i) ? <rect key={i.id} x={x(i.t) + 3} y={cy - 6} width={Math.max(((i.end ?? i.t) - i.t) / DAY * dw + dw - 6, 6)} height={12} rx={3} fill={color(i)} opacity={0.9} /> : <circle key={i.id} cx={x(i.t) + dw / 2} cy={cy} r={4.5} fill={color(i)} />)}</g>
                : <rect key={'gb' + r.g.id} x={a + 1} y={cy - 3} width={Math.max(b - a - 2, 6)} height={6} rx={3} className="g-span" />;
            }
            const i = r.i, c = color(i);
            if (isDue(i)) {
              const cx = x(i.t) + dw / 2, s = Math.min(11, Math.max(7, dw / 2.4));
              return (
                <g key={i.id} className="g-hit" onClick={() => open(i.entityId)}>
                  <path d={`M${cx},${cy - s} L${cx + s},${cy} L${cx},${cy + s} L${cx - s},${cy}Z`} fill={c} />
                  {i.hot && <circle cx={cx + s + 9} cy={cy} r={3.5} className="g-hot" />}
                  <text x={cx + s + (i.hot ? 17 : 6)} y={cy + 5} className="g-label">{i.flag ? '처리됨' : dday(i.t, today)}</text>
                </g>
              );
            }
            const bw = Math.max(((i.end ?? i.t) - i.t) / DAY * dw + dw - 4, 10);
            return (
              <g key={i.id} className="g-hit" onClick={() => open(i.entityId)}>
                <rect x={x(i.t) + 2} y={cy - 11} width={bw} height={22} rx={5} fill={c} />
                {i.hot && <circle cx={x(i.t) + bw + 11} cy={cy} r={3.5} className="g-hot" />}
                <text x={x(i.t) + 2 + bw + (i.hot ? 17 : 6)} y={cy + 5} className="g-label">{i.kind === 'reservation' ? i.time : i.title}</text>
              </g>
            );
          })}
          <line x1={x(today) + dw / 2} x2={x(today) + dw / 2} y1={HEAD - 20} y2={HEAD + svgH} className="g-today" />
          <text x={x(today) + dw / 2} y={HEAD - 24} textAnchor="middle" className="g-today-t">오늘</text>
        </svg>
      </div>
    </div></>
  );
}

// ── 달력 ──
const LANES = 3;

function Month({ items, open, today }: { items: Item[]; open: (id: string) => void; today: number }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(today); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); });
  const [expanded, setExpanded] = useState<number | null>(null);
  const first = new Date(cursor), y = first.getUTCFullYear(), m = first.getUTCMonth();
  const gridStart = cursor - first.getUTCDay() * DAY;
  const weeks = Math.ceil((first.getUTCDay() + new Date(Date.UTC(y, m + 1, 0)).getUTCDate()) / 7);
  const byDay = new Map<number, Item[]>();
  // 여러 날에 걸친 일정(학회)은 날마다 올립니다.
  for (const i of items) for (let t = i.t; t <= (i.end ?? i.t); t += DAY) { if (!byDay.has(t)) byDay.set(t, []); byDay.get(t)!.push(i); }
  // 종일 일정(실행 · 교정 · 유효기간)을 먼저, 시간 일정(예약)은 시각 순으로 뒤에 둡니다.
  // 마감을 가장 먼저 보이게 합니다.
  // 마감, 그다음 종일 행사(학회 · 강의), 실행, 시간 일정 순으로 놓습니다. 마감과 학회가 '+N개 더'에 묻히지 않게 합니다.
  const order = (i: Item) => isDue(i) ? 0 : i.kind === 'event' && !i.time ? 1 : i.time ? 3 : 2;
  for (const list of byDay.values()) list.sort((a, b) => order(a) - order(b) || String(a.time).localeCompare(String(b.time)));
  const move = (n: number) => { setCursor(Date.UTC(y, m + n, 1)); setExpanded(null); };
  return (
    <div className="month card">
      <div className="m-head">
        <b>{y}년 {m + 1}월</b>
        <span className="btns"><button className="ghost sm" onClick={() => move(-1)}>이전 달</button><button className="ghost sm" onClick={() => { const d = new Date(today); setCursor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); }}>오늘</button><button className="ghost sm" onClick={() => move(1)}>다음 달</button></span>
      </div>
      <div className="m-grid">
        {['일', '월', '화', '수', '목', '금', '토'].map(d => <div key={d} className="m-dow">{d}</div>)}
        {Array.from({ length: weeks * 7 }, (_, k) => {
          const t = gridStart + k * DAY, d = new Date(t), inMonth = d.getUTCMonth() === m, list = byDay.get(t) || [];
          const show = expanded === t ? list : list.slice(0, LANES), more = list.length - show.length;
          return (
            <div key={t} className={'m-cell' + (inMonth ? '' : ' out') + ([0, 6].includes(d.getUTCDay()) ? ' wkend' : '')}>
              <span className={'m-num' + (t === today ? ' today' : '')}>{d.getUTCDate()}</span>
              {show.map(i => i.time
                ? <button key={i.id} className={'m-timed' + (i.hot ? ' hot' : '')} onClick={() => open(i.entityId)} title={i.title + ' · ' + i.sub}><b style={{ background: color(i) }} />{i.time} {i.title.replace(/ 예약$/, '')}</button>
                : <button key={i.id} className={'m-bar' + (i.hot ? ' hot' : '')} style={{ background: color(i) }} onClick={() => open(i.entityId)} title={i.title + (i.sub ? ' · ' + i.sub : '')}>{i.kind === 'run' ? i.title + ' · ' + i.status : i.title}</button>)}
              {more > 0 && <button className="m-more" onClick={() => setExpanded(t)}>+{more}개 더</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
