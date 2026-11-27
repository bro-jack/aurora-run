// AURORA RUN — gl.js
// Lapisan tipis di atas WebGL2: context, shader, program, VAO, tekstur canvas.
// Semua shader GLSL ES 3.00, VAO native, depth test + backface cull aktif.
export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: true, depth: true, stencil: false, alpha: false,
    desynchronized: false, preserveDrawingBuffer: false, powerPreference: 'high-performance',
  });
  if (!gl) return null;
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.frontFace(gl.CCW);
  gl.clearColor(0.012, 0.02, 0.06, 1);
  return gl;
}

export function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    throw new Error('shader compile: ' + log + '\n---\n' + src.slice(0, 400));
  }
  return sh;
}

export function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const pr = gl.createProgram();
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    throw new Error('program link: ' + gl.getProgramInfoLog(pr));
  }
  return pr;
}

// Mesh: { positions: Float32Array, normals, uvs, colors?, indices: Uint16/32Array }
// Slot atribut: 0=position, 1=normal, 2=uv, 3=color.
export function createMesh(gl, mesh) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const bindAttr = (slot, data, size) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
  };
  bindAttr(0, mesh.positions, 3);
  if (mesh.normals) bindAttr(1, mesh.normals, 3);
  if (mesh.uvs) bindAttr(2, mesh.uvs, 2);
  if (mesh.colors) bindAttr(3, mesh.colors, 3);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: mesh.indices.length, indexType: mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}

export function drawMesh(gl, mesh) {
  gl.bindVertexArray(mesh.vao);
  gl.drawElements(gl.TRIANGLES, mesh.count, mesh.indexType, 0);
  gl.bindVertexArray(null);
}

// Tekstur dari canvas 2D (dipakai untuk metal, salju, es, panel instrumen).
export function textureFromCanvas(gl, canvas, { srgb = true, mipmap = true } = {}) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const fmt = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
  // `format` HARUS format tak-berukuran (RGBA) — sized internal format sebagai
  // `format` = INVALID_ENUM (0x0500) dan upload gagal (tekstur hitam).
  gl.texImage2D(gl.TEXTURE_2D, 0, fmt, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  if (mipmap) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
