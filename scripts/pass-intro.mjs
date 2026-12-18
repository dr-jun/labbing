// 점검 · 캡처 스크립트가 시작 인트로를 지나 '누구로 볼까요?' 화면으로 가게 합니다(고침 12). 인트로가 없으면 아무것도 하지 않습니다.
export async function passIntro(page, timeout = 30000) {
  await page.waitForSelector('.choose, .pick-card, .intro.is-up, .tb-chip', { timeout });
  if (await page.locator('.choose').count()) { await page.locator('.choose-btn.is-main').click(); await page.waitForSelector('.pick-card, .intro.is-up, .tb-chip', { timeout }); }
  if (!await page.locator('.intro.is-up').count()) return;
  await page.evaluate(() => { const w = document.querySelector('.intro iframe').contentWindow; w.dispatchEvent(new w.CustomEvent('labbing-intro', { detail: { action: 'other' } })); });
  await page.waitForSelector('.pick-card', { timeout });
}
