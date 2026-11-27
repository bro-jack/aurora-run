// Sim headless: 4 seed x 3 mode, autopilot penuh. node exp/sim.mjs
import { initialState, stepFlight, scoreBreakdown } from '../game/src/flight.js';
import { pilotInput } from '../game/src/pilot.js';

const MODES = ['aurora', 'time', 'precision'];
const SEEDS = [1, 7, 21, 42];
let pass = 0; let fail = 0;
for (const mode of MODES) {
  for (const seed of SEEDS) {
    const st = initialState(mode, String(seed));
    const dt = 1 / 60;
    let steps = 0;
    while (st.phase !== 'won' && st.phase !== 'crashed' && st.phase !== 'timeout' && steps < 60 * 400) {
      const input = pilotInput(st, dt);
      stepFlight(st, input, dt);
      steps += 1;
    }
    const ok = st.phase === 'won';
    if (ok) pass += 1; else fail += 1;
    const bd = scoreBreakdown(st);
    console.log(`${mode} seed=${seed} ${ok ? 'WON' : st.phase.toUpperCase()} t=${st.time.toFixed(1)}s rings=${st.ringsPassed}/${st.rings.length} dc=${st.deadCenters} fuel=${st.fuel.toFixed(0)} score=${st.score} ${st.crashReason || ''} ${JSON.stringify(bd)}`);
  }
}
console.log(`SIM: ${pass}/12 WON, ${fail} gagal`);
process.exit(fail === 0 ? 0 : 1);
