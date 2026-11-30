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
  window.__perf = () => window.pharmChris.perf();
});
const fps = async (label) => {
  const a = await page.evaluate(() => ({ f: window.__frames, t: performance.now() }));
  await page.waitForTimeout(3000);
  const b = await page.evaluate(() => ({ f: window.__frames, t: performance.now() }));
  console.log(label, ((b.f - a.f) / ((b.t - a.t) / 1000)).toFixed(2), 'fps');
};
await fps('unpaused');
await page.evaluate(async () => { const r = window.pharmChris.run; r.state.day = 30; });
await page.waitForTimeout(1500);
const open = await page.evaluate(() => !!document.querySelector('#pharm-modal-host.open .modal.story'));
console.log('card open:', open);
await fps('paused');
console.log('perf:', JSON.stringify(await page.evaluate(() => window.pharmChris.perf())));
await browser.close();
