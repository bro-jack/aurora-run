import { createRequire } from 'node:module';
const require = createRequire('/home/hatch/workspace/makefun/best-flight-game-20261126/exp-v2/shot.mjs');
const { firefox } = require('playwright-core');
const browser = await firefox.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:8081/?shot=1&seed=7&tier=0', { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction(() => window.__shotReady === true, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(2000);
const r = await page.evaluate(() => {
  const gl = document.querySelector('#gl').getContext('webgl2');
  const errs = [];
  let e;
  while ((e = gl.getError()) !== gl.NO_ERROR) errs.push(e);
  // Cek info log semua program tidak bisa dari luar; cek jumlah draw via EXT_disjoint_timer_query tidak ada.
  // Baca piksel tengah layar via readPixels setelah frame berikutnya: pakai rAF hook.
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const px = new Uint8Array(4 * 9);
      // sample 3x3 di tengah bawah (area jet) dan tengah (langit)
      gl.readPixels(630, 360, 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const errs2 = [];
      let e2;
      while ((e2 = gl.getError()) !== gl.NO_ERROR) errs2.push(e2);
      resolve({ firstErrs: errs, px: Array.from(px), readErrs: errs2 });
    });
  });
});
console.log(JSON.stringify({ r, errors }));
await browser.close();
