import { chromium } from 'playwright';
const OUT = 'C:/Users/hp/AppData/Local/hermes/cache/scratch';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto('http://127.0.0.1:3030/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#modal-start', { timeout: 60000 });
await page.click('#modal-start');
await sleep(2500);

const dismiss = async () => {
  for (let i = 0; i < 4; i++) {
    const open = await page.evaluate(() => !!document.querySelector('#pharm-modal-host.open'));
    if (!open) return;
    await page.evaluate(() => {
      const btn = document.querySelector('#pharm-modal-host .modal button:last-of-type') || document.querySelector('#modal-story-ok');
      if (btn) btn.click();
    });
    await sleep(700);
  }
};

for (const t of [0.12, 0.45, 0.75, 1.0]) {
  await dismiss();
  // Freeze the hour: stop the director from overwriting it, then set it.
  await page.evaluate((tt) => {
    window.pharmChris.director.paused = true;
    window.pharmChris.director.scene.setDaylight(tt, false);
  }, t);
  await sleep(900);
  await page.screenshot({ path: `${OUT}/ladder_${String(t).replace('.', '_')}.png` });
  console.log('shot', t);
}
await browser.close();
