// Ambil 4 screenshot kontes (1280x720 JPG <=256 KiB) + 1 cockpit-fly ke /tmp.
// Usage: node exp/shots.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/home/hatch/workspace/makefun/best-flight-game-20261126/exp-v2/shot.mjs');
const { firefox } = require('playwright-core');
const SHOTS = [
  { name: '1-cover.jpg', query: '?shot=1&seed=7&tier=0' },
  { name: '2-ring.jpg', query: '?shot=2&seed=7&tier=0&cam=cockpit' },
  { name: '3-landing.jpg', query: '?shot=3&seed=7&tier=0&cam=side' },
  { name: '4-win.jpg', query: '?shot=4&seed=7&tier=0' },
];
const browser = await firefox.launch({ headless: false });
for (const s of SHOTS) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:8081/' + s.query, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__shotReady === true, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const out = `/home/hatch/workspace/makefun/best-flight-game-20261126/entry-v4/screenshots/${s.name}`;
  await page.screenshot({ path: out, type: 'jpeg', quality: 85 });
  const sz = fs.statSync(out).size;
  const st = await page.evaluate(() => { const a = window.__aurora; return a ? { phase: a.state.phase, rings: a.state.ringsPassed, score: a.state.score } : null; });
  console.log(`${s.name}: ${sz} bytes (${(sz / 1024).toFixed(0)} KiB) ${sz <= 262144 ? 'OK' : 'TERLALU BESAR'} errors=${errors.length} state=${JSON.stringify(st)}`);
  await page.close();
}
// Cockpit-fly: chase -> cockpit, shot 1 framing.
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:8081/?shot=1&seed=7&tier=0&cam=cockpit', { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction(() => window.__shotReady === true, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);
await page.screenshot({ path: '/tmp/cockpit-fly.jpg', type: 'jpeg', quality: 85 });
console.log('cockpit-fly.jpg:', fs.statSync('/tmp/cockpit-fly.jpg').size, 'bytes');
await browser.close();
