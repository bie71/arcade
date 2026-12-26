// ============================================================
// Gurun — main.js: bootstrap three.js, loop utama, HUD, input.
// Visual (sand shader, board, rider, partikel, SFX) dilengkapi
// oleh opencode di main.js bagian bawah + board.js + sky.js.
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createWorld, terrainHeight, courseX, FOG_COLOR, SUN_DIR, createSky } from './terrain.js';
import { createBoard } from './board.js';
import { createGame, resetGame, stepGame, PHYS } from './physics.js';
import { clamp } from './noise.js';
import { getHighScore, saveHighScore } from '../../shared/storage.js';
import { createLeaderboard } from '../../shared/leaderboard.js';
import { createAudio } from '../../shared/audio.js';

// ============================================================
// Konstanta
// ============================================================
const GAME_ID = 'gurun';
const BASE_FOV = 66;
const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ============================================================
// Elemen DOM
// ============================================================
const canvas = document.getElementById('dune');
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

const speedEl = document.getElementById('speed');
const speedBarEl = document.getElementById('speed-bar');
const distEl = document.getElementById('dist');
const boostEl = document.getElementById('boost');
const boostDial = boostEl.closest('.gr-dial');
const popEl = document.getElementById('pop');
const toastEl = document.getElementById('toast');

const overKicker = document.getElementById('over-kicker');
const overTitle = document.getElementById('over-title');
const overReason = document.getElementById('over-reason');
const overScore = document.getElementById('over-score');
const overBest = document.getElementById('over-best');
const overDist = document.getElementById('over-dist');
const overSpeed = document.getElementById('over-speed');
const overBoost = document.getElementById('over-boost');

const touchButtons = [...document.querySelectorAll('.gr-touch [data-key]')];

// ============================================================
// State
// ============================================================
const audio = createAudio();

let renderer = null;
let scene = null;
let camera = null;
let composer = null;
let world = null;
let board = null; // model papan + rider (dibuat opencode di board.js)
let g = null; // state physics

// 'loading' | 'intro' | 'playing' | 'paused' | 'crashed' | 'over'
let state = 'loading';
let fatal = false;
let firstFrame = true;
let lastNow = 0;
let time = 0;

let best = 0;
let runStartBest = 0;
let nextSaveAt = 50;
let maxSpeedSeen = 0;
let maxBoostSeen = 0;
let crashTimer = 0;
let crashDelay = 0.8;
let hudAcc = 0;
let toastTimer = 0;
let shake = 0;

const keys = { left: false, right: false, jump: false };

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
    .replace(/\B(?=(\d{3})+(?!))/g, '.');
}

function play(name, ...args) {
  if (muted || typeof audio[name] !== 'function') return;
  audio[name](...args);
}

let muted = false;

function toast(message, ms = 2200) {
  toastEl.textContent = message;
  toastEl.classList.add('is-show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-show'), ms);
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
  const score = Math.floor(g.score);
  scoreEl.textContent = fmtInt(score);
  bestEl.textContent = fmtInt(Math.max(best, score));

  speedEl.textContent = String(Math.round(g.speed * 3.6));
  const bar = clamp((g.speed - PHYS.minSpeed) / (PHYS.maxSpeed - PHYS.minSpeed), 0, 1);
  speedBarEl.style.width = `${(8 + bar * 92).toFixed(0)}%`;

  distEl.textContent = fmtInt(g.distance);

  const boostPct = Math.round(g.boost * 100);
  boostEl.textContent = String(boostPct);
  boostDial.classList.toggle('is-hot', boostPct >= 40);
}

// ============================================================
// Alur permainan
// ============================================================
function clearKeys() {
  keys.left = false;
  keys.right = false;
  keys.jump = false;
  for (const btn of touchButtons) btn.classList.remove('is-down');
}

function startGame() {
  if (fatal || state === 'loading') return;
  audio.unlock();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

  resetGame(g);
  runStartBest = getHighScore(GAME_ID);
  best = runStartBest;
  nextSaveAt = 50;
  maxSpeedSeen = 0;
  maxBoostSeen = 0;
  crashTimer = 0;
  shake = 0;
  hudAcc = 0;
  clearKeys();

  world.updateChunks(g, 2);
  world.prime(g.z);

  state = 'playing';
  introEl.classList.add('is-hidden');
  pauseEl.hidden = true;
  overEl.hidden = true;
  ui.classList.add('is-playing');
  updatePauseUI();

  board?.reset?.();
  board?.show?.();
  snapCamera();
  updateHud();
  play('start');
  toast('Condong kiri-kanan untuk menikung — lompat di atas batu', 2600);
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
  shake = REDUCED_MOTION ? 0 : 0.9;
  board?.hide?.();
  ui.classList.remove('is-playing');
  clearKeys();
  updatePauseUI();
  play('crash');
}

function showGameOver() {
  state = 'over';
  const finalScore = Math.floor(g.score);
  const saved = saveHighScore(GAME_ID, finalScore);
  const isRecord = finalScore > runStartBest && finalScore > 0;
  best = Math.max(saved.best, finalScore);

  overKicker.textContent = isRecord ? 'Rekor baru gurun' : 'Meluncur selesai';
  overTitle.textContent = isRecord ? 'Meluncur lebih jauh!' : 'Gurun usai';
  overReason.textContent = g.crashReason || 'Papan menabrak batu.';
  overScore.textContent = fmtInt(finalScore);
  overBest.textContent = isRecord ? 'Rekor baru!' : `Rekor ${fmtInt(best)}`;
  overBest.classList.toggle('is-record', isRecord);
  overDist.textContent = fmtInt(g.distance);
  overSpeed.textContent = String(Math.round(maxSpeedSeen * 3.6));
  overBoost.textContent = String(Math.round(maxBoostSeen * 100));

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

function showPop(text) {
  popEl.textContent = text;
  popEl.classList.remove('is-show');
  // Paksa reflow supaya animasi bisa diputar ulang beruntun.
  void popEl.offsetWidth;
  popEl.classList.add('is-show');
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
    case 'Space':
      if (!e.repeat && state === 'playing' && !onControl) {
        keys.jump = true;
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
    case 'Space':
      keys.jump = false;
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
// Kamera
// ============================================================
function chasePose(outPos, outLook) {
  // Kamera di belakang-atas pemain, mengikuti yaw sedikit.
  const fx = Math.sin(g.yaw);
  const fz = -Math.cos(g.yaw);
  const speedK = clamp((g.speed - PHYS.minSpeed) / (PHYS.maxSpeed - PHYS.minSpeed), 0, 1);
  const dist = 9.5 + speedK * 2.6;
  const height = 4.4 + speedK * 0.8;
  outPos.set(g.x - fx * dist, g.y + height, g.z - fz * dist);
  outLook.set(g.x + fx * 12, g.y + 1.1, g.z + fz * 12);
}

function snapCamera() {
  chasePose(camPos, camLook);
  camFov = BASE_FOV;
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
    chasePose(desiredPos, desiredLook);
    const lambda = inMenu ? 2.2 : 6.5;
    const k = 1 - Math.exp(-lambda * stepDt);
    camPos.lerp(desiredPos, k);
    camLook.lerp(desiredLook, k);
    camFov += (BASE_FOV + speedK() * 8 - camFov) * (1 - Math.exp(-3 * stepDt));
    camera.fov = camFov;
    camera.updateProjectionMatrix();
  }

  camera.position.copy(camPos);
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake * 0.6;
  }
  camera.lookAt(camLook);
}

function speedK() {
  return clamp((g.speed - PHYS.minSpeed) / (PHYS.maxSpeed - PHYS.minSpeed), 0, 1);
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
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_COLOR, 170, 1050);

  camera = new THREE.PerspectiveCamera(BASE_FOV, w / Math.max(1, h), 0.3, 3200);
  camera.position.set(0, 42, 34);

  // ---- Cahaya senja: matahari rendah, bayangan panjang ----
  scene.add(new THREE.HemisphereLight(0xf0a060, 0x8a5a3c, 1.05));
  const sun = new THREE.DirectionalLight(0xffdfb0, 2.4);
  sun.position.copy(SUN_DIR).multiplyScalar(140);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 420;
  const shadowSpan = 130;
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xd08a5c, 0.45);
  fill.position.set(-SUN_DIR.x * 90, 40, -SUN_DIR.z * 90);
  scene.add(fill);

  // ---- Langit senja ----
  createSky(scene);

  // ---- Dunia & physics ----
  world = createWorld(scene);
  world.prime(0);
  g = createGame({ terrainHeight });
  resetGame(g);

  // ---- Board + rider (dibuat opencode di board.js) ----
  board = createBoard(scene, sun);
  sunLight = sun;

  // ---- Composer (HDR + bloom + tone mapping) ----
  const renderTarget = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: Math.min(4, renderer.capabilities.maxSamples || 4),
  });
  composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.55, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---- Nilai awal ----
  best = getHighScore(GAME_ID);
  runStartBest = best;
  world.updateChunks(g, 2);
  chasePose(camPos, camLook);
  updateHud();
  updateSoundUI();
  updatePauseUI();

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

  // ---- 1. Simulasi ----
  if (simDt > 0) {
    const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const jumpPressed = keys.jump;
    keys.jump = false;
    const prevSpeed = g.speed;

    stepGame(g, simDt, { turn, jump: jumpPressed });

    maxSpeedSeen = Math.max(maxSpeedSeen, g.speed);
    maxBoostSeen = Math.max(maxBoostSeen, g.boost);

    if (g.crashed) {
      crashGame(g.crashReason);
    } else {
      const live = Math.floor(g.score);
      if (live >= nextSaveAt) {
        saveHighScore(GAME_ID, live);
        nextSaveAt = live + 50;
      }
      // Pop kecepatan tinggi
      if (prevSpeed < PHYS.maxSpeed * 0.92 && g.speed >= PHYS.maxSpeed * 0.92) {
        showPop('NITUR!');
        play('boost');
      }
      hudAcc += simDt;
      if (hudAcc >= 0.06) {
        hudAcc = 0;
        updateHud();
      }
    }
  }

  if (state === 'crashed') {
    crashTimer += animDt;
    if (crashTimer >= crashDelay) showGameOver();
  }

  // ---- 2. Board & kamera ----
  board?.update?.(animDt, time, g, state);
  updateCamera(simDt, animDt);
  if (shake > 0.001) shake *= Math.exp(-animDt * 6.0);
  else shake = 0;

  // ---- 3. Dunia ----
  world.updateChunks(g, 1);
  world.update?.(animDt, time);
  // Matahari & shadow kamera mengikuti pemain (shadow span terbatas).
  if (sunLight) {
    sunLight.position.set(g.x + SUN_DIR.x * 140, g.y + SUN_DIR.y * 140, g.z + SUN_DIR.z * 140);
    sunLight.target.position.set(g.x, g.y, g.z);
    sunLight.target.updateMatrixWorld();
  }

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

let sunLight = null;

function showFatal(message, error) {
  fatal = true;
  if (error) console.error('[Gurun]', error);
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
  if (g && (state === 'playing' || state === 'paused')) {
    const score = Math.floor(g.score);
    if (score > 0) saveHighScore(GAME_ID, score);
  }
});

// ============================================================
// BOARD.JS — area kerja opencode:
// - createBoard(scene, sunLight): model papan + rider + partikel pasir
// - board.update(dt, time, g, state): pose, animasi, partikel
// - board.reset() / board.show() / board.hide()
// - sky.js: createSky(scene) — langit senja shader (lihat melayang/world.js createSky)
// Implementasi ada di board.js dan sky.js.
// ============================================================
