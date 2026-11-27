import { initialState, stepFlight } from '../game/src/flight.js';
import { pilotInput } from '../game/src/pilot.js';
const st = initialState('aurora', '7');
const dt = 1/60;
let lastRing = -1;
for (let s = 0; s < 60*400; s++) {
  const inp = pilotInput(st, dt);
  stepFlight(st, inp, dt);
  if (st.ringIndex !== lastRing) { console.log(`t=${st.time.toFixed(0)} RING ${st.ringIndex} passed, pos=[${st.pos.map(v=>v.toFixed(0))}]`); lastRing = st.ringIndex; }
  if (st.ringIndex >= 12 && s % 600 === 0) console.log(`t=${st.time.toFixed(0)} LAND pos=[${st.pos.map(v=>v.toFixed(0))}] hdg=${(st.heading*57.3).toFixed(0)} pitch=${(st.pitch*57.3).toFixed(0)} bank=${(st.bank*57.3).toFixed(0)} spd=${st.speed.toFixed(0)} thr=${inp.throttle.toFixed(2)} fuel=${st.fuel.toFixed(0)} phase=${st.phase} air=${st.airborne} sink=${st.sinkRate.toFixed(1)}`);
  if (st.phase === 'won' || st.phase === 'crashed' || st.phase === 'timeout') { console.log('END', st.phase, st.crashReason, 't=', st.time.toFixed(1), 'score=', st.score); break; }
}
