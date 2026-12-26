// ============================================================
// Terrain gurun: fungsi tinggi dune + material pasir.
// Pemain selalu melaju ke -Z; dune dibuat agar jalur tengah
// menurun (slope positif) supaya akselerasi konstan.
// ============================================================

import * as THREE from 'three';
import { clamp, fbm2, mulberry32, smoothstep } from './noise.js';

export { createSky } from './sky.js';

// Arah matahari: rendah di depan-kanan (sore), bayangan panjang.
export const SUN_DIR = new THREE.Vector3(0.5, 0.32, -0.8).normalize();
export const FOG_COLOR = 0xd4a878;

const CHUNK_LEN = 240;
const CHUNK_WIDTH = 620;
const SEG_X = 72;
const SEG_Z = 24;
const CHUNKS_AHEAD = 1100;
const CHUNKS_BEHIND = 220;

// ------------------------------------------------------------
// Bentuk dune
// ------------------------------------------------------------

// Garis tengah jalur turun — berkelok pelan mengikuti arah melaju (-Z).
export function courseX(z) {
  return Math.sin(z * 0.0018) * 46 + Math.sin(z * 0.0007 + 1.9) * 62;
}

export function terrainHeight(x, z) {
  const d = Math.abs(x - courseX(z));

  // Lereng utama: menurun ke -Z (slope ~0.5 di tengah jalur).
  const main = -z * 0.5;

  // Dune besar: silang melintang, puncak & lembah.
  const dune =
    (fbm2(x * 0.011 + 3.1, z * 0.008 - 2.4, 4, 31) - 0.5) * 22 +
    (fbm2(x * 0.032 - 7.7, z * 0.027 + 5.2, 3, 41) - 0.5) * 4.5;

  // Pinggir jalur naik (dinding lembah) biar pemain tetap di koridor.
  const wall = smoothstep(26, 150, d) * 40;

  // Tekstur kecil: riak pasir.
  const ripple = (fbm2(x * 0.11 - 1.2, z * 0.11 + 9.1, 2, 51) - 0.5) * 0.7;

  return main + dune + wall + ripple;
}

// ------------------------------------------------------------
// Material pasir (dilengkapi opencode: shader riak + sun glint)
// ------------------------------------------------------------

function srgb(hex) {
  return new THREE.Color(hex);
}

const PALETTE = {
  sand: srgb(0xe8c48a),
  sandMid: srgb(0xd4a86a),
  sandDark: srgb(0xa0785a),
  rockDark: srgb(0x6b3f2e),
  rockMid: srgb(0xb05c3c),
  rockLight: srgb(0xd08a5c),
};

// Warna per-vertex: pasir terang di puncak, gelap di lembah, batu di wall.
function sandColor(x, z, h, slope, out) {
  const patch = fbm2(x * 0.014 + 1.7, z * 0.014 - 3.4, 3, 5);
  const grain = fbm2(x * 0.06 - 4.2, z * 0.06 + 8.1, 2, 61);

  out.copy(PALETTE.sandMid).lerp(PALETTE.sand, patch);
  out.lerp(PALETTE.sandDark, grain * 0.35 + smoothstep(8, -4, h + z * 0.5) * 0.2);

  const rockMix = clamp(smoothstep(0.55, 1.0, slope) * 0.9, 0, 1);
  const rock = PALETTE.rockDark.clone().lerp(PALETTE.rockMid, grain);
  rock.lerp(PALETTE.rockLight, patch * 0.5);
  out.lerp(rock, rockMix);

  return out;
}

function buildChunkGeometry(centerZ) {
  const cols = SEG_X + 1;
  const rows = SEG_Z + 1;
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  const cellX = CHUNK_WIDTH / SEG_X;
  const cellZ = CHUNK_LEN / SEG_Z;

  for (let j = 0; j < rows; j++) {
    const z = centerZ - CHUNK_LEN / 2 + j * cellZ;
    for (let i = 0; i < cols; i++) {
      const x = -CHUNK_WIDTH / 2 + i * cellX;
      const idx = j * cols + i;
      const h = terrainHeight(x, z);
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = h;
      positions[idx * 3 + 2] = z;
    }
  }

  const color = new THREE.Color();
  for (let j = 0; j < rows; j++) {
    const z = centerZ - CHUNK_LEN / 2 + j * cellZ;
    for (let i = 0; i < cols; i++) {
      const x = -CHUNK_WIDTH / 2 + i * cellX;
      const idx = j * cols + i;
      const h = heights(idx);
      const hL = heights(j * cols + Math.max(0, i - 1));
      const hR = heights(j * cols + Math.min(cols - 1, i + 1));
      const hD = heights(Math.max(0, j - 1) * cols + i);
      const hU = heights(Math.min(rows - 1, j + 1) * cols + i);
      const slope = Math.hypot((hR - hL) / (2 * cellX), (hU - hD) / (2 * cellZ));
      sandColor(x, z, h, slope, color);
      colors[idx * 3] = color.r;
      colors[idx * 3 + 1] = color.g;
      colors[idx * 3 + 2] = color.b;
    }
  }

  function heights(idx) {
    return positions[idx * 3 + 1];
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

// ------------------------------------------------------------
// World: chunked terrain + batu prosedural
// ------------------------------------------------------------

export function createWorld(scene) {
  const sandUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    uSunColor: { value: new THREE.Color(0xffdfb0) },
  };

  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.97,
    metalness: 0,
    flatShading: true,
  });

  // Shader pasir: riak angin beranimasi + sun glint di slope landai.
  terrainMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sandUniforms.uTime;
    shader.uniforms.uSunDir = sandUniforms.uSunDir;
    shader.uniforms.uSunColor = sandUniforms.uSunColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGrWorld;
        varying vec3 vGrWorldN;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGrWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vGrWorldN = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vGrWorld;
        varying vec3 vGrWorldN;`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        vec2 grWp = vGrWorld.xz;
        float grGentle = smoothstep(0.62, 0.88, normalize(vGrWorldN).y);
        vec2 grWind = normalize(vec2(0.82, -0.57));
        vec2 grSide = vec2(-grWind.y, grWind.x);
        float grA1 = dot(grWp, grWind) * 1.5 + uTime * 1.7;
        vec2 grK2 = grSide * 0.9 + grWind * 0.55;
        float grA2 = dot(grWp, grK2) * 1.05 - uTime * 1.15;
        vec2 grSlope = grWind * (cos(grA1) * 0.085) + grK2 * (cos(grA2) * 0.055);
        vec3 grPertW = vec3(-grSlope.x, 0.0, -grSlope.y) * (0.35 + 0.65 * grGentle);
        normal = normalize(normal + (viewMatrix * vec4(grPertW, 0.0)).xyz);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 grViewDir = normalize(cameraPosition - vGrWorld);
        vec3 grNw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        vec3 grSunDir = normalize(uSunDir);
        float grGlint = pow(max(dot(reflect(-grViewDir, grNw), grSunDir), 0.0), 60.0);
        outgoingLight += uSunColor * grGlint * 0.6 * grGentle;
        #include <opaque_fragment>`,
      );
  };
  terrainMaterial.customProgramCacheKey = () => 'gurun-sand-v1';

  // Batu: icosahedron low-poly, palet merah erosion.
  const rockGeo = new THREE.IcosahedronGeometry(1.8, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0,
    flatShading: true,
  });
  const rockPalette = [srgb(0x6b3f2e), srgb(0xb05c3c), srgb(0xd08a5c)];

  const chunkRoot = new THREE.Group();
  scene.add(chunkRoot);
  const chunks = new Map();
  const disposables = [
    () => terrainMaterial.dispose(),
    () => rockGeo.dispose(),
    () => rockMaterial.dispose(),
  ];

  function createChunk(k) {
    const centerZ = k * CHUNK_LEN;
    const group = new THREE.Group();

    const terrainGeo = buildChunkGeometry(centerZ);
    const terrain = new THREE.Mesh(terrainGeo, terrainMaterial);
    terrain.frustumCulled = false;
    group.add(terrain);

    const chunkDisposables = [() => terrainGeo.dispose()];

    // Batu prosedural: koridor tengah lebih kosong, pinggir lebih padat.
    const rnd = mulberry32(k * 72831 + 411);
    const rockTransforms = [];
    for (let i = 0; i < 26; i++) {
      const x = (rnd() - 0.5) * (CHUNK_WIDTH - 80);
      const z = centerZ + (rnd() - 0.5) * CHUNK_LEN;
      const d = Math.abs(x - courseX(z));
      if (d < 14) continue; // jalur tengah aman
      if (rnd() < 0.35 && d < 55) continue; // pinggir dekat juga jarang
      rockTransforms.push({
        x,
        y: terrainHeight(x, z) + 0.3,
        z,
        sx: 0.6 + rnd() * 2.4,
        sy: 0.5 + rnd() * 2.0,
        sz: 0.6 + rnd() * 2.4,
        rot: rnd() * Math.PI * 2,
        color: rockPalette[Math.floor(rnd() * rockPalette.length)],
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
        e.set(r.rot * 0.25, r.rot, r.rot * 0.15);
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
      chunkDisposables.push(() => rocks.dispose());
    }

    group.userData.disposables = chunkDisposables;
    chunkRoot.add(group);
    chunks.set(k, group);
  }

  function disposeChunk(k, chunk) {
    chunkRoot.remove(chunk);
    for (const dispose of chunk.userData.disposables) dispose();
    chunks.delete(k);
  }

  function updateChunks(player, maxNew = 1) {
    const z = player.z;
    const kMin = Math.floor((z - CHUNKS_AHEAD) / CHUNK_LEN);
    const kMax = Math.ceil((z + CHUNKS_BEHIND) / CHUNK_LEN);

    for (const [k, chunk] of chunks) {
      const c = k * CHUNK_LEN;
      if (c > z + CHUNKS_BEHIND + CHUNK_LEN * 1.5 || c < z - CHUNKS_AHEAD - CHUNK_LEN * 1.5) {
        disposeChunk(k, chunk);
      }
    }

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
    let guard = 0;
    while (updateChunks({ z }, 4) > 0 && guard < 20) guard++;
  }

  updateChunks({ z: 0 }, 8);

  function update(dt, time) {
    sandUniforms.uTime.value = time;
  }

  return {
    updateChunks,
    update,
    prime,
    dispose() {
      for (const dispose of disposables) dispose();
      for (const [k, chunk] of [...chunks]) disposeChunk(k, chunk);
    },
  };
}
