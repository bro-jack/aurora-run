import { createRequire } from 'node:module';
const require = createRequire('/home/hatch/workspace/makefun/best-flight-game-20261126/exp-v2/shot.mjs');
const { firefox } = require('playwright-core');
const browser = await firefox.launch({ headless: false });
for (const m of ['time', 'precision', 'aurora']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`http://localhost:8081/?mode=${m}&seed=7&auto=1&go=1&tier=0&sound=0`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(4000);
  const s = await page.evaluate(() => { const a = window.__aurora; return { mode: a.state.mode, rings: a.state.rings.length, timeLimit: a.state.timeLimit, label: document.getElementById('mode-label').textContent, sel: document.getElementById('mode-select').value }; });
  console.log(m, '->', JSON.stringify(s));
  await page.close();
}
await browser.close();
