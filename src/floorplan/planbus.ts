// 메신저에 던진 도면을 연구실 화면으로 넘기는 통로입니다(0.17.0).
// 그림은 서버에 보내지 않고 이 브라우저의 메모리에만 둡니다. 카드의 '배치 초안 만들기'를 누르면 연구실 화면이 그 파일로 초안을 시작합니다.
// 새로 고치면 메모리가 비므로, 그때는 파일을 다시 던져 달라고 알립니다.
import { same } from '../i18n';

const files = new Map<string, File>();
let pending: { file: File } | null = null;

export const PLAN_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
export const PLAN_ACCEPT = '.png,.jpg,.jpeg,.webp,.pdf';
export const isPlanFile = (f: File) => PLAN_TYPES.includes(f.type) || /\.(png|jpe?g|webp|pdf)$/i.test(f.name);
export const keepFile = (ref: string, f: File) => { files.set(ref, f); if (files.size > 12) files.delete(files.keys().next().value!); };
export const hasFile = (ref: string) => files.has(ref);
export const fileOf = (ref: string) => files.get(ref);
export const takePending = () => { const p = pending; pending = null; return p; };
export const hasPending = () => !!pending;
// 연구실 판에 끌어 놓은 파일을 도면 흐름에 넘깁니다(열려 있으면 바로, 막 열리는 중이면 처음 그릴 때 받습니다).
export function queuePlan(file: File) { pending = { file }; setTimeout(() => window.dispatchEvent(new Event('labbing:plan')), 0); }
export const newRef = () => (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9-]/g, '');

// 연구실 화면으로 갑니다. 본문의 탭은 App이 정하므로, 화면에 보이는 '연구실' 메뉴를 대신 눌러 옮깁니다(휴대전화는 아래 탭, 그 밖에는 왼쪽 메뉴 nav.rail).
// 대화창이 본문 위에 겹치는 폭(1180px 미만)에서는 대화창을 접어 연구실이 보이게 합니다.
function goLab() {
  const narrow = matchMedia('(max-width: 759px)').matches;
  const tab = narrow ? [...document.querySelectorAll<HTMLButtonElement>('.mtabs button')].find(b => same(b.textContent, '연구실'))
    : document.querySelector<HTMLButtonElement>('.rail .rail-item[title="연구실"]');
  if (narrow || !document.querySelector('section.lab')) tab?.click();
  if (!narrow && matchMedia('(max-width: 1179px)').matches) document.querySelector<HTMLButtonElement>('button[aria-label="대화창 접기"]')?.click();
}

// 카드에서 부릅니다. 파일이 아직 있으면 연구실로 넘기고 true를 돌려줍니다.
export function openInLab(ref: string) {
  const file = files.get(ref);
  if (!file) return false;
  pending = { file };
  goLab();
  // 연구실 화면이 이미 떠 있으면 바로 받고, 막 열리는 중이면 처음 그릴 때 takePending으로 받습니다.
  setTimeout(() => window.dispatchEvent(new Event('labbing:plan')), 60);
  return true;
}

// 그림이 도면인지 사진인지 짐작합니다(서버에 보내기 전, 브라우저에서). 도면은 대부분 흰 바탕에 검은 선이라
// 아주 밝은 픽셀이 많고 색이 거의 없습니다. 사진은 어둡거나 색이 있는 픽셀이 많습니다. PDF는 도면으로 봅니다.
export async function guessLook(f: File): Promise<'plan' | 'photo' | 'pdf'> {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return 'pdf';
  try {
    const bmp = await createImageBitmap(f), c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d'); if (!g) return 'plan';
    g.drawImage(bmp, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data; let white = 0, sat = 0;
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mn > 225) white++; sat += mx ? (mx - mn) / mx : 0; }
    const n = d.length / 4;
    return white / n > 0.45 && sat / n < 0.15 ? 'plan' : 'photo';
  } catch { return 'plan'; }
}
