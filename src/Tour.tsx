// 둘러보기(0.17.0): 화면 다섯 곳만 짚는 가벼운 안내입니다. 안내(?) 창에서 시작하고, 처음 들어올 때 저절로 뜨지 않습니다.
// 짚는 곳이 지금 화면에 없으면(휴대전화에서 왼쪽 메뉴 등) 그 단계는 건너뜁니다.
import { useEffect, useLayoutEffect, useState } from 'react';

const STEPS: { at: string; title: string; text: string }[] = [
  { at: '[data-tour="rail"]', title: '화면 고르기', text: '연구실 · 일정 · 관계도 · 기록을 여기서 바꿔요. 숫자는 지금 확인할 것이에요.' },
  { at: '[data-tour="find"]', title: '찾기', text: '기록 9천여 개와 화면 · Bot · 행동을 한 칸에서 찾아요.' },
  { at: '[data-tour="engine"]', title: '엔진', text: '판정은 판정 모델이, 읽기와 대화는 생성 모델(Claude API)이, 답과 점검은 코드가 해요. 점이 회색이면 규칙으로 대신해요.' },
  { at: '[data-tour="persona"]', title: '누구의 눈으로', text: '사람마다 보이는 것이 달라요. 여기서 다른 사람으로 바꿔 봐요.' },
  { at: '[data-tour="fold"]', title: '대화창', text: '말하거나 파일을 던지면 그 방의 Bot이 받아요. 접으면 이 자리에 개인 Bot이 남아요.' }
];
const visible = (sel: string) => { const el = document.querySelector<HTMLElement>(sel); if (!el) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? r : null; };

export function Tour({ on, done }: { on: boolean; done: () => void }) {
  const steps = on ? STEPS.filter(s => visible(s.at)) : [];
  const [i, setI] = useState(0), [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => { if (on) setI(0); }, [on]);
  const step = steps[i];
  const next = () => i + 1 < steps.length ? setI(i + 1) : done();
  useLayoutEffect(() => {
    if (!step) return;
    const place = () => setRect(visible(step.at));
    place(); window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [step?.at]);
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') done(); else if (e.key === 'ArrowRight') next(); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  if (!on || !step || !rect) return null;
  // 말풍선은 짚은 곳 아래에 두고, 화면 아래쪽이면 위에, 오른쪽 끝이면 왼쪽으로 붙입니다. 메뉴처럼 세로로 긴 곳은 오른쪽 옆에 둡니다.
  const pad = 6, W = 300, tall = rect.height > innerHeight * 0.5;
  const left = tall ? rect.right + 14 : Math.min(Math.max(12, rect.left + rect.width / 2 - W / 2), innerWidth - W - 12);
  const top = tall ? Math.min(innerHeight - 200, rect.top + 120) : rect.bottom + 14 + 160 > innerHeight ? Math.max(12, rect.top - 14 - 150) : rect.bottom + 14;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={'둘러보기 ' + (i + 1) + ' / ' + steps.length}>
      <div className="tour-hole" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      <div className="tour-tip" style={{ left, top, width: W }} key={i}>
        <small>{i + 1} / {steps.length}</small>
        <b>{step.title}</b>
        <p>{step.text}</p>
        <div className="tour-btns"><button className="link" onClick={done}>그만 보기</button><button className="primary sm" onClick={next} autoFocus>{i + 1 < steps.length ? '다음' : '끝'}</button></div>
      </div>
    </div>
  );
}
