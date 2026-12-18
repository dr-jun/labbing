// 빈 연구실에서 시작(0.18.0): ① 연구실 만들기 화면 ② 열 단계 안내 카드. 단계의 글과 예시는 shared/setup.mjs에 있고, 끝났는지는 서버가 기록에서 셉니다.
// 안내 카드는 온보딩 Bot의 방(0.21.0)과 빈 연구실의 첫 화면에 나옵니다. 예시를 그대로 보내 보거나, 입력 칸에 옮겨 우리 것으로 고쳐 보냅니다.
import { useState, type FormEvent } from 'react';
import { setupSteps } from '../shared/setup.mjs';
import { GlassBot } from './bots/GlassBot';
import { useBx } from './bots/ctx';
import { ArrowRight, Bot, CalendarPlus, Check, ChevronDown, DoorOpen, FlaskConical, FolderKanban, ListChecks, Microscope, NotebookPen, Package, Pencil, Send, Upload, Users, type Icon } from './bots/icons';
import { openInLab, keepFile, newRef, PLAN_ACCEPT } from './floorplan/planbus';
import type { Setup as SetupData, Workspace } from './types';
import './bots/bots.css';
import './setup.css';

type StepText = { key: string; title: string; why: string; prepare: string[]; mode: string; say: string; after: string; need: string; target: number; plan?: boolean; fix?: { label: string; draft: (names: string[]) => string } };
const stepsOf = setupSteps as unknown as (today: string, pi?: string) => StepText[];
const ICONS: Record<string, Icon> = { people: Users, rooms: DoorOpen, equipment: Microscope, stock: Package, project: FolderKanban, protocol: ListChecks, record: NotebookPen, plan: CalendarPlus, check: FlaskConical, bot: Bot };
const MODE: Record<string, string> = { 표: '표를 붙여 넣어요', 말: '말로 적어요', 글: '글을 붙여 넣어요', Bot: 'Bot을 골라요' };

// ① 연구실 만들기
export function StartBlank({ onMake, onBack, has }: { onMake: (v: { name: string; pi: string; topic: string; replace?: boolean }) => Promise<void>; onBack: () => void; has: boolean }) {
  const [v, setV] = useState({ name: '', pi: '', topic: '' }), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const put = (k: 'name' | 'pi' | 'topic') => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!v.name.trim() || !v.pi.trim() || busy) return;
    setBusy(true); setErr('');
    try { await onMake({ ...v, replace: has || undefined }); } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <main className="pick start">
      <div className="brand big">Labbing</div>
      <h1>우리 연구실을 만들어요</h1>
      <p className="sub">사람 · 방 · 장비 · 시약부터 첫 실험까지, 열 단계를 하나씩 안내해요. 예시를 그대로 보내 봐도 되고 우리 것으로 고쳐 보내도 돼요.</p>
      <form className="start-form bx" onSubmit={submit}>
        <div className="field"><label htmlFor="st-name">연구실 이름</label><input id="st-name" className="input" autoFocus value={v.name} maxLength={60} placeholder="예: 피부 장벽 연구실" onChange={put('name')} /></div>
        <div className="field"><label htmlFor="st-pi">책임자 이름</label><input id="st-pi" className="input" value={v.pi} maxLength={30} placeholder="예: 정하윤" onChange={put('pi')} /></div>
        <div className="field"><label htmlFor="st-topic">무엇을 연구하나요? <span>(선택)</span></label><input id="st-topic" className="input" value={v.topic} maxLength={200} placeholder="예: 각질세포가 상처 뒤 장벽을 다시 세우는 과정" onChange={put('topic')} /></div>
        {has && <p className="set-note">전에 만든 빈 연구실이 있어요. 새로 만들면 그 연구실은 지워져요.</p>}
        {err && <div className="bx-note bad">{err}</div>}
        <div className="start-go"><button className="btn primary" disabled={busy || !v.name.trim() || !v.pi.trim()}>{busy ? '만드는 중' : has ? '새로 만들기' : '빈 연구실 만들기'}</button><button type="button" className="btn ghost" onClick={() => setV({ name: '피부 장벽 연구실', pi: '정하윤', topic: '각질세포가 상처 뒤 장벽을 다시 세우는 과정' })}>예시로 채우기</button><button type="button" className="btn ghost" onClick={onBack}>돌아가기</button></div>
      </form>
      <p className="fine center">적은 글과 올린 도면은 AI(생성 모델 · 판정 모델)가 읽어요. 실제 사람의 개인정보나 공개하면 안 되는 자료는 넣지 마세요. 만든 연구실은 하루 뒤 지워져요.</p>
    </main>
  );
}

// ② 단계 하나: 왜 · 준비할 것 · 예시 · 보내기
function StepCard({ s, st, send, fill, busy, head = true }: { s: StepText; st: SetupData['steps'][number]; send: (t: string) => void; fill: (t: string) => void; busy?: boolean; head?: boolean }) {
  const { openBots, toast } = useBx(), [see, setSee] = useState(false), I = ICONS[s.key] || Check, meta = [MODE[s.mode], s.need + (st.have > 0 && !st.done ? ' · 지금 ' + st.have : '')].filter(Boolean).join(' · ');
  const pickPlan = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = PLAN_ACCEPT; i.onchange = () => { const f = i.files?.[0]; if (!f) return; const ref = newRef(); keepFile(ref, f); if (!openInLab(ref)) toast('연구실 화면에서 도면을 올려 주세요.'); }; i.click(); };
  return (
    <div className="stp">
      {head ? <div className="stp-head"><span className="stp-ic"><I size={20} /></span><span><b>{s.title}</b><small>{meta}</small></span></div> : <small className="stp-meta">{meta}</small>}
      <p className="stp-why">{s.why}</p>
      {s.prepare.length > 0 && <p className="stp-prep"><span>준비할 것</span>{s.prepare.join(' · ')}</p>}
      {st.missing.length > 0 && s.fix && <div className="stp-fix"><span>{s.fix.label}: {st.missing.join(', ')}</span><button className="btn sm" onClick={() => fill(s.fix!.draft(st.missing))}><Pencil />채우기</button></div>}
      {s.say && <div className={'stp-say' + (see ? ' open' : '')}><button type="button" className="stp-see" aria-expanded={see} onClick={() => setSee(!see)}>예시 보기<ChevronDown size={15} /></button>{see && (s.mode === '표' ? <Sheet text={s.say} /> : <pre>{s.say}</pre>)}</div>}
      {s.after && <p className="stp-after">{s.after}</p>}
      <div className="stp-go">
        {s.key === 'bot' ? <><button className="btn primary sm" onClick={() => openBots({ page: 'list' })}><Bot />추천에서 고르기</button><button className="btn sm" onClick={() => openBots({ page: 'new' })}>직접 만들기</button></>
          : <><button className="btn primary sm" disabled={busy} onClick={() => send(s.say)}><Send />예시 그대로 보내기</button><button className="btn sm" onClick={() => fill(s.say)}><Pencil />우리 것으로 고쳐 보내기</button>{s.plan && <button className="btn sm" onClick={pickPlan}><Upload />도면 올리기</button>}</>}
      </div>
      {s.key === 'stock' || s.key === 'people' || s.key === 'equipment' || s.key === 'project' ? <p className="fine">엑셀이나 CSV 파일을 대화에 던져도 돼요. 열 이름이 조금 달라도 맞춰 읽어요.</p> : null}
    </div>
  );
}
function Sheet({ text }: { text: string }) {
  const [lead, ...rows] = text.split('\n'), [head, ...body] = rows.map(r => r.split('\t'));
  return <div className="stp-sheet"><p>{lead}</p><div className="sheet-wrap"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div></div>;
}

// 대화 안의 카드: only가 있으면 그 단계 하나, 없으면 전체 진행과 지금 단계
export function SetupCard({ w, only, send, fill, busy }: { w: Workspace; only?: string; send: (t: string) => void; fill: (t: string) => void; busy?: boolean }) {
  const data = w.setup, pi = w.personas.find(p => p.class === '교수')?.name || w.persona.name, steps = stepsOf(w.today, pi);
  const [open, setOpen] = useState<string | null>(null), [all, setAll] = useState(false);
  if (!data) return null;
  const now = open ?? data.next, cur = steps.find(s => s.key === (only || now)), st = (k: string) => data.steps.find(x => x.key === k)!;
  if (only) {
    if (!cur) return null;
    return <div className="card c setup bx">{st(only).done ? <p className="stp-done"><Check size={17} />{cur.title} 단계를 마쳤어요</p> : <StepCard s={cur} st={st(only)} send={send} fill={fill} busy={busy} />}</div>;
  }
  const list = all || !data.next ? steps : steps.filter(s => st(s.key).done || s.key === data.next || s.key === open);
  return (
    <div className="card c setup bx">
      <div className="stp-bar"><b>{data.done === data.total ? '열 단계를 모두 마쳤어요' : data.done + '/' + data.total + ' 단계'}</b><span className="stp-dots" aria-hidden="true">{steps.map(s => <i key={s.key} className={st(s.key).done ? 'done' : s.key === data.next ? 'now' : ''} />)}</span></div>
      <ol className="stp-list">
        {list.map(s => { const x = st(s.key), on = s.key === now; return (
          <li key={s.key} className={(x.done ? 'done' : '') + (on && !x.done ? ' on' : '')}>
            <button type="button" className="stp-row" aria-expanded={on} disabled={x.done} onClick={() => setOpen(on ? '' : s.key)}><i>{x.done ? <Check size={14} /> : steps.indexOf(s) + 1}</i><span>{s.title}</span><em>{x.done ? '끝' : x.have ? x.have + '/' + x.target : ''}</em></button>
            {on && !x.done && <StepCard head={false} s={s} st={x} send={send} fill={fill} busy={busy} />}
          </li>); })}
      </ol>
      {!all && list.length < steps.length && <button type="button" className="link-btn stp-all" onClick={() => setAll(true)}>남은 {steps.length - list.length}단계 미리 보기</button>}
    </div>
  );
}

// 빈 연구실의 첫 화면(연구실 탭): 아직 방이 없을 때 지도 자리에 보여 줍니다.
export function SetupWelcome({ w, openChat, fill }: { w: Workspace; openChat: () => void; fill: (t: string) => void }) {
  const data = w.setup;
  if (!data) return null;
  const steps = stepsOf(w.today, w.persona.name), next = steps.find(s => s.key === data.next);
  return (
    <section className="welcome bx">
      <div className="welcome-face"><GlassBot look={{ shape: 'circle', color: 'teal', eyes: 'pill' }} size={84} mood="happy" title="개인 Bot" /></div>
      <h1>{w.name}</h1>
      <p>{w.topic || '아직 비어 있어요. 사람부터 하나씩 넣으면 여기에 연구실 지도가 그려져요.'}</p>
      <div className="welcome-steps">{steps.map((s, i) => { const x = data.steps.find(y => y.key === s.key)!, I = ICONS[s.key]; return <span key={s.key} className={x.done ? 'done' : s.key === data.next ? 'now' : ''}><I size={18} /><b>{i + 1}. {s.title}</b>{x.done ? <Check size={15} /> : <small>{x.have ? x.have + '/' + x.target : ''}</small>}</span>; })}</div>
      {next && <div className="welcome-go"><button className="btn primary" onClick={openChat}>{data.done ? '다음 단계: ' + next.title : '안내 따라 시작하기'}<ArrowRight /></button>{next.say && <button className="btn" onClick={() => fill(next.say)}><Pencil />바로 적기</button>}</div>}
    </section>
  );
}
