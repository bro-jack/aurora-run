// AURORA RUN — jetmodel.js
// Jet tempur twin-engine (ruang lokal: hidung +Z, atas +Y, sayap kanan +X).
// Fuselage lathe halus, sayap delta beveled, fin tegak, canopy kaca, afterburner.
// + kokpit: dashboard + 3 layar live (panelCanvas) + canopy bow + kaca HUD.
import { lathe, sphere, cylinder, box, beveledExtrude, torus, panelCanvas } from './geo.js';
import { createMesh, textureFromCanvas } from './gl.js';
import { M4, V3 } from './math.js';

// Transformasi mesh dengan matriks 4x4 (posisi + normal via inverse-transpose).
export function xformMesh(mesh, m) {
  const nm = M4.normalMatrix(m); // mat3 9-elemen column-major — JANGAN pakai
  // M4.transformDir (itu baca matriks 4x4 16-elemen; m[9]/m[10] undefined -> NaN).
  const pos = new Float32Array(mesh.positions);
  const nor = new Float32Array(mesh.normals);
  for (let i = 0; i < pos.length; i += 3) {
    const p = M4.transformPoint(m, [pos[i], pos[i + 1], pos[i + 2]]);
    pos[i] = p[0]; pos[i + 1] = p[1]; pos[i + 2] = p[2];
    const nx = nor[i]; const ny = nor[i + 1]; const nz = nor[i + 2];
    const n = V3.norm([
      nm[0] * nx + nm[3] * ny + nm[6] * nz,
      nm[1] * nx + nm[4] * ny + nm[7] * nz,
      nm[2] * nx + nm[5] * ny + nm[8] * nz,
    ]);
    nor[i] = n[0]; nor[i + 1] = n[1]; nor[i + 2] = n[2];
  }
  return { positions: pos, normals: nor, uvs: mesh.uvs, colors: mesh.colors, indices: mesh.indices };
}

// Matriks rotasi siklik (x,y,z)->(y,z,x): dipakai fin tegak — outline beveledExtrude
// (u=chord, v=tinggi) dipetakan ke (Z=chord, Y=tinggi, X=tebal).
const CYCLIC = [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];

export function buildJet(gl) {
  // Fuselage: lathe (sumbu Y) -> rotX 90° supaya hidung ke +Z.
  const fusProfile = [
    [0.02, 5.4], [0.35, 5.0], [0.62, 4.2], [0.85, 3.0], [1.0, 1.2],
    [1.05, -0.8], [0.95, -2.2], [0.7, -3.4], [0.5, -4.0], [0.42, -4.2],
  ];
  const fuselage = createMesh(gl, xformMesh(lathe(fusProfile, 40), M4.rotX(Math.PI / 2)));
  const canopy = createMesh(gl, xformMesh(sphere(1, 28, 18), M4.mul(M4.translate(0, 0.72, 1.7), M4.scale(0.58, 0.5, 1.35))));

  // Sayap delta: SATU planform dua sisi (tengah tersembunyi di fuselage).
  const wingOutline = [
    [-4.8, 0.3], [-0.7, 2.4], [0.7, 2.4], [4.8, 0.3],
    [4.8, -1.0], [0.7, -2.0], [-0.7, -2.0], [-4.8, -1.0],
  ];
  const wing = createMesh(gl, xformMesh(beveledExtrude(wingOutline, 0.22, 0.06), M4.translate(0, -0.05, 0)));

  // Stabilator ekor.
  const stabOutline = [
    [-2.6, -2.4], [-0.5, -2.0], [0.5, -2.0], [2.6, -2.4],
    [2.6, -3.4], [0.5, -3.9], [-0.5, -3.9], [-2.6, -3.4],
  ];
  const stab = createMesh(gl, xformMesh(beveledExtrude(stabOutline, 0.16, 0.05), M4.translate(0, 0.05, 0)));

  // Fin tegak (canted): outline (u=chord, v=tinggi) -> cyclic -> (Z, Y, X).
  const finOutline = [[-2.2, 0], [-3.8, 0], [-3.8, 1.5], [-3.0, 1.5]];
  const fin = createMesh(gl, xformMesh(beveledExtrude(finOutline, 0.16, 0.05), CYCLIC));

  // Mesin + nozzle (sumbu Y -> Z).
  const engineGeo = xformMesh(cylinder(0.55, 0.62, 2.4, 24), M4.rotX(Math.PI / 2));
  const engine = createMesh(gl, engineGeo);
  const nozzleGeo = xformMesh(cylinder(0.5, 0.58, 0.6, 24), M4.rotX(Math.PI / 2));
  const nozzle = createMesh(gl, nozzleGeo);
  // Afterburner flame: kerucut api — rotX(-90°) supaya ujung LEBAR (0.42) di depan
  // (dekat nozzle) dan ujung runcing (0.12) di belakang.
  const flameGeo = xformMesh(cylinder(0.12, 0.42, 2.8, 16), M4.rotX(-Math.PI / 2));
  const flame = createMesh(gl, flameGeo);

  // Lampu ujung sayap.
  const tipLight = createMesh(gl, box(0.3, 0.15, 0.6));

  // --- Kokpit ---
  const dash = createMesh(gl, box(3.2, 1.1, 0.5));
  const panel = panelCanvas();
  const panelTex = textureFromCanvas(gl, panel.canvas, { srgb: false, mipmap: false });
  const screen = createMesh(gl, box(1.8, 0.55, 0.08)); // layar panel — muat di dalam kokpit, tidak selebar fuselage
  const bow = createMesh(gl, torus(0.62, 0.05, 10, 32));
  const hudGlass = createMesh(gl, box(0.9, 0.5, 0.02));

  return {
    fuselage, canopy, wing, stab, fin, engine, nozzle, flame, tipLight,
    dash, screen, bow, hudGlass,
    panel, panelTex,
  };
}

// Matriks model jet dari state terbang (heading rad, pitch, bank).
export function jetMatrix(st) {
  return M4.mul(
    M4.translate(st.pos[0], st.pos[1], st.pos[2]),
    M4.rotHPB(Math.PI - st.heading, -st.pitch, -st.bank),
  );
}
