import * as THREE from 'three';

export const ROAD_HALF = 7.2;
export const LANE_WIDTH = 3.6;
export const LANES = [-5.4, -1.8, 1.8, 5.4];

const FOG_COLOR = 0x241043;
const ROAD_LENGTH = 1100;
const ROAD_Z = -505;

const CYAN = new THREE.Color(0x35f2ff);
const PINK = new THREE.Color(0xff3d9a);

function bright(color, multiplier) {
  return color.clone().multiplyScalar(multiplier);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Langit, matahari, bintang ----------
const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uGlow;
varying vec3 vDir;

void main() {
  float h = clamp(vDir.y, -0.25, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.16, h));
  col = mix(col, uTop, smoothstep(0.1, 0.62, h));

  // Pita glow di dekat horizon, sedikit lebih kuat di arah matahari (-Z).
  float band = exp(-abs(h) * 16.0);
  float sunSide = smoothstep(0.2, 1.0, -vDir.z);
  col += uGlow * band * (0.35 + 0.45 * sunSide);

  gl_FragColor = vec4(col, 1.0);
}
`;

function createSky(scene) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#050218') },
      uMid: { value: new THREE.Color('#241046') },
      uHorizon: { value: new THREE.Color('#6b207f') },
      uGlow: { value: new THREE.Color('#ff5d8f') },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 18), material);
  mesh.renderOrder = -20;
  scene.add(mesh);
  return mesh;
}

function createStars(scene) {
  const count = 520;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#bcd6ff'),
    new THREE.Color('#ffd2ee'),
    new THREE.Color('#9fe8ff'),
    new THREE.Color('#ffe4bd'),
  ];

  for (let i = 0; i < count; i++) {
    const y = 0.04 + Math.pow(Math.random(), 0.8) * 0.96;
    const theta = Math.random() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - y * y));
    const radius = 1150 + Math.random() * 120;
    positions[i * 3] = Math.cos(theta) * s * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(theta) * s * radius;

    const c = palette[Math.floor(Math.random() * palette.length)];
    const dim = 0.45 + Math.random() * 0.55;
    colors[i * 3] = c.r * dim;
    colors[i * 3 + 1] = c.g * dim;
    colors[i * 3 + 2] = c.b * dim;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 2.1 * Math.min(window.devicePixelRatio || 1, 2),
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = -18;
  scene.add(points);
  return points;
}

const SUN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SUN_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float g = clamp(p.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 bot = vec3(1.0, 0.1, 0.56);
  vec3 mid = vec3(1.0, 0.36, 0.42);
  vec3 top = vec3(1.0, 0.92, 0.5);
  vec3 col = mix(bot, mid, smoothstep(0.0, 0.55, g));
  col = mix(col, top, smoothstep(0.5, 1.0, g));

  // Potongan garis horizontal khas synthwave; celah makin lebar ke bawah.
  float t = clamp((0.26 - p.y) / 1.26, 0.0, 1.0);
  float phase = fract(t * 9.5 + uTime * 0.015);
  float gap = mix(0.015, 0.58, t);
  if (t > 0.0 && phase < gap) discard;

  // Sedikit pendar di tepi.
  col *= 1.55 - 0.25 * smoothstep(0.75, 1.0, r);
  gl_FragColor = vec4(col, 1.0);
}
`;

function createSun(scene, glowTexture) {
  const group = new THREE.Group();
  group.position.set(0, 46, -820);

  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: SUN_VERTEX,
    fragmentShader: SUN_FRAGMENT,
    depthWrite: false,
    fog: false,
  });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(82, 64), material);
  group.add(sun);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xff5f9e,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  halo.scale.set(520, 520, 1);
  halo.position.z = -6;
  group.add(halo);

  scene.add(group);
  return { group, material, halo };
}

// ---------- Gunung neon berlapis ----------
function createRidge({ z, width, peakMin, peakMax, color, lineColor, lineOpacity, seed, segments = 86 }) {
  const rand = mulberry32(seed);
  const points = [];
  let bias = 0.45;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -width / 2 + t * width;
    const wave = Math.sin(t * 15 + seed) * 0.16 + Math.sin(t * 37 + seed * 2.7) * 0.09;
    const peak = Math.pow(rand(), 1.5);
    bias = bias * 0.7 + peak * 0.3;
    const centerLift = 0.62 + 0.38 * Math.exp(-Math.pow((t - 0.5) * 2.4, 2));
    const height = peakMin + (peakMax - peakMin) * Math.max(0.08, Math.min(1, bias + wave + 0.18)) * centerLift;
    points.push([x, height]);
  }

  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -120);
  for (const [x, y] of points) shape.lineTo(x, y);
  shape.lineTo(width / 2, -120);
  shape.closePath();

  const group = new THREE.Group();
  group.position.z = z;

  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color, fog: false }),
  );
  group.add(mesh);

  const lineGeometry = new THREE.BufferGeometry().setFromPoints(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0.6)),
  );
  const line = new THREE.Line(
    lineGeometry,
    new THREE.LineBasicMaterial({
      color: lineColor,
      transparent: true,
      opacity: lineOpacity,
      fog: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(line);

  return group;
}

// ---------- Shader jalan & tanah grid ----------
const ROAD_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const ROAD_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uScroll;
uniform float uBoost;
uniform vec3 uFog;
varying vec3 vWorld;

float lineMask(float d, float halfWidth) {
  float aa = fwidth(d) * 1.15 + 0.008;
  return 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(d));
}

void main() {
  float x = vWorld.x;
  float z = vWorld.z;
  float dist = -z;
  float fogF = smoothstep(78.0, 430.0, dist);

  // Aspal gelap dengan variasi halus.
  float grain = sin(x * 12.0 + sin(z * 0.21) * 2.0) * 0.5 + 0.5;
  float streak = sin(x * 2.2 + z * 0.035) * 0.5 + 0.5;
  vec3 col = mix(vec3(0.016, 0.011, 0.048), vec3(0.055, 0.03, 0.115), grain * 0.32 + streak * 0.22);

  // Pantulan kolom matahari di tengah jalan, berkelip seperti aspal basah.
  float sunCol = exp(-pow(x / 2.4, 2.0));
  float shimmer = 0.5 + 0.5 * sin(z * 0.62 - uTime * 1.3 + sin(x * 3.1 + z * 0.13) * 1.7);
  vec3 reflCol = mix(vec3(1.0, 0.2, 0.55), vec3(1.0, 0.6, 0.3), smoothstep(0.35, 1.0, shimmer));
  col += reflCol * sunCol * (0.06 + 0.13 * shimmer);

  // Pantulan neon dari tepi kiri (cyan) dan kanan (pink).
  col += vec3(0.05, 0.5, 0.72) * exp(-pow((x + 6.4) / 1.05, 2.0)) * 0.16;
  col += vec3(0.8, 0.16, 0.54) * exp(-pow((x - 6.4) / 1.05, 2.0)) * 0.16;

  // Kilau tipis memanjang.
  float wet = pow(max(0.0, sin(z * 0.31 + x * 2.6 + uTime * 0.5)), 16.0);
  col += vec3(0.38, 0.26, 0.62) * wet * 0.035 * (1.0 - fogF);

  // Marka putus-putus tiga pembatas lajur.
  float phase = fract((z - uScroll) / 9.0);
  float aa = clamp(fwidth((z - uScroll) / 9.0) * 1.6, 0.0, 0.22);
  float dash = smoothstep(0.0, aa + 0.012, phase) * (1.0 - smoothstep(0.44, 0.44 + aa + 0.012, phase));
  float laneLine = 0.0;
  laneLine = max(laneLine, lineMask(x + 3.6, 0.065));
  laneLine = max(laneLine, lineMask(x, 0.065));
  laneLine = max(laneLine, lineMask(x - 3.6, 0.065));
  col = mix(col, vec3(0.58, 0.72, 0.92), laneLine * dash * (0.82 - 0.3 * fogF));

  // Garis tepi menyala: cyan di kiri, pink di kanan.
  float edgeL = lineMask(x + 6.88, 0.085);
  float edgeR = lineMask(x - 6.88, 0.085);
  col = mix(col, vec3(0.14, 0.8, 1.0), edgeL * (1.0 - 0.55 * fogF));
  col = mix(col, vec3(0.95, 0.18, 0.52), edgeR * (1.0 - 0.55 * fogF));

  col *= 1.0 + uBoost * 0.1;
  col = mix(col, uFog, fogF);
  gl_FragColor = vec4(col, 1.0);
}
`;

const GROUND_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const GROUND_FRAGMENT = /* glsl */ `
uniform float uScroll;
uniform vec3 uFog;
varying vec3 vWorld;

void main() {
  float x = vWorld.x;
  float z = vWorld.z;
  float depth = clamp(-z / 460.0, 0.0, 1.0);
  float fogF = smoothstep(74.0, 430.0, -z);

  vec2 coord = vec2(x, z - uScroll) / 7.2;
  vec2 gw = max(fwidth(coord), vec2(1e-5));
  vec2 grid = abs(fract(coord - 0.5) - 0.5) / gw;
  float line = 1.0 - min(min(grid.x, grid.y), 1.0);

  vec3 base = mix(vec3(0.02, 0.01, 0.055), vec3(0.09, 0.028, 0.16), depth);
  vec3 lineCol = mix(vec3(1.0, 0.22, 0.72), vec3(0.35, 0.62, 1.0), depth);
  vec3 col = base + lineCol * line * (0.42 - 0.22 * depth);

  col = mix(col, uFog, fogF);
  gl_FragColor = vec4(col, 1.0);
}
`;

function createRoad(scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uBoost: { value: 0 },
      uFog: { value: new THREE.Color(FOG_COLOR) },
    },
    vertexShader: ROAD_VERTEX,
    fragmentShader: ROAD_FRAGMENT,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, ROAD_LENGTH), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0, ROAD_Z);
  scene.add(mesh);
  return mesh;
}

function createGround(scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uScroll: { value: 0 },
      uFog: { value: new THREE.Color(FOG_COLOR) },
    },
    vertexShader: GROUND_VERTEX,
    fragmentShader: GROUND_FRAGMENT,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1160), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, -0.06, -505);
  scene.add(mesh);
  return mesh;
}

function createRails(scene) {
  const geometry = new THREE.BoxGeometry(0.12, 0.18, ROAD_LENGTH);
  const left = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: bright(CYAN, 1.35) }));
  left.position.set(-ROAD_HALF - 0.12, 0.12, ROAD_Z);
  const right = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: bright(PINK, 1.35) }));
  right.position.set(ROAD_HALF + 0.12, 0.12, ROAD_Z);
  scene.add(left, right);
  return [left, right];
}

// ---------- Tiang lampu neon (instanced, didaur ulang) ----------
function createPylons(scene) {
  const count = 18;
  const spacing = 14;
  const span = count * spacing;
  const zs = [];
  for (let i = 0; i < count; i++) zs.push(22 - i * spacing);

  const postGeo = new THREE.BoxGeometry(0.1, 4.6, 0.1);
  const lampGeo = new THREE.BoxGeometry(1.55, 0.08, 0.16);
  const orbGeo = new THREE.SphereGeometry(0.16, 8, 6);

  const sides = [-1, 1].map((sign) => {
    const color = bright(sign < 0 ? CYAN : PINK, 1.3);
    const mat = new THREE.MeshBasicMaterial({ color });
    const posts = new THREE.InstancedMesh(postGeo, mat, count);
    const lamps = new THREE.InstancedMesh(lampGeo, mat, count);
    const orbs = new THREE.InstancedMesh(orbGeo, mat, count);
    posts.frustumCulled = false;
    lamps.frustumCulled = false;
    orbs.frustumCulled = false;
    scene.add(posts, lamps, orbs);
    return { sign, posts, lamps, orbs };
  });

  const dummy = new THREE.Object3D();

  function setMatrix(mesh, index, x, y, z) {
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }

  function update(dt, scrollDelta) {
    for (let i = 0; i < count; i++) {
      zs[i] += scrollDelta;
      if (zs[i] > 24) zs[i] -= span;
    }
    for (const side of sides) {
      const { sign, posts, lamps, orbs } = side;
      const baseX = sign * 8.8;
      for (let i = 0; i < count; i++) {
        const z = zs[i];
        setMatrix(posts, i, baseX, 2.3, z);
        setMatrix(lamps, i, baseX - sign * 0.68, 4.52, z);
        setMatrix(orbs, i, baseX - sign * 1.34, 4.4, z);
      }
      posts.instanceMatrix.needsUpdate = true;
      lamps.instanceMatrix.needsUpdate = true;
      orbs.instanceMatrix.needsUpdate = true;
    }
  }

  update(0, 0);

  return {
    update(dt, scrollDelta) {
      update(dt, scrollDelta);
    },
  };
}

// ---------- Piramida wireframe neon di pinggir jalan ----------
function createNeonProps(scene) {
  const count = 10;
  const spacing = 46;
  const span = count * spacing;
  const colors = [
    { line: bright(CYAN, 1.5), face: 0x0a2540 },
    { line: bright(PINK, 1.55), face: 0x2c0a2a },
    { line: bright(new THREE.Color(0x9b6bff), 1.7), face: 0x1a0d38 },
  ];

  const items = [];
  for (let i = 0; i < count; i++) {
    const sign = i % 2 === 0 ? -1 : 1;
    const radius = 4.2 + ((i * 7) % 4) * 1.15;
    const height = 8 + ((i * 5) % 4) * 2.1;
    const x = sign * (13.5 + ((i * 3) % 3) * 4.4);
    const z = 30 - i * spacing;
    const palette = colors[i % colors.length];

    const geometry = new THREE.ConeGeometry(radius, height, 4, 1);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: palette.face,
        transparent: true,
        opacity: 0.72,
      }),
    );
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({
        color: palette.line,
        transparent: true,
        opacity: 0.9,
      }),
    );

    const group = new THREE.Group();
    group.add(mesh, edges);
    group.position.set(x, height / 2 - 0.1, z);
    group.rotation.y = Math.PI / 4;
    scene.add(group);
    items.push({ group, z });
  }

  return {
    update(dt, scrollDelta) {
      for (const item of items) {
        item.z += scrollDelta;
        if (item.z > 50) item.z -= span;
        item.group.position.z = item.z;
        item.group.rotation.y += dt * 0.12;
      }
    },
  };
}

// ---------- Environment map sederhana untuk refleksi mobil ----------
function createEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(30, 16, 10),
    new THREE.MeshBasicMaterial({ color: 0x150a32, side: THREE.BackSide }),
  );
  envScene.add(dome);

  function addPanel(r, g, b, width, height, position, target) {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.setRGB(r, g, b);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(...position);
    mesh.lookAt(...target);
    envScene.add(mesh);
  }

  // Matahari hangat di depan, neon cyan di kiri, pink di kanan.
  addPanel(4.5, 1.7, 1.0, 11, 8, [0, 5, -20], [0, 2, 0]);
  addPanel(0.25, 2.0, 3.0, 20, 7, [-20, 4, 0], [0, 2, 0]);
  addPanel(3.0, 0.35, 2.0, 20, 7, [20, 4, 0], [0, 2, 0]);
  addPanel(0.12, 0.06, 0.32, 70, 70, [0, -12, 0], [0, 0, 0]);

  const texture = pmrem.fromScene(envScene, 0.035).texture;
  envScene.traverse((node) => {
    node.geometry?.dispose();
    node.material?.dispose();
  });
  pmrem.dispose();
  return texture;
}

export function createWorld(scene, renderer, { glowTexture }) {
  scene.fog = new THREE.Fog(FOG_COLOR, 50, 440);
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = 0.85;

  // Pencahayaan: langit ungu, matahari hangat dari depan, rim cyan dari belakang.
  const hemi = new THREE.HemisphereLight(0x9fb4ff, 0x1a0b2e, 1.35);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xff9fbf, 1.9);
  sunLight.position.set(-8, 14, -22);
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x35f2ff, 1.1);
  rimLight.position.set(10, 8, 16);
  scene.add(rimLight);

  createSky(scene);
  createStars(scene);
  const sun = createSun(scene, glowTexture);

  const ridgeFar = createRidge({
    z: -660,
    width: 1900,
    peakMin: 22,
    peakMax: 88,
    color: 0x1b0a3d,
    lineColor: 0xff4fd8,
    lineOpacity: 0.55,
    seed: 7,
  });
  const ridgeNear = createRidge({
    z: -540,
    width: 1700,
    peakMin: 12,
    peakMax: 54,
    color: 0x0c0421,
    lineColor: 0x35f2ff,
    lineOpacity: 0.42,
    seed: 21,
  });
  scene.add(ridgeFar, ridgeNear);

  const ground = createGround(scene);
  const road = createRoad(scene);
  createRails(scene);
  const pylons = createPylons(scene);
  const props = createNeonProps(scene);

  let scroll = 0;

  return {
    sun,
    update(dt, scrollDelta, boost, time) {
      scroll += scrollDelta;
      road.material.uniforms.uScroll.value = scroll;
      road.material.uniforms.uTime.value = time;
      road.material.uniforms.uBoost.value = boost;
      ground.material.uniforms.uScroll.value = scroll;
      sun.material.uniforms.uTime.value = time;

      // Efek boost: halo matahari sedikit lebih terang.
      sun.halo.material.opacity = 0.4 + boost * 0.16 + Math.sin(time * 0.7) * 0.025;

      pylons.update(dt, scrollDelta);
      props.update(dt, scrollDelta);
    },
  };
}
