import { webkit } from 'playwright';
const browser = await webkit.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:3030/?debug=1', { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => !!window.pharmChris, null, { timeout: 30000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  document.querySelector('#pharm-modal-host .modal .actions button')?.click();
  document.querySelector('#pharm-modal-host #modal-intro-ok')?.click();
  window.__frames = 0;
  const t = () => { window.__frames++; requestAnimationFrame(t); };
  requestAnimationFrame(t);
});
const fps = async (label) => {
  const a = await page.evaluate(() => ({ f: window.__frames, t: performance.now() }));
  await page.waitForTimeout(4000);
  const b = await page.evaluate(() => ({ f: window.__frames, t: performance.now() }));
  console.log(label, ((b.f - a.f) / ((b.t - a.t) / 1000)).toFixed(2), 'fps');
};
await fps('baseline (layers transparent at day 1)');
// Dusk: full hour layer + rain, the worst frame of the season.
await page.evaluate(() => {
  const hour = document.querySelector('#pharm-hour');
  hour.style.transition = 'none';
  hour.style.opacity = '0.9';
  document.querySelector('#pharm-weather').classList.add('rain');
});
await fps('dusk layer + rain');
await page.evaluate(() => {
  document.querySelector('#pharm-hour').style.display = 'none';
  document.querySelector('#pharm-weather').style.display = 'none';
});
await fps('layers hidden');
await browser.close();
