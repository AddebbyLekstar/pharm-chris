import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const OUT_DIR = process.env.OUT_DIR || '/data/home/check-out/sim3d-e2e';
const CHROMIUM_PATH = process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

fs.mkdirSync(OUT_DIR, { recursive: true });

function rectSummary(r) {
  if (!r) return null;
  return {
    x: Math.round(r.x),
    y: Math.round(r.y),
    w: Math.round(r.width),
    h: Math.round(r.height),
    right: Math.round(r.x + r.width),
    bottom: Math.round(r.y + r.height),
  };
}

function rectsOverlap(a, b, pad = 0) {
  if (!a || !b) return false;
  return !(
    a.right <= b.x + pad ||
    b.right <= a.x + pad ||
    a.bottom <= b.y + pad ||
    b.bottom <= a.y + pad
  );
}

async function auditLayout(page, tag, issues) {
  const m = await page.evaluate(() => {
    const iw = window.innerWidth;
    const ih = window.innerHeight;
    const sw = document.documentElement.scrollWidth;
    const sh = document.documentElement.scrollHeight;
    const getRect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const visibleButtons = Array.from(document.querySelectorAll('button')).filter((b) => {
      const st = getComputedStyle(b);
      if (st.display === 'none' || st.visibility === 'hidden') return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const clippedButtons = [];
    const wrappedPriceButtons = [];
    for (const b of visibleButtons) {
      const inScrollContainer = Boolean(b.closest('.sim-modal, .triage-tray, .prep-ribbon, .st-card, .bc-dock-zone, .bc-status-pills'));
      const r = b.getBoundingClientRect();
      if (!inScrollContainer && (r.left < -1 || r.right > iw + 1)) {
        clippedButtons.push({ text: b.textContent?.trim().slice(0, 40), axis: 'x', left: Math.round(r.left), right: Math.round(r.right), iw });
      }
      if (!inScrollContainer && (r.top < -1 || r.bottom > ih + 1)) {
        clippedButtons.push({ text: b.textContent?.trim().slice(0, 40), axis: 'y', top: Math.round(r.top), bottom: Math.round(r.bottom), ih });
      }
      // Check if +₦ broke onto next line inside triage option tag
      if (b.classList.contains('triage-opt')) {
        const txt = b.innerText || '';
        if (/\+\s*\n\s*₦/.test(txt)) {
          wrappedPriceButtons.push(txt.slice(0, 60));
        }
      }
    }
    return {
      iw,
      ih,
      sw,
      sh,
      topBar: getRect('.bc-top'),
      rack: getRect('#shelf-rack'),
      triage: getRect('#triage-dock.open .triage-tray'),
      prep: getRect('#prep-dock.open .prep-ribbon'),
      theatre: getRect('.story-theatre-host.open .st-card'),
      title: getRect('.title-overlay-host.open .title-card'),
      modal: getRect('.sim-modal-host.open .sim-modal'),
      clippedButtons,
      wrappedPriceButtons,
    };
  });

  const top = rectSummary(m.topBar);
  const rack = rectSummary(m.rack);
  const triage = rectSummary(m.triage);
  const prep = rectSummary(m.prep);
  const theatre = rectSummary(m.theatre);
  const title = rectSummary(m.title);
  const modal = rectSummary(m.modal);

  if (m.sw > m.iw + 1) {
    issues.push(`[${tag}] Horizontal overflow: scrollWidth=${m.sw} > innerWidth=${m.iw}`);
  }
  if (m.clippedButtons.length > 0) {
    issues.push(`[${tag}] Clipped buttons outside viewport: ${JSON.stringify(m.clippedButtons.slice(0, 5))}`);
  }
  if (m.wrappedPriceButtons.length > 0) {
    issues.push(`[${tag}] Price wrapped mid-number after '+': ${JSON.stringify(m.wrappedPriceButtons)}`);
  }
  if (top && triage && rectsOverlap(top, triage, 2)) {
    issues.push(`[${tag}] Top HUD overlaps Counter Triage tray: top.bottom=${top.bottom} vs triage.y=${triage.y}`);
  }
  if (top && prep && rectsOverlap(top, prep, 2)) {
    issues.push(`[${tag}] Top HUD overlaps Morning Prep ribbon: top.bottom=${top.bottom} vs prep.y=${prep.y}`);
  }
  if (top && theatre && rectsOverlap(top, theatre, 2)) {
    issues.push(`[${tag}] Top HUD overlaps Story Theatre card: top.bottom=${top.bottom} vs theatre.y=${theatre.y}`);
  }
  if (rack && triage && rectsOverlap(rack, triage, 2)) {
    issues.push(`[${tag}] Shelf Rack overlaps Counter Triage tray: rack=${JSON.stringify(rack)} vs triage=${JSON.stringify(triage)}`);
  }
  if (rack && prep && rectsOverlap(rack, prep, 2)) {
    issues.push(`[${tag}] Shelf Rack overlaps Morning Prep ribbon: rack=${JSON.stringify(rack)} vs prep=${JSON.stringify(prep)}`);
  }
  if (title && (title.bottom > m.ih + 2 || title.y < -1)) {
    issues.push(`[${tag}] Title card clipped vertically: y=${title.y}..${title.bottom} in ih=${m.ih}`);
  }
  if (theatre && (theatre.bottom > m.ih + 2 || theatre.y < -1)) {
    issues.push(`[${tag}] Story Theatre clipped vertically: y=${theatre.y}..${theatre.bottom} in ih=${m.ih}`);
  }
  if (triage && triage.bottom > m.ih + 2) {
    issues.push(`[${tag}] Counter Triage clipped vertically: bottom=${triage.bottom} > ih=${m.ih}`);
  }
  if (prep && prep.bottom > m.ih + 2) {
    issues.push(`[${tag}] Morning Prep clipped vertically: bottom=${prep.bottom} > ih=${m.ih}`);
  }

  return {
    viewport: `${m.iw}x${m.ih}`,
    scroll: `${m.sw}x${m.sh}`,
    top,
    rack,
    triage,
    prep,
    theatre,
    title,
    modal,
    clippedCount: m.clippedButtons.length,
  };
}

async function advanceStoryTheatreIfOpen(page, maxSteps = 12) {
  for (let i = 0; i < maxSteps; i++) {
    const open = await page.locator('.story-theatre-host.open').count();
    if (!open) return true;
    const nextBtn = page.locator('.story-theatre-host.open #st-next');
    if (await nextBtn.count()) {
      await nextBtn.first().click();
      await page.waitForTimeout(220);
      continue;
    }
    const choiceBtn = page.locator('.story-theatre-host.open .st-choice-btn').first();
    if (await choiceBtn.count()) {
      await choiceBtn.click();
      await page.waitForTimeout(260);
      continue;
    }
    await page.waitForTimeout(200);
  }
  return (await page.locator('.story-theatre-host.open').count()) === 0;
}

async function pickSmartTriageOption(page) {
  // Check if restock needed first (wait long enough for Chris to dock -> shelf -> counter!)
  const restockBtn = page.locator('#triage-restock');
  if (await restockBtn.count()) {
    await restockBtn.click();
    await page.waitForTimeout(3800);
    return 'restock';
  }
  const info = await page.evaluate(() => {
    const badge = document.querySelector('#triage-dock.open .triage-badge')?.textContent?.trim() || '';
    const quote = document.querySelector('#triage-dock.open .triage-quote-inline')?.textContent?.trim() || '';
    const opts = Array.from(document.querySelectorAll('#triage-dock.open [data-triage]')).map((el, idx) => ({
      idx,
      action: el.getAttribute('data-triage'),
      disabled: el.hasAttribute('disabled'),
      label: el.querySelector('b')?.textContent?.trim() || '',
      tag: el.querySelector('span:last-child')?.textContent?.trim() || '',
    }));
    return { badge, quote, opts };
  });
  if (!info.opts.length) return 'none';

  // Pick smartly: for symptom_consult match symptoms to right medicine; for counsel_check pick safe advice; else first enabled dispense/pos_hold/cut_price
  let chosen = null;
  if (info.badge.includes('SYMPTOM CONSULT')) {
    const q = info.quote.toLowerCase();
    let keyword = 'painaway';
    if (q.includes('tension headache') || q.includes('stiff neck')) keyword = 'painaway';
    else if (q.includes('hot and achy') || q.includes('temperature spike')) keyword = 'feverease';
    else if (q.includes('evening chills') || q.includes('surulere rains')) keyword = 'malaguard';
    else if (q.includes('cough')) keyword = 'coughcalm';
    else if (q.includes('acid') || q.includes('suya') || q.includes('breastbone')) keyword = 'stomacare';
    else if (q.includes('three-year-old') || q.includes('teething')) keyword = 'kidease';
    else if (q.includes('iron sheet') || q.includes('forearm') || q.includes('dress it')) keyword = 'wounda';
    else if (q.includes('rebuild strength') || q.includes('legs still feel weak')) keyword = 'vitaboost';
    else if (q.includes('blood-pressure') || q.includes('cuff')) keyword = 'bp-steady';
    else if (q.includes('throat infection')) keyword = 'clavumed';
    else if (q.includes('refrigerated') || q.includes('2–8')) keyword = 'chillvial';
    chosen = info.opts.find((o) => !o.disabled && o.label.toLowerCase().includes(keyword));
  } else if (info.badge.includes('COUNSEL')) {
    chosen = info.opts.find((o) => !o.disabled && o.tag.includes('Clinically Safe'));
  } else if (info.badge.includes('POS')) {
    chosen = info.opts.find((o) => !o.disabled && o.action === 'pos_hold') || info.opts.find((o) => !o.disabled);
  } else if (info.badge.includes('RX DILEMMA')) {
    chosen = info.opts.find((o) => !o.disabled && o.action === 'unprescribed_rx_refuse');
  }
  if (!chosen) {
    chosen = info.opts.find((o) => !o.disabled && o.action !== 'decline') || info.opts.find((o) => !o.disabled);
  }
  if (!chosen) return 'blocked';

  await page.locator(`#triage-dock.open [data-triage]`).nth(chosen.idx).click();
  await page.waitForTimeout(450);
  return `${info.badge} -> ${chosen.label}`;
}

async function snap(page, fname) {
  await page.screenshot({ path: path.join(OUT_DIR, fname), type: 'jpeg', quality: 82 });
}

async function runProfile(browser, profile) {
  const { name, prefix, contextOptions } = profile;
  const issues = [];
  const consoleErrors = [];
  const pageErrors = [];
  const metrics = {};

  console.log(`\n====================================================`);
  console.log(`=== STARTING ${name} E2E PLAYTEST (${contextOptions.viewport.width}x${contextOptions.viewport.height}) ===`);
  console.log(`====================================================`);

  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.error(`[${prefix} CONSOLE ERR] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
    console.error(`[${prefix} PAGE ERR] ${err.message}`);
  });

  try {
    // 1. Fresh boot & Title Screen
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.title-overlay-host.open #title-start', { timeout: 10000 });
    await page.waitForTimeout(500);
    metrics.title = await auditLayout(page, `${prefix}:title`, issues);
    await snap(page, `${prefix}-01-title.jpg`);
    console.log(`[${prefix}] 01 Title OK (${metrics.title.viewport})`);

    // 2. Story Theatre Day 1 Opening
    await page.locator('#title-start').click();
    await page.waitForSelector('.story-theatre-host.open .st-card', { timeout: 8000 });
    await page.waitForTimeout(350);
    metrics.story = await auditLayout(page, `${prefix}:story`, issues);
    await snap(page, `${prefix}-02-story.jpg`);
    const storyCleared = await advanceStoryTheatreIfOpen(page);
    if (!storyCleared) issues.push(`[${prefix}:story] Story theatre did not close cleanly`);
    console.log(`[${prefix}] 02 Story Theatre OK`);

    // 3. Day 1 Morning Prep
    await page.waitForSelector('#prep-dock.open .prep-ribbon', { timeout: 8000 });
    await page.waitForTimeout(350);
    metrics.prep = await auditLayout(page, `${prefix}:prep`, issues);
    await snap(page, `${prefix}-03-prep.jpg`);

    // Cycle a policy pill and trigger Restock
    const cashBeforeRestock = await page.locator('#bc-cash').textContent();
    await page.locator('#prep-cycle-stance').click();
    await page.waitForTimeout(150);
    await page.locator('#prep-cycle-stance').click();
    await page.waitForTimeout(150);
    await page.locator('#prep-cycle-stance').click(); // back to FAIR
    await page.locator('#prep-restock').click();
    await page.waitForTimeout(1500);
    const cashAfterRestock = await page.locator('#bc-cash').textContent();
    console.log(`[${prefix}] 03 Morning Prep OK (cash restock: ${cashBeforeRestock} -> ${cashAfterRestock})`);

    // Lift shutter to start Day 1 live shift
    await page.locator('#prep-open').click();
    await page.waitForTimeout(450);

    // 4. Play Day 1 active gameplay: serve customers, test MAS, Casebook, Invest, finish Day 1
    let servedActions = [];
    let triageShotTaken = false;
    let masTested = false;
    let casebookTested = false;
    let investTested = false;

    for (let step = 0; step < 65; step++) {
      // Check if Day 1 Closed modal opened
      const modalText = await page.evaluate(() => {
        const m = document.querySelector('.sim-modal-host.open .sim-modal');
        return m ? m.textContent || '' : '';
      });
      if (modalText.includes('DAY 1 CLOSED')) {
        break;
      }
      // Handle unexpected story theatre if any
      if (await page.locator('.story-theatre-host.open').count()) {
        await advanceStoryTheatreIfOpen(page);
        continue;
      }

      const triageOpen = await page.locator('#triage-dock.open .triage-tray').count();
      if (triageOpen) {
        if (!triageShotTaken) {
          triageShotTaken = true;
          metrics.triage = await auditLayout(page, `${prefix}:triage`, issues);
          await snap(page, `${prefix}-04-triage.jpg`);
          console.log(`[${prefix}] 04 Triage captured`);
        }

        // Test MAS modal once mid-day
        if (!masTested && servedActions.length >= 1) {
          masTested = true;
          await page.locator('#bc-mas').click();
          await page.waitForSelector('.sim-modal-host.open .mas-tray', { timeout: 5000 });
          await page.waitForTimeout(250);
          metrics.mas = await auditLayout(page, `${prefix}:mas`, issues);
          const quickBtn = page.locator('.sim-modal-host.open .mas-quick-btn');
          if (await quickBtn.count()) {
            await quickBtn.click();
            await page.waitForTimeout(250);
          }
          await snap(page, `${prefix}-05-mas.jpg`);
          const approveBtn = page.locator('.sim-modal-host.open .mas-actions button').first();
          await approveBtn.click();
          await page.waitForTimeout(300);
          console.log(`[${prefix}] 05 MAS Inspector OK`);
          continue;
        }

        // Test Casebook modal once
        if (!casebookTested && servedActions.length >= 2) {
          casebookTested = true;
          await page.locator('#bc-casebook').click();
          await page.waitForSelector('.sim-modal-host.open #m-close', { timeout: 5000 });
          await page.waitForTimeout(250);
          metrics.casebook = await auditLayout(page, `${prefix}:casebook`, issues);
          await snap(page, `${prefix}-06-casebook.jpg`);
          await page.locator('.sim-modal-host.open #m-close').click();
          await page.waitForTimeout(250);
          console.log(`[${prefix}] 06 Casebook OK`);
          continue;
        }

        // Test Invest modal + sticky header scroll + upgrade purchase once
        if (!investTested && servedActions.length >= 3) {
          investTested = true;
          await page.locator('#bc-invest').click();
          await page.waitForSelector('.sim-modal-host.open #m-close', { timeout: 5000 });
          await page.waitForTimeout(250);
          metrics.invest = await auditLayout(page, `${prefix}:invest`, issues);
          // Scroll modal down & verify sticky close stays visible in viewport
          const closeBefore = await page.locator('.sim-modal-host.open #m-close').boundingBox();
          await page.evaluate(() => {
            const m = document.querySelector('.sim-modal-host.open .sim-modal');
            if (m) m.scrollTop = m.scrollHeight;
          });
          await page.waitForTimeout(200);
          const closeAfter = await page.locator('.sim-modal-host.open #m-close').boundingBox();
          if (!closeAfter || closeAfter.y < 0 || closeAfter.y > contextOptions.viewport.height) {
            issues.push(`[${prefix}:invest] Sticky Close button scrolled out of view: before=${JSON.stringify(closeBefore)} after=${JSON.stringify(closeAfter)}`);
          }
          // Buy carry upgrade if enabled
          const carryBtn = page.locator('.sim-modal-host.open [data-buy="upgrade:carry"]');
          if ((await carryBtn.count()) && (await carryBtn.isEnabled())) {
            await carryBtn.click();
            await page.waitForTimeout(250);
          }
          await snap(page, `${prefix}-07-invest.jpg`);
          await page.locator('.sim-modal-host.open #m-close').click();
          await page.waitForTimeout(250);
          console.log(`[${prefix}] 07 Invest & Sticky Header OK`);
          continue;
        }

        // Serve the front customer
        const actionDesc = await pickSmartTriageOption(page);
        if (actionDesc === 'restock') {
          const rackTxt = await page.locator('#shelf-rack').innerText();
          console.log(`[${prefix}] Restocked -> ${rackTxt.replace(/\n+/g, ' ')}`);
        } else if (actionDesc !== 'none') {
          servedActions.push(actionDesc);
          const hudServed = await page.locator('#bc-served').textContent();
          const hudTrust = await page.locator('#bc-trust').textContent();
          console.log(`[${prefix}] Action #${servedActions.length}: ${actionDesc} (Served=${hudServed}, Trust=${hudTrust})`);
        }
      } else {
        if (step % 10 === 9) {
          const dbg = await page.evaluate(() => ({
            served: document.querySelector('#bc-served')?.textContent,
            clock: document.querySelector('#bc-clock')?.textContent,
            obj: document.querySelector('#bc-obj-text')?.textContent,
            queueHint: document.querySelector('#bc-queue-hint')?.textContent,
          }));
          console.log(`[${prefix}] Waiting step=${step}: ${JSON.stringify(dbg)}`);
        }
        await page.waitForTimeout(600);
      }
    }

    // If Day 1 didn't hit 6 serves yet, close via CLOSE SHUTTER if visible
    const day1ModalVisible = await page.locator('.sim-modal-host.open #m-next').count();
    if (!day1ModalVisible) {
      const closeDayBtn = page.locator('#bc-close-day');
      if ((await closeDayBtn.count()) && (await closeDayBtn.isVisible())) {
        await closeDayBtn.click();
      }
      await page.waitForSelector('.sim-modal-host.open #m-next', { timeout: 12000 });
    }
    await page.waitForTimeout(300);

    // 5. Audit Day 1 Closed Ledger modal
    const triageBehindModal = await page.locator('#triage-dock.open').count();
    if (triageBehindModal > 0) {
      issues.push(`[${prefix}:day1-closed] Counter triage dock stayed open behind Day 1 Closed modal!`);
    }
    metrics.day1Closed = await auditLayout(page, `${prefix}:day1-closed`, issues);
    await snap(page, `${prefix}-08-day1-closed.jpg`);
    console.log(`[${prefix}] 08 Day 1 Closed Ledger OK (served actions=${servedActions.length})`);

    // 6. Transition to Day 2 Morning Prep
    await page.locator('.sim-modal-host.open #m-next').click();
    await page.waitForTimeout(400);
    // Advance Day 2 morning story beat if one fired (e.g., Sade beat)
    await advanceStoryTheatreIfOpen(page);
    await page.waitForSelector('#prep-dock.open .prep-ribbon', { timeout: 8000 });
    await page.waitForTimeout(350);
    metrics.day2Prep = await auditLayout(page, `${prefix}:day2-prep`, issues);
    await snap(page, `${prefix}-09-day2-prep.jpg`);
    console.log(`[${prefix}] 09 Day 2 Morning Prep OK`);

    // 7. Lift Day 2 Shutter & verify Day 1 Closed does NOT re-trigger
    await page.locator('#prep-open').click();
    await page.waitForTimeout(2500);
    const staleDay1 = await page.evaluate(() => {
      const m = document.querySelector('.sim-modal-host.open .sim-modal');
      return m ? (m.textContent || '').includes('DAY 1 CLOSED') : false;
    });
    if (staleDay1) {
      issues.push(`[${prefix}:day2-live] Stale DAY 1 CLOSED modal re-triggered during active Day 2!`);
    }

    // Cycle Sade duty, camera, and audio buttons
    await page.locator('#bc-sade-role').click();
    await page.waitForTimeout(150);
    await page.locator('#bc-cam').click();
    await page.waitForTimeout(250);
    await page.locator('#bc-cam').click();
    await page.waitForTimeout(250);
    metrics.day2Live = await auditLayout(page, `${prefix}:day2-live`, issues);
    await snap(page, `${prefix}-10-day2-live.jpg`);
    console.log(`[${prefix}] 10 Day 2 Live OK`);

    // 8. Reload persistence check: Continue Day 2 button appears
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.title-overlay-host.open #title-continue', { timeout: 8000 });
    const continueText = await page.locator('#title-continue').textContent();
    console.log(`[${prefix}] 11 Save Persistence OK ("${continueText?.trim()}")`);
  } catch (err) {
    issues.push(`[${prefix}:FATAL] ${err instanceof Error ? err.message : String(err)}`);
    try {
      await snap(page, `${prefix}-error.jpg`);
    } catch (_) {}
  } finally {
    await context.close();
  }

  return {
    name,
    viewport: `${contextOptions.viewport.width}x${contextOptions.viewport.height}`,
    consoleErrors,
    pageErrors,
    issues,
    metrics,
    passed: consoleErrors.length === 0 && pageErrors.length === 0 && issues.length === 0,
  };
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROMIUM_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const results = [];
  try {
    results.push(
      await runProfile(browser, {
        name: 'PC Desktop',
        prefix: 'pc',
        contextOptions: {
          viewport: { width: 1280, height: 800 },
          deviceScaleFactor: 1,
        },
      })
    );
    results.push(
      await runProfile(browser, {
        name: 'Mobile Landscape Full',
        prefix: 'ml',
        contextOptions: {
          viewport: { width: 844, height: 390 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 2,
        },
      })
    );
    results.push(
      await runProfile(browser, {
        name: 'Mobile Landscape Browser-Chrome',
        prefix: 'ml320',
        contextOptions: {
          viewport: { width: 740, height: 320 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 2,
        },
      })
    );
    results.push(
      await runProfile(browser, {
        name: 'Mobile Portrait Browser-Chrome',
        prefix: 'mp',
        contextOptions: {
          viewport: { width: 390, height: 664 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 2,
        },
      })
    );
  } finally {
    await browser.close();
  }

  const summary = {
    url: URL,
    timestamp: new Date().toISOString(),
    allPassed: results.every((r) => r.passed),
    results,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(summary, null, 2));
  console.log('\n================ SUMMARY ================');
  for (const r of results) {
    console.log(`${r.name} (${r.viewport}): ${r.passed ? 'PASS' : 'FAIL'} | consoleErr=${r.consoleErrors.length} pageErr=${r.pageErrors.length} issues=${r.issues.length}`);
    for (const iss of r.issues) console.log(`  - ${iss}`);
  }
  if (!summary.allPassed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
