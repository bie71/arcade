import * as THREE from 'three';
import { clamp, smoothstep } from './noise.js';
import { riverX } from './world.js';

export const FLIGHT = {
  baseSpeed: 31,
  minSpeed: 14,
  maxSpeed: 56,
  gravity: 15,
  drag: 0.32,
  sink: 2.15,
  turnRate: 1.25,
  pitchUpMax: 0.5,
  pitchDownMax: 0.72,
  thermalLift: 7.8,
  ceilingStart: 92,
  ceilingFull: 128,
};

export function createFlight() {
  const f = {
    x: 0,
    y: 28,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: FLIGHT.baseSpeed,
    vy: 0,
    distance: 0,
    thermal: 0,
    inside: 0,
    ceiling: 0,
    crashed: false,
  };
  resetFlight(f);
  return f;
}

export function resetFlight(f) {
  f.x = riverX(0);
  f.y = 28;
  f.z = 0;
  f.yaw = 0;
  f.pitch = 0;
  f.roll = 0;
  f.speed = FLIGHT.baseSpeed;
  f.vy = 0;
  f.distance = 0;
  f.thermal = 0;
  f.inside = 0;
  f.ceiling = 0;
  f.crashed = false;
}

// input: { turn: -1..1 (+ = kanan), pitch: -1..1 (+ = naik) }
export function stepFlight(f, dt, input, thermal, time = 0) {
  const turn = clamp(input.turn, -1, 1);
  const pitchIn = clamp(input.pitch, -1, 1);
  const lift = Math.min(1.3, thermal.lift || 0);

  f.inside = clamp(thermal.inside || 0, 0, 1);

  // Belok: sedikit lebih lincah saat kecepatan tinggi.
  const turnScale = 0.72 + 0.28 * clamp(f.speed / 40, 0, 1);
  f.yaw += turn * FLIGHT.turnRate * turnScale * dt;

  // Pitch menuju target, kembali datar saat tidak ada input.
  const targetPitch = pitchIn * (pitchIn >= 0 ? FLIGHT.pitchUpMax : FLIGHT.pitchDownMax);
  const pitchRate = pitchIn !== 0 ? 2.6 : 1.7;
  f.pitch += (targetPitch - f.pitch) * (1 - Math.exp(-pitchRate * dt));

  // Stall: kecepatan rendah memaksa hidung turun.
  if (f.speed < 18.5) {
    const lack = 18.5 - f.speed;
    f.pitch -= lack * 0.07 * dt;
  }
  f.pitch = clamp(f.pitch, -FLIGHT.pitchDownMax + 0.05, FLIGHT.pitchUpMax + 0.04);

  // Energi: menukik menambah kecepatan, menanjak mengorbankannya.
  const gravityTerm = -Math.sin(f.pitch) * FLIGHT.gravity;
  const dragTerm = -(f.speed - FLIGHT.baseSpeed) * FLIGHT.drag;
  const thermalPush = f.inside * 2.4;
  f.speed = clamp(f.speed + (gravityTerm + dragTerm + thermalPush) * dt, FLIGHT.minSpeed, FLIGHT.maxSpeed);

  // Rolling visual mengikuti belokan.
  const targetRoll = -turn * 0.62 * clamp(f.speed / 32, 0.55, 1.18);
  f.roll += (targetRoll - f.roll) * (1 - Math.exp(-6.5 * dt));

  const stallSink = (1 - smoothstep(16, 23, f.speed)) * 5.2;
  const bankSink = Math.abs(turn) * 0.45;
  f.ceiling = smoothstep(FLIGHT.ceilingStart, FLIGHT.ceilingFull, f.y);
  const ceilingPush = f.ceiling * 8.5;
  f.vy = Math.sin(f.pitch) * f.speed - (FLIGHT.sink + stallSink + bankSink) + lift * FLIGHT.thermalLift - ceilingPush;

  const cosP = Math.cos(f.pitch);
  f.x += Math.sin(f.yaw) * cosP * f.speed * dt;
  f.z -= Math.cos(f.yaw) * cosP * f.speed * dt;
  f.y += f.vy * dt;

  if (f.y > FLIGHT.ceilingFull + 22) f.y = FLIGHT.ceilingFull + 22;
  f.distance += f.speed * dt * Math.max(0.3, cosP);
  f.thermal = lift;

  // Getaran sayap halus saat meluncur.
  f.pitch += Math.sin(time * 1.7) * 0.0006;
}

// ------------------------------------------------------------
// Model pesawat kertas layang
// ------------------------------------------------------------
function triGeometry(triangles, colors) {
  const positions = [];
  const cols = [];
  for (let i = 0; i < triangles.length; i++) {
    const [a, b, c] = triangles[i];
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    const col = (colors && (colors[i] || colors[0])) || [1, 1, 1];
    for (let k = 0; k < 3; k++) cols.push(col[0], col[1], col[2]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors) geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(8, 22, 16, 0.62)');
  g.addColorStop(0.55, 'rgba(8, 22, 16, 0.34)');
  g.addColorStop(1, 'rgba(8, 22, 16, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createGliderModel(scene) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  scene.add(group);

  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xf8eed9,
    roughness: 0.68,
    metalness: 0.02,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xe3d2b1,
    roughness: 0.78,
    metalness: 0.02,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const coralMat = new THREE.MeshStandardMaterial({
    color: 0xef6a45,
    emissive: 0x5a1707,
    emissiveIntensity: 0.4,
    roughness: 0.5,
    metalness: 0.08,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1d3038,
    roughness: 0.16,
    metalness: 0.65,
  });

  // Sayap utama: dua segitiga besar (kiri & kanan).
  const nose = [0, 0.02, -1.42];
  const tailC = [0, 0.14, 1.18];
  const tipL = [-2.95, 0.52, 0.92];
  const tipR = [2.95, 0.52, 0.92];
  const wingGeo = triGeometry([
    [nose, tipL, tailC],
    [nose, tailC, tipR],
  ]);
  group.add(new THREE.Mesh(wingGeo, paperMat));

  // Aksen jingga di ujung sayap (sedikit di atas bidang sayap).
  const lift = 0.014;
  const up = (p) => [p[0], p[1] + lift, p[2]];
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const accentGeo = triGeometry([
    [up(lerp3(nose, tipL, 0.7)), up(tipL), up(lerp3(tailC, tipL, 0.7))],
    [up(lerp3(nose, tipR, 0.7)), up(lerp3(tailC, tipR, 0.7)), up(tipR)],
  ]);
  group.add(new THREE.Mesh(accentGeo, coralMat));

  // Lipatan sayap: garis gelap tipis dari hidung ke ekor.
  const foldGeo = triGeometry([
    [[0, 0.035, -1.36], [-0.56, 0.035, 0.3], [0, 0.14, 1.1]],
    [[0, 0.035, -1.36], [0, 0.14, 1.1], [0.56, 0.035, 0.3]],
  ]);
  group.add(new THREE.Mesh(foldGeo, shadeMat));

  // Badan pesawat (belah ketupat pipih).
  const bodyGeo = triGeometry([
    [nose, [0, 0.2, -0.15], [-0.24, 0, -0.1]],
    [nose, [0.24, 0, -0.1], [0, 0.2, -0.15]],
    [nose, [-0.24, 0, -0.1], [0, -0.2, -0.05]],
    [nose, [0, -0.2, -0.05], [0.24, 0, -0.1]],
    [[0, 0.14, 1.18], [-0.24, 0, -0.1], [0, 0.2, -0.15]],
    [[0, 0.14, 1.18], [0, 0.2, -0.15], [0.24, 0, -0.1]],
    [[0, 0.14, 1.18], [0, -0.2, -0.05], [-0.24, 0, -0.1]],
    [[0, 0.14, 1.18], [0.24, 0, -0.1], [0, -0.2, -0.05]],
  ]);
  group.add(new THREE.Mesh(bodyGeo, shadeMat));

  // Kokpit kecil mengkilap.
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), glassMat);
  cockpit.scale.set(0.78, 0.56, 1.9);
  cockpit.position.set(0, 0.17, -0.2);
  group.add(cockpit);

  // Sirip ekor vertikal.
  const finGeo = triGeometry([[[0, 0.1, 0.66], [0, 1.02, 1.4], [0, 0.14, 1.66]]]);
  group.add(new THREE.Mesh(finGeo, coralMat));
  const finStripeGeo = triGeometry([[[0, 0.36, 0.98], [0, 0.86, 1.38], [0, 0.4, 1.46]]]);
  group.add(new THREE.Mesh(finStripeGeo, paperMat));

  // Stabilizer horizontal.
  const stabGeo = triGeometry([
    [[0, 0.12, 0.9], [-1.15, 0.26, 1.42], [0, 0.14, 1.6]],
    [[0, 0.12, 0.9], [0, 0.14, 1.6], [1.15, 0.26, 1.42]],
  ]);
  group.add(new THREE.Mesh(stabGeo, paperMat));

  // Winglet mungil di ujung sayap.
  const wingletGeo = triGeometry([
    [[tipL[0], tipL[1], tipL[2]], [-2.88, 0.98, 1.18], [-2.5, 0.46, 1.0]],
    [[tipR[0], tipR[1], tipR[2]], [2.5, 0.46, 1.0], [2.88, 0.98, 1.18]],
  ]);
  group.add(new THREE.Mesh(wingletGeo, coralMat));

  // Bayangan palsu di tanah.
  const shadowMat = new THREE.MeshBasicMaterial({
    map: makeShadowTexture(),
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.2), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;
  scene.add(shadow);

  // Jejak ujung sayap.
  const TRAIL_N = 24;
  function makeTrail() {
    const positions = new Float32Array(TRAIL_N * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xfff8ea,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.renderOrder = 2;
    scene.add(line);
    return { line, geo, positions, mat, filled: 0 };
  }
  const trails = [makeTrail(), makeTrail()];
  const tmpL = new THREE.Vector3();
  const tmpR = new THREE.Vector3();
  let trailAcc = 0;

  function setPose(f, time) {
    group.position.set(f.x, f.y, f.z);
    group.rotation.set(f.pitch, -f.yaw, f.roll);
    group.visible = true;
  }

  function updateShadow(f, groundY) {
    const height = Math.max(0, f.y - groundY);
    shadow.position.set(f.x, groundY + 0.6, f.z);
    // Pesawat menghadap (sin yaw, 0, -cos yaw); bidang sudah rebah di tanah.
    shadow.rotation.z = Math.PI / 2 - f.yaw;
    const fade = 1 - clamp(height / 85, 0, 1) * 0.86;
    const scale = 0.8 + clamp(height / 60, 0, 1) * 0.85;
    shadow.scale.set(scale, scale, 1);
    shadowMat.opacity = 0.36 * fade;
    shadow.visible = height < 120;
  }

  function resetTrails() {
    for (const t of trails) {
      t.filled = 0;
      for (let i = 0; i < TRAIL_N; i++) {
        t.positions[i * 3] = f0.x;
      }
      t.geo.setDrawRange(0, 0);
    }
  }
  const f0 = { x: 0, y: 0, z: 0 };

  function updateTrails(dt, f) {
    trailAcc += dt;
    if (trailAcc < 0.022) return;
    trailAcc = 0;
    group.updateMatrixWorld(true);
    tmpL.set(-2.8, 0.5, 0.96);
    tmpR.set(2.8, 0.5, 0.96);
    group.localToWorld(tmpL);
    group.localToWorld(tmpR);
    const ends = [tmpL, tmpR];
    for (let k = 0; k < 2; k++) {
      const t = trails[k];
      // Geser isi buffer satu langkah ke belakang.
      for (let i = TRAIL_N - 1; i > 0; i--) {
        t.positions[i * 3] = t.positions[(i - 1) * 3];
        t.positions[i * 3 + 1] = t.positions[(i - 1) * 3 + 1];
        t.positions[i * 3 + 2] = t.positions[(i - 1) * 3 + 2];
      }
      t.positions[0] = ends[k].x;
      t.positions[1] = ends[k].y;
      t.positions[2] = ends[k].z;
      t.filled = Math.min(TRAIL_N, t.filled + 1);
      t.geo.setDrawRange(0, t.filled);
      t.geo.attributes.position.needsUpdate = true;
    }
  }

  function hide() {
    group.visible = false;
    shadow.visible = false;
    for (const t of trails) t.line.visible = false;
  }

  function show() {
    group.visible = true;
    for (const t of trails) {
      t.line.visible = true;
      t.filled = 0;
      t.geo.setDrawRange(0, 0);
    }
  }

  return {
    group,
    shadow,
    setPose,
    updateShadow,
    updateTrails,
    resetTrails,
    hide,
    show,
    materials: { paperMat, shadeMat, coralMat },
  };
}
