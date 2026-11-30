/**
 * Story / pricing / weather pass — WebKit at 390×844 DPR3.
 *
 * jsdom proves the simulation; this proves the things only a browser can:
 * that the card actually renders inside an iPhone viewport, that the room is
 * genuinely paused behind it (with a liveness witness, so a dead rAF loop
 * cannot look like a pass), that a choice is applied to the run, and that the
 * shutter/ledger sequencing survives a real animation frame clock.
 *
 * Usage: node scripts/story_pass.mjs [baseUrl]
 * Exit 0 = all checks pass. Exit 1 = a named defect.
 */
import { webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3030/?debug=1';
const OUT = process.env.STORY_PASS_OUT ?? path.resolve('instabox-proof/story-pass');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await webkit.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 300));
});
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));

await page.goto(BASE, { waitUntil: 'load', timeout: 60_000 });
await page.waitForFunction(() => !!window.pharmChris, null, { timeout: 30_000 });
await page.waitForTimeout(4_000);
// The premise card belongs to a fresh run; dismiss it so it cannot mask the story card.
await page.evaluate(() => {
  document.querySelector('#pharm-modal-host .modal .actions button')?.click();
  document.querySelector('#pharm-modal-host #modal-intro-ok')?.click();
});
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(OUT, '00-boot.png') });

// A liveness witness: if this counter stops, every "nothing changed" result is a lie.
await page.evaluate(() => {
  window.__frames = 0;
  const tick = () => {
    window.__frames++;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  // Any card, not just a story card: a courier offer pauses the room the same
  // way, and a card the helper cannot see is a card that hangs the pass.
  window.__clearCard = async (which = 'last') => {
    const modal = document.querySelector('#pharm-modal-host.open .modal');
    if (!modal) return false;
    const buttons = [...modal.querySelectorAll('button[data-choice]')];
    const btn =
      (which === 'first' ? buttons[0] : buttons[buttons.length - 1]) ??
      modal.querySelector('#modal-story-ok') ??
      [...modal.querySelectorAll('.actions button, button')].pop();
    if (!btn) return false;
    btn.click();
    await new Promise((r) => setTimeout(r, 700));
    return true;
  };

  window.__endDay = async () => {
    const run = window.pharmChris.run;
    run.state.cash = Math.max(run.state.cash, 5_000_000);
    run.endDay();
    await new Promise((r) => setTimeout(r, 1_100)); // the loop needs a real frame
  };

  // Play forward, reading every card, until `beatId` is on screen. One iteration
  // advances a day or dismisses a card, so an unread backlog drains instead of
  // hiding the card the pass is hunting.
  window.__advanceToBeat = async (beatId, limit = 80) => {
    window.__trace = [];
    for (let i = 0; i < limit; i++) {
      const run = window.pharmChris.run;
      const pending = run.pendingStory;
      const open = !!document.querySelector('#pharm-modal-host.open .modal');
      window.__trace.push([i, run.day, pending?.id ?? null, open, run.storySeen.length]);
      if (pending?.id === beatId && document.querySelector('#pharm-modal-host.open .modal.story')) return true;
      if (open) {
        await window.__clearCard();
        continue;
      }
      if (!pending) {
        await window.__endDay();
        continue;
      }
      await new Promise((r) => setTimeout(r, 700));
    }
    return false;
  };
});

const frames = async (ms = 3_000) => {
  const a = await page.evaluate(() => ({ f: window.__frames, t: performance.now() }));
  await page.waitForTimeout(ms);
  const b = await page.evaluate(() => ({ f: window.__frames, t: performance.now() }));
  return { count: b.f - a.f, fps: (b.f - a.f) / ((b.t - a.t) / 1000) };
};

const unpaused = await frames();

// ---------------------------------------------------------------- the card
const reached = await page.evaluate(async () => {
  await window.__advanceToBeat('collector_call');
  // The card is opened by a render frame, so the loop can run out of room one
  // frame before it appears. What matters is that the card on screen is the
  // collector's, so read that instead of trusting the loop's last poll.
  return !!document.querySelector('#pharm-modal-host.open .modal.story');
});
await page.waitForTimeout(400);
await page.waitForFunction(() => !!document.querySelector('#pharm-modal-host.open .modal.story'), null, { timeout: 8_000 });

const card = await page.evaluate(() => {
  const modal = document.querySelector('#pharm-modal-host.open .modal.story');
  if (!modal) return null;
  const r = modal.getBoundingClientRect();
  return {
    kicker: modal.querySelector('.kicker')?.textContent?.trim(),
    title: modal.querySelector('h2')?.textContent?.trim(),
    paragraphs: modal.querySelectorAll('p').length,
    choices: [...modal.querySelectorAll('button[data-choice]')].map((b) => b.dataset.choice),
    rect: { top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom) },
    scrollWidth: document.documentElement.scrollWidth,
    viewport: { w: innerWidth, h: innerHeight },
    pending: window.pharmChris.run.pendingStory?.id ?? null,
    seen: window.pharmChris.run.storySeen.length,
    day: window.pharmChris.run.day,
  };
});
await page.screenshot({ path: path.join(OUT, '01-story-day30.png') });

const trace = await page.evaluate(() => window.__trace ?? []);
fs.writeFileSync(path.join(OUT, 'advance-trace.json'), JSON.stringify(trace));
const beatsRead = [...new Set(trace.map((r) => r[2]).filter(Boolean))];

check('the card on screen is the collector’s', reached === true && card?.pending === 'collector_call', card ? `${card.kicker} (run day ${card.day})` : 'no card');
// pendingStory is "the earliest beat not yet read", so seeing it step forward
// sade → greencross → fever → collector is proof every card in between was read.
check('the cards ran in order, none skipped', beatsRead.join('>') === 'sade_stays>greencross_opens>fever_season>collector_call', beatsRead.join('>'));
if (card) {
  check('card names its day', /^Day 30/.test(card.kicker ?? ''), card.kicker);
  check('three body paragraphs', card.paragraphs === 3, `${card.paragraphs} paragraphs`);
  check('two choices offered', card.choices.join(',') === 'pay,stall', card.choices.join(','));
  const inW = card.rect.left >= 0 && card.rect.right <= card.viewport.w;
  const inH = card.rect.top >= 0 && card.rect.bottom <= card.viewport.h;
  check('card fits the iPhone viewport', inW && inH, `${JSON.stringify(card.rect)} in ${card.viewport.w}x${card.viewport.h}`);
  check('no horizontal page overflow', card.scrollWidth <= card.viewport.w + 1, `scrollWidth ${card.scrollWidth}`);
}

// ------------------------------------------------------- the room is paused
const before = await page.evaluate(() => ({
  served: window.pharmChris.run.stats.customersServed,
  cash: window.pharmChris.run.cash,
  queue: window.pharmChris.run.queue.length,
  paused: window.pharmChris.director.paused,
}));
const paused = await frames();
const after = await page.evaluate(() => ({
  served: window.pharmChris.run.stats.customersServed,
  cash: window.pharmChris.run.cash,
  queue: window.pharmChris.run.queue.length,
  paused: window.pharmChris.director.paused,
}));
check('director paused behind the card', before.paused === true && after.paused === true, `paused=${after.paused}`);
check(
  'the page still renders while paused (liveness vs its own rate)',
  paused.count > 0 && paused.fps >= unpaused.fps * 0.4,
  `paused ${paused.fps.toFixed(2)} fps vs unpaused ${unpaused.fps.toFixed(2)} fps`
);
check(
  'no serving, no cash movement behind the card',
  after.served === before.served && after.cash === before.cash && after.queue === before.queue,
  `served ${before.served}→${after.served}, cash ${Math.round(before.cash)}→${Math.round(after.cash)}`
);

// ------------------------------------------------------ Escape cannot skip it
const escape = await page.evaluate(async () => {
  const pendingBefore = window.pharmChris.run.pendingStory?.id ?? null;
  const seenBefore = window.pharmChris.run.storySeen.length;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
  await new Promise((r) => setTimeout(r, 500));
  return {
    pendingBefore,
    pendingAfter: window.pharmChris.run.pendingStory?.id ?? null,
    seenBefore,
    seenAfter: window.pharmChris.run.storySeen.length,
    open: !!document.querySelector('#pharm-modal-host.open .modal.story'),
  };
});
check(
  'Escape does not dismiss a story card',
  escape.open === true && escape.pendingBefore === escape.pendingAfter && escape.seenAfter === escape.seenBefore,
  `open=${escape.open} pending ${escape.pendingBefore}→${escape.pendingAfter}`
);

// ------------------------------------------------------------- the choice
const paid = await page.evaluate(async () => {
  const run = window.pharmChris.run;
  const debtBefore = run.debt;
  const cashBefore = run.cash;
  document.querySelector('#pharm-modal-host .modal.story button[data-choice="pay"]').click();
  await new Promise((r) => setTimeout(r, 400));
  return {
    debtBefore,
    debtAfter: run.debt,
    cashBefore,
    cashAfter: run.cash,
    seen: run.storySeen.includes('collector_call'),
    open: !!document.querySelector('#pharm-modal-host.open .modal.story'),
    paused: window.pharmChris.director.paused,
  };
});
check('paying the collector moves ₦150,000 off the debt', Math.round(paid.debtBefore - paid.debtAfter) === 150_000, `${Math.round(paid.debtBefore)} → ${Math.round(paid.debtAfter)}`);
check('paying takes the same naira from cash', Math.round(paid.cashBefore - paid.cashAfter) === 150_000, `${Math.round(paid.cashBefore)} → ${Math.round(paid.cashAfter)}`);
check('card closes and is recorded as read', !paid.open && paid.seen, `open=${paid.open} seen=${paid.seen}`);
const seenNow = await page.evaluate(() => [...window.pharmChris.run.storySeen]);
check(
  'the whole spine before the collector is in the ledger',
  ['sade_stays', 'greencross_opens', 'fever_season', 'collector_call'].every((id) => seenNow.includes(id)),
  seenNow.join('>')
);
check('the room resumes after the choice', paid.paused === false, `paused=${paid.paused}`);
await page.screenshot({ path: path.join(OUT, '02-after-choice.png') });

// --------------------------------------------------------------- the price
const stance = await page.evaluate(async () => {
  const run = window.pharmChris.run;
  const noteBefore = document.querySelector('#pharm-stance-note')?.textContent?.trim();
  document.querySelector('#pharm-stance button[data-stance="premium"]').click();
  await new Promise((r) => setTimeout(r, 300));
  const on = document.querySelector('#pharm-stance button[data-stance="premium"]')?.classList.contains('on');
  const noteAfter = document.querySelector('#pharm-stance-note')?.textContent?.trim();
  const noteEl = document.querySelector('#pharm-stance-note');
  const style = getComputedStyle(noteEl);
  const R = noteEl.getBoundingClientRect();
  return {
    stance: run.priceStance,
    on,
    noteBefore,
    noteAfter,
    multiplier: run.revenueMultiplier,
    noteDisplay: style.display,
    noteVisible: R.height > 0 && style.display !== 'none',
    noteRect: { top: Math.round(R.top), bottom: Math.round(R.bottom), left: Math.round(R.left), right: Math.round(R.right), h: Math.round(R.height) },
    rivalOpen: run.rivalOpen,
    priceWar: run.priceWarActive,
  };
});
check('premium stance is applied to the run', stance.stance === 'premium', stance.stance);
check('the stance button shows as selected', stance.on === true, `on=${stance.on}`);
check('the margin note changes with the stance', stance.noteBefore !== stance.noteAfter, `${stance.noteBefore} → ${stance.noteAfter}`);
check(
  'a market move is readable on a phone, not just in a title attribute',
  !(stance.rivalOpen || stance.priceWar) || stance.noteVisible,
  `visible=${stance.noteVisible} ${JSON.stringify(stance.noteRect)} display=${stance.noteDisplay}`
);

// ---------------------------------------------------------------- the rush
const rush = await page.evaluate(async () => {
  const run = window.pharmChris.run;
  run.state.servedToday = Math.ceil(run.dailyQuota * 0.6);
  run.state.rushWindowFired = false;
  run.state.rushActive = false;
  await new Promise((r) => setTimeout(r, 900));
  const banner = document.querySelector('#pharm-rush');
  const rect = banner.getBoundingClientRect();
  return {
    active: run.rushWindowActive,
    open: banner.classList.contains('open'),
    text: banner.textContent.trim(),
    bottom: Math.round(rect.bottom),
    multiplier: run.revenueMultiplier,
    stance: run.priceStance,
  };
});
check('the evening rush opens in the sim', rush.active === true, `active=${rush.active}`);
check('the rush banner is shown', rush.open === true, rush.text);
check('the banner sits above the phone home-indicator band', rush.bottom < 844 - 20, `bottom ${rush.bottom}`);
await page.screenshot({ path: path.join(OUT, '03-rush.png') });

// ------------------------------------------------------------ the market day
const market = await page.evaluate(async () => {
  const run = window.pharmChris.run;
  let guard = 0;
  while (guard++ < 8 && !run.state.rushActive) {
    await window.__endDay();
    await window.__clearCard();
  }
  await new Promise((r) => setTimeout(r, 1_500));
  const banner = document.querySelector('#pharm-rush');
  return {
    day: run.day,
    marketDay: run.marketDayActive === true || run.state.marketDay === run.day,
    open: banner?.classList.contains('open') ?? false,
    headline: banner?.querySelector('b')?.textContent?.trim() ?? '',
    text: banner.textContent.trim(),
    multiplier: run.revenueMultiplier,
  };
});
check(
  'a market day announces itself as a market day, not as the evening rush',
  market.marketDay === true && market.open === true && market.headline === 'MARKET DAY' && /market day/i.test(market.text),
  `day ${market.day}: "${market.headline}" + ${market.text}`
);
check('a market day pays the bonus all day', market.multiplier > 1.1, `×${market.multiplier.toFixed(3)}`);
await page.screenshot({ path: path.join(OUT, '04-market-day.png') });

// --------------------------------------------------------------- the rain
const rain = await page.evaluate(async () => {
  const run = window.pharmChris.run;
  let guard = 0;
  while (guard++ < 12) {
    await window.__endDay();
    await window.__clearCard();
    if (document.querySelector('#pharm-weather.rain')) break;
  }
  // The rain fades in on a CSS transition; reading opacity in the same tick as
  // the class lands reads 0 and looks like a broken sky.
  await new Promise((r) => setTimeout(r, 1_400));
  const el = document.querySelector('#pharm-weather');
  return {
    day: run.day,
    raining: window.pharmChris.director.raining,
    rainClass: el.classList.contains('rain'),
    opacity: getComputedStyle(el).opacity,
    hourOpacity: getComputedStyle(document.querySelector('#pharm-hour')).opacity,
  };
});
check('a wet day actually draws rain', rain.raining === true && rain.rainClass === true && Number(rain.opacity) > 0.5, `day ${rain.day}, opacity ${rain.opacity}`);
await page.screenshot({ path: path.join(OUT, '04-rain.png') });

// ------------------------------------------------------- shutter and ledger
const close = await page.evaluate(async () => {
  const run = window.pharmChris.run;
  // Clear whatever card is up so the ledger is not queued behind it, then let
  // the director's own tick close the day (a direct endDay() emits no event, so
  // the shutter would never play and this check would pass on nothing).
  await window.__clearCard();
  await new Promise((r) => setTimeout(r, 400));
  // The ledger auto-fades; a report still on screen would read as "0 ms late".
  document.querySelector('#pharm-day-report')?.classList.remove('open');
  await new Promise((r) => setTimeout(r, 300));
  const t0 = performance.now();
  run.state.servedToday = run.dailyQuota;
  let shutterSeen = false;
  let reportSeen = false;
  let reportAt = 0;
  while (performance.now() - t0 < 5_000) {
    if (document.querySelector('#pharm-shutter.closing')) shutterSeen = true;
    if (!reportSeen && document.querySelector('#pharm-day-report.open')) {
      reportSeen = true;
      reportAt = Math.round(performance.now() - t0);
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  return { shutterSeen, reportSeen, reportAt, day: run.day };
});
check('the shutter plays on day close', close.shutterSeen === true, `seen=${close.shutterSeen}`);
check('the ledger follows the shutter', close.reportSeen === true && close.reportAt >= 500, `ledger at ${close.reportAt} ms`);
await page.screenshot({ path: path.join(OUT, '05-shutter.png') });

// --------------------------------------------------------------- console
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'clean');

await browser.close();

const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} checks passed — ${OUT}`);
process.exit(failed.length ? 1 : 0);
