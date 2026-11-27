import { initialState, stepFlight, nextRingInfo } from '../game/src/flight.js';
import { pilotInput } from '../game/src/pilot.js';
import { V3 } from '../game/src/math.js';
const st = initialState('aurora', '7');
const dt = 1/60;
for (let s = 0; s < 60*40; s++) {
  const inp = pilotInput(st, dt);
  stepFlight(st, inp, dt);
  if (s % 60 === 0) {
    const info = nextRingInfo(st);
    const d = V3.dist(st.pos, info.target);
    console.log(`t=${st.time.toFixed(0)} pos=[${st.pos.map(v=>v.toFixed(0))}] hdg=${(st.heading*57.3).toFixed(0)} bank=${(st.bank*57.3).toFixed(0)} spd=${st.speed.toFixed(0)} ring=${st.ringIndex} distRing=${d.toFixed(0)} prevDist=${st.prevRingDist === Infinity ? 'Inf' : st.prevRingDist.toFixed(0)} thr=${inp.throttle.toFixed(2)} bankT=${(inp.bankTarget*57.3).toFixed(0)} pitchT=${(inp.pitchTarget*57.3).toFixed(0)}`);
  }
  if (st.phase === 'won' || st.phase === 'crashed') { console.log('END', st.phase, st.crashReason); break; }
}
