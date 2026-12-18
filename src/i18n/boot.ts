// 시작 인트로(자기 문서 intro/index.html)에서 쓰는 영어판 시작점입니다. 인트로 글만 담은 작은 사전(en-intro.json)을 함께 묶어,
// 장면 스크립트(src/intro/intro.js)가 글을 낱말로 쪼개기 전에 바로 바꿉니다(모듈 스크립트는 문서에 적힌 차례로 돕니다).
// 언어 바꾸기 단추(a.lang)는 바깥 데모 화면을 통째로 다시 엽니다(target=_top).
import { EN, startI18nWith } from './index';
import intro from './en-intro.json';
const link = () => {
  const a = document.querySelector<HTMLAnchorElement>('a.lang'); if (!a) return;
  a.href = '/?lang=' + (EN ? 'ko' : 'en'); a.textContent = EN ? '한국어' : 'English'; a.lang = EN ? 'ko' : 'en';
};
startI18nWith(intro as Record<string, string>);
link();
