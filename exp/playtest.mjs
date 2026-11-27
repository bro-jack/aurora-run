// Play-test browser: satu game penuh autopilot (?auto=1&go=1), tunggu sampai
// phase won/crashed/timeout. Usage: node exp/playtest.mjs <mode> <seed> <out.json>
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/home/hatch/workspace/makefun/best-flight-game-20261126/exp-v2/shot.mjs');
const { firefox } = require('playwright-core');
const mode = process.argv[2] || 'aurora';
const seed = process.argv[3] || '7';
const outFile = process.argv[4] || `/tmp/playtest-${mode}.json`;
const browser = await firefox.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const externals = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('request', (r) => { const u = r.url(); if (!u.startsWith('http://localhost:8081')) externals.push(u); });
const t0 = Date.now();
await page.goto(`http://localhost:8081/?mode=${mode}&seed=${seed}&auto=1&go=1&tier=0&sound=0`, { waitUntil: 'load', timeout: 30000 });
let final = null;
for (let i = 0; i < 300; i++) { // 300 x 5s = 1500s maks (browser ~0.2x real-time)
  await page.waitForTimeout(5000);
  const s = await page.evaluate(() => {
    const a = window.__aurora; if (!a) return null;
    return { phase: a.state.phase, rings: a.state.ringsPassed, score: a.state.score, fuel: a.state.fuel, time: a.state.time };
  }).catch(() => null);
  if (s && (s.phase === 'won' || s.phase === 'crashed' || s.phase === 'timeout')) { final = s; break; }
  if (i % 12 === 11 && s) console.log(`  ${mode} t=${((Date.now() - t0) / 1000).toFixed(0)}s wall phase=${s.phase} rings=${s.rings} score=${s.score}`);
}
const result = { mode, seed, wallSec: +((Date.now() - t0) / 1000).toFixed(1), final, errors, externals, pass: final?.phase === 'won' && errors.length === 0 && externals.length === 0 };
fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
await browser.close();
process.exit(result.pass ? 0 : 1);
