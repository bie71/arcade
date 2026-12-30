import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  createWaves,
  bakeOceanDetail,
  createOcean,
  createWake,
  createPlanarReflection,
} from './ocean.mjs';
import { createSailing, KNOTS_PER_MS, wrapAngle, clamp } from './sailing.js';
import { createTextures } from './textures.js';
import { createSky, HAZE_GLSL } from './sky.js';
import { createShip, createIslands } from './ship.js';
import { saveHighScore } from '../../shared/storage.js';
import { createLeaderboard } from '../../shared/leaderboard.js';

// ============================================================
// Konstanta & utilitas
// ============================================================
const STORAGE_KEY = 'arcade:highscore:berlayar';
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const REBASE_LIMIT = 1200; // meter sebelum floating origin digeser
// Matahari dari belakang-kanan kapal saat haluan ke utara: haluan tidak silau,
// sisi buritan dan layar mendapat cahaya hangat.
const SUN_DIR = new THREE.Vector3(-0.46, 0.64, -0.40).normalize();
const FOG_COLOR = 0x81b5ea; // setara linear (0.22, 0.46, 0.82) — sama dengan uHorizon di sky.js

const CARDINALS = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
const POINT_LABELS = {
  irons: 'Zona mati',
  close: 'Rapat angin',
  beam: 'Melintang',
  broad: 'Longgar',
  run: 'Sejajar angin',
};

// Titik apung di koordinat kapal [maju, samping]; pusat dihitung dua kali.
const BUOY_PTS = [
  [0, 0],
  [0, 0],
  [13, 0],
  [-13, 0],
  [0, 4.2],
  [0, -4.2],
  [7, 3.8],
  [7, -3.8],
  [-8, 3.8],
  [-8, -3.8],
];
const BUOY_H = new Float32Array(BUOY_PTS.length);

function fmt(n, digits = 1) {
  return n.toFixed(digits).replace('.', ',');
}

// ============================================================
// Elemen DOM
// ============================================================
const canvas = document.getElementById('sea');
const loaderEl = document.getElementById('loader');
const loaderLabel = loaderEl.querySelector('.bl-loader__label');
const ui = document.getElementById('app');
const introEl = document.getElementById('intro');

// Leaderboard global di layar pembuka + refresh saat rekor baru tercatat.
const blLb = createLeaderboard('berlayar', { mount: document.getElementById('bl-leaderboard') });
const btnStart = document.getElementById('btn-start');
const btnCamera = document.getElementById('btn-camera');
const cameraLabel = document.getElementById('camera-label');
const btnAuto = document.getElementById('btn-auto');
const autoLabel = document.getElementById('auto-label');
const btnAnchor = document.getElementById('btn-anchor');
const anchorLabel = document.getElementById('anchor-label');
const btnPause = document.getElementById('btn-pause');
const pauseLabel = document.getElementById('pause-label');

const compassCanvas = document.getElementById('compass');
const compassCtx = compassCanvas.getContext('2d');

const speedEl = document.getElementById('speed');
const speedMsEl = document.getElementById('speed-ms');
const heelEl = document.getElementById('heel');
const headingEl = document.getElementById('heading');
const cardinalEl = document.getElementById('cardinal');
const pointEl = document.getElementById('point');
const pointAngleEl = document.getElementById('point-angle');
const windSpeedEl = document.getElementById('wind-speed');
const windRelEl = document.getElementById('wind-rel');
const distanceEl = document.getElementById('distance');
const trimModeEl = document.getElementById('trim-mode');
const barSail = document.getElementById('bar-sail');
const sailVal = document.getElementById('sail-val');
const barBoom = document.getElementById('bar-boom');
const boomVal = document.getElementById('boom-val');
const barRudder = document.getElementById('bar-rudder');
const rudderVal = document.getElementById('rudder-val');
const luffEl = document.getElementById('luff');
const anchoredEl = document.getElementById('anchored');
const toastEl = document.getElementById('toast');
const pausedBadge = document.getElementById('paused-badge');

// ============================================================
// State
// ============================================================
let renderer = null;
let camera = null;
let scene = null;
let composer = null;
let waves = null;
let sky = null;
let ocean = null;
let wake = null;
let reflection = null;
let ship = null;
let islands = null;
let sun = null;

let sim = null;
let started = false;
let paused = false;
let anchored = false;
let camMode = 'orbit'; // 'helm' | 'orbit'

// Spring apung (heave, pitch, roll)
const buoy = { heave: 0, heaveV: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0 };

// Kamera
const camPos = new THREE.Vector3(0, 16, -54);
const camTarget = new THREE.Vector3(0, 6, 0);
const desiredPos = new THREE.Vector3();
const desiredTarget = new THREE.Vector3();
let chaseYaw = 0;
let orbitAz = Math.PI + 0.5;
let orbitEl = 0.2;
let orbitDist = 60;
let orbitIdle = 0;
let dragging = false;
let dragX = 0;
let dragY = 0;
let shake = 0;

// Input
const keys = {
  left: false,
  right: false,
  sailUp: false,
  sailDown: false,
  trimLeft: false,
  trimRight: false,
};

// Timer UI
let toastTimer = 0;
let hudAcc = 0;
let compassAcc = 0;
let hitToastAt = -10;
let nextRecordAt = 0;
let time = 0;
let lastNow = 0;
let firstFrame = true;
let viewW = 1;
let viewH = 1;
let dpr = 1;
let fatal = false;

// ============================================================
// Toast & tombol
// ============================================================
function toast(message, ms = 2200) {
  toastEl.textContent = message;
  toastEl.classList.add('is-show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-show'), ms);
}

function updateButtons() {
  btnCamera.classList.toggle('is-on', camMode === 'orbit');
  cameraLabel.textContent = camMode === 'helm' ? 'Helm' : 'Orbit';

  btnAuto.classList.toggle('is-on', sim.autoTrim);
  btnAuto.setAttribute('aria-pressed', String(sim.autoTrim));
  autoLabel.textContent = sim.autoTrim ? 'Trim otomatis' : 'Trim manual';

  btnAnchor.classList.toggle('is-on', anchored);
  btnAnchor.setAttribute('aria-pressed', String(anchored));
  anchorLabel.textContent = anchored ? 'Jangkar aktif' : 'Jangkar';

  btnPause.classList.toggle('is-on', paused);
  btnPause.setAttribute('aria-pressed', String(paused));
  pauseLabel.textContent = paused ? 'Lanjut' : 'Jeda';

  luffEl.hidden = !(started && !anchored && sim.luff > 0.35 && sim.sail > 0.15);
  anchoredEl.hidden = !anchored;
  pausedBadge.hidden = !paused;
  trimModeEl.textContent = sim.autoTrim ? 'Trim otomatis' : 'Trim manual';
}

function clearKeys() {
  for (const k of Object.keys(keys)) keys[k] = false;
  document.querySelectorAll('.bl-touch button.is-down').forEach((b) => b.classList.remove('is-down'));
}

// ============================================================
// Aksi pemain
// ============================================================
function startGame() {
  if (started || fatal) return;
  started = true;
  introEl.classList.add('is-hidden');
  ui.classList.add('is-playing');
  sim.setSailTarget(0.65);
  camMode = 'helm';
  chaseYaw = sim.yaw;
  snapCamera();
  updateButtons();
  toast('Angin dari tenggara · buka layar dengan W, kemudikan dengan A / D', 3200);
}

function toggleAutoTrim() {
  if (!started) return;
  const on = sim.toggleAutoTrim();
  updateButtons();
  toast(on ? 'Trim otomatis aktif' : 'Trim manual — putar boom dengan Q / E');
}

function toggleAnchor() {
  if (!started || paused) return;
  anchored = !anchored;
  if (anchored) {
    sim.setSailTarget(0);
    toast('Jangkar diturunkan · kapal tertahan');
  } else {
    toast('Jangkar diangkat · naikkan layar dengan W');
  }
  updateButtons();
}

function cycleCamera() {
  if (!started) return;
  if (camMode === 'helm') {
    camMode = 'orbit';
    orbitAz = Math.PI - sim.yaw + 0.45;
    orbitEl = 0.26;
    orbitDist = 58;
    orbitIdle = 0;
    toast('Kamera orbit · seret untuk memutar, gulir untuk zoom');
  } else {
    camMode = 'helm';
    chaseYaw = sim.yaw;
    snapCamera();
    toast('Kamera helm');
  }
  updateButtons();
}

function togglePause() {
  if (!started) return;
  paused = !paused;
  clearKeys();
  if (paused) {
    sim.rudder = 0;
  }
  updateButtons();
}

function resetVoyage() {
  if (!started) return;
  paused = false;
  anchored = false;
  clearKeys();
  sim.reset();
  wake.reset(0, 0, 0, 1);
  for (const k of Object.keys(buoy)) buoy[k] = 0;
  shake = 0;
  camMode = 'helm';
  chaseYaw = 0;
  nextRecordAt = 0;
  snapCamera();
  updateButtons();
  toast('Kapal kembali ke titik awal');
}

// ============================================================
// Kompas angin
// ============================================================
function resizeCompass() {
  const size = 168;
  const d = Math.min(window.devicePixelRatio || 1, 2);
  compassCanvas.width = size * d;
  compassCanvas.height = size * d;
}

function drawWindArrow(ctx, angle, rOuter, rInner, color, width, headSize, alpha) {
  // angle: arah DATANG angin relatif terhadap haluan (0 = dari depan, + = dari kanan)
  const sx = Math.sin(angle);
  const sy = -Math.cos(angle);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(sx * rOuter, sy * rOuter);
  ctx.lineTo(sx * rInner, sy * rInner);
  ctx.stroke();
  // mata panah di ujung dalam
  const hx = sx * rInner;
  const hy = sy * rInner;
  const bx = -sx;
  const by = -sy;
  const spread = 0.48;
  const cs = Math.cos(spread);
  const sn = Math.sin(spread);
  const ax = hx + (bx * cs - by * sn) * headSize;
  const ay = hy + (bx * sn + by * cs) * headSize;
  const cx = hx + (bx * cs + by * sn) * headSize;
  const cy = hy + (-bx * sn + by * cs) * headSize;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(ax, ay);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fill();
  // titik sumber di tepi
  ctx.beginPath();
  ctx.arc(sx * rOuter, sy * rOuter, width * 0.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCompass() {
  const ctx = compassCtx;
  if (!ctx || !sim) return;
  const S = 168;
  const c = S / 2;
  const scale = compassCanvas.width / S;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, S, S);
  ctx.save();
  ctx.translate(c, c);

  // cincin luar & ticks
  ctx.strokeStyle = 'rgba(244, 238, 224, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 78, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = major ? 66 : 72;
    const r1 = 78;
    ctx.strokeStyle = major ? 'rgba(244, 238, 224, 0.55)' : 'rgba(244, 238, 224, 0.2)';
    ctx.lineWidth = major ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0);
    ctx.lineTo(Math.sin(a) * r1, -Math.cos(a) * r1);
    ctx.stroke();
  }

  // garis bantu
  ctx.strokeStyle = 'rgba(244, 238, 224, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -66);
  ctx.lineTo(0, 66);
  ctx.moveTo(-66, 0);
  ctx.lineTo(66, 0);
  ctx.stroke();

  if (!started) {
    // diam sebelum mulai: tetap gambar arah angin
  }

  const relWind = wrapAngle(sim.windFrom - sim.yaw);
  const relApp = wrapAngle(sim.apparentFrom - sim.yaw);

  // angin nyata (amber)
  drawWindArrow(ctx, relWind, 70, 37, '#e6b45f', 2.6, 9, 0.95);
  // angin semu (teal) lebih pendek, makin cepat makin panjang
  const appR = clamp(22 + sim.apparentSpeed * 0.9, 26, 52);
  drawWindArrow(ctx, relApp, appR, 14, '#55c2bb', 2.2, 7.5, 0.95);

  // siluet haluan kecil di tengah
  ctx.fillStyle = 'rgba(244, 238, 224, 0.82)';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(4.4, 2);
  ctx.lineTo(2.2, 8);
  ctx.lineTo(-2.2, 8);
  ctx.lineTo(-4.4, 2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

// ============================================================
// HUD
// ============================================================
function windRelativeLabel(deg) {
  const a = Math.abs(deg);
  const side = deg >= 0 ? 'kanan' : 'kiri';
  if (a < 22.5) return 'dari depan';
  if (a < 67.5) return `dari ${side} depan`;
  if (a < 112.5) return `dari ${side}`;
  if (a < 157.5) return `dari ${side} belakang`;
  return 'dari belakang';
}

function updateBars() {
  const sailPct = clamp(sim.sail, 0, 1) * 100;
  barSail.style.width = `${sailPct.toFixed(1)}%`;
  sailVal.textContent = `${Math.round(sailPct)}%`;
  barSail.parentElement.setAttribute('aria-valuenow', String(Math.round(sailPct)));

  const maxBoom = sim.cfg.maxBoom;
  const bf = clamp(sim.boom / maxBoom, -1, 1);
  barBoom.style.width = `${(Math.abs(bf) * 50).toFixed(2)}%`;
  barBoom.style.transform = bf < 0 ? 'translateX(-100%)' : 'translateX(0)';
  boomVal.textContent = `${Math.round((sim.boom * 180) / Math.PI)}°`;

  const rf = clamp(sim.rudderAngle / 0.62, -1, 1);
  barRudder.style.width = `${(Math.abs(rf) * 50).toFixed(2)}%`;
  barRudder.style.transform = rf < 0 ? 'translateX(-100%)' : 'translateX(0)';
  rudderVal.textContent =
    Math.abs(rf) < 0.06
      ? 'Tengah'
      : `${rf < 0 ? 'Kiri' : 'Kanan'} ${Math.round(Math.abs((sim.rudderAngle * 180) / Math.PI))}°`;

  luffEl.hidden = !(started && !anchored && sim.luff > 0.35 && sim.sail > 0.15);
  anchoredEl.hidden = !anchored;
}

function updateHud() {
  const knots = sim.speed * KNOTS_PER_MS;
  speedEl.textContent = knots.toFixed(1);
  speedMsEl.textContent = fmt(Math.max(0, sim.forwardSpeed), 1);

  const heelDeg = (sim.heel * 180) / Math.PI;
  const heelSide = heelDeg > 2 ? ' K' : heelDeg < -2 ? ' L' : '';
  heelEl.textContent = `Helling ${Math.abs(Math.round(heelDeg))}°${heelSide}`;

  const headingDeg = ((((sim.yaw * 180) / Math.PI) % 360) + 360) % 360;
  headingEl.textContent = `${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`;
  cardinalEl.textContent = CARDINALS[Math.round(headingDeg / 45) % 8];

  pointEl.textContent = POINT_LABELS[sim.pointOfSail] || 'Melintang';
  const relDeg = (wrapAngle(sim.windFrom - sim.yaw) * 180) / Math.PI;
  pointAngleEl.textContent = `${Math.round(Math.abs(relDeg))}° dari angin`;

  windSpeedEl.textContent = String(Math.round(sim.windSpeed));
  windRelEl.textContent = windRelativeLabel(relDeg);

  distanceEl.textContent = fmt(sim.distance / 1000, 2);
  trimModeEl.textContent = sim.autoTrim ? 'Trim otomatis' : 'Trim manual';

  updateBars();
}

// ============================================================
// Kamera
// ============================================================
function computeHelmDesired(outPos, outTarget) {
  // Haluan = (-sin yaw, cos yaw) agar cocok dengan rotasi mesh kapal.
  const fx = -Math.sin(chaseYaw);
  const fz = Math.cos(chaseYaw);
  outPos.set(sim.x - fx * 58, buoy.heave * 0.55 + 21.5, sim.z - fz * 58);
  const sfx = -Math.sin(sim.yaw);
  const sfz = Math.cos(sim.yaw);
  outTarget.set(sim.x + sfx * 8, buoy.heave * 0.5 + 9.5, sim.z + sfz * 8);
}

function computeOrbitDesired(outPos, outTarget) {
  const ce = Math.cos(orbitEl);
  const se = Math.sin(orbitEl);
  outPos.set(
    sim.x + Math.sin(orbitAz) * ce * orbitDist,
    buoy.heave * 0.35 + 4.2 + se * orbitDist,
    sim.z + Math.cos(orbitAz) * ce * orbitDist,
  );
  outTarget.set(sim.x, 8.2 + buoy.heave * 0.3, sim.z);
}

function clampCamAboveWaves(p) {
  if (!waves) return;
  const minY = waves.height(p.x, p.z) + 2.2;
  if (p.y < minY) p.y = minY;
}

function snapCamera() {
  if (!sim) return;
  if (camMode === 'helm') {
    chaseYaw = sim.yaw;
    computeHelmDesired(desiredPos, desiredTarget);
  } else {
    computeOrbitDesired(desiredPos, desiredTarget);
  }
  camPos.copy(desiredPos);
  camTarget.copy(desiredTarget);
  clampCamAboveWaves(camPos);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

function updateCamera(dt) {
  const smooth = 1 - Math.exp(-dt * 4.2);
  if (!started) {
    // Orbit sinematik pelan di layar pembuka
    orbitAz += dt * (REDUCED_MOTION ? 0 : 0.07);
    computeOrbitDesired(desiredPos, desiredTarget);
    camPos.lerp(desiredPos, 1 - Math.exp(-dt * 5));
    camTarget.lerp(desiredTarget, 1 - Math.exp(-dt * 6));
  } else if (camMode === 'helm') {
    chaseYaw += wrapAngle(sim.yaw - chaseYaw) * (1 - Math.exp(-dt * 2.2));
    computeHelmDesired(desiredPos, desiredTarget);
    camPos.lerp(desiredPos, smooth);
    camTarget.lerp(desiredTarget, 1 - Math.exp(-dt * 6));
  } else {
    orbitIdle += dt;
    if (!dragging && orbitIdle > 2.5) orbitAz += dt * (REDUCED_MOTION ? 0 : 0.06);
    if (!dragging && dt === 0) {
      // tetap di tempat saat jeda
    }
    computeOrbitDesired(desiredPos, desiredTarget);
    camPos.lerp(desiredPos, 1 - Math.exp(-dt * 6));
    camTarget.lerp(desiredTarget, 1 - Math.exp(-dt * 8));
  }

  clampCamAboveWaves(camPos);
  camera.position.copy(camPos);
  if (!REDUCED_MOTION) {
    camera.position.y += Math.sin(waves.time * 0.7) * 0.12;
  }
  if (shake > 0.001) {
    const t = waves.time * 36;
    camera.position.x += Math.sin(t * 1.3) * shake * 0.5;
    camera.position.y += Math.sin(t * 1.7 + 1) * shake * 0.4;
    camera.position.z += Math.cos(t * 1.1 + 2) * shake * 0.5;
  }
  camera.lookAt(camTarget);

  // FOV naik sedikit saat melaju; perlebar di portrait agar kapal tetap utuh.
  const portraitBoost = viewW / Math.max(1, viewH) < 0.85 ? clamp((0.85 - viewW / viewH) * 28, 0, 14) : 0;
  const targetFov = 52 + portraitBoost + clamp(Math.max(0, sim.forwardSpeed) * 0.55, 0, 5);
  if (Math.abs(camera.fov - targetFov) > 0.02) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 1.8));
    camera.updateProjectionMatrix();
  }
}

// ============================================================
// Apung (buoyancy)
// ============================================================
function updateBuoyancy(dt) {
  const sinY = Math.sin(sim.yaw);
  const cosY = Math.cos(sim.yaw);
  // Haluan = (-sinY, cosY), kanan (starboard) = (-cosY, -sinY)
  for (let i = 0; i < BUOY_PTS.length; i++) {
    const f = BUOY_PTS[i][0];
    const st = BUOY_PTS[i][1];
    const wx = sim.x - f * sinY - st * cosY;
    const wz = sim.z + f * cosY - st * sinY;
    BUOY_H[i] = waves.height(wx, wz);
  }
  let mean = 0;
  for (let i = 0; i < BUOY_H.length; i++) mean += BUOY_H[i];
  mean /= BUOY_H.length;

  const meanBow = (BUOY_H[2] + BUOY_H[6] + BUOY_H[7]) / 3;
  const meanStern = (BUOY_H[3] + BUOY_H[8] + BUOY_H[9]) / 3;
  const meanPort = (BUOY_H[5] + BUOY_H[8] + BUOY_H[9]) / 3;
  const meanStbd = (BUOY_H[4] + BUOY_H[6] + BUOY_H[7]) / 3;

  const heaveTarget = mean - 0.05;
  const pitchTarget = Math.atan2(meanBow - meanStern, 22) * 0.85;
  const bank = -0.8 * sim.yawRate * clamp(sim.speed / 6, 0, 1);
  const rollTarget = Math.atan2(meanPort - meanStbd, 8) * 0.42 + clamp(bank, -0.22, 0.22);

  if (dt > 0) {
    buoy.heaveV += (5 * (heaveTarget - buoy.heave) - 3.2 * buoy.heaveV) * dt;
    buoy.heave += buoy.heaveV * dt;
    buoy.pitchV += (3.6 * (pitchTarget - buoy.pitch) - 2.6 * buoy.pitchV) * dt;
    buoy.pitch += buoy.pitchV * dt;
    buoy.rollV += (2 * (rollTarget - buoy.roll) - 1.7 * buoy.rollV) * dt;
    buoy.roll += buoy.rollV * dt;
  }

  const pitch = clamp(buoy.pitch, -0.32, 0.32);
  const roll = clamp(buoy.roll + sim.heel, -0.5, 0.5);
  ship.group.position.set(sim.x, buoy.heave, sim.z);
  // Euler 'YXZ': guling (Z) dan angguk (X) pada sumbu lokal, lalu haluan (Y).
  // Mesh lokal +Z = haluan, sehingga rotation.y = -yaw memetakan +Z ke (-sin yaw, cos yaw).
  ship.group.rotation.set(-pitch, -sim.yaw, roll);
  return roll;
}

// ============================================================
// Inisialisasi
// ============================================================
function init() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  viewW = w;
  viewH = h;
  dpr = Math.min(window.devicePixelRatio || 1, 2);

  sim = createSailing({});
  sim.sail = 0.02;
  sim.sailTarget = 0;

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  renderer.setClearColor(FOG_COLOR, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_COLOR, 380, 3200);

  camera = new THREE.PerspectiveCamera(52, w / Math.max(1, h), 0.5, 14000);
  camera.layers.enable(1);

  // ---- Laut ----
  waves = createWaves({ direction: -Math.PI / 4 });
  waves.setSeaState(0.88);
  const detailTexture = bakeOceanDetail(THREE, renderer, { size: 512 });

  // ---- Langit ----
  sky = createSky({ sunDirection: SUN_DIR });
  scene.add(sky.mesh);
  sky.renderCube(renderer);
  sky.markCubeRendered();
  scene.environment = sky.cubeTexture;
  scene.environmentIntensity = 0.45;

  // ---- Cahaya ----
  sun = new THREE.DirectionalLight(0xfff2dc, 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -42;
  sun.shadow.camera.right = 42;
  sun.shadow.camera.top = 42;
  sun.shadow.camera.bottom = -42;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 380;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  sun.layers.enable(1);
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x3f5a6b, 1.05);
  hemi.layers.enable(1);
  scene.add(hemi);

  // ---- Kapal & pulau ----
  const textures = createTextures(renderer);
  ship = createShip({ textures, maxAnisotropy: renderer.capabilities.getMaxAnisotropy() });
  ship.group.rotation.order = 'YXZ';
  scene.add(ship.group);

  islands = createIslands();
  scene.add(islands.group);

  // ---- Bangun ombak ----
  wake = createWake(THREE, renderer, { shipLength: 34, span: 380, resolution: 512 });
  wake.reset(0, 0, 0, 1);

  ocean = createOcean(THREE, {
    waves,
    detailTexture,
    skyCube: sky.cubeTexture,
    sunDirection: SUN_DIR,
    hazeGLSL: HAZE_GLSL,
    hazeUniforms: sky.hazeUniforms,
    wake,
    hull: ship.hullInfo,
    sunColor: new THREE.Vector3(2.0, 1.85, 1.65),
    ambient: new THREE.Vector3(0.36, 0.44, 0.54),
    deepColor: new THREE.Vector3(0.004, 0.02, 0.04),
    scatterColor: new THREE.Vector3(0.02, 0.26, 0.3),
    foamColor: new THREE.Vector3(0.94, 0.95, 0.93),
    fogDensity: 1.6e-4,
  });
  scene.add(ocean.mesh);

  reflection = createPlanarReflection(THREE, renderer, {
    layer: 1,
    clipBias: 0.05,
    resolutionScale: 0.5,
  });
  reflection.setSize(Math.round(w * dpr), Math.round(h * dpr));
  ocean.setReflection(reflection);

  // ---- Composer ----
  const renderTarget = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: Math.min(4, renderer.capabilities.maxSamples || 4),
  });
  composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.2, 0.45, 1.35);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---- Kompas ----
  resizeCompass();
  drawCompass();

  // ---- Event ----
  btnStart.addEventListener('click', startGame);
  btnCamera.addEventListener('click', cycleCamera);
  btnAuto.addEventListener('click', toggleAutoTrim);
  btnAnchor.addEventListener('click', toggleAnchor);
  btnPause.addEventListener('click', togglePause);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearKeys);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => {
    onResize();
    window.setTimeout(onResize, 120);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearKeys();
    lastNow = performance.now();
  });

  // Kontrol sentuh
  document.querySelectorAll('.bl-touch button[data-key]').forEach((btn) => {
    const k = btn.dataset.key;
    const press = (e) => {
      e.preventDefault();
      if (!started || paused) return;
      keys[k] = true;
      btn.classList.add('is-down');
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // abaikan
      }
    };
    const release = () => {
      keys[k] = false;
      btn.classList.remove('is-down');
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  // Seret & gulir / cubit (pinch) pada kanvas (mode orbit)
  const orbitPointers = new Map();
  let lastPinchDist = 0;
  const getPinchDist = () => {
    const pts = [...orbitPointers.values()];
    return pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!started) return;
    orbitPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (orbitPointers.size === 2) {
      dragging = false;
      lastPinchDist = getPinchDist();
    } else if (orbitPointers.size === 1) {
      dragging = true;
      dragX = e.clientX;
      dragY = e.clientY;
      orbitIdle = 0;
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // abaikan
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (orbitPointers.has(e.pointerId)) {
      orbitPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (orbitPointers.size >= 2 && camMode === 'orbit') {
      const dist = getPinchDist();
      if (lastPinchDist > 0 && dist > 0) {
        orbitDist = clamp(orbitDist * (lastPinchDist / dist), 18, 150);
        orbitIdle = 0;
      }
      lastPinchDist = dist;
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - dragX;
    const dy = e.clientY - dragY;
    dragX = e.clientX;
    dragY = e.clientY;
    if (camMode === 'orbit') {
      orbitAz -= dx * 0.0055;
      orbitEl = clamp(orbitEl + dy * 0.004, 0.05, 1.15);
      orbitIdle = 0;
    }
  });
  const endDrag = (e) => {
    orbitPointers.delete(e.pointerId);
    if (orbitPointers.size < 2) lastPinchDist = 0;
    dragging = orbitPointers.size === 1;
    if (dragging) {
      const [only] = orbitPointers.values();
      dragX = only.x;
      dragY = only.y;
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!started || camMode !== 'orbit') return;
      e.preventDefault();
      orbitDist = clamp(orbitDist * Math.exp(e.deltaY * 0.001), 18, 150);
      orbitIdle = 0;
    },
    { passive: false },
  );

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fatal = true;
    window.clearTimeout(toastTimer);
    loaderEl.hidden = false;
    loaderEl.classList.remove('is-done');
    loaderLabel.textContent = 'Koneksi grafis terputus — muat ulang halaman untuk melanjutkan.';
  });

  // Posisi awal
  updateButtons();
  updateBuoyancy(0);
  updateShipAndLights(0);
  snapCamera();
  sky.mesh.position.copy(camera.position);
  composer.render();

  lastNow = performance.now();
  window.requestAnimationFrame(frame);
}

function updateShipAndLights(dt) {
  ship.update({
    dt,
    time: waves.time,
    boom: sim.boom,
    sail: sim.sail,
    rudderAngle: sim.rudderAngle,
    windLocalX: sim.windFlowLocalX,
    windLocalZ: sim.windFlowLocalZ,
  });
  sun.position.set(
    sim.x + SUN_DIR.x * 140,
    10 + SUN_DIR.y * 140,
    sim.z + SUN_DIR.z * 140,
  );
  sun.target.position.set(sim.x, 0, sim.z);
  sun.target.updateMatrixWorld();
}

function onResize() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(viewW, viewH, false);
  composer.setPixelRatio(dpr);
  composer.setSize(viewW, viewH);
  reflection.setSize(Math.round(viewW * dpr), Math.round(viewH * dpr));
  camera.aspect = viewW / Math.max(1, viewH);
  camera.updateProjectionMatrix();
  resizeCompass();
  drawCompass();
}

function onKeyDown(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!started) return;
  switch (e.code) {
    case 'KeyA':
    case 'ArrowLeft':
      keys.left = true;
      e.preventDefault();
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.right = true;
      e.preventDefault();
      break;
    case 'KeyW':
    case 'ArrowUp':
      keys.sailUp = true;
      e.preventDefault();
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.sailDown = true;
      e.preventDefault();
      break;
    case 'KeyQ':
      keys.trimLeft = true;
      break;
    case 'KeyE':
      keys.trimRight = true;
      break;
    case 'KeyT':
      if (!e.repeat) toggleAutoTrim();
      break;
    case 'KeyF':
      if (!e.repeat) toggleAnchor();
      break;
    case 'KeyC':
      if (!e.repeat) cycleCamera();
      break;
    case 'KeyP':
      if (!e.repeat) togglePause();
      break;
    case 'KeyR':
      if (!e.repeat) resetVoyage();
      break;
    default:
      break;
  }
}

function onKeyUp(e) {
  switch (e.code) {
    case 'KeyA':
    case 'ArrowLeft':
      keys.left = false;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.right = false;
      break;
    case 'KeyW':
    case 'ArrowUp':
      keys.sailUp = false;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.sailDown = false;
      break;
    case 'KeyQ':
      keys.trimLeft = false;
      break;
    case 'KeyE':
      keys.trimRight = false;
      break;
    default:
      break;
  }
}

// ============================================================
// Rebase floating origin
// ============================================================
function rebaseIfNeeded() {
  if (Math.abs(sim.x) < REBASE_LIMIT && Math.abs(sim.z) < REBASE_LIMIT) return;
  const tx = Math.round(sim.x);
  const tz = Math.round(sim.z);
  sim.shift(tx, tz);
  wake.shift(tx, tz);
  islands.shift(tx, tz);
  waves.offX += tx;
  waves.offZ += tz;
  waves.update(0);
  camPos.x -= tx;
  camPos.z -= tz;
  camTarget.x -= tx;
  camTarget.z -= tz;
}

// ============================================================
// Loop utama
// ============================================================
function frame(now) {
  if (fatal) return;
  window.requestAnimationFrame(frame);

  const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.1);
  lastNow = now;
  const dt = paused || !started || document.hidden ? 0 : Math.min(rawDt, 0.05);
  time += dt;

  // 1. Ombak
  waves.update(dt);

  // 2. Simulasi kapal
  if (dt > 0) {
    sim.rudder = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (anchored) {
      sim.rudder = 0;
      sim.setSailTarget(0);
    }
    if (keys.sailUp) sim.adjustSail(1, dt);
    if (keys.sailDown) sim.adjustSail(-1, dt);
    if (keys.trimLeft) sim.adjustTrim(-1, dt);
    if (keys.trimRight) sim.adjustTrim(1, dt);

    sim.update(dt);

    if (anchored) {
      const damp = Math.exp(-dt * 4.0);
      sim.vx *= damp;
      sim.vz *= damp;
      sim.yawRate *= damp;
      sim.speed = Math.hypot(sim.vx, sim.vz);
      const fx = -Math.sin(sim.yaw);
      const fz = Math.cos(sim.yaw);
      sim.forwardSpeed = sim.vx * fx + sim.vz * fz;
      sim.lateralSpeed = -sim.vx * Math.cos(sim.yaw) - sim.vz * Math.sin(sim.yaw);
    }

    // 3. Tabrakan pulau
    const hit = sim.collide(islands.list);
    if (hit > 0.18) {
      shake = Math.max(shake, Math.min(1, hit * 1.2));
      if (waves.time - hitToastAt > 1.4) {
        hitToastAt = waves.time;
        toast('Karang! Haluan membentur pulau — putar kemudi', 1800);
      }
    }

    // 4. Rebase floating origin
    rebaseIfNeeded();

    // Rekor jarak untuk hub
    if (sim.distance >= nextRecordAt) {
      const rec = Math.floor(sim.distance);
      if (rec > 0) {
        saveHighScore('berlayar', rec).then(() => blLb?.refresh()).catch(() => {});
        nextRecordAt = rec + 100;
      } else {
        nextRecordAt = 100;
      }
    }
  }

  // 5. Perbarui model kapal & lampu
  const fx = -Math.sin(sim.yaw);
  const fz = Math.cos(sim.yaw);
  updateShipAndLights(dt);

  // 6. Apung & pose kapal
  updateBuoyancy(dt);

  // 7. Kamera
  updateCamera(dt);
  camera.updateMatrixWorld();

  // 8. Langit mengikuti kamera
  sky.mesh.position.copy(camera.position);
  const cubeDue = sky.update(rawDt, SUN_DIR);
  if (cubeDue) {
    sky.renderCube(renderer);
    sky.markCubeRendered();
  }

  // 9. Laut, bangun ombak, pantulan
  ocean.update({ time: waves.time, camera, ship: { x: sim.x, z: sim.z, fx, fz } });
  wake.update(sim.x, sim.z, fx, fz, sim.speed * dt);
  reflection.render(scene, camera);

  // 10. Render akhir (HDR + bloom + tone mapping)
  composer.render();

  // 11. UI
  if (dt > 0) {
    hudAcc += dt;
    compassAcc += dt;
    if (hudAcc >= 0.06) {
      hudAcc = 0;
      updateHud();
    }
    if (compassAcc >= 0.05) {
      compassAcc = 0;
      drawCompass();
    }
    updateBars();
    // Sinkronkan status tombol bila trim berubah lewat simulasi
    if (sim.autoTrim !== btnAuto.classList.contains('is-on')) updateButtons();
    if (luffEl.hidden !== !(started && !anchored && sim.luff > 0.35 && sim.sail > 0.15)) {
      luffEl.hidden = !(started && !anchored && sim.luff > 0.35 && sim.sail > 0.15);
    }
  }
  if (shake > 0.001) shake *= Math.exp(-rawDt * 5.5);
  else shake = 0;

  if (firstFrame) {
    firstFrame = false;
    updateHud();
    drawCompass();
    loaderEl.classList.add('is-done');
    ui.classList.add('is-ready');
    window.setTimeout(() => {
      if (!fatal) loaderEl.hidden = true;
    }, 700);
  }
}

function showFatal(message, error) {
  fatal = true;
  if (error) console.error('[Berlayar]', error);
  loaderEl.hidden = false;
  loaderEl.classList.remove('is-done');
  loaderLabel.textContent = message;
}

try {
  init();
} catch (error) {
  showFatal(
    'Browser ini belum bisa menjalankan tampilan 3D (WebGL). Coba perbarui browser atau aktifkan akselerasi grafis.',
    error,
  );
}

// Simpan rekor terakhir saat halaman ditutup
window.addEventListener('pagehide', () => {
  if (sim && started && sim.distance > 0) {
    saveHighScore('berlayar', Math.floor(sim.distance)).then(() => blLb?.refresh()).catch(() => {});
  }
});
