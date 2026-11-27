import { initialState, stepFlight } from '../game/src/flight.js';
import { pilotInput } from '../game/src/pilot.js';
const st = initialState('aurora', '7');
const dt = 1/60;
for (let s = 0; s < 60*400; s++) {
  const inp = pilotInput(st, dt);
  stepFlight(st, inp, dt);
  if (st.time > 136 && s % 15 === 0) console.log(`t=${st.time.toFixed(1)} pos=[${st.pos.map(v=>v.toFixed(1))}] pitch=${(st.pitch*57.3).toFixed(1)} spd=${st.speed.toFixed(0)} sink=${st.sinkRate.toFixed(1)} phase=${st.phase}`);
  if (st.phase === 'won' || st.phase === 'crashed') { console.log('END', st.phase, 'quality=', st.landingQuality, 't=', st.time.toFixed(1), 'pos=', st.pos.map(v=>v.toFixed(1)), 'sink=', st.sinkRate.toFixed(1), 'spd=', st.speed.toFixed(0), 'hdg=', (st.heading*57.3).toFixed(0)); break; }
}
