// 누르면 바로 '처리 중…'으로 바뀌고, 서버 답이 올 때까지 다시 눌리지 않는 단추입니다(주문 요청 · 승인 · 거절 · 실행).
// 2026-12-11 사용성 평가 기록: 이 단추를 누른 체험실 27곳 중 15곳에서 1~3초 안에 같은 요청이 다시 들어와 '이미 했다'로 거절됐습니다(모두 62번).
// 화면이 바로 바뀌지 않아 또 누른 것으로 보여, 누른 순간 단추가 바뀌게 합니다. 일이 끝나면 보통 단추 자리가 '승인 대기' 같은 상태로 바뀝니다.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function BusyButton({ run, children, className = '' }: { run: () => unknown; children: ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false), lock = useRef(false), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const go = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await run(); } finally { lock.current = false; if (live.current) setBusy(false); }
  };
  return <button type="button" className={className + (busy ? ' is-busy' : '')} disabled={busy} aria-busy={busy || undefined} onClick={go}>{busy ? '처리 중…' : children}</button>;
}
