import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:3030/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.pharmChris === 'object', null, { timeout: 60000 });
await sleep(4000);
console.log(JSON.stringify(await page.evaluate(() => ({
  host: document.querySelector('#pharm-modal-host')?.className,
  buttons: [...document.querySelectorAll('#pharm-modal-host button')].map(b => b.id || b.textContent.trim().slice(0, 30)),
  title: document.querySelector('.modal h2')?.textContent ?? null,
  onboarding: window.pharmChris.run.state.onboardingStep,
  ls: Object.keys(localStorage),
  hud: !!document.querySelector('#hud-cash'),
})), null, 1));
await page.screenshot({ path: 'C:/Users/hp/AppData/Local/hermes/cache/scratch/pp_boot.png' });
await browser.close();
