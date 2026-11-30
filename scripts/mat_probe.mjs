import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto('http://127.0.0.1:3030/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#modal-start', { timeout: 60000 });
await page.click('#modal-start');
await sleep(2500);
console.log(JSON.stringify(await page.evaluate(() => {
  const counts = {};
  const emissive = [];
  window.pharmChris.director.scene.scene.traverse((o) => {
    if (!o.isMesh && !o.isSprite) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      const k = m.type + (m.emissive && m.emissive.getHex() !== 0 ? '+emissive' : '');
      counts[k] = (counts[k] || 0) + 1;
      if (m.emissiveIntensity > 0.5) emissive.push([o.name || o.type, m.type, '#' + m.emissive.getHexString(), m.emissiveIntensity]);
    }
  });
  const renderer = window.pharmChris.director.scene.viewport?.renderer || null;
  return { counts, emissive: emissive.slice(0, 10), toneMapping: renderer?.toneMapping, exposure: renderer?.toneMappingExposure, outputColorSpace: renderer?.outputColorSpace };
}), null, 1));
await browser.close();
