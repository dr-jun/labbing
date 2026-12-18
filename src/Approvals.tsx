// 승인(0.24.0 뒤 고침 13): 사람의 승인을 기다리는 요청을 한곳에 모읍니다(주문 · 교정 · 동물 주문 요청). 전에는 Bot에게 물어봐야 볼 수 있었습니다.
// 승인과 거절은 대화 속 카드(src/Chat.tsx의 Approvals)와 같은 길로 갑니다. 승인해도 Labbing이 주문하거나 바깥에 연락하지 않습니다.
import { T, entityName, withIds, type Act } from './views';
import { Token } from './sprites';
import type { Action, Workspace } from './types';
import { BusyButton } from './BusyButton';
import './approvals.css';

const targetOf = (w: Workspace, a: Action) => w.onto.entities.find(e => e.id === a.target);
const canDecide = (w: Workspace, a: Action) => { const e = targetOf(w, a); return !!e && w.myRole !== 'viewer' && w.access[T[e.type].cat] === 'edit'; };
// 내가 승인할 수 있는 요청(왼쪽 메뉴의 숫자와 같은 셈)
export const waitingFor = (w: Workspace) => w.onto.actions.filter(a => a.status === 'pending' && canDecide(w, a));
const AFTER: Record<string, string> = { reorder: '승인하면 담당자가 공급사에 주문해요.', order_animal: '승인하면 담당자가 공급사에 주문해요.', flag_calibration: '승인하면 담당자가 교정 업체와 날짜를 잡아요.', retire: '승인하면 이 Lot을 쓰지 않게 표시해요.', flag_overlap: '승인하면 예약한 사람들이 시간을 맞춰요.' };
const DONE: Record<Action['status'], string> = { pending: '', approved: '승인함', executed: '승인함 · 처리됨', rejected: '거절함' };
const today = () => new Date().toDateString();
const when = (at?: string) => { if (!at) return ''; const d = new Date(at); return d.toDateString() === today() ? '오늘' : (d.getMonth() + 1) + '/' + d.getDate(); };

export function Approvals({ w, act, open }: { w: Workspace; act: Act; open: (id: string) => void }) {
  const wait = w.onto.actions.filter(a => a.status === 'pending'), past = w.onto.actions.filter(a => a.status !== 'pending').slice(0, 12);
  const row = (a: Action) => { const e = targetOf(w, a); return (
    <li key={a.id} className={'ap' + (a.status === 'pending' ? '' : ' is-past')}>
      {e && <Token e={e} size={44} />}
      <div className="ap-main"><p className="ap-kind">{a.label}</p><button type="button" className="ap-name" onClick={() => open(a.target)}>{withIds(entityName(w, a.target))}</button><p className="ap-why">{a.reason}</p>
        <p className="ap-by">{a.who || '나'} 요청 · {when(a.requestedAt)}{a.status === 'pending' && AFTER[a.kind] ? ' · ' + AFTER[a.kind] : ''}</p></div>
      {a.status !== 'pending' ? <span className={'state' + (a.status === 'rejected' ? '' : ' done')}>{DONE[a.status]}</span>
        : canDecide(w, a) ? <div className="ap-btns"><BusyButton className="ghost" run={() => act('action.reject', { id: a.id }, '거절했습니다.')}>거절</BusyButton><BusyButton className="primary" run={() => act('action.approve', { id: a.id }, '승인했습니다.')}>승인</BusyButton></div>
        : <span className="state">승인 대기</span>}
    </li>); };
  return (
    <section className="approvals">
      <div className="onto-head"><div><h1>승인</h1><p className="sub">사람의 승인을 기다리는 요청을 모았어요. 승인해도 Labbing이 주문하거나 연락하지 않고, 담당자가 이어서 해요.</p></div></div>
      <h2 className="ap-h">기다리는 요청 <em>{wait.length}</em></h2>
      {wait.length ? <ul className="card ap-list">{wait.map(row)}</ul> : <p className="card empty">기다리는 요청이 없어요.</p>}
      {past.length > 0 && <><h2 className="ap-h">처리한 요청 <em>{past.length}</em></h2><ul className="card ap-list">{past.map(row)}</ul></>}
    </section>
  );
}
