// 첫 화면 선택(2026-12-21): 게임형 미션 데모 vs 미션 없는 일반 데모(실험실 살펴보기) + 우리 랩 만들기 바로가기.
// ?eval=1 · ?guide=advanced · ?mode=... · ?lab= · ?invite= · ?chat= 등 직접 목적지가 있으면 건너뜁니다.
import { EN, switchLang } from './i18n';
import './choose.css';

export const wantsChoose = () => {
  const q = new URLSearchParams(location.search);
  return q.get('eval') !== '1' && q.get('guide') !== 'advanced' && !q.has('mode') && !q.has('chat') && !q.has('lab') && !q.has('invite');
};

export function Choose({ onMission, onBrowse, onOwn, onOther, blank, wait }: {
  onMission: () => void;
  onBrowse: () => void;
  onOwn: () => void;
  onOther: () => void;
  blank?: { name: string; open: () => void };
  wait?: string;
}) {
  return <div className="choose">
    <div className="choose-in">
      <div className="choose-top">
        <p className="choose-brand"><img src="/favicon-trio-v1.2.0.png" alt="" width={28} height={28} />Labbing</p>
        <button type="button" className="choose-lang" data-i18n-skip onClick={() => switchLang(EN ? 'ko' : 'en')} aria-label={EN ? '한국어로 보기 (Korean)' : 'View in English'}>
          {EN ? '한국어' : 'English'}
        </button>
      </div>
      <h1>어떻게 시작할까요?</h1>
      <div className="choose-btns">
        <button type="button" className="choose-btn is-main" disabled={!!wait} onClick={onMission}>
          <b>게임형 미션 데모</b><span>가상 실험실 이야기를 따라 미션 10개를 하나씩 체험해요.</span>
        </button>
        <button type="button" className="choose-btn" disabled={!!wait} onClick={onBrowse}>
          <b>실험실 살펴보기</b><span>미션 없이 일반 데모로 바로 들어가 모든 메뉴와 Bot을 찬찬히 둘러봐요.</span>
        </button>
      </div>
      <div className="choose-own">
        <div className="choose-own-txt">
          <b>우리 랩 만들기</b>
          <span>예시 데이터 대신 우리 연구실의 사람 · 방 · 장비 · 시약을 10단계로 직접 꾸며 봐요.</span>
        </div>
        <div className="choose-own-acts">
          {blank && <button type="button" className="choose-own-btn is-open" disabled={!!wait} onClick={blank.open}><span>{blank.name}</span> 이어서 하기</button>}
          <button type="button" className="choose-own-btn" disabled={!!wait} onClick={onOwn}>{blank ? '새로 만들기' : '우리 랩 만들기'}</button>
        </div>
      </div>
      <div className="choose-foot">
        {wait ? <span role="status">{wait}</span> : <button type="button" className="link" onClick={onOther}>다른 구성원 권한으로 들어가 보기</button>}
      </div>
    </div>
  </div>;
}
