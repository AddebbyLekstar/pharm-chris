/**
 * One ruler for every luminance claim in `docs/VERIFICATION.md`.
 *
 * The 2026-11-26 grade record quoted p05 12 for a still that measures 29 when the
 * archived PNG is read back with a plain sort-based percentile on the same crop
 * (mean 115.9 and p95 215 both reproduce). A number whose script was never committed
 * cannot be re-derived, so this file is the script: point it at the stills that are
 * in the repo and it prints the table the record should contain.
 *
 *   node scripts/frame-stats.mjs docs/art/p4-390-frame-after.png docs/art/references/ref-B-warm-human.webp
 *
 * Crop is [x0,y0,x1,y1] as fractions of the frame, default the interior 0.2–0.8 box
 * that excludes the cutaway's dark margin. `--crop 0,0,1,1` measures the whole frame.
 */
import { chromium } from 'playwright'; // only for PNG/WebP decode, via a blank page
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const cropArg = args.indexOf('--crop');
const CROP = cropArg >= 0 ? args[cropArg + 1].split(',').map(Number) : [0.2, 0.2, 0.8, 0.8];
const files = args.filter((a, i) => !a.startsWith('--') && !(cropArg >= 0 && i === cropArg + 1));

if (!files.length) {
  console.error('usage: node scripts/frame-stats.mjs <image...> [--crop x0,y0,x1,y1]');
  process.exit(2);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

const rows = [];
for (const file of files) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    rows.push({ file, error: 'not found' });
    continue;
  }
  const ext = path.extname(abs).toLowerCase();
  const mime = ext === '.webp' ? 'image/webp' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
  const dataUrl = `data:${mime};base64,${fs.readFileSync(abs).toString('base64')}`;

  // Decode in the browser: it is the only image decoder guaranteed to be present,
  // and it handles WebP references as well as Playwright's PNG output.
  const result = await page.evaluate(
    async ({ dataUrl, crop }) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const x0 = Math.floor(canvas.width * crop[0]);
      const y0 = Math.floor(canvas.height * crop[1]);
      const x1 = Math.floor(canvas.width * crop[2]);
      const y1 = Math.floor(canvas.height * crop[3]);
      const { data } = g.getImageData(x0, y0, x1 - x0, y1 - y0);
      const n = (x1 - x0) * (y1 - y0);
      const lum = new Float64Array(n);
      let rSum = 0;
      let bSum = 0;
      let clipped = 0;
      for (let i = 0; i < n; i++) {
        const r = data[i * 4];
        const gg = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        lum[i] = l;
        rSum += r;
        bSum += b;
        if (l > 250) clipped++;
      }
      const sorted = Float64Array.from(lum).sort();
      const pct = (q) => Math.round(sorted[Math.min(n - 1, Math.max(0, Math.floor(q * n)))]);
      let sum = 0;
      for (let i = 0; i < n; i++) sum += lum[i];
      return {
        width: canvas.width,
        height: canvas.height,
        pixels: n,
        mean: +(sum / n).toFixed(1),
        p05: pct(0.05),
        p50: pct(0.5),
        p95: pct(0.95),
        range: pct(0.95) - pct(0.05),
        clippedPct: +((clipped / n) * 100).toFixed(2),
        warmRB: +((rSum - bSum) / n).toFixed(1),
      };
    },
    { dataUrl, crop: CROP }
  );

  rows.push({ file: path.basename(file), ...result });
}

await browser.close();
console.log(JSON.stringify({ crop: CROP, rows }, null, 2));
