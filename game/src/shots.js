// AURORA RUN — shots.js
// Staging screenshot (?shot=N): jalankan autopilot headless (tanpa render) sampai
// kondisi framing tercapai, lalu serahkan ke render live. Semua frame adalah
// render asli game — bukan komposit.
import { stepFlight, nextRingInfo } from './flight.js';
import { pilotInput } from './pilot.js';

const DT = 1 / 60;
const MAX_STEPS = 60 * 400; // 400 detik sim

function runUntil(st, cond) {
  for (let i = 0; i < MAX_STEPS; i += 1) {
    if (st.phase === 'won' || st.phase === 'crashed' || st.phase === 'timeout') return st.phase;
    if (cond(st)) return 'staged';
    stepFlight(st, pilotInput(st, DT), DT);
  }
  return 'cap';
}

// N: 1 cover | 2 ring dekat | 3 landing | 4 win. Mengembalikan status staging.
export function stageShot(st, n) {
  if (n === 1) {
    // Cover: baru lewati 2 ring, mendekati ring 3 — chase view padat aksi.
    return runUntil(st, (s) => s.ringsPassed >= 2 && nextRingInfo(s).dist < 420);
  }
  if (n === 2) {
    // Ring dekat (KOKPIT): mendekati ring 5, jarak < 220 m — ring mengisi
    // frame dari kokpit, flight director + panel kebaca.
    return runUntil(st, (s) => s.ringsPassed >= 4 && nextRingInfo(s).dist < 220);
  }
  if (n === 3) {
    // Landing (SUDUT SAMPING): semua ring lewat, sudah di segmen final,
    // dan sudah dekat runway (x > -600, ~250 m sebelum threshold) — runway
    // + danau + icebreaker + stasiun AURORA-1 kebaca di satu frame.
    return runUntil(st, (s) => s.ringIndex >= s.rings.length && s.landSeg >= 1 && s.pos[1] < 60 && s.pos[0] > -600);
  }
  if (n === 4) {
    // Win: autopilot sampai menang, layar akhir tampil di atas jet parkir.
    return runUntil(st, () => false);
  }
  return 'staged';
}

export const SHOT_DEFS = [
  { name: '1-cover.jpg', query: '?shot=1&seed=7' },
  { name: '2-ring.jpg', query: '?shot=2&seed=7' },
  { name: '3-landing.jpg', query: '?shot=3&seed=7' },
  { name: '4-win.jpg', query: '?shot=4&seed=7' },
];
