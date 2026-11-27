// AURORA RUN — main.js
// Loop game + state machine: menu -> playing -> paused -> won/crashed/timeout.
// Query: ?mode=aurora|time|precision ?seed=N ?auto=1 ?go=1 ?tier=0..3 ?shot=1..4
//        ?cam=chase|cockpit ?sound=0. Jendela global __aurora untuk harness tes.
import { MODES } from './config.js';
import { initialState, stepFlight, nextRingInfo, bearingToNextRing } from './flight.js';
import { pilotInput } from './pilot.js';
import { createGL, textureFromCanvas } from './gl.js';
import { createWorld } from './world.js';
import { buildJet } from './jetmodel.js';
import { createRenderer, chaseCamera, cockpitCamera, sideCamera, menuCamera, TIERS } from './render.js';
import { AudioEngine } from './audio.js';
import { initHud } from './hud.js';
import { Input } from './input.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const q = (k, d) => params.get(k) ?? d;

function boot() {
  const canvas = document.getElementById('gl');
  const gl = createGL(canvas);
  if (!gl) {
    document.getElementById('nogl').classList.remove('hidden');
    return;
  }
  const world = createWorld(gl);
  const jet = buildJet(gl);
  const renderer = createRenderer(gl, world, jet);
  const audio = new AudioEngine();
  const hud = initHud(document);

  const mode = MODES[q('mode', 'aurora')] ? q('mode', 'aurora') : 'aurora';
  const seed = q('seed', '7');
  // Sinkronkan menu dengan ?mode= — startGame() membaca #mode-select, jadi
  // tanpa ini ?mode=time tetap meluncurkan aurora (bug ketahuan dari
  // play-test: "time" browser t=142,4 = aurora, bukan 111,5 seperti sim).
  const modeSel = document.getElementById('mode-select');
  if (modeSel) modeSel.value = mode;
  const modeLabel = document.getElementById('mode-label');
  if (modeLabel) modeLabel.textContent = MODES[mode].label;
  let st = initialState(mode, seed);
  st.phase = 'menu';
  const camParam = q('cam', 'chase');
  let camMode = camParam === 'cockpit' ? 'cockpit' : camParam === 'side' ? 'side' : 'chase';
  let paused = false;
  let auto = q('auto', '') === '1';
  let shot = parseInt(q('shot', '0'), 10) || 0;
  let shotReadyFrames = 0;
  let frameNo = 0;
  let lastTime = performance.now();
  let best = 0;
  try { best = parseInt(window.localStorage.getItem('aurora-run-best') || '0', 10) || 0; } catch (e) { /* abaikan */ }
  document.getElementById('best').textContent = best > 0 ? 'BEST ' + best : 'BEST —';

  // Tier: ?tier= memaksa (screenshot), kalau tidak adaptif.
  if (q('tier', '') !== '') renderer.setTier(parseInt(q('tier', '0'), 10), true);
  function applyTier() {
    const w = renderer.tierWidth;
    const h = Math.max(2, Math.round(w * canvas.clientHeight / Math.max(1, canvas.clientWidth)));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  applyTier();
  window.addEventListener('resize', applyTier);

  const input = new Input(document, canvas, {
    onCamera: () => { camMode = camMode === 'chase' ? 'cockpit' : 'chase'; hud.flash(camMode === 'cockpit' ? 'COCKPIT CAM' : 'CHASE CAM'); },
    onMute: () => { audio.setMuted(!audio.muted); document.getElementById('sound-btn').textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON'; },
    onPause: () => { if (st.phase === 'playing' || st.phase === 'paused' || st.phase === 'ground' || st.phase === 'flying') togglePause(); },
    onConfirm: () => { if (st.phase === 'menu') startGame(); },
  });

  function panelState() {
    return {
      time: st.time, ringBearing: bearingToNextRing(st) - st.heading,
      ringIndex: Math.min(st.ringIndex + 1, st.rings.length), ringTotal: st.rings.length,
      bank: st.bank, pitch: st.pitch, throttle: st.throttle, fuel: st.fuel,
      speed: st.speed, alt: st.pos[1],
    };
  }

  function refreshPanelTexture() {
    jet.panel.repaint(panelState());
    gl.bindTexture(gl.TEXTURE_2D, jet.panelTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, jet.panel.canvas);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function startGame() {
    audio.ensure();
    audio.click();
    const sel = document.getElementById('mode-select');
    const m = sel ? sel.value : mode;
    st = initialState(m, seed);
    st.phase = 'ground';
    input.reset();
    hud.hideEnd();
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('pause').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('gps-wrap').classList.remove('hidden');
    paused = false;
  }

  function togglePause() {
    if (st.phase !== 'playing' && st.phase !== 'paused' && st.phase !== 'ground') return;
    paused = !paused;
    st.phase = paused ? 'paused' : 'playing';
    document.getElementById('pause').classList.toggle('hidden', !paused);
  }

  function endGame(kind) {
    hud.showEnd(st, kind);
    document.getElementById('hud').classList.add('hidden');
    if (kind === 'won') {
      audio.win();
      audio.setIntensity(0.15);
      if (st.score > best) {
        best = st.score;
        try { window.localStorage.setItem('aurora-run-best', String(best)); } catch (e) { /* abaikan */ }
        document.getElementById('best').textContent = 'BEST ' + best;
      }
    } else {
      audio.crash();
      audio.setIntensity(0.1);
    }
  }

  // --- Menu wiring ---
  document.getElementById('launch').addEventListener('click', startGame);
  document.getElementById('howto-btn').addEventListener('click', () => {
    document.getElementById('howto').classList.toggle('hidden');
    audio.ensure(); audio.click();
  });
  document.getElementById('sound-btn').addEventListener('click', () => {
    audio.ensure();
    audio.setMuted(!audio.muted);
    document.getElementById('sound-btn').textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON';
  });
  document.getElementById('music-btn').addEventListener('click', () => {
    audio.ensure();
    audio.setMusicOn(!audio.musicOn);
    document.getElementById('music-btn').textContent = audio.musicOn ? 'MUSIC ON' : 'MUSIC OFF';
  });
  document.getElementById('restart').addEventListener('click', () => { startGame(); });
  document.getElementById('resume').addEventListener('click', () => togglePause());
  document.getElementById('menu-btn').addEventListener('click', () => {
    st = initialState(mode, seed); st.phase = 'menu';
    hud.hideEnd();
    document.getElementById('menu').classList.remove('hidden');
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('gps-wrap').classList.add('hidden');
    document.getElementById('pause').classList.add('hidden');
  });
  if (q('sound', '1') === '0') { audio.setMuted(true); document.getElementById('sound-btn').textContent = 'SOUND OFF'; }
  // Touch UI hanya untuk pointer kasar.
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
    document.getElementById('touch').classList.remove('hidden');
  }

  // --- Shot staging (?shot=N): autopilot headless sampai framing tercapai ---
  if (shot >= 1 && shot <= 4) {
    auto = true;
    st = initialState(mode, seed);
    st.phase = 'ground';
    const res = stageShot(st, shot);
    if (shot === 4 && st.phase === 'won') {
      document.getElementById('menu').classList.add('hidden');
      document.getElementById('hud').classList.remove('hidden');
      document.getElementById('gps-wrap').classList.remove('hidden');
      hud.showEnd(st, 'won');
      document.getElementById('hud').classList.add('hidden');
    } else {
      document.getElementById('menu').classList.add('hidden');
      document.getElementById('hud').classList.remove('hidden');
      document.getElementById('gps-wrap').classList.remove('hidden');
      if (st.phase === 'ground') st.phase = 'playing';
    }
    window.__shotStage = res;
  } else if (q('go', '') === '1') {
    startGame();
  }

  let prevRings = 0; let prevFuelWarn = false;
  const STEP = 1 / 60; // fisika timestep TETAP (lihat loop)
  let acc = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    frameNo += 1;

    if (st.phase === 'playing' || st.phase === 'ground' || st.phase === 'flying') {
      // Fisika di-substep 1/60 TETAP, berapa pun dt frame: autopilot + flight
      // model TIDAK STABIL di dt ~1/30 — precision macet di ring 3/8 di
      // browser (frame ~30 FPS) padahal sim 1/60 lolos 12/12, dan dt=1/20
      // lolos tapi dt=1/30 gagal (resonansi kontrol). Substep bikin browser
      // identik dengan sim di semua frame rate.
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 5 && (st.phase === 'playing' || st.phase === 'ground' || st.phase === 'flying')) {
        const inp = auto ? pilotInput(st, STEP) : input.read(STEP);
        const before = st.ringsPassed;
        stepFlight(st, inp, STEP);
        acc -= STEP; n += 1;
        if (st.phase === 'ground' && st.airborne) st.phase = 'playing';
        if (st.ringsPassed > before) {
          if (st.message && st.message.startsWith('DEAD CENTER')) { audio.deadCenter(); hud.flash(st.message); }
          else if (st.message) { audio.ring(); hud.flash(st.message); }
        }
      }
      if (n === 5) acc = 0; // buang backlog — jangan spiral-of-death di frame lambat
      prevRings = st.ringsPassed;
      if (st.fuel < 25 && !prevFuelWarn) { prevFuelWarn = true; audio.warn(); hud.flash('FUEL LOW'); }
      if (st.fuel >= 25) prevFuelWarn = false;
      // Intensitas musik mengikuti situasi.
      const ringsLeft = st.rings.length - st.ringIndex;
      audio.setIntensity(st.phase === 'flying' && ringsLeft <= 3 ? 0.65 : st.fuel < 25 ? 0.9 : 0.3);
      audio.updateFlight({ throttle: st.throttle, speed: st.speed });
      if (st.phase === 'won') endGame('won');
      else if (st.phase === 'crashed') endGame('crashed');
      else if (st.phase === 'timeout') endGame('timeout');
      hud.update(st, dt);
    } else if (st.phase === 'menu') {
      hud.update(st, dt);
    }

    // Panel instrumen kokpit di-repaint tiap frame ke-3.
    if (frameNo % 3 === 0) refreshPanelTexture();

    // Kamera + render.
    let camera;
    if (st.phase === 'menu') camera = menuCamera(st, st.time + now / 1000);
    else if (camMode === 'cockpit') camera = cockpitCamera(st);
    else if (camMode === 'side') camera = sideCamera(st);
    else camera = chaseCamera(st);
    renderer.adapt(dt);
    applyTier();
    renderer.render(st, camera, now / 1000, { cockpit: camMode === 'cockpit', side: camMode === 'side' });

    if (shot >= 1) {
      shotReadyFrames += 1;
      if (shotReadyFrames === 6) window.__shotReady = true;
    }
  }

  window.__aurora = {
    get state() { return st; },
    get phase() { return st.phase; },
    start: startGame,
    audio,
    renderer,
    debugInfo: () => renderer.debugInfo(),
    version: 'aurora-run-1.0',
  };
  requestAnimationFrame(loop);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
