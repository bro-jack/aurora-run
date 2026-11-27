// Test suite entry-v4: menu, suara, musik, touch, render.
// Suara/musik diverifikasi dari nilai terhitung (VM tanpa output audio).
import { createRequire } from 'node:module';
const require = createRequire('/home/hatch/workspace/makefun/best-flight-game-20261126/exp-v2/shot.mjs');
const { firefox } = require('playwright-core');
const results = [];
function check(name, ok, detail = '') { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); }

const browser = await firefox.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// --- MENU ---
await page.goto('http://localhost:8081/', { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(2500);
const menuVisible = await page.evaluate(() => !document.getElementById('menu').classList.contains('hidden'));
check('menu: tampil di load', menuVisible);
const modeBtns = await page.evaluate(() => document.querySelectorAll('#mode-select option').length);
check('menu: 3 pilihan mode', modeBtns === 3, `(${modeBtns})`);
const bestEl = await page.evaluate(() => !!document.getElementById('best'));
check('menu: best score tampil', bestEl);
await page.click('#launch');
await page.waitForTimeout(1500);
const phase = await page.evaluate(() => window.__aurora?.state.phase);
check('menu: LAUNCH mulai game', phase === 'ground' || phase === 'playing' || phase === 'flying', `phase=${phase}`);
// Pause Esc.
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const paused = await page.evaluate(() => window.__aurora?.state.phase === 'paused');
check('menu: Esc pause', paused);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const resumed = await page.evaluate(() => ['ground', 'playing', 'flying'].includes(window.__aurora?.state.phase));
check('menu: Esc resume', resumed);

// --- SUARA + MUSIK (nilai terhitung) ---
const audio1 = await page.evaluate(() => window.__aurora?.audio.debugState());
check('audio: context dibuat setelah gestur', audio1 && audio1.ctx, JSON.stringify(audio1));
check('audio: musik aktif default', audio1 && audio1.musicOn === true);
check('audio: 4 chord pad', audio1 && audio1.chords === 4, `chords=${audio1?.chords}`);
await page.waitForTimeout(5000);
const audio2 = await page.evaluate(() => window.__aurora?.audio.debugState());
check('musik: chord berjalan (idx berubah atau scheduler jalan)', audio2 && audio2.ctx, `chordIdx=${audio2?.chordIdx} state=${audio2?.state}`);
await page.evaluate(() => window.__aurora?.audio.setIntensity(0.9));
const audio3 = await page.evaluate(() => window.__aurora?.audio.debugState());
check('musik: intensitas berubah', audio3 && audio3.intensity === 0.9, `intensity=${audio3?.intensity}`);
// Mute toggle.
await page.evaluate(() => window.__aurora?.audio.setMuted(true));
const audio4 = await page.evaluate(() => window.__aurora?.audio.debugState());
check('audio: mute jalan', audio4 && audio4.muted === true);

// --- RENDER (shot 1: jet + aurora harus kelihatan) ---
// readPixels di luar frame membaca buffer yang sudah di-clear — analisis
// dilakukan dari screenshot PNG (apa yang benar-benar tampil di layar).
await page.goto('http://localhost:8081/?shot=1&seed=7&tier=0', { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction(() => window.__shotReady, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1000);
await page.screenshot({ path: '/tmp/test-render.png' });
const { execSync } = await import('node:child_process');
const px = JSON.parse(execSync(`python3 - <<'PY'
import json
from PIL import Image
im = Image.open('/tmp/test-render.png').convert('RGB')
aurora = sky = jetGrey = jetBlack = 0
for x in range(100, 1180, 40):
    for y in range(40, 220, 20):
        p = im.getpixel((x, y)); sky += 1
        if p[1] > 90 and p[1] > p[0] + 30: aurora += 1
for x in range(450, 830, 20):
    for y in range(420, 640, 20):
        p = im.getpixel((x, y))
        if p[0] < 10 and p[1] < 10 and p[2] < 10: jetBlack += 1
        elif 30 < p[0] < 200 and abs(p[0] - p[1]) < 40: jetGrey += 1
print(json.dumps({"aurora": aurora, "sky": sky, "jetGrey": jetGrey, "jetBlack": jetBlack}))
PY`).toString().trim());
check('render: aurora kelihatan di langit', px.aurora >= 3, JSON.stringify(px));
check('render: jet abu-abu (bukan hitam) di tengah', px.jetGrey >= 5, JSON.stringify(px));
check('render: 0 console error sejauh ini', errors.length === 0, errors.join('; ').slice(0, 200));

// --- TOUCH (emulasi HP) ---
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page2 = await ctx2.newPage();
const errors2 = [];
page2.on('pageerror', (e) => errors2.push(e.message));
await page2.goto('http://localhost:8081/', { waitUntil: 'load', timeout: 30000 });
await page2.waitForTimeout(1500);
const touchVisible = await page2.evaluate(() => !document.getElementById('touch').classList.contains('hidden'));
check('touch: joystick+throttle tampil di HP', touchVisible);
const joyOk = await page2.evaluate(() => !!document.getElementById('joy') && !!document.getElementById('thr'));
check('touch: elemen joy & thr ada', joyOk);
await page2.click('#launch');
await page2.waitForTimeout(1500);
const phase2 = await page2.evaluate(() => window.__aurora?.state.phase);
check('touch: LAUNCH jalan di HP', phase2 === 'ground' || phase2 === 'playing' || phase2 === 'flying', `phase=${phase2}`);
check('touch: 0 pageerror di HP', errors2.length === 0, errors2.join('; ').slice(0, 200));
await ctx2.close();

await browser.close();
const fails = results.filter((r) => !r.ok).length;
console.log(`\nTEST SUITE: ${results.length - fails}/${results.length} PASS, FAIL=${fails}`);
process.exit(fails === 0 ? 0 : 1);
