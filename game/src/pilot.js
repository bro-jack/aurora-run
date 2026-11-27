// AURORA RUN — pilot.js
// Autopilot MURNI (tanpa DOM/WebGL): dipakai sim headless dan mode ?auto=1.
// Prinsip: CARROT CHASING di segmen jalur — bidik titik di depan proyeksi jet
// pada segmen (ring sebelumnya -> ring berikutnya). Pure pursuit ke pusat ring
// TERBUKTI bikin jet mengorbit dan meleset (turn radius ~300 m): jangan pernah
// bidik pusat ring langsung kecuali jet sudah sejajar di garis segmen.
// Setelah ring terakhir: segmen landing (ring12 -> intercept -> threshold -> touchdown).
import { RUNWAY, JET } from './config.js';
import { clamp, angleDiff, bearingTo } from './math.js';
import { nextRingInfo } from './flight.js';

const LAND_WAYPOINTS = [
  [-1850, 120, 900], // intercept centerline dari barat, 1.5 km sebelum threshold
  [-350, 10, 900], // threshold runway
  [60, 4, 900], // touchdown
];

// Carrot di segmen a -> b: proyeksikan jet ke segmen, bidik `look` meter di depan
// proyeksi sepanjang segmen. Lookahead ADAPTIF: mengecil saat mendekati ujung
// segmen (look = 0.5 * jarak ke ujung, min 60 m) — kalau look tetap 380 m, jet
// yang melenceng 80 m tidak pernah menutup gap sebelum ring (error bearing kecil).
// Kalau proyeksi sudah di ujung segmen (t >= 0.98), bidik pusat ujung langsung.
function carrotTarget(pos, a, b, distToB) {
  const abx = b[0] - a[0]; const abz = b[2] - a[2];
  const len = Math.hypot(abx, abz) || 1;
  let t = ((pos[0] - a[0]) * abx + (pos[2] - a[2]) * abz) / (len * len);
  if (t >= 0.98) return [b[0], b[1], b[2]];
  t = clamp(t, 0, 1);
  const look = clamp(distToB * 0.5, 60, 380);
  const dx = abx / len; const dz = abz / len;
  const px = a[0] + abx * t + dx * look;
  const pz = a[2] + abz * t + dz * look;
  const py = a[1] + (b[1] - a[1]) * clamp(t + look / len, 0, 1);
  return [px, py, pz];
}

// Jarak lateral (meter) dari posisi ke segmen a -> b di bidang XZ.
function lateralError(pos, a, b) {
  const abx = b[0] - a[0]; const abz = b[2] - a[2];
  const len2 = abx * abx + abz * abz || 1;
  let t = ((pos[0] - a[0]) * abx + (pos[2] - a[2]) * abz) / len2;
  t = clamp(t, 0, 1);
  const px = a[0] + abx * t; const pz = a[2] + abz * t;
  return Math.hypot(pos[0] - px, pos[2] - pz);
}

export function pilotInput(st, dt) {
  // Fase darat: throttle penuh, lurus; rotate saat mencapai kecepatan lepas landas.
  if (!st.airborne && st.speed < JET.takeoffSpeed) {
    return { throttle: 1, bankTarget: 0, pitchTarget: st.speed >= JET.takeoffSpeed - 6 ? 0.12 : 0 };
  }
  if (!st.airborne) {
    return { throttle: 1, bankTarget: 0, pitchTarget: 0.16 };
  }

  let target; let targetSpeed = JET.cruiseSpeed; let isLanding = false;
  if (st.ringIndex < st.rings.length) {
    const info = nextRingInfo(st);
    const prev = st.ringIndex === 0
      ? [RUNWAY.cx - RUNWAY.length / 2, RUNWAY.y + 30, RUNWAY.cz]
      : st.rings[st.ringIndex - 1];
    target = carrotTarget(st.pos, prev, info.target, info.dist);
    if (lateralError(st.pos, prev, info.target) > 60) targetSpeed = Math.min(targetSpeed, 85);
  } else {
    // Landing: jalur segmen ring12 -> WP0 -> WP1 -> WP2, carrot di segmen aktif.
    // Segmen dipilih STATEFUL (st.landSeg): naik saat jet dalam 200 m dari ujung
    // segmen. Pilih ulang dari proyeksi TERBUKTI gagal — jet yang sudah lewat
    // WP0 punya proyeksi < 0.98 di segmen lama dan mengorbit selamanya.
    isLanding = true;
    const lastRing = st.rings[st.rings.length - 1];
    const path = [lastRing, LAND_WAYPOINTS[0], LAND_WAYPOINTS[1], LAND_WAYPOINTS[2]];
    while (st.landSeg < path.length - 2) {
      const end = path[st.landSeg + 1];
      if (Math.hypot(st.pos[0] - end[0], st.pos[2] - end[2]) < 200) st.landSeg += 1;
      else break;
    }
    const seg = st.landSeg;
    target = carrotTarget(st.pos, path[seg], path[seg + 1], Math.hypot(st.pos[0] - path[seg + 1][0], st.pos[2] - path[seg + 1][2]));
    if (seg === 2) {
      // Segmen final: bidik DI BAWAH tanah (y=0) — TAPI hanya setelah jet sudah
      // di atas runway (x > -300). Kalau aim y=0 dimulai dari x=-550, jet
      // touchdown di x=-389 — 39 m SEBELUM threshold runway (onLake, 'rough').
      // Kontrol proporsional ke target DI permukaan (y=4) TERBUKTI bikin jet
      // melayang asimtotik di y=4-5 dan tidak pernah touchdown.
      if (st.pos[0] > -300) {
        target = [target[0], 0, RUNWAY.cz];
      }
      if (st.pos[0] > LAND_WAYPOINTS[2][0] + 50) {
        target = [st.pos[0] + 300, 0, RUNWAY.cz]; // sudah lewat touchdown: lurus di runway
      }
    }
    const distTD = Math.hypot(st.pos[0] - LAND_WAYPOINTS[2][0], st.pos[2] - LAND_WAYPOINTS[2][2]);
    targetSpeed = seg === 2 ? 58 : 74;
    if (seg === 2 && distTD < 300) targetSpeed = 58;
  }

  // Heading: bank proporsional ke selisih bearing (dibatasi).
  const desiredHeading = bearingTo(st.pos, target);
  const hErr = angleDiff(st.heading, desiredHeading);
  const bankTarget = clamp(hErr * 2.0, -JET.maxBank, JET.maxBank);
  if (Math.abs(hErr) > 0.5) targetSpeed = Math.min(targetSpeed, 78);
  if (Math.abs(hErr) > 0.9) targetSpeed = Math.min(targetSpeed, 65); // belok besar -> pelan, radius belok mengecil

  // Altitude: pitch proporsional ke selisih altitude, dibatasi lembut.
  const altErr = target[1] - st.pos[1];
  let pitchTarget = clamp(altErr * 0.011, -0.30, 0.34);
  if (isLanding) {
    const distTD = Math.hypot(st.pos[0] - LAND_WAYPOINTS[2][0], st.pos[2] - LAND_WAYPOINTS[2][2]);
    // Flare HANYA kalau sink rate masih > 2.5 m/s di dekat touchdown: pitch 0.07
    // TERBUKTI bikin jet balon (naik 9 -> 30 m) dan melayang melewati runway.
    // Pitch 0.03 cukup mengurangi sink tanpa membuat jet naik.
    if (distTD < 150 && st.pos[1] < 12 && st.sinkRate > 2.5) {
      pitchTarget = 0.03; // flare lembut: kurangi sink rate, jangan sampai naik
    }
  }

  // Throttle: kejar target speed; kurangi saat menukik tajam.
  let throttle = clamp(0.55 + (targetSpeed - st.speed) * 0.022, 0.15, 1);
  if (pitchTarget < -0.1) throttle = Math.min(throttle, 0.45);
  if (isLanding) throttle = Math.min(throttle, 0.6);
  return { throttle, bankTarget, pitchTarget };
}
