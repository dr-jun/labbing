// Bot 설정(0.18.0). 고치는 즉시 저장합니다. 줄을 누르면 그 항목의 화면으로 들어갑니다.
// 연구실의 Bot(개인 · 역할 · 대상)은 이름과 하는 일이 정해져 있어 고칠 수 없고, 나머지 설정은 사람마다 둡니다.
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { COLOR_HEX as HEX, COLOR_LABEL as LABEL, LIMITS, TOOL_GROUPS } from '../../shared/roster.mjs';
import { useBx, useContact } from './ctx';
import { ArrowLeft, ArrowLeftRight, Bell, BookMarked, Blocks, CalendarClock, ChevronRight, Cpu, FileText, Folder, FolderKanban, Gauge, Palette, Puzzle, ShieldCheck, SlidersHorizontal, Table2, Upload, type Icon } from './icons';
import { LookEditor } from './LookEditor';
import { PANELS, type PanelId } from './Panels';
import { botApi, botImage, firstLook, flushRoster, lookOf, roster, useLook, useOfficialArt, useRoster } from './store';
import type { BotData, Look } from './types';

const COLOR_HEX = HEX as Record<string, string>, COLOR_LABEL = LABEL as Record<string, string>;
export const sizeLabel = (n: number) => n < 1000 ? n + ' B' : n < 1000000 ? (n / 1000).toFixed(n < 10000 ? 1 : 0) + ' KB' : (n / 1000000).toFixed(1) + ' MB';

function Row({ icon: I, label, value, onClick }: { icon: Icon; label: string; value?: ReactNode; onClick: () => void }) {
  return <button type="button" className="set-row" onClick={onClick}><I /><span>{label}</span><em>{value}</em><ChevronRight className="set-go" /></button>;
}

export function Settings({ id, panel, model }: { id: string; panel?: string; model: string }) {
  const r = useRoster(), { openBots, openRoom, itemOf } = useBx(), contact = useContact(id);
  const own = r.bots.find(b => b.id === id), item = itemOf.get(id), kind = item && ['aide', 'equip', 'server', 'room', 'stock'].includes(item.kind) ? item.kind : undefined;
  const cfg = r.config[id] ?? {}, pref = r.prefs[id] ?? {}, look = useLook(id, kind), art = useOfficialArt(id, kind);
  const [data, setData] = useState<BotData | null>(null), [err, setErr] = useState('');
  const first = useRef<Look>(lookOf(id, kind)), known = !!contact && contact.kind !== 'channel';
  useEffect(() => { let on = true; setErr(''); if (known) flushRoster().then(() => botApi.data(id)).then(d => { if (on) setData(d); }, (e: Error) => { if (on) setErr(e.message); }); return () => { on = false; }; }, [id, known, panel]);
  if (!known) return <section className="bx bots"><button className="btn ghost sm bot-back" onClick={() => openBots({ page: 'list' })}><ArrowLeft />Bot 목록</button><p className="set-empty">없는 Bot이에요. 지웠거나 다른 사람으로 들어와 보이지 않는 Bot이에요.</p></section>;
  const go = (p: PanelId) => openBots({ page: 'edit', id, panel: p }), name = contact.name;
  const onImage = async (blob: Blob | null) => {
    if (!blob) { await botApi.dropImage(id).catch(() => undefined); return; }
    await flushRoster();
    const { image } = await botApi.putImage(id, blob);
    roster.editBot(id, { look: { ...lookOf(id, kind), image } });
  };
  if (panel) {
    const P = PANELS[panel as PanelId];
    return (
      <section className="bx bots bset">
        <button className="btn ghost sm bot-back" onClick={() => openBots({ page: 'edit', id })}><ArrowLeft />{name}</button>
        {!P || (P.custom && !own) ? <p className="set-empty">없는 설정이에요.</p> : <><h1 className="set-title">{P.label}</h1>{err ? <div className="bx-note bad">{err}</div> : P.needsData && !data ? <div className="bx-skel" /> : <P.View id={id} name={name} data={data} setData={setData} />}</>}
      </section>
    );
  }
  const skillN = cfg.skills?.length ?? 0, routineN = data?.routines.filter(x => x.on).length ?? 0, offN = cfg.off?.length ?? 0, wait = (v: string) => data ? v : err ? '불러오지 못함' : '…';
  return (
    <section className="bx bots bset">
      <div className="between"><button className="btn ghost sm bot-back" onClick={() => openBots({ page: 'list' })}><ArrowLeft />Bot 목록</button><button className="btn sm" onClick={() => { openRoom(id); flushRoster(); }}>대화 열기</button></div>
      <LookEditor look={look} name={name} initial={own ? first.current : firstLook(id, kind)} src={botImage(id, look.image)} art={art} onChange={l => roster.editBot(id, { look: l })} onImage={onImage} />
      {r.error && <div className="bx-note bad">{r.error}</div>}
      <Text label="이름" value={name} max={LIMITS.name} disabled={!own} required onChange={v => roster.editBot(id, { name: v })} />
      {own && <Text label="직함" value={own.title ?? ''} max={LIMITS.title} placeholder="예: 통계 검토" onChange={v => roster.editBot(id, { title: v || undefined })} />}
      <Text label="설명" value={own ? own.purpose : contact.about} max={LIMITS.purpose} rows={own ? 4 : 2} disabled={!own} placeholder="이 Bot이 무엇을 도와야 하는지 적어 주세요." onChange={v => roster.editBot(id, { purpose: v })} />
      {!own && <p className="set-note">연구실 Bot의 이름과 하는 일은 정해져 있어요. 점검 · 출처 · 재고처럼 계산으로 나오는 답은 그대로이고, 아래의 지침 · 스킬 · 메모리는 생성 모델이 풀어서 답할 때 쓰여요.</p>}

      <h2>두뇌</h2>
      <div className="set-group"><Row icon={Cpu} label="모델" value={model} onClick={() => window.dispatchEvent(new Event('labbing:settings'))} /><Row icon={ArrowLeftRight} label="답하지 못할 때" value={cfg.backup === 'ask' ? '먼저 묻기' : '계산으로 대신'} onClick={() => go('backup')} /></div>
      <div className="set-group"><Row icon={Palette} label="채팅 색상" value={<>{cfg.tint ? COLOR_LABEL[cfg.tint] : '없음'}<i className={'set-dot' + (cfg.tint ? '' : ' none')} style={cfg.tint ? { background: COLOR_HEX[cfg.tint] } : undefined} /></>} onClick={() => go('tint')} /></div>

      <h2>아는 것</h2>
      <div className="set-group">
        <Row icon={FileText} label="지침" value={cfg.instructions ? cfg.instructions.length + '자' : ''} onClick={() => go('instructions')} />
        <Row icon={BookMarked} label="메모리" value={wait((data?.memory.length ?? 0) + '개 저장됨')} onClick={() => go('memory')} />
        <Row icon={Puzzle} label="스킬" value={skillN + '개 맡김'} onClick={() => go('skills')} />
        <Row icon={Folder} label="파일" value={wait(data?.files.length ? sizeLabel(data.files.reduce((n, f) => n + f.size, 0)) : '없음')} onClick={() => go('files')} />
        <Row icon={Table2} label="볼 영역" value={cfg.areas ? cfg.areas.length + '개' : '모든 영역'} onClick={() => go('areas')} />
      </div>

      <h2>하는 일</h2>
      <div className="set-group">
        <Row icon={CalendarClock} label="정기 작업" value={wait(routineN + '개 켜짐')} onClick={() => go('routines')} />
        <Row icon={Gauge} label="사용량" value={wait('대화 ' + (data?.usage ?? []).reduce((n, d) => n + d.n, 0) + '번')} onClick={() => go('usage')} />
        <Row icon={Blocks} label="도구" value={offN ? (TOOL_GROUPS.length - offN) + '개 켜짐' : '모두 켜짐'} onClick={() => go('tools')} />
        {own && <Row icon={Upload} label="Bot 게시" value={wait(data?.published ? '연구실에 게시됨' : '')} onClick={() => go('publish')} />}
      </div>

      <h2>규칙</h2>
      <div className="set-group">
        <Row icon={ShieldCheck} label="바꾸는 일" value={{ act: '바로 반영', ask: '먼저 묻기', read: '보기만' }[cfg.mode ?? 'act']} onClick={() => go('mode')} />
        <Row icon={FolderKanban} label="과제" value={cfg.projects ? cfg.projects.length + '개' : '모든 과제'} onClick={() => go('projects')} />
        <Row icon={SlidersHorizontal} label="고급" onClick={() => go('advanced')} />
      </div>
      <div className="set-group set-gap"><Row icon={Bell} label="내 알림" value={pref.mute ? '없음' : pref.alert ? '볼 일이 있을 때만' : '모든 답'} onClick={() => go('notify')} /></div>
      <p className="set-note">이 설정은 나에게만 적용돼요. 어떤 설정이든 내 권한을 넘지 못해요.</p>
    </section>
  );
}

// 고치는 즉시 저장하는 글칸. 이름처럼 비울 수 없는 칸은 비운 채 떠나면 앞의 값으로 돌아갑니다.
function Text({ label, value, max, rows, disabled, required, placeholder, onChange }: { label: string; value: string; max: number; rows?: number; disabled?: boolean; required?: boolean; placeholder?: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(value), key = 'set-' + label;
  useEffect(() => { setV(value); }, [value]);
  const put = (x: string) => { setV(x); if (!required || x.trim()) onChange(x); };
  const props = { id: key, value: v, maxLength: max, disabled, placeholder, onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => put(e.target.value), onBlur: () => { if (required && !v.trim()) setV(value); } };
  return <div className="field"><label htmlFor={key}>{label}</label>{rows ? <textarea className="textarea" rows={rows} {...props} /> : <input className="input" {...props} />}</div>;
}
