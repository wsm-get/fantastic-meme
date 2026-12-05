const WORLD_LIMIT = 94;
const RELIC_TOTAL = 3;
const SENTINEL_GOAL = 3;
const $ = (selector) => document.querySelector(selector);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (a, b, amount) => a + (b - a) * amount;
const radians = (degrees) => (degrees * Math.PI) / 180;
const terrainHeight = (x, z) =>
  Math.sin(x * 0.055) * 2.1 +
  Math.cos(z * 0.042) * 2 +
  Math.sin((x + z) * 0.03) * 2.2 +
  Math.sin(x * 0.12) * Math.cos(z * 0.1) * 0.6;

const game = {
  state: "title",
  gl: null,
  program: null,
  uniforms: null,
  attributes: null,
  geometries: new Map(),
  viewMatrix: null,
  projectionMatrix: null,
  canvas: null,
  camera: { x: 0, y: 3, z: -6 },
  player: null,
  trees: [],
  rocks: [],
  relics: [],
  pickups: [],
  enemies: [],
  boss: null,
  beacon: { x: 44, z: -36, active: false },
  checkpoint: { x: 0, z: 0 },
  relicCount: 0,
  sentinelKills: 0,
  bossActive: false,
  yaw: 0,
  pitch: 0.18,
  keys: new Set(),
  touch: { x: 0, z: 0, sprint: false },
  joystick: null,
  cameraDrag: null,
  toastTimer: 0,
  uiTimer: 0,
  elapsed: 0,
  lastFrame: 0,
  padAttackWasPressed: false,
  padJumpWasPressed: false,
  padInteractWasPressed: false,
  padPauseWasPressed: false,
  glVersion2: false,
};

function makeRng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function hexColor(hex) {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function hslColor(h, s, l) {
  const hue = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [hue(0), hue(8), hue(4)];
}

function vectorGeometry(positions, normals, indices, colors = null) {
  return { positions, normals, indices, colors };
}

function makeBox() {
  const positions = [];
  const normals = [];
  const indices = [];
  const faces = [
    { n: [0, 0, 1], p: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], p: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    { n: [1, 0, 0], p: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], p: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, 1, 0], p: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], p: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
  ];
  for (const face of faces) {
    const start = positions.length / 3;
    face.p.forEach((point) => {
      positions.push(...point);
      normals.push(...face.n);
    });
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  return vectorGeometry(positions, normals, indices);
}

function makeSphere(latitudes = 9, longitudes = 12) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let lat = 0; lat <= latitudes; lat += 1) {
    const theta = (lat / latitudes) * Math.PI;
    for (let lon = 0; lon <= longitudes; lon += 1) {
      const phi = (lon / longitudes) * Math.PI * 2;
      const x = Math.sin(theta) * Math.sin(phi);
      const y = Math.cos(theta);
      const z = Math.sin(theta) * Math.cos(phi);
      positions.push(x, y, z);
      normals.push(x, y, z);
    }
  }
  for (let lat = 0; lat < latitudes; lat += 1) {
    for (let lon = 0; lon < longitudes; lon += 1) {
      const first = lat * (longitudes + 1) + lon;
      const second = first + longitudes + 1;
      indices.push(first, second, first + 1, second, second + 1, first + 1);
    }
  }
  return vectorGeometry(positions, normals, indices);
}

function makeCylinder(sides = 8, cone = false) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let i = 0; i <= sides; i += 1) {
    const angle = (i / sides) * Math.PI * 2;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    positions.push(x, -0.5, z);
    normals.push(x, cone ? 0.55 : 0, z);
    positions.push(cone ? 0 : x, 0.5, cone ? 0 : z);
    normals.push(x, cone ? 0.55 : 0, z);
  }
  for (let i = 0; i < sides; i += 1) {
    const base = i * 2;
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  if (!cone) {
    const bottom = positions.length / 3;
    positions.push(0, -0.5, 0);
    normals.push(0, -1, 0);
    const top = positions.length / 3;
    positions.push(0, 0.5, 0);
    normals.push(0, 1, 0);
    for (let i = 0; i < sides; i += 1) {
      const next = (i + 1) % sides;
      indices.push(bottom, next * 2, i * 2, top, i * 2 + 1, next * 2 + 1);
    }
  }
  return vectorGeometry(positions, normals, indices);
}

function makeOctahedron() {
  const points = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0],
    [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ];
  const faces = [
    [2, 0, 4], [2, 4, 1], [2, 1, 5], [2, 5, 0],
    [3, 4, 0], [3, 1, 4], [3, 5, 1], [3, 0, 5],
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  for (const face of faces) {
    const start = positions.length / 3;
    const center = [0, 0, 0];
    for (const index of face) {
      positions.push(...points[index]);
      center[0] += points[index][0];
      center[1] += points[index][1];
      center[2] += points[index][2];
    }
    const length = Math.hypot(...center);
    normals.push(center[0] / length, center[1] / length, center[2] / length);
    normals.push(center[0] / length, center[1] / length, center[2] / length);
    normals.push(center[0] / length, center[1] / length, center[2] / length);
    indices.push(start, start + 1, start + 2);
  }
  return vectorGeometry(positions, normals, indices);
}

function makeTorus(majorSegments = 16, minorSegments = 6) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let i = 0; i <= majorSegments; i += 1) {
    const u = (i / majorSegments) * Math.PI * 2;
    for (let j = 0; j <= minorSegments; j += 1) {
      const v = (j / minorSegments) * Math.PI * 2;
      const nx = Math.cos(u) * Math.cos(v);
      const ny = Math.sin(v);
      const nz = Math.sin(u) * Math.cos(v);
      positions.push((1 + 0.07 * Math.cos(v)) * Math.cos(u), 0.07 * Math.sin(v), (1 + 0.07 * Math.cos(v)) * Math.sin(u));
      normals.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < majorSegments; i += 1) {
    for (let j = 0; j < minorSegments; j += 1) {
      const a = i * (minorSegments + 1) + j;
      const b = a + minorSegments + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return vectorGeometry(positions, normals, indices);
}

function createTerrain() {
  const divisions = 120;
  const span = 200;
  const stride = divisions + 1;
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  for (let row = 0; row <= divisions; row += 1) {
    const z = (row / divisions - 0.5) * span;
    for (let col = 0; col <= divisions; col += 1) {
      const x = (col / divisions - 0.5) * span;
      const y = terrainHeight(x, z);
      const dry = clamp((x + z * 0.42 + 38) / 135, 0, 1);
      const color = hslColor(0.31 - dry * 0.1, 0.24 - dry * 0.04, 0.29 - dry * 0.04 + y * 0.008);
      const left = terrainHeight(x - 0.2, z);
      const right = terrainHeight(x + 0.2, z);
      const near = terrainHeight(x, z - 0.2);
      const far = terrainHeight(x, z + 0.2);
      const nx = left - right;
      const ny = 0.4;
      const nz = near - far;
      const length = Math.hypot(nx, ny, nz);
      positions.push(x, y, z);
      normals.push(nx / length, ny / length, nz / length);
      colors.push(...color);
    }
  }
  for (let row = 0; row < divisions; row += 1) {
    for (let col = 0; col < divisions; col += 1) {
      const a = row * stride + col;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return vectorGeometry(positions, normals, indices, colors);
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3];
    }
  }
  return out;
}

function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const range = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * range, -1,
    0, 0, near * far * 2 * range, 0,
  ]);
}

function lookAt(eye, target) {
  let zx = eye.x - target.x;
  let zy = eye.y - target.y;
  let zz = eye.z - target.z;
  let length = Math.hypot(zx, zy, zz) || 1;
  zx /= length;
  zy /= length;
  zz /= length;
  let xx = zz;
  let xy = 0;
  let xz = -zx;
  length = Math.hypot(xx, xy, xz) || 1;
  xx /= length;
  xy /= length;
  xz /= length;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye.x + xy * eye.y + xz * eye.z),
    -(yx * eye.x + yy * eye.y + yz * eye.z),
    -(zx * eye.x + zy * eye.y + zz * eye.z), 1,
  ]);
}

function makeModelMatrix(x, y, z, sx, sy, sz, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return new Float32Array([
    c * sx, 0, -s * sx, 0,
    0, sy, 0, 0,
    s * sz, 0, c * sz, 0,
    x, y, z, 1,
  ]);
}

function makeNormalMatrix(sx, sy, sz, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return new Float32Array([
    c / sx, 0, -s / sx,
    0, 1 / sy, 0,
    s / sz, 0, c / sz,
  ]);
}

function shaderSource(vertex) {
  const is2 = game.glVersion2;
  if (vertex) {
    return `${is2 ? "#version 300 es\n" : ""}precision mediump float;
${is2 ? "in" : "attribute"} vec3 a_position;
${is2 ? "in" : "attribute"} vec3 a_normal;
${is2 ? "in" : "attribute"} vec3 a_color;
uniform mat4 u_mvp;
uniform mat4 u_view;
uniform mat4 u_model;
uniform mat3 u_normal;
${is2 ? "out" : "varying"} vec3 v_color;
${is2 ? "out" : "varying"} vec3 v_normal;
${is2 ? "out" : "varying"} vec3 v_view_position;
void main() {
  vec4 world = u_model * vec4(a_position, 1.0);
  vec4 viewPosition = u_view * world;
  v_color = a_color;
  v_normal = normalize(u_normal * a_normal);
  v_view_position = viewPosition.xyz;
  gl_Position = u_mvp * vec4(a_position, 1.0);
}`;
  }
  return `${is2 ? "#version 300 es\n" : ""}precision mediump float;
${is2 ? "in" : "varying"} vec3 v_color;
${is2 ? "in" : "varying"} vec3 v_normal;
${is2 ? "in" : "varying"} vec3 v_view_position;
uniform vec4 u_color;
uniform vec3 u_light_dir;
uniform vec3 u_fog_color;
uniform float u_unlit;
${is2 ? "out vec4 out_color;" : ""}
void main() {
  float light = 0.45 + max(dot(normalize(v_normal), normalize(u_light_dir)), 0.0) * 0.68;
  vec3 surface = u_color.rgb * v_color * mix(light, 1.0, u_unlit);
  float fog = smoothstep(48.0, 132.0, length(v_view_position));
  vec3 finalColor = mix(surface, u_fog_color, fog);
  ${is2 ? "out_color" : "gl_FragColor"} = vec4(finalColor, u_color.a);
}`;
}

function compileShader(type, source) {
  const gl = game.gl;
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL shader compilation failed: ${message}`);
  }
  return shader;
}

function makeProgram() {
  const gl = game.gl;
  const vertex = compileShader(gl.VERTEX_SHADER, shaderSource(true));
  const fragment = compileShader(gl.FRAGMENT_SHADER, shaderSource(false));
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`WebGL program linking failed: ${message}`);
  }
  game.program = program;
  game.attributes = {
    position: gl.getAttribLocation(program, "a_position"),
    normal: gl.getAttribLocation(program, "a_normal"),
    color: gl.getAttribLocation(program, "a_color"),
  };
  game.uniforms = {
    mvp: gl.getUniformLocation(program, "u_mvp"),
    view: gl.getUniformLocation(program, "u_view"),
    model: gl.getUniformLocation(program, "u_model"),
    normal: gl.getUniformLocation(program, "u_normal"),
    color: gl.getUniformLocation(program, "u_color"),
    light: gl.getUniformLocation(program, "u_light_dir"),
    fog: gl.getUniformLocation(program, "u_fog_color"),
    unlit: gl.getUniformLocation(program, "u_unlit"),
  };
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);
}

function uploadGeometry(name, geometry) {
  const gl = game.gl;
  const colors = geometry.colors || Array.from({ length: geometry.positions.length }, () => 1);
  const record = {
    count: geometry.indices.length,
    position: gl.createBuffer(),
    normal: gl.createBuffer(),
    color: gl.createBuffer(),
    index: gl.createBuffer(),
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, record.position);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geometry.positions), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, record.normal);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geometry.normals), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, record.color);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, record.index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geometry.indices), gl.STATIC_DRAW);
  game.geometries.set(name, record);
}

function initializeGraphics() {
  game.canvas = document.createElement("canvas");
  game.canvas.tabIndex = 0;
  game.canvas.setAttribute("aria-label", "Emberfall 3D game world");
  $("#world").appendChild(game.canvas);
  game.gl = game.canvas.getContext("webgl", {
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (!game.gl) {
    game.gl = game.canvas.getContext("webgl2", {
      alpha: false,
      antialias: true,
      powerPreference: "high-performance",
    });
    game.glVersion2 = Boolean(game.gl);
  }
  if (!game.gl) throw new Error("WebGL is unavailable in this browser.");
  makeProgram();
  uploadGeometry("box", makeBox());
  uploadGeometry("sphere", makeSphere());
  uploadGeometry("cylinder", makeCylinder(8));
  uploadGeometry("cone", makeCylinder(7, true));
  uploadGeometry("gem", makeOctahedron());
  uploadGeometry("torus", makeTorus());
  uploadGeometry("terrain", createTerrain());
  resizeCanvas();
}

function draw(name, x, y, z, sx, sy, sz, color, yaw = 0, unlit = false) {
  const gl = game.gl;
  const geometry = game.geometries.get(name);
  if (!geometry) return;
  const model = makeModelMatrix(x, y, z, sx, sy, sz, yaw);
  const mvp = mat4Multiply(game.projectionMatrix, mat4Multiply(game.viewMatrix, model));
  gl.useProgram(game.program);
  gl.uniformMatrix4fv(game.uniforms.mvp, false, mvp);
  gl.uniformMatrix4fv(game.uniforms.view, false, game.viewMatrix);
  gl.uniformMatrix4fv(game.uniforms.model, false, model);
  gl.uniformMatrix3fv(game.uniforms.normal, false, makeNormalMatrix(sx, sy, sz, yaw));
  gl.uniform4f(game.uniforms.color, color[0], color[1], color[2], 1);
  gl.uniform3f(game.uniforms.light, -0.46, 0.82, 0.38);
  gl.uniform3f(game.uniforms.fog, 0.57, 0.66, 0.6);
  gl.uniform1f(game.uniforms.unlit, unlit ? 1 : 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry.position);
  gl.enableVertexAttribArray(game.attributes.position);
  gl.vertexAttribPointer(game.attributes.position, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry.normal);
  gl.enableVertexAttribArray(game.attributes.normal);
  gl.vertexAttribPointer(game.attributes.normal, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry.color);
  gl.enableVertexAttribArray(game.attributes.color);
  gl.vertexAttribPointer(game.attributes.color, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geometry.index);
  gl.drawElements(gl.TRIANGLES, geometry.count, gl.UNSIGNED_SHORT, 0);
}

function drawTerrain() {
  const gl = game.gl;
  const geometry = game.geometries.get("terrain");
  const model = makeModelMatrix(0, 0, 0, 1, 1, 1, 0);
  const mvp = mat4Multiply(game.projectionMatrix, mat4Multiply(game.viewMatrix, model));
  gl.useProgram(game.program);
  gl.uniformMatrix4fv(game.uniforms.mvp, false, mvp);
  gl.uniformMatrix4fv(game.uniforms.view, false, game.viewMatrix);
  gl.uniformMatrix4fv(game.uniforms.model, false, model);
  gl.uniformMatrix3fv(game.uniforms.normal, false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
  gl.uniform4f(game.uniforms.color, 1, 1, 1, 1);
  gl.uniform3f(game.uniforms.light, -0.46, 0.82, 0.38);
  gl.uniform3f(game.uniforms.fog, 0.57, 0.66, 0.6);
  gl.uniform1f(game.uniforms.unlit, 0);
  gl.enableVertexAttribArray(game.attributes.position);
  gl.enableVertexAttribArray(game.attributes.normal);
  gl.enableVertexAttribArray(game.attributes.color);
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry.position);
  gl.vertexAttribPointer(game.attributes.position, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry.normal);
  gl.vertexAttribPointer(game.attributes.normal, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry.color);
  gl.vertexAttribPointer(game.attributes.color, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geometry.index);
  gl.drawElements(gl.TRIANGLES, geometry.count, gl.UNSIGNED_SHORT, 0);
}

function addTreeData() {
  const random = makeRng(41726);
  for (let i = 0; i < 80; i += 1) {
    let x = random() * 184 - 92;
    let z = random() * 184 - 92;
    if (Math.hypot(x, z) < 14 || Math.hypot(x - 44, z + 36) < 14) {
      x = x > 0 ? x - 18 : x + 18;
      z += 13;
    }
    game.trees.push({ x, z, scale: 0.75 + random() * 0.6, yaw: random() * Math.PI * 2, shade: i % 3 });
  }
  for (let i = 0; i < 45; i += 1) {
    const x = random() * 190 - 95;
    const z = random() * 190 - 95;
    if (Math.hypot(x, z) < 9 || Math.hypot(x - 44, z + 36) < 10) continue;
    game.rocks.push({ x, z, scale: 0.35 + random() * 1.15, yaw: random() * Math.PI * 2 });
  }
}

function createPlayer() {
  game.player = {
    group: { x: 0, y: terrainHeight(0, 0), z: 0 },
    yaw: 0,
    health: 100,
    maxHealth: 100,
    stamina: 100,
    attackTimer: 0,
    heavyTimer: 0,
    attackAnimation: 0,
    velocityY: 0,
    grounded: true,
    moving: false,
    walkClock: 0,
    invulnerable: 0,
  };
}

function createRelic(x, z, index) {
  return { x, z, index, collected: false, phase: index * 1.7 };
}

function createEnemy(x, z, boss = false) {
  return {
    x,
    z,
    boss,
    alive: true,
    health: boss ? 180 : 62,
    maxHealth: boss ? 180 : 62,
    attackTimer: 0.9 + Math.random(),
    bob: Math.random() * Math.PI * 2,
    spawnX: x,
    spawnZ: z,
    yaw: 0,
    hitFlash: 0,
  };
}

function setupWorld() {
  createPlayer();
  addTreeData();
  game.relics = [
    createRelic(-32, -25, 0),
    createRelic(30, 8, 1),
    createRelic(63, 24, 2),
  ];
  game.enemies = [
    createEnemy(-18, -33),
    createEnemy(17, -19),
    createEnemy(35, 13),
    createEnemy(64, -12),
    createEnemy(-52, 18),
  ];
  game.boss = createEnemy(44, -36, true);
}

function visibleDistance(x, z, range = 115) {
  return Math.hypot(x - game.camera.x, z - game.camera.z) < range;
}

function drawForest() {
  for (const tree of game.trees) {
    if (!visibleDistance(tree.x, tree.z)) continue;
    const y = terrainHeight(tree.x, tree.z);
    const s = tree.scale;
    const greens = ["#405c45", "#4b674a", "#536e4d"];
    draw("cylinder", tree.x, y + 0.82 * s, tree.z, 0.17 * s, 1.65 * s, 0.17 * s, hexColor("#493b2c"), tree.yaw);
    draw("cone", tree.x, y + 2.05 * s, tree.z, 1.12 * s, 2.35 * s, 1.12 * s, hexColor(greens[tree.shade]), tree.yaw);
    draw("cone", tree.x, y + 2.85 * s, tree.z, 0.78 * s, 1.7 * s, 0.78 * s, hexColor(greens[(tree.shade + 1) % 3]), tree.yaw);
  }
  for (const rock of game.rocks) {
    if (!visibleDistance(rock.x, rock.z)) continue;
    const y = terrainHeight(rock.x, rock.z);
    draw("gem", rock.x, y + rock.scale * 0.38, rock.z, rock.scale, rock.scale * 0.7, rock.scale * 0.9, hexColor("#777467"), rock.yaw);
  }
}

function drawCamp() {
  const x = -5;
  const z = -3;
  const y = terrainHeight(x, z);
  draw("cylinder", x, y + 1.15, z, 0.1, 2.4, 0.1, hexColor("#554432"));
  draw("cone", x, y + 1.6, z + 1.15, 2.3, 2.4, 2.3, hexColor("#a45c3f"), Math.PI / 4);
  draw("box", x + 2.9, y + 0.12, z + 0.7, 1.1, 0.15, 2.2, hexColor("#b9a17b"));
  const flicker = 0.8 + Math.sin(game.elapsed * 16) * 0.16;
  draw("cone", x + 2.5, y + 0.42, z - 2.1, 0.34, flicker, 0.34, hexColor("#f29c4d"), game.elapsed * 0.7, true);
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    draw("cylinder", x + 2.5 + Math.cos(angle) * 0.48, y + 0.12, z - 2.1 + Math.sin(angle) * 0.48, 0.12, 0.18, 0.12, hexColor("#5f4933"), angle);
  }
}

function drawRuin(x, z, rotation = 0) {
  const y = terrainHeight(x, z);
  const stone = hexColor("#77776a");
  const darkStone = hexColor("#585d52");
  const block = (lx, ly, lz, sx, sy, sz, color = stone) => {
    const px = x + lx * Math.cos(rotation) + lz * Math.sin(rotation);
    const pz = z - lx * Math.sin(rotation) + lz * Math.cos(rotation);
    draw("box", px, y + ly, pz, sx, sy, sz, color, rotation);
  };
  block(0, 0.35, 0, 6, 0.7, 5, darkStone);
  block(-2.2, 1.5, -2, 0.65, 2.3, 0.65);
  block(2.2, 1.5, -2, 0.65, 2.3, 0.65);
  block(0, 2.65, -2, 5.2, 0.55, 0.7);
  block(-2.3, 1.1, 1.9, 0.55, 1.6, 0.55);
  block(2.3, 1.5, 1.9, 0.55, 2.3, 0.55);
  block(0.2, 2.1, 1.9, 3.6, 0.45, 0.55, darkStone);
}

function drawBeacon() {
  const { x, z, active } = game.beacon;
  const y = terrainHeight(x, z);
  const stone = hexColor("#77786c");
  const crystalColor = active ? "#d6edac" : "#91b78c";
  draw("cylinder", x, y + 0.35, z, 4.7, 0.9, 4.7, stone);
  draw("torus", x, y + 0.88, z, 3.2, 1, 3.2, hexColor("#c0ab78"));
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    draw("box", x + Math.cos(angle) * 3.75, y + 1.95, z + Math.sin(angle) * 3.75, 0.6, 2.6, 0.7, stone, -angle);
  }
  draw("gem", x, y + 3 + Math.sin(game.elapsed * 1.5) * 0.16, z, 1.15, 1.45, 1.15, hexColor(crystalColor), game.elapsed * 0.3, active);
  const plinthX = -51;
  const plinthZ = 35;
  draw("cylinder", plinthX, terrainHeight(plinthX, plinthZ) + 0.2, plinthZ, 4.7, 0.7, 4.7, stone);
  draw("box", plinthX - 2.5, terrainHeight(plinthX, plinthZ) + 3, plinthZ, 0.75, 6, 0.8, hexColor("#858273"));
  draw("box", plinthX + 2.5, terrainHeight(plinthX, plinthZ) + 3, plinthZ, 0.75, 6, 0.8, hexColor("#858273"));
  draw("box", plinthX, terrainHeight(plinthX, plinthZ) + 6, plinthZ, 6.2, 0.85, 1, hexColor("#858273"));
  drawRuin(15, 26, 0.35);
  drawRuin(69, 6, -0.5);
}

function worldOffset(x, z, yaw, dx, dz) {
  return {
    x: x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
    z: z - dx * Math.sin(yaw) + dz * Math.cos(yaw),
  };
}

function drawCharacter(x, z, ground, yaw, boss, animation, tint = null) {
  const size = boss ? 1.65 : 1;
  const bodyColor = tint || (boss ? "#5d3936" : "#59624f");
  const darkColor = boss ? "#302525" : "#35362e";
  const eyeColor = boss ? "#ff8c54" : "#e4a95c";
  const body = worldOffset(x, z, yaw, 0, 0);
  draw("sphere", body.x, ground + 1.03 * size, body.z, 0.38 * size, 0.57 * size, 0.34 * size, hexColor(bodyColor), yaw);
  draw("sphere", x, ground + 1.75 * size, z, 0.27 * size, 0.28 * size, 0.27 * size, hexColor(boss ? darkColor : "#cba682"), yaw);
  if (!boss) {
    draw("cone", x, ground + 2.02, z - 0.015, 0.3, 0.36, 0.3, hexColor("#3e3a31"), 0);
  } else {
    draw("cone", x, ground + 2.95, z, 0.33, 0.8, 0.33, hexColor(darkColor), Math.PI);
  }
  const swing = Math.sin(animation) * 0.28;
  for (const side of [-1, 1]) {
    const leg = worldOffset(x, z, yaw, side * 0.18, 0);
    draw("cylinder", leg.x, ground + 0.28 * size, leg.z, 0.14 * size, 0.55 * size, 0.14 * size, hexColor(boss ? darkColor : "#3e3a31"), yaw + side * swing);
    const arm = worldOffset(x, z, yaw, side * (boss ? 0.76 : 0.45), 0.05);
    draw("cylinder", arm.x, ground + 1.05 * size, arm.z, 0.17 * size, 0.75 * size, 0.17 * size, hexColor(bodyColor), yaw + side * 0.22);
    const eye = worldOffset(x, z, yaw, side * (boss ? 0.2 : 0.12), 0.26 * size);
    draw("sphere", eye.x, ground + (boss ? 2.05 : 1.82), eye.z, boss ? 0.11 : 0.065, boss ? 0.11 : 0.065, 0.05, hexColor(eyeColor), 0, true);
  }
}

function drawPlayer() {
  const player = game.player;
  const { x, y, z } = player.group;
  const stride = player.moving ? Math.sin(player.walkClock) * 0.48 : 0;
  draw("cylinder", x, y + 0.035, z, 0.68, 0.05, 0.68, hexColor("#172319"));
  for (const side of [-1, 1]) {
    const leg = worldOffset(x, z, player.yaw, side * 0.17, 0);
    draw("cylinder", leg.x, y + 0.28, leg.z, 0.13, 0.56, 0.13, hexColor("#3e3a31"), player.yaw + side * stride);
  }
  draw("sphere", x, y + 0.94, z, 0.36, 0.52, 0.34, hexColor("#526b60"), player.yaw);
  draw("sphere", x, y + 1.72, z, 0.26, 0.27, 0.25, hexColor("#cba682"), player.yaw);
  draw("cone", x, y + 1.83, z - 0.02, 0.3, 0.36, 0.3, hexColor("#3e3a31"), 0);
  const swing = player.attackAnimation > 0 ? Math.sin((1 - player.attackAnimation / 0.42) * Math.PI) : 0;
  const sword = worldOffset(x, z, player.yaw, 0.48, 0.25 + swing * 0.35);
  draw("box", sword.x, y + 1.12, sword.z, 0.06, 0.07, 0.82, hexColor("#b7bdad"), player.yaw);
  const guard = worldOffset(x, z, player.yaw, 0.48, 0.13 + swing * 0.35);
  draw("box", guard.x, y + 1.05, guard.z, 0.34, 0.07, 0.09, hexColor("#c6a86a"), player.yaw);
}

function renderWorld() {
  const gl = game.gl;
  gl.viewport(0, 0, game.canvas.width, game.canvas.height);
  const player = game.player.group;
  const target = { x: player.x, y: player.y + 1.4, z: player.z };
  game.viewMatrix = lookAt(game.camera, target);
  game.projectionMatrix = perspective(radians(58), game.canvas.width / game.canvas.height, 0.1, 240);
  gl.clearColor(0.57, 0.66, 0.6, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawTerrain();
  drawForest();
  drawCamp();
  drawBeacon();

  for (const relic of game.relics) {
    if (relic.collected || !visibleDistance(relic.x, relic.z)) continue;
    const y = terrainHeight(relic.x, relic.z) + 0.55 + Math.sin(relic.phase) * 0.16;
    draw("torus", relic.x, y, relic.z, 0.65, 0.65, 0.65, hexColor("#d0e7a9"), 0, true);
    draw("gem", relic.x, y + 0.15, relic.z, 0.33, 0.48, 0.33, hexColor("#d6e8ac"), game.elapsed, true);
  }
  for (const pickup of game.pickups) {
    if (pickup.collected || !visibleDistance(pickup.x, pickup.z)) continue;
    const color = pickup.kind === "health" ? "#e68c75" : "#c9ef9a";
    const y = terrainHeight(pickup.x, pickup.z) + 0.8 + Math.sin(pickup.phase) * 0.1;
    draw("gem", pickup.x, y, pickup.z, 0.26, 0.3, 0.26, hexColor(color), game.elapsed, true);
    draw("torus", pickup.x, y, pickup.z, 0.4, 0.4, 0.4, hexColor(color), 0, true);
  }
  for (const enemy of game.enemies) {
    if (!enemy.alive || !visibleDistance(enemy.x, enemy.z)) continue;
    const tint = enemy.hitFlash > 0 ? "#d0bfa5" : null;
    drawCharacter(enemy.x, enemy.z, terrainHeight(enemy.x, enemy.z) + Math.sin(enemy.bob) * 0.035, enemy.yaw, false, enemy.bob, tint);
  }
  if (game.bossActive && game.boss.alive) {
    const tint = game.boss.hitFlash > 0 ? "#d0bfa5" : null;
    drawCharacter(game.boss.x, game.boss.z, terrainHeight(game.boss.x, game.boss.z) + Math.sin(game.boss.bob) * 0.04, game.boss.yaw, true, game.boss.bob, tint);
  }
  drawPlayer();
}

function showToast(message, duration = 2.6) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  game.toastTimer = duration;
}

function setState(state) {
  game.state = state;
  $("#start-screen").classList.toggle("hidden", state !== "title");
  $("#pause-screen").classList.toggle("hidden", state !== "paused");
  $("#end-screen").classList.toggle("hidden", state !== "dead" && state !== "won");
  $("#hud").classList.toggle("hidden", state === "title" || state === "loading");
  if (state === "dead" || state === "won") {
    const won = state === "won";
    $("#end-eyebrow").textContent = won ? "THE BEACON REMEMBERS" : "THE WILDS ARE NOT DONE";
    $("#end-title").textContent = won ? "THE ASHEN WARDEN FALLS" : "THE LIGHT FADES";
    $("#end-message").textContent = won
      ? "The old beacon burns again. Its light reaches the frontier, and the wilds finally fall quiet."
      : "You fall, but the beacon still holds your place. Return to the last safe ground and try again.";
    $("#end-button").textContent = won ? "PLAY AGAIN" : "RETURN TO THE BEACON";
    $("#end-button").focus();
  }
}

function updateQuest() {
  const ready = game.relicCount >= RELIC_TOTAL && game.sentinelKills >= SENTINEL_GOAL;
  if (game.bossActive) {
    $("#quest-title").textContent = "Defeat the Ashen Warden";
    $("#quest-detail").textContent = "The beacon is awake. End the Warden's hold on Emberfall.";
  } else if (ready) {
    $("#quest-title").textContent = "Wake the old beacon";
    $("#quest-detail").textContent = "Return to the beacon in the eastern ruins and press E.";
  } else {
    $("#quest-title").textContent = "Find the old beacon";
    $("#quest-detail").textContent = `Relics ${game.relicCount}/${RELIC_TOTAL} · Wardens ${game.sentinelKills}/${SENTINEL_GOAL} defeated`;
  }
  $("#relic-count").innerHTML = `RELICS&nbsp; ${game.relicCount} / ${RELIC_TOTAL}`;
}

function updateHud() {
  const player = game.player;
  $("#health-value").textContent = `${Math.ceil(player.health)} / ${player.maxHealth}`;
  $("#health-fill").style.width = `${clamp(player.health / player.maxHealth, 0, 1) * 100}%`;
  $("#stamina-fill").style.width = `${clamp(player.stamina / 100, 0, 1) * 100}%`;
  $("#boss-bar").classList.toggle("hidden", !game.bossActive || !game.boss?.alive);
  if (game.bossActive && game.boss) {
    const percent = Math.ceil((game.boss.health / game.boss.maxHealth) * 100);
    $("#boss-fill").style.width = `${percent}%`;
    $("#boss-value").textContent = `${percent}%`;
  }
  const nearBeacon = Math.hypot(player.group.x - game.beacon.x, player.group.z - game.beacon.z) < 6.5;
  $("#interaction-hint").classList.toggle("hidden", !nearBeacon || game.bossActive);
}

function updateMinimap() {
  const canvas = $("#minimap");
  const ctx = canvas.getContext("2d");
  if (!ctx || !game.player) return;
  const size = canvas.width;
  const center = size / 2;
  const player = game.player.group;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(center, center, center - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "rgba(25, 43, 36, 0.96)";
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(191, 216, 177, 0.13)";
  ctx.lineWidth = 1;
  for (let offset = -60; offset <= 60; offset += 20) {
    ctx.beginPath();
    ctx.moveTo(center + offset, 0);
    ctx.lineTo(center + offset, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, center + offset);
    ctx.lineTo(size, center + offset);
    ctx.stroke();
  }
  const drawPoint = (x, z, color, radius, shape = "circle") => {
    const px = center + (x - player.x) * 1.4;
    const py = center + (z - player.z) * 1.4;
    if (Math.hypot(px - center, py - center) > center - 5) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (shape === "diamond") {
      ctx.moveTo(px, py - radius);
      ctx.lineTo(px + radius, py);
      ctx.lineTo(px, py + radius);
      ctx.lineTo(px - radius, py);
    } else if (shape === "square") {
      ctx.rect(px - radius, py - radius, radius * 2, radius * 2);
    } else {
      ctx.arc(px, py, radius, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  drawPoint(game.beacon.x, game.beacon.z, "#d0ed9d", 5, "square");
  drawPoint(-5, -3, "#e29c66", 3);
  game.relics.filter((item) => !item.collected).forEach((item) => drawPoint(item.x, item.z, "#d5e6ae", 3, "diamond"));
  game.enemies.filter((enemy) => enemy.alive).forEach((enemy) => drawPoint(enemy.x, enemy.z, "#dd8870", 3));
  if (game.bossActive && game.boss.alive) drawPoint(game.boss.x, game.boss.z, "#ff654f", 5);
  ctx.fillStyle = "#eef5df";
  ctx.beginPath();
  ctx.moveTo(center, center - 7);
  ctx.lineTo(center + 5, center + 5);
  ctx.lineTo(center, center + 3);
  ctx.lineTo(center - 5, center + 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(216, 235, 201, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(center, center, center - 2, 0, Math.PI * 2);
  ctx.stroke();
}

function getMovementInput() {
  let x = 0;
  let z = 0;
  if (game.keys.has("KeyA") || game.keys.has("ArrowLeft")) x -= 1;
  if (game.keys.has("KeyD") || game.keys.has("ArrowRight")) x += 1;
  if (game.keys.has("KeyW") || game.keys.has("ArrowUp")) z += 1;
  if (game.keys.has("KeyS") || game.keys.has("ArrowDown")) z -= 1;
  x += game.touch.x;
  z += game.touch.z;
  let sprint = game.keys.has("ShiftLeft") || game.keys.has("ShiftRight") || game.touch.sprint;
  const pads = navigator.getGamepads?.() || [];
  for (const pad of pads) {
    if (!pad) continue;
    const deadzone = 0.16;
    x += Math.abs(pad.axes[0] || 0) > deadzone ? pad.axes[0] : 0;
    z -= Math.abs(pad.axes[1] || 0) > deadzone ? pad.axes[1] : 0;
    if (pad.buttons[4]?.pressed) sprint = true;
  }
  const length = Math.hypot(x, z);
  if (length > 1) {
    x /= length;
    z /= length;
  }
  return { x, z, sprint, length: Math.min(length, 1) };
}

function movePlayer(delta) {
  const player = game.player;
  const input = getMovementInput();
  const sprint = input.sprint && input.length > 0 && player.stamina > 1;
  player.stamina = sprint ? Math.max(0, player.stamina - delta * 23) : Math.min(100, player.stamina + delta * 15);
  const speed = sprint ? 8.6 : 5.1;
  const forwardX = -Math.sin(game.yaw);
  const forwardZ = Math.cos(game.yaw);
  const rightX = -Math.cos(game.yaw);
  const rightZ = -Math.sin(game.yaw);
  const moveX = rightX * input.x + forwardX * input.z;
  const moveZ = rightZ * input.x + forwardZ * input.z;
  player.group.x = clamp(player.group.x + moveX * speed * delta, -WORLD_LIMIT, WORLD_LIMIT);
  player.group.z = clamp(player.group.z + moveZ * speed * delta, -WORLD_LIMIT, WORLD_LIMIT);
  const ground = terrainHeight(player.group.x, player.group.z);
  player.velocityY -= 22 * delta;
  player.group.y += player.velocityY * delta;
  if (player.group.y <= ground) {
    player.group.y = ground;
    player.velocityY = 0;
    player.grounded = true;
  }
  player.moving = input.length > 0.08;
  if (player.moving) {
    player.yaw = lerpAngle(player.yaw, Math.atan2(moveX, moveZ), Math.min(1, delta * 12));
    player.walkClock += delta * (sprint ? 13 : 9);
  }
}

function lerpAngle(from, to, amount) {
  const difference = ((to - from + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return from + difference * amount;
}

function startJump() {
  if (game.state !== "playing" || !game.player.grounded) return;
  game.player.velocityY = 8.8;
  game.player.grounded = false;
}

function attack(heavy = false) {
  const player = game.player;
  if (game.state !== "playing" || player.attackTimer > 0 || (heavy && player.heavyTimer > 0)) return;
  if (!player.moving) player.yaw = -game.yaw;
  if (heavy) {
    player.heavyTimer = 1.2;
    player.attackTimer = 0.42;
  } else {
    player.attackTimer = 0.48;
  }
  player.attackAnimation = heavy ? 0.42 : 0.3;
  const damage = heavy ? 58 : 29;
  const faceX = Math.sin(player.yaw);
  const faceZ = Math.cos(player.yaw);
  let target = null;
  let bestDistance = heavy ? 3.35 : 2.55;
  for (const enemy of game.enemies.concat(game.bossActive ? [game.boss] : [])) {
    if (!enemy.alive) continue;
    const dx = enemy.x - player.group.x;
    const dz = enemy.z - player.group.z;
    const distance = Math.hypot(dx, dz);
    const dot = distance ? (dx * faceX + dz * faceZ) / distance : 1;
    if (distance < bestDistance && dot > (heavy ? -0.05 : 0.1)) {
      target = enemy;
      bestDistance = distance;
    }
  }
  if (target) damageEnemy(target, damage);
}

function damageEnemy(enemy, damage) {
  enemy.health = Math.max(0, enemy.health - damage);
  enemy.hitFlash = 0.16;
  if (enemy.boss) {
    if (enemy.health <= 0) {
      enemy.alive = false;
      game.bossActive = false;
      setState("won");
    }
    return;
  }
  if (enemy.health <= 0) {
    enemy.alive = false;
    game.sentinelKills += 1;
    if (Math.random() < 0.78) createPickup(enemy.x, enemy.z, "health");
    updateQuest();
    showToast(`Warden defeated · ${game.sentinelKills} / ${SENTINEL_GOAL}`);
  }
}

function damagePlayer(damage) {
  const player = game.player;
  if (player.invulnerable > 0 || game.state !== "playing") return;
  player.health = Math.max(0, player.health - damage);
  player.invulnerable = 0.68;
  $("#damage-flash").classList.add("hit");
  setTimeout(() => $("#damage-flash").classList.remove("hit"), 130);
  if (player.health <= 0) setState("dead");
}

function updateEnemies(delta) {
  const player = game.player;
  for (const enemy of game.enemies.concat(game.bossActive ? [game.boss] : [])) {
    if (!enemy.alive) continue;
    enemy.attackTimer -= delta;
    enemy.hitFlash = Math.max(0, enemy.hitFlash - delta);
    enemy.bob += delta * (enemy.boss ? 3.8 : 2.2);
    const dx = player.group.x - enemy.x;
    const dz = player.group.z - enemy.z;
    const distance = Math.hypot(dx, dz);
    if (distance < (enemy.boss ? 30 : 14)) {
      enemy.yaw = Math.atan2(dx, dz);
      if (distance > (enemy.boss ? 2.35 : 1.65)) {
        const speed = enemy.boss ? 3.35 : 1.75;
        enemy.x = clamp(enemy.x + (dx / distance) * speed * delta, -WORLD_LIMIT, WORLD_LIMIT);
        enemy.z = clamp(enemy.z + (dz / distance) * speed * delta, -WORLD_LIMIT, WORLD_LIMIT);
      } else if (enemy.attackTimer <= 0) {
        damagePlayer(enemy.boss ? 15 : 7);
        enemy.attackTimer = enemy.boss ? 1.2 : 1.8;
      }
    } else if (!enemy.boss) {
      const homeX = enemy.spawnX - enemy.x;
      const homeZ = enemy.spawnZ - enemy.z;
      const homeDistance = Math.hypot(homeX, homeZ);
      if (homeDistance > 0.5) {
        enemy.x += (homeX / homeDistance) * delta * 1.1;
        enemy.z += (homeZ / homeDistance) * delta * 1.1;
      }
    }
  }
}

function createPickup(x, z, kind = "health") {
  game.pickups.push({ x, z, kind, phase: Math.random() * 4, collected: false });
}

function updateCollectibles(delta) {
  const player = game.player.group;
  for (const relic of game.relics) {
    if (relic.collected) continue;
    relic.phase += delta * 1.7;
    if (Math.hypot(player.x - relic.x, player.z - relic.z) < 1.7) {
      relic.collected = true;
      game.relicCount += 1;
      updateQuest();
      showToast(`Relic recovered · ${game.relicCount} / ${RELIC_TOTAL}`);
    }
  }
  for (const pickup of game.pickups) {
    if (pickup.collected) continue;
    pickup.phase += delta * 2;
    if (Math.hypot(player.x - pickup.x, player.z - pickup.z) < 1.35) {
      pickup.collected = true;
      const before = game.player.health;
      game.player.health = Math.min(game.player.maxHealth, game.player.health + 28);
      showToast(before === game.player.health ? "Vitality already full" : "Vitality restored");
    }
  }
}

function interact() {
  if (game.state !== "playing" || game.bossActive) return;
  const player = game.player.group;
  if (Math.hypot(player.x - game.beacon.x, player.z - game.beacon.z) > 6.5) return;
  if (game.relicCount < RELIC_TOTAL || game.sentinelKills < SENTINEL_GOAL) {
    showToast(`The beacon is silent · ${game.relicCount}/${RELIC_TOTAL} relics, ${game.sentinelKills}/${SENTINEL_GOAL} wardens`, 3.3);
    return;
  }
  game.beacon.active = true;
  game.checkpoint = { x: game.beacon.x, z: game.beacon.z };
  game.player.health = game.player.maxHealth;
  game.bossActive = true;
  game.boss.alive = true;
  game.boss.health = game.boss.maxHealth;
  game.boss.x = game.beacon.x + 7;
  game.boss.z = game.beacon.z - 1;
  showToast("Checkpoint attuned · The Ashen Warden stirs", 3.4);
  updateQuest();
}

function updateCamera(delta) {
  const player = game.player.group;
  const distance = 6.6;
  const horizontal = Math.cos(game.pitch) * distance;
  const desired = {
    x: player.x + Math.sin(game.yaw) * horizontal,
    y: player.y + 1.6 + Math.sin(game.pitch) * distance,
    z: player.z - Math.cos(game.yaw) * horizontal,
  };
  const blend = Math.min(1, delta * 8);
  game.camera.x = lerp(game.camera.x, desired.x, blend);
  game.camera.y = lerp(game.camera.y, desired.y, blend);
  game.camera.z = lerp(game.camera.z, desired.z, blend);
}

function updateGamepadActions() {
  for (const pad of navigator.getGamepads?.() || []) {
    if (!pad) continue;
    const pause = Boolean(pad.buttons[9]?.pressed);
    if (pause && !game.padPauseWasPressed) togglePause();
    game.padPauseWasPressed = pause;
    const attackPressed = Boolean(pad.buttons[0]?.pressed);
    if (attackPressed && !game.padAttackWasPressed) attack(false);
    game.padAttackWasPressed = attackPressed;
    const jumpPressed = Boolean(pad.buttons[1]?.pressed);
    if (jumpPressed && !game.padJumpWasPressed) startJump();
    game.padJumpWasPressed = jumpPressed;
    const interactPressed = Boolean(pad.buttons[3]?.pressed);
    if (interactPressed && !game.padInteractWasPressed) interact();
    game.padInteractWasPressed = interactPressed;
    if (game.state === "playing") {
      const cameraX = Math.abs(pad.axes[2] || 0) > 0.2 ? pad.axes[2] : 0;
      const cameraY = Math.abs(pad.axes[3] || 0) > 0.2 ? pad.axes[3] : 0;
      game.yaw += cameraX * 0.045;
      game.pitch = clamp(game.pitch - cameraY * 0.025, -0.08, 0.65);
    }
  }
}

function updateGame(delta) {
  const player = game.player;
  player.attackTimer = Math.max(0, player.attackTimer - delta);
  player.heavyTimer = Math.max(0, player.heavyTimer - delta);
  player.invulnerable = Math.max(0, player.invulnerable - delta);
  player.attackAnimation = Math.max(0, player.attackAnimation - delta);
  movePlayer(delta);
  updateEnemies(delta);
  updateCollectibles(delta);
  updateCamera(delta);
  game.uiTimer -= delta;
  if (game.uiTimer <= 0) {
    updateHud();
    updateMinimap();
    game.uiTimer = 0.12;
  }
  if (game.toastTimer > 0) {
    game.toastTimer -= delta;
    if (game.toastTimer <= 0) $("#toast").classList.add("hidden");
  }
}

function resizeCanvas() {
  if (!game.canvas || !game.gl) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 1.6);
  game.canvas.width = Math.max(1, Math.floor(innerWidth * ratio));
  game.canvas.height = Math.max(1, Math.floor(innerHeight * ratio));
  game.canvas.style.width = `${innerWidth}px`;
  game.canvas.style.height = `${innerHeight}px`;
  game.gl.viewport(0, 0, game.canvas.width, game.canvas.height);
}

function togglePause() {
  if (game.state === "playing") setState("paused");
  else if (game.state === "paused") setState("playing");
}

function restartAtCheckpoint() {
  const player = game.player;
  player.health = player.maxHealth;
  player.stamina = 100;
  player.velocityY = 0;
  player.invulnerable = 1;
  player.group.x = game.checkpoint.x;
  player.group.z = game.checkpoint.z;
  player.group.y = terrainHeight(player.group.x, player.group.z);
  game.yaw = 0;
  if (game.bossActive && game.boss.alive) {
    game.boss.health = game.boss.maxHealth;
    game.boss.x = game.beacon.x + 7;
    game.boss.z = game.beacon.z - 1;
    game.boss.attackTimer = 1.4;
  }
  setState("playing");
  showToast("Back on your feet · the beacon holds");
}

function handleKeyDown(event) {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
  if (event.code === "Escape") {
    togglePause();
    return;
  }
  if (game.state !== "playing") return;
  game.keys.add(event.code);
  if (event.code === "Space" && !event.repeat) startJump();
  if ((event.code === "KeyE" || event.code === "Enter") && !event.repeat) interact();
  if (event.code === "KeyQ" && !event.repeat) attack(true);
  if (event.code === "KeyF" && !event.repeat) attack(false);
}

function installInput() {
  const canvas = game.canvas;
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", (event) => game.keys.delete(event.code));
  window.addEventListener("blur", () => {
    game.keys.clear();
    if (game.state === "playing") setState("paused");
  });
  $("#start-button").addEventListener("click", () => {
    setState("playing");
    canvas.focus();
  });
  $("#pause-button").addEventListener("click", togglePause);
  $("#resume-button").addEventListener("click", togglePause);
  $("#restart-button").addEventListener("click", () => location.reload());
  $("#end-button").addEventListener("click", () => {
    if (game.state === "won") location.reload();
    else restartAtCheckpoint();
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("pointerdown", (event) => {
    if (game.state !== "playing") return;
    canvas.setPointerCapture(event.pointerId);
    game.cameraDrag = { x: event.clientX, y: event.clientY, moved: false, button: event.button };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!game.cameraDrag) return;
    const dx = event.clientX - game.cameraDrag.x;
    const dy = event.clientY - game.cameraDrag.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) game.cameraDrag.moved = true;
    game.yaw += dx * 0.006;
    game.pitch = clamp(game.pitch - dy * 0.0045, -0.08, 0.65);
    game.cameraDrag.x = event.clientX;
    game.cameraDrag.y = event.clientY;
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!game.cameraDrag) return;
    if (!game.cameraDrag.moved && game.cameraDrag.button === 0) attack(false);
    if (game.cameraDrag.moved && event.button === 2) attack(true);
    game.cameraDrag = null;
  });
  canvas.addEventListener("pointercancel", () => {
    game.cameraDrag = null;
  });

  const stick = $("#move-stick");
  const knob = stick.querySelector(".stick-knob");
  stick.addEventListener("pointerdown", (event) => {
    stick.setPointerCapture(event.pointerId);
    game.joystick = { id: event.pointerId };
    updateStick(event);
  });
  stick.addEventListener("pointermove", (event) => {
    if (game.joystick?.id === event.pointerId) updateStick(event);
  });
  const endStick = () => {
    game.joystick = null;
    game.touch.x = 0;
    game.touch.z = 0;
    knob.style.transform = "translate(0, 0)";
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);
  function updateStick(event) {
    const rect = stick.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const radius = rect.width * 0.32;
    const length = Math.hypot(dx, dy);
    const scale = length > radius ? radius / length : 1;
    game.touch.x = (dx * scale) / radius;
    game.touch.z = (-dy * scale) / radius;
    knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
  }
  $("#touch-jump").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    startJump();
  });
  $("#touch-attack").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    attack(false);
  });
  $("#touch-interact").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    interact();
  });
  $("#touch-sprint").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    game.touch.sprint = true;
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((name) =>
    $("#touch-sprint").addEventListener(name, () => {
      game.touch.sprint = false;
    }),
  );
  if (navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches) {
    $("#touch-controls").classList.remove("hidden");
  }
}

function frame(timestamp) {
  requestAnimationFrame(frame);
  const delta = game.lastFrame ? Math.min((timestamp - game.lastFrame) / 1000, 0.05) : 0;
  game.lastFrame = timestamp;
  game.elapsed += delta;
  updateGamepadActions();
  if (game.state === "playing") updateGame(delta);
  renderWorld();
}

function showBootError(error) {
  console.error(error);
  $("#loading").classList.add("hidden");
  $("#error-title").textContent = "The world could not be loaded";
  $("#error-message").textContent = error?.message || "WebGL could not start. Try a current browser with hardware acceleration enabled.";
  $("#load-error").classList.remove("hidden");
}

export function boot() {
  try {
    initializeGraphics();
    setupWorld();
    installInput();
    updateQuest();
    updateHud();
    updateMinimap();
    window.addEventListener("resize", resizeCanvas);
    $("#loading").classList.add("hidden");
    setState("title");
    requestAnimationFrame(frame);
  } catch (error) {
    showBootError(error);
  }
}
