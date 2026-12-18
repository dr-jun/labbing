// 첫 화면의 두 갈래(2026-12-11 사용자 결정): 일반 사용자는 시작 인트로와 미션 체험으로, '모두의 AI 실험실' 최종 보고서 심사는
// 2분 시연 영상과 같은 판(별도 서비스 labbing-report)으로 바로 보냅니다. 주소에 lang · eval이 있으면 고르지 않고 바로 들어갑니다.
import { EN } from './i18n';
import './choose.css';

export const REPORT_URL = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_REPORT_URL || '';
// 영어판(보고서용 판은 한국어뿐), 주소의 lang · eval=1 · /en 으로 들어오면 고르지 않습니다.
export const wantsChoose = () => { if (!REPORT_URL) return false; const q = new URLSearchParams(location.search); return !EN && !q.has('lang') && q.get('eval') !== '1' && !/^\/en\/?$/.test(location.pathname); };

export function Choose({ onGeneral }: { onGeneral: () => void }) {
  return <div className="choose" data-i18n-skip>
    <div className="choose-in">
      <p className="choose-brand"><img src="/favicon-trio-v1.2.0.png" alt="" width={28} height={28} />Labbing</p>
      <h1>어떤 데모로 들어갈까요?</h1>
      <div className="choose-btns">
        <button type="button" className="choose-btn is-main" onClick={onGeneral}>
          <b>일반 사용자용 게임형 미션 데모</b><span>가상 실험실 이야기를 따라 미션 10개를 체험해요.</span>
        </button>
        <a className="choose-btn" href={REPORT_URL} target="_top">
          <b>모두의 AI 실험실 최종 보고서용 데모</b><span>2분 시연 영상과 같은 화면으로 바로 열려요.</span>
        </a>
      </div>
    </div>
  </div>;
}
