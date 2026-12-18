// 심화 가이드(2026-12-15): 초보자용 10미션 스토리 체험을 마쳤거나 더 깊은 기능을 직접 써 보고 싶은 연구자를 위한 실전 트랙입니다.
// - 권한 전환(연구인턴) · 실험노트 · 팀 소통 · 논문/PDF 비교 · 시약 보고서 · 빈 연구실 온보딩 6가지를 원하는 순서대로 해 봅니다.
// - 사람 전환 시 화면이 새로 그려져도 진행 상태가 유지되도록 sessionStorage에 보관합니다.
import { useEffect, useMemo, useState } from 'react';
import { nav } from './go';
import { Ic } from './icons';
import type { Tab } from './Shell';
import type { ChatMsg, Workspace } from './types';
import './advanced-guide.css';

const KEY = 'labbing.adv.v1';
type Saved = { on: boolean; fold: boolean; done: string[]; baseRelays: number };
const load = (): Saved | null => {
  try {
    const x = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return x && typeof x.on === 'boolean' && Array.isArray(x.done) ? x : null;
  } catch { return null; }
};
const save = (s: Saved) => { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장을 막아 둔 브라우저는 메모리 상태만 씁니다 */ } };

type StepId = 'access' | 'notebook' | 'relay' | 'paper' | 'usage' | 'blank';
type StepDef = { id: StepId; title: string; desc: string; tip: string };

const STEPS: StepDef[] = [
  { id: 'access', title: '권한 · 보안 시점 확인', desc: '연구인턴 시점으로 바꿔 논문 원고 · 정부과제 · 연구비가 자동으로 가려지는지 확인해요.', tip: '화면이 바뀌면 왼쪽 메뉴와 관계도에서 비공개 항목이 사라진 것을 볼 수 있어요.' },
  { id: 'notebook', title: '실험노트 확인 · AI 검수', desc: '연구원이 제출한 실험노트를 열어 초안 → 제출 → 확인 · 잠금 흐름과 AI 검수 결과를 봐요.', tip: '노트 한 장을 눌러 근거 링크와 검수 점수를 살펴보세요.' },
  { id: 'relay', title: '팀 소통 · 지시 기록 남기기', desc: '구성원 Bot에게 말을 전하고, 확인 · 답변이 시각과 함께 남는 기록을 확인해요.', tip: '말을 보낸 뒤 상대 시점으로 들어가 직접 확인 · 답장해 볼 수도 있어요.' },
  { id: 'paper', title: '논문 원문 · PDF 조건 비교', desc: '공개 논문(PMC)이나 내 PDF를 불러와 우리 연구실 실험 조건과 항목별로 대조해요.', tip: '대화창에 채워진 질문을 [보내기]로 보내거나 PDF 파일을 대화창에 끌어 놓아 보세요.' },
  { id: 'usage', title: '시약 월별 · 과제별 보고서', desc: '자주 쓰는 시약과 안 쓰는 시약, 유효기간 임박 품목을 표로 보고 인쇄해요.', tip: '기간과 과제를 바꿔 가며 랩매니저 · 교수용 보고서를 확인해 보세요.' },
  { id: 'blank', title: '빈 연구실에서 우리 랩 꾸미기', desc: '예시 데이터 대신 우리 연구실의 방 · 장비 · 시약을 10단계로 처음부터 만들어 봐요.', tip: '체험용 임시 공간이라 언제든 다시 예시 연구실로 돌아올 수 있어요.' }
];

const allMsgs = (w: Workspace): ChatMsg[] => [...(w.chat || []), ...Object.values(w.rooms || {}).flat()];

export function AdvancedGuide({ w, tab, reportOpen, enter, go, newBlank }: {
  w: Workspace; tab: Tab; reportOpen: boolean; enter: (id: string) => void; go: (t: Tab) => void; newBlank: () => void;
}) {
  const [st, setSt] = useState<Saved>(() => {
    const prev = load();
    if (prev) return prev;
    const auto = typeof location !== 'undefined' && new URLSearchParams(location.search).get('guide') === 'advanced';
    return { on: auto, fold: false, done: [], baseRelays: (w.relays || []).length };
  });
  const [picked, setPicked] = useState<StepId>('access');

  const put = (fn: (prev: Saved) => Saved) => setSt(prev => { const next = fn(prev); save(next); return next; });
  const mark = (id: StepId) => put(p => p.done.includes(id) ? p : { ...p, done: [...p.done, id] });

  useEffect(() => {
    const openAdv = () => put(p => ({ ...p, on: true, fold: false, baseRelays: p.on ? p.baseRelays : (w.relays || []).length }));
    const closeAdv = () => put(p => p.on ? { ...p, on: false } : p);
    window.addEventListener('labbing:advanced', openAdv);
    window.addEventListener('labbing:eval', closeAdv);
    return () => { window.removeEventListener('labbing:advanced', openAdv); window.removeEventListener('labbing:eval', closeAdv); };
  }, [w.relays?.length]);

  const intern = useMemo(() => w.personas.find(p => p.class === '연구인턴' || p.name === '신가은'), [w.personas]);
  const lead = useMemo(() => w.personas.find(p => p.class === '교수'), [w.personas]);
  const teammate = useMemo(() => w.personas.find(p => p.id !== w.persona.id && p.name === '최민재') || w.personas.find(p => p.id !== w.persona.id), [w.personas, w.persona.id]);
  const isIntern = w.persona.class === '연구인턴' || w.persona.name === '신가은';

  // 실제 화면 행동에 맞춰 완료 표시를 자동으로 채웁니다.
  useEffect(() => {
    if (!st.on) return;
    if (isIntern) mark('access');
    if (tab === 'notebook') mark('notebook');
    if (tab === 'log' || (w.relays || []).length > st.baseRelays) mark('relay');
    if (allMsgs(w).some(m => m.card?.kind === 'compare' || m.card?.kind === 'import')) mark('paper');
    if (reportOpen) mark('usage');
    if (w.setup) mark('blank');
  }, [st.on, isIntern, tab, w.relays?.length, st.baseRelays, w.chat?.length, w.rooms, reportOpen, w.setup]);

  if (!st.on) return null;
  const doneCount = st.done.length;
  const close = () => put(p => ({ ...p, on: false }));

  const runStep = (id: StepId) => {
    setPicked(id);
    if (matchMedia('(max-width: 759px)').matches) put(p => ({ ...p, fold: true }));
    switch (id) {
      case 'access':
        if (isIntern && lead) enter(lead.id);
        else if (intern) enter(intern.id);
        break;
      case 'notebook':
        nav.note(undefined, 'todo');
        break;
      case 'relay':
        if (teammate) nav.tell({ to: teammate.id, text: 'R-1181-2 비교 실험 일정 확인해 줘' });
        else go('log');
        break;
      case 'paper':
        window.dispatchEvent(new CustomEvent('labbing:ask', { detail: { room: 'bit', text: 'PMC13705079 논문이랑 우리 MC903 실험 조건 비교해 줘' } }));
        break;
      case 'usage':
        nav.usage({ months: 3 });
        break;
      case 'blank':
        mark('blank');
        newBlank();
        break;
    }
  };

  if (st.fold) {
    return (
      <div className="adv-pill" role="region" aria-label="심화 가이드">
        <button type="button" className="adv-pill-open" onClick={() => put(p => ({ ...p, fold: false }))}>
          <Ic name="compass" size={16} />
          <span>심화 가이드</span>
          <em>{doneCount} / {STEPS.length}</em>
        </button>
        <button type="button" className="adv-pill-x" aria-label="심화 가이드 닫기" onClick={close}>×</button>
      </div>
    );
  }

  const cur = STEPS.find(x => x.id === picked) || STEPS[0];
  return (
    <aside className="adv" role="region" aria-label="심화 가이드">
      <div className="adv-head">
        <div className="adv-title">
          <span className="adv-tag">심화 가이드</span>
          <b>전체 기능 직접 써 보기</b>
        </div>
        <div className="adv-head-r">
          <span className="adv-prog">{doneCount} / {STEPS.length}</span>
          <button type="button" className="adv-ic" aria-label="접기" title="접기" onClick={() => put(p => ({ ...p, fold: true }))}>–</button>
          <button type="button" className="adv-ic" aria-label="닫기" title="닫기" onClick={close}>×</button>
        </div>
      </div>
      <p className="adv-sub">초보자 미션 밖의 실전 기능 6가지예요. 궁금한 항목부터 골라 바로 해 보세요.</p>
      <ul className="adv-list">
        {STEPS.map((s, idx) => {
          const done = st.done.includes(s.id), active = cur.id === s.id;
          return (
            <li key={s.id} className={(active ? 'is-on ' : '') + (done ? 'is-done' : '')}>
              <button type="button" className="adv-row" onClick={() => setPicked(s.id)}>
                <span className="adv-num" aria-hidden="true">{done ? '✓' : idx + 1}</span>
                <span className="adv-txt"><b>{s.title}</b><small>{s.desc}</small></span>
              </button>
              {active && (
                <div className="adv-act">
                  <p className="adv-tip">{s.tip}</p>
                  <div className="adv-btns">
                    {s.id === 'access' ? (
                      <>
                        {!isIntern && intern && <button type="button" className="primary sm" onClick={() => runStep('access')}>{intern.name}(연구인턴)으로 보기</button>}
                        {isIntern && lead && <button type="button" className="primary sm" onClick={() => runStep('access')}>{lead.name} 시점으로 돌아가기</button>}
                      </>
                    ) : s.id === 'relay' ? (
                      <>
                        <button type="button" className="primary sm" onClick={() => runStep('relay')}>{teammate ? teammate.name + '에게 말 남기기' : '기록 보기'}</button>
                        <button type="button" className="ghost sm" onClick={() => { if (matchMedia('(max-width: 759px)').matches) put(p => ({ ...p, fold: true })); go('log'); }}>주고받은 말 기록</button>
                      </>
                    ) : (
                      <button type="button" className="primary sm" onClick={() => runStep(s.id)}>
                        {s.id === 'notebook' ? '실험노트 열기' : s.id === 'paper' ? '데이터 Bot에 비교 묻기' : s.id === 'usage' ? '시약 보고서 열기' : '빈 연구실에서 시작'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="adv-foot">
        <button type="button" className="link" onClick={() => { close(); window.dispatchEvent(new Event('labbing:eval')); }}>초보자 가이드(미션 10개)로 가기</button>
        {doneCount === STEPS.length && <span className="adv-all">모두 체험했어요</span>}
      </div>
    </aside>
  );
}
