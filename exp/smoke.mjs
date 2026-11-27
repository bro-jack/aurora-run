// Smoke test: muat game di Firefox headless, catat console error + request
// eksternal, tunggu __shotReady, screenshot. Dipakai juga oleh play-test.
import { createRequire } from 'node:module';
const require = createRequire('/home/hatch/workspace/makefun/best-flight-game-20261126/exp-v2/shot.mjs');
const { firefox } = require('playwright-core');

const url = process.argv[2] || 'http://localhost:8081/?shot=1&seed=7&tier=0';
const out = process.argv[3] || '/tmp/smoke1.png';
const waitMs = parseInt(process.argv[4] || '15000', 10);

const browser = await firefox.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const external = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith('http://localhost:8081') && !u.startsWith('data:')) external.push(u);
});
await page.goto(url, { waitUntil: 'load', timeout: 30000 });
let ready = false;
try {
  await page.waitForFunction(() => window.__shotReady === true, { timeout: waitMs });
  ready = true;
} catch { /* timeout */ }
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const a = window.__aurora;
  if (!a) return { aurora: false };
  const st = a.state;
  return {
    aurora: true, version: a.version, phase: a.phase,
    pos: st.pos.map((v) => Math.round(v)), rings: st.ringsPassed + '/' + st.rings.length,
    score: st.score, fuel: Math.round(st.fuel), time: st.time.toFixed(1),
    webgl2: !!document.querySelector('#gl').getContext('webgl2'),
    shotStage: window.__shotStage,
  };
});
await page.screenshot({ path: out });
console.log(JSON.stringify({ ready, errors, external, info }, null, 1));
await browser.close();
