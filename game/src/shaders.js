// AURORA RUN — shaders.js
// Semua shader GLSL ES 3.00, ditulis tangan. Empat program:
// STANDARD (material lit), SKY (langit malam + aurora + bintang + bulan),
// ICE (laut beku: kilau bulan + bongkahan es + retakan), UNLIT (cahaya/emissive).
export const GLSL_COMMON = `
vec3 aces(vec3 x) {
  const float a = 2.51; const float b = 0.03; const float c = 2.43;
  const float d = 0.59; const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 applyFog(vec3 col, float dist, vec3 fogColor, float fogDensity) {
  float f = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
  return mix(col, fogColor, clamp(f, 0.0, 1.0));
}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

// ---------- STANDARD: material dengan tekstur, lighting bulan + hemisphere ----------
export const STANDARD_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aColor;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel; uniform mat3 uNormal;
out vec3 vNormal; out vec3 vWorld; out vec2 vUv; out vec3 vColor;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(uNormal * aNormal);
  vUv = aUv; vColor = aColor;
  gl_Position = uProj * uView * w;
}
`;

export const STANDARD_FS = `#version 300 es
precision highp float;
in vec3 vNormal; in vec3 vWorld; in vec2 vUv; in vec3 vColor;
uniform sampler2D uTex; uniform bool uUseTex;
uniform vec3 uMoonDir; uniform vec3 uMoonColor; uniform vec3 uHemiSky; uniform vec3 uHemiGround;
uniform vec3 uEmissive; uniform float uEmissiveAmt; uniform float uSpec; uniform float uShininess;
uniform vec3 uFogColor; uniform float uFogDensity; uniform vec3 uCamPos;
uniform vec3 uBaseColor;
out vec4 outColor;
${GLSL_COMMON}
void main() {
  vec3 albedo = uBaseColor * vColor;
  if (uUseTex) albedo *= texture(uTex, vUv).rgb;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uCamPos - vWorld);
  float diff = max(dot(n, normalize(uMoonDir)), 0.0);
  // Hemisphere: langit biru gelap dari atas, salju dari bawah.
  vec3 hemi = mix(uHemiGround, uHemiSky, n.y * 0.5 + 0.5);
  // Fill aurora: cahaya hijau lembut dari atas-langit.
  vec3 auroraFill = vec3(0.10, 0.28, 0.16) * max(n.y, 0.0) * 0.5;
  vec3 col = albedo * (uMoonColor * diff * 1.15 + hemi * 0.75 + auroraFill);
  // Blinn-Phong specular (kilau bulan di permukaan halus).
  vec3 h = normalize(normalize(uMoonDir) + v);
  float spec = pow(max(dot(n, h), 0.0), uShininess) * uSpec * diff;
  col += uMoonColor * spec;
  // Rim light bulan: tepi objek mengkilap ke arah kamera — jet kebaca dari
  // belakang, salju berkilau di sudut pandang miring. Dibatasi supaya
  // permukaan datar yang luas (salju) tidak jadi putih silau.
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += uMoonColor * rim * 0.35;
  col += uEmissive * uEmissiveAmt;
  float dist = distance(uCamPos, vWorld);
  col = applyFog(col, dist, uFogColor, uFogDensity);
  col = aces(col);
  outColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}
`;

// ---------- SKY: kubah langit — gradien malam, bintang, bulan, aurora ----------
export const SKY_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uProj; uniform mat4 uView;
out vec3 vDir;
void main() {
  // uView di sini rotasi saja (tanpa translasi): arah langit HARUS arah dunia,
  // jadi balikkan rotasi view (transpose = invers untuk rotasi) — kalau tidak,
  // bulan/aurora/bintang menempel di layar dan tidak di tempat yang benar.
  vDir = transpose(mat3(uView)) * aPos;
  vec4 p = uProj * uView * vec4(aPos, 1.0);
  gl_Position = p.xyww; // kedalaman = far
}
`;

export const SKY_FS = `#version 300 es
precision highp float;
in vec3 vDir;
uniform float uTime;
uniform vec3 uMoonDir;
out vec4 outColor;
${GLSL_COMMON}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.05, 1.0);
  // Gradien malam: zenith hampir hitam-biru -> horizon biru-teal + sisa senja ungu di barat.
  vec3 zen = vec3(0.008, 0.012, 0.035);
  vec3 mid = vec3(0.03, 0.06, 0.12);
  vec3 hor = vec3(0.07, 0.13, 0.20);
  vec3 col = mix(hor, mix(mid, zen, smoothstep(0.15, 0.7, h)), smoothstep(0.0, 0.25, h));
  // Sisa senja ungu di arah barat (-x).
  float west = max(dot(normalize(vec3(-1.0, 0.05, 0.25)), d), 0.0);
  col += vec3(0.16, 0.06, 0.12) * pow(west, 3.0) * (1.0 - smoothstep(0.0, 0.45, h)) * 0.8;
  // Bintang: hash grid 3D, hanya di atas horizon, berkelip halus.
  if (d.y > 0.02) {
    vec3 sp = d * 220.0;
    vec3 cell = floor(sp);
    float hs = hash21(cell.xy + cell.z * 7.0);
    vec3 f = fract(sp) - 0.5;
    float star = smoothstep(0.30, 0.0, length(f)) * step(0.988, hs);
    float tw = 0.75 + 0.25 * sin(uTime * 2.0 + hs * 40.0);
    col += vec3(0.9, 0.95, 1.0) * star * tw * smoothstep(0.02, 0.2, d.y) * 1.4;
  }
  // Bulan: disc keras + glow.
  float md = dot(d, normalize(uMoonDir));
  float disc = smoothstep(0.99965, 0.99985, md);
  float glow = pow(max(md, 0.0), 220.0) * 1.6 + pow(max(md, 0.0), 24.0) * 0.18;
  col += vec3(0.9, 0.93, 1.0) * (disc * 1.4 + glow);
  // Aurora: TIRAI BERSTRUKTUR — pita vertikal tajam (ridged noise azimut
  // frekuensi tinggi), bukan glow merata. Tiap tirai: tepi bawah terang,
  // badan hijau, puncak ungu; sinar vertikal tipis di dalamnya.
  float up = smoothstep(0.03, 0.35, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y));
  if (up > 0.001) {
    float az = atan(d.x, d.z);
    float n1 = vnoise(vec2(az * 5.0 + uTime * 0.02, d.y * 2.0 - uTime * 0.04));
    float n2 = vnoise(vec2(az * 9.0 - uTime * 0.013 + 4.7, d.y * 3.5 + uTime * 0.02));
    float ridge1 = 1.0 - abs(2.0 * n1 - 1.0);
    float ridge2 = 1.0 - abs(2.0 * n2 - 1.0);
    float curtain = pow(ridge1, 3.0) * 1.15 + pow(ridge2, 4.0) * 0.7;
    // Sinar vertikal tipis di dalam tirai.
    float rays = pow(vnoise(vec2(az * 26.0, d.y * 1.5 - uTime * 0.07)), 2.0);
    // Profil vertikal: tepi bawah tajam & terang, memudar ke atas; tinggi
    // tiap tirai bervariasi per azimut (tepi bawah bergelombang, bukan garis lurus).
    float hvar = 0.55 + 0.45 * vnoise(vec2(az * 3.0 + 8.0, 1.7));
    float vert = smoothstep(0.02, 0.09, d.y) * (1.0 - smoothstep(0.28, 0.75, d.y)) * hvar;
    float edge = smoothstep(0.02, 0.07, d.y) * (1.0 - smoothstep(0.07, 0.16, d.y));
    vec3 aur = mix(vec3(0.20, 1.0, 0.50), vec3(0.62, 0.32, 1.0), smoothstep(0.12, 0.55, d.y));
    col += aur * (curtain * vert * 1.15 + rays * vert * 0.35 + edge * curtain * 0.9) * up;
  }
  col = aces(col);
  outColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}
`;

// ---------- ICE: laut beku — es gelap, kilau bulan, bongkahan + retakan ----------
export const ICE_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel; uniform mat3 uNormal;
out vec3 vNormal; out vec3 vWorld; out vec2 vUv;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz; vNormal = normalize(uNormal * aNormal); vUv = aUv;
  gl_Position = uProj * uView * w;
}
`;

export const ICE_FS = `#version 300 es
precision highp float;
in vec3 vNormal; in vec3 vWorld; in vec2 vUv;
uniform vec3 uMoonDir; uniform vec3 uCamPos; uniform vec3 uFogColor; uniform float uFogDensity;
uniform float uTime;
out vec4 outColor;
${GLSL_COMMON}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uCamPos - vWorld);
  // Pola bongkahan es: sel noise besar -> es putih kebiruan terang; retakan
  // gelap di antaranya (kontras dinaikkan: danau tidak boleh jadi bercak).
  float floe = vnoise(vWorld.xz * 0.012);
  float floe2 = vnoise(vWorld.xz * 0.045 + 7.0);
  float crack = smoothstep(0.48, 0.52, floe) * smoothstep(0.56, 0.52, floe);
  float crack2 = smoothstep(0.47, 0.50, floe2) * smoothstep(0.53, 0.50, floe2);
  vec3 deepIce = vec3(0.03, 0.07, 0.13);
  vec3 floeIce = vec3(0.68, 0.76, 0.86);
  vec3 albedo = mix(deepIce, floeIce, smoothstep(0.45, 0.62, floe));
  albedo = mix(albedo, vec3(0.02, 0.05, 0.09), max(crack, crack2 * 0.6) * 0.75);
  albedo += vec3(0.06) * floe2;
  // Kilau bulan: specular tajam + jalur glitter yang pecah noise.
  vec3 h = normalize(normalize(uMoonDir) + v);
  float spec = pow(max(dot(n, h), 0.0), 180.0) * 1.4;
  float glitter = pow(max(dot(n, h), 0.0), 24.0) * 0.5 * (0.5 + 0.5 * vnoise(vWorld.xz * 0.35 + uTime * 0.05));
  vec3 moonC = vec3(0.85, 0.9, 1.0);
  vec3 col = albedo * (vec3(0.06, 0.09, 0.15) + moonC * max(dot(n, normalize(uMoonDir)), 0.0) * 0.55);
  col += moonC * (spec + glitter);
  // Cahaya aurora memantul lembut di es (diredam — danau tidak boleh hijau).
  col += vec3(0.03, 0.10, 0.06) * (0.5 + 0.5 * sin(uTime * 0.1 + vWorld.x * 0.002));
  float dist = distance(uCamPos, vWorld);
  col = applyFog(col, dist, uFogColor, uFogDensity);
  col = aces(col);
  outColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}
`;

// ---------- UNLIT: warna datar / emissive (halo ring, lampu, flame, panel) ----------
export const UNLIT_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec2 aUv;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel;
out vec2 vUv;
void main() {
  vUv = aUv;
  // gl_PointSize hanya dipakai saat menggambar POINTS (salju turun);
  // untuk segitiga nilainya diabaikan.
  gl_PointSize = 4.0;
  gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);
}
`;

export const UNLIT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex; uniform bool uUseTex;
uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
out vec4 outColor;
${GLSL_COMMON}
void main() {
  vec3 col = uColor;
  if (uUseTex) {
    vec4 t = texture(uTex, vUv);
    col *= t.rgb;
    outColor = vec4(col, t.a * uOpacity);
    return;
  }
  outColor = vec4(col, uOpacity);
}
`;
