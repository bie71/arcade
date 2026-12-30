import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createWorld, terrainHeight, FOG_COLOR, SUN_DIR } from './world.js';
import { createField } from './field.js';
import { createFlight, resetFlight, stepFlight, createGliderModel, FLIGHT } from './glider.js';
import { clamp } from './noise.js';
import { getHighScore, saveHighScore } from '../../shared/storage.js';
import { createLeaderboard } from '../../shared/leaderboard.js';
import { createAudio } from '../../shared/audio.js';

// ============================================================
// Konstanta
// ============================================================
const GAME_ID = 'melayang';
const WATER_Y = 0.26;
const BASE_FOV = 62;
const MAX_COMBO = 10;
const RING_BASE = 50;
const PERFECT_BONUS = 50;
const CRASH_DELAY = 0.78;
const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ============================================================
// Elemen DOM
// ============================================================
const canvas = document.getElementById('sky');
const loaderEl = document.getElementById('loader');
const loaderLabel = document.getElementById('loader-label');
const ui = document.getElementById('app');
const introEl = document.getElementById('intro');
const pauseEl = document.getElementById('pause-overlay');
const overEl = document.getElementById('over');

const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const btnSound = document.getElementById('btn-sound');
const soundLabel = document.getElementById('sound-label');
const btnPause = document.getElementById('btn-pause');
const pauseLabel = document.getElementById('pause-label');
const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnRestartPause = document.getElementById('btn-restart-pause');
const btnAgain = document.getElementById('btn-again');

const targetEl = document.getElementById('target');
const targetDist = document.getElementById('target-dist');
const thermalBadge = document.getElementById('thermal-badge');
const popEl = document.getElementById('pop');

const speedEl = document.getElementById('speed');
const speedBarEl = document.getElementById('speed-bar');
const altEl = document.getElementById('alt');
const varioEl = document.getElementById('vario');
const comboEl = document.getElementById('combo');
const ringsEl = document.getElementById('rings');
const comboDial = comboEl.closest('.ml-dial');
const toastEl = document.getElementById('toast');

const overKicker = document.getElementById('over-kicker');
const overTitle = document.getElementById('over-title');
const overReason = document.getElementById('over-reason');
const overScore = document.getElementById('over-score');
const overBest = document.getElementById('over-best');
const overDist = document.getElementById('over-dist');
const overRings = document.getElementById('over-rings');
const overCombo = document.getElementById('over-combo');

const touchButtons = Array.from(document.querySelectorAll('.ml-touch button[data-key]'));

// ============================================================
// State
// ============================================================
const audio = createAudio();
let muted = false;

let renderer = null;
let scene = null;
let camera = null;
let composer = null;
let world = null;
let field = null;
let model = null;
let f = null;

// 'loading' | 'intro' | 'playing' | 'paused' | 'crashed' | 'over'
let state = 'loading';
let fatal = false;
let firstFrame = true;
let lastNow = 0;
let time = 0;

let best = 0;
let runStartBest = 0;
let ringPoints = 0;
let ringsHit = 0;
let combo = 1;
let bestCombo = 1;
let nextSaveAt = 50;
let thermalToastAt = -10;

let crashTimer = 0;
let crashReason = '';
let shake = 0;
let hudAcc = 0;
let toastTimer = 0;
let orbitAngle = 0.62;

const keys = { left: false, right: false, up: false, down: false };

// Kamera
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const desiredPos = new THREE.Vector3();
const desiredLook = new THREE.Vector3();
let camFov = BASE_FOV;

// ============================================================
// Utilitas
// ============================================================
function fmtInt(n) {
  return Math.floor(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function play(name, ...args) {
  if (muted || typeof audio[name] !== 'function') return;
  audio[name](...args);
}

function toast(message, ms = 2200) {
  toastEl.textContent = message;
  toastEl.classList.add('is-show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-show'), ms);
}

function scoreNow() {
  return Math.max(0, Math.floor(f.distance)) + ringPoints;
}

function showPop(gain, perfect) {
  popEl.textContent = (perfect ? 'SEMPURNA  +' : '+') + fmtInt(gain);
  popEl.classList.remove('is-show', 'is-perfect');
  if (perfect) popEl.classList.add('is-perfect');
  // Paksa reflow supaya animasi bisa diputar ulang beruntun.
  void popEl.offsetWidth;
  popEl.classList.add('is-show');
}

// ============================================================
// UI: suara & jeda
// ============================================================
function updateSoundUI() {
  btnSound.classList.toggle('is-on', !muted);
  btnSound.setAttribute('aria-pressed', String(!muted));
  soundLabel.textContent = muted ? 'Bisu' : 'Suara';
}

function toggleMute() {
  muted = !muted;
  audio.unlock();
  updateSoundUI();
  if (!muted) play('point');
}

function updatePauseUI() {
  const paused = state === 'paused';
  pauseLabel.textContent = paused ? 'Lanjut' : 'Jeda';
  btnPause.setAttribute('aria-pressed', String(paused));
  btnPause.classList.toggle('is-on', paused);
}

// ============================================================
// HUD
// ============================================================
function updateHud() {
  const score = scoreNow();
  scoreEl.textContent = fmtInt(score);
  bestEl.textContent = fmtInt(Math.max(best, score));

  speedEl.textContent = String(Math.round(f.speed * 3.6));
  const bar = clamp(
    (f.speed - FLIGHT.minSpeed) / (FLIGHT.maxSpeed - FLIGHT.minSpeed),
    0,
    1,
  );
  speedBarEl.style.width = `${(8 + bar * 92).toFixed(0)}%`;

  altEl.textContent = String(Math.max(0, Math.round(f.y)));

  const climbing = f.vy > 0.35;
  const sinking = f.vy < -0.35;
  varioEl.textContent = `${climbing ? '▲' : '▼'} ${Math.abs(f.vy).toFixed(1).replace('.', ',')} m/d`;
  varioEl.classList.toggle('is-climb', climbing);
  varioEl.classList.toggle('is-sink', sinking);

  comboEl.textContent = `×${combo}`;
  comboDial.classList.toggle('is-hot', combo >= 4);
  ringsEl.textContent = `${ringsHit} ring`;

  const showTarget = (state === 'playing' || state === 'paused') && field;
  const target = showTarget ? field.nextRing(f.z) : null;
  if (target) {
    targetEl.hidden = false;
    targetDist.textContent = `${Math.max(0, Math.round(f.z - target.z))} m`;
  } else {
    targetEl.hidden = true;
  }

  thermalBadge.hidden = !(showTarget && f.inside > 0.12);
}

// ============================================================
// Alur permainan
// ============================================================
function clearKeys() {
  keys.left = false;
  keys.right = false;
  keys.up = false;
  keys.down = false;
  for (const btn of touchButtons) btn.classList.remove('is-down');
}

function startGame() {
  if (fatal || state === 'loading') return;
  audio.unlock();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

  resetFlight(f);
  field.reset();
  ringPoints = 0;
  ringsHit = 0;
  combo = 1;
  bestCombo = 1;
  runStartBest = getHighScore(GAME_ID);
  best = runStartBest;
  nextSaveAt = 50;
  crashTimer = 0;
  crashReason = '';
  shake = 0;
  thermalToastAt = -10;
  hudAcc = 0;
  clearKeys();

  field.update(0, time, f);
  world.updateChunks(f, 2);

  state = 'playing';
  introEl.classList.add('is-hidden');
  pauseEl.hidden = true;
  overEl.hidden = true;
  ui.classList.add('is-playing');
  updatePauseUI();

  model.resetTrails();
  model.show();
  snapCamera();
  updateHud();
  play('start');
  toast('Tembus ring untuk menjaga combo — jangan sentuh lembah', 2600);
}

function setPaused(paused) {
  if (paused && state !== 'playing') return;
  if (!paused && state !== 'paused') return;

  if (paused) {
    state = 'paused';
    pauseEl.hidden = false;
    clearKeys();
    updateHud();
  } else {
    state = 'playing';
    pauseEl.hidden = true;
    lastNow = performance.now();
  }
  updatePauseUI();
}

function togglePause() {
  if (state === 'playing') setPaused(true);
  else if (state === 'paused') setPaused(false);
}

function crashGame(reason) {
  if (state !== 'playing') return;
  state = 'crashed';
  crashTimer = 0;
  crashReason = reason;
  f.crashed = true;
  shake = REDUCED_MOTION ? 0 : 0.9;
  model.hide();
  field.spawnBurst(f.x, f.y, f.z, true);
  ui.classList.remove('is-playing');
  clearKeys();
  updatePauseUI();
  play('crash');
}

function showGameOver() {
  state = 'over';
  const finalScore = scoreNow();
  const saved = saveHighScore(GAME_ID, finalScore);
  const isRecord = finalScore > runStartBest && finalScore > 0;
  best = Math.max(saved.best, finalScore);

  overKicker.textContent = isRecord ? 'Rekor baru terbang' : 'Penerbangan selesai';
  overTitle.textContent = isRecord ? 'Terbang lebih jauh!' : 'Melayang usai';
  overReason.textContent = crashReason || 'Pesawat menyentuh lembah.';
  overScore.textContent = fmtInt(finalScore);
  overBest.textContent = isRecord ? 'Rekor baru!' : `Rekor ${fmtInt(best)}`;
  overBest.classList.toggle('is-record', isRecord);
  overDist.textContent = fmtInt(f.distance);
  overRings.textContent = String(ringsHit);
  overCombo.textContent = `×${bestCombo}`;

  overEl.hidden = false;
  updateHud();
  play('gameOver');
  refreshLeaderboard();
  btnAgain.focus({ preventScroll: true });
}

// Leaderboard di panel game over — refresh setelah skor tersimpan.
const lbMount = document.getElementById('over-leaderboard');
const overLb = lbMount ? createLeaderboard(GAME_ID, { mount: lbMount }) : null;
function refreshLeaderboard() {
  overLb?.refresh();
}

function handleRingEvents(events) {
  for (const ev of events) {
    if (ev.type === 'hit') {
      bestCombo = Math.max(bestCombo, combo);
      const gain = RING_BASE * combo + (ev.perfect ? PERFECT_BONUS : 0);
      ringPoints += gain;
      ringsHit += 1;
      combo = Math.min(MAX_COMBO, combo + 1);
      showPop(gain, ev.perfect);
      play('pickup', ev.perfect);
      updateHud();
    } else if (ev.type === 'miss') {
      if (combo > 1) {
        combo = 1;
        toast('Ring terlewat — combo kembali ×1', 1500);
        updateHud();
      }
    }
  }
}

// ============================================================
// Kamera
// ============================================================
function orbitPose(outPos, outLook) {
  const r = 23;
  const a = orbitAngle;
  outPos.set(
    f.x + Math.sin(a) * r,
    f.y + 7.2 + Math.sin(a * 0.8) * 1.6,
    f.z + Math.cos(a) * r,
  );
  outLook.set(f.x, f.y + 1.0, f.z - 5.5);
}

function chasePose(outPos, outLook) {
  const fx = Math.sin(f.yaw);
  const fz = -Math.cos(f.yaw);
  const speedK = clamp((f.speed - 20) / 28, 0, 1);
  const dist = 14.2 + speedK * 3.4;
  const height = 4.9 + speedK * 0.9;
  outPos.set(f.x - fx * dist, f.y + height, f.z - fz * dist);
  outLook.set(
    f.x + fx * 17,
    f.y + 1.4 + clamp(f.vy, -12, 12) * 0.12,
    f.z + fz * 17,
  );
}

function getBaseFov() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return aspect < 0.85 ? BASE_FOV + clamp((0.85 - aspect) * 26, 0, 14) : BASE_FOV;
}

function snapCamera() {
  chasePose(camPos, camLook);
  camFov = getBaseFov();
  camera.fov = camFov;
  camera.updateProjectionMatrix();
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

function updateCamera(simDt, animDt) {
  if (!camera) return;
  const inMenu = state === 'intro' || state === 'loading';
  const stepDt = state === 'playing' ? simDt : animDt;

  if (stepDt > 0) {
    if (inMenu) {
      if (!REDUCED_MOTION) orbitAngle += stepDt * 0.11;
      orbitPose(desiredPos, desiredLook);
      const k = 1 - Math.exp(-2.2 * stepDt);
      camPos.lerp(desiredPos, k);
      camLook.lerp(desiredLook, k);
      camFov += (52 - camFov) * (1 - Math.exp(-2.0 * stepDt));
    } else {
      chasePose(desiredPos, desiredLook);
      const kp = 1 - Math.exp(-5.2 * stepDt);
      const kl = 1 - Math.exp(-7.5 * stepDt);
      camPos.lerp(desiredPos, kp);
      camLook.lerp(desiredLook, kl);
      const speedK = clamp((f.speed - 20) / 28, 0, 1);
      const targetFov = getBaseFov() + speedK * 11 + (f.inside > 0.1 ? 2 : 0);
      camFov += (targetFov - camFov) * (1 - Math.exp(-3.5 * stepDt));
    }
  }

  camera.position.copy(camPos);
  const floor = Math.max(terrainHeight(camPos.x, camPos.z), WATER_Y) + 1.6;
  if (camera.position.y < floor) camera.position.y = floor;

  if (shake > 0.001 && !REDUCED_MOTION) {
    camera.position.x += (Math.random() - 0.5) * shake * 1.6;
    camera.position.y += (Math.random() - 0.5) * shake * 1.2;
    camera.position.z += (Math.random() - 0.5) * shake * 0.8;
  }

  camera.lookAt(camLook);
  if (Math.abs(camera.fov - camFov) > 0.01) {
    camera.fov = camFov;
    camera.updateProjectionMatrix();
  }
}

// ============================================================
// Visual pesawat
// ============================================================
function updateGliderVisual(animDt) {
  if (!model) return;
  if (state === 'crashed' || state === 'over') return;

  model.setPose(f, time);
  if (state === 'intro' || state === 'loading') {
    // Melayang pelan di depan kamera selama layar pembuka.
    model.group.position.y = f.y + Math.sin(time * 1.2) * 0.26;
    model.group.rotation.x = f.pitch + Math.sin(time * 0.72) * 0.03;
    model.group.rotation.z = f.roll + Math.sin(time * 0.95) * 0.07;
  }

  const groundY = Math.max(terrainHeight(f.x, f.z), WATER_Y);
  model.updateShadow(f, groundY);
  if (state === 'playing') model.updateTrails(animDt, f);
}

// ============================================================
// Input
// ============================================================
function onKeyDown(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target && e.target.tagName;
  const onControl = tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA';

  switch (e.code) {
    case 'KeyA':
    case 'ArrowLeft':
      if (state === 'playing') {
        keys.left = true;
        e.preventDefault();
      }
      break;
    case 'KeyD':
    case 'ArrowRight':
      if (state === 'playing') {
        keys.right = true;
        e.preventDefault();
      }
      break;
    case 'KeyW':
    case 'ArrowUp':
      if (state === 'playing') {
        keys.up = true;
        e.preventDefault();
      }
      break;
    case 'KeyS':
    case 'ArrowDown':
      if (state === 'playing') {
        keys.down = true;
        e.preventDefault();
      }
      break;
    case 'KeyP':
      if (!e.repeat) togglePause();
      break;
    case 'Escape':
      if (!e.repeat) {
        if (state === 'paused') setPaused(false);
        else if (state === 'playing') setPaused(true);
      }
      break;
    case 'KeyR':
      if (!e.repeat && (state === 'playing' || state === 'paused' || state === 'over')) {
        startGame();
      }
      break;
    case 'KeyM':
      if (!e.repeat) toggleMute();
      break;
    case 'Enter':
    case 'Space':
      if (e.repeat || onControl) break;
      if (state === 'intro' || state === 'over') {
        e.preventDefault();
        startGame();
      } else if (state === 'paused') {
        e.preventDefault();
        setPaused(false);
      }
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
      keys.up = false;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.down = false;
      break;
    default:
      break;
  }
}

function bindEvents() {
  btnStart.addEventListener('click', startGame);
  btnAgain.addEventListener('click', startGame);
  btnRestartPause.addEventListener('click', startGame);
  btnResume.addEventListener('click', () => setPaused(false));
  btnPause.addEventListener('click', togglePause);
  btnSound.addEventListener('click', toggleMute);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearKeys);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => {
    onResize();
    window.setTimeout(onResize, 120);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearKeys();
      if (state === 'playing') setPaused(true);
    }
    lastNow = performance.now();
  });

  // Kontrol sentuh
  for (const btn of touchButtons) {
    const key = btn.dataset.key;
    const press = (e) => {
      e.preventDefault();
      if (state !== 'playing') return;
      keys[key] = true;
      btn.classList.add('is-down');
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // abaikan
      }
    };
    const release = () => {
      keys[key] = false;
      btn.classList.remove('is-down');
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fatal = true;
    window.clearTimeout(toastTimer);
    loaderEl.hidden = false;
    loaderEl.classList.remove('is-done');
    loaderLabel.textContent = 'Koneksi grafis terputus — muat ulang halaman untuk melanjutkan.';
  });
}

function onResize() {
  if (!renderer || !camera || !composer) return;
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}

// ============================================================
// Inisialisasi
// ============================================================
function init() {
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_COLOR, 190, 1180);

  camera = new THREE.PerspectiveCamera(BASE_FOV, w / Math.max(1, h), 0.3, 3400);
  camera.position.set(0, 42, 34);

  // ---- Cahaya ----
  scene.add(new THREE.HemisphereLight(0xd2e9ff, 0x5b744c, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d4, 2.35);
  sun.position.copy(SUN_DIR).multiplyScalar(120);
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xffd9c0, 0.4);
  fill.position.set(-SUN_DIR.x * 90, 46, -SUN_DIR.z * 90);
  scene.add(fill);

  // ---- Dunia, lapangan, pesawat ----
  world = createWorld(scene);
  world.prime(0);

  field = createField(scene);
  f = createFlight();
  model = createGliderModel(scene);

  // ---- Composer (HDR + bloom + tone mapping) ----
  const renderTarget = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: Math.min(4, renderer.capabilities.maxSamples || 4),
  });
  composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.55, 0.86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---- Nilai awal ----
  best = getHighScore(GAME_ID);
  runStartBest = best;
  resetFlight(f);
  field.update(0, 0, f);
  orbitPose(camPos, camLook);
  updateGliderVisual(0);
  updateSoundUI();
  updatePauseUI();
  updateHud();

  bindEvents();

  lastNow = performance.now();
  window.requestAnimationFrame(frame);
}

// ============================================================
// Loop utama
// ============================================================
function frame(now) {
  if (fatal) return;
  window.requestAnimationFrame(frame);

  const rawDt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.1);
  lastNow = now;

  const pausedNow = state === 'paused';
  const animDt = pausedNow || document.hidden ? 0 : Math.min(rawDt, 0.05);
  const simDt = state === 'playing' && !document.hidden ? Math.min(rawDt, 0.05) : 0;
  time += animDt;

  // ---- 1. Simulasi terbang ----
  if (simDt > 0) {
    const prev = { x: f.x, y: f.y, z: f.z };
    const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const pitch = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    const thermal = field.thermalAt(f.x, f.y, f.z);

    stepFlight(f, simDt, { turn, pitch }, thermal, time);
    handleRingEvents(field.checkCrossings(prev, f));

    if (state === 'playing') {
      if (f.inside > 0.22 && time - thermalToastAt > 5) {
        thermalToastAt = time;
        toast('Arus naik! Angkat hidung untuk melambung', 1900);
        play('boost');
      }

      const ground = Math.max(terrainHeight(f.x, f.z), WATER_Y);
      if (f.y <= ground + 0.55) {
        f.y = ground + 0.55;
        const reason =
          terrainHeight(f.x, f.z) < WATER_Y - 0.15
            ? 'Pesawat menyentuh permukaan sungai.'
            : 'Pesawat menyentuh lereng lembah.';
        crashGame(reason);
      } else {
        const live = scoreNow();
        if (live >= nextSaveAt) {
          saveHighScore(GAME_ID, live);
          nextSaveAt = live + 50;
        }
        hudAcc += simDt;
        if (hudAcc >= 0.06) {
          hudAcc = 0;
          updateHud();
        }
      }
    }
  }

  if (state === 'crashed') {
    crashTimer += animDt;
    if (crashTimer >= CRASH_DELAY) showGameOver();
  }

  // ---- 2. Pesawat & kamera ----
  updateGliderVisual(animDt);
  updateCamera(simDt, animDt);
  if (shake > 0.001) shake *= Math.exp(-animDt * 6.0);
  else shake = 0;

  // ---- 3. Dunia & lapangan ----
  world.update(animDt, time, f, camera);
  field.update(animDt, time, f);

  // ---- 4. Render ----
  composer.render();

  // ---- 5. Frame pertama ----
  if (firstFrame) {
    firstFrame = false;
    if (state === 'loading') state = 'intro';
    updateHud();
    loaderEl.classList.add('is-done');
    ui.classList.add('is-ready');
    window.setTimeout(() => {
      if (!fatal) loaderEl.hidden = true;
    }, 700);
  }
}

function showFatal(message, error) {
  fatal = true;
  if (error) console.error('[Melayang]', error);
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

// Simpan skor terakhir saat halaman ditutup.
window.addEventListener('pagehide', () => {
  if (f && (state === 'playing' || state === 'paused')) {
    const score = scoreNow();
    if (score > 0) saveHighScore(GAME_ID, score);
  }
});
