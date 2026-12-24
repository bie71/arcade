import * as THREE from 'three';
import { clamp, fbm2, mulberry32, smoothstep } from './noise.js';

// Arah matahari: di depan-kanan pemain supaya cahaya samping membentuk lembah.
export const SUN_DIR = new THREE.Vector3(0.46, 0.4, -0.79).normalize();
export const FOG_COLOR = 0xd2e4e4;

const CHUNK_LEN = 240;
const CHUNK_WIDTH = 980;
const SEG_X = 88;
const SEG_Z = 20;
const CHUNKS_AHEAD = 1250;
const CHUNKS_BEHIND = 260;

// ------------------------------------------------------------
// Bentuk lembah
// ------------------------------------------------------------

// Garis tengah sungai — berkelok pelan mengikuti arah terbang (-Z).
export function riverX(z) {
  return (
    Math.sin(z * 0.0015) * 72 +
    Math.sin(z * 0.00062 + 1.4) * 105 +
    Math.sin(z * 0.0033 + 0.7) * 18 -
    115.1
  );
}

export function terrainHeight(x, z) {
  const d = Math.abs(x - riverX(z));
  const wander = (fbm2(z * 0.0045 + 3.1, 11.7, 3, 21) - 0.5) * 44;
  const dd = Math.max(0, d + wander);

  const channel = -3.6 * (1 - smoothstep(0, 27, d));
  const shoulder = smoothstep(24, 240, dd) * 82;
  const mount = smoothstep(180, 500, dd) * 105;

  const ridgeAmp = 2.2 + smoothstep(18, 190, dd) * 27;
  const ridge = (fbm2(x * 0.0075 + 5, z * 0.0075 - 2, 4, 31) - 0.46) * ridgeAmp;

  const detail =
    (fbm2(x * 0.03 - 9, z * 0.03 + 4, 3, 41) - 0.5) *
    (0.5 + smoothstep(18, 200, dd) * 5.5);

  const floor = (fbm2(x * 0.02 + 3, z * 0.02 - 8, 2, 51) - 0.5) * 1.6 * (1 - smoothstep(18, 60, d));

  return 1.3 + channel + shoulder + mount + ridge + detail + floor;
}

// ------------------------------------------------------------
// Material bersama
// ------------------------------------------------------------
function srgb(hex) {
  return new THREE.Color(hex);
}

const PALETTE = {
  grassDark: srgb(0x3b7d39),
  grassMid: srgb(0x5da444),
  grassLight: srgb(0x92c957),
  sand: srgb(0xd8c28a),
  sandDark: srgb(0xb89d6c),
  rockDark: srgb(0x5d554d),
  rockMid: srgb(0x857a6c),
  rockLight: srgb(0xa79b88),
  snow: srgb(0xeef4f5),
  riverbed: srgb(0x46635a),
};

// ------------------------------------------------------------
// Langit
// ------------------------------------------------------------
function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: srgb(0x2c6fc4) },
      uMid: { value: srgb(0x79b9e8) },
      uHorizon: { value: srgb(0xffe2b6) },
      uSunDir: { value: SUN_DIR.clone() },
      uSunColor: { value: srgb(0xffe7b0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vDir = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vDir;

      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;

        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uZenith, smoothstep(0.16, 0.78, h));

        // Pita hangat tipis di dekat horizon
        float band = exp(-abs(h) * 14.0);
        col = mix(col, uHorizon, band * 0.35);

        float sd = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 160.0) * 1.1 + pow(sd, 10.0) * 0.22);
        float disc = smoothstep(0.99945, 0.9998, sd);
        col = mix(col, vec3(1.0, 0.95, 0.82) * 1.5, disc);

        // Di bawah horizon menyatu dengan kabut lembah
        col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.16, h));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 18), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// ------------------------------------------------------------
// Sungai
// ------------------------------------------------------------
function createRiverMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: srgb(0x1d6a7c) },
      uShallow: { value: srgb(0x86d2d6) },
      uSky: { value: srgb(0xbfe8ff) },
      uSun: { value: srgb(0xfff0cf) },
      uFog: { value: srgb(FOG_COLOR) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      uniform vec3 uSun;
      uniform vec3 uFog;
      varying vec2 vUv;
      varying vec3 vWorld;

      void main() {
        float flow = sin(vUv.y * 150.0 + uTime * 2.1 + vUv.x * 7.0) * 0.5 + 0.5;
        float ripple = sin(vUv.y * 390.0 - uTime * 3.0 + sin(vUv.x * 13.0 + uTime * 0.4) * 2.2) * 0.5 + 0.5;
        float streak = smoothstep(0.68, 1.0, flow * 0.62 + ripple * 0.48);

        vec3 col = mix(uDeep, uShallow, 0.25 + flow * 0.5);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.0);
        col = mix(col, uSky, 0.14 + fresnel * 0.5);
        col += uSun * streak * 0.45;

        float dist = length(cameraPosition - vWorld);
        col = mix(col, uFog, smoothstep(240.0, 1000.0, dist));

        gl_FragColor = vec4(col, 0.95);
      }
    `,
  });
}

// ------------------------------------------------------------
// Awan, burung, pohon & batu
// ------------------------------------------------------------
function makeCloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  const puffs = [
    [86, 92, 52],
    [124, 74, 60],
    [166, 90, 48],
    [118, 102, 56],
    [62, 104, 34],
    [192, 104, 34],
    [144, 58, 34],
  ];
  for (const [x, y, r] of puffs) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255, 252, 244, 0.95)');
    g.addColorStop(0.55, 'rgba(255, 250, 240, 0.55)');
    g.addColorStop(1, 'rgba(255, 248, 236, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBirds(scene) {
  const COUNT = 14;
  const positions = new Float32Array(COUNT * 4 * 3); // 2 segmen (4 titik) per burung
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0x2a3542,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  scene.add(lines);

  const rnd = mulberry32(7719);
  const birds = Array.from({ length: COUNT }, () => ({
    baseX: (rnd() - 0.5) * 240,
    baseZ: -30 - rnd() * 560,
    baseY: 46 + rnd() * 58,
    radius: 14 + rnd() * 32,
    angle: rnd() * Math.PI * 2,
    speed: 0.18 + rnd() * 0.22,
    dir: rnd() > 0.5 ? 1 : -1,
    span: 1.5 + rnd() * 0.9,
    flapSpeed: 4.2 + rnd() * 2.6,
    phase: rnd() * Math.PI * 2,
  }));
  const anchored = false;

  function placeAt(z) {
    for (const b of birds) {
      b.baseX = riverX(z) + (rnd() - 0.5) * 260;
      b.baseZ = z - 30 - rnd() * 560;
    }
  }

  function update(dt, time, glider) {
    for (let i = 0; i < COUNT; i++) {
      const b = birds[i];
      if (b.baseZ > glider.z + 50) {
        b.baseZ -= 610;
        b.baseX = riverX(b.baseZ) + (rnd() - 0.5) * 260;
      } else if (b.baseZ < glider.z - 700) {
        b.baseZ += 610;
        b.baseX = riverX(b.baseZ) + (rnd() - 0.5) * 260;
      }
      b.angle += b.speed * b.dir * dt;
      const cx = b.baseX + Math.cos(b.angle) * b.radius;
      const cz = b.baseZ + Math.sin(b.angle) * b.radius * 0.6;
      const cy = b.baseY + Math.sin(b.angle * 1.7) * 3.5;
      const flap = Math.sin(time * b.flapSpeed + b.phase) * 0.42;
      const o = i * 12;
      // titik tengah
      positions[o] = cx;
      positions[o + 1] = cy;
      positions[o + 2] = cz;
      // sayap kiri
      positions[o + 3] = cx - b.span;
      positions[o + 4] = cy + flap * b.span;
      positions[o + 5] = cz + b.span * 0.28;
      // titik tengah lagi
      positions[o + 6] = cx;
      positions[o + 7] = cy;
      positions[o + 8] = cz;
      // sayap kanan
      positions[o + 9] = cx + b.span;
      positions[o + 10] = cy + flap * b.span;
      positions[o + 11] = cz + b.span * 0.28;
    }
    geometry.attributes.position.needsUpdate = true;
  }

  return { update, placeAt, anchored };
}

// ------------------------------------------------------------
// Dunia
// ------------------------------------------------------------
export function createWorld(scene) {
  const sky = createSky();
  scene.add(sky);

  const riverMaterial = createRiverMaterial();

  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
  });

  const treeGeo = new THREE.ConeGeometry(2.1, 7.6, 6, 1);
  treeGeo.translate(0, 3.8, 0);
  const treeMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
  });
  const treePalette = [srgb(0x2f6b3c), srgb(0x3c7d3f), srgb(0x4f9045), srgb(0x69a14c)];

  const rockGeo = new THREE.IcosahedronGeometry(1.7, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  });
  const rockPalette = [srgb(0x6f675e), srgb(0x857b6d), srgb(0x9a8f7f)];

  // ---- Awan ----
  const cloudTexture = makeCloudTexture();
  const cloudMaterial = new THREE.SpriteMaterial({
    map: cloudTexture,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    color: 0xfff7e8,
  });
  const cloudSpan = 1150;
  const clouds = [];
  {
    const rnd = mulberry32(4242);
    for (let i = 0; i < 12; i++) {
      const group = new THREE.Group();
      const puffs = 2 + Math.floor(rnd() * 2);
      const baseScale = 85 + rnd() * 105;
      for (let p = 0; p < puffs; p++) {
        const sprite = new THREE.Sprite(cloudMaterial);
        const s = baseScale * (0.62 + rnd() * 0.5);
        sprite.scale.set(s, s * 0.62, 1);
        sprite.position.set((puffs === 1 ? 0 : (p - (puffs - 1) / 2) * s * 0.48), (rnd() - 0.5) * 10, (rnd() - 0.5) * 16);
        group.add(sprite);
      }
      group.userData = {
        drift: 1.5 + rnd() * 2.2,
        baseX: (rnd() - 0.5) * 760,
        y: 105 + rnd() * 105,
      };
      group.position.set(group.userData.baseX, group.userData.y, -rnd() * cloudSpan);
      scene.add(group);
      clouds.push(group);
    }
  }

  const birds = createBirds(scene);

  // ---- Chunk terrain ----
  const chunkRoot = new THREE.Group();
  scene.add(chunkRoot);
  const chunks = new Map();

  function buildTerrainGeometry(centerZ) {
    const cols = SEG_X + 1;
    const rows = SEG_Z + 1;
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const heights = new Float32Array(count);
    const halfW = CHUNK_WIDTH / 2;
    const z0 = centerZ - CHUNK_LEN / 2;
    const cellX = CHUNK_WIDTH / SEG_X;
    const cellZ = CHUNK_LEN / SEG_Z;

    for (let j = 0; j < rows; j++) {
      const z = z0 + j * cellZ;
      for (let i = 0; i < cols; i++) {
        const x = -halfW + i * cellX;
        const idx = j * cols + i;
        const h = terrainHeight(x, z);
        heights[idx] = h;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = h;
        positions[idx * 3 + 2] = z;
      }
    }

    const tmp = new THREE.Color();
    const color = new THREE.Color();

    for (let j = 0; j < rows; j++) {
      const z = z0 + j * cellZ;
      for (let i = 0; i < cols; i++) {
        const x = -halfW + i * cellX;
        const idx = j * cols + i;
        const h = heights[idx];
        const hL = heights[j * cols + Math.max(0, i - 1)];
        const hR = heights[j * cols + Math.min(cols - 1, i + 1)];
        const hD = heights[Math.max(0, j - 1) * cols + i];
        const hU = heights[Math.min(rows - 1, j + 1) * cols + i];
        const slope = Math.hypot((hR - hL) / (2 * cellX), (hU - hD) / (2 * cellZ));
        const d = Math.abs(x - riverX(z));

        const patch = fbm2(x * 0.012 + 1.7, z * 0.012 - 3.4, 3, 5);
        const grain = fbm2(x * 0.05 - 4.2, z * 0.05 + 8.1, 2, 61);

        if (h < 0.6) {
          color.copy(PALETTE.riverbed).lerp(PALETTE.sandDark, clamp(h / 3 + 0.2, 0, 1));
        } else if (h < 2.8 && d < 38) {
          const t = smoothstep(0.8, 2.8, h);
          color.copy(PALETTE.sand).lerp(PALETTE.sandDark, grain * 0.45 + (1 - t) * 0.2);
        } else {
          color.copy(PALETTE.grassDark).lerp(PALETTE.grassMid, patch);
          color.lerp(PALETTE.grassLight, clamp(grain * 0.55 + smoothstep(4, 34, h) * 0.3, 0, 1));

          const rockMix = clamp(
            smoothstep(0.5, 0.95, slope) + smoothstep(56, 90, h) * 0.9,
            0,
            1,
          );
          tmp.copy(PALETTE.rockDark).lerp(PALETTE.rockMid, grain);
          tmp.lerp(PALETTE.rockLight, patch * 0.55);
          color.lerp(tmp, rockMix);

          const snowMix = smoothstep(132, 162, h) * (1 - smoothstep(0.95, 1.5, slope));
          color.lerp(PALETTE.snow, snowMix);
        }

        colors[idx * 3] = color.r;
        colors[idx * 3 + 1] = color.g;
        colors[idx * 3 + 2] = color.b;
      }
    }

    const indices = new Uint32Array(SEG_X * SEG_Z * 6);
    let p = 0;
    for (let j = 0; j < SEG_Z; j++) {
      for (let i = 0; i < SEG_X; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices[p++] = a;
        indices[p++] = c;
        indices[p++] = b;
        indices[p++] = b;
        indices[p++] = c;
        indices[p++] = d;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  function buildRiverGeometry(centerZ) {
    const steps = SEG_Z;
    const z0 = centerZ - CHUNK_LEN / 2;
    const cellZ = CHUNK_LEN / steps;
    const positions = new Float32Array((steps + 1) * 2 * 3);
    const uvs = new Float32Array((steps + 1) * 2 * 2);
    const indices = [];

    for (let j = 0; j <= steps; j++) {
      const z = z0 + j * cellZ;
      const cx = riverX(z);
      const halfW = 10.6 + Math.sin(z * 0.043) * 1.3;
      const k = j * 2;
      positions[k * 3] = cx - halfW;
      positions[k * 3 + 1] = 0.26;
      positions[k * 3 + 2] = z;
      positions[(k + 1) * 3] = cx + halfW;
      positions[(k + 1) * 3 + 1] = 0.26;
      positions[(k + 1) * 3 + 2] = z;
      uvs[k * 2] = 0;
      uvs[k * 2 + 1] = z * 0.035;
      uvs[(k + 1) * 2] = 1;
      uvs[(k + 1) * 2 + 1] = z * 0.035;
      if (j < steps) {
        const a = k;
        const b = k + 1;
        const c = k + 2;
        const d = k + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  function createChunk(k) {
    const centerZ = k * CHUNK_LEN;
    const group = new THREE.Group();
    group.userData.centerZ = centerZ;

    const terrainGeo = buildTerrainGeometry(centerZ);
    const terrain = new THREE.Mesh(terrainGeo, terrainMaterial);
    group.add(terrain);

    const riverGeo = buildRiverGeometry(centerZ);
    const river = new THREE.Mesh(riverGeo, riverMaterial);
    river.renderOrder = 1;
    group.add(river);

    const disposables = [() => terrainGeo.dispose(), () => riverGeo.dispose()];

    // ---- Pohon ----
    const rndTrees = mulberry32(k * 928371 + 1337);
    const treeTransforms = [];
    for (let i = 0; i < 72; i++) {
      const x = (rndTrees() - 0.5) * (CHUNK_WIDTH - 60);
      const z = centerZ + (rndTrees() - 0.5) * CHUNK_LEN;
      const d = Math.abs(x - riverX(z));
      if (d < 27) continue;
      const h = terrainHeight(x, z);
      if (h < 1.5 || h > 86) continue;
      const hx = terrainHeight(x + 2.4, z) - terrainHeight(x - 2.4, z);
      const hz = terrainHeight(x, z + 2.4) - terrainHeight(x, z - 2.4);
      const slope = Math.hypot(hx, hz) / 4.8;
      if (slope > 0.8) continue;
      const scale = 0.75 + rndTrees() * 0.95;
      treeTransforms.push({
        x,
        y: h - 0.35,
        z,
        scale,
        rot: rndTrees() * Math.PI * 2,
        squash: 0.8 + rndTrees() * 0.4,
        color: treePalette[Math.floor(rndTrees() * treePalette.length)],
        shade: 0.82 + rndTrees() * 0.32,
      });
    }
    if (treeTransforms.length) {
      const trees = new THREE.InstancedMesh(treeGeo, treeMaterial, treeTransforms.length);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const pos = new THREE.Vector3();
      const scl = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      const col = new THREE.Color();
      for (let i = 0; i < treeTransforms.length; i++) {
        const t = treeTransforms[i];
        pos.set(t.x, t.y, t.z);
        q.setFromAxisAngle(up, t.rot);
        scl.set(t.scale * t.squash, t.scale, t.scale * t.squash);
        m.compose(pos, q, scl);
        trees.setMatrixAt(i, m);
        col.copy(t.color).multiplyScalar(t.shade);
        trees.setColorAt(i, col);
      }
      trees.instanceMatrix.needsUpdate = true;
      if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
      trees.frustumCulled = false;
      group.add(trees);
      disposables.push(() => trees.dispose());
    }

    // ---- Batu ----
    const rndRocks = mulberry32(k * 517291 + 77);
    const rockTransforms = [];
    for (let i = 0; i < 16; i++) {
      const x = (rndRocks() - 0.5) * (CHUNK_WIDTH - 120);
      const z = centerZ + (rndRocks() - 0.5) * CHUNK_LEN;
      const d = Math.abs(x - riverX(z));
      if (d < 9 || d > 130) continue;
      const h = terrainHeight(x, z);
      if (h < 0.4 || h > 50) continue;
      rockTransforms.push({
        x,
        y: h + 0.2,
        z,
        sx: 0.5 + rndRocks() * 1.5,
        sy: 0.45 + rndRocks() * 1.1,
        sz: 0.5 + rndRocks() * 1.5,
        rot: rndRocks() * Math.PI * 2,
        color: rockPalette[Math.floor(rndRocks() * rockPalette.length)],
      });
    }
    if (rockTransforms.length) {
      const rocks = new THREE.InstancedMesh(rockGeo, rockMaterial, rockTransforms.length);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const pos = new THREE.Vector3();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();
      for (let i = 0; i < rockTransforms.length; i++) {
        const r = rockTransforms[i];
        e.set(r.rot * 0.3, r.rot, r.rot * 0.17);
        q.setFromEuler(e);
        pos.set(r.x, r.y, r.z);
        scl.set(r.sx, r.sy, r.sz);
        m.compose(pos, q, scl);
        rocks.setMatrixAt(i, m);
        col.copy(r.color);
        rocks.setColorAt(i, col);
      }
      rocks.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
      rocks.frustumCulled = false;
      group.add(rocks);
      disposables.push(() => rocks.dispose());
    }

    group.userData.disposables = disposables;
    chunkRoot.add(group);
    chunks.set(k, group);
  }

  function disposeChunk(k, chunk) {
    chunkRoot.remove(chunk);
    for (const dispose of chunk.userData.disposables) dispose();
    chunks.delete(k);
  }

  function updateChunks(glider, maxNew = 1) {
    const z = glider.z;
    const kMin = Math.floor((z - CHUNKS_AHEAD) / CHUNK_LEN);
    const kMax = Math.ceil((z + CHUNKS_BEHIND) / CHUNK_LEN);

    // Hapus chunk yang sudah jauh di belakang atau terlalu jauh di depan.
    for (const [k, chunk] of chunks) {
      const c = k * CHUNK_LEN;
      if (c > z + CHUNKS_BEHIND + CHUNK_LEN * 1.5 || c < z - CHUNKS_AHEAD - CHUNK_LEN * 1.5) {
        disposeChunk(k, chunk);
      }
    }

    // Buat chunk yang dibutuhkan, mulai dari yang terdekat.
    let created = 0;
    const needed = [];
    for (let k = kMin; k <= kMax; k++) {
      if (!chunks.has(k)) needed.push(k);
    }
    needed.sort((a, b) => Math.abs(a * CHUNK_LEN - z) - Math.abs(b * CHUNK_LEN - z));
    for (const k of needed) {
      if (created >= maxNew) break;
      createChunk(k);
      created++;
    }
    return created;
  }

  function prime(z) {
    // Bangun semua chunk awal sekaligus.
    let guard = 0;
    while (updateChunks({ z }, 4) > 0 && guard < 20) guard++;
  }

  function update(dt, time, glider, camera) {
    sky.position.copy(camera.position);
    riverMaterial.uniforms.uTime.value = time;

    // Awan: melayang pelan dan berputar kembali ke depan saat terlewati.
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.drift * dt;
      if (cloud.position.x > 560) cloud.position.x -= 1120;
      if (cloud.position.z > glider.z + 170) {
        cloud.position.z -= cloudSpan;
        cloud.position.x = (rndCloudX(cloud) - 0.5) * 760;
      } else if (cloud.position.z < glider.z - cloudSpan - 120) {
        cloud.position.z += cloudSpan;
      }
    }

    birds.update(dt, time, glider);
    updateChunks(glider, 1);
  }

  updateChunks({ z: 0 }, 8);
  birds.placeAt(-240);

  return {
    sky,
    update,
    prime,
    updateChunks,
    clouds,
    riverMaterial,
  };
}

function rndCloudX(cloud) {
  // Posisi x pseudo-acak deterministik dari posisi y & drift awan.
  const v = Math.sin(cloud.userData.y * 12.9898 + cloud.userData.drift * 78.233) * 43758.5453;
  return v - Math.floor(v);
}
