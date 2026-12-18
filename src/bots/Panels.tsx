// Bot 설정의 하위 화면들입니다. 값은 고치는 즉시 저장합니다.
import { useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { AREA_LABEL as AL, AREAS } from '../../shared/access.mjs';
import { CATEGORIES, GROUPS } from '../../shared/schema.mjs';
import { BUILTIN_SKILLS, COLOR_HEX as HEX, COLOR_LABEL as LABEL, COLORS, FILE_TYPES, LIMITS, TOOL_GROUPS, TOOL_LABEL, nextRun as next0 } from '../../shared/roster.mjs';
import { useBx } from './ctx';
import { ConfirmDialog } from './dialogs';
import { Bot, Check, FileText, Pencil, Play, Plus, Trash2, User, X } from './icons';
import { sizeLabel } from './Settings';
import { botApi, flushRoster, getRoster, roster, useRoster } from './store';
import type { BotConfig, BotData, BotFile, Routine, Skill, ToolGroup } from './types';

const COLOR_HEX = HEX as Record<string, string>, COLOR_LABEL = LABEL as Record<string, string>, AREA = AL as Record<string, string>, TOOLS = TOOL_LABEL as unknown as Record<ToolGroup, [string, string]>;
const nextRun = next0 as (r: { time: string; days: number[]; tz: string }, from: number) => number | undefined;
export type PanelId = 'backup' | 'tint' | 'instructions' | 'memory' | 'skills' | 'files' | 'areas' | 'routines' | 'usage' | 'tools' | 'publish' | 'mode' | 'projects' | 'advanced' | 'notify';
type P = { id: string; name: string; data: BotData | null; setData: (d: BotData) => void };
const useCfg = (id: string): [BotConfig, (p: Partial<BotConfig>) => void] => { const c = useRoster(s => s.config[id]); return [c ?? {}, p => roster.setConfig(id, p)]; };
const when = (t?: number) => { if (!t) return ''; const d = new Date(t); return d.getMonth() + 1 + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
// 서버에 보내고 받은 자료로 화면을 바꿉니다. 실패하면 알릴 말을 돌려줍니다.
function useCall({ id, setData }: Pick<P, 'id' | 'setData'>) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const call = async (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<boolean> => {
    setErr(''); setBusy(true);
    try { setData(await botApi.send(id, method, path, body)); return true; } catch (e) { setErr((e as Error).message); return false; } finally { setBusy(false); }
  };
  return { err, busy, call, setErr };
}
function Choice({ value, onPick, items, label }: { value: string; onPick: (v: string) => void; items: { v: string; t: string; d: string }[]; label: string }) {
  return <div className="set-choice" role="radiogroup" aria-label={label}>{items.map(x => <button key={x.v} type="button" role="radio" aria-checked={value === x.v} className={value === x.v ? 'on' : ''} onClick={() => onPick(x.v)}><span><b>{x.t}</b><small>{x.d}</small></span>{value === x.v && <Check />}</button>)}</div>;
}
const Seg = ({ value, onPick, items, label }: { value: string; onPick: (v: string) => void; items: [string, string][]; label: string }) => <div className="set-seg" role="radiogroup" aria-label={label}>{items.map(([v, t]) => <button key={t} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onPick(v)}>{t}</button>)}</div>;

// ── 두뇌 ──
function BackupPanel({ id }: P) {
  const [c, set] = useCfg(id);
  return <><p className="set-lede">생성 모델이 답하지 못했을 때(하루 상한 · 오류) 어떻게 할지 정해요.</p><Choice label="답하지 못할 때" value={c.backup ?? 'rules'} onPick={v => set({ backup: v === 'ask' ? 'ask' : undefined })} items={[
    { v: 'rules', t: '계산으로 대신하기', d: '왜 답하지 못했는지 말하고, 계산으로 답할 수 있는 것을 고르게 해요.' }, { v: 'ask', t: '먼저 묻기', d: '같은 말을 다시 보낼지 단추로 물어요.' }]} /></>;
}
function TintPanel({ id, name }: P) {
  const [c, set] = useCfg(id);
  return <><p className="set-lede">이 Bot과의 대화에서 내 말풍선과 보내기 단추의 색이에요.</p>
    <div className="set-tint" role="radiogroup" aria-label="채팅 색상"><button type="button" role="radio" aria-checked={!c.tint} aria-label="없음" title="없음" className={c.tint ? '' : 'on'} onClick={() => set({ tint: undefined })}><i className="set-dot none" /></button>{(COLORS as string[]).map(k => <button key={k} type="button" role="radio" aria-checked={c.tint === k} aria-label={COLOR_LABEL[k]} title={COLOR_LABEL[k]} className={c.tint === k ? 'on' : ''} onClick={() => set({ tint: k })}><i className="set-dot" style={{ background: COLOR_HEX[k] }} /></button>)}</div>
    <div className={'set-preview' + (c.tint ? ' dk-tint dk-tint-' + c.tint : '')} style={c.tint ? { '--dk-me': COLOR_HEX[c.tint] } as CSSProperties : undefined}><span>{name}에게 하는 말은 이렇게 보여요.</span></div></>;
}

// ── 아는 것 ──
function InstructionsPanel({ id }: P) {
  const [c, set] = useCfg(id), v = c.instructions ?? '';
  return <><p className="set-lede">일하는 순서, 말투, 꼭 지킬 것을 적어요. 생성 모델이 답할 때마다 먼저 읽어요. 권한과 확인 절차는 바꾸지 못해요.</p>
    <textarea className="textarea set-long" aria-label="지침" value={v} maxLength={LIMITS.instructions} placeholder={'예:\n- 수량에는 단위를 꼭 적는다.\n- 시약 이름은 Lot 번호와 함께 쓴다.'} onChange={e => set({ instructions: e.target.value || undefined })} /><p className="set-note num">{v.length} / {LIMITS.instructions}자 · 고치는 즉시 저장돼요</p></>;
}
function MemoryPanel(p: P) {
  const { err, busy, call } = useCall(p), [t, setT] = useState(''), [edit, setEdit] = useState<{ id: string; text: string } | null>(null), list = p.data!.memory;
  const add = async () => { if (t.trim() && await call('POST', 'memory', { text: t })) setT(''); };
  return <><p className="set-lede">Bot이 다음 대화에서도 알고 있을 사실과 선호예요. 대화에서 "기억해 줘"라고 하면 Bot이 스스로 남겨요.</p>
    <form className="set-add" onSubmit={e => { e.preventDefault(); add(); }}><input className="input" value={t} maxLength={LIMITS.memoryText} placeholder="기억할 것 한 문장" aria-label="기억할 것" onChange={e => setT(e.target.value)} /><button className="btn primary" disabled={busy || !t.trim()}><Plus />추가</button></form>
    {err && <div className="bx-note bad">{err}</div>}
    {list.length === 0 ? <p className="set-empty">아직 저장된 메모리가 없어요.</p> : <ul className="set-list">{[...list].reverse().map(m => <li key={m.id}>
      {edit?.id === m.id ? <form className="set-add grow" onSubmit={e => { e.preventDefault(); call('PUT', 'memory/' + m.id, { text: edit.text }).then(ok => { if (ok) setEdit(null); }); }}><input className="input" autoFocus value={edit.text} maxLength={LIMITS.memoryText} aria-label="메모리 고치기" onChange={e => setEdit({ ...edit, text: e.target.value })} /><button className="btn sm primary">저장</button><button type="button" className="btn sm" onClick={() => setEdit(null)}>취소</button></form> : <>
        <span className="set-list-txt"><b>{m.text}</b><small>{m.by === 'bot' ? <><Bot size={12} />Bot이 남김</> : <><User size={12} />직접 적음</>} · {when(m.at)}</small></span>
        <button className="btn ghost icon sm" aria-label="고치기" onClick={() => setEdit({ id: m.id, text: m.text })}><Pencil /></button><button className="btn ghost icon sm" aria-label="지우기" disabled={busy} onClick={() => call('DELETE', 'memory/' + m.id)}><Trash2 /></button></>}
    </li>)}</ul>}<p className="set-note">{list.length} / {LIMITS.memory}개</p></>;
}
function SkillsPanel({ id }: P) {
  const [c, set] = useCfg(id), skills = useRoster(s => s.skills), on = c.skills ?? [], [form, setForm] = useState<Partial<Skill> | null>(null), [kill, setKill] = useState<Skill | null>(null);
  const toggle = (x: string) => set({ skills: on.includes(x) ? on.filter(y => y !== x) : on.length >= LIMITS.assigned ? on : [...on, x] });
  const save = () => { if (!form?.name?.trim()) return; const made = roster.saveSkill({ name: form.name.trim(), when: form.when?.trim() ?? '', body: form.body?.trim() ?? '' }, form.id); if (made && !form.id && on.length < LIMITS.assigned) set({ skills: [...on, made] }); setForm(null); };
  const item = (key: string, title: string, sub: string, extra?: ReactNode) => <li key={key}><label className="set-check"><input type="checkbox" checked={on.includes(key)} disabled={!on.includes(key) && on.length >= LIMITS.assigned} onChange={() => toggle(key)} /><span className="set-list-txt"><b>{title}</b><small>{sub}</small></span></label>{extra}</li>;
  return <><p className="set-lede">되풀이하는 일의 순서를 Bot에게 맡겨요. 요청이 맞으면 그 순서를 따라요. {on.length}/{LIMITS.assigned}개</p>
    <h3 className="set-h3">내 스킬<button className="btn sm" onClick={() => setForm({})}><Plus />새 스킬</button></h3>
    {form && <form className="set-form" onSubmit={e => { e.preventDefault(); save(); }}><div className="field"><label htmlFor="sk-n">이름</label><input id="sk-n" className="input" autoFocus value={form.name ?? ''} maxLength={LIMITS.name} placeholder="예: 시약 도착 확인" onChange={e => setForm({ ...form, name: e.target.value })} /></div><div className="field"><label htmlFor="sk-w">언제 쓰나요</label><input id="sk-w" className="input" value={form.when ?? ''} maxLength={LIMITS.when} placeholder="예: 주문한 시약이 왔는지 물을 때" onChange={e => setForm({ ...form, when: e.target.value })} /></div><div className="field"><label htmlFor="sk-b">순서</label><textarea id="sk-b" className="textarea" rows={6} value={form.body ?? ''} maxLength={LIMITS.body} placeholder={'1. 구매 기록을 찾는다\n2. 아직 안 온 것만 적는다'} onChange={e => setForm({ ...form, body: e.target.value })} /></div><div className="inline"><button className="btn primary sm" disabled={!form.name?.trim()}>저장</button><button type="button" className="btn sm" onClick={() => setForm(null)}>취소</button></div></form>}
    {skills.length ? <ul className="set-list">{skills.map(s => item(s.id, s.name, s.when || '언제 쓰는지 적지 않았어요', <><button className="btn ghost icon sm" aria-label={s.name + ' 고치기'} onClick={() => setForm(s)}><Pencil /></button><button className="btn ghost icon sm" aria-label={s.name + ' 지우기'} onClick={() => setKill(s)}><Trash2 /></button></>))}</ul> : !form && <p className="set-empty">직접 적은 스킬이 없어요.</p>}
    <h3 className="set-h3">처음부터 있는 스킬</h3><ul className="set-list">{(BUILTIN_SKILLS as Skill[]).map(b => item(b.id, b.name, b.when))}</ul>
    {kill && <ConfirmDialog title={kill.name + ' 삭제'} body="이 스킬을 맡긴 모든 Bot에서 빠져요." ok="삭제" onClose={() => setKill(null)} onOk={() => roster.removeSkill(kill.id)} />}</>;
}
function FilesPanel(p: P) {
  const { err, busy, call, setErr } = useCall(p), input = useRef<HTMLInputElement>(null), [see, setSee] = useState<{ name: string; text: string } | null>(null), list = p.data!.files, types = FILE_TYPES as string[];
  const put = async (fs: FileList | File[]) => { for (const f of [...fs]) { if (!types.includes(f.name.split('.').pop()!.toLowerCase())) { setErr('글자로 된 파일만 받아요(' + types.join(', ') + ').'); return; } if (f.size > LIMITS.fileChars * 4) { setErr('파일 하나는 ' + LIMITS.fileChars / 10000 + '만 자까지 받아요.'); return; } if (!await call('POST', 'files', { name: f.name, text: await f.text() })) return; } };
  const open = async (f: BotFile) => { try { setSee({ name: f.name, text: (await botApi.file(p.id, f.id)).text }); } catch (e) { setErr((e as Error).message); } };
  return <><p className="set-lede">Bot이 필요할 때 찾아 읽는 자료예요. 연구실 기록으로 넣으려면 대화에 던져 주세요.</p>
    <button type="button" className="set-drop" disabled={busy} onClick={() => input.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); put(e.dataTransfer.files); }}><Plus /><span><b>파일 올리기</b><small>{types.join(', ')} · 하나에 {LIMITS.fileChars / 10000}만 자까지 · 끌어다 놓아도 돼요</small></span></button>
    <input ref={input} type="file" hidden multiple accept={types.map(x => '.' + x).join(',')} onChange={e => { if (e.target.files) put(e.target.files).finally(() => { if (input.current) input.current.value = ''; }); }} />
    {err && <div className="bx-note bad">{err}</div>}
    {list.length > 0 && <ul className="set-list">{list.map(f => <li key={f.id}><button type="button" className="set-list-txt set-file" onClick={() => open(f)}><FileText size={17} /><span><b>{f.name}</b><small>{sizeLabel(f.size)} · {when(f.at)}</small></span></button><button className="btn ghost icon sm" aria-label={f.name + ' 지우기'} disabled={busy} onClick={() => { if (see?.name === f.name) setSee(null); call('DELETE', 'files/' + f.id); }}><Trash2 /></button></li>)}</ul>}
    {see && <div className="set-see"><div className="between"><b>{see.name}</b><button className="btn ghost icon sm" aria-label="닫기" onClick={() => setSee(null)}><X /></button></div><pre>{see.text.slice(0, 8000)}{see.text.length > 8000 ? '\n…' : ''}</pre></div>}
    <p className="set-note">{list.length} / {LIMITS.files}개</p></>;
}
// 볼 영역: 내가 볼 수 있는 영역 안에서만 켜고 끕니다.
function AreasPanel({ id }: P) {
  const [c, set] = useCfg(id), { w } = useBx(), all = useMemo(() => (AREAS as string[]).filter(a => w.access[a] !== 'none'), [w.access]), on = new Set(c.areas ?? all);
  const put = (n: Set<string>) => set({ areas: all.every(a => n.has(a)) ? undefined : all.filter(a => n.has(a)) });
  const flip = (ids: string[], v: boolean) => { const n = new Set(on); for (const x of ids) { if (v) n.add(x); else n.delete(x); } put(n); };
  const cats = CATEGORIES as unknown as { id: string; group: string }[];
  return <><p className="set-lede">이 Bot이 볼 수 있는 영역이에요. 끄면 찾기와 답, 바꾸는 카드에서 모두 빠져요. 내 권한보다 넓어지지는 않아요.</p>
    <div className="set-tools"><span className="num">{all.filter(a => on.has(a)).length}/{all.length}개</span><button className="btn sm" onClick={() => set({ areas: undefined })}>모두 켜기</button><button className="btn sm" onClick={() => set({ areas: [] })}>모두 끄기</button></div>
    {(GROUPS as { id: string; label: string }[]).map(g => { const xs = all.filter(a => cats.find(x => x.id === a)?.group === g.id); if (!xs.length) return null; const full = xs.every(a => on.has(a)); return <section key={g.id} className="set-cls"><h3 className="set-h3">{g.label}<button className="link-btn" onClick={() => flip(xs, !full)}>{full ? '이 묶음 끄기' : '이 묶음 켜기'}</button></h3><div className="set-chips">{xs.map(a => <button key={a} type="button" role="checkbox" aria-checked={on.has(a)} className={on.has(a) ? 'on' : ''} onClick={() => flip([a], !on.has(a))}>{on.has(a) && <Check />}{AREA[a]}</button>)}</div></section>; })}</>;
}

// ── 하는 일 ──
export const DAYS = ['일', '월', '화', '수', '목', '금', '토'], ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const daysLabel = (d: number[]) => d.length === 7 ? '매일' : d.join() === '1,2,3,4,5' ? '평일' : d.map(x => DAYS[x]).join('·');
function RoutinesPanel(p: P) {
  const { err, busy, call } = useCall(p), list = p.data!.routines, blank = { name: '', prompt: '', time: '09:00', days: [1, 2, 3, 4, 5], tz: ZONE, on: true }, [form, setForm] = useState<(Partial<Routine> & typeof blank) | null>(null), [ran, setRan] = useState('');
  const save = async () => { if (form && await call(form.id ? 'PUT' : 'POST', form.id ? 'routines/' + form.id : 'routines', { ...form, tz: ZONE })) setForm(null); };
  const run = async (r: Routine) => { setRan(r.id); await call('POST', 'routines/' + r.id + '/run'); setRan(''); };
  const soon = form ? nextRun({ ...form, tz: ZONE }, Date.now()) : undefined;
  return <><p className="set-lede">정한 때에 Bot에게 말을 보내고 답을 대화에 남겨요. 이 화면이 열려 있는 동안 실행되고, 닫혀 있던 사이에 지난 것은 다음에 열 때 한 번 실행돼요. 사람이 보지 않을 때는 아무것도 바꾸지 않아요.</p>
    {err && <div className="bx-note bad">{err}</div>}
    {list.length > 0 && <ul className="set-list">{list.map(r => <li key={r.id} className={r.on ? '' : 'off'}><button type="button" role="switch" aria-checked={r.on} aria-label={r.name + ' 켜기'} className={'set-switch' + (r.on ? ' on' : '')} disabled={busy} onClick={() => call('PUT', 'routines/' + r.id, { ...r, on: !r.on })}><i /></button><span className="set-list-txt"><b>{r.name}</b><small>{daysLabel(r.days)} {r.time}{r.on && r.nextAt ? ' · 다음 ' + when(r.nextAt) : ' · 꺼짐'}{r.lastAt ? ' · 지난 실행 ' + when(r.lastAt) + ' ' + (r.lastNote ?? '') : ''}</small><small className="clamp-2">{r.prompt}</small></span>
      <button className="btn sm" disabled={busy} onClick={() => run(r)}><Play />{ran === r.id ? '실행하는 중' : '지금 실행'}</button><button className="btn ghost icon sm" aria-label={r.name + ' 고치기'} onClick={() => setForm({ ...blank, ...r })}><Pencil /></button><button className="btn ghost icon sm" aria-label={r.name + ' 지우기'} disabled={busy} onClick={() => call('DELETE', 'routines/' + r.id)}><Trash2 /></button></li>)}</ul>}
    {form ? <form className="set-form" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="field"><label htmlFor="rt-n">이름</label><input id="rt-n" className="input" autoFocus value={form.name} maxLength={LIMITS.name} placeholder="예: 아침 점검" onChange={e => setForm({ ...form, name: e.target.value })} /></div>
      <div className="field"><label htmlFor="rt-p">보낼 말</label><textarea id="rt-p" className="textarea" rows={3} value={form.prompt} maxLength={LIMITS.routineText} placeholder="예: 이번 주 마감과 부족한 시약을 정리해 줘" onChange={e => setForm({ ...form, prompt: e.target.value })} /></div>
      <div className="set-when"><div className="field"><label htmlFor="rt-t">시각</label><input id="rt-t" type="time" className="input" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} /></div><div className="field"><label>요일</label><div className="set-days">{DAYS.map((d, i) => <button key={d} type="button" aria-pressed={form.days.includes(i)} className={form.days.includes(i) ? 'on' : ''} onClick={() => setForm({ ...form, days: form.days.includes(i) ? form.days.filter(x => x !== i) : [...form.days, i].sort() })}>{d}</button>)}</div></div></div>
      <p className="set-note">{ZONE} 기준{soon ? ' · 첫 실행 ' + when(soon) : ''}</p>
      <div className="inline"><button className="btn primary sm" disabled={busy || !form.prompt.trim() || !form.days.length}>저장</button><button type="button" className="btn sm" onClick={() => setForm(null)}>취소</button></div>
    </form> : <button className="btn set-new" onClick={() => setForm(blank)}><Plus />새 정기 작업</button>}
    <p className="set-note">모든 Bot을 합해 {LIMITS.routines}개까지 만들어요.</p></>;
}
function UsagePanel({ data }: P) {
  const kst = (t: number) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const days = [...Array(30)].map((_, i) => { const d = kst(Date.now() - (29 - i) * 86400000); return data!.usage.find(u => u.day === d) ?? { day: d, n: 0, in: 0, out: 0, act: 0 }; });
  const sum = (k: 'n' | 'in' | 'out') => days.reduce((a, d) => a + d[k], 0), max = Math.max(1, ...days.map(d => d.n)), f = (n: number) => n.toLocaleString('ko-KR');
  return <><p className="set-lede">최근 30일 동안 이 Bot과 나눈 대화예요. 토큰은 생성 모델이 읽고 쓴 글의 양이고, 계산으로 나온 답은 토큰을 쓰지 않아요.</p><div className="set-kpis"><div><b>{f(sum('n'))}</b><small>대화</small></div><div><b>{f(sum('in'))}</b><small>읽은 토큰</small></div><div><b>{f(sum('out'))}</b><small>쓴 토큰</small></div></div>
    <div className="set-bars" role="img" aria-label={'최근 30일 대화 ' + sum('n') + '번'}>{days.map(d => <i key={d.day} title={d.day + ' · 대화 ' + d.n + '번 · 토큰 ' + f(d.in + d.out)} style={{ height: Math.max(d.n ? 8 : 2, d.n / max * 100) + '%' }} className={d.n ? '' : 'zero'} />)}</div><div className="between set-note"><span>{days[0].day}</span><span>{days[29].day}</span></div></>;
}
function ToolsPanel({ id }: P) {
  const [c, set] = useCfg(id), off = c.off ?? [];
  return <><p className="set-lede">생성 모델이 답할 때 쓰는 도구예요. 끄면 그 일을 하지 못해요.</p><ul className="set-list">{(TOOL_GROUPS as ToolGroup[]).map(g => { const on = !off.includes(g); return <li key={g}><span className="set-list-txt"><b>{TOOLS[g][0]}</b><small>{TOOLS[g][1]}</small></span><button type="button" role="switch" aria-checked={on} aria-label={TOOLS[g][0]} className={'set-switch' + (on ? ' on' : '')} onClick={() => { const n = on ? [...off, g] : off.filter(x => x !== g); set({ off: n.length ? n : undefined }); }}><i /></button></li>; })}</ul></>;
}
function PublishPanel(p: P) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), on = p.data!.published;
  const put = async (v: boolean) => { setBusy(true); setErr(''); try { await flushRoster(); p.setData(await botApi.publish(p.id, v)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return <><p className="set-lede">같은 연구실의 다른 사람이 Bot 목록에서 이 Bot을 보고 자기 것으로 추가할 수 있게 해요. 이름 · 직함 · 설명 · 지침 · 모습만 나누고, 메모리 · 파일 · 정기 작업 · 대화 · 올린 그림은 나누지 않아요.</p>
    {err && <div className="bx-note bad">{err}</div>}
    <div className="inline">{on ? <><button className="btn primary" disabled={busy} onClick={() => put(true)}>지금 내용으로 다시 게시</button><button className="btn" disabled={busy} onClick={() => put(false)}>게시 내리기</button></> : <button className="btn primary" disabled={busy} onClick={() => put(true)}>연구실에 게시</button>}</div>
    <p className="set-note">추가한 사람의 Bot은 그 사람의 권한 안에서만 봐요. 체험에서는 다른 사람으로 바꿔 들어가면 목록에서 볼 수 있어요.</p></>;
}

// ── 규칙 ──
function ModePanel({ id }: P) {
  const [c, set] = useCfg(id);
  return <><p className="set-lede">이 Bot의 방에서 알린 사실(재고 · 장비 상태)을 어떻게 할지 정해요. 어느 쪽이든 내 권한을 넘지 못하고, 주문과 승인은 늘 카드로 물어요.</p><Choice label="바꾸는 일" value={c.mode ?? 'act'} onPick={v => set({ mode: v === 'act' ? undefined : v as 'ask' | 'read' })} items={[
    { v: 'act', t: '바로 반영', d: '분명하게 알린 사실은 바로 반영하고 되돌리기를 줘요.' }, { v: 'ask', t: '먼저 묻기', d: '무엇을 어떻게 고칠지 보여 주고, 눌렀을 때만 반영해요.' }, { v: 'read', t: '보기만', d: '찾고 설명하기만 해요. 아무것도 바꾸지 않아요.' }]} /></>;
}
function ProjectsPanel({ id }: P) {
  const [c, set] = useCfg(id), { w } = useBx(), list = useMemo(() => w.onto.entities.filter(e => e.type === 'project' && e.status === 'confirmed').sort((a, b) => a.name.localeCompare(b.name)), [w.onto]), on = new Set(c.projects ?? list.map(x => x.id));
  const put = (n: Set<string>) => { const ids = list.filter(x => n.has(x.id)).map(x => x.id); set({ projects: ids.length === list.length ? undefined : ids.slice(0, LIMITS.projects) }); };
  return <><p className="set-lede">고른 과제와 그 실험 · 데이터 · 결과 · 그림만 봐요. 장비나 시약처럼 과제에 묶이지 않은 기록은 그대로 보여요.</p>
    <div className="set-tools"><span className="num grow">{list.filter(x => on.has(x.id)).length}/{list.length}개</span><button className="btn sm" onClick={() => set({ projects: undefined })}>모두 켜기</button><button className="btn sm" onClick={() => set({ projects: [] })}>모두 끄기</button></div>
    {list.length ? <ul className="set-list">{list.map(x => <li key={x.id}><label className="set-check"><input type="checkbox" checked={on.has(x.id)} onChange={() => { const n = new Set(on); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); put(n); }} /><span className="set-list-txt"><b>{x.name}</b><small>{x.attrs.funder || ''}</small></span></label></li>)}</ul> : <p className="set-empty">볼 수 있는 과제가 없어요.</p>}</>;
}
function AdvancedPanel({ id, name }: P) {
  const [c, set] = useCfg(id), { openBots } = useBx(), own = useRoster(s => s.bots.find(b => b.id === id)), [kill, setKill] = useState<'reset' | 'bot' | 'talk' | null>(null);
  const save = () => { const a = document.createElement('a'), data = { name, title: own?.title, purpose: own?.purpose, look: own?.look, config: c, skills: getRoster().skills.filter(s => c.skills?.includes(s.id)) }; a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = name.replace(/[^\p{L}\p{N}._-]+/gu, '_') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  return <><div className="set-adv"><span><b>답 길이</b><small>짧게는 두 문장 안, 자세히는 근거와 과정까지</small></span><Seg label="답 길이" value={c.length ?? 'normal'} onPick={v => set({ length: v === 'normal' ? undefined : v as 'short' | 'long' })} items={[['short', '짧게'], ['normal', '보통'], ['long', '자세히']]} /></div>
    <div className="set-adv"><span><b>찾아보는 횟수</b><small>적을수록 빠르고, 많을수록 여러 기록을 이어서 봐요</small></span><Seg label="찾아보는 횟수" value={String(c.turns ?? 6)} onPick={v => set({ turns: v === '6' ? undefined : Number(v) as 3 | 8 })} items={[['3', '3번'], ['6', '6번'], ['8', '8번']]} /></div>
    <div className="set-adv"><span><b>설정 내려받기</b><small>이름, 설명, 설정, 맡긴 내 스킬을 JSON 파일로</small></span><button className="btn sm" onClick={save}>내려받기</button></div>
    <div className="set-adv"><span><b>대화 비우기</b><small>이 Bot의 방에서 나눈 말을 지워요. 반영된 기록은 그대로예요</small></span><button className="btn sm" onClick={() => setKill('talk')}>비우기</button></div>
    <div className="set-adv"><span><b>설정 되돌리기</b><small>색, 지침, 스킬, 볼 영역, 도구, 과제를 처음으로. 메모리와 파일은 남아요</small></span><button className="btn sm" onClick={() => setKill('reset')}>되돌리기</button></div>
    {own && <div className="set-adv"><span><b>Bot 삭제</b><small>대화, 스레드, 메모리, 파일, 정기 작업이 함께 지워져요</small></span><button className="btn sm danger" onClick={() => setKill('bot')}>삭제</button></div>}
    {kill === 'reset' && <ConfirmDialog title="설정 되돌리기" body="이 Bot의 설정을 처음으로 되돌려요. 이름, 설명, 모습, 메모리, 파일, 정기 작업은 남아요." ok="되돌리기" onClose={() => setKill(null)} onOk={() => roster.resetConfig(id)} />}
    {kill === 'talk' && <ConfirmDialog title="대화 비우기" body={name + '의 방에서 나눈 말을 지워요. 되돌릴 수 없어요.'} ok="비우기" onClose={() => setKill(null)} onOk={() => { botApi.clearRoom(id).catch(() => {}); }} />}
    {kill === 'bot' && <ConfirmDialog title={name + ' 삭제'} body="이 Bot과 나눈 대화, 스레드, 메모리, 파일, 정기 작업이 지워지고 단체방에서도 빠져요. 연구실의 기록은 그대로예요." ok="삭제" onClose={() => setKill(null)} onOk={() => { roster.removeBot(id); flushRoster(); openBots({ page: 'list' }); }} />}</>;
}
function NotifyPanel({ id }: P) {
  const pref = useRoster(s => s.prefs[id]) ?? {};
  return <><p className="set-lede">대화를 보고 있지 않을 때 이 Bot의 답을 어떻게 알릴지 정해요.</p><Choice label="내 알림" value={pref.mute ? 'none' : pref.alert ? 'alert' : 'all'} onPick={v => roster.setPref(id, { mute: v === 'none', alert: v === 'alert' })} items={[
    { v: 'all', t: '모든 답', d: '답이 올 때마다 읽지 않은 수를 올려요.' }, { v: 'alert', t: '볼 일이 있을 때만', d: '확인 · 승인 · 주문처럼 누를 카드가 있을 때만 알려요.' }, { v: 'none', t: '없음', d: '알리지 않아요.' }]} /></>;
}

export const PANELS: Record<PanelId, { label: string; View: ComponentType<P>; needsData?: boolean; custom?: boolean }> = {
  backup: { label: '답하지 못할 때', View: BackupPanel }, tint: { label: '채팅 색상', View: TintPanel }, instructions: { label: '지침', View: InstructionsPanel }, memory: { label: '메모리', View: MemoryPanel, needsData: true }, skills: { label: '스킬', View: SkillsPanel },
  files: { label: '파일', View: FilesPanel, needsData: true }, areas: { label: '볼 영역', View: AreasPanel }, routines: { label: '정기 작업', View: RoutinesPanel, needsData: true }, usage: { label: '사용량', View: UsagePanel, needsData: true }, tools: { label: '도구', View: ToolsPanel },
  publish: { label: 'Bot 게시', View: PublishPanel, needsData: true, custom: true }, mode: { label: '바꾸는 일', View: ModePanel }, projects: { label: '과제', View: ProjectsPanel }, advanced: { label: '고급', View: AdvancedPanel }, notify: { label: '내 알림', View: NotifyPanel }
};
