// AURORA RUN — render.js
// Perakit scene WebGL2: langit (aurora+bintang+bulan), terrain salju, laut beku,
// landasan, ring, jet + kokpit. Kamera chase/kokpit. Resolusi adaptif sampai 4K.
import { createProgram, createMesh, drawMesh } from './gl.js';
import { STANDARD_VS, STANDARD_FS, SKY_VS, SKY_FS, ICE_VS, ICE_FS, UNLIT_VS, UNLIT_FS } from './shaders.js';
import { sphere } from './geo.js';
import { M4, V3, clamp } from './math.js';
import { RUNWAY, WORLD } from './config.js';
import { ringYaw } from './world.js';
import { jetMatrix } from './jetmodel.js';

export const TIERS = [1280, 1920, 2560, 3840]; // lebar render internal (dinamis sampai 4K)
const MOON_DIR = V3.norm([-0.5, 0.62, -0.55]);
const FOG_COLOR = [0.02, 0.04, 0.09];
const FOG_DENSITY = 0.00009; // diturunkan: pegunungan jauh harus kebaca, bukan kabut

function makeProg(gl, vs, fs) {
  const p = createProgram(gl, vs, fs);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i += 1) {
    const info = gl.getActiveUniform(p, i);
    u[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

export function chaseCamera(st) {
  const fwd = [Math.sin(st.heading) * Math.cos(st.pitch), Math.sin(st.pitch), -Math.cos(st.heading) * Math.cos(st.pitch)];
  const eye = V3.add(V3.add(st.pos, V3.scale(fwd, -17)), [0, 4.5, 0]);
  const target = V3.add(st.pos, V3.scale(fwd, 60));
  return { eye, target, up: [0, 1, 0] };
}

export function cockpitCamera(st) {
  const jm = jetMatrix(st);
  const eye = M4.transformPoint(jm, [0, 1.18, 1.35]); // lebih tinggi + maju: lihat ke atas hidung, panel kebaca
  const target = M4.transformPoint(jm, [0, 0.55, 60]);
  const up = M4.transformDir(jm, [0, 1, 0]);
  return { eye, target, up };
}

// Kamera samping rendah (shot 3 landing): dari sisi selatan jalur approach,
// melihat jet dari samping + runway + danau + stasiun di depan — sudut beda
// dari chase view (belakang jet). Relatif terhadap heading, jadi aman di
// approach mana pun.
export function sideCamera(st) {
  const fwd = [Math.sin(st.heading) * Math.cos(st.pitch), Math.sin(st.pitch), -Math.cos(st.heading) * Math.cos(st.pitch)];
  const right = [Math.cos(st.heading), 0, Math.sin(st.heading)];
  // Dekat (46 m) supaya jet jadi subjek; target HANYA 40 m di depan jet —
  // target yang jauh (140 m) mendorong jet ke tepi frame. Bias utara (-z)
  // supaya stasiun AURORA-1 di tepi utara danau masuk frame.
  const eye = V3.add(st.pos, V3.add(V3.scale(right, 38), V3.add([0, 16, 0], V3.scale(fwd, -24))));
  const target = V3.add(st.pos, V3.add(V3.scale(fwd, 40), [0, -8, -25]));
  return { eye, target, up: [0, 1, 0] };
}

// Kamera menu: orbit pelan mengelilingi jet di atas landasan.
export function menuCamera(st, time) {
  const a = time * 0.08;
  const eye = [st.pos[0] + Math.sin(a) * 26, st.pos[1] + 7, st.pos[2] + Math.cos(a) * 26];
  return { eye, target: [st.pos[0], st.pos[1] + 1, st.pos[2]], up: [0, 1, 0] };
}

export function createRenderer(gl, world, jet) {
  const std = makeProg(gl, STANDARD_VS, STANDARD_FS);
  const sky = makeProg(gl, SKY_VS, SKY_FS);
  const ice = makeProg(gl, ICE_VS, ICE_FS);
  const unl = makeProg(gl, UNLIT_VS, UNLIT_FS);
  const skyMesh = createMesh(gl, sphere(1, 32, 16));
  // --- Salju turun (ATURAN 13b): awan titik di sekitar kamera, jatuh + wrap.
  // Posisi dunia absolut; tiap frame di-update CPU (420 titik = 5 KB/frame).
  const SNOW_N = 420;
  const snowPos = new Float32Array(SNOW_N * 3);
  const snowVel = new Float32Array(SNOW_N);
  for (let i = 0; i < SNOW_N; i += 1) {
    snowPos[i * 3] = (Math.random() - 0.5) * 120;
    snowPos[i * 3 + 1] = Math.random() * 50;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 120;
    snowVel[i] = 1.6 + Math.random() * 2.2;
  }
  const snowVao = gl.createVertexArray();
  const snowBuf = gl.createBuffer();
  gl.bindVertexArray(snowVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, snowBuf);
  gl.bufferData(gl.ARRAY_BUFFER, snowPos, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  let snowLastTime = 0;
  let tier = 0;
  let tierForced = false;
  let fpsAcc = 0; let fpsN = 0; let fpsTimer = 0;

  function setTier(i, forced = false) {
    tier = clamp(i, 0, TIERS.length - 1);
    tierForced = forced;
  }

  function setStd(u, model, opts) {
    gl.uniformMatrix4fv(u.uModel, false, new Float32Array(model));
    gl.uniformMatrix3fv(u.uNormal, false, new Float32Array(M4.normalMatrix(model)));
    gl.uniform3fv(u.uBaseColor, opts.baseColor || [1, 1, 1]);
    gl.uniform1i(u.uUseTex, opts.tex ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, opts.tex || world.texMetal);
    gl.uniform1i(u.uTex, 0);
    gl.uniform3fv(u.uEmissive, opts.emissive || [0, 0, 0]);
    gl.uniform1f(u.uEmissiveAmt, opts.emissiveAmt || 0);
    gl.uniform1f(u.uSpec, opts.spec !== undefined ? opts.spec : 0.4);
    gl.uniform1f(u.uShininess, opts.shininess || 40);
  }

  function setUnlit(u, model, color, opacity) {
    gl.uniformMatrix4fv(u.uModel, false, new Float32Array(model));
    gl.uniform1i(u.uUseTex, 0);
    gl.uniform3fv(u.uColor, color);
    gl.uniform1f(u.uOpacity, opacity);
  }

  function render(st, camera, time, opts = {}) {
    const cw = gl.canvas.width; const ch = gl.canvas.height;
    gl.viewport(0, 0, cw, ch);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = cw / ch;
    const proj = M4.perspective((58 * Math.PI) / 180, aspect, 0.5, 14000);
    const view = M4.lookAt(camera.eye, camera.target, camera.up);
    const projF = new Float32Array(proj); const viewF = new Float32Array(view);

    // --- langit (depth write off, digambar dulu) ---
    gl.useProgram(sky.p);
    gl.uniformMatrix4fv(sky.u.uProj, false, projF);
    gl.uniformMatrix4fv(sky.u.uView, false, viewF);
    gl.uniform1f(sky.u.uTime, time);
    gl.uniform3fv(sky.u.uMoonDir, MOON_DIR);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL); // langit di kedalaman far (1.0) — LESS menolaknya
    // (1.0 < 1.0 salah); LEQUAL meloloskan. Kembalikan ke LESS sesudahnya.
    // SKY_VS tidak pakai uModel — sphere digambar dengan view tanpa translasi
    // (rotasi saja), jadi vDir = aPos adalah arah langit yang benar.
    const viewRot = [view[0], view[1], view[2], 0, view[4], view[5], view[6], 0, view[8], view[9], view[10], 0, 0, 0, 0, 1];
    gl.uniformMatrix4fv(sky.u.uView, false, new Float32Array(viewRot));
    drawMesh(gl, skyMesh);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);

    // --- laut beku ---
    gl.useProgram(ice.p);
    gl.uniformMatrix4fv(ice.u.uProj, false, projF);
    gl.uniformMatrix4fv(ice.u.uView, false, viewF);
    gl.uniform3fv(ice.u.uMoonDir, MOON_DIR);
    gl.uniform3fv(ice.u.uCamPos, camera.eye);
    gl.uniform3fv(ice.u.uFogColor, FOG_COLOR);
    gl.uniform1f(ice.u.uFogDensity, FOG_DENSITY);
    gl.uniform1f(ice.u.uTime, time);
    const iceModel = M4.translate(WORLD.lake.cx, 0, WORLD.lake.cz);
    gl.uniformMatrix4fv(ice.u.uModel, false, new Float32Array(iceModel));
    gl.uniformMatrix3fv(ice.u.uNormal, false, new Float32Array(M4.normalMatrix(iceModel)));
    drawMesh(gl, world.ice);

    // --- terrain + runway + floes (STANDARD) ---
    gl.useProgram(std.p);
    gl.uniformMatrix4fv(std.u.uProj, false, projF);
    gl.uniformMatrix4fv(std.u.uView, false, viewF);
    gl.uniform3fv(std.u.uMoonDir, MOON_DIR);
    gl.uniform3fv(std.u.uMoonColor, [0.85, 0.9, 1.0]);
    gl.uniform3fv(std.u.uHemiSky, [0.10, 0.14, 0.24]);
    gl.uniform3fv(std.u.uHemiGround, [0.28, 0.32, 0.40]);
    gl.uniform3fv(std.u.uFogColor, FOG_COLOR);
    gl.uniform1f(std.u.uFogDensity, FOG_DENSITY);
    gl.uniform3fv(std.u.uCamPos, camera.eye);
    // Terrain: warna vertex + tekstur salju (grain + bercak, nge-tile 18x).
    setStd(std.u, M4.identity(), { baseColor: [1, 1, 1], tex: world.texSnow, spec: 0.25, shininess: 24 });
    drawMesh(gl, world.terrain);
    // Runway: tekstur landasan es.
    const rwModel = M4.mul(M4.translate(0, 2.35, RUNWAY.cz), M4.scale(1, 1, RUNWAY.width / 700));
    setStd(std.u, rwModel, { baseColor: [1, 1, 1], tex: world.texRunway, spec: 0.35, shininess: 30 });
    drawMesh(gl, world.runway);
    // Bongkahan es.
    for (const f of world.floes) {
      const fm = M4.mul(M4.translate(f.x, 2.4, f.z), M4.mul(M4.rotY(f.rot), M4.scale(f.s, f.h, f.s)));
      setStd(std.u, fm, { baseColor: [0.85, 0.9, 0.97], spec: 0.5, shininess: 60 });
      drawMesh(gl, world.floe);
    }

    // --- SET-PIECE (ATURAN 13): stasiun riset AURORA-1 + armada icebreaker ---
    // Stasiun: modul gelap + atap salju putih.
    for (const m of world.station.modules) {
      const mm = M4.mul(M4.translate(m.x, 2 + m.h / 2, m.z), M4.mul(M4.rotY(m.rot), M4.scale(m.w, m.h, m.d)));
      setStd(std.u, mm, { baseColor: [0.16, 0.20, 0.26], spec: 0.3, shininess: 25 });
      drawMesh(gl, world.stationModule);
      const roof = M4.mul(M4.translate(m.x, 2 + m.h + 0.5, m.z), M4.mul(M4.rotY(m.rot), M4.scale(m.w + 1, 1, m.d + 1)));
      setStd(std.u, roof, { baseColor: [0.85, 0.89, 0.95], spec: 0.25, shininess: 20 });
      drawMesh(gl, world.stationModule);
    }
    // Menara stasiun.
    const tw = world.station.tower;
    const tm = M4.mul(M4.translate(tw.x, 2 + tw.h / 2, tw.z), M4.scale(1, tw.h, 1));
    setStd(std.u, tm, { baseColor: [0.55, 0.58, 0.62], spec: 0.5, shininess: 50 });
    drawMesh(gl, world.stationTower);
    // Icebreaker: lambung merah + superstruktur putih + cerobong gelap.
    for (const s of world.ships) {
      const hm = M4.mul(M4.translate(s.x, 2 + 2.5, s.z), M4.mul(M4.rotY(s.yaw), M4.scale(s.len, 5, 13)));
      setStd(std.u, hm, { baseColor: [0.55, 0.14, 0.10], spec: 0.4, shininess: 40 });
      drawMesh(gl, world.shipHull);
      const sm = M4.mul(M4.translate(s.x, 2 + 7, s.z), M4.mul(M4.rotY(s.yaw), M4.scale(s.len * 0.35, 5, 10)));
      setStd(std.u, sm, { baseColor: [0.82, 0.85, 0.88], spec: 0.4, shininess: 40 });
      drawMesh(gl, world.shipSuper);
      const cm = M4.mul(M4.translate(s.x, 2 + 11, s.z), M4.mul(M4.rotY(s.yaw), M4.scale(4, 5, 4)));
      setStd(std.u, cm, { baseColor: [0.15, 0.15, 0.16], spec: 0.5, shininess: 50 });
      drawMesh(gl, world.shipSuper);
    }

    // --- ring (UNLIT) ---
    gl.useProgram(unl.p);
    gl.uniformMatrix4fv(unl.u.uProj, false, projF);
    gl.uniformMatrix4fv(unl.u.uView, false, viewF);
    gl.uniform1f(unl.u.uTime, time);
    const radius = st.ringRadius;
    for (let i = 0; i < st.rings.length; i += 1) {
      const c = st.rings[i];
      const yaw = ringYaw(i, st.rings);
      const pulse = i === st.ringIndex ? 1 + 0.045 * Math.sin(time * 3.2) : 1;
      // Torus geo.js berbaring di bidang XZ (sumbu Y) — rotX(90°) dulu supaya
      // ring BERDIRI vertikal (sumbu Z), baru rotY(yaw) menghadap arah segmen.
      const rm = M4.mul(M4.translate(c[0], c[1], c[2]), M4.mul(M4.rotY(yaw), M4.mul(M4.rotX(Math.PI / 2), M4.scale(radius * pulse, radius * pulse, radius * pulse))));
      if (i < st.ringIndex) {
        setUnlit(unl.u, rm, [0.25, 0.9, 0.5], 0.30);
        drawMesh(gl, world.ring);
      } else if (i === st.ringIndex) {
        // RING TARGET: oranye-emas PANAS + api — harus lompat di mata di
        // thumbnail. (1) Halo additive lebih besar, (2) torus inti
        // oranye-emas OPAK — additive membuat oranye jadi putih pucat,
        // (3) 16 percik api mengorbit di rim (additive, flicker).
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        const halo = M4.mul(M4.translate(c[0], c[1], c[2]), M4.mul(M4.rotY(yaw), M4.mul(M4.rotX(Math.PI / 2), M4.scale(radius * pulse * 1.22, radius * pulse * 1.22, radius * pulse * 1.22))));
        setUnlit(unl.u, halo, [1.0, 0.42, 0.06], 0.28);
        drawMesh(gl, world.ring);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        setUnlit(unl.u, rm, [1.0, 0.48, 0.05], 0.95);
        drawMesh(gl, world.ring);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        // Percik api di rim: torus lokal berbaring di bidang XZ, jadi titik
        // rim = transformPoint(rm, [cos a, 0, sin a]).
        for (let k = 0; k < 16; k += 1) {
          const a = time * 0.9 + k * (Math.PI * 2 / 16);
          const wob = 1.0 + 0.06 * Math.sin(time * 7 + k * 1.7);
          const px = M4.transformPoint(rm, [Math.cos(a) * wob, 0, Math.sin(a) * wob]);
          const flick = 0.7 + 0.3 * Math.sin(time * 11 + k * 2.4);
          const fc = k % 3 === 0 ? [1.0, 0.85, 0.35] : k % 3 === 1 ? [1.0, 0.5, 0.08] : [1.0, 0.3, 0.05];
          const pm = M4.mul(M4.translate(px[0], px[1], px[2]), M4.scale(3.4, 3.4, 3.4));
          setUnlit(unl.u, pm, fc, flick);
          drawMesh(gl, world.beacon);
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      } else {
        setUnlit(unl.u, rm, [0.15, 0.6, 0.75], 0.5);
        drawMesh(gl, world.ring);
      }
    }
    // Lampu tepi runway.
    for (const lp of world.lightPositions) {
      const lm = M4.translate(lp[0], lp[1], lp[2]);
      setUnlit(unl.u, lm, [1.0, 0.75, 0.35], 0.95);
      drawMesh(gl, world.light);
    }
    // Lampu approach: barisan putih ke barat threshold.
    for (const ap of world.approachPositions) {
      const am = M4.translate(ap[0], ap[1], ap[2]);
      setUnlit(unl.u, am, [0.95, 0.98, 1.0], 0.95);
      drawMesh(gl, world.light);
    }
    // Beacon stasiun (merah, berdenyut) + pita jendela hangat + lampu tiang kapal.
    const blink = 0.5 + 0.5 * Math.sin(time * 2.4);
    const bm = M4.mul(M4.translate(tw.x, 2 + tw.h + 1.5, tw.z), M4.scale(1.6, 1.6, 1.6));
    setUnlit(unl.u, bm, [1.0, 0.15, 0.1], 0.35 + 0.6 * blink);
    drawMesh(gl, world.beacon);
    for (const m of world.station.modules) {
      const wm2 = M4.mul(M4.translate(m.x, 2 + m.h * 0.6, m.z), M4.mul(M4.rotY(m.rot), M4.scale(m.w * 0.7, 1.2, m.d + 0.3)));
      setUnlit(unl.u, wm2, [1.0, 0.75, 0.35], 0.85);
      drawMesh(gl, world.stationModule);
    }
    for (const s of world.ships) {
      const sm2 = M4.mul(M4.translate(s.x, 2 + 13.5, s.z), M4.scale(1.5, 1.5, 1.5));
      setUnlit(unl.u, sm2, [1.0, 0.8, 0.4], 0.9);
      drawMesh(gl, world.beacon);
    }

    // --- jet (difaktorkan: dipakai lead + wingman VIPER-2) ---
    const jm = jetMatrix(st);
    gl.useProgram(std.p);
    gl.uniformMatrix4fv(std.u.uProj, false, projF);
    gl.uniformMatrix4fv(std.u.uView, false, viewF);
    gl.uniform3fv(std.u.uMoonDir, MOON_DIR);
    gl.uniform3fv(std.u.uMoonColor, [0.85, 0.9, 1.0]);
    gl.uniform3fv(std.u.uHemiSky, [0.10, 0.14, 0.24]);
    gl.uniform3fv(std.u.uHemiGround, [0.28, 0.32, 0.40]);
    gl.uniform3fv(std.u.uFogColor, FOG_COLOR);
    gl.uniform1f(std.u.uFogDensity, FOG_DENSITY);
    gl.uniform3fv(std.u.uCamPos, camera.eye);
    // Gunmetal gelap (bukan putih): tekstur metal gelap + kilau tajam.
    const gunmetal = { baseColor: [0.58, 0.61, 0.66], tex: world.texMetal, spec: 0.7, shininess: 90 };
    const dark = { baseColor: [0.22, 0.24, 0.28], spec: 0.8, shininess: 80 };
    function drawJetBody(jm2, withCanopy) {
      setStd(std.u, jm2, gunmetal); drawMesh(gl, jet.fuselage);
      setStd(std.u, jm2, gunmetal); drawMesh(gl, jet.wing);
      setStd(std.u, jm2, gunmetal); drawMesh(gl, jet.stab);
      const finL = M4.mul(jm2, M4.mul(M4.translate(-0.7, 0.55, 0), M4.rotZ(0.18)));
      const finR = M4.mul(jm2, M4.mul(M4.translate(0.7, 0.55, 0), M4.rotZ(-0.18)));
      setStd(std.u, finL, gunmetal); drawMesh(gl, jet.fin);
      setStd(std.u, finR, gunmetal); drawMesh(gl, jet.fin);
      const engL = M4.mul(jm2, M4.translate(-0.85, -0.2, -3.2));
      const engR = M4.mul(jm2, M4.translate(0.85, -0.2, -3.2));
      setStd(std.u, engL, dark); drawMesh(gl, jet.engine);
      setStd(std.u, engR, dark); drawMesh(gl, jet.engine);
      const nozL = M4.mul(jm2, M4.translate(-0.85, -0.2, -4.4));
      const nozR = M4.mul(jm2, M4.translate(0.85, -0.2, -4.4));
      setStd(std.u, nozL, { baseColor: [0.12, 0.12, 0.14], spec: 0.9, shininess: 100 }); drawMesh(gl, jet.nozzle);
      setStd(std.u, nozR, { baseColor: [0.12, 0.12, 0.14], spec: 0.9, shininess: 100 }); drawMesh(gl, jet.nozzle);
      // Canopy kaca gelap — JANGAN digambar di mode kokpit untuk jet sendiri:
      // kamera ada DI DALAM canopy, dan dari dalam kubahnya menutup seluruh layar.
      if (withCanopy) {
        setStd(std.u, jm2, { baseColor: [0.05, 0.08, 0.14], spec: 0.7, shininess: 80 }); drawMesh(gl, jet.canopy);
      }
    }
    drawJetBody(jm, !opts.cockpit);
    // Wingman VIPER-2: formasi kanan-belakang saat terbang (visual saja —
    // posisi diturunkan dari state lead, tidak ada logika baru). Disembunyikan
    // di kamera samping shot 3: dia terbang 16 m di kanan lead — persis di
    // depan kamera samping dan menutupi frame.
    let wm = null;
    if ((st.phase === 'flying' || st.phase === 'landing') && !opts.side) {
      const fwd = [Math.sin(st.heading) * Math.cos(st.pitch), Math.sin(st.pitch), -Math.cos(st.heading) * Math.cos(st.pitch)];
      const right = [Math.cos(st.heading), 0, Math.sin(st.heading)];
      const wpos = V3.add(st.pos, V3.add(V3.scale(right, 16), V3.add([0, 1, 0], V3.scale(fwd, 12))));
      wm = jetMatrix({ ...st, pos: wpos });
      drawJetBody(wm, true);
    }
    // Kokpit (dashboard + layar + bow) — hanya jet sendiri, ikut transform jet.
    setStd(std.u, M4.mul(jm, M4.translate(0, -0.05, 2.75)), { baseColor: [0.10, 0.11, 0.13], spec: 0.3, shininess: 20 });
    drawMesh(gl, jet.dash);
    setStd(std.u, M4.mul(jm, M4.translate(0, 0.02, 2.55)), { baseColor: [1, 1, 1], tex: jet.panelTex, emissive: [0.9, 0.95, 1.0], emissiveAmt: 0.65, spec: 0.1, shininess: 10 });
    drawMesh(gl, jet.screen);
    setStd(std.u, M4.mul(jm, M4.mul(M4.translate(0, 0.55, 2.35), M4.scale(1, 1.35, 1))), { baseColor: [0.16, 0.17, 0.19], spec: 0.6, shininess: 50 });
    drawMesh(gl, jet.bow);

    // --- afterburner berlapis + lampu sayap (UNLIT) ---
    gl.useProgram(unl.p);
    gl.uniformMatrix4fv(unl.u.uProj, false, projF);
    gl.uniformMatrix4fv(unl.u.uView, false, viewF);
    gl.uniform1f(unl.u.uTime, time);
    // Api 3 lapis translusen additive: luar oranye lebar, tengah kuning,
    // inti biru-putih panjang — bukan lagi satu kerucut oranye datar.
    function drawFlame(jm2) {
      const fl = (0.5 + st.throttle * 1.3) * (0.9 + 0.15 * Math.sin(time * 42));
      const showFlame = st.throttle > 0.25 && st.phase !== 'won' && st.phase !== 'crashed';
      if (!showFlame) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.DEPTH_TEST);
      for (const sx of [-1, 1]) {
        const base = M4.mul(jm2, M4.translate(sx * 0.85, -0.2, -5.6));
        const fl2 = fl * (0.92 + 0.08 * Math.sin(time * 37 + sx * 2));
        // Luar: oranye, ramping, transparan.
        setUnlit(unl.u, M4.mul(base, M4.scale(1.15, 1.15, fl2 * 0.45)), [1.0, 0.38, 0.08], 0.18);
        drawMesh(gl, jet.flame);
        // Tengah: oranye-kuning.
        setUnlit(unl.u, M4.mul(base, M4.scale(0.75, 0.75, fl2 * 0.6)), [1.0, 0.62, 0.15], 0.25);
        drawMesh(gl, jet.flame);
        // Inti: biru-putih, tipis.
        setUnlit(unl.u, M4.mul(base, M4.scale(0.45, 0.45, fl2 * 0.9)), [0.55, 0.8, 1.0], 0.65);
        drawMesh(gl, jet.flame);
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    drawFlame(jm);
    if (wm) drawFlame(wm);
    const tipL = M4.mul(jm, M4.translate(-4.75, -0.05, -0.3));
    const tipR = M4.mul(jm, M4.translate(4.75, -0.05, -0.3));
    setUnlit(unl.u, tipL, [1.0, 0.15, 0.15], 0.95); drawMesh(gl, jet.tipLight);
    setUnlit(unl.u, tipR, [0.15, 1.0, 0.3], 0.95); drawMesh(gl, jet.tipLight);
    if (wm) {
      const wTipL = M4.mul(wm, M4.translate(-4.75, -0.05, -0.3));
      const wTipR = M4.mul(wm, M4.translate(4.75, -0.05, -0.3));
      setUnlit(unl.u, wTipL, [1.0, 0.15, 0.15], 0.95); drawMesh(gl, jet.tipLight);
      setUnlit(unl.u, wTipR, [0.15, 1.0, 0.3], 0.95); drawMesh(gl, jet.tipLight);
    }
    // Kaca HUD (transparan) — hanya di mode kokpit.
    if (opts.cockpit) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const hm = M4.mul(jm, M4.mul(M4.translate(0, 0.55, 2.1), M4.rotX(-0.25)));
      setUnlit(unl.u, hm, [0.4, 0.85, 1.0], 0.14);
      drawMesh(gl, jet.hudGlass);
      gl.disable(gl.BLEND);
    }

    // --- Salju turun: titik-titik putih di sekitar kamera (POINTS, program UNLIT) ---
    try {
      const sdt = Math.min(0.1, Math.max(0, time - snowLastTime));
      snowLastTime = time;
      const ex = camera.eye[0]; const ey = camera.eye[1]; const ez = camera.eye[2];
      for (let i = 0; i < SNOW_N; i += 1) {
        let y = snowPos[i * 3 + 1] - snowVel[i] * sdt;
        if (y < ey - 25) {
          y = ey + 25;
          snowPos[i * 3] = ex + (Math.random() - 0.5) * 120;
          snowPos[i * 3 + 2] = ez + (Math.random() - 0.5) * 120;
        }
        snowPos[i * 3 + 1] = y;
        // Awan salju selalu mengelilingi kamera.
        if (Math.abs(snowPos[i * 3] - ex) > 60) snowPos[i * 3] = ex + (Math.random() - 0.5) * 120;
        if (Math.abs(snowPos[i * 3 + 2] - ez) > 60) snowPos[i * 3 + 2] = ez + (Math.random() - 0.5) * 120;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, snowBuf);
      gl.bufferData(gl.ARRAY_BUFFER, snowPos, gl.DYNAMIC_DRAW);
      gl.useProgram(unl.p);
      gl.uniformMatrix4fv(unl.u.uProj, false, projF);
      gl.uniformMatrix4fv(unl.u.uView, false, viewF);
      gl.uniform1f(unl.u.uTime, time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(unl.u.uModel, false, new Float32Array(M4.identity()));
      gl.uniform1i(unl.u.uUseTex, 0);
      gl.uniform3fv(unl.u.uColor, [0.92, 0.95, 1.0]);
      gl.uniform1f(unl.u.uOpacity, 0.75);
      gl.bindVertexArray(snowVao);
      gl.drawArrays(gl.POINTS, 0, SNOW_N);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    } catch (e) { /* salju gagal = frame tetap jalan */ }
  }

  // Adaptasi tier dari FPS (nonaktif kalau tier dipaksa ?tier=).
  function adapt(dt) {
    if (tierForced) return;
    fpsAcc += dt; fpsN += 1; fpsTimer += dt;
    if (fpsTimer >= 2) {
      const fps = fpsN / Math.max(fpsAcc, 1e-6);
      if (fps < 45 && tier > 0) setTier(tier - 1);
      else if (fps > 58 && tier < TIERS.length - 1) setTier(tier + 1);
      fpsAcc = 0; fpsN = 0; fpsTimer = 0;
    }
  }

  // Diagnostik (dipakai harness): lokasi uniform + nilai uniform STANDARD saat ini.
  function debugInfo() {
    const info = {};
    for (const [name, pr] of [['std', std], ['sky', sky], ['ice', ice], ['unl', unl]]) {
      const names = Object.keys(pr.u);
      info[name] = {
        uniforms: names.length,
        nulls: names.filter((k) => pr.u[k] === null),
      };
    }
    // Nilai uniform STANDARD (program harus aktif saat dibaca).
    gl.useProgram(std.p);
    const vals = {};
    for (const k of ['uBaseColor', 'uMoonDir', 'uHemiSky', 'uHemiGround', 'uMoonColor', 'uFogColor']) {
      vals[k] = gl.getUniform(std.p, std.u[k]);
    }
    vals.uUseTex = gl.getUniform(std.p, std.u.uUseTex);
    vals.uFogDensity = gl.getUniform(std.p, std.u.uFogDensity);
    info.std.values = vals;
    const mat = (loc) => Array.from(gl.getUniform(std.p, loc) || []);
    info.matrices = {
      uProj: mat(std.u.uProj).map((v) => +v.toFixed(3)),
      uView: mat(std.u.uView).map((v) => +v.toFixed(3)),
      uModel: mat(std.u.uModel).map((v) => +v.toFixed(3)),
      uNormal: mat(std.u.uNormal).map((v) => +v.toFixed(3)),
    };
    let e; const errs = [];
    while ((e = gl.getError()) !== gl.NO_ERROR) errs.push(e);
    info.glErrors = errs;
    return info;
  }

  return { render, setTier, adapt, debugInfo, get tier() { return tier; }, get tierWidth() { return TIERS[tier]; } };
}
