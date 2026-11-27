// AURORA RUN — flight.js
// Model terbang + logika misi MURNI: tanpa DOM, tanpa WebGL, tanpa audio.
// Dipakai game browser DAN sim headless Node (exp/sim.mjs meng-import file ini).
// Koordinat: x timur, y atas, z selatan. Heading 0 = utara (-z), searah jarum jam.
// Forward = (sin h * cos p, sin p, -cos h * cos p).
import { WORLD, RUNWAY, RING_PATH, RING_COUNT, JET, SCORE, MODES } from './config.js';
import { clamp, angleDiff, bearingTo, V3 } from './math.js';
import { makeNoise2D } from './random.js';

// Heightfield — SATU definisi, dipakai render dan logika tabrakan.
// Lembah gletser datar di tengah (danau beku), gunung mengalir ke tepi (noise berlapis).
const fbm = makeNoise2D(90210);
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  // Danau beku: flat y=2 dalam elips.
  const dx = (x - WORLD.lake.cx) / WORLD.lake.hw;
  const dz = (z - WORLD.lake.cz) / WORLD.lake.hd;
  const lakeD = dx * dx + dz * dz;
  const lakeMask = 1 - clamp((lakeD - 0.55) / 0.45, 0, 1);
  // Lembah: rolling kecil.
  const valley = 26 * fbm(x * 0.00045 + 3.1, z * 0.00045 + 7.7, 3) + 34;
  // Gunung: naik mulus ke tepi (jarak dari pusat), tanpa undakan.
  const edge = clamp((r - 2600) / 1900, 0, 1);
  const mount = edge * edge * (380 + 260 * fbm(x * 0.00035 + 11.0, z * 0.00035 + 2.0, 4));
  let h = valley * (1 - edge * 0.75) + mount;
  h = h * (1 - lakeMask) + 2 * lakeMask;
  // Landasan: ratakan strip runway (agar touchdown tidak menabrak bump).
  const rx = Math.abs(x - RUNWAY.cx);
  const rz = Math.abs(z - RUNWAY.cz);
  const rwMask = (1 - clamp((rx - RUNWAY.length / 2 - 120) / 120, 0, 1))
    * (1 - clamp((rz - RUNWAY.width / 2 - 90) / 90, 0, 1));
  h = h * (1 - rwMask) + RUNWAY.y * rwMask;
  return h;
}

export function ringCenters(mode) {
  const def = MODES[mode] || MODES.aurora;
  const count = def.rings;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const p = RING_PATH[i % RING_PATH.length];
    out.push([p[0], p[1], p[2]]);
  }
  return out;
}

// State awal: di ujung barat runway, menghadap timur, mesin mati.
export function initialState(mode, seed) {
  const def = MODES[mode] || MODES.aurora;
  return {
    mode, seed,
    time: 0,
    phase: 'ground', // ground | flying | landing | won | crashed | timeout
    pos: [RUNWAY.cx - RUNWAY.length / 2 + 30, RUNWAY.y + 1.6, RUNWAY.cz],
    heading: RUNWAY.heading,
    pitch: 0,
    bank: 0,
    speed: 0,
    throttle: 0,
    fuel: JET.startFuel,
    damage: 0,
    rings: ringCenters(mode),
    ringRadius: def.radius,
    ringIndex: 0,
    ringsPassed: 0,
    deadCenters: 0,
    score: 0,
    airborne: false,
    landed: false,
    landingQuality: null, // 'perfect' | 'good' | 'rough'
    landSeg: 0, // segmen landing aktif (stateful — jangan pilih ulang dari proyeksi)
    crashReason: null,
    sinkRate: 0,
    prevRingDist: Infinity,
    message: '',
  };
}

// Satu langkah simulasi. input: { throttle, bankTarget, pitchTarget } (bank/pitch radian).
// dt detik. Mengembalikan state (mutasi in-place, seperti game loop).
export function stepFlight(st, input, dt) {
  if (st.phase === 'won' || st.phase === 'crashed' || st.phase === 'timeout') return st;
  const def = MODES[st.mode] || MODES.aurora;
  st.time += dt;

  // --- kontrol: bank & pitch menuju target dengan laju terbatas ---
  const bankRate = JET.rollRate * dt;
  const dBank = clamp(input.bankTarget - st.bank, -bankRate, bankRate);
  st.bank += dBank;
  const pitchRate = JET.pitchRate * dt;
  const dPitch = clamp(input.pitchTarget - st.pitch, -pitchRate, pitchRate);
  st.pitch += dPitch;
  st.bank = clamp(st.bank, -JET.maxBank, JET.maxBank);
  st.pitch = clamp(st.pitch, -JET.maxPitch, JET.maxPitch);
  st.throttle = clamp(input.throttle, 0, 1);

  // --- kecepatan: dorong - drag - komponen gravitasi ---
  const accel = st.throttle * JET.maxAccel - JET.drag * st.speed - 9.8 * Math.sin(st.pitch) * 0.35;
  st.speed = clamp(st.speed + accel * dt, 0, JET.maxSpeed);

  // --- belok: laju belok dari bank (coordinated turn) ---
  const turnRate = (9.8 * Math.tan(st.bank)) / Math.max(st.speed, 30);
  st.heading += turnRate * dt;

  // --- posisi ---
  const cp = Math.cos(st.pitch);
  const fwd = [Math.sin(st.heading) * cp, Math.sin(st.pitch), -Math.cos(st.heading) * cp];
  const prevY = st.pos[1];
  st.pos = V3.add(st.pos, V3.scale(fwd, st.speed * dt));
  st.sinkRate = (prevY - st.pos[1]) / Math.max(dt, 1e-6);

  // --- fuel ---
  if (st.speed > 1) {
    st.fuel -= JET.fuelDrain * (0.35 + st.throttle * 0.65) * dt;
    if (st.fuel <= 0) { st.fuel = 0; st.throttle = 0; }
  }
  if (st.pos[1] > RUNWAY.y + 8) {
    st.airborne = true;
    if (st.phase === 'ground') st.phase = 'flying';
  }

  // --- lewati ring: deteksi saat jarak ke pusat ring mengecil lalu membesar ---
  if (st.ringIndex < st.rings.length) {
    const rc = st.rings[st.ringIndex];
    const d = V3.dist(st.pos, rc);
    if (d < st.prevRingDist) st.prevRingDist = d;
    // Ring dilewati ketika jet melewati bidang ring: jarak mulai membesar DAN
    // jarak terdekat < radius DAN jet bergerak searah normal ring (abaikan arah:
    // ring bisa dilewati dari sisi mana pun, yang penting dekat pusat saat lewat).
    const passed = st.prevRingDist < st.ringRadius && d > st.prevRingDist + 2;
    if (passed) {
      const dc = st.prevRingDist < st.ringRadius * 0.35;
      st.ringsPassed += 1;
      if (dc) st.deadCenters += 1;
      st.score += SCORE.ring + (dc ? SCORE.deadCenter : 0);
      st.ringIndex += 1;
      st.prevRingDist = Infinity;
      st.message = dc ? 'DEAD CENTER +' + (SCORE.ring + SCORE.deadCenter) : 'RING +' + SCORE.ring;
    }
  }

  // --- timeout mode time trial ---
  if (def.timeLimit > 0 && st.time > def.timeLimit) {
    if (st.ringsPassed >= st.rings.length) {
      finishWin(st, 'time');
    } else {
      st.phase = 'timeout';
      st.message = 'TIME UP';
    }
    return st;
  }

  // --- mendarat / menabrak terrain ---
  const ground = terrainHeight(st.pos[0], st.pos[2]);
  if (st.pos[1] <= ground + 1.6) {
    st.pos[1] = ground + 1.6;
    // Masih di darat sebelum lepas landas (rolling di runway): tidak ada damage,
    // tidak ada crash — jet cuma menggelinding sampai rotate.
    if (!st.airborne && st.speed < JET.takeoffSpeed) return st;
    const onRunway = Math.abs(st.pos[0] - RUNWAY.cx) < RUNWAY.length / 2 + 10
      && Math.abs(st.pos[2] - RUNWAY.cz) < RUNWAY.width / 2 + 6;
    const onLake = (() => {
      const dx = (st.pos[0] - WORLD.lake.cx) / WORLD.lake.hw;
      const dz = (st.pos[2] - WORLD.lake.cz) / WORLD.lake.hd;
      return dx * dx + dz * dz < 1;
    })();
    const gentle = st.sinkRate < 4.5 && st.speed < 95;
    if (st.airborne && gentle && (onRunway || onLake) && st.ringsPassed >= st.rings.length) {
      // WIN: touchdown setelah semua ring.
      const centered = Math.abs(st.pos[2] - RUNWAY.cz) < 9;
      const aligned = Math.abs(angleDiff(st.heading, RUNWAY.heading)) < 0.35;
      if (onRunway && st.sinkRate < 2.2 && st.speed < 72 && centered && aligned) {
        st.landingQuality = 'perfect';
      } else if (onRunway && st.sinkRate < 3.5) {
        st.landingQuality = 'good';
      } else {
        st.landingQuality = 'rough';
      }
      finishWin(st, 'landing');
      return st;
    }
    if (st.airborne && gentle && (onRunway || onLake)) {
      // Touchdown prematur (belum semua ring): bounce, lanjut terbang kalau speed cukup.
      st.damage += 6;
      st.pos[1] = ground + 1.6;
      st.pitch = Math.max(st.pitch, 0.02);
      if (st.speed < 30) { st.phase = 'crashed'; st.crashReason = 'stalled on ice'; }
      return st;
    }
    // Tabrakan keras.
    st.phase = 'crashed';
    st.damage = 100;
    st.crashReason = st.speed > 60 ? 'terrain impact' : 'hard landing';
    return st;
  }

  // --- menang time trial saat semua ring dilewati (tanpa perlu landing) ---
  if (!def.needLanding && st.ringsPassed >= st.rings.length && st.phase !== 'won') {
    finishWin(st, 'rings');
  }
  return st;
}

function finishWin(st, how) {
  st.phase = 'won';
  st.landed = true;
  const q = st.landingQuality;
  if (how === 'landing') {
    st.score += q === 'perfect' ? SCORE.landingPerfect : q === 'good' ? SCORE.landingGood : SCORE.landingRough;
  } else {
    st.score += SCORE.landingGood;
  }
  const tBonus = Math.max(0, SCORE.timeBonusCap - st.time) * SCORE.timeBonusPerSec;
  st.score += Math.round(tBonus + st.fuel * SCORE.fuelBonusPerPct);
  st.message = 'LANDED';
}

// Breakdown skor untuk layar menang.
export function scoreBreakdown(st) {
  const q = st.landingQuality;
  const landPts = q === 'perfect' ? SCORE.landingPerfect : q === 'good' ? SCORE.landingGood : q === 'rough' ? SCORE.landingRough : 0;
  return {
    rings: st.ringsPassed * SCORE.ring,
    deadCenter: st.deadCenters * SCORE.deadCenter,
    landing: landPts,
    timeBonus: Math.round(Math.max(0, SCORE.timeBonusCap - st.time) * SCORE.timeBonusPerSec),
    fuelBonus: Math.round(st.fuel * SCORE.fuelBonusPerPct),
    total: st.score,
  };
}

// Arah ring berikutnya relatif terhadap jet (untuk HUD / flight director).
export function nextRingInfo(st) {
  if (st.ringIndex >= st.rings.length) {
    return { target: [RUNWAY.cx, RUNWAY.y + 30, RUNWAY.cz], dist: V3.dist(st.pos, [RUNWAY.cx, RUNWAY.y + 30, RUNWAY.cz]), isRunway: true };
  }
  const rc = st.rings[st.ringIndex];
  return { target: rc, dist: V3.dist(st.pos, rc), isRunway: false };
}

export function bearingToNextRing(st) {
  const info = nextRingInfo(st);
  return bearingTo(st.pos, info.target);
}
