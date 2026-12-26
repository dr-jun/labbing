// 누가 무엇을 보는가(0.14.0). 두 화면이 있습니다.
// ① 들어갈 때: 누구로 볼지 고르기. 같은 연구실도 사람마다 보이는 것이 다릅니다.
// ② 권한(책임자만): 직군 × 영역 표를 한눈에 보고 칸을 눌러 바꿉니다. 사람을 고르면 그 사람에게만 준 예외를 봅니다.
import { useState } from 'react';
import { CATEGORIES, GROUPS } from '../shared/schema.mjs';
import { ROLES, LEAD, LEVEL_LABEL } from '../shared/access.mjs';
import { ownFace, spriteSrc } from './sprites';
import type { Act } from './views';
import type { Level, Persona, Workspace } from './types';

type Cat = { id: string; group: string; label: string };
const CATS = CATEGORIES as unknown as Cat[], GS = GROUPS as { id: string; label: string }[];
const ROLE_LIST = ROLES as string[], LABEL = LEVEL_LABEL as Record<Level, string>;
const NEXT: Record<Level, Level> = { none: 'view', view: 'edit', edit: 'none' };
// 칸의 표지입니다: 채운 점은 바꿀 수 있음, 빈 점은 볼 수 있음, 줄은 안 보임.
const Mark = ({ level }: { level: Level }) => <i className={'lv ' + level} aria-hidden="true" />;
const Face = ({ p, size = 56 }: { p: { avatar: string }; size?: number }) => <span className="token is-person" style={{ width: size, height: size }}><img className={ownFace(p.avatar)} src={spriteSrc(p.avatar)} alt="" width={size} height={size} /></span>;
// 그 사람으로 보면 어떤지 한 줄로(0.23.0: 안 보이는 영역의 수는 적지 않습니다. 맡은 일에 맞는 것을 본다고만 말합니다)
const sees = (p: Persona) => p.edits === CATS.length ? '모든 기록을 보고 바꿔요' : '맡은 일에 맞는 기록을 봐요';

// ① 누구로 볼지 고르기
export function PersonaPick({ lab, personas, onPick, onLogout, user, onBlank, blank, onIntro }: { onIntro?: () => void; lab: string; personas: Persona[]; onPick: (id: string) => void; onLogout: () => void; user: string; onBlank: () => void; blank?: { name: string; open: () => void } }) {
  const [more, setMore] = useState(false), [busy, setBusy] = useState('');
  const first = personas.filter(p => p.featured), rest = personas.filter(p => !p.featured);
  const pick = (id: string) => { setBusy(id); onPick(id); };
  return (
    <main className="pick">
      <div className="brand big">Labbing</div>
      <h1>누구로 볼까요?</h1>
      <p className="sub">같은 연구실도 사람마다 보이는 것이 달라요. 책임자는 모든 것을, 인턴은 허가된 것만 봐요.</p>
      <div className="pick-grid">
        {first.map(p => (
          <button key={p.id} className="pick-card" onClick={() => pick(p.id)} disabled={!!busy}>
            <Face p={p} />
            <span className="lbl"><b>{p.name}</b><small>{p.role || p.class}</small></span>
            <span className="see">{busy === p.id ? '들어가는 중이에요' : sees(p)}</span>
          </button>
        ))}
        {!more && <button className="pick-card is-more" onClick={() => setMore(true)} disabled={!!busy}><span className="lbl"><b>다른 사람</b><small>{rest.length}명 더 있어요</small></span></button>}
      </div>
      {more
        && <div className="pick-rest">{rest.map(p => <button key={p.id} className="chipbtn" onClick={() => pick(p.id)} disabled={!!busy} title={sees(p)}><Face p={p} size={22} />{p.name}<small>{p.class}</small></button>)}</div>}
      <div className="pick-or bx">
        <div><b>우리 연구실로 해 보고 싶다면</b><span>빈 연구실에서 시작해요. 사람 · 방 · 장비 · 시약부터 첫 실험까지 열 단계를 하나씩 안내해요.</span></div>
        <span className="inline">{blank && <button className="btn" onClick={blank.open}><span>{blank.name}</span> 이어서 하기</button>}<button className={'btn' + (blank ? ' ghost' : ' primary')} onClick={onBlank}>{blank ? '새로 만들기' : '우리 랩 만들기'}</button></span>
      </div>
      <p className="fine center">{lab} · 체험용이라 누구로든 들어가 볼 수 있어요.{user ? <> <button className="link" onClick={onLogout}>{user} · 로그아웃</button></> : ' 바꾼 내용은 하루 뒤 지워져요.'}{onIntro && <> <button className="link" onClick={onIntro}>인트로 다시 보기</button></>}</p>
    </main>
  );
}

// 지금 누구로 보는 중인지는 0.17.0부터 위쪽 바의 사람 칩(src/Shell.tsx의 PersonChip)이 보여 줍니다(예전의 '○○로 보는 중 · 바꾸기' 띠).

// ② 권한 화면(책임자만)
export function Access({ w, act }: { w: Workspace; act: Act }) {
  const perm = w.perm, [who, setWho] = useState(''), [busy, setBusy] = useState(false);
  if (!perm) return <section className="access"><h1>권한</h1><p className="sub">책임자로 들어가면 볼 수 있어요.</p></section>;
  const person = who ? w.personas.find(p => p.id === who) : undefined, mine = who ? perm.people[who] : undefined;
  const run = async (type: string, payload: Record<string, unknown>) => { if (busy) return; setBusy(true); try { await act(type, payload); } finally { setBusy(false); } };
  const changed = (role: string, area: string) => perm.roles[role][area] !== perm.defaults[role][area];
  const cols = person ? 2 : ROLE_LIST.length;
  return (
    <section className={'access' + (busy ? ' is-busy' : '')}>
      <header className="access-head">
        <div><h1>누가 무엇을 보는가</h1><p className="legend"><span><Mark level="edit" />{LABEL.edit}</span><span><Mark level="view" />{LABEL.view}</span><span><Mark level="none" />{LABEL.none}</span><span className="hint">칸을 누르면 바뀌어요</span></p></div>
        <label className="who">사람마다 조정
          <select value={who} onChange={e => setWho(e.target.value)} aria-label="사람 고르기">
            <option value="">직군으로 보기</option>
            {ROLE_LIST.filter(r => r !== LEAD).map(r => <optgroup key={r} label={r}>{w.personas.filter(p => p.class === r).map(p => <option key={p.id} value={p.id}>{p.name}{p.exceptions ? ' · 예외 ' + p.exceptions : ''}</option>)}</optgroup>)}
          </select>
        </label>
      </header>
      <div className="perm-wrap card">
        <table className="perm">
          <thead>
            <tr>
              <th className="area-col">영역</th>
              {person ? <><th>{person.name} · 예외 {mine?.exceptions.length}건</th><th>직군 값({mine?.class})</th></> : ROLE_LIST.map(r => <th key={r}>{r}</th>)}
              <th className="draft-col">다듬는 중</th>
            </tr>
          </thead>
          <tbody>
            {GS.map(g => [
              <tr key={g.id} className="grp"><td colSpan={cols + 2}>{g.label}</td></tr>,
              ...CATS.filter(c => c.group === g.id).map(c => {
                const draft = perm.drafts.includes(c.id);
                return (
                  <tr key={c.id} className={draft ? 'is-draft' : ''}>
                    <th className="area-col">{c.label}</th>
                    {person && mine ? (() => {
                      const base = perm.roles[mine.class][c.id], ex = mine.exceptions.find(x => x.area === c.id), level = (ex?.level || base) as Level;
                      return <>
                        <td><button className={'cell ' + level + (ex ? ' is-ex' : '')} onClick={() => run('perm.person', { personId: person.id, area: c.id, level: NEXT[level] })} title={person.name + ' · ' + c.label + ' · ' + LABEL[level] + (ex ? ' (예외)' : '')} aria-label={person.name + ' ' + c.label + ' ' + LABEL[level]}><Mark level={level} /></button>{ex && <button className="link back" onClick={() => run('perm.person', { personId: person.id, area: c.id, level: null })}>직군 값으로</button>}</td>
                        <td><span className={'cell fixed ' + base} title={LABEL[base]}><Mark level={base} /></span></td>
                      </>;
                    })() : ROLE_LIST.map(r => { const level = perm.roles[r][c.id]; return (
                      <td key={r}>{r === LEAD
                        ? <span className="cell fixed edit" title="책임자는 늘 전부"><Mark level="edit" /></span>
                        : <button className={'cell ' + level + (changed(r, c.id) ? ' is-ex' : '')} onClick={() => run('perm.role', { role: r, area: c.id, level: NEXT[level] })} title={r + ' · ' + c.label + ' · ' + LABEL[level] + (changed(r, c.id) ? ' (기본값에서 바꿈)' : '')} aria-label={r + ' ' + c.label + ' ' + LABEL[level]}><Mark level={level} /></button>}</td>
                    ); })}
                    <td className="draft-col"><button className={'switch' + (draft ? ' on' : '')} role="switch" aria-checked={draft} aria-label={c.label + ' 다듬는 중'} onClick={() => run('perm.draft', { area: c.id, on: !draft })}><i /></button></td>
                  </tr>
                );
              })
            ])}
          </tbody>
        </table>
      </div>
      <p className="fine">다듬는 중을 켜면 그 영역을 바꿀 수 있는 사람에게만 보여요. 테두리가 진한 칸은 {person ? '이 사람에게만 준 예외' : '기본값에서 바꾼 칸'}이에요.</p>
    </section>
  );
}
