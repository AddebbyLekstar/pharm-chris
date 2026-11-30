import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto('http://127.0.0.1:3030/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#modal-start', { timeout: 60000 });
await page.click('#modal-start');
await sleep(2500);

const read = () => page.evaluate(() => {
  const d = window.pharmChris.director, s = d.scene;
  const lights = [];
  s.scene.traverse((o) => { if (o.isLight) lights.push({ type: o.type, i: +o.intensity.toFixed(2), c: '#' + o.color.getHexString() }); });
  return { dayT: s.dayT, served: window.pharmChris.run.servedToday, quota: window.pharmChris.run.dailyQuota, lights };
});
console.log('start', JSON.stringify(await read()));

await page.evaluate(() => { const r = window.pharmChris.run; r.state.servedToday = r.dailyQuota; });
await sleep(2500);
console.log('quota', JSON.stringify(await read()));
await page.screenshot({ path: 'C:/Users/hp/AppData/Local/hermes/cache/scratch/pp_full_dusk.png' });

await page.evaluate(() => { window.pharmChris.director.scene.setDaylight(1.0, false); });
await sleep(800);
console.log('forced', JSON.stringify(await read()));
await page.screenshot({ path: 'C:/Users/hp/AppData/Local/hermes/cache/scratch/pp_forced_dusk.png' });
await browser.close();
