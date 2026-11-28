/**
 * WebKit (Safari engine) portrait pass.
 *
 * Why this exists: `toDataURL` on a `preserveDrawingBuffer` canvas is the one call in
 * P5 that can silently return a blank frame on Safari, and the portrait card's fallback
 * (a monogram) looks like a deliberate design choice rather than a failure. A pass that
 * only eyeballs a screenshot cannot tell the two apart, so this measures the pixels.
 *
 * It also asserts something the jsdom tests structurally cannot: that the four
 * expressions produce four *different* images for every look. `applyExpression` moving
 * named parts is not the same claim as those parts being visible in the frame.
 *
 * Usage:
 *   npm run dev                       # or a preview server on :4173
 *   node scripts/webkit-portrait-pass.mjs [baseUrl]
 *
 * Exit code 0 = every look renders four distinct, fully opaque portraits, page boots
 * clean. Exit code 1 = at least one defect; the report names it.
 */
import { webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:5173/?debug=1';
const OUT = process.env.PORTRAIT_PASS_OUT ?? path.resolve('instabox-proof/webkit-portrait-pass');
const LOOKS = Number(process.env.PORTRAIT_PASS_LOOKS ?? 48);

fs.mkdirSync(OUT, { recursive: true });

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

const logs = [];
page.on('console', (m) => logs.push({ type: m.type(), text: m.text().slice(0, 300) }));
page.on('pageerror', (e) => logs.push({ type: 'pageerror', text: String(e).slice(0, 400) }));

await page.goto(BASE, { waitUntil: 'load', timeout: 60_000 });
await page.waitForTimeout(6_000); // the arcade loop needs frames, not just a load event

const boot = await page.evaluate(() => {
  const canvases = [...document.querySelectorAll('canvas')];
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
  const c = canvases[0];
  return {
    canvasCount: canvases.length,
    canvasSize: c ? [c.width, c.height, c.clientWidth, c.clientHeight] : null,
    webgl: gl ? gl.getParameter(gl.VERSION) : null,
    innerHeight: window.innerHeight,
    clientHeight: document.documentElement.clientHeight,
    bodyScroll: [document.body.scrollWidth, document.body.scrollHeight],
    dpr: window.devicePixelRatio,
    hud: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 240),
  };
});

await page.screenshot({ path: path.join(OUT, 'boot-390x844.png') });

const matrix = await page.evaluate(async (count) => {
  const P = await import('/src/ui/arcade/kit/portrait.ts');
  const L = await import('/src/ui/arcade/kit/look.ts');
  const studio = new P.PortraitStudio();
  const moods = ['Patient', 'Dramatic', 'Desperate', 'Haggling'];

  const measure = (dataUrl) =>
    new Promise((resolve) => {
      const img = new Image();
      img.src = dataUrl;
      img.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let covered = 0;
        let transparentCols = 0;
        for (let x = 0; x < cv.width; x++) {
          let colCovered = 0;
          for (let y = 0; y < cv.height; y++) {
            if (d[(y * cv.width + x) * 4 + 3] > 8) colCovered++;
          }
          if (colCovered === 0) transparentCols++;
          covered += colCovered;
        }
        resolve({
          width: img.width,
          height: img.height,
          coverage: +(covered / (cv.width * cv.height)).toFixed(4),
          emptyColumns: transparentCols,
        });
      };
    });

  const rows = [];
  for (let i = 0; i < count; i++) {
    const id = `cust-${String(i).padStart(3, '0')}`;
    const look = L.customerLook({ id });
    const shots = {};
    const t0 = performance.now();
    for (const mood of moods) {
      const p = studio.portraitFor(look, mood);
      shots[mood] = p ? p.dataUrl : null;
    }
    const ms = +(performance.now() - t0).toFixed(0);
    const urls = Object.values(shots);
    const distinct = new Set(urls.filter(Boolean)).size;
    const stats = urls[0] ? await measure(urls[0]) : null;
    rows.push({
      id,
      headpiece: look.headpiece ?? null,
      distinct,
      bytes: urls[0] ? urls[0].length : 0,
      msPerFour: ms,
      coverage: stats?.coverage ?? null,
      emptyColumns: stats?.emptyColumns ?? null,
      nullPortraits: urls.filter((u) => !u).length,
    });
  }
  return rows;
}, LOOKS);

const errors = logs.filter((l) => l.type === 'error' || l.type === 'pageerror');
const blind = matrix.filter((r) => r.distinct < 4 || r.nullPortraits > 0);
const holed = matrix.filter((r) => (r.emptyColumns ?? 0) > 0);
const banded = holed.map((r) => r.emptyColumns).filter((n) => n > 0);

const report = {
  at: new Date().toISOString(),
  base: BASE,
  engine: 'WebKit (Playwright)',
  boot,
  totals: {
    looks: matrix.length,
    blind,
    looksWithEmptyBand: holed.length,
    emptyColumnRange: banded.length ? [Math.min(...banded), Math.max(...banded)] : [0, 0],
    consoleErrors: errors.length,
    medianMsPerFour: matrix.map((r) => r.msPerFour).sort((a, b) => a - b)[Math.floor(matrix.length / 2)],
    medianBytes: matrix.map((r) => r.bytes).sort((a, b) => a - b)[Math.floor(matrix.length / 2)],
  },
  verdict: {
    bootClean: errors.length === 0 && boot.canvasCount > 0 && !!boot.webgl && boot.innerHeight === boot.clientHeight,
    everyLookHasFourFaces: blind.length === 0,
    noTransparentBand: holed.length === 0,
  },
  rows: matrix,
  errors,
};

fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ boot: report.boot, totals: report.totals, verdict: report.verdict, blind: blind.map((b) => `${b.id}:${b.headpiece}:${b.distinct}`) }, null, 2));

await browser.close();
process.exit(Object.values(report.verdict).every(Boolean) ? 0 : 1);
