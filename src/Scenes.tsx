// 미션 브리핑의 왼쪽 그림. 미션마다 그 미션의 문제를 그립니다(사용자 의견 2026-12-10 "이게 어떻게 무조건 다 똑같을 수가 있어 구조가??").
// 미션 1만 최민재 · 온톨로지 · Bot · 나의 관계(앞으로 일하는 방식)를 보여 주고(src/Usability.tsx의 Loop), 나머지는 아래 장면입니다.
// 그림은 이미 있는 것(public/sprites · bots-v140)만 씁니다. mission-map.webp는 이 데모의 연구실 지도를 이름표 없이 찍은 것입니다.
// 아직 모르는 것은 ?로 둡니다. 답은 미션을 해서 알아냅니다. 값과 날짜는 예시 데이터 그대로입니다(server/seed.mjs).
import type { ReactNode } from 'react';
import './scenes.css';

const Pic = ({ n, s }: { n: string; s?: number }) => <img src={'/sprites/' + n + '.webp'} alt="" style={s ? { width: s, height: s } : undefined} />;
const Bot = ({ id, name, act }: { id: string; name: string; act: string }) => <p className="ms-bot"><img src={'/bots-v140/bot-' + id + '.webp'} alt="" /><span><b>{name}</b>{act}</span></p>;
const Go = () => <svg className="ms-go" width="20" height="26" viewBox="0 0 20 26" aria-hidden="true"><path d="M10 2v20M3 15l7 7.5 7-7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Q = ({ children = '?' }: { children?: ReactNode }) => <i className="ms-q">{children}</i>;
const Check = () => <i className="ms-ok"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l2.9 2.8 6-6.4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg></i>;

// 그림 위의 한 줄: 이 미션에서 풀 물음
// 줄이지 않고 무엇을 묻는지 끝까지 씁니다(사용자 의견 2026-12-11 "어디 있고 괜찮을까? 너무 축약함. 뭐가 괜찮은지 너무 생략했잖아").
export const ASKS: Record<string, string> = {
  graph: '앞으로 이렇게 확인해요',
  rerun: '같은 원자료를 같은 코드로 다시 계산해도 41%가 나올까?',
  map: '두 실험을 잰 장비 Cytek Aurora는 어디에 있고, 교정은 제때 되어 있을까?',
  schedule: '두 실험을 한 날, 장비의 교정 기한은 이미 지나 있었을까?',
  diff: '같은 세포를 같은 장비로 잰 두 실험에서, 무엇이 달랐을까?',
  stock: '첫 실험에 쓴 옛 Lot 항체는 비교 실험을 할 만큼 남아 있을까?',
  order: '옛 Lot 25회분으로 비교 실험과 논문에 남은 실험을 다 할 수 있을까?',
  approve: '구매 Bot이 올린 옛 Lot 항체 주문 요청을 승인할까?',
  prep: '같은 세포를 항체 Lot만 바꿔 나란히 재면, 숫자가 달라질까?',
  bot: '교정 기한과 모자란 시약을 다음에는 실험 전에 먼저 알 수 있을까?'
};

export const SCENES: Record<string, (p: { me: ReactNode; song: string }) => ReactNode> = {
  // 2 같은 원자료와 같은 코드를 넣어 다시 계산하고, 논문 그림의 값과 견줍니다.
  rerun: () => <div className="ms ms-calc">
    <div className="ms-row"><figure><Pic n="dataset" /><figcaption>같은 원자료</figcaption></figure><span className="ms-plus">+</span><figure><Pic n="code_version" /><figcaption>같은 코드</figcaption></figure></div>
    <Go />
    <div className="ms-engine"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="55" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="10 9" strokeLinecap="round" /></svg><img src="/bots-v140/bot-bit.webp" alt="" /><b>다시 계산</b></div>
    <Go />
    <div className="ms-row ms-vs"><p className="ms-num"><small>논문 그림</small><b>41%</b></p><span className="ms-plus">=</span><p className="ms-num is-open"><small>다시 계산</small><b>?</b></p></div>
  </div>,

  // 3 두 실험이 같은 장비로 모이고, 그 장비가 지도의 어디에 있는지 찾습니다.
  map: () => <div className="ms ms-map">
    <div className="ms-two"><p className="ms-num"><small>첫 실험</small><b>41%</b></p><p className="ms-num"><small>다시 한 실험</small><b>18%</b></p></div>
    <svg className="ms-join" viewBox="0 0 200 34" preserveAspectRatio="none" aria-hidden="true"><path d="M44 2C44 24 100 8 100 32M156 2C156 24 100 8 100 32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
    <p className="ms-eq"><Pic n="equipment" /><span><b>Cytek Aurora</b>둘 다 이 장비로 쟀어요</span></p>
    <div className="ms-floor"><img src="/sprites/mission-map.webp" alt="" /><Q /><Q /><Q /><img className="ms-seek" src="/bots-v140/bot-check.webp" alt="" /></div>
  </div>,

  // 4 시간선: 교정 기한이 두 실험보다 앞이었는지 뒤였는지에 따라 뜻이 달라집니다.
  schedule: () => <div className="ms ms-time">
    <ol>
      <li className="ms-ev"><b>11월 2일</b><span>첫 실험 <em>41%</em></span></li>
      <li className="if is-bad"><Pic n="reservation" /><p><small>기한이 여기였다면</small><b>장비를 의심</b></p></li>
      <li className="ms-ev"><b>11월 9일</b><span>다시 한 실험 <em>18%</em></span></li>
      <li className="if is-good"><Pic n="reservation" /><p><small>기한이 여기였다면</small><b>장비 탓은 아닌 듯</b></p></li>
      <li className="ms-ev is-now"><b>오늘</b><span>기한 지남</span></li>
    </ol>
    <Bot id="check" name="점검 Bot" act="장비 기록에서 날짜를 맞춰 봐요" />
  </div>,

  // 5 두 실험을 한 줄씩 맞춰 봅니다. 이미 같다고 아는 것과 아직 모르는 것을 나눕니다.
  diff: () => <div className="ms ms-diff">
    <div className="ms-pair"><p className="ms-num"><small>첫 실험</small><b>41%</b></p><img src="/bots-v140/bot-bit.webp" alt="" /><p className="ms-num"><small>다시 한 실험</small><b>18%</b></p></div>
    <ul>
      <li className="same"><Pic n="cell" /><b>세포</b><span>같음</span><Check /></li>
      <li className="same"><Pic n="equipment" /><b>장비</b><span>같음</span><Check /></li>
      <li><Pic n="protocol" /><b>실험 방법</b><span>모름</span><Q /></li>
      <li><Pic n="lot" /><b>시약</b><span>모름</span><Q /></li>
    </ul>
  </div>,

  // 6 시약 냉장고: 두 Lot이 각각 몇 회분 남았는지 봅니다.
  stock: () => <div className="ms ms-stock">
    <div className="ms-fridge">
      <div className="ms-shelf is-old"><Pic n="lot" /><p><b>옛 Lot</b><small>A04-1718</small><span>첫 실험 41%</span></p><em>몇 회분?</em></div>
      <div className="ms-shelf"><Pic n="lot" /><p><b>새 Lot</b><small>A04-1796</small><span>다시 한 실험 18%</span></p><em>몇 회분?</em></div>
    </div>
    <Bot id="buy" name="구매 Bot" act="남은 양을 알려 줘요" />
  </div>,

  // 7 남은 양과 앞으로 쓸 양: 눈금 하나로 보입니다.
  order: () => <div className="ms ms-gauge">
    <div className="ms-tube"><i className="fill" /><i className="line" /><span className="t-min">최소로 둘 양<b>75회분</b></span><span className="t-now">지금 남은 양<b>25회분</b></span></div>
    <div className="ms-need">
      <p className="can"><Pic n="run" /><span><b>비교 실험</b>할 수 있어요</span><Check /></p>
      <p className="cannot"><Pic n="manuscript" /><span><b>논문에 남은 실험</b>모자라요</span><i className="ms-no">!</i></p>
      <Go />
      <p className="ask"><img src="/bots-v140/bot-buy.webp" alt="" /><span><b>주문 요청</b>옛 Lot을 더</span><Pic n="purchase" /></p>
    </div>
  </div>,

  // 8 요청서 한 장이 내 앞에 있습니다. 승인해야 다음 사람에게 넘어갑니다.
  approve: ({ me, song }) => <div className="ms ms-desk">
    <p className="ms-from"><img src="/bots-v140/bot-buy.webp" alt="" /><span><b>구매 Bot</b>이 올림</span></p>
    <div className="ms-paper"><b>주문 요청</b><dl><dt>시약</dt><dd>Anti-CD4 항체</dd><dt>Lot</dt><dd>A04-1718 (옛 Lot)</dd><dt>이유</dt><dd>25회분 남음</dd></dl><span className="ms-sign">승인?</span><img className="ms-stamp" src="/sprites/approval.webp" alt="" /></div>
    <p className="ms-then"><small>승인하면</small><img className="pf" src={song} alt="" /><span>송미경이 주문</span><Pic n="vendor" /></p>
    <div className="ms-me">{me}</div>
  </div>,

  // 9 같은 세포를 둘로 나누고 Lot만 다르게 해서 나란히 잽니다.
  prep: () => <div className="ms ms-split">
    <figure className="ms-src"><Pic n="sample" /><figcaption>얼려 둔 같은 세포</figcaption></figure>
    <svg className="ms-fork" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path d="M100 2C100 26 46 12 46 38M100 2C100 26 154 12 154 38" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
    <div className="ms-arms">
      <div><figure><Pic n="lot" /><figcaption>옛 Lot</figcaption></figure><Go /><b className="ms-res">?<small>%</small></b></div>
      <div className="is-new"><figure><Pic n="lot" /><figcaption>새 Lot</figcaption></figure><Go /><b className="ms-res">?<small>%</small></b></div>
    </div>
    <p className="ms-read">여기서도 숫자가 다르면<b>Lot 때문일 가능성이 커요</b></p>
  </div>,

  // 10 매주 월요일마다 Bot이 먼저 알려 줍니다(오늘은 2026-11-12 목요일, 다음 월요일은 16일).
  bot: ({ me }) => <div className="ms ms-week">
    <div className="ms-cal"><p>{['월', '화', '수', '목', '금', '토', '일'].map(d => <b key={d}>{d}</b>)}</p>{[16, 23, 30].map(m => <p key={m}>{[0, 1, 2, 3, 4, 5, 6].map(k => <span key={k} className={k ? '' : 'on'}>{k ? (m + k > 30 ? m + k - 30 : m + k) : <img src="/bots-v140/bot-aide.webp" alt="" />}</span>)}</p>)}</div>
    <div className="ms-news"><p><Pic n="equipment" />교정 기한이 다가와요</p><p><Pic n="lot" />옛 Lot이 모자라요</p></div>
    <div className="ms-me">{me}</div>
  </div>
};
