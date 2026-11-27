// AURORA RUN — geo.js
// Pembangun geometri tulis tangan: lathe, box, extrude bevel, torus, sphere,
// cylinder, gridPlane (terrain dengan normal halus + warna vertex), plus tekstur
// canvas prosedural (metal, salju, runway es, panel instrumen).
import { V3 } from './math.js';

function assemble(positions, normals, uvs, colors, indices) {
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: colors ? new Float32Array(colors) : null,
    indices: positions.length / 3 > 65535 ? new Uint32Array(indices) : new Uint16Array(indices),
  };
}

// Lathe: profil [radius, y] diputar mengelilingi sumbu Y. Ujung r=0 menutup.
export function lathe(profile, segments = 32, uvScale = [1, 1]) {
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  const rings = profile.length;
  for (let i = 0; i < rings; i += 1) {
    const [r, y] = profile[i];
    for (let j = 0; j <= segments; j += 1) {
      const a = (j / segments) * Math.PI * 2;
      const c = Math.cos(a); const s = Math.sin(a);
      pos.push(r * c, y, r * s);
      nor.push(c, 0, s);
      uv.push((j / segments) * uvScale[0], (i / (rings - 1)) * uvScale[1]);
      col.push(1, 1, 1);
    }
  }
  // Normal halus: rata-rata arah radial + kemiringan profil.
  for (let i = 0; i < rings; i += 1) {
    const r0 = profile[Math.max(0, i - 1)][0]; const y0 = profile[Math.max(0, i - 1)][1];
    const r1 = profile[Math.min(rings - 1, i + 1)][0]; const y1 = profile[Math.min(rings - 1, i + 1)][1];
    const dr = r1 - r0; const dy = y1 - y0;
    const n = V3.norm([dy, -dr, 0]);
    for (let j = 0; j <= segments; j += 1) {
      const a = (j / segments) * Math.PI * 2;
      const k = (i * (segments + 1) + j) * 3;
      nor[k] = Math.cos(a) * n[0]; nor[k + 1] = n[1]; nor[k + 2] = Math.sin(a) * n[0];
    }
  }
  for (let i = 0; i < rings - 1; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = i * (segments + 1) + j;
      const b = a + segments + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return assemble(pos, nor, uv, col, idx);
}

// Box dengan UV per-muka 0..1 dan warna vertex putih.
export function box(w, h, d) {
  const x = w / 2; const y = h / 2; const z = d / 2;
  const faces = [
    // +x, -x, +y, -y, +z, -z
    { n: [1, 0, 0], v: [[x, -y, -z], [x, -y, z], [x, y, z], [x, y, -z]] },
    { n: [-1, 0, 0], v: [[-x, -y, z], [-x, -y, -z], [-x, y, -z], [-x, y, z]] },
    { n: [0, 1, 0], v: [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]] },
    { n: [0, -1, 0], v: [[-x, -y, z], [x, -y, z], [x, -y, -z], [-x, -y, -z]] },
    { n: [0, 0, 1], v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]] },
    { n: [0, 0, -1], v: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]] },
  ];
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  faces.forEach((f) => {
    const base = pos.length / 3;
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    f.v.forEach((p, k) => { pos.push(...p); nor.push(...f.n); uv.push(...uvs[k]); col.push(1, 1, 1); });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return assemble(pos, nor, uv, col, idx);
}

// Extrude bevel: outline 2D (x,z) diekstrusi sepanjang Y dengan bevel.
// Dipakai sayap, fin, stabilator — permukaan atas/bawah miring (camber kasar),
// tepi membulat via 2 langkah bevel. t = ketebalan total, b = bevel.
export function beveledExtrude(outline, t, b) {
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  const n = outline.length;
  const half = t / 2;
  // Lapisan: bawah-bevel, bawah, atas, atas-bevel (y = -half, -half+b, half-b, half).
  const layers = [
    { y: -half, s: 0.92, ny: -0.55 },
    { y: -half + b, s: 1.0, ny: -0.18 },
    { y: half - b, s: 1.0, ny: 0.18 },
    { y: half, s: 0.92, ny: 0.55 },
  ];
  layers.forEach((L) => {
    const cx = outline.reduce((a, p) => a + p[0], 0) / n;
    const cz = outline.reduce((a, p) => a + p[1], 0) / n;
    outline.forEach((p) => {
      const x = cx + (p[0] - cx) * L.s;
      const z = cz + (p[1] - cz) * L.s;
      pos.push(x, L.y, z);
      nor.push(0, L.ny, 0);
      uv.push((p[0] + 8) / 16, (p[1] + 8) / 16);
      col.push(1, 1, 1);
    });
  });
  // Sisi: quad antar lapisan bersebelahan.
  for (let l = 0; l < 3; l += 1) {
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a = l * n + i; const b2 = l * n + j; const c = (l + 1) * n + j; const d = (l + 1) * n + i;
      idx.push(a, b2, c, a, c, d);
    }
  }
  // Tutup atas + bawah (fan dari centroid).
  const topBase = pos.length / 3;
  pos.push(0, half, 0); nor.push(0, 1, 0); uv.push(0.5, 0.5); col.push(1, 1, 1);
  const botBase = pos.length / 3;
  pos.push(0, -half, 0); nor.push(0, -1, 0); uv.push(0.5, 0.5); col.push(1, 1, 1);
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    idx.push(3 * n + i, 3 * n + j, topBase);
    idx.push(j, i, botBase);
  }
  // Normal sisi: hitung dari arah tepi (rata-rata dua segmen).
  for (let l = 0; l < 4; l += 1) {
    for (let i = 0; i < n; i += 1) {
      const p0 = outline[(i - 1 + n) % n]; const p1 = outline[i]; const p2 = outline[(i + 1) % n];
      const e1 = V3.norm([p1[0] - p0[0], 0, p1[1] - p0[1]]);
      const e2 = V3.norm([p2[0] - p1[0], 0, p2[1] - p1[1]]);
      const ex = (e1[0] + e2[0]) / 2; const ez = (e1[2] + e2[2]) / 2;
      const k = (l * n + i) * 3;
      nor[k] = ez; nor[k + 1] = layers[l].ny; nor[k + 2] = -ex;
      const len = Math.hypot(nor[k], nor[k + 1], nor[k + 2]) || 1;
      nor[k] /= len; nor[k + 1] /= len; nor[k + 2] /= len;
    }
  }
  return assemble(pos, nor, uv, col, idx);
}

export function torus(radius, tube, radialSeg = 24, tubularSeg = 48) {
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  for (let i = 0; i <= tubularSeg; i += 1) {
    const u = (i / tubularSeg) * Math.PI * 2;
    const cu = Math.cos(u); const su = Math.sin(u);
    for (let j = 0; j <= radialSeg; j += 1) {
      const v = (j / radialSeg) * Math.PI * 2;
      const cv = Math.cos(v); const sv = Math.sin(v);
      const x = (radius + tube * cv) * cu;
      const y = tube * sv;
      const z = (radius + tube * cv) * su;
      pos.push(x, y, z);
      nor.push(cv * cu, sv, cv * su);
      uv.push(i / tubularSeg, j / radialSeg);
      col.push(1, 1, 1);
    }
  }
  for (let i = 0; i < tubularSeg; i += 1) {
    for (let j = 0; j < radialSeg; j += 1) {
      const a = i * (radialSeg + 1) + j;
      const b = a + radialSeg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return assemble(pos, nor, uv, col, idx);
}

export function sphere(radius, wSeg = 32, hSeg = 20) {
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  for (let i = 0; i <= hSeg; i += 1) {
    const th = (i / hSeg) * Math.PI;
    for (let j = 0; j <= wSeg; j += 1) {
      const ph = (j / wSeg) * Math.PI * 2;
      const x = radius * Math.sin(th) * Math.cos(ph);
      const y = radius * Math.cos(th);
      const z = radius * Math.sin(th) * Math.sin(ph);
      pos.push(x, y, z);
      const n = V3.norm([x, y, z]);
      nor.push(...n);
      uv.push(j / wSeg, i / hSeg);
      col.push(1, 1, 1);
    }
  }
  for (let i = 0; i < hSeg; i += 1) {
    for (let j = 0; j < wSeg; j += 1) {
      const a = i * (wSeg + 1) + j;
      const b = a + wSeg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return assemble(pos, nor, uv, col, idx);
}

export function cylinder(rTop, rBottom, height, seg = 24) {
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  for (let i = 0; i <= seg; i += 1) {
    const a = (i / seg) * Math.PI * 2;
    const c = Math.cos(a); const s = Math.sin(a);
    pos.push(rBottom * c, -height / 2, rBottom * s);
    nor.push(c, 0, s); uv.push(i / seg, 0); col.push(1, 1, 1);
    pos.push(rTop * c, height / 2, rTop * s);
    nor.push(c, 0, s); uv.push(i / seg, 1); col.push(1, 1, 1);
  }
  for (let i = 0; i < seg; i += 1) {
    const a = i * 2; const b = a + 2;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return assemble(pos, nor, uv, col, idx);
}

// Grid terrain: heightFn(x,z) -> y, colorFn(x,z,y,slope) -> [r,g,b].
// Normal dihitung dari beda hingga (halus, tanpa faceted).
// uvScale: pengali UV (terrain pakai >1 supaya tekstur salju nge-tile,
// runway/es pakai 1 supaya tekstur strip tetap 0..1).
export function gridPlane(size, segments, heightFn, colorFn, uvScale = 1) {
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  const step = size / segments;
  const half = size / 2;
  const H = [];
  for (let i = 0; i <= segments; i += 1) {
    H[i] = [];
    for (let j = 0; j <= segments; j += 1) {
      H[i][j] = heightFn(-half + j * step, -half + i * step);
    }
  }
  for (let i = 0; i <= segments; i += 1) {
    for (let j = 0; j <= segments; j += 1) {
      const x = -half + j * step; const z = -half + i * step;
      const y = H[i][j];
      pos.push(x, y, z);
      const hx = H[i][Math.min(segments, j + 1)] - H[i][Math.max(0, j - 1)];
      const hz = H[Math.min(segments, i + 1)][j] - H[Math.max(0, i - 1)][j];
      const n = V3.norm([-hx / (2 * step), 1, -hz / (2 * step)]);
      nor.push(...n);
      uv.push((j / segments) * uvScale, (i / segments) * uvScale);
      const slope = 1 - n[1];
      col.push(...colorFn(x, z, y, slope));
    }
  }
  for (let i = 0; i < segments; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = i * (segments + 1) + j;
      const b = a + segments + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return assemble(pos, nor, uv, col, idx);
}

// ---------- Tekstur canvas prosedural ----------
function seededRand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Metal jet: grain halus (bukan blotch besar), seam 1px, rivet 1px.
export function metalCanvas() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const rnd = seededRand(1337);
  g.fillStyle = '#9aa0a7'; // dasar metal lebih gelap: jet gunmetal, bukan putih
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i += 1) {
    const v = 150 + Math.floor(rnd() * 60);
    g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.5)`;
    g.fillRect(rnd() * 512, rnd() * 512, 1.5 + rnd() * 3, 1.5 + rnd() * 3);
  }
  for (let i = 0; i < 5200; i += 1) {
    const v = 130 + Math.floor(rnd() * 30);
    g.fillStyle = `rgba(${v},${v},${v},0.6)`;
    g.fillRect(rnd() * 512, rnd() * 512, 1, 1);
  }
  // Panel seams (tipis, teratur seperti pesawat beneran) — kontras dinaikkan
  // supaya grain + panel kebaca dari jarak screenshot.
  g.strokeStyle = 'rgba(45,48,54,0.8)';
  g.lineWidth = 1;
  for (let y = 64; y < 512; y += 64) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
  }
  for (let x = 0; x < 512; x += 128) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke();
  }
  // Rivet di sepanjang seam.
  g.fillStyle = 'rgba(55,59,65,0.8)';
  for (let y = 64; y < 512; y += 64) {
    for (let x = 8; x < 512; x += 16) g.fillRect(x, y - 3, 1, 1);
  }
  return c;
}

// Salju: putih-biru dengan grain + bercak biru pucat.
export function snowCanvas() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const rnd = seededRand(4242);
  g.fillStyle = '#d5deea';
  g.fillRect(0, 0, 512, 512);
  // Bercak biru gelap skala besar (drift salju) — kontras kuat supaya kebaca.
  for (let i = 0; i < 46; i += 1) {
    const x = rnd() * 512; const y = rnd() * 512; const r = 26 + rnd() * 70;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(120,145,185,0.65)');
    grad.addColorStop(1, 'rgba(120,145,185,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Bercak putih terang.
  for (let i = 0; i < 30; i += 1) {
    const x = rnd() * 512; const y = rnd() * 512; const r = 18 + rnd() * 50;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(245,250,255,0.55)');
    grad.addColorStop(1, 'rgba(245,250,255,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Grain kasar.
  for (let i = 0; i < 14000; i += 1) {
    const v = 185 + Math.floor(rnd() * 60);
    g.fillStyle = `rgba(${v},${v + 4},${Math.min(255, v + 14)},0.55)`;
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  // Garis drift panjang (angin): goresan tipis diagonal.
  g.strokeStyle = 'rgba(170,190,220,0.35)';
  g.lineWidth = 2;
  for (let i = 0; i < 26; i += 1) {
    const x = rnd() * 512; const y = rnd() * 512; const len = 40 + rnd() * 90;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + len * 0.25); g.stroke();
  }
  return c;
}

// Landasan es: strip abu gelap + garis putih + centreline putus + angka "09" + lampu tepi cyan.
export function runwayCanvas() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#4a5158';
  g.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 3000; i += 1) {
    const v = 62 + Math.floor(Math.random() * 30);
    g.fillStyle = `rgba(${v},${v + 3},${v + 6},0.5)`;
    g.fillRect(Math.random() * 1024, Math.random() * 128, 2, 2);
  }
  // Garis tepi putih (ditebalkan supaya kebaca dari approach).
  g.fillStyle = 'rgba(245,248,252,0.95)';
  g.fillRect(0, 5, 1024, 6);
  g.fillRect(0, 117, 1024, 6);
  // Centreline putus-putus.
  g.fillStyle = 'rgba(245,248,252,0.95)';
  for (let x = 40; x < 1024; x += 80) g.fillRect(x, 60, 44, 8);
  // Threshold bars di kedua ujung.
  for (let x = 16; x < 120; x += 14) { g.fillRect(x, 20, 8, 88); }
  for (let x = 904; x < 1008; x += 14) { g.fillRect(x, 20, 8, 88); }
  // Angka "09" di dekat threshold barat (dibaca pilot saat approach dari barat).
  g.fillStyle = 'rgba(240,244,248,0.95)';
  g.font = 'bold 56px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('09', 180, 64);
  g.fillText('09', 844, 64);
  return c;
}

// Panel instrumen: 3 layar live (radar / ADI / ENG) — canvas dinamis, di-repaint
// dari state terbang setiap frame ke-3. Mengembalikan { canvas, repaint(state) }.
export function panelCanvas() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  function screen(x, w, title) {
    g.fillStyle = '#06121a';
    g.fillRect(x, 8, w, 240);
    g.strokeStyle = 'rgba(80,200,220,0.7)';
    g.lineWidth = 2;
    g.strokeRect(x, 8, w, 240);
    g.fillStyle = '#7fe7ff';
    g.font = 'bold 20px monospace';
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(title, x + 10, 14);
  }
  function repaint(st) {
    g.clearRect(0, 0, 1024, 256);
    // RADAR kiri (320): sweep berputar + blip ring berikutnya (amber) + runway (hijau).
    screen(8, 320, 'TAC RADAR');
    const cx = 168; const cy = 140; const R = 92;
    g.strokeStyle = 'rgba(120,230,160,0.5)';
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(cx, cy, R * 0.55, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    const sweep = (st.time * 1.4) % (Math.PI * 2);
    // (gradien conic tidak dipakai — radar digambar manual dengan arc + sweep)
    g.strokeStyle = 'rgba(140,255,170,0.9)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R); g.stroke();
    // Blip ring berikutnya (relatif terhadap jet): amber.
    const bx = cx + Math.cos(st.ringBearing) * 58;
    const by = cy - Math.sin(st.ringBearing) * 58;
    g.fillStyle = '#ffb347';
    g.beginPath(); g.arc(bx, by, 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7dff9e';
    g.beginPath(); g.arc(cx - 40, cy + 55, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7fe7ff'; g.font = '16px monospace';
    g.fillText('RING ' + st.ringIndex + '/' + st.ringTotal, 18, 224);
    // ADI tengah (360): horizon miring ikut bank + pitch ladder.
    screen(344, 360, 'ADI / HORIZON');
    const ax = 524; const ay = 128;
    g.save();
    g.beginPath(); g.rect(352, 40, 344, 200); g.clip();
    g.translate(ax, ay);
    g.rotate(-st.bank);
    const py = st.pitch * 260;
    g.fillStyle = '#2f7fc4';
    g.fillRect(-200, -200 + py, 400, 200);
    g.fillStyle = '#8a6a45';
    g.fillRect(-200, py, 400, 200);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(-200, py); g.lineTo(200, py); g.stroke();
    for (let d = -20; d <= 20; d += 10) {
      if (d === 0) continue;
      const yy = py - d * 6;
      g.beginPath(); g.moveTo(-40, yy); g.lineTo(40, yy); g.stroke();
    }
    g.restore();
    g.strokeStyle = '#ffd34d'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(ax - 46, ay); g.lineTo(ax - 14, ay); g.moveTo(ax + 14, ay); g.lineTo(ax + 46, ay); g.stroke();
    g.beginPath(); g.moveTo(ax, ay - 8); g.lineTo(ax, ay + 8); g.stroke();
    // ENG kanan (320): THR / FUEL bar + SPD / ALT.
    screen(720, 296, 'ENG / FUEL / SYS');
    const bar = (y, label, frac, color) => {
      g.fillStyle = '#bfe9ff'; g.font = 'bold 18px monospace';
      g.fillText(label, 736, y);
      g.fillStyle = 'rgba(255,255,255,0.15)';
      g.fillRect(736, y + 8, 264, 18);
      g.fillStyle = color;
      g.fillRect(736, y + 8, 264 * Math.max(0, Math.min(1, frac)), 18);
      g.fillStyle = '#fff';
      g.fillText(Math.round(frac * 100) + '%', 736, y + 46);
    };
    bar(48, 'THR', st.throttle, '#ff9d45');
    bar(122, 'FUEL', st.fuel / 100, st.fuel < 25 ? '#ff5252' : '#7dff9e');
    g.fillStyle = '#bfe9ff'; g.font = 'bold 20px monospace';
    g.fillText('SPD ' + Math.round(st.speed * 1.944) + ' KT', 736, 200);
    g.fillText('ALT ' + Math.round(st.alt * 3.281) + ' FT', 736, 226);
  }
  repaint({ time: 0, ringBearing: 0, ringIndex: 1, ringTotal: 12, bank: 0, pitch: 0, throttle: 0, fuel: 100, speed: 0, alt: 0 });
  return { canvas: c, repaint };
}
