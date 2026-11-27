// AURORA RUN — math.js
// Vektor 3 + matriks 4x4 tulis tangan (column-major, seperti WebGL).
// normalMatrix dihitung BENAR sebagai inverse-transpose (pelajaran entry-v3:
// normalMatrix yang salah bikin semua normal menghadap ke bawah dan deck jadi gelap).
// Tidak ada DOM / WebGL di sini.
export const V3 = {
  make: (x = 0, y = 0, z = 0) => [x, y, z],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

export const M4 = {
  identity: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  // m = a * b (column-major)
  mul: (a, b) => {
    const o = new Array(16);
    for (let c = 0; c < 4; c += 1) {
      for (let r = 0; r < 4; r += 1) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  },
  translate: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  scale: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  rotX: (a) => {
    const c = Math.cos(a); const s = Math.sin(a);
    return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  },
  rotY: (a) => {
    const c = Math.cos(a); const s = Math.sin(a);
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  },
  rotZ: (a) => {
    const c = Math.cos(a); const s = Math.sin(a);
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  },
  // heading (yaw, Y), pitch (X), bank (roll, Z) — urutan Y * X * Z.
  rotHPB: (heading, pitch, bank) => M4.mul(M4.mul(M4.rotY(heading), M4.rotX(pitch)), M4.rotZ(bank)),
  perspective: (fovY, aspect, near, far) => {
    const f = 1 / Math.tan(fovY / 2);
    const nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  },
  lookAt: (eye, target, up) => {
    const z = V3.norm(V3.sub(eye, target));
    const x = V3.norm(V3.cross(up, z));
    const y = V3.cross(z, x);
    return [
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -V3.dot(x, eye), -V3.dot(y, eye), -V3.dot(z, eye), 1,
    ];
  },
  // Inverse-transpose 3x3 dari matriks model — BENAR untuk normal.
  // Untuk rotasi murni hasilnya = rotasi itu sendiri; untuk skala non-uniform
  // hasilnya beda dari inverse biasa. Diuji di exp/test-math.mjs.
  normalMatrix: (m) => {
    const a00 = m[0]; const a01 = m[4]; const a02 = m[8];
    const a10 = m[1]; const a11 = m[5]; const a12 = m[9];
    const a20 = m[2]; const a21 = m[6]; const a22 = m[10];
    const c00 = a11 * a22 - a12 * a21;
    const c01 = a12 * a20 - a10 * a22;
    const c02 = a10 * a21 - a11 * a20;
    const det = a00 * c00 + a01 * c01 + a02 * c02;
    if (Math.abs(det) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const inv = 1 / det;
    // Kembalikan matriks kofaktor C DALAM URUTAN COLUMN-MAJOR (untuk
    // uniformMatrix3fv transpose=false): [C00,C10,C20, C01,C11,C21, C02,C12,C22].
    // (M^-1)^T = C/det. Versi sebelumnya mengembalikan C row-major — hasilnya
    // adalah M^-1 (rotasi terbalik), bikin semua normal miring (jet hitam).
    const c10 = (a02 * a21 - a01 * a22) * inv;
    const c11 = (a00 * a22 - a02 * a20) * inv;
    const c12 = (a01 * a20 - a00 * a21) * inv;
    const c20 = (a01 * a12 - a02 * a11) * inv;
    const c21 = (a02 * a10 - a00 * a12) * inv;
    const c22 = (a00 * a11 - a01 * a10) * inv;
    return [
      c00 * inv, c10, c20,
      c01 * inv, c11, c21,
      c02 * inv, c12, c22,
    ];
  },
  // Transformasi titik (dengan translasi) dan arah (tanpa translasi).
  transformPoint: (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ],
  transformDir: (m, d) => [
    m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
    m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
    m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
  ],
};

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Sudut terpendek dari a ke b (rad, -PI..PI).
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
// Bearing (rad, 0=utara, searah jarum jam) dari titik a ke b di bidang XZ.
export function bearingTo(a, b) {
  return Math.atan2(b[0] - a[0], -(b[2] - a[2]));
}
