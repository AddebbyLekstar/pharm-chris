/**
 * P4 close-out probe: does environment (image-based) light fill the shadows that
 * exposure cannot lift?
 *
 * `docs/VERIFICATION.md` (2026-11-26, task 4) recorded p05 12 against ref-B's 50 and
 * reasoned the fix is bounce light. Ambient is capped at 0.12 by the spec and the
 * punctual rig is full (one directional + pendant + fridge), so the only unshadowed
 * fill left in the contract is `scene.environmentIntensity`. This probe sets it live,
 * one value per still, and measures the same interior crop the grade A/B used, so the
 * number is comparable to the record rather than a new metric.
 *
 *   node scripts/p4-fill-probe.mjs [--url http://127.0.0.1:4173/] [--values 0.26,0.34,0.42,0.5]
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const URL_BASE = argOf('--url', 'http://127.0.0.1:4173/');
const VALUES = argOf('--values', '0.26,0.34,0.42,0.5')
  .split(',')
  .map(Number)
  .filter((n) => Number.isFinite(n));
const OUT = './docs/art';
fs.mkdirSync(OUT, { recursive: true });

/** Minimal PNG decoder: 8-bit RGB/RGBA, non-interlaced (Playwright output). */
function decodePng(buffer) {
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error(`unsupported bit depth ${data[8]}`);
      if (data[12] !== 0) throw new Error('interlaced PNG not supported');
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : null;
  if (!channels) throw new Error(`unsupported colour type ${colorType}`);
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
  }
  return { width, height, channels, data: out };
}

/** Interior crop only: the cutaway's dark margin otherwise owns the p05. */
function stats(png, crop = [0.2, 0.8, 0.2, 0.8]) {
  const { width, height, channels, data } = png;
  const x0 = Math.floor(width * crop[0]);
  const x1 = Math.floor(width * crop[1]);
  const y0 = Math.floor(height * crop[2]);
  const y1 = Math.floor(height * crop[3]);
  const n = (x1 - x0) * (y1 - y0);
  const hist = new Array(256).fill(0);
  let sum = 0;
  let clipped = 0;
  let rSum = 0;
  let bSum = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const o = (y * width + x) * channels;
      const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
      sum += l;
      rSum += data[o];
      bSum += data[o + 2];
      if (l > 250) clipped++;
      hist[Math.min(255, Math.max(0, Math.round(l)))]++;
    }
  }
  const pct = (q) => {
    const target = q * n;
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= target) return b;
    }
    return 255;
  };
  return {
    mean: +(sum / n).toFixed(1),
    p05: pct(0.05),
    p50: pct(0.5),
    p95: pct(0.95),
    clippedPct: +((clipped / n) * 100).toFixed(2),
    warmRB: +((rSum - bSum) / n).toFixed(1),
  };
}

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200));
});

await page.goto(`${URL_BASE}?mode=arcade&debug=1&quality=high`, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.removeItem('pharm_chris_run_v2'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction('!!window.pharmChris', null, { timeout: 40000 });
await page.waitForTimeout(4000);
await page.evaluate(() => {
  const hide = (sel) => {
    for (const el of document.querySelectorAll(sel)) el.setAttribute('style', 'display:none !important');
  };
  const hud = document.getElementById('pharm-hud');
  if (hud) hud.style.display = 'none';
  hide('#sim-mode-switcher, #arcade-joystick, .joystick, #pharm-toasts, #pharm-objective, #pharm-invest-btn, .hint');
});

const rows = [];
for (const value of VALUES) {
  const applied = await page.evaluate((v) => {
    const scene = window.pharmChris.director.scene.scene;
    scene.environmentIntensity = v;
    return scene.environmentIntensity;
  }, value);
  await page.waitForTimeout(600);
  const file = `${OUT}/p4-fill-env-${value.toFixed(2)}.png`;
  const buffer = await page.screenshot({ path: file });
  rows.push({ env: applied, file, ...stats(decodePng(buffer)) });
}

console.log(JSON.stringify({ rows, errors }, null, 2));
await browser.close();
