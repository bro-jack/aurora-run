// AURORA RUN — hud.js
// HUD DOM + GPS moving map (canvas) + flight director & bearing bug (overlay canvas).
// Semua angka dari state terbang — tidak ada nilai hardcode.
import { RUNWAY, WORLD } from './config.js';
import { nextRingInfo, bearingToNextRing, scoreBreakdown } from './flight.js';
import { angleDiff } from './math.js';

function fmtTime(t) {
  const m = Math.floor(t / 60); const s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}

// Feed radio misi (ATURAN 13c): teks singkat bergilir — dressing naratif,
// display saja, tidak ada logika. [detik, siapa, pesan]
const COMMS = [
  [2, 'TOWER', 'Aurora Run, runway 09 clear for takeoff.'],
  [10, 'VIPER-2', 'On your right wing. Formation set.'],
  [22, 'TOWER', 'Aurora activity rising over the glacier.'],
  [38, 'VIPER-2', 'Visual on ring 3. You are clear.'],
  [58, 'TOWER', 'Icebreaker KAPITAN at the lake, keep clear.'],
  [78, 'VIPER-2', 'Beautiful night. Stay on the diamond.'],
  [102, 'TOWER', 'Research station AURORA-1 below you.'],
  [122, 'VIPER-2', 'Last rings. Bring her home.'],
];

export function initHud(doc) {
  const el = (id) => doc.getElementById(id);
  const gps = el('gps'); const gpsCtx = gps.getContext('2d');
  const overlay = el('overlay'); const ovCtx = overlay.getContext('2d');
  let msgTimer = 0; let lastMsg = '';
  let commsKey = '';

  function updateComms(st) {
    const vis = COMMS.filter(([t]) => t <= st.time).slice(-3);
    const key = vis.map(([t, w]) => t + w).join('|');
    if (key === commsKey) return;
    commsKey = key;
    const box = el('comms-lines');
    if (!box) return;
    box.innerHTML = vis.length > 0
      ? vis.map(([, w, m]) => '<div><span class="who">' + w + ':</span> ' + m + '</div>').join('')
      : '<div><span class="who">TOWER:</span> Aurora Run, stand by for takeoff.</div>';
  }

  function resizeOverlay() {
    overlay.width = window.innerWidth; overlay.height = window.innerHeight;
  }
  resizeOverlay();
  window.addEventListener('resize', resizeOverlay);

  function flash(msg) {
    const m = el('msg');
    m.textContent = msg; m.classList.add('show');
    lastMsg = msg; msgTimer = 2.2;
  }

  function drawGPS(st) {
    const W = gps.width; const H = gps.height;
    const S = W / 9000; // world +-4500 -> canvas
    const px = (x) => (x + 4500) * S;
    const py = (z) => (z + 4500) * S;
    gpsCtx.clearRect(0, 0, W, H);
    gpsCtx.fillStyle = 'rgba(6,14,24,0.82)';
    gpsCtx.fillRect(0, 0, W, H);
    // Danau beku.
    gpsCtx.strokeStyle = 'rgba(120,180,230,0.7)';
    gpsCtx.beginPath();
    gpsCtx.ellipse(px(WORLD.lake.cx), py(WORLD.lake.cz), WORLD.lake.hw * S, WORLD.lake.hd * S, 0, 0, Math.PI * 2);
    gpsCtx.stroke();
    // Rute.
    gpsCtx.strokeStyle = 'rgba(80,200,255,0.35)';
    gpsCtx.lineWidth = 1;
    gpsCtx.beginPath();
    gpsCtx.moveTo(px(RUNWAY.cx - RUNWAY.length / 2), py(RUNWAY.cz));
    for (const r of st.rings) gpsCtx.lineTo(px(r[0]), py(r[2]));
    gpsCtx.lineTo(px(RUNWAY.cx), py(RUNWAY.cz));
    gpsCtx.stroke();
    // Runway.
    gpsCtx.strokeStyle = '#ffd34d'; gpsCtx.lineWidth = 3;
    gpsCtx.beginPath();
    gpsCtx.moveTo(px(RUNWAY.cx - RUNWAY.length / 2), py(RUNWAY.cz));
    gpsCtx.lineTo(px(RUNWAY.cx + RUNWAY.length / 2), py(RUNWAY.cz));
    gpsCtx.stroke();
    // Ring: dilewati hijau, berikutnya amber berdenyut, lain cyan.
    st.rings.forEach((r, i) => {
      gpsCtx.beginPath();
      gpsCtx.arc(px(r[0]), py(r[2]), i === st.ringIndex ? 5 : 3.5, 0, Math.PI * 2);
      gpsCtx.fillStyle = i < st.ringIndex ? '#4ade80' : i === st.ringIndex ? '#ffb347' : '#38bdf8';
      gpsCtx.fill();
    });
    // Jet: segitiga searah heading.
    const jx = px(st.pos[0]); const jy = py(st.pos[2]);
    gpsCtx.save();
    gpsCtx.translate(jx, jy);
    gpsCtx.rotate(st.heading);
    gpsCtx.fillStyle = '#fff';
    gpsCtx.beginPath();
    gpsCtx.moveTo(0, -7); gpsCtx.lineTo(5, 6); gpsCtx.lineTo(-5, 6); gpsCtx.closePath();
    gpsCtx.fill();
    gpsCtx.restore();
  }

  function drawOverlay(st) {
    const W = overlay.width; const H = overlay.height;
    ovCtx.clearRect(0, 0, W, H);
    if (!st || st.phase === 'menu') return;
    const cx = W / 2; const cy = H * 0.42;
    // --- Flight director: diamond yang harus dikejar ---
    const info = nextRingInfo(st);
    const hErr = angleDiff(st.heading, bearingToNextRing(st));
    const altErr = info.target[1] - st.pos[1];
    const dx = Math.max(-0.6, Math.min(0.6, hErr)) * (W * 0.32);
    const dy = Math.max(-1, Math.min(1, -altErr / 120)) * (H * 0.22);
    // Crosshair tengah.
    ovCtx.strokeStyle = 'rgba(255,255,255,0.55)'; ovCtx.lineWidth = 2;
    ovCtx.beginPath();
    ovCtx.moveTo(cx - 14, cy); ovCtx.lineTo(cx + 14, cy);
    ovCtx.moveTo(cx, cy - 14); ovCtx.lineTo(cx, cy + 14);
    ovCtx.stroke();
    // Diamond target (cyan, berdenyut saat jauh).
    const pulse = 0.75 + 0.25 * Math.sin(st.time * 4);
    ovCtx.strokeStyle = `rgba(60,220,255,${pulse})`; ovCtx.lineWidth = 3;
    const d = 13;
    ovCtx.beginPath();
    ovCtx.moveTo(cx + dx, cy + dy - d); ovCtx.lineTo(cx + dx + d, cy + dy);
    ovCtx.lineTo(cx + dx, cy + dy + d); ovCtx.lineTo(cx + dx - d, cy + dy);
    ovCtx.closePath(); ovCtx.stroke();
    // Garis penghubung tipis.
    ovCtx.strokeStyle = 'rgba(60,220,255,0.35)'; ovCtx.lineWidth = 1;
    ovCtx.beginPath(); ovCtx.moveTo(cx, cy); ovCtx.lineTo(cx + dx, cy + dy); ovCtx.stroke();
    // --- Compass strip (atas) + bearing bug ---
    const stripY = 64; const stripW = Math.min(520, W * 0.6);
    const sx0 = cx - stripW / 2;
    ovCtx.fillStyle = 'rgba(4,10,18,0.55)';
    ovCtx.fillRect(sx0 - 10, stripY - 22, stripW + 20, 44);
    const hdgDeg = ((st.heading * 180) / Math.PI % 360 + 360) % 360;
    const pxPerDeg = stripW / 120;
    ovCtx.fillStyle = '#bfe9ff'; ovCtx.font = 'bold 13px monospace'; ovCtx.textAlign = 'center';
    for (let d = -60; d <= 60; d += 15) {
      let deg = Math.round(hdgDeg + d);
      deg = ((deg % 360) + 360) % 360;
      const x = cx + d * pxPerDeg;
      ovCtx.strokeStyle = 'rgba(190,230,255,0.6)'; ovCtx.lineWidth = 1;
      ovCtx.beginPath(); ovCtx.moveTo(x, stripY - 8); ovCtx.lineTo(x, stripY + (d % 45 === 0 ? 8 : 2)); ovCtx.stroke();
      if (d % 45 === 0) {
        const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg).padStart(3, '0');
        ovCtx.fillText(label, x, stripY + 20);
      }
    }
    // Bearing bug: segitiga amber di bearing ring berikutnya.
    const brg = ((bearingToNextRing(st) * 180) / Math.PI % 360 + 360) % 360;
    let rel = brg - hdgDeg; if (rel > 180) rel -= 360; if (rel < -180) rel += 360;
    if (Math.abs(rel) <= 62) {
      const bx = cx + rel * pxPerDeg;
      ovCtx.fillStyle = '#ffb347';
      ovCtx.beginPath();
      ovCtx.moveTo(bx, stripY - 22); ovCtx.lineTo(bx - 7, stripY - 32); ovCtx.lineTo(bx + 7, stripY - 32);
      ovCtx.closePath(); ovCtx.fill();
    }
    // Marker heading saat ini.
    ovCtx.fillStyle = '#fff';
    ovCtx.beginPath();
    ovCtx.moveTo(cx, stripY + 12); ovCtx.lineTo(cx - 6, stripY + 2); ovCtx.lineTo(cx + 6, stripY + 2);
    ovCtx.closePath(); ovCtx.fill();
  }

  function update(st, dt) {
    if (msgTimer > 0) {
      msgTimer -= dt;
      if (msgTimer <= 0) el('msg').classList.remove('show');
    }
    el('score').textContent = String(st.score);
    el('rings').textContent = st.ringsPassed + '/' + st.rings.length;
    el('time').textContent = fmtTime(st.time);
    el('fuel-num').textContent = Math.round(st.fuel) + '%';
    el('fuel-bar').style.width = Math.max(0, st.fuel) + '%';
    el('fuel-bar').classList.toggle('low', st.fuel < 25);
    el('dmg-bar').style.width = Math.max(0, st.damage) + '%';
    el('thr-bar').style.width = Math.round(st.throttle * 100) + '%';
    el('spd').textContent = Math.round(st.speed * 1.944) + ' KT';
    el('alt').textContent = Math.round(st.pos[1] * 3.281) + ' FT';
    el('hdg').textContent = String(Math.round(((st.heading * 180) / Math.PI % 360 + 360) % 360)).padStart(3, '0') + '°';
    const info = nextRingInfo(st);
    el('next').textContent = st.ringIndex < st.rings.length
      ? 'RING ' + (st.ringIndex + 1) + ' — ' + Math.round(info.dist) + ' m'
      : 'LAND — RUNWAY 09';
    // Dressing naratif (ATURAN 13c): objektif eksplisit + status wingman + comms.
    el('objective').textContent = st.mode === 'time'
      ? 'OBJECTIVE — ' + st.rings.length + ' RINGS · BEAT 02:30'
      : 'OBJECTIVE — ' + st.rings.length + ' RINGS TO ICE RUNWAY 09';
    el('wingman').textContent = st.phase === 'won' ? 'VIPER-2 · RTB'
      : (st.phase === 'flying' || st.phase === 'landing') ? 'VIPER-2 · FORMATION' : 'VIPER-2 · STANDBY';
    updateComms(st);
    drawGPS(st);
    drawOverlay(st);
  }

  function showEnd(st, kind) {
    const e = el('end');
    const bd = scoreBreakdown(st);
    el('end-title').textContent = kind === 'won'
      ? (st.landingQuality === 'perfect' ? 'PERFECT LANDING' : st.landingQuality === 'good' ? 'LANDED — GOOD' : st.landingQuality === 'rough' ? 'LANDED — ROUGH' : 'MISSION COMPLETE')
      : kind === 'crashed' ? 'CRASHED — ' + (st.crashReason || 'TERRAIN') : 'TIME UP';
    el('end-title').className = 'end-title ' + (kind === 'won' ? 'win' : 'lose');
    const rows = [
      ['Rings', st.ringsPassed + ' × 500', bd.rings],
      ['Dead Center', st.deadCenters + ' × 250', bd.deadCenter],
      ['Landing', st.landingQuality || '—', bd.landing],
      ['Time bonus', fmtTime(st.time), bd.timeBonus],
      ['Fuel bonus', Math.round(st.fuel) + '%', bd.fuelBonus],
    ];
    el('end-breakdown').innerHTML = rows.map(([k, v, p]) => (
      '<div class="bd-row"><span>' + k + '</span><span>' + v + '</span><b>+' + p + '</b></div>'
    )).join('') + '<div class="bd-row total"><span>TOTAL</span><span></span><b>' + bd.total + '</b></div>';
    e.classList.remove('hidden');
  }

  function hideEnd() { el('end').classList.add('hidden'); }

  return { update, flash, showEnd, hideEnd, drawGPS, drawOverlay, get lastMsg() { return lastMsg; } };
}
