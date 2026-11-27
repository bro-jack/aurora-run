import { initialState, stepFlight } from '../game/src/flight.js';
import { pilotInput } from '../game/src/pilot.js';
const st = initialState('aurora', '7');
const dt = 1/60;
for (let s = 0; s < 60*120; s++) {
  const inp = pilotInput(st, dt);
  stepFlight(st, inp, dt);
  if (s % 600 === 0) console.log(`t=${st.time.toFixed(0)} pos=[${st.pos.map(v=>v.toFixed(0))}] hdg=${(st.heading*57.3).toFixed(0)} pitch=${(st.pitch*57.3).toFixed(0)} bank=${(st.bank*57.3).toFixed(0)} spd=${st.speed.toFixed(0)} thr=${st.throttle.toFixed(2)} ring=${st.ringIndex} fuel=${st.fuel.toFixed(0)} phase=${st.phase} air=${st.airborne}`);
  if (st.phase === 'won' || st.phase === 'crashed') { console.log('END', st.phase, st.crashReason); break; }
}
