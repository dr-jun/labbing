// 대화의 카드입니다. Bot의 답에는 카드가 말풍선에 이어 붙습니다(메신저 자체는 src/Dock.tsx).
// 말로 알린 사실(재고 · 장비 상태)은 바로 반영하고 되돌리기를 주며, 그 밖에 바꾸는 일은 카드의 버튼으로만 합니다.
import { useEffect, useState, type FormEvent } from 'react';
import { api } from './api';
import { T, R, A, memberName, entityName, withIds, Dossier, type Act } from './views';
import { CATEGORIES } from '../shared/schema.mjs';
import { TABLES, mapColumns } from '../shared/table.mjs';
import { josa, nim } from '../shared/text.mjs';
import { Token, statusOf } from './sprites';
import { SetupCard } from './Setup';
import type { Dropped } from './files';
import { openInLab, hasFile } from './floorplan/planbus';
import { AnalysisCard, AnalysisRunCard, type AnalysisOp } from './Analysis';
import { PresenceCard } from './People';
import { UsageCard, ExpiringCard, usedLine } from './Usage';
import { NotesCard } from './Notebook';
import { nav } from './go';
import { BusyButton } from './BusyButton';
import './floorplan/floorplan.css';
import type { AgendaItem, Answer, Card, Compare, CompareRow, DeployPlan, Entity, Issue, Plan, Report, Tutorial, Workspace } from './types';

// send: 지금 방에 말을 보냅니다. pick · fact는 후보를 골라 다시 보낼 때 씁니다.
// 로그인 없이 둘러보는 사람의 이름은 '나'로 보입니다.
const me = (name: string) => name === '둘러보는 분' ? '나' : name;
export type Send = (message: string, attachment?: Dropped, pick?: string, fact?: { kind: string; quantity?: number }) => Promise<void>;
// analysis: 0.22.0 격리 분석의 실행 · 재현 확인(서버의 /analysis 길). 바뀐 연구실 상태는 이 함수가 화면에 넣습니다.
// readText: 0.24.0 던진 사진 · 스캔 PDF의 글자를 읽어 자료로 보냅니다.
export type Ctx = { w: Workspace; act: Act; send: Send; fill?: (t: string) => void; busy?: boolean; open: (id: string) => void; toast: (t: string) => void; analysis?: AnalysisOp; readText?: (ref: string, name: string) => void };
const STATUS = ['계획', '실행', '검토', '완료'];
// 0.14.0: 바꾸는 버튼은 그 영역을 바꿀 수 있는 사람에게만 보여 줍니다(눌러도 서버가 같은 것을 다시 확인합니다).
const canEdit = (w: Workspace, area: string) => w.myRole !== 'viewer' && w.access[area] === 'edit';
const areaOf = (w: Workspace, id: string) => { const e = w.onto.entities.find(x => x.id === id); return e ? T[e.type].cat : ''; };

export function CardView({ card, ctx }: { card: Card; ctx: Ctx }) {
  switch (card.kind) {
    case 'onboarding': return ctx.w.setup ? <SetupCard w={ctx.w} send={t => { ctx.send(t); }} fill={t => ctx.fill?.(t)} busy={ctx.busy} /> : <Onboarding ctx={ctx} />;
    case 'setup': return ctx.w.setup ? <SetupCard w={ctx.w} only={card.key} send={t => { ctx.send(t); }} fill={t => ctx.fill?.(t)} busy={ctx.busy} /> : null;
    case 'issues': return <Issues ctx={ctx} about={card.about} />;
    case 'profile': return <Profile ctx={ctx} id={card.id} />;
    case 'deadlines': return <Deadlines ctx={ctx} items={card.items} />;
    case 'answer': return <AnswerCard ctx={ctx} answer={card.answer} />;
    case 'review': return <Review ctx={ctx} extractionId={card.extractionId} />;
    case 'approvals': return <Approvals ctx={ctx} ids={card.ids} />;
    case 'plan': return <PlanCard ctx={ctx} plan={card.plan} />;
    case 'run_status': return <RunStatus ctx={ctx} runId={card.runId} status={card.status} />;
    case 'docs': return <Docs ctx={ctx} />;
    case 'invite': return <Invite ctx={ctx} email={card.email} />;
    case 'unknown': return <div className="card c">{card.items.map(x => <div key={x.name} className="irow"><span className="dot medium" /><b className="ititle">{x.name}</b><span className="state muted">{x.state}</span></div>)}</div>;
    case 'reviewlist': return <ReviewList ctx={ctx} />;
    case 'deploy': return <Deploy ctx={ctx} plan={card.plan} />;
    case 'learn': return <Learn ctx={ctx} t={card.tutorial} />;
    case 'report': return <ReportCard report={card.report} />;
    case 'capture': return <CaptureCard ctx={ctx} id={card.id} />;
    case 'list': return <div className="card c list">{card.items.map(i => <button key={i.id} className="listrow" onClick={() => ctx.open(i.id)}><b>{withIds(i.title)}</b><small>{i.sub}</small></button>)}</div>;
    case 'order': return <OrderCard ctx={ctx} lotId={card.lotId} />;
    case 'choose': return <div className="card c choose">{card.options.map(o => <button key={o.id} className="pickrow" onClick={() => o.ask ? ctx.send(o.ask) : ctx.send(card.say, undefined, o.id, card.fact)}><b>{withIds(o.name)}</b><small>{o.sub}</small></button>)}</div>;
    case 'stock': return <StockCard ctx={ctx} lots={card.lots} />;
    case 'import': return <ImportCard ctx={ctx} id={card.id} offer={card.step === 'offer'} />;
    case 'floorplan': return <PlanOffer ctx={ctx} card={card} />;
    case 'relay': return <RelayCard ctx={ctx} id={card.id} />;
    case 'tell': return <TellCard ctx={ctx} card={card} />;
    case 'analysis': return <AnalysisCard ctx={ctx} card={card} />;
    case 'analysis_run': return <AnalysisRunCard ctx={ctx} id={card.id} />;
    case 'compare': return <CompareCard ctx={ctx} c={card.compare} />;
    // 고침 11: 근무 현황 · 시약 사용 · 유효기간 임박 · 실험노트
    case 'presence': return <PresenceCard w={ctx.w} id={card.id} room={card.room} />;
    case 'usage': return <UsageCard w={ctx.w} months={card.months} project={card.project} />;
    case 'expiring': return <ExpiringCard w={ctx.w} open={ctx.open} order={l => <OrderButton ctx={ctx} lot={l} />} />;
    case 'notes': return <NotesCard rows={card.rows} openNote={id => nav.note(id)} />;
    case 'note': return <div className="card c pc"><div className="pc-foot"><button type="button" className="primary sm" onClick={() => nav.note(card.id)}>실험노트 열기</button></div></div>;
    // 장비가 있는 방 · 교정 기한(점검 Bot): Bot이 기록에서 찾은 것을 보여 주고, 지도 · 일정에서 이어 볼 수 있게 합니다.
    case 'locate': return <WhereCard ctx={ctx} id={card.id} room={card.room} late={card.late} due={card.due} />;
    case 'calib': return <CalibCard ctx={ctx} id={card.id} due={card.due} late={card.late} runs={card.runs} />;
  }
}

const monthDay = (d: string) => d ? Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일' : '';
function WhereCard({ ctx, id, room, late, due }: { ctx: Ctx; id: string; room: string; late: boolean; due: string | null }) {
  const e = ctx.w.onto.entities.find(x => x.id === id), r = ctx.w.onto.entities.find(x => x.id === room);
  if (!e || !r) return null;
  return (
    <div className="card c capture where">
      <Token e={e} size={44} />
      <div className="cap-main"><b>{withIds(e.name)}</b><span className="wh-room">{r.name}</span>{late && due && <span className="wh-bad">교정 기한 {monthDay(due)} 지남</span>}</div>
      <button type="button" className="primary sm" onClick={() => nav.spot(id)}>지도에서 보기</button>
    </div>
  );
}
function CalibCard({ ctx, id, due, late, runs }: { ctx: Ctx; id: string; due: string; late: boolean; runs: { id: string; name: string; date: string; ok: boolean }[] }) {
  const e = ctx.w.onto.entities.find(x => x.id === id);
  if (!e) return null;
  return (
    <div className="card c calib">
      <div className="capture"><Token e={e} size={36} /><div className="cap-main"><b>{withIds(e.name)}</b><span className={late ? 'wh-bad' : 'wh-room'}>교정 기한 {monthDay(due)}{late ? ' · 지남' : ''}</span></div></div>
      {runs.length > 0 && <ul className="cb-runs">{runs.map(r => <li key={r.id}><button type="button" className="link" onClick={() => ctx.open(r.id)}>{r.name}</button><span>{monthDay(r.date)}에 잼</span><em className={r.ok ? 'is-ok' : 'is-bad'}>{r.ok ? '기한 안' : '기한 지난 뒤'}</em></li>)}</ul>}
      <div className="pc-foot"><button type="button" className="ghost sm" onClick={() => nav.schedule()}>일정에서 보기</button></div>
    </div>
  );
}

// 기록 대조 답 카드(출처 추적 · 영향 범위 · 두 실험 다변수 견주기): 근거 기록 칩과 확인 방식을 함께 보여 주어 Bot 답의 정확도를 바로 검증할 수 있게 합니다.
const DIFF_STATE: Record<'same' | 'diff' | 'only' | 'check', string> = { diff: '다름', check: '확인 필요', only: '한쪽만 기록', same: '같음' };
function AnswerCard({ ctx, answer }: { ctx: Ctx; answer: Answer }) {
  const [allRefs, setAllRefs] = useState(false);
  const refs = (answer.nodeIds || []).map(id => ctx.w.onto.entities.find(e => e.id === id)).filter((e): e is Entity => !!e);
  const shownRefs = allRefs ? refs : refs.slice(0, 6);
  const checks = answer.checks && answer.checks.length > 0 ? answer.checks : null;
  const metaLines = checks ? answer.lines.filter(l => l.startsWith('실험한 날:') || l.startsWith('결과:')) : answer.lines.slice(0, 6);
  return (
    <div className="card c ans-card">
      <div className="ans-meta">
        <span className="ans-badge is-verified">온톨로지 기록 대조</span>
        {refs.length > 0 && <span className="ans-count">근거 기록 {refs.length}건</span>}
      </div>
      {checks && (
        <ul className="ans-checks" aria-label="조건별 다변수 대조">
          {checks.map((c, idx) => (
            <li key={c.label + idx} className={'is-' + c.state}>
              <span className="ans-ck-k">{c.label}</span>
              <em className={'ans-ck-s is-' + c.state}>{DIFF_STATE[c.state]}</em>
              <span className="ans-ck-v">{withIds(c.value)}</span>
            </li>
          ))}
        </ul>
      )}
      {metaLines.length > 0 && <ul className="lines">{metaLines.map(l => <li key={l}>{withIds(l)}</li>)}</ul>}
      {answer.caveats && answer.caveats.length > 0 && (
        <div className="ans-caveat">
          <b>기록에 없는 현장 변수도 따로 확인해야 해요</b>
          <div className="ans-caveat-tags">{answer.caveats.map(x => <span key={x}>{x}</span>)}</div>
        </div>
      )}
      {refs.length > 0 && (
        <div className="ans-refs" aria-label="근거 기록">
          {shownRefs.map(e => (
            <button key={e.id} type="button" title={e.name + ' 근거 열기'} onClick={() => ctx.open(e.id)}>
              <Token e={e} size={18} bare /><span>{e.name}</span>
            </button>
          ))}
          {refs.length > 6 && <button type="button" className="ans-refs-more" onClick={() => setAllRefs(v => !v)}>{allRefs ? '접기' : '+' + (refs.length - 6) + '건 더'}</button>}
        </div>
      )}
      {answer.target && <button className="link more" onClick={() => ctx.open(answer.target!)}>그래프로 보기</button>}
    </div>
  );
}

// 말로 반영한 것: 무엇이 어떻게 바뀌었는지 보여 주고, 되돌릴 수 있게 합니다.
function CaptureCard({ ctx, id }: { ctx: Ctx; id: string }) {
  const c = ctx.w.captures.find(x => x.id === id), e = c && ctx.w.onto.entities.find(x => x.id === c.target);
  if (!c || !e) return null;
  const unit = c.unit ? ' ' + c.unit : '';
  return (
    <div className="card c capture">
      <Token e={e} size={44} />
      <div className="cap-main"><b>{withIds(e.name)}</b><span className="change"><s>{c.from}{unit}</s><i aria-hidden="true">→</i><strong>{c.to}{unit}</strong></span></div>
      {c.undone ? <span className="state">되돌림</span> : canEdit(ctx.w, T[e.type].cat) && <button className="ghost sm" onClick={() => ctx.act('capture.undo', { id })}>되돌리기</button>}
    </div>
  );
}

// 사람에게 전한 말(0.19.0): 보낸 사람은 어디까지 갔는지 보고 거둬들일 수 있고, 받은 사람은 확인 · 답 · 할 일로 받기를 누릅니다(server/relay.mjs).
const RELAY_STATE: Record<string, string> = { sent: '아직 안 봄', seen: '확인함', answered: '답함', task: '할 일로 받음', done: '끝냄', canceled: '거둬들임' };
function RelayCard({ ctx, id }: { ctx: Ctx; id: string }) {
  const { w, act } = ctx, r = w.relays?.find(x => x.id === id), [mode, setMode] = useState<'' | 'answer' | 'task'>(''), [say, setSay] = useState(''), [due, setDue] = useState(''), [busy, setBusy] = useState(false), [full, setFull] = useState(false);
  if (!r) return <div className="card c settled">거둬들였거나 오래된 말이에요</div>;
  const go = async (type: string, extra: Record<string, unknown> = {}, done?: string) => { if (busy) return; setBusy(true); const ok = await act(type, { id, ...extra }, done); setBusy(false); if (ok) { setMode(''); setSay(''); } };
  const about = r.about.map(x => w.onto.entities.find(e => e.id === x.id)).filter((e): e is Entity => !!e), over = r.state === 'canceled' || r.state === 'done';
  return (
    <div className="card c relay">
      <div className="relay-top"><b>{r.mine ? nim(r.to.name) + '에게 전한 말' : nim(r.from.name) + '이 전한 말'}</b><span className={'state' + (['seen', 'answered', 'task', 'done'].includes(r.state) ? ' done' : r.state === 'canceled' ? ' muted' : '')}>{!r.mine && r.state === 'sent' ? '확인 전' : RELAY_STATE[r.state]}</span></div>
      {/* 보낸 쪽은 바로 위 말풍선에 전한 말이 있으므로 한 줄만 보입니다(누르면 펼침). */}
      {r.mine && !full ? <button type="button" className="relay-clip" onClick={() => setFull(true)} title="전한 말 모두 보기">{r.text}</button> : <p className="relay-say">{withIds(r.text)}</p>}
      {about.length > 0 && (!r.mine || full) && <div className="dk-refs">{about.map(e => <button key={e.id} type="button" title={e.name + ' 열기'} onClick={() => ctx.open(e.id)}><Token e={e} size={20} bare /><span className="nm">{e.name}</span></button>)}</div>}
      {r.answer && <p className="relay-ans"><b>{r.to.name}</b>{r.answer}</p>}
      {r.task && <p className="fine">후속 조치로 적었어요{r.due ? ' · 기한 ' + r.due : ''}</p>}
      {mode === 'answer' && <form className="relay-form" onSubmit={e => { e.preventDefault(); if (say.trim()) go('relay.answer', { text: say.trim() }, '답을 보냈어요.'); }}><input autoFocus value={say} onChange={e => setSay(e.target.value)} maxLength={600} placeholder={nim(r.from.name) + '에게 답하기'} aria-label="답" /><button className="primary sm" disabled={busy || !say.trim()}>보내기</button></form>}
      {mode === 'task' && <form className="relay-form" onSubmit={e => { e.preventDefault(); go('relay.task', { due }, '할 일로 적었어요.'); }}><label><span>기한</span><input type="date" value={due} min={w.today} onChange={e => setDue(e.target.value)} aria-label="기한(비워도 돼요)" /></label><button className="primary sm" disabled={busy}>할 일로 받기</button></form>}
      {!over && !mode && (r.mine
        ? <div className="relay-btns">{w.demo && w.personas.some(x => x.id === r.to.id) && <button className="link" onClick={() => window.dispatchEvent(new CustomEvent('labbing:enter', { detail: r.to.id }))}>{josa(r.to.name, '으로/로')} 들어가 보기</button>}{r.state === 'sent' && <button className="ghost sm" disabled={busy} onClick={() => go('relay.cancel', {}, '거둬들였어요.')}>거둬들이기</button>}{!r.task && canEdit(w, 'talk') && <button className="ghost sm" disabled={busy} onClick={() => go('relay.task', {}, nim(r.to.name) + '의 할 일로 적었어요.')}>할 일로 남기기</button>}</div>
        : <div className="relay-btns">
            {r.state === 'sent' && <button className="primary sm" disabled={busy} onClick={() => go('relay.ack')}>확인했어요</button>}
            <button className="ghost sm" disabled={busy} onClick={() => setMode('answer')}>{r.answer ? '다시 답하기' : '답하기'}</button>
            {!r.task && <button className="ghost sm" disabled={busy} onClick={() => setMode('task')}>할 일로 받기</button>}
            {r.state === 'task' && <button className="ghost sm" disabled={busy} onClick={() => go('relay.done', {}, '끝낸 것으로 알렸어요.')}>끝냈어요</button>}
          </div>)}
    </div>
  );
}
// 부탁받지 않은 말은 Bot이 바로 보내지 않고 이 카드로 묻습니다. 고쳐서 보낼 수 있습니다.
function TellCard({ ctx, card }: { ctx: Ctx; card: Extract<Card, { kind: 'tell' }> }) {
  const [text, setText] = useState(card.text), [state, setState] = useState<'' | 'busy' | 'sent' | 'no'>('');
  const was = ctx.w.relays?.some(r => r.mine && r.to.id === card.to.id && r.text === text.trim());
  if (state === 'no') return <div className="card c settled">보내지 않았어요</div>;
  if (state === 'sent' || was) return <div className="card c settled">{nim(card.to.name)}에게 전했어요</div>;
  const send = async () => { setState('busy'); const ok = await ctx.act('relay.send', { to: card.to.id, text: text.trim(), about: card.about || [] }, nim(card.to.name) + '에게 전했어요.'); setState(ok ? 'sent' : ''); };
  return (
    <div className="card c relay">
      <div className="relay-top"><b>{nim(card.to.name)}에게 전할 말</b><span className="state">아직 안 보냄</span></div>
      <textarea className="relay-edit" value={text} onChange={e => setText(e.target.value)} maxLength={600} rows={3} aria-label="전할 말" />
      <div className="relay-btns"><button className="ghost sm" onClick={() => setState('no')}>보내지 않기</button><button className="primary sm" disabled={state === 'busy' || !text.trim()} onClick={send}>전하기</button></div>
    </div>
  );
}

// 이 Lot의 주문 요청이 어디까지 왔는지(없으면 빈 글자). 주문 카드와 재고 목록이 같이 씁니다.
const orderState = (w: Workspace, lot: Entity) => {
  const a = w.onto.actions.find(x => x.target === lot.id && x.kind === 'reorder' && x.status !== 'rejected');
  return lot.flags?.reorder ? '요청됨' : a ? (a.status === 'pending' ? '승인 대기' : a.status === 'approved' ? '실행 대기' : '요청됨') : '';
};

// 구매 Bot의 주문 요청 초안입니다. 사람이 요청으로 올리고, 승인돼도 주문을 대신 넣지 않습니다.
function OrderCard({ ctx, lotId }: { ctx: Ctx; lotId: string }) {
  const { w } = ctx, lot = w.onto.entities.find(e => e.id === lotId);
  if (!lot) return null;
  const state = orderState(w, lot), unit = lot.attrs.unit ? ' ' + lot.attrs.unit : '';
  return (
    <div className="card c capture order">
      <Token e={lot} size={44} />
      <div className="cap-main"><b>{withIds(lot.name)}</b><span className="muted">남은 수량 {lot.attrs.quantity}{unit}{lot.attrs.minimum ? ' · 최소 ' + lot.attrs.minimum + unit : ''}</span></div>
      {state ? <span className="state">{state}</span> : canEdit(w, 'stock') && <BusyButton className="primary sm" run={() => ctx.act('purchase.request', { lotId })}>주문 요청 만들기</BusyButton>}
      {!state && <p className="fine">승인돼야 요청으로 올라가요. 주문을 대신 넣지는 않아요.</p>}
    </div>
  );
}

// 주문 요청 단추(주문을 대신 넣지 않고, 승인받을 요청만 올립니다)
const OrderButton = ({ ctx, lot }: { ctx: Ctx; lot: Entity }) => orderState(ctx.w, lot) ? <span className="state">{orderState(ctx.w, lot)}</span> : canEdit(ctx.w, 'stock') ? <BusyButton className="ghost sm" run={() => ctx.act('purchase.request', { lotId: lot.id })}>새 Lot 주문 요청</BusyButton> : null;

// 재고 목록: 로트마다 남은 수량과 상태를 지금 값으로 보여 줍니다.
function StockCard({ ctx, lots }: { ctx: Ctx; lots: string[] }) {
  const list = lots.map(id => ctx.w.onto.entities.find(e => e.id === id)).filter((e): e is Entity => !!e);
  if (!list.length) return null;
  return (
    <div className="card c">
      {list.map(l => { const s = statusOf(l), unit = l.attrs.unit ? ' ' + l.attrs.unit : ''; return (
        <div key={l.id} className="irow stockrow">
          <Token e={l} size={32} />
          <button className="ititle" onClick={() => ctx.open(l.id)}><span>{withIds(l.name)}</span><small>{l.attrs.quantity ?? '?'}{unit}{l.attrs.minimum ? ' · 최소 ' + l.attrs.minimum + unit : ''}{l.attrs.expiry ? ' · ' + l.attrs.expiry + '까지' : ''}</small>{l.type === 'lot' && <small>{usedLine(ctx.w, l.id)}</small>}</button>
          {s.label && <span className={'state' + (s.level === 'ok' ? ' done' : s.level ? ' ' + s.level : '')}>{s.label}</span>}
          {l.type === 'lot' && (s.level === 'warn' || s.level === 'bad') && (orderState(ctx.w, l) ? <span className="state">{orderState(ctx.w, l)}</span> : canEdit(ctx.w, 'stock') && <BusyButton className="primary sm" run={() => ctx.act('purchase.request', { lotId: l.id })}>주문 요청 만들기</BusyButton>)}
        </div>
      ); })}
    </div>
  );
}

// 메신저에 던진 도면 · 방 사진(0.17.0): 누르면 연구실 화면으로 가서 그 파일로 배치 초안을 만듭니다(server/floorplan.mjs).
// 그림은 이 브라우저에만 있으므로, 새로 고친 뒤에는 다시 던져 달라고 합니다.
function PlanOffer({ ctx, card }: { ctx: Ctx; card: Extract<Card, { kind: 'floorplan' }> }) {
  const [went, setWent] = useState(false), can = canEdit(ctx.w, 'equipment'), kept = hasFile(card.ref);
  const go = () => { if (openInLab(card.ref)) setWent(true); else ctx.toast('파일이 이 화면에 남아 있지 않아요. 다시 던져 주세요.'); };
  return (
    <div className="card c capture plan-offer">
      <span className="po-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M3.5 11.5h7v8M10.5 4.5v4M14.5 11.5h6M14.5 11.5v3" /></svg></span>
      <div className="cap-main"><b>{card.name}</b><span className="muted">{card.look === 'photo' ? '방 사진 · 장비 자리 초안 · 글자 읽기' : card.look === 'pdf' ? '스캔 PDF · 도면 · 글자 읽기' : '도면 · 배치 초안 · 글자 읽기'}</span></div>
      {kept && ctx.readText && canEdit(ctx.w, 'experiment') && <button className="ghost sm" disabled={ctx.busy} onClick={() => ctx.readText!(card.ref, card.name)}>글자 읽기</button>}
      {can && (went ? <span className="state">연구실에서 열었어요</span> : kept ? <button className="primary sm" onClick={go}>{card.look === 'photo' ? '초안 만들기' : '배치 초안 만들기'}</button> : <span className="state">다시 던져 주세요</span>)}
    </div>
  );
}

// 표 가져오기: ① 어떤 표인지와 열 대응을 한 번 확인받고 ② 넣은 뒤에는 판단이 필요한 줄만 이유별 묶음으로 보여 줍니다.
const TB = TABLES as unknown as Record<string, { label: string; unit: string; fields: [string, string, string[]][]; need: string[] }>;
function ImportCard({ ctx, id, offer }: { ctx: Ctx; id: string; offer?: boolean }) {
  const { w, act } = ctx, imp = w.imports.find(x => x.id === id), can = w.myRole !== 'viewer' && (!imp?.kind || w.access[imp.kind] === 'edit');
  const [kind, setKind] = useState(imp?.kind || ''), [map, setMap] = useState<Record<string, number>>(imp?.mapping || {});
  if (!imp) return <div className="card c settled">오래된 표라 더 보여 드릴 수 없어요</div>;
  if (imp.state === 'undone') return <div className="card c settled">되돌렸어요 · {imp.title}</div>;
  // 열 대응을 확인받던 카드는 넣은 뒤에는 접습니다(결과는 그다음 카드가 보여 줍니다).
  if (offer && imp.state !== 'proposed') return <div className="card c settled">{imp.kindLabel} 표로 넣었어요</div>;
  if (imp.state === 'proposed') {
    const fields = kind ? TB[kind].fields : [], fieldOf = (i: number) => Object.entries(map).find(([, v]) => v === i)?.[0] || '';
    const setCol = (i: number, key: string) => { const next = Object.fromEntries(Object.entries(map).filter(([k, v]) => v !== i && k !== key)); if (key) next[key] = i; setMap(next); };
    const pickKind = (k: string) => { setKind(k); setMap(k === imp.kind ? imp.mapping : mapColumns(k, imp.headers) as Record<string, number>); };
    const ready = !!kind && TB[kind].need.every(k => k in map);
    return (
      <div className="card c import">
        <div className="seg">{Object.entries(TB).map(([k, t]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => pickKind(k)}>{t.label}</button>)}</div>
        <div className="sheet"><table>
          <thead>
            <tr>{imp.headers.map((h, i) => <th key={i}>{h}</th>)}</tr>
            <tr className="maprow">{imp.headers.map((h, i) => <td key={i}><select value={fieldOf(i)} onChange={e => setCol(i, e.target.value)} aria-label={h + ' 열이 뜻하는 것'} disabled={!kind || !can}><option value="">넣지 않음</option>{fields.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></td>)}</tr>
          </thead>
          <tbody>{imp.sample.map((r, k) => <tr key={k}>{imp.headers.map((_, i) => <td key={i}>{r[i]}</td>)}</tr>)}</tbody>
        </table></div>
        <div className="c-foot">
          <span className="muted">{imp.total.toLocaleString()}줄{imp.total > imp.sample.length ? ' 중 앞의 ' + imp.sample.length + '줄' : ''}{kind && !ready ? ' · ' + TB[kind].fields.find(f => f[0] === 'name')![1] + ' 열을 골라 주세요' : ''}</span>
          {can && <button className="primary" disabled={!ready} onClick={() => act('import.apply', { id, kind, mapping: map })}>이대로 넣기</button>}
        </div>
      </div>
    );
  }
  const c = imp.counts, open = imp.groups.filter(x => x.open);
  return (
    <div className="card c import">
      <p className="tally"><b>새로 {c.added}</b><b>바뀜 {c.updated}</b><span>그대로 {c.same}</span>{c.skipped > 0 && <span>뺌 {c.skipped}</span>}</p>
      {imp.groups.map(x => (
        <div key={x.group} className="hold">
          <div className="hold-main"><b>{x.label} · {x.n}{imp.unit}</b>{x.rows.slice(0, 2).map((r, k) => <small key={k}>{r}</small>)}</div>
          {x.open ? can && <span className="btns"><button className="ghost sm" onClick={() => act('import.resolve', { id, group: x.group, decision: 'skip' })}>빼기</button><button className="primary sm" onClick={() => act('import.resolve', { id, group: x.group, decision: 'apply' })}>{x.apply}</button></span> : <span className="state done">{x.decided === 'apply' ? '넣음' : '뺌'}</span>}
        </div>
      ))}
      <div className="c-foot"><span className="muted">{open.length ? '묶음마다 한 번만 정하면 돼요' : imp.title}</span>{can && <button className="link" onClick={() => act('import.undo', { id })}>가져오기 되돌리기</button>}</div>
    </div>
  );
}

function Onboarding({ ctx }: { ctx: Ctx }) {
  const steps = ctx.w.onboarding, next = steps.find(x => !x.done), done = steps.filter(x => x.done).length;
  if (!next) return <div className="card c settled">처음 해 볼 것을 모두 해 보셨어요</div>;
  return (
    <button className="card c nextstep" onClick={() => ctx.send(next.say)}>
      <span className="count">{done + 1}/{steps.length}</span>
      <span className="lbl"><b>{next.label}</b><small>“{next.say}”</small></span>
      <span className="go">해 보기</span>
    </button>
  );
}

// 문제는 제목만 보여 주고, 누르면 자세한 내용이 열립니다. 처음에는 3건만 보입니다.
function Issues({ ctx, about }: { ctx: Ctx; about?: string }) {
  const { w, act } = ctx, [all, setAll] = useState(false), [openId, setOpenId] = useState(''), [area, setArea] = useState('');
  const mine = about ? w.issues.filter(i => i.nodes.includes(about)) : w.issues;
  if (!mine.length) return <div className="card c settled">문제가 없어요</div>;
  // 문제가 여러 영역에 걸쳐 있으면 영역마다 가장 급한 것부터 하나씩 번갈아 보여 주고, 영역을 누르면 그 영역만 봅니다.
  const areas = (CATEGORIES as { id: string; label: string }[]).map(c => ({ ...c, n: mine.filter(i => (i.area || 'experiment') === c.id && !i.handled).length })).filter(c => c.n);
  const mixed = () => { const by = areas.map(c => mine.filter(i => (i.area || 'experiment') === c.id)), out: Issue[] = []; for (let k = 0; out.length < mine.length && k < 80; k++) out.push(...by.map(g => g[k]).filter(Boolean).sort((a, b) => (a.severity === 'high' ? 0 : 1) - (b.severity === 'high' ? 0 : 1))); return out.sort((a, b) => (a.handled ? 1 : 0) - (b.handled ? 1 : 0)); };
  const list = area ? mine.filter(i => (i.area || 'experiment') === area) : areas.length > 1 ? mixed() : mine, shown = all || area ? list.slice(0, 30) : list.slice(0, 3);
  const side = (i: Issue) => {
    const a = w.onto.actions.find(x => x.issueId === i.id && x.status !== 'rejected');
    if (i.handled) return <span className="state done">처리됨</span>;
    if (a) return <span className="state">{a.status === 'pending' ? '승인 대기' : a.status === 'approved' ? '실행 대기' : '처리됨'}</span>;
    if (i.action && canEdit(w, areaOf(w, i.action.target))) return <button className="ghost sm" onClick={() => act('action.propose', { issueId: i.id })}>{({ reorder: '보충 요청', retire: '사용 중지', flag_calibration: '교정 요청', flag_overlap: '조정 요청' } as Record<string, string>)[i.action.kind] || '조치 요청'}</button>;
    return null;
  };
  return (
    <div className="card c">
      {areas.length > 1 && <div className="areachips">{areas.map(c => <button key={c.id} className={'chipbtn' + (area === c.id ? ' on' : '')} onClick={() => setArea(area === c.id ? '' : c.id)}>{c.label} {c.n}</button>)}</div>}
      {shown.map(i => (
        <div key={i.id} className="irow">
          <span className={'dot ' + i.severity} />
          <button className="ititle" onClick={() => setOpenId(openId === i.id ? '' : i.id)}><span>{withIds(i.title)}</span>{openId === i.id && <small>{withIds(i.detail)}</small>}</button>
          {side(i)}
        </div>
      ))}
      {!area && list.length > 3 && <button className="link more" onClick={() => setAll(!all)}>{all ? '접기' : '더 보기 · 전체 ' + list.length + '건'}</button>}
    </div>
  );
}

function Review({ ctx, extractionId }: { ctx: Ctx; extractionId?: string }) {
  const { w, act } = ctx, o = w.onto, can = canEdit(w, 'experiment'), [each, setEach] = useState(() => o.extractions.some(x => x.id === extractionId && x.doubt));
  const exs = o.extractions.filter(x => !extractionId || x.id === extractionId);
  const groups = exs.map(ex => ({ ex, ents: o.entities.filter(e => e.extractionId === ex.id && e.status === 'proposed'), rels: o.relations.filter(r => r.extractionId === ex.id && r.status === 'proposed') })).filter(g => g.ents.length || g.rels.length);
  const nm = (id: string) => o.entities.find(x => x.id === id)?.name || id;
  if (!groups.length) return <div className="card c settled">반영했어요</div>;
  return (
    <>{groups.map(({ ex, ents, rels }) => (
      <div key={ex.id} className="card c">
        <div className="found">{ents.map(e => <span key={e.id} className={'chip' + (ex.doubt?.[e.id] !== undefined ? ' doubt' : '')} title={ex.doubt?.[e.id] !== undefined ? '판정 모델이 근거 기록과 다를 수 있다고 봤어요(맞을 확률 ' + Math.round(ex.doubt[e.id] * 100) + '%)' : undefined}><Token e={e} size={22} bare />{T[e.type].label} {e.name}{ex.doubt?.[e.id] !== undefined && <em>다시 볼 것</em>}</span>)}{rels.length > 0 && <span className="chip muted">연결 {rels.length}개</span>}</div>
        {each && (
          <ul className="proposals">
            {[...ents.map(e => ({ id: e.id, kind: 'review.entity', label: T[e.type].label, name: e.name, quote: e.sources[0]?.quote })), ...rels.map(r => ({ id: r.id, kind: 'review.relation', label: R[r.type].label, name: nm(r.from) + ' → ' + nm(r.to), quote: r.sources[0]?.quote }))].map(x => (
              <li key={x.id}>
                <div className="p-main"><b><span className="muted">{x.label}</span> {x.name}</b><q>{x.quote}</q></div>
                {can && <button className="link" onClick={() => act(x.kind, { id: x.id, decision: 'reject' })}>빼기</button>}
              </li>
            ))}
          </ul>
        )}
        <div className="c-foot">
          <button className="link" onClick={() => setEach(!each)}>{each ? '접기' : '근거 문장 보기'}</button>
          {can && <button className="primary" onClick={() => act('review.extraction', { id: ex.id })}>모두 반영</button>}
        </div>
      </div>
    ))}</>
  );
}

// 승인 · 거절은 [승인] 화면 한곳에서만 합니다. 대화에는 '승인 대기'와 그 화면으로 가는 단추만 둡니다(사용자 의견 2026-12-10 "대화창에는 승인이 나오지 말아야").
// ids가 있으면(방금 올린 요청) 그 요청만 보여 줍니다. 요청할 때마다 대기 목록 전체를 다시 붙이면 같은 줄이 겹쳐 보이기 때문입니다.
function Approvals({ ctx, ids }: { ctx: Ctx; ids?: string[] }) {
  const { w, act } = ctx, can = w.myRole !== 'viewer';
  const list = w.onto.actions.filter(a => (a.status === 'pending' || a.status === 'approved') && (!ids || ids.includes(a.id)));
  if (!list.length) { const one = ids?.length === 1 ? w.onto.actions.find(a => a.id === ids[0]) : undefined; return <div className="card c settled">{one ? (one.status === 'rejected' ? '거절했어요' : '처리했어요') + ' · ' + one.label + ' · ' + entityName(w, one.target) : '처리했어요'}</div>; }
  return (
    <div className="card c">
      {list.map(a => (
        <div key={a.id} className="row">
          <div><b>{a.label}</b> · <button className="ref" onClick={() => ctx.open(a.target)}>{entityName(w, a.target)}</button><p className="muted">{a.reason} · {a.who || me(memberName(w, a.requestedBy))} 요청{a.status === 'approved' ? ' · ' + me(memberName(w, a.decidedBy)) + ' 승인' : ''}</p></div>
          {a.status === 'pending' && <div className="btns"><span className="wait-pill">승인 대기</span><button className="ghost sm" onClick={() => nav.approve()}>승인 화면에서 보기 ›</button></div>}
          {can && canEdit(w, areaOf(w, a.target)) && a.status === 'approved' && <div className="btns"><BusyButton className="primary sm" run={() => act('action.execute', { id: a.id })}>실행</BusyButton></div>}
        </div>
      ))}
    </div>
  );
}

function PlanCard({ ctx, plan }: { ctx: Ctx; plan: Plan }) {
  const { w, act } = ctx, [all, setAll] = useState(false);
  const made = w.onto.entities.find(e => e.type === 'run' && e.name === plan.runName && e.status !== 'rejected');
  const issues = plan.checks.filter(c => c.level !== 'ok'), fine = plan.checks.length - issues.length;
  const short = (x: { name: string } | null) => x?.name.replace(/^Skin digestion protocol /, 'protocol ').replace(/^Collagenase IV lot /, 'lot ');
  return (
    <div className="card c plan">
      <div className="plan-title"><span className="run">{plan.runName}</span><span>{plan.date.slice(5).replace('-', '/')}{plan.person ? ' · ' + plan.person.name : ''}</span>{made && <span className="state">{made.attrs.status || '계획'}</span>}</div>
      <p className="plan-line">{[plan.title, short(plan.protocolVersion), plan.lots ? plan.lots.map(l => 'lot ' + (l.name.split(' lot ')[1] || l.name)).join(' + ') : short(plan.lot), short(plan.equipment)].filter(Boolean).join(' · ')}</p>
      <ul className="checks">{(all ? plan.checks : issues).map((c, i) => <li key={i} className={c.level}><span className="ic">{c.level === 'ok' ? '확인' : c.level === 'warn' ? '주의' : '막음'}</span><span>{withIds(c.text)}</span></li>)}</ul>
      <div className="c-foot">
        {fine > 0 && <button className="link" onClick={() => setAll(!all)}>{all ? '접기' : '문제없음 ' + fine + '건'}</button>}
        {!made && canEdit(w, 'experiment') && <button className="primary" onClick={() => act('run.plan', { runName: plan.runName, date: plan.date, projectId: plan.project.id, personId: plan.person?.id, protocolVersionId: plan.protocolVersion?.id, lotId: plan.lot?.id, ...(plan.lots ? { lotIds: plan.lots.map(l => l.id) } : {}), equipmentId: plan.equipment?.id })}>계획으로 등록</button>}
      </div>
    </div>
  );
}

function RunStatus({ ctx, runId, status }: { ctx: Ctx; runId: string; status: string }) {
  const run = ctx.w.onto.entities.find(e => e.id === runId), cur = run?.attrs?.status || '계획';
  if (!run) return null;
  const reached = STATUS.indexOf(cur) >= STATUS.indexOf(status), can = canEdit(ctx.w, 'experiment');
  const qc = run.attrs?.qc || '미확인', review = run.attrs?.review || '미검토';
  return (
    <div className="card c">
      <div className="row">
        <div className="flow">{STATUS.map(s => <span key={s} className={(s === cur ? 'cur ' : '') + (STATUS.indexOf(s) <= STATUS.indexOf(cur) ? 'past' : '')}>{s}</span>)}</div>
        {reached ? <span className="state done">{run.name} · {cur}</span> : can && <button className="primary sm" onClick={() => ctx.act('run.status', { id: run.id, status })}>{status}(으)로 바꾸기</button>}
      </div>
      {STATUS.indexOf(cur) >= 2 && (
        <div className="row lanes">
          <span className="lane"><small>QC</small>{(['통과', '실패'] as const).map(v => <button key={v} className={'chipbtn' + (qc === v ? ' on' : '')} disabled={!can} onClick={() => ctx.act('run.qc', { id: run.id, value: v })}>{v}</button>)}</span>
          <span className="lane"><small>과학적 검토</small>{(['검토 완료', '판단 불가'] as const).map(v => <button key={v} className={'chipbtn' + (review === v ? ' on' : '')} disabled={!can} onClick={() => ctx.act('run.science', { id: run.id, value: v })}>{v}</button>)}</span>
        </div>
      )}
    </div>
  );
}

// 객체 소개 카드: 토큰, 핵심 속성, 상태, 이어진 것의 수. 지금 상태로 그립니다.
function Profile({ ctx, id }: { ctx: Ctx; id: string }) {
  const { w } = ctx, e = w.onto.entities.find(x => x.id === id);
  if (!e) return null;
  const rels = w.onto.relations.filter(r => r.status === 'confirmed' && (r.from === id || r.to === id));
  const count = new Map<string, number>();
  for (const r of rels) { const o = w.onto.entities.find(x => x.id === (r.from === id ? r.to : r.from)); if (o) count.set(T[o.type].label, (count.get(T[o.type].label) || 0) + 1); }
  const s = statusOf(e), issues = w.issues.filter(i => !i.handled && i.nodes.includes(id)).length;
  const facts = Object.entries(e.attrs || {}).filter(([k, v]) => v && !['avatar', 'sprite'].includes(k)).slice(0, 4);
  return (
    <div className="card c profile">
      <Token e={e} size={84} />
      <div className="who">
        <span className="muted">{T[e.type].label}{s.label ? ' · ' + s.label : ''}</span>
        <b><span className="id">{e.name}</span></b>
        <p>{facts.map(([k, v]) => (A[e.type]?.[k] ? A[e.type][k] + ' ' : '') + v).join(' · ')}</p>
        <p className="muted">{[...count].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => k + ' ' + n.toLocaleString()).join(' · ')}{issues ? ' · 확인할 문제 ' + issues + '건' : ''}</p>
      </div>
      <button className="ghost sm" onClick={() => ctx.open(id)}>연결 보기</button>
      <Dossier w={w} id={id} onPick={ctx.open} max={8} />
    </div>
  );
}

// 다가오는 마감과 행사입니다. 마감은 아직 끝내지 않은 것만 있고, 지난 것은 붉게 표시합니다.
function Deadlines({ ctx, items }: { ctx: Ctx; items: AgendaItem[] }) {
  const [events, setEvents] = useState(false);
  const due = items.filter(i => i.kind === 'deadline'), ev = items.filter(i => i.kind === 'event'), list = events ? ev : due;
  const tag = (n: number) => n === 0 ? '오늘' : n > 0 ? 'D-' + n : -n + '일 지남';
  return (
    <div className="card c">
      <div className="seg"><button className={events ? '' : 'on'} onClick={() => setEvents(false)}>마감 {due.length}</button><button className={events ? 'on' : ''} onClick={() => setEvents(true)}>행사 {ev.length}</button></div>
      <ul className="agenda">
        {list.slice(0, 14).map(i => (
          <li key={i.kind + i.id + i.title}>
            <time>{Number(i.date.slice(5, 7))}/{Number(i.date.slice(8))}</time>
            <button className="ititle" onClick={() => ctx.open(i.id)}><span>{withIds(i.title)}</span><small>{i.sub}</small></button>
            <em className={'tag' + (i.left < 0 ? ' late' : i.left <= 7 ? ' soon' : '')}>{tag(i.left)}</em>
          </li>
        ))}
      </ul>
      {list.length > 14 && <p className="muted">외 {list.length - 14}건은 일정 화면에서 볼 수 있어요.</p>}
    </div>
  );
}

// 검토 대상으로 표시된 데이터 · 결과 · 그림입니다. 무효가 아니라 사람이 판단할 대상입니다.
function ReviewList({ ctx }: { ctx: Ctx }) {
  const list = ctx.w.onto.entities.filter(e => e.flags?.review);
  if (!list.length) return null;
  return (
    <div className="card c">
      {list.map(e => {
        const done = e.flags!.review.startsWith('검토 완료');
        return (
          <div key={e.id} className="irow">
            <span className={'dot ' + (done ? 'ok' : 'medium')} />
            <button className="ititle" onClick={() => ctx.open(e.id)}><span>{T[e.type].label} <span className="id">{e.name}</span></span><small>{e.flags!.review}</small></button>
            {!done && canEdit(ctx.w, T[e.type].cat) && <span className="btns">{(['유지', '재분석 필요'] as const).map(v => <button key={v} className="ghost sm" onClick={() => ctx.act('entity.review', { id: e.id, verdict: v })}>{v}</button>)}</span>}
          </div>
        );
      })}
    </div>
  );
}

// 배치 시연: 이 연구실에서 어떻게 일할지 보여 주고, 과거 기록으로 먼저 돌려 본 뒤 관리자가 승인합니다.
function Deploy({ ctx, plan }: { ctx: Ctx; plan: DeployPlan }) {
  const [tab, setTab] = useState<'replay' | 'setup'>('replay');
  const approved = ctx.w.configs[ctx.w.configs.length - 1];
  const p = plan.profile;
  return (
    <div className="card c deploy">
      <p className="profile">사람 {p.people.length} · 프로젝트 {p.projects.length} · 프로토콜 {p.protocols.length} · 장비 {p.equipment.length} · 기록 {p.documents}건 → 객체 {p.objects} · 관계 {p.relations}</p>
      <div className="seg"><button className={tab === 'replay' ? 'on' : ''} onClick={() => setTab('replay')}>과거 기록으로 시연</button><button className={tab === 'setup' ? 'on' : ''} onClick={() => setTab('setup')}>구성안</button></div>
      {tab === 'replay' && (
        <ol className="replay">
          {plan.replay.map((r, i) => <li key={i}><time>{r.date ? r.date.slice(5).replace('-', '/') : '기록 시'}</time><div><b>{withIds(r.text)}</b><small>막을 수 있었던 일: {r.prevented}</small></div></li>)}
        </ol>
      )}
      {tab === 'setup' && (
        <div className="setup">
          <ul className="checks">{plan.checks.map(c => <li key={c.key} className={c.on ? 'ok' : 'warn'}><span className="ic">{c.on ? '켬' : '끔'}</span><span><b>{c.label}</b> · {c.reason}</span></li>)}</ul>
          <p className="muted">신입 교육: {plan.modules.join(', ') || '없음'} · 승인 규칙: 편집자가 둘 이상이면 요청자가 아닌 사람이 승인 · 외부 호출 없음</p>
        </div>
      )}
      <div className="c-foot">
        <span className="muted">{approved ? '현재 구성 v' + approved.version + ' 적용 중' : '아직 적용 전이에요'}</span>
        {ctx.w.myRole === 'owner' && ctx.w.lead && <button className="primary" onClick={() => ctx.act('config.approve', { checks: plan.checks.filter(c => c.on).map(c => c.key), modules: plan.modules })}>{approved ? '이 구성으로 다시 적용' : '이 구성으로 배치'}</button>}
      </div>
    </div>
  );
}

// 신입 교육: 연구실 기록으로 만든 튜토리얼. 읽음과 실제 수행을 따로 기록합니다.
function Learn({ ctx, t }: { ctx: Ctx; t: Tutorial }) {
  const [i, setI] = useState(0);
  const step = t.steps[i], level = ctx.w.training[t.protocol.id]?.level;
  return (
    <div className="card c learn">
      <div className="learn-head"><b>{t.protocol.name}</b><span className="muted">{i + 1}/{t.steps.length} · {step.title}</span></div>
      <ul className="lines">{step.lines.map(l => <li key={l}>{withIds(l)}</li>)}</ul>
      <div className="c-foot">
        <span className="btns">
          <button className="ghost sm" disabled={i === 0} onClick={() => setI(i - 1)}>이전</button>
          {i < t.steps.length - 1 && <button className="primary sm" onClick={() => setI(i + 1)}>다음</button>}
        </span>
        <span className="lane"><small>내 학습 기록{level ? ' · ' + level : ''}</small>{(['읽음', '지도 하 수행', '독립 수행'] as const).map(v => <button key={v} className={'chipbtn' + (level === v ? ' on' : '')} disabled={ctx.w.myRole === 'viewer'} onClick={() => ctx.act('training.set', { protocolId: t.protocol.id, level: v })}>{v}</button>)}</span>
      </div>
    </div>
  );
}

// 0.24.0 논문 · 실험 기록 조건 비교: 다른 조건과 우리 기록에 없는 조건을 먼저 펴 보이고, 같은 조건 · 논문에 없는 우리 조건은 접어 둡니다.
// 논문 쪽은 원문 문장(글자 그대로 확인된 것)을, 우리 쪽은 근거 기록을 눌러 열 수 있게 붙입니다. 기록은 바꾸지 않습니다.
const CMP_LABEL: Record<CompareRow['status'], string> = { differs: '다름', lab_missing: '우리 기록에 없음', same: '같음', paper_missing: '논문에 없음' };
const CMP_HINT: Record<CompareRow['status'], string> = { differs: '논문과 우리 조건이 달라요', lab_missing: '우리 기록에 남겨 둘 정보예요', same: '같은 조건이에요', paper_missing: '논문에는 적혀 있지 않은 우리 조건이에요' };
function CompareCard({ ctx, c }: { ctx: Ctx; c: Compare }) {
  const p = c.paper, order: CompareRow['status'][] = ['differs', 'lab_missing', 'same', 'paper_missing'];
  const save = () => {
    const blob = new Blob([c.markdown], { type: 'text/markdown;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = ('조건 비교 · ' + p.title).slice(0, 80).replace(/[\\/:*?"<>|]/g, '_') + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const row = (r: CompareRow, k: number) => (
    <li key={k} className="cmp-row">
      <div className="cmp-top"><b>{r.item}</b><small className="muted">{r.category}</small></div>
      {r.status !== 'paper_missing' && <div className="cmp-side"><span className="cmp-who">논문</span><span>{r.paper || '—'}</span></div>}
      {r.quote && <q className="cmp-q">{r.quote}</q>}
      <div className="cmp-side"><span className="cmp-who">우리</span>{r.lab ? <span>{withIds(r.lab)}</span> : <span className="muted">기록 없음</span>}</div>
      {r.refs.length > 0 && <div className="cmp-refs">{r.refs.map(x => <button key={x.id} className="link" onClick={() => ctx.open(x.id)}>{withIds(x.name)}</button>)}</div>}
      {r.note && <p className="cmp-note">{r.note}</p>}
    </li>
  );
  return (
    <div className="card c cmp">
      <div className="cmp-head">
        {p.url ? <a href={p.url} target="_blank" rel="noreferrer"><b>{p.title}</b></a> : <b>{p.title}</b>}
        <small className="muted">{[p.authors, p.journal, p.year, p.pmcid, p.pmid && 'PMID ' + p.pmid].filter(Boolean).join(' · ')}</small>
        <small className="muted">읽은 부분: {p.section} {p.chars.toLocaleString()}자 · {p.from === 'file' ? '첨부 파일' : p.section === '초록' ? p.via + ' 초록(공개 전문 없음)' : (p.from === 'pmc' ? 'PMC에서 찾은' : 'Europe PMC로 찾은') + ' 공개 전문 · ' + p.via}</small>
        <small className="muted">우리 기록: {c.protocols.map((x, i) => <span key={x.id}>{i ? ', ' : ''}<button className="link" onClick={() => ctx.open(x.versionId || x.id)}>{x.version}</button></span>)} · 사실 {c.facts}건</small>
      </div>
      <div className="cmp-stats">{order.map(s => <span key={s} className={'cmp-st ' + s}>{CMP_LABEL[s]}<b>{c.rows.filter(r => r.status === s).length}</b></span>)}</div>
      {order.map(s => { const rs = c.rows.filter(r => r.status === s); if (!rs.length) return null; const list = <ul className="cmp-list">{rs.map(row)}</ul>;
        return s === 'differs' || s === 'lab_missing'
          ? <section key={s} className="cmp-group"><h4 className={'cmp-st ' + s}>{CMP_LABEL[s]} {rs.length} <small className="muted">{CMP_HINT[s]}</small></h4>{list}</section>
          : <details key={s} className="cmp-group"><summary className={'cmp-st ' + s}>{CMP_LABEL[s]} {rs.length} <small className="muted">{CMP_HINT[s]}</small></summary>{list}</details>; })}
      <div className="c-foot"><span className="muted">논문 문장은 원문에 그대로 있는 것만 남겼어요{c.dropped ? ' (확인 안 된 ' + c.dropped + '행 뺌)' : ''} · {c.model}</span><button className="primary sm" onClick={save}>비교표 내려받기</button></div>
    </div>
  );
}

// 결과 문서: 실제 기록으로 쓴 문서를 보여 주고 내려받게 합니다.
function ReportCard({ report }: { report: Report }) {
  const save = () => {
    const blob = new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = report.title.replace(/[\\/:*?"<>|]/g, '_') + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="card c report">
      <div className="doc-md">{report.markdown.split('\n').map((l, k) => l.startsWith('# ') ? <h3 key={k}>{l.slice(2)}</h3> : l.startsWith('## ') ? <h4 key={k}>{l.slice(3)}</h4> : l.startsWith('> ') ? <p key={k} className="muted">{l.slice(2)}</p> : l.startsWith('- ') ? <p key={k} className={'li' + (/기록 없음|비어 있는|검토 필요|주의/.test(l) ? ' gap' : '')}>{l.slice(2)}</p> : l ? <p key={k}>{l}</p> : null)}</div>
      <div className="c-foot"><span className="muted">{report.gaps.length ? '비어 있는 곳: ' + report.gaps.join(', ') : '비어 있는 곳 없음'}</span><button className="primary sm" onClick={save}>문서 내려받기</button></div>
    </div>
  );
}

function Docs({ ctx }: { ctx: Ctx }) {
  const { w } = ctx;
  // 기록이 수천 건이라 아직 구조화하지 않은 것과 가장 최근 것만 보여 줍니다.
  const docs = w.onto.documents, pending = docs.filter(d => !d.structured), recent = [...docs].filter(d => d.structured).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  return (
    <div className="card c">
      {[...pending, ...recent].map(d => (
        <div key={d.id} className="row">
          <div><b>{withIds(d.title)}</b><p className="muted">{d.structured ? '구조화됨' : '아직 구조화 전'}{d.synthetic ? ' · 예시' : ''}</p></div>
          {!d.structured && canEdit(w, 'experiment') && <button className="primary sm" onClick={() => ctx.send(d.title.split(' · ')[0] + ' 구조화해 줘')}>구조화</button>}
        </div>
      ))}
      <p className="muted">전체 기록 {docs.length.toLocaleString()}건 중 {pending.length + recent.length}건</p>
    </div>
  );
}

function Invite({ ctx, email: initial }: { ctx: Ctx; email: string }) {
  const [email, setEmail] = useState(initial);
  const [role, setRole] = useState('editor');
  const [link, setLink] = useState('');
  useEffect(() => setEmail(initial), [initial]);
  if (ctx.w.myRole !== 'owner' || !ctx.w.lead) return <div className="card c settled">책임자만 초대할 수 있습니다.</div>;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try { const r = await api<{ token: string }>('/workspaces/' + ctx.w.id + '/invitations', { email, role }); setLink(location.origin + '/?invite=' + r.token); }
    catch (x) { ctx.toast((x as Error).message); }
  };
  if (link) return <div className="card c"><p>초대 링크를 만들었습니다(7일 유효). 이 링크를 {email}님께 전해 주세요.</p><input className="link-box" readOnly value={link} onFocus={e => e.target.select()} /></div>;
  return (
    <form className="card c invite" onSubmit={submit}>
      <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="동료 이메일" aria-label="동료 이메일" required />
      <select value={role} onChange={e => setRole(e.target.value)} aria-label="권한"><option value="editor">편집자</option><option value="viewer">열람자</option></select>
      <button className="primary">초대 링크 만들기</button>
    </form>
  );
}
