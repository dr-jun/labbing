// 본문의 Bot 화면(0.18.0): 추천 목록 · 새로 만들기 · 설정. 만든 Bot은 만든 사람의 권한 안에서만 봅니다.
import './bots.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { autoColor as auto0, COLOR_HEX as HEX, COLOR_LABEL as LABEL, COLORS, FACES, LIMITS } from '../../shared/roster.mjs';
import { useBx } from './ctx';
import { Face } from './Face';
import { GlassBot } from './GlassBot';
import { ArrowLeft, Plus, Search } from './icons';
import { LookEditor, SHAPE_LABEL } from './LookEditor';
import { Settings } from './Settings';
import { botApi, flushRoster, roster, useRoster } from './store';
import { DAYS, ZONE } from './Panels';
import { BOT_TEMPLATES, TEMPLATE_CATEGORIES, type BotTemplate, type Repeat } from './templates';
import type { BotPage, Look } from './types';

const COLOR_HEX = HEX as Record<string, string>, COLOR_LABEL = LABEL as Record<string, string>, autoColor = auto0 as (n: string) => string;

export default function BotsView({ page, model }: { page: BotPage; model: string }) {
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  if (page.page === 'new') return <Create model={model} />;
  if (page.page === 'edit') return <Settings key={page.id} id={page.id} panel={page.panel} model={model} />;
  return <Catalog />;
}

// 방을 바로 열고 저장은 뒤에서 합니다(말을 보낼 때는 저장이 끝나기를 기다립니다: Dock의 sendIn).
function useOpenChat() { const { openRoom } = useBx(); return (id: string) => { openRoom(id); flushRoster(); }; }

// 정해진 때에 저절로 할 일을 새 Bot에 함께 저장합니다(서버가 그 Bot을 먼저 알아야 합니다).
const repeatOn = (bot: string, r: Repeat) => flushRoster().then(() => botApi.send(bot, 'POST', 'routines', { ...r, tz: ZONE, on: true }));

// ── 목록 ──
type Tab = 'all' | 'mine' | 'lab' | 'people' | 'things' | 'pick';
const THING_LABEL: [string, string][] = [['equip', '장비 Bot'], ['server', '서버 Bot'], ['room', '시설 Bot'], ['stock', '시약 Bot']];
function Catalog() {
  const r = useRoster(), { items, openBots } = useBx(), openChat = useOpenChat();
  const [q, setQ] = useState(''), [tab, setTab] = useState<Tab>('all');
  const words = q.trim().toLowerCase(), hit = (...t: (string | undefined)[]) => !words || t.join(' ').toLowerCase().includes(words);
  const mine = items.filter(x => x.kind === 'custom' && hit(x.name, x.sub)), lab = items.filter(x => (x.kind === 'role' || x.kind === 'me') && hit(x.name, x.sub)), picks = BOT_TEMPLATES.filter(t => hit(t.name, t.line, t.purpose));
  // 0.20.0: 구성원마다 있는 개인 Bot과 장비 · 서버 · 시설 · 시약 Bot도 여기서 찾습니다.
  const people = items.filter(x => x.kind === 'aide' && hit(x.name, x.sub)), things = items.filter(x => ['equip', 'server', 'room', 'stock'].includes(x.kind) && hit(x.name, x.sub));
  const shared = r.published.filter(x => hit(x.name, x.title, x.purpose, x.byName)), show = (t: Tab) => tab === 'all' || tab === t;
  const owned = (t: BotTemplate) => r.bots.find(b => b.name === t.name && b.purpose === t.purpose);
  const add = (t: BotTemplate) => { const id = roster.addBot({ name: t.name, title: t.line, purpose: t.purpose, look: t.look, config: t.config }); if (!id) return; openChat(id); if (t.routine) repeatOn(id, t.routine).catch(() => {}); };
  const action = (t: BotTemplate) => { const own = owned(t); return own ? <button className="btn sm" onClick={() => openChat(own.id)}>대화 열기</button> : <button className="btn sm" aria-label={t.name + ' 추가'} onClick={() => add(t)}><Plus />추가</button>; };
  const none = (!show('mine') || !mine.length) && (!show('lab') || !lab.length) && (!show('pick') || !picks.length) && (!show('people') || !people.length) && (tab !== 'things' && !words || !things.length);
  return (
    <section className="bx bots">
      <header className="bots-head">
        <div><h1>Bot</h1><p>맡은 일과 모습을 정해 바로 쓰는 Bot이에요. 어느 Bot이든 내가 볼 수 있는 기록만 보고, 바꾸는 일은 카드로 물어봐요.</p></div>
        <button className="btn primary" onClick={() => openBots({ page: 'new' })}><Plus />새 Bot</button>
      </header>
      <div className="bots-tools">
        <label className="rooms-find"><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="찾기" aria-label="Bot 찾기" /></label>
        <div className="bots-tabs" role="tablist">{([['all', '전체'], ['mine', '내 Bot'], ['lab', '연구실 Bot'], ['people', '구성원'], ['things', '장비 · 시설'], ['pick', '추천']] as [Tab, string][]).map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}</div>
      </div>
      {r.error && <div className="bx-note bad">{r.error}</div>}
      {show('mine') && (mine.length > 0 || tab === 'mine') && <section className="bots-sec"><h2>내 Bot<em>{mine.length}</em></h2>
        {mine.length ? <ul className="bots-grid">{mine.map(b => <li key={b.id} className="bots-row"><Face item={b} size={48} /><button className="bots-txt" onClick={() => openBots({ page: 'edit', id: b.id })} title="Bot 설정"><b>{b.name}</b><span className="truncate">{b.sub || '설명이 아직 없어요'}</span></button><button className="btn sm" onClick={() => openChat(b.id)}>대화 열기</button></li>)}</ul> : <p className="rooms-none">아직 만든 Bot이 없어요.</p>}</section>}
      {show('pick') && shared.length > 0 && <section className="bots-sec"><h2>연구실에 게시된 Bot<em>{shared.length}</em></h2>
        <ul className="bots-grid">{shared.map(x => { const have = r.bots.find(b => b.name === x.name && b.purpose === x.purpose); return <li key={x.id} className="bots-row"><GlassBot look={x.look} size={48} title={x.name} /><span className="bots-txt"><b>{x.name}</b><span className="truncate">{x.byName} · {x.title || x.purpose}</span></span>{x.mine ? <button className="btn sm" onClick={() => openBots({ page: 'edit', id: x.bot, panel: 'publish' })}>게시 관리</button> : have ? <button className="btn sm" onClick={() => openChat(have.id)}>대화 열기</button> : <button className="btn sm" aria-label={x.name + ' 추가'} onClick={() => { const id = roster.addBot({ name: x.name, title: x.title, purpose: x.purpose, look: x.look, config: x.instructions ? { instructions: x.instructions } : undefined }); if (id) openChat(id); }}><Plus />추가</button>}</li>; })}</ul></section>}
      {show('pick') && !words && <section className="bots-sec"><h2>추천</h2>
        <div className="bots-cards">{picks.filter(t => t.featured).slice(0, 4).map(t => <article key={t.id} className="bots-card"><div className="between"><GlassBot look={t.look} size={64} title={t.name} />{action(t)}</div><b>{t.name}</b><p className="clamp-2">{t.purpose}</p></article>)}</div></section>}
      {show('pick') && TEMPLATE_CATEGORIES.map(cat => { const list = picks.filter(t => t.category === cat); return list.length > 0 && <section key={cat} className="bots-sec"><h2>{cat}</h2><ul className="bots-grid">{list.map(t => <li key={t.id} className="bots-row"><GlassBot look={t.look} size={48} title={t.name} /><span className="bots-txt"><b>{t.name}</b><span className="truncate">{t.line}</span></span>{action(t)}</li>)}</ul></section>; })}
      {show('lab') && lab.length > 0 && <section className="bots-sec"><h2>연구실 Bot<em>{lab.length}</em></h2>
        <ul className="bots-grid">{lab.map(a => <li key={a.id} className="bots-row"><Face item={a} size={48} /><button className="bots-txt" onClick={() => openBots({ page: 'edit', id: a.id })} title="Bot 설정"><b>{a.name}</b><span className="truncate">{a.sub}</span></button><button className="btn sm" onClick={() => openChat(a.id)}>대화 열기</button></li>)}</ul></section>}
      {show('people') && people.length > 0 && <section className="bots-sec" data-sec="people"><h2>구성원 개인 Bot<em>{people.length}</em></h2>
        <p className="bots-lede">구성원마다 하나씩 있어요. 그 사람의 기록에서 답하고, 말을 전해 줘요. 본인이 답하는 것은 아니에요.</p>
        <ul className="bots-grid">{people.map(a => <li key={a.id} className="bots-row"><Face item={a} size={48} /><button className="bots-txt" onClick={() => openChat(a.id)} title="대화 열기"><b>{a.name}</b><span className="truncate">{a.sub || '구성원'}</span></button><button className="btn sm" onClick={() => openChat(a.id)}>대화 열기</button></li>)}</ul></section>}
      {(tab === 'things' || (tab === 'all' && !!words)) && THING_LABEL.map(([k, label]) => { const list = things.filter(x => x.kind === k); return list.length > 0 && <section key={k} className="bots-sec"><h2>{label}<em>{list.length}</em></h2>
        <ul className="bots-grid">{list.map(a => <li key={a.id} className="bots-row"><Face item={a} size={48} /><button className="bots-txt" onClick={() => openChat(a.id)} title="대화 열기"><b>{a.name}</b><span className="truncate">{a.sub}</span></button><button className="btn sm" onClick={() => openChat(a.id)}>대화 열기</button></li>)}</ul></section>; })}
      {tab === 'all' && !words && things.length > 0 && <p className="bots-lede"><button type="button" className="link-btn" onClick={() => setTab('things')}>장비 · 서버 · 시설 · 시약 Bot {things.length}개 보기</button></p>}
      {none && tab !== 'mine' && <p className="set-empty">찾는 Bot이 없어요. 다른 말로 찾거나 새 Bot을 만들어 보세요.</p>}
    </section>
  );
}

// ── 만들기 ──
function Create({ model }: { model: string }) {
  const { openBots } = useBx(), openChat = useOpenChat(), error = useRoster(s => s.error);
  const [first] = useState<Look>({ ...(FACES as Look[])[7], color: 'violet' }), [look, setLook] = useState<Look>(first);
  const [name, setName] = useState('새 Bot'), [purpose, setPurpose] = useState(''), [config, setConfig] = useState<BotTemplate['config']>(), [rep, setRep] = useState<Repeat | null>(null);
  const [pickedId, setPickedId] = useState('');
  // 올릴 그림은 Bot이 만들어진 뒤에 보내므로 그때까지 화면에만 들고 있습니다.
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (matchMedia('(min-width: 760px)').matches) { nameRef.current?.focus({ preventScroll: true }); nameRef.current?.select(); } }, []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const ready = !!name.trim() && !busy && (!rep || (!!rep.prompt.trim() && rep.days.length > 0)), picks = useMemo(() => BOT_TEMPLATES.filter(t => t.featured), []);
  const rename = (v: string) => { setName(v); if (look.auto) setLook({ ...look, color: autoColor(v) }); };
  const use = (t: BotTemplate) => { setPickedId(t.id); setLook(t.look); setName(t.name); setPurpose(t.purpose); setConfig(t.config); setRep(t.routine || null); setPhoto(null); };
  const submit = async () => {
    if (!ready) return;
    const made = roster.addBot({ name: name.trim(), purpose: purpose.trim(), look, config });
    if (!made) return;
    setBusy(true);
    try { await flushRoster(); if (rep) await repeatOn(made, { ...rep, name: rep.name || name.trim().slice(0, LIMITS.name) }); if (photo) { const { image } = await botApi.putImage(made, photo.blob); roster.editBot(made, { look: { ...look, image } }); } } catch (e) { setErr((e as Error).message); }
    setBusy(false);
    openBots({ page: 'list' }); openChat(made);
  };
  const faceOn = (FACES as Look[]).findIndex(f => f.shape === look.shape);
  return (
    <section className="bx bots bot-edit">
      <button className="btn ghost sm bot-back" onClick={() => openBots({ page: 'list' })}><ArrowLeft />Bot 목록</button>
      <section className="bots-sec bot-picks">
        <h2>이런 일을 맡길 수 있어요</h2>
        <div className="bot-pick-grid">{picks.map(t => <button key={t.id} type="button" className={'bot-pick' + (pickedId === t.id ? ' on' : '')} aria-pressed={pickedId === t.id} onClick={() => use(t)}><GlassBot still look={t.look} size={46} title={t.name} /><span><b>{t.name}</b><span>{t.line}</span></span></button>)}</div>
        {pickedId && (
          <div className="bot-ready">
            <div className="bot-ready-txt"><b>‘{name}’ 설정을 채웠어요</b><small>바로 만들거나 아래에서 모습 · 요일 · 시각을 바꿀 수 있어요.</small></div>
            <button type="button" className="btn primary bot-go bot-go-quick" disabled={!ready} onClick={submit}>{busy ? '만드는 중…' : 'Bot 만들기'}</button>
          </div>
        )}
      </section>
      <form className="bot-form" onSubmit={e => { e.preventDefault(); submit(); }}>
        <LookEditor size={112} mood="happy" look={look} name={name} initial={first} src={photo?.url} onChange={setLook} onImage={blob => { setPhoto(blob ? { blob, url: URL.createObjectURL(blob) } : null); }} />
        <div className="bot-colors" role="radiogroup" aria-label="색">{(COLORS as string[]).map(k => <button key={k} type="button" role="radio" aria-checked={!look.auto && look.color === k} aria-label={COLOR_LABEL[k]} title={COLOR_LABEL[k]} className={!look.auto && look.color === k ? 'on' : ''} onClick={() => { setPhoto(null); setLook({ ...look, color: k, auto: undefined }); }}><i style={{ background: COLOR_HEX[k] }} /></button>)}</div>
        <div className="bot-faces" role="radiogroup" aria-label="모양">{(FACES as Look[]).map((f, i) => <button key={f.shape} type="button" role="radio" aria-checked={faceOn === i} aria-label={SHAPE_LABEL[f.shape]} title={SHAPE_LABEL[f.shape]} className={faceOn === i ? 'on' : ''} onClick={() => { setPhoto(null); setLook({ ...look, ...f }); }}><GlassBot still look={{ ...look, ...f, ...(faceOn === i ? { eyes: look.eyes } : {}) }} size={32} title={SHAPE_LABEL[f.shape]} /></button>)}</div>
        <div className="field"><label htmlFor="bot-name">이름<span className="bot-req"> *</span></label><input id="bot-name" ref={nameRef} className="input" value={name} maxLength={LIMITS.name} onChange={e => rename(e.target.value)} /></div>
        <div className="field"><label htmlFor="bot-purpose">이 Bot이 무엇을 도와야 하나요?</label><textarea id="bot-purpose" className="textarea" rows={5} value={purpose} maxLength={LIMITS.purpose} placeholder="랩미팅 정리, 프로토콜 검토, 재고 챙기기처럼 맡길 일과 말투를 적어 주세요." onChange={e => setPurpose(e.target.value)} /></div>
        <div className={'bot-rep' + (rep ? ' on' : '')}>
          <div className="bot-rep-head"><button type="button" role="switch" aria-checked={!!rep} aria-labelledby="bot-rep-t" className={'set-switch' + (rep ? ' on' : '')} onClick={() => setRep(rep ? null : { name: '', prompt: '', time: '09:00', days: [1] })}><i /></button><span><b id="bot-rep-t">정해진 때에 저절로 하기</b><small>매주 · 매일 되풀이하는 일을 맡겨요. 답은 이 Bot의 대화에 남아요.</small></span></div>
          {rep && <>
            <div className="field"><label htmlFor="bot-rep-p">저절로 할 일</label><textarea id="bot-rep-p" className="textarea" rows={2} value={rep.prompt} maxLength={LIMITS.routineText} placeholder="예: 이번 주 마감과 부족한 시약을 정리해 줘" onChange={e => setRep({ ...rep, prompt: e.target.value })} /></div>
            <div className="set-when"><div className="field"><label>요일</label><div className="set-days">{DAYS.map((d, i) => <button key={d} type="button" aria-pressed={rep.days.includes(i)} className={rep.days.includes(i) ? 'on' : ''} onClick={() => setRep({ ...rep, days: rep.days.includes(i) ? rep.days.filter(x => x !== i) : [...rep.days, i].sort() })}>{d}</button>)}</div></div><div className="field"><label htmlFor="bot-rep-h">시각</label><input id="bot-rep-h" type="time" className="input" value={rep.time} onChange={e => setRep({ ...rep, time: e.target.value })} /></div></div>
            <p className="set-note">Labbing이 열려 있을 때 하고, 닫혀 있던 사이에 지난 것은 다음에 열 때 해요.</p>
          </>}
        </div>
        <div className="bot-model"><span>모델</span><b>{model} · 보통</b></div>
        <p className="set-note">이 Bot은 새 권한을 얻지 않아요. 내가 볼 수 있는 기록만 보고, 바꾸는 일은 카드를 눌러야 반영돼요.</p>
        {(error || err) && <div className="bx-note bad">{error || err}</div>}
        <button className="btn primary bot-go" disabled={!ready}>{busy ? '만드는 중' : 'Bot 만들기'}</button>
      </form>
    </section>
  );
}
