/**
 * The phone HUD composition gate.
 *
 * The brief: on a cheap Android phone (320x568) and an iPhone (390x844, notch
 * and home indicator), the chips, the tutorial strip, the trading-hours row,
 * the stance panel, the hint bar and the INVEST pad must never collide, every
 * control must be at least 44x44 CSS px, the drawer and the day ledger must
 * scroll instead of clipping, and none of that chrome may cover the point the
 * player is standing on (the camera always frames the player; the HUD must not
 * take that away).
 *
 * Method: WebKit (the engine the game ships to on iOS) at every viewport in the
 * brief, with the real app running behind the HUD. Rectangles are read with
 * getBoundingClientRect, so transforms, safe-area insets and wrapping are all
 * included. The drawer and the ledger are the real components, opened through
 * the debug handle, not a fixture of their markup.
 *
 *   node scripts/hud_fit.mjs                      # http://127.0.0.1:4173/
 *   node scripts/hud_fit.mjs http://127.0.0.1:5199/
 *
 * Exit code is non-zero if any assertion fails.
 */
import { webkit } from 'playwright';

const BASE = process.argv[2] || process.env.HUD_URL || 'http://127.0.0.1:4173/';

/** The five viewports in the brief, plus the iPhone with its insets applied. */
const CASES = [
  { label: '320x568', width: 320, height: 568 },
  { label: '360x800', width: 360, height: 800 },
  { label: '390x844', width: 390, height: 844 },
  { label: '430x932', width: 430, height: 932 },
  { label: '844x390', width: 844, height: 390 },
  // WebKit on desktop reports env(safe-area-inset-*) as 0. The HUD reads the
  // insets from four custom properties, so the notch can be simulated exactly
  // where it matters: the layout maths.
  { label: '390x844+notch', width: 390, height: 844, insets: { top: 47, right: 0, bottom: 34, left: 0 } },
];

const ZONES = [
  { id: 'dock', x: 0, z: -3.4 },
  { id: 'shelf-antimalarial', x: -3.2, z: -2.4 },
  { id: 'shelf-analgesic', x: -3.2, z: 0.6 },
  { id: 'shelf-antibiotic', x: 3.2, z: -2.4 },
  { id: 'shelf-cold-chain', x: 3.2, z: 0.6 },
  { id: 'counter', x: 0, z: 1.6 },
  { id: 'queue-slot', x: 0, z: 2.9 },
];

const SELECTORS = {
  chips: '#pharm-hud .topbar',
  tutorial: '#pharm-objective',
  hours: '#pharm-hours',
  stance: '#pharm-stance',
  hint: '#pharm-hud .hint',
  invest: '#pharm-invest-btn',
};

const round = (n) => Math.round(n * 10) / 10;
const fmt = (r) => (r ? `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}` : 'missing');

/** Overlap area of two rects, in px². Touching edges count as no overlap. */
function overlap(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0.5 && h > 0.5 ? w * h : 0;
}

function inside(pt, r, pad = 0) {
  return pt.x >= r.x + pad && pt.x <= r.x + r.width - pad && pt.y >= r.y + pad && pt.y <= r.y + r.height - pad;
}

const browser = await webkit.launch({ headless: true });
const failures = [];
const rows = [];

for (const c of CASES) {
  const context = await browser.newContext({
    viewport: { width: c.width, height: c.height },
    deviceScaleFactor: 1,
    isMobile: c.width < 600,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  const fail = (msg) => failures.push(`${c.label}: ${msg}`);

  await page.goto(`${BASE}?debug=1`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction('!!window.pharmChris', null, { timeout: 45000 });
  // The first-run premise card is the only thing between us and the HUD.
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    document.querySelector('#modal-start')?.click();
    document.querySelector('#modal-ok')?.click();
  });
  await page.waitForTimeout(500);

  if (c.insets) {
    await page.evaluate((insets) => {
      const hud = document.querySelector('#pharm-hud');
      hud.style.setProperty('--safe-top', `${insets.top}px`);
      hud.style.setProperty('--safe-right', `${insets.right}px`);
      hud.style.setProperty('--safe-bottom', `${insets.bottom}px`);
      hud.style.setProperty('--safe-left', `${insets.left}px`);
    }, c.insets);
    await page.waitForTimeout(120);
  }

  // ---------------------------------------------------------------- rects
  const base = await page.evaluate((SELECTORS) => {
    const read = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const rects = {};
    for (const [k, sel] of Object.entries(SELECTORS)) rects[k] = read(sel);
    const controls = [...document.querySelectorAll('#pharm-hud button, #pharm-hud input')]
      .filter((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.id || el.dataset.stance || el.textContent.trim().slice(0, 18),
          width: Math.round(r.width),
          height: Math.round(r.height),
        };
      });
    return {
      rects,
      controls,
      viewport: { width: innerWidth, height: innerHeight },
      docWidth: document.documentElement.scrollWidth,
      hudScrollWidth: document.querySelector('#pharm-hud').scrollWidth,
      hudText: {
        hint: document.querySelector('#hud-hint')?.textContent?.trim(),
        invest: document.querySelector('#hud-invest-hint')?.textContent?.trim(),
      },
    };
  }, SELECTORS);

  const names = Object.keys(base.rects);
  for (const n of names) if (!base.rects[n]) fail(`missing HUD element: ${n}`);
  const present = names.filter((n) => base.rects[n]);

  // No two chrome groups may share pixels.
  for (let i = 0; i < present.length; i++) {
    for (let j = i + 1; j < present.length; j++) {
      const a = base.rects[present[i]];
      const b = base.rects[present[j]];
      const area = overlap(a, b);
      if (area > 0) fail(`${present[i]} overlaps ${present[j]} by ${Math.round(area)} px² (${fmt(a)} vs ${fmt(b)})`);
    }
  }

  // Everything on screen, inside the viewport.
  for (const n of present) {
    const r = base.rects[n];
    if (r.x < -0.5 || r.y < -0.5 || r.x + r.width > base.viewport.width + 0.5 || r.y + r.height > base.viewport.height + 0.5) {
      fail(`${n} leaves the viewport: ${fmt(r)} in ${base.viewport.width}x${base.viewport.height}`);
    }
  }
  if (base.docWidth > base.viewport.width + 1) fail(`page scrolls sideways: ${base.docWidth} > ${base.viewport.width}`);
  if (base.hudScrollWidth > base.viewport.width + 1) fail(`HUD scrolls sideways: ${base.hudScrollWidth} > ${base.viewport.width}`);

  // 44 x 44 for every control the player can hit without opening anything.
  for (const ctl of base.controls) {
    if (ctl.width < 44 || ctl.height < 44) fail(`tap target ${ctl.id} is ${ctl.width}x${ctl.height} (< 44x44)`);
  }

  // ------------------------------------------------------- player clearance
  const clearance = await page.evaluate((ZONES) => {
    const p = window.pharmChris;
    p.director.paused = true;
    const vp = p.director.viewport;
    const cam = vp.camera;
    const sels = ['#pharm-hud .topbar', '#pharm-objective', '#pharm-hours', '#pharm-stance', '#pharm-hud .hint', '#pharm-invest-btn'];
    const rects = sels.map((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const out = [];
    const spawn = { x: p.director.player.position.x, z: p.director.player.position.z };
    for (const z of ZONES) {
      p.director.player.position.set(z.x, 0, z.z);
      for (let i = 0; i < 90; i++) vp.updateCameraFollow(p.director.player.position, 0.1);
      cam.updateMatrixWorld(true);
      const v = cam.position.clone().set(z.x, 0, z.z).project(cam);
      const pt = { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
      const hit = rects.findIndex((r) => pt.x >= r.x && pt.x <= r.x + r.width && pt.y >= r.y && pt.y <= r.y + r.height);
      out.push({
        id: z.id,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        onScreen: pt.x >= 0 && pt.x <= innerWidth && pt.y >= 0 && pt.y <= innerHeight,
        covered: hit >= 0 ? sels[hit] : null,
      });
    }
    p.director.player.position.set(spawn.x, 0, spawn.z);

    // How much of the floor the camera frames sits under chrome, by sampling
    // the projected walkable rect on a grid (robust to overlapping HUD rects).
    const b = vp.bounds;
    const corners = [];
    for (const x of [b.minX, b.maxX]) for (const z of [b.minZ, b.maxZ]) {
      const v = cam.position.clone().set(x, 0, z).project(cam);
      corners.push({ x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight });
    }
    const bx = {
      x: Math.max(0, Math.min(...corners.map((q) => q.x))),
      y: Math.max(0, Math.min(...corners.map((q) => q.y))),
      right: Math.min(innerWidth, Math.max(...corners.map((q) => q.x))),
      bottom: Math.min(innerHeight, Math.max(...corners.map((q) => q.y))),
    };
    let samples = 0;
    let covered = 0;
    const N = 24;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const sx = bx.x + ((bx.right - bx.x) * i) / N;
        const sy = bx.y + ((bx.bottom - bx.y) * j) / N;
        samples++;
        if (rects.some((r) => sx >= r.x && sx <= r.x + r.width && sy >= r.y && sy <= r.y + r.height)) covered++;
      }
    }
    return {
      zones: out,
      floor: { x: Math.round(bx.x), y: Math.round(bx.y), right: Math.round(bx.right), bottom: Math.round(bx.bottom) },
      floorCovered: covered / samples,
      roomFill: vp.roomFill,
      playerPx: Math.round(vp.playerPixels(0, 0.2)),
    };
  }, ZONES);

  for (const z of clearance.zones) {
    if (!z.onScreen) fail(`zone ${z.id} projects off screen at ${z.x},${z.y}`);
    if (z.covered) fail(`zone ${z.id} is under ${z.covered} at ${z.x},${z.y}`);
  }
  if (clearance.floorCovered > 0.35) {
    fail(`HUD covers ${Math.round(clearance.floorCovered * 100)}% of the framed floor (cap 35%)`);
  }

  // Free band: the vertical gap between the top cluster and the bottom rail.
  const topBottom = Math.max(...['chips', 'tutorial'].map((n) => base.rects[n].y + base.rects[n].height));
  const railTop = Math.min(...['hint', 'hours', 'stance', 'invest'].map((n) => base.rects[n].y));
  const freeBand = railTop - topBottom;
  const freeShare = freeBand / base.viewport.height;

  // -------------------------------------------------- grown-content stress
  // Longest realistic tutorial banner and the market-move note line, both
  // present at once. Wrapping must not push the chrome into its neighbours.
  const grown = await page.evaluate(() => {
    const objective = document.querySelector('#pharm-objective');
    objective.querySelector('span').textContent = 'STOCK THE COLD CHAIN SHELF BEFORE THE EVENING RUSH ARRIVES';
    const note = document.querySelector('#pharm-stance-note');
    note.textContent = 'GreenCross price war −8% · premium · +18% · goodwill down';
    note.classList.add('cond');
    const read = (sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return {
      chips: read('#pharm-hud .topbar'),
      tutorial: read('#pharm-objective'),
      hours: read('#pharm-hours'),
      stance: read('#pharm-stance'),
      hint: read('#pharm-hud .hint'),
      invest: read('#pharm-invest-btn'),
      viewport: { width: innerWidth, height: innerHeight },
    };
  });
  const grownNames = ['chips', 'tutorial', 'hours', 'stance', 'hint', 'invest'];
  for (let i = 0; i < grownNames.length; i++) {
    for (let j = i + 1; j < grownNames.length; j++) {
      const area = overlap(grown[grownNames[i]], grown[grownNames[j]]);
      if (area > 0) fail(`grown content: ${grownNames[i]} overlaps ${grownNames[j]} by ${Math.round(area)} px²`);
    }
  }
  for (const n of grownNames) {
    const r = grown[n];
    if (r.x < -0.5 || r.y < -0.5 || r.x + r.width > grown.viewport.width + 0.5 || r.y + r.height > grown.viewport.height + 0.5) {
      fail(`grown content: ${n} leaves the viewport (${fmt(r)})`);
    }
  }

  // ---------------------------------------------------------------- drawer
  const drawer = await page.evaluate(() => {
    const p = window.pharmChris;
    // Stress the real component: worst-case numbers, every licence owned.
    const s = p.run.state;
    s.cash = 987654321;
    s.debt = 4280000;
    s.day = 90;
    s.licenses = [1, 2, 3, 4, 5, 6];
    for (const role of Object.keys(s.employees)) s.employees[role].count = s.employees[role].count || 1;
    p.hud.toggleDrawer(true);
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const panel = document.querySelector('#pharm-drawer');
      const body = document.querySelector('#pharm-drawer-body');
      const pr = panel.getBoundingClientRect();
      const br = body.getBoundingClientRect();
      const cards = [...body.querySelectorAll('.card')];
      const last = cards[cards.length - 1];
      const before = {
        scrollTop: body.scrollTop,
        scrollHeight: body.scrollHeight,
        clientHeight: body.clientHeight,
        scrollWidth: body.scrollWidth,
        clientWidth: body.clientWidth,
      };
      body.scrollTop = body.scrollHeight;
      const lastRect = last.getBoundingClientRect();
      const controls = [...panel.querySelectorAll('button, input')]
        .filter((el) => {
          const cs = getComputedStyle(el);
          return cs.display !== 'none' && el.getBoundingClientRect().width > 0;
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { id: el.id || el.textContent.trim().slice(0, 16), width: Math.round(r.width), height: Math.round(r.height) };
        });
      const out = {
        rect: { x: pr.x, y: pr.y, width: pr.width, height: pr.height },
        body: { x: br.x, y: br.y, width: br.width, height: br.height },
        ...before,
        reachedBottom: lastRect.bottom <= br.bottom + 2 && lastRect.top >= br.top - 2,
        lastCard: [...cards].length,
        controls,
        maxScroll: body.scrollHeight - body.clientHeight,
        scrolledTo: body.scrollTop,
      };
      p.hud.toggleDrawer(false);
      resolve(out);
    })));
  });

  if (!(drawer.rect.x >= -0.5 && drawer.rect.x + drawer.rect.width <= base.viewport.width + 0.5)) {
    fail(`drawer leaves the viewport horizontally (${fmt(drawer.rect)})`);
  }
  if (drawer.clientHeight <= 0) fail('drawer body has no height');
  if (drawer.scrollWidth > drawer.clientWidth + 1) {
    fail(`drawer scrolls sideways: ${drawer.scrollWidth} > ${drawer.clientWidth}`);
  }
  if (drawer.scrollHeight > drawer.clientHeight + 1) {
    if (drawer.maxScroll <= 0) fail('drawer overflows but cannot scroll');
    if (drawer.scrolledTo < drawer.maxScroll - 1) fail(`drawer stopped at ${drawer.scrolledTo}/${drawer.maxScroll}`);
    if (!drawer.reachedBottom) fail('last drawer card is unreachable after scrolling');
  }
  for (const ctl of drawer.controls) {
    if (ctl.width < 44 || ctl.height < 44) fail(`drawer control ${ctl.id} is ${ctl.width}x${ctl.height} (< 44x44)`);
  }

  // ------------------------------------------------------------ day ledger
  const report = await page.evaluate(() => {
    const p = window.pharmChris;
    p.hud.showDayReport({
      day: 90,
      served: 128,
      revenue: 123456789,
      cogs: 98765432,
      wages: 1234567,
      overhead: 987654,
      net: 21699136,
      debtRepaid: 13019481,
      cashAfter: 987654321,
      debtAfter: 4280000,
      trust: 72,
      bankrupt: false,
    });
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.querySelector('#pharm-day-report');
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const before = { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
      // Prove the container can scroll when the ledger outgrows the screen:
      // squeeze it to 45% of its max height and check the last line comes back.
      const maxH = parseFloat(cs.maxHeight) || r.height;
      el.style.maxHeight = `${Math.round(maxH * 0.45)}px`;
      const squeezed = { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
      el.scrollTop = el.scrollHeight;
      const scrolledTo = el.scrollTop;
      const last = el.lastElementChild.getBoundingClientRect();
      const r2 = el.getBoundingClientRect();
      const reachedBottom = last.bottom <= r2.bottom + 2;
      el.style.maxHeight = '';
      el.scrollTop = 0;
      const out = {
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        overflowY: cs.overflowY,
        ...before,
        squeezed,
        scrolledTo,
        scrollable: squeezed.scrollHeight > squeezed.clientHeight + 1 && scrolledTo > 0,
        reachedBottom,
      };
      el.classList.remove('open');
      resolve(out);
    })));
  });

  if (Math.round(report.rect.x) < 0 || Math.round(report.rect.y) < 0 ||
      Math.round(report.rect.x + report.rect.width) > base.viewport.width ||
      Math.round(report.rect.y + report.rect.height) > base.viewport.height) {
    fail(`day report leaves the viewport: ${fmt(report.rect)}`);
  }
  if (report.scrollWidth > report.clientWidth + 1) fail(`day report scrolls sideways: ${report.scrollWidth} > ${report.clientWidth}`);
  if (report.overflowY !== 'auto') fail(`day report overflow-y is ${report.overflowY}, expected auto`);
  if (!report.scrollable) fail('day report cannot scroll when its content grows');
  if (!report.reachedBottom) fail('day report last line is unreachable when squeezed');

  // ----------------------------------------------------------------- color
  if (errors.length) fail(`console/page error: ${errors[0]}`);

  rows.push({
    label: c.label,
    rects: base.rects,
    freeBand,
    freeShare,
    clearance,
    drawer,
    report,
    controls: base.controls.length,
    errors: errors.length,
  });

  await context.close();
}

await browser.close();

// ------------------------------------------------------------------- output
const pad = (s, n) => String(s).padEnd(n);
console.log('');
console.log('Pharm Chris — phone HUD fit');
console.log(`WebKit · ${BASE}`);
console.log('');
for (const row of rows) {
  console.log(`${row.label}`);
  for (const [k, r] of Object.entries(row.rects)) {
    console.log(`  ${pad(k, 9)} ${fmt(r)}`);
  }
  console.log(
    `  free band ${row.freeBand}px (${Math.round(row.freeShare * 100)}%) · ` +
    `zones ${row.clearance.zones.filter((z) => !z.covered && z.onScreen).length}/${row.clearance.zones.length} clear · ` +
    `floor under HUD ${Math.round(row.clearance.floorCovered * 100)}% · ` +
    `player ${row.clearance.playerPx}px · room fill ${row.clearance.roomFill.toFixed(2)}`
  );
  console.log(
    `  drawer ${row.drawer.scrollHeight}/${row.drawer.clientHeight}px (w ${row.drawer.scrollWidth}/${row.drawer.clientWidth}) · ` +
    `ledger ${row.report.scrollHeight}/${row.report.clientHeight}px · ${row.controls} controls >=44`
  );
  console.log(`  zone x,y: ${row.clearance.zones.map((z) => `${z.id} ${z.x},${z.y}${z.covered ? ' COVERED' : ''}`).join(' · ')}`);
  console.log('');
}

if (failures.length) {
  console.log(`FAIL — ${failures.length} problem${failures.length === 1 ? '' : 's'}`);
  for (const f of failures) console.log(`  - ${f}`);
  console.log('');
  process.exitCode = 1;
} else {
  console.log(`PASS — ${rows.length} viewports, ${rows.length * Object.keys(rows[0].rects).length} rects, no overlap, no clipped control`);
  console.log('');
  process.exitCode = 0;
}
