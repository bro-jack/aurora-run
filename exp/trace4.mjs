import { initialState, stepFlight } from '../game/src/flight.js';
import { pilotInput } from '../game/src/pilot.js';
const st = initialState('aurora', '7');
const dt = 1/60;
for (let s = 0; s < 60*400; s++) {
  const inp = pilotInput(st, dt);
  stepFlight(st, inp, dt);
  if (st.time > 118 && st.time < 175 && s % 30 === 0) console.log(`t=${st.time.toFixed(1)} pos=[${st.pos.map(v=>v.toFixed(0))}] hdg=${(st.heading*57.3).toFixed(0)} pitch=${(st.pitch*57.3).toFixed(1)} bank=${(st.bank*57.3).toFixed(0)} spd=${st.speed.toFixed(0)} thr=${inp.throttle.toFixed(2)} pitchT=${(inp.pitchTarget*57.3).toFixed(1)} sink=${st.sinkRate.toFixed(1)} seg=${st.landSeg} phase=${st.phase} fuel=${st.fuel.toFixed(0)}`);
  if (st.phase === 'won' || st.phase === 'crashed') { console.log('END', st.phase, st.crashReason, 't=', st.time.toFixed(1), 'pos=', st.pos.map(v=>v.toFixed(0)), 'score=', st.score); break; }
}
