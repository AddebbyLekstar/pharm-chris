// Diagnose a hang on boot: console, page errors, and whether the main thread responds.
import { chromium } from 'playwright';

const logs = [];
const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

const t0 = Date.now();
try {
  await page.goto('http://127.0.0.1:3030/?debug=1', { waitUntil: 'domcontentloaded', timeout: 25000 });
  logs.push(`goto ok in ${Date.now() - t0}ms`);
} catch (e) {
  logs.push(`goto failed after ${Date.now() - t0}ms: ${e.message.split('\n')[0]}`);
}

for (let i = 0; i < 6; i++) {
  const started = Date.now();
  try {
    const state = await page.evaluate(() => ({
      ready: document.readyState,
      app: typeof window.pharmChris,
      day: window.pharmChris?.run?.day ?? null,
    }));
    logs.push(`probe ${i} in ${Date.now() - started}ms: ${JSON.stringify(state)}`);
  } catch (e) {
    logs.push(`probe ${i} timed out after ${Date.now() - started}ms: ${e.message.split('\n')[0]}`);
    break;
  }
  await page.waitForTimeout(1500);
}

console.log(logs.join('\n'));
await browser.close();
