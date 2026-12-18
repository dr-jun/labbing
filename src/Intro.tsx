// 시작 인트로(고침 12, 사용자 승인 2026-12-10): '누구로 볼까요?'가 뜨던 자리에 먼저 나옵니다. 장면은 Labbing 디자인의 H7 그대로이고(src/intro, scripts/import-intro.mjs),
// 자기 문서(/intro/index.html)에서 돌아 데모의 글 · 단추 모양과 섞이지 않습니다. 끝 화면의 네 단추가 내는 'labbing-intro' 일을 여기서 받아 이어 줍니다.
// 한 연구실에서 한 번만 나옵니다(체험 연구실은 하루 뒤 새로 만들어지고, 그때는 다시 나옵니다). 고르는 화면과 안내(?) 메뉴에서 다시 볼 수 있습니다.
import { useEffect, useRef, useState } from 'react';
import './intro.css';

export type IntroAction = 'start' | 'browse' | 'other' | 'own';
const KEY = 'labbing.intro', SRC = '/intro/index.html';
const seenLab = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const introSeen = (lab: string) => seenLab() === lab;
export const markIntro = (lab: string) => { try { localStorage.setItem(KEY, lab); } catch { /* 저장을 막아 둔 브라우저에서는 다시 열 때 한 번 더 나옵니다 */ } };
type Edge = { top: string; bottom: string };
type Win = Window & { __intro?: unknown; __introEdge?: Edge };

export function Intro({ onAction, wait }: { onAction: (a: IntroAction) => void; wait?: string }) {
  const ref = useRef<HTMLIFrameElement>(null), act = useRef(onAction), [up, setUp] = useState(false), [edge, setEdge] = useState<Edge | null>(null);
  act.current = onAction;
  useEffect(() => {
    // 같은 주소의 문서라 안에서 난 일을 바로 들을 수 있습니다. 첫 장면이 그려진 다음에 보여 줍니다(끝 화면 단추가 한 번 번쩍이지 않게). 열리지 않으면(그물이 끊김 등) 고르는 화면으로 넘어갑니다.
    const f = ref.current; if (!f) return;
    const on = (e: Event) => { const a = (e as CustomEvent<{ action?: string }>).detail?.action; if (a === 'start' || a === 'browse' || a === 'other' || a === 'own') act.current(a); };
    // 장면이 바뀔 때마다 화면 위 · 아래 끝의 색을 받아 둡니다(아래 .intro-edge).
    const paint = () => { const e = (f.contentWindow as Win | null)?.__introEdge; if (e) setEdge({ ...e }); };
    const bind = () => { const w = f.contentWindow as Win | null; if (!w || !w.__intro) return act.current('other'); w.addEventListener('labbing-intro', on); w.addEventListener('labbing-intro-edge', paint); paint(); w.focus(); w.requestAnimationFrame(() => w.requestAnimationFrame(() => setUp(true))); };
    f.addEventListener('load', bind); f.src = SRC;
    const late = setTimeout(() => { if (!(f.contentWindow as Win | null)?.__intro) act.current('other'); }, 15000);
    return () => { clearTimeout(late); f.removeEventListener('load', bind); const w = f.contentWindow as Win | null; w?.removeEventListener('labbing-intro', on); w?.removeEventListener('labbing-intro-edge', paint); };
  }, []);
  return <div className={'intro' + (up ? ' is-up' : '')}><iframe ref={ref} title="Labbing 시작 이야기" />
    {/* iPhone Safari는 상태 표시줄과 주소창 뒤를 화면 끝에 붙은 조각의 색으로 칠합니다. 색만 바꾸면 다시 칠하지 않아, 색이 바뀔 때마다 새 조각으로 갈아 끼웁니다(key). */}
    {up && edge && <><i key={'t' + edge.top} className="intro-edge" style={{ top: 0, backgroundColor: edge.top }} /><i key={'b' + edge.top} className="intro-edge" style={{ bottom: 0, backgroundColor: edge.bottom }} /></>}
    {wait && <p className="intro-wait" role="status">{wait}</p>}</div>;
}
