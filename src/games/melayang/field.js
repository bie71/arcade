import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from './noise.js';
import { riverX, terrainHeight } from './world.js';

export const RING_RADIUS = 5.4;
const RING_AHEAD = 1050;
const RING_BEHIND = 70;
const THERMAL_AHEAD = 820;
const THERMAL_BEHIND = 90;
const WATER_Y = 0.26;

// ------------------------------------------------------------
// Tekstur bulat lembut untuk partikel
// ------------------------------------------------------------
function makeDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ------------------------------------------------------------
// Kolom arus naik (thermal)
// ------------------------------------------------------------
function createThermalMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color(0xdff7ff) },
      uWarm: { value: new THREE.Color(0xfff1cf) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewW;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewW = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTint;
      uniform vec3 uWarm;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewW;

      void main() {
        float ang = vUv.x * 6.2831853;
        float swirl = ang + vUv.y * 5.5 - uTime * 0.55;
        float streak = sin(swirl * 7.0) * 0.5 + 0.5;
        streak = smoothstep(0.66, 1.0, streak);
        float rise = sin(vUv.y * 26.0 - uTime * 2.6 + sin(ang * 2.0 + uTime * 0.2) * 1.2) * 0.5 + 0.5;
        rise = smoothstep(0.35, 1.0, rise);

        float fadeY = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
        float rim = 1.0 - abs(dot(normalize(vNormalW), normalize(vViewW)));
        rim = smoothstep(0.12, 0.88, rim);

        float a = (streak * 0.42 + rise * streak * 0.5 + 0.06) * fadeY * (0.18 + rim * 0.82);
        vec3 col = mix(uTint, uWarm, rise * 0.55);
        gl_FragColor = vec4(col, a * 0.62);
      }
    `,
  });
}

// ------------------------------------------------------------
// Ladang ring & thermal
// ------------------------------------------------------------
export function createField(scene) {
  const root = new THREE.Group();
  root.name = 'field';
  scene.add(root);

  const dotTexture = makeDotTexture();

  // ---- Geometri & material ring (dipakai bersama) ----
  const ringGeo = new THREE.TorusGeometry(RING_RADIUS, 0.34, 10, 56);
  const innerGeo = new THREE.TorusGeometry(RING_RADIUS - 0.62, 0.075, 8, 48);
  const beadGeo = new THREE.SphereGeometry(0.24, 10, 8);
  const outerMat = new THREE.MeshStandardMaterial({
    color: 0xff7d4f,
    emissive: 0xff4f1f,
    emissiveIntensity: 1.25,
    roughness: 0.32,
    metalness: 0.25,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: 0xffe8b8,
    emissive: 0xffc46b,
    emissiveIntensity: 1.05,
    roughness: 0.4,
    metalness: 0.1,
  });
  const beadMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d6,
    emissive: 0xffd58a,
    emissiveIntensity: 1.7,
    roughness: 0.3,
  });
  const beadAngles = [0.2, Math.PI * 0.5 + 0.2, Math.PI + 0.2, Math.PI * 1.5 + 0.2];

  const rings = [];
  const thermals = [];
  let nextRingIndex = 0;
  let ringCursorZ = -130;
  let nextThermalIndex = 0;
  let thermalCursorZ = -90;

  // ---- Ring ----
  function buildRing(index) {
    // Jarak dan posisi deterministik per indeks.
    const rnd = mulberry32(index * 7919 + 31337);
    const gap = 92 + rnd() * 34;
    ringCursorZ -= gap;
    const z = ringCursorZ;

    const r2 = mulberry32(index * 104729 + 7);
    const side = Math.sin(index * 1.9 + 1.1) * 19 + (r2() - 0.5) * 14;
    const x = riverX(z) + side;
    const ground = Math.max(terrainHeight(x, z), WATER_Y);
    const base = 24 + Math.sin(index * 0.62) * 6.5 + Math.sin(index * 1.41 + 0.7) * 4.5 + (r2() - 0.5) * 3;
    const y = Math.max(base, ground + 13);

    const group = new THREE.Group();
    group.position.set(x, y, z);
    // Sedikit condong mengikuti lekukan lembah supaya terasa alami.
    group.rotation.y = Math.atan2(riverX(z - 12) - riverX(z + 12), 24) * 0.6;

    const outer = new THREE.Mesh(ringGeo, outerMat);
    group.add(outer);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    group.add(inner);
    for (const a of beadAngles) {
      const bead = new THREE.Mesh(beadGeo, beadMat);
      bead.position.set(
        Math.cos(a) * RING_RADIUS,
        Math.sin(a) * RING_RADIUS,
        Math.sin(index + a) * 0.2,
      );
      group.add(bead);
    }

    root.add(group);
    return { index, x, y, z, group, state: 'idle', pulse: 0 };
  }

  function ensureRings(gliderZ) {
    while (ringCursorZ > gliderZ - RING_AHEAD) {
      rings.push(buildRing(nextRingIndex++));
    }
    // Buang ring yang sudah jauh di belakang.
    for (let i = rings.length - 1; i >= 0; i--) {
      if (rings[i].z > gliderZ + RING_BEHIND) {
        root.remove(rings[i].group);
        rings.splice(i, 1);
      }
    }
  }

  // ---- Thermal ----
  function buildThermal(index) {
    const rnd = mulberry32(index * 4271 + 909);
    thermalCursorZ -= 138 + rnd() * 44;
    const z = thermalCursorZ;
    const x = riverX(z) + Math.sin(index * 2.17 + 0.4) * 19 + (rnd() - 0.5) * 12;
    const ground = Math.max(terrainHeight(x, z), WATER_Y);

    const group = new THREE.Group();
    const height = 96;
    group.position.set(x, ground - 2, z);

    const mat = createThermalMaterial();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(15, 11.5, height, 30, 1, true), mat);
    tube.position.y = height / 2;
    tube.renderOrder = 3;
    group.add(tube);

    // Partikel embun yang berputar naik.
    const COUNT = 26;
    const pos = new Float32Array(COUNT * 3);
    const seeds = [];
    for (let i = 0; i < COUNT; i++) {
      seeds.push({
        angle: rnd() * Math.PI * 2,
        radius: 2.5 + rnd() * 9.5,
        speed: 5.5 + rnd() * 5.5,
        offset: rnd() * height,
        swirl: 0.35 + rnd() * 0.5,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({
      map: dotTexture,
      size: 0.95,
      color: 0xeafcff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, pMat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    group.add(points);

    root.add(group);
    return { index, x, y: ground, z, height, group, tube, mat, points, seeds, geo, pos, pMat };
  }

  function ensureThermals(gliderZ) {
    while (thermalCursorZ > gliderZ - THERMAL_AHEAD) {
      thermals.push(buildThermal(nextThermalIndex++));
    }
    for (let i = thermals.length - 1; i >= 0; i--) {
      const t = thermals[i];
      if (t.z > gliderZ + THERMAL_BEHIND) {
        root.remove(t.group);
        t.tube.geometry.dispose();
        t.mat.dispose();
        t.geo.dispose();
        t.pMat.dispose();
        thermals.splice(i, 1);
      }
    }
  }

  // ---- Percikan saat ring ditembus ----
  const bursts = [];
  for (let b = 0; b < 3; b++) {
    const COUNT = 26;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(COUNT * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: dotTexture,
      size: 1.15,
      color: 0xffd59a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.visible = false;
    points.frustumCulled = false;
    root.add(points);
    bursts.push({
      points,
      geo,
      mat,
      pos,
      vel: new Float32Array(COUNT * 3),
      life: 0,
      max: 0.62,
    });
  }

  function spawnBurst(x, y, z, gold = false) {
    let burst = bursts.find((b) => b.life <= 0) || bursts[0];
    for (let i = 0; i < burst.pos.length / 3; i++) {
      const a = (i / (burst.pos.length / 3)) * Math.PI * 2 + Math.random() * 0.4;
      const r = RING_RADIUS * (0.85 + Math.random() * 0.2);
      burst.pos[i * 3] = x + Math.cos(a) * r;
      burst.pos[i * 3 + 1] = y + Math.sin(a) * r;
      burst.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
      const kick = 5 + Math.random() * 8;
      burst.vel[i * 3] = Math.cos(a) * kick;
      burst.vel[i * 3 + 1] = Math.sin(a) * kick + 1.5;
      burst.vel[i * 3 + 2] = (Math.random() - 0.5) * 6 - 2;
    }
    burst.geo.attributes.position.needsUpdate = true;
    burst.life = burst.max;
    burst.points.visible = true;
    burst.mat.opacity = 1;
    burst.mat.color.setHex(gold ? 0xffe6a3 : 0xffbe8a);
  }

  // ---- Cek lintasan pesawat melewati bidang ring ----
  function checkCrossings(prev, cur) {
    const events = [];
    for (const ring of rings) {
      if (ring.state !== 'idle') continue;
      if (ring.z >= prev.z - 0.001) continue;
      if (ring.z < cur.z) continue;

      const span = Math.max(1e-5, prev.z - cur.z);
      const t = (prev.z - ring.z) / span;
      const px = prev.x + (cur.x - prev.x) * t;
      const py = prev.y + (cur.y - prev.y) * t;
      // Kemiringan ring kecil; uji bidang XY dianggap cukup.
      const radial = Math.hypot(px - ring.x, py - ring.y);

      if (radial <= RING_RADIUS - 0.2) {
        ring.state = 'hit';
        ring.pulse = 0.0001;
        const perfect = radial <= RING_RADIUS * 0.42;
        spawnBurst(ring.x, ring.y, ring.z, perfect);
        events.push({ type: 'hit', ring, radial, perfect });
      } else {
        ring.state = 'miss';
        events.push({ type: 'miss', ring, radial });
      }
    }
    return events;
  }

  // ---- Angkat dari arus naik ----
  function thermalAt(x, y, z) {
    let lift = 0;
    let inside = 0;
    for (const t of thermals) {
      const dz = z - t.z;
      if (Math.abs(dz) > 22) continue;
      const dx = x - t.x;
      const d = Math.hypot(dx, dz);
      if (d > 16) continue;
      const vertical = smoothstep(0, 12, y - t.y) * (1 - smoothstep(74, 96, y - t.y));
      const core = 1 - smoothstep(5.5, 16, d);
      const l = core * vertical;
      lift += l;
      if (l > inside) inside = l;
    }
    return { lift, inside };
  }

  // ---- Ring target terdekat di depan ----
  function nextRing(z) {
    for (const ring of rings) {
      if (ring.state === 'idle' && ring.z < z - 2) return ring;
    }
    return null;
  }

  function reset() {
    for (const ring of rings) root.remove(ring.group);
    rings.length = 0;
    nextRingIndex = 0;
    ringCursorZ = -130;

    for (const t of thermals) {
      root.remove(t.group);
      t.tube.geometry.dispose();
      t.mat.dispose();
      t.geo.dispose();
      t.pMat.dispose();
    }
    thermals.length = 0;
    nextThermalIndex = 0;
    thermalCursorZ = -90;

    for (const b of bursts) {
      b.life = 0;
      b.points.visible = false;
      b.mat.opacity = 0;
    }
  }

  function update(dt, time, glider) {
    ensureRings(glider.z);
    ensureThermals(glider.z);

    // Animasi ring yang baru ditembus.
    for (const ring of rings) {
      if (ring.state !== 'hit') continue;
      ring.pulse += dt * 1.9;
      const p = clamp(ring.pulse, 0, 1);
      const ease = 1 - Math.pow(1 - p, 2);
      ring.group.scale.setScalar(1 + ease * 0.85);
      ring.group.visible = p < 1;
    }

    // Kolom thermal: shader & partikel.
    for (const t of thermals) {
      const dz = t.z - glider.z;
      const near = dz < 260 && dz > -520;
      t.points.visible = near;
      t.tube.visible = dz < 760;
      if (!near) continue;
      t.mat.uniforms.uTime.value = time;
      for (let i = 0; i < t.seeds.length; i++) {
        const s = t.seeds[i];
        s.angle += s.swirl * dt;
        const y = ((s.offset + time * s.speed) % t.height);
        const shrink = 1 - smoothstep(0.55, 1.0, y / t.height) * 0.45;
        t.pos[i * 3] = Math.cos(s.angle) * s.radius * shrink;
        t.pos[i * 3 + 1] = y;
        t.pos[i * 3 + 2] = Math.sin(s.angle) * s.radius * shrink;
      }
      t.geo.attributes.position.needsUpdate = true;
    }

    // Percikan ring.
    for (const b of bursts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const k = clamp(b.life / b.max, 0, 1);
      const count = b.pos.length / 3;
      for (let i = 0; i < count; i++) {
        b.pos[i * 3] += b.vel[i * 3] * dt;
        b.pos[i * 3 + 1] += b.vel[i * 3 + 1] * dt;
        b.pos[i * 3 + 2] += b.vel[i * 3 + 2] * dt;
        b.vel[i * 3] *= 1 - 1.6 * dt;
        b.vel[i * 3 + 1] *= 1 - 1.6 * dt;
        b.vel[i * 3 + 2] *= 1 - 1.6 * dt;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.mat.opacity = k * k;
      if (b.life <= 0) b.points.visible = false;
    }
  }

  return {
    reset,
    update,
    checkCrossings,
    thermalAt,
    nextRing,
    spawnBurst,
    rings,
    thermals,
  };
}
