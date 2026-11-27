// AURORA RUN — config.js
// Satu sumber kebenaran untuk semua angka gameplay. Tidak ada DOM, tidak ada WebGL:
// file ini boleh di-import Node untuk sim headless.
export const WORLD = {
  size: 9000, // meter, terrain 9000 x 9000 berpusat di (0,0)
  lake: { cx: 0, cz: 900, hw: 1100, hd: 700 }, // danau beku (flat ice) di tengah-selatan
  maxHeight: 520, // puncak gunung di tepi
};

// Landasan es: di atas danau beku, mengarah timur (heading 090), y = 2 m.
export const RUNWAY = {
  cx: 0, cz: 900, y: 2, length: 700, width: 46, heading: Math.PI / 2, // heading rad: 0=utara(-z), PI/2=timur(+x)
  name: 'ICE 09',
};

// Jalur 12 ring: loop memanjang ~650 m antar ring, mulai dari ujung timur runway,
// naik ke utara melewati gletser, putar ke barat, kembali ke approach runway dari barat.
// Setiap ring: [x, y, z] pusat + radius. y = ketinggian absolut (meter).
export const RING_PATH = [
  [700, 210, 900],
  [1350, 260, 700],
  [1950, 300, 350],
  [2450, 340, -150],
  [2750, 360, -800],
  [2600, 380, -1450],
  [2150, 370, -1950],
  [1500, 350, -2250],
  [750, 330, -2300],
  [50, 300, -2050],
  [-1600, 250, -1100],
  [-1900, 200, 100], // ring terakhir: barat landasan, menukik ke selatan menuju intercept
];
export const RING_RADIUS = 28;
export const RING_RADIUS_PRECISION = 16;
export const RING_COUNT = 12;
export const PRECISION_COUNT = 8;

export const JET = {
  maxSpeed: 150, // m/s (~290 kt)
  minSpeed: 26,
  cruiseSpeed: 105,
  takeoffSpeed: 62,
  maxAccel: 26, // m/s^2 pada throttle penuh
  drag: 0.16,
  rollRate: 2.4, // rad/s menuju target bank
  pitchRate: 1.5,
  maxBank: 1.15, // ~66 deg
  maxPitch: 0.55,
  fuelDrain: 0.32, // per detik pada cruise (skala throttle)
  startFuel: 100,
};

export const SCORE = {
  ring: 500,
  deadCenter: 250, // dalam 0.35 x radius dari tengah ring
  landingPerfect: 1500, // sink < 2 m/s, di centerline, speed < 70
  landingGood: 1000, // sink < 3.5 m/s, di runway
  landingRough: 500, // mendarat di danau beku di luar runway
  timeBonusPerSec: 5, // (240 - t) detik
  timeBonusCap: 240,
  fuelBonusPerPct: 4,
};

export const MODES = {
  aurora: { label: 'AURORA RUN', rings: 12, radius: RING_RADIUS, timeLimit: 0, needLanding: true },
  time: { label: 'TIME TRIAL', rings: 12, radius: RING_RADIUS, timeLimit: 150, needLanding: false },
  precision: { label: 'PRECISION', rings: 8, radius: RING_RADIUS_PRECISION, timeLimit: 0, needLanding: true },
};

// Warna tema (dipakai render + HUD) — jiplak referensi AURORA RUN.
export const THEME = {
  skyTop: [0.012, 0.02, 0.06],
  skyHorizon: [0.05, 0.11, 0.19],
  auroraGreen: [0.25, 0.95, 0.55],
  auroraPurple: [0.55, 0.35, 0.95],
  ringCyan: [0.25, 0.95, 1.0],
  moon: [0.85, 0.9, 1.0],
  snow: [0.82, 0.87, 0.94],
  ice: [0.10, 0.22, 0.34],
  jetGrey: [0.42, 0.45, 0.50],
};
