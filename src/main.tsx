import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles.css';
import { App } from './App';
import { initTheme } from './theme';
import { startI18n } from './i18n';

// 밝게 · 어둡게를 그리기 전에 맞춥니다(처음에는 시스템 설정, 고른 것이 있으면 그것).
initTheme();

// 영어판이면 사전을 먼저 받고 그립니다(한국어가 잠깐 보였다 바뀌지 않게). 한국어판은 바로 그립니다.
startI18n().catch(() => {}).finally(() => createRoot(document.getElementById('root')!).render(<App />));
