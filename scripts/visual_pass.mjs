// Visual pass: morning light, a story card, dusk + evening rush, and frame timing.
import { chromium } from 'playwright';

const OUT = 'C:/Users/hp/AppData/Local/hermes/cache/scratch';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logs = [];

const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') logs.push(`[console.error] ${m.text()}`);
});

await page.goto('http://127.0.0.1:3030/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.pharmChris === 'object', null, { timeout: 60000 });
await page.waitForSelector('#modal-start', { timeout: 60000 });
await sleep(1200);

// Intro card, then the shop.
await page.click('#modal-start');
await sleep(3000);
await page.screenshot({ path: `${OUT}/pp_morning.png` });
logs.push('shot: morning');

// Frame timing over 3 s of real play.
const fps = await page.evaluate(() => new Promise((resolve) => {
  const marks = [];
  let last = performance.now();
  const tick = (now) => {
    marks.push(now - last);
    last = now;
    if (marks.length < 120) requestAnimationFrame(tick);
    else {
      const sorted = marks.slice(5).sort((a, b) => a - b);
      resolve({ frames: marks.length, medianMs: +sorted[Math.floor(sorted.length / 2)].toFixed(1), p95Ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1) });
    }
  };
  requestAnimationFrame(tick);
  setTimeout(() => resolve({ frames: marks.length, timeout: true }), 8000);
}));
logs.push(`frame timing: ${JSON.stringify(fps)}`);

// Story card: day 9.
await page.evaluate(() => { window.pharmChris.run.state.day = 9; });
await page.waitForFunction(() => document.querySelector('.modal h2')?.textContent?.includes('GreenCross'), null, { timeout: 20000 });
await sleep(600);
await page.screenshot({ path: `${OUT}/pp_story.png` });
logs.push('shot: story day 9');

const storyState = await page.evaluate(() => ({
  paused: window.pharmChris.director.paused,
  choices: [...document.querySelectorAll('.modal .choices button')].length,
  speaker: document.querySelector('.modal .speaker')?.textContent?.trim() ?? null,
}));
logs.push(`story state: ${JSON.stringify(storyState)}`);

await page.click('#modal-story-ok');
await sleep(1200);
const afterAck = await page.evaluate(() => ({
  seen: window.pharmChris.run.storySeen,
  rival: window.pharmChris.run.rivalOpen,
  paused: window.pharmChris.director.paused,
  margin: window.pharmChris.run.marginNote,
}));
logs.push(`after ack: ${JSON.stringify(afterAck)}`);

// Dusk + rush: push the day past the rush threshold.
await page.evaluate(() => {
  const r = window.pharmChris.run;
  r.state.servedToday = Math.ceil(r.dailyQuota * 0.75);
  r.state.shelves.analgesic = 20;
});
await sleep(2000);
const dusk = await page.evaluate(() => ({
  rush: window.pharmChris.run.rushWindowActive,
  rushBanner: document.querySelector('#pharm-rush')?.className,
  margin: window.pharmChris.run.revenueMultiplier,
}));
logs.push(`dusk state: ${JSON.stringify(dusk)}`);
await page.screenshot({ path: `${OUT}/pp_dusk.png` });
logs.push('shot: dusk + rush');

console.log(logs.join('\n'));
await browser.close();
