// AURORA RUN — world.js
// Dunia Arktik: terrain salju 9 km, laut beku (shader es), landasan es berlampu,
// 12 ring cyan, bongkahan es di danau. Semua mesh dibuat dari flight.terrainHeight
// yang sama dengan logika tabrakan — visual dan fisik tidak bisa beda.
import { WORLD, RUNWAY, RING_PATH } from './config.js';
import { terrainHeight } from './flight.js';
import { gridPlane, torus, cylinder, box } from './geo.js';
import { createMesh, textureFromCanvas } from './gl.js';
import { snowCanvas, runwayCanvas, metalCanvas } from './geo.js';
import { clamp, lerp } from './math.js';
import { makeNoise2D } from './random.js';

// Hash deterministik untuk jitter warna vertex (grain, bukan flat fill).
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function terrainColor(x, z, y, slope) {
  // Salju biru-putih GELAP (malam — bukan putih siang); makin curam makin
  // kebuka batu abu-biru; makin tinggi makin putih.
  let r = 0.62; let g = 0.68; let b = 0.78;
  const rock = clamp((slope - 0.12) / 0.25, 0, 1);
  r = lerp(r, 0.24, rock); g = lerp(g, 0.28, rock); b = lerp(b, 0.36, rock);
  const high = clamp((y - 280) / 220, 0, 1);
  r = lerp(r, 0.78, high); g = lerp(g, 0.82, high); b = lerp(b, 0.88, high);
  // Danau beku: biru es sedikit lebih gelap (di bawah plane es, nyaris tak terlihat).
  const dx = (x - WORLD.lake.cx) / WORLD.lake.hw;
  const dz = (z - WORLD.lake.cz) / WORLD.lake.hd;
  if (dx * dx + dz * dz < 1) { r *= 0.82; g *= 0.88; b *= 0.95; }
  // Drift salju: bercak terang/gelap skala ratusan meter (anti flat-fill).
  const n1 = hash2(Math.floor(x * 0.02), Math.floor(z * 0.02));
  const n2 = hash2(Math.floor(x * 0.11 + 31), Math.floor(z * 0.11 + 17));
  const drift = (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.10;
  r += drift; g += drift; b += drift;
  // Crevasse: garis biru gelap tipis di sepanjang punggung noise (gletser).
  const ridge = Math.abs(Math.sin((x * 0.013 + z * 0.017) + n1 * 9.0));
  const crev = ridge < 0.06 ? (0.06 - ridge) / 0.06 : 0;
  r = lerp(r, 0.28, crev * 0.7); g = lerp(g, 0.38, crev * 0.7); b = lerp(b, 0.55, crev * 0.7);
  // Grain halus per-vertex (anti flat-fill).
  const j = (hash2(x, z) - 0.5) * 0.07;
  return [clamp(r + j, 0, 1), clamp(g + j, 0, 1), clamp(b + j, 0, 1)];
}

export function createWorld(gl) {
  // Terrain pakai tekstur salju (UV nge-tile 18x) — grain + bercak di permukaan.
  const terrain = createMesh(gl, gridPlane(9000, 150, terrainHeight, terrainColor, 18));
  // Laut beku: plane di atas danau (y=2.15, 15 cm di atas permukaan terrain y=2).
  const ice = createMesh(gl, gridPlane(2000, 48, () => 2.15, () => [1, 1, 1]));
  // Landasan: plane 700x46 (gridPlane kotak, di-scale z di model matrix).
  const runway = createMesh(gl, gridPlane(700, 8, () => 0, () => [1, 1, 1]));
  // Ring: torus cyan (radius di-scale per mode di render).
  const ring = createMesh(gl, torus(1, 0.045, 16, 64));
  // Lampu tepi runway: kotak kecil emissive (diperbesar supaya kebaca).
  const light = createMesh(gl, box(3.2, 1.4, 3.2));
  // Bongkahan es: silinder pipih.
  const floe = createMesh(gl, cylinder(1, 1.15, 0.5, 10));
  // --- SET-PIECE (ATURAN 13): stasiun riset Arktik + icebreaker (geometri dunia,
  // visual saja — tidak ada tabrakan, tidak ada logika) ---
  // Stasiun: modul kotak + atap salju + menara + beacon merah.
  const stationModule = createMesh(gl, box(1, 1, 1));
  const stationTower = createMesh(gl, cylinder(0.5, 0.9, 1, 8));
  const beacon = createMesh(gl, box(1, 1, 1));
  // Icebreaker: lambung panjang + superstruktur + cerobong + tiang.
  const shipHull = createMesh(gl, box(1, 1, 1));
  const shipSuper = createMesh(gl, box(1, 1, 1));

  const texSnow = textureFromCanvas(gl, snowCanvas());
  const texRunway = textureFromCanvas(gl, runwayCanvas());
  const texMetal = textureFromCanvas(gl, metalCanvas());

  // Posisi lampu tepi runway (dua baris + threshold).
  const lightPositions = [];
  for (let x = -340; x <= 340; x += 40) {
    lightPositions.push([x, 2.9, RUNWAY.cz - RUNWAY.width / 2 - 4]);
    lightPositions.push([x, 2.9, RUNWAY.cz + RUNWAY.width / 2 + 4]);
  }
  // Bongkahan es di danau (seeded, jauh dari strip runway).
  const floeNoise = makeNoise2D(777);
  const floes = [];
  for (let i = 0; i < 48; i += 1) {
    const a = floeNoise(i * 1.7, 3.3) * Math.PI * 2;
    const rr = 0.25 + 0.7 * floeNoise(i * 2.3, 9.1);
    const x = WORLD.lake.cx + Math.cos(a) * rr * WORLD.lake.hw * 0.9;
    const z = WORLD.lake.cz + Math.sin(a) * rr * WORLD.lake.hd * 0.9;
    if (Math.abs(z - RUNWAY.cz) < 45 && Math.abs(x) < 420) continue; // jangan nutup runway
    const s = 8 + floeNoise(i * 3.1, 5.5) * 22;
    floes.push({ x, z, s, rot: floeNoise(i * 4.7, 1.2) * Math.PI * 2, h: 1.2 + floeNoise(i * 5.3, 8.8) * 2.2 });
  }

  // Stasiun riset AURORA-1: klaster modul 340 m di utara landasan (y=2, flat
  // ice) — cukup dekat supaya modul + menara + beacon KEBACA dari approach
  // landing dan chase view (di cz 300 dulu terlalu jauh: cuma titik beacon).
  // Modul: {x, z, w, h, d, rot} — atap salju digambar sebagai slab di atasnya.
  const station = {
    cx: -150, cz: 560,
    modules: [
      { x: -150, z: 560, w: 26, h: 7, d: 10, rot: 0.1 },
      { x: -118, z: 566, w: 18, h: 6, d: 9, rot: 0.1 },
      { x: -182, z: 554, w: 20, h: 8, d: 10, rot: -0.15 },
      { x: -150, z: 538, w: 14, h: 5, d: 8, rot: 1.57 },
    ],
    tower: { x: -122, z: 540, h: 26 },
  };
  // Armada icebreaker di danau beku (jauh dari strip runway): lambung merah
  // + superstruktur putih + cerobong + lampu tiang. {x, z, len, yaw}
  const ships = [
    { x: 350, z: 750, len: 64, yaw: 0.5 },
    { x: -450, z: 1150, len: 58, yaw: -0.9 },
    { x: 820, z: 520, len: 70, yaw: 2.6 },
  ];
  // Lampu approach: barisan putih memanjang ke barat threshold (pilot lihat
  // dari approach). Jarak 40 m, 5 lampu.
  const approachPositions = [];
  for (let i = 1; i <= 5; i += 1) {
    approachPositions.push([RUNWAY.cx - RUNWAY.length / 2 - i * 55, 3.0, RUNWAY.cz]);
  }

  return { terrain, ice, runway, ring, light, floe, texSnow, texRunway, texMetal, lightPositions, floes, stationModule, stationTower, beacon, station, shipHull, shipSuper, ships, approachPositions };
}

// Arah segmen (ring sebelumnya -> ring ini), untuk orientasi torus ring.
export function ringYaw(index, rings) {
  const prev = index === 0
    ? [RUNWAY.cx - RUNWAY.length / 2, RUNWAY.y + 30, RUNWAY.cz]
    : rings[index - 1];
  const c = rings[index];
  const dx = c[0] - prev[0]; const dz = c[2] - prev[2];
  return Math.atan2(dx, dz);
}
