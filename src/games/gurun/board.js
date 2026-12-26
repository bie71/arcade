// ============================================================
// Gurun — board.js: papan sandboard, rider, dan partikel debu.
// Semua material MeshStandardMaterial, tekstur partikel prosedural.
// ============================================================

import * as THREE from 'three';
import { terrainHeight } from './terrain.js';
import { PHYS } from './physics.js';
import { clamp } from './noise.js';

const COLORS = {
  sand: 0xe8c48a,
  wood: 0x5a3a24,
  rider: 0xd06a3c,
};

const DUST_MAX = 96;
const DUST_BASE = new THREE.Color(COLORS.sand);

// ------------------------------------------------------------
// Tekstur titik lembut (pola sama seperti melayang/field.js)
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

export function createBoard(scene, sunLight) {
  const root = new THREE.Group();
  root.name = 'board-root';
  scene.add(root);

  // ---- Material senja ----
  const woodMat = new THREE.MeshStandardMaterial({
    color: COLORS.wood,
    roughness: 0.74,
    metalness: 0.04,
  });
  const woodDarkMat = new THREE.MeshStandardMaterial({
    color: 0x3e2718,
    roughness: 0.82,
    metalness: 0.03,
  });
  const sandMat = new THREE.MeshStandardMaterial({
    color: COLORS.sand,
    roughness: 0.88,
    metalness: 0.0,
  });
  const riderMat = new THREE.MeshStandardMaterial({
    color: COLORS.rider,
    roughness: 0.8,
    metalness: 0.02,
  });

  // ---- Papan: pipih ~0.5 x 0.12 x 1.4 m, hidung melengkung ke atas ----
  const board = new THREE.Group();
  board.rotation.order = 'YXZ';
  root.add(board);

  const deckParts = [
    // [lebar, tinggi, panjang, x, y, z, rotX, material]
    [0.5, 0.12, 1.08, 0, 0, 0.02, 0, woodMat],
    [0.5, 0.12, 0.3, 0, -0.01, 0.64, -0.12, woodMat],
    [0.5, 0.11, 0.35, 0, 0.04, -0.68, 0.24, woodMat],
    [0.45, 0.1, 0.26, 0, 0.135, -0.885, 0.52, woodMat],
    // Strip pijakan warna pasir di atas dek
    [0.52, 0.025, 0.08, 0, 0.065, -0.22, 0, sandMat],
    [0.52, 0.025, 0.08, 0, 0.065, 0.26, 0, sandMat],
    // Fin kecil di ekor
    [0.07, 0.2, 0.24, 0, -0.14, 0.68, -0.12, woodDarkMat],
  ];
  for (const [w, h, l, x, y, z, rx, mat] of deckParts) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    board.add(mesh);
  }

  // ---- Rider ----
  const rider = new THREE.Group();
  rider.rotation.order = 'YXZ';
  rider.position.set(0, 0.06, 0);
  root.add(rider);

  const pose = new THREE.Group();
  rider.add(pose);

  // Kaki (pivot di pinggul, bergantian depan-belakang)
  const legGeo = new THREE.CapsuleGeometry(0.075, 0.32, 4, 8);
  const legL = new THREE.Group();
  legL.position.set(-0.14, 0.52, 0);
  const legLMesh = new THREE.Mesh(legGeo, riderMat);
  legLMesh.position.y = -0.22;
  legLMesh.castShadow = true;
  legL.add(legLMesh);
  pose.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.14, 0.52, 0);
  const legRMesh = new THREE.Mesh(legGeo, riderMat);
  legRMesh.position.y = -0.22;
  legRMesh.castShadow = true;
  legR.add(legRMesh);
  pose.add(legR);

  // Badan + kepala
  const body = new THREE.Group();
  body.position.y = 0.52;
  pose.add(body);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.42, 6, 12), riderMat);
  torso.position.y = 0.35;
  torso.scale.z = 0.82;
  torso.castShadow = true;
  body.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 12), sandMat);
  head.position.set(0, 0.87, -0.02);
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), woodDarkMat);
  hair.position.set(0, 0.92, 0.055);
  hair.scale.set(1, 0.7, 0.95);
  hair.castShadow = true;
  body.add(hair);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.06), woodDarkMat);
  goggles.position.set(0, 0.88, -0.165);
  goggles.castShadow = true;
  body.add(goggles);

  // Lengan (pivot di bahu)
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.3, 4, 8);
  const armL = new THREE.Group();
  armL.position.set(-0.21, 0.6, 0);
  const armLMesh = new THREE.Mesh(armGeo, riderMat);
  armLMesh.position.y = -0.2;
  armLMesh.castShadow = true;
  armL.add(armLMesh);
  body.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.21, 0.6, 0);
  const armRMesh = new THREE.Mesh(armGeo, riderMat);
  armRMesh.position.y = -0.2;
  armRMesh.castShadow = true;
  armR.add(armRMesh);
  body.add(armR);

  // ---- Partikel debu pasir di belakang papan ----
  const dustPos = new Float32Array(DUST_MAX * 3);
  const dustCol = new Float32Array(DUST_MAX * 3);
  const dustVel = new Float32Array(DUST_MAX * 3);
  const dustLife = new Float32Array(DUST_MAX);
  const dustMaxLife = new Float32Array(DUST_MAX);
  for (let i = 0; i < DUST_MAX; i++) dustPos[i * 3 + 1] = -9999;

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
  dustGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const dotTexture = makeDotTexture();
  const dustMat = new THREE.PointsMaterial({
    map: dotTexture,
    size: 1.15,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 3;
  scene.add(dust);

  // ---- State animasi ----
  let dustCursor = 0;
  let spawnAcc = 0;
  let airK = 0;
  let pitchS = 0;
  let rollS = 0;
  let dustActive = 0;

  function spawnDust(g) {
    const i = dustCursor;
    dustCursor = (dustCursor + 1) % DUST_MAX;

    const fx = Math.sin(g.yaw);
    const fz = -Math.cos(g.yaw);
    const rx = Math.cos(g.yaw);
    const rz = Math.sin(g.yaw);

    const back = 0.5 + Math.random() * 0.4;
    const side = (Math.random() - 0.5) * 0.75;
    const bx = g.x - fx * back + rx * side;
    const bz = g.z - fz * back + rz * side;
    const gy = terrainHeight(bx, bz);

    dustPos[i * 3] = bx;
    dustPos[i * 3 + 1] = gy + 0.14 + g.y * 0.25 + Math.random() * 0.22;
    dustPos[i * 3 + 2] = bz;

    const kick = 0.9 + g.speed * 0.055;
    const spreadX = (Math.random() - 0.5) * 2.2;
    const spreadZ = (Math.random() - 0.5) * 2.2;
    dustVel[i * 3] = -fx * kick * (0.5 + Math.random() * 0.8) + rx * spreadX;
    dustVel[i * 3 + 1] = 0.7 + Math.random() * 2.1;
    dustVel[i * 3 + 2] = -fz * kick * (0.5 + Math.random() * 0.8) + rz * spreadZ;

    dustLife[i] = 0.45 + Math.random() * 0.55;
    dustMaxLife[i] = dustLife[i];
    dustCol[i * 3] = DUST_BASE.r;
    dustCol[i * 3 + 1] = DUST_BASE.g;
    dustCol[i * 3 + 2] = DUST_BASE.b;
    dustActive = 1;
  }

  function clearDust() {
    for (let i = 0; i < DUST_MAX; i++) {
      dustLife[i] = 0;
      dustMaxLife[i] = 0;
      dustPos[i * 3 + 1] = -9999;
      dustCol[i * 3] = 0;
      dustCol[i * 3 + 1] = 0;
      dustCol[i * 3 + 2] = 0;
    }
    spawnAcc = 0;
    dustActive = 1;
    dustGeo.attributes.position.needsUpdate = true;
    dustGeo.attributes.color.needsUpdate = true;
  }

  function updateDust(dt, time, g, state) {
    let dirty = false;

    if (dt > 0) {
      const playing = state === 'playing' && !g.crashed;
      const speedK = clamp((g.speed - 11) / (PHYS.maxSpeed - 11), 0, 1);
      if (playing && g.speed > 11) {
        spawnAcc += dt * (10 + 95 * speedK);
        while (spawnAcc >= 1) {
          spawnAcc -= 1;
          spawnDust(g);
        }
        dirty = true;
      }

      for (let i = 0; i < DUST_MAX; i++) {
        if (dustLife[i] <= 0) continue;
        dustLife[i] -= dt;
        if (dustLife[i] <= 0) {
          dustPos[i * 3 + 1] = -9999;
          dustCol[i * 3] = 0;
          dustCol[i * 3 + 1] = 0;
          dustCol[i * 3 + 2] = 0;
          dirty = true;
          continue;
        }
        const drag = 1 - Math.min(dt * 1.4, 0.6);
        dustVel[i * 3] *= drag;
        dustVel[i * 3 + 2] *= drag;
        dustVel[i * 3 + 1] -= 1.5 * dt;
        dustPos[i * 3] += dustVel[i * 3] * dt;
        dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt;
        dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;

        const k = clamp(dustLife[i] / dustMaxLife[i], 0, 1);
        const fade = k * k;
        dustCol[i * 3] = DUST_BASE.r * fade;
        dustCol[i * 3 + 1] = DUST_BASE.g * fade;
        dustCol[i * 3 + 2] = DUST_BASE.b * fade;
        dirty = true;
      }
    }

    // Sedikit kilau halus pada gumpalan debu.
    if (dustMat) dustMat.size = 1.05 + Math.sin(time * 2.7) * 0.08;

    if (dirty || dustActive) {
      dustGeo.attributes.position.needsUpdate = true;
      dustGeo.attributes.color.needsUpdate = true;
      dustActive = 0;
    }
  }

  // ---- Update per frame ----
  function update(dt, time, g, state) {
    // Posisi papan: terrain + tinggi board + lompatan.
    const ground = terrainHeight(g.x, g.z);
    root.position.set(g.x, ground + PHYS.boardHeight + (g.y || 0), g.z);

    // Orientasi mengikuti lereng terrain di sekitar papan.
    const eps = 0.9;
    const fx = Math.sin(g.yaw);
    const fz = -Math.cos(g.yaw);
    const rx = Math.cos(g.yaw);
    const rz = Math.sin(g.yaw);
    const hF = terrainHeight(g.x + fx * eps, g.z + fz * eps);
    const hB = terrainHeight(g.x - fx * eps, g.z - fz * eps);
    const hR = terrainHeight(g.x + rx * eps, g.z + rz * eps);
    const hL = terrainHeight(g.x - rx * eps, g.z - rz * eps);
    const targetPitch = clamp(Math.atan2(hF - hB, 2 * eps), -0.55, 0.55);
    const targetRoll = clamp(Math.atan2(hR - hL, 2 * eps), -0.55, 0.55);
    const smooth = dt > 0 ? 1 - Math.exp(-10 * dt) : 0;
    pitchS += (targetPitch - pitchS) * smooth;
    rollS += (targetRoll - rollS) * smooth;

    board.rotation.y = -g.yaw;
    board.rotation.x = pitchS;
    board.rotation.z = rollS;

    // Pose rider: condong mengikuti yaw, sedikit miring saat menikung.
    airK += ((g.airborne ? 1 : 0) - airK) * (dt > 0 ? 1 - Math.exp(-12 * dt) : 0);
    const speedK = clamp((g.speed - PHYS.minSpeed) / (PHYS.maxSpeed - PHYS.minSpeed), 0, 1);

    rider.rotation.y = -g.yaw;
    rider.rotation.x = pitchS * 0.8 - airK * 0.1;
    rider.rotation.z = rollS - clamp(g.yaw, -0.85, 0.85) * 0.36;

    pose.position.y = airK * 0.14 - speedK * 0.03;
    body.position.y = 0.52 - airK * 0.05;
    body.rotation.x = -0.06 - speedK * 0.1 - airK * 0.24;

    // Lengan terangkat saat melompat.
    const armUp = -2.05 * airK;
    armL.rotation.z = -0.55 + armUp * 0.85;
    armR.rotation.z = 0.55 - armUp * 0.85;
    armL.rotation.x = -0.3 - airK * 0.25;
    armR.rotation.x = -0.3 - airK * 0.25;

    // Kaki menekuk saat melompat.
    legL.rotation.x = 0.28 + airK * 0.55;
    legR.rotation.x = -0.22 + airK * 0.5;

    updateDust(dt, time, g, state);
  }

  function reset() {
    airK = 0;
    pitchS = 0;
    rollS = 0;
    clearDust();
  }

  function show() {
    root.visible = true;
    dust.visible = true;
  }

  function hide() {
    root.visible = false;
    dust.visible = false;
  }

  // Default terlihat (papan tampil di layar intro).
  show();

  return { update, reset, show, hide };
}
