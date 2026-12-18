// 밝게 · 어둡게(0.17.0). 처음에는 시스템 설정을 따르고, 사람이 고르면 그것을 이 브라우저에 기억합니다.
// 색은 src/styles.css의 CSS 변수가 정하고, 여기서는 <html data-theme>만 바꿉니다.
import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'labbing.theme';
const chosen = (): Theme | null => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : null; } catch { return null; } };
const system = (): Theme => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
export const applyTheme = (t: Theme) => { const el = document.documentElement; el.dataset.theme = t; el.style.colorScheme = t; };
// 그리기 전에 한 번 맞춥니다(main.tsx). 밝은 화면이 한 번 번쩍이지 않게 합니다.
export const initTheme = () => applyTheme(chosen() || system());

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => chosen() || system());
  // 고른 적이 없으면 시스템 설정이 바뀔 때 따라갑니다.
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => { if (!chosen()) { const t = system(); applyTheme(t); setTheme(t); } };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const set = (t: Theme) => { applyTheme(t); setTheme(t); try { localStorage.setItem(KEY, t); } catch { /* 기억하지 못해도 지금 화면은 바뀝니다 */ } };
  return { theme, setTheme: set, toggle: () => set(theme === 'dark' ? 'light' : 'dark') };
}
