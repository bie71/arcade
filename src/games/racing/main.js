import * as THREE from 'three';
import { createCity, worldToMinimap, WAYPOINTS, TRACK } from './city.js';
import {
  CAR,
  createCarState,
  stepCar,
  createCarModel,
  createAI,
  stepAI,
  passedCheckpoint,
  racePosition,
} from './car.js';
import { saveHighScore, getHighScore } from '../../shared/storage.js';
import { createAudio } from '../../shared/audio.js';

// ============================================================
// Konstanta balapan
// ============================================================
const GAME_ID = 'racing';
const TOTAL_LAPS = 3;
const AI_COUNT = 3;
const COUNTDOWN_STEPS = 3;
// Batas dunia: dorong balik mobil yang keluar area kota.
const LIMIT = ((TRACK.CITY - 1) * TRACK.BLOCK) / 2 + TRACK.BLOCK / 2;

// ============================================================
// Elemen DOM
// ============================================================
const canvas = document.getElementById('city');
const loaderEl = document.getElementById('loader');
const loaderLabel = document.getElementById('loader-label');
const ui = document.getElementById('app');
const introEl = document.getElementById('intro');
const pauseEl = document.getElementById('pause-overlay');
const overEl = document.getElementById('over');
const countdownEl = document.getElementById('countdown');
const countdownNum = document.getElementById('countdown-num');
const minimap = document.getElementById('minimap');
const mmCtx = minimap.getContext('2d');

const timerEl = document.getElementById('timer');
const lapEl = document.getElementById('lap');
const positionEl = document.getElementById('position');
const speedEl = document.getElementById('speed');
const speedBar = document.getElementById('speed-bar');
const bestLapEl = document.getElementById('best-lap');
const lastLapEl = document.getElementById('last-lap');
const toastEl = document.getElementById('toast');

const btnStart = document.getElementById('btn-start');
const btnSound = document.getElementById('btn-sound');
const soundLabel = document.getElementById('sound-label');
const btnPause = document.getElementById('btn-pause');
const pauseLabel = document.getElementById('pause-label');
const btnResume = document.getElementById('btn-resume');
const btnRestartPause = document.getElementById('btn-restart-pause');
const btnAgain = document.getElementById('btn-again');

const overKicker = document.getElementById('over-kicker');
const overTitle = document.getElementById('over-title');
const overReason = document.getElementById('over-reason');
const overTime = document.getElementById('over-time');
const overBest = document.getElementById('over-best');
const overPos = document.getElementById('over-pos');
const overLastLap = document.getElementById('over-lastlap');
const overBestLap = document.getElementById('over-bestlap');

// ============================================================
// Format waktu
// ============================================================
function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// ============================================================
// State
// ============================================================
let renderer = null;
let scene = null;
let camera = null;
let player = null;
let playerModel = null;
let ais = [];
let city = null;
let audio = null;

let state = 'intro'; // intro | countdown | playing | paused | over
let raceTime = 0;
let lap = 1;
let wpIndex = 0;
let bestLap = null;
let lastLap = null;
let lapStart = 0;
let countdownT = 0;
let countdownNumShown = 0;
let muted = false;
let lastNow = 0;
let bestScore = getHighScore(GAME_ID);
const keys = { up: false, down: false, left: false, right: false };

// Warna tim: pemain oranye hangat, lawan warna dingin/pendamping.
const AI_COLORS = [0x86d8ff, 0xf2f0e6, 0x7f8cff];

// ============================================================
// util
// ============================================================
function toast(message, ms = 2400) {
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('is-visible'), ms);
}

function play(name, arg) {
  if (muted || !audio) return;
  audio[name]?.(arg);
}

function clearKeys() {
  keys.up = keys.down = keys.left = keys.right = false;
}

// ============================================================
// Inisialisasi three.js
// ============================================================
function init() {
  const w = window.innerWidth;
  const h = window.innerHeight;

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1220);
  scene.fog = new THREE.Fog(0x0a1220, 90, 260);

  camera = new THREE.PerspectiveCamera(58, w / Math.max(1, h), 0.5, 500);

  // Cahaya: bulan dingin + titik hangat dari jendela kota.
  const moon = new THREE.DirectionalLight(0xbfd4ff, 1.1);
  moon.position.set(-40, 70, -30);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const shadowSpan = 120;
  moon.shadow.camera.left = -shadowSpan;
  moon.shadow.camera.right = shadowSpan;
  moon.shadow.camera.top = shadowSpan;
  moon.shadow.camera.bottom = -shadowSpan;
  moon.shadow.camera.far = 260;
  moon.shadow.bias = -0.0005;
  scene.add(moon);
  scene.add(new THREE.HemisphereLight(0x33465e, 0x0c1220, 1.4));

  city = createCity();
  scene.add(city.group);

  // Pemain mulai di waypoint 0, menghadap waypoint 1.
  const a = WAYPOINTS[0];
  const b = WAYPOINTS[1];
  player = createCarState(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z));
  playerModel = createCarModel(0xffb15c);
  scene.add(playerModel.group);
  playerModel.sync(player);

  for (let i = 0; i < AI_COUNT; i++) {
    const ai = createAI(i + 1, AI_COLORS[i % AI_COLORS.length]);
    ai.model.group.position.set(ai.car.x, 0, ai.car.z);
    scene.add(ai.model.group);
    ais.push(ai);
  }

  window.addEventListener('resize', onResize);
  drawMinimap();
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

// ============================================================
// Kamera chase
// ============================================================
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();

function updateCamera(dt, snap = false) {
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const speedK = Math.abs(player.speed) / CAR.MAX_SPEED;
  const dist = 11.5 + speedK * 2.5;
  const height = 5.2 + speedK * 0.8;
  camPos.set(player.x - fx * dist, height, player.z - fz * dist);
  camLook.set(player.x + fx * 12, 1.2, player.z + fz * 12);

  if (snap) {
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  }
  const k = 1 - Math.exp(-5.5 * dt);
  camera.position.lerp(camPos, k);
  const lk = 1 - Math.exp(-8 * dt);
  camLook.lerp(new THREE.Vector3(player.x + fx * 12, 1.2, player.z + fz * 12), lk);
  camera.lookAt(camLook);
}

// ============================================================
// Minimap
// ============================================================
function drawMinimap() {
  const size = minimap.width;
  mmCtx.clearRect(0, 0, size, size);

  // Rute
  mmCtx.strokeStyle = 'rgba(251,245,232,0.35)';
  mmCtx.lineWidth = 3;
  mmCtx.beginPath();
  WAYPOINTS.forEach((wp, i) => {
    const p = worldToMinimap(wp.x, wp.z, size);
    if (i === 0) mmCtx.moveTo(p.x, p.y);
    else mmCtx.lineTo(p.x, p.y);
  });
  mmCtx.closePath();
  mmCtx.stroke();

  // Checkpoint berikutnya
  const next = WAYPOINTS[wpIndex % WAYPOINTS.length];
  const np = worldToMinimap(next.x, next.z, size);
  mmCtx.fillStyle = '#86d8ff';
  mmCtx.beginPath();
  mmCtx.arc(np.x, np.y, 4, 0, Math.PI * 2);
  mmCtx.fill();

  // Lawan
  for (const ai of ais) {
    const p = worldToMinimap(ai.car.x, ai.car.z, size);
    mmCtx.fillStyle = `#${ai.color.toString(16).padStart(6, '0')}`;
    mmCtx.beginPath();
    mmCtx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    mmCtx.fill();
  }

  // Pemain (lebih besar, oranye)
  const pp = worldToMinimap(player.x, player.z, size);
  mmCtx.fillStyle = '#ffb15c';
  mmCtx.beginPath();
  mmCtx.arc(pp.x, pp.y, 4.5, 0, Math.PI * 2);
  mmCtx.fill();
}

// ============================================================
// HUD
// ============================================================
function updateHud() {
  timerEl.textContent = fmtTime(raceTime);
  lapEl.textContent = `${lap}/${TOTAL_LAPS}`;
  const pos = racePosition([{ car: player, lap, wpIndex }, ...ais]).findIndex(
    (e) => e.car === player,
  );
  positionEl.textContent = `${pos + 1}/${AI_COUNT + 1}`;
  const kmh = Math.abs(player.speed) * 3.6;
  speedEl.textContent = String(Math.round(kmh));
  speedBar.style.width = `${Math.min(kmh / (CAR.MAX_SPEED * 3.6), 1) * 100}%`;
  bestLapEl.textContent = bestLap === null ? '—' : fmtTime(bestLap);
  lastLapEl.textContent = lastLap === null ? '—' : fmtTime(lastLap);
}

// ============================================================
// Alur balapan
// ============================================================
function resetRace() {
  const a = WAYPOINTS[0];
  const b = WAYPOINTS[1];
  player = createCarState(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z));
  playerModel.sync(player);
  ais.forEach((ai, i) => {
    const fresh = createAI(i + 1, ai.color);
    ai.car = fresh.car;
    ai.wpIndex = fresh.wpIndex;
    ai.lap = 1;
    ai.model.group.position.set(ai.car.x, 0, ai.car.z);
  });
  raceTime = 0;
  lap = 1;
  wpIndex = 0;
  bestLap = null;
  lastLap = null;
  lapStart = 0;
  clearKeys();
  drawMinimap();
}

function startGame() {
  resetRace();
  state = 'countdown';
  countdownT = 0;
  countdownNumShown = COUNTDOWN_STEPS + 1;
  introEl.classList.add('is-hidden');
  pauseEl.hidden = true;
  overEl.hidden = true;
  countdownEl.hidden = false;
  ui.classList.add('is-playing');
  updatePauseUI();
  play('start');
}

function setPaused(paused) {
  if (paused && state !== 'playing') return;
  if (!paused && state !== 'paused') return;
  if (paused) {
    state = 'paused';
    pauseEl.hidden = false;
    clearKeys();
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

function updatePauseUI() {
  const paused = state === 'paused';
  btnPause.setAttribute('aria-pressed', String(paused));
  pauseLabel.textContent = paused ? 'Lanjut' : 'Jeda';
}

async function finishRace() {
  state = 'over';
  // Skor = waktu dibalik: makin cepat makin tinggi (satuan per detik).
  const score = Math.floor(100000 / Math.max(raceTime, 1));
  const saved = await saveHighScore(GAME_ID, score);
  const isRecord = saved.isNewBest && score > 0;
  bestScore = saved.best;

  const pos = racePosition([{ car: player, lap, wpIndex }, ...ais]).findIndex(
    (e) => e.car === player,
  );
  overKicker.textContent = isRecord ? 'Rekor baru!' : 'Balapan selesai';
  overTitle.textContent = pos === 0 ? 'Juara!' : 'Finis!';
  overReason.textContent =
    pos === 0
      ? 'Kamu menyentuh garis finis lebih dulu.'
      : `Selesai di posisi ${pos + 1}. Gas lebih dalam lagi!`;
  overTime.textContent = fmtTime(raceTime);
  overBest.textContent = isRecord
    ? `Rekor baru — skor ${bestScore}`
    : `Skor terbaik ${bestScore}`;
  overPos.textContent = String(pos + 1);
  overLastLap.textContent = lastLap === null ? '—' : fmtTime(lastLap);
  overBestLap.textContent = bestLap === null ? '—' : fmtTime(bestLap);

  overEl.hidden = false;
  ui.classList.remove('is-playing');
  play('gameOver');
  btnAgain.focus({ preventScroll: true });
}

// ============================================================
// Update per frame
// ============================================================
function update(dt) {
  if (state === 'countdown') {
    countdownT += dt;
    const step = Math.floor(countdownT) + 1;
    if (step !== countdownNumShown && step <= COUNTDOWN_STEPS) {
      countdownNumShown = step;
      countdownNum.textContent = String(COUNTDOWN_STEPS - step + 1);
      countdownNum.classList.remove('is-go');
      // Restart animasi CSS.
      countdownNum.style.animation = 'none';
      void countdownNum.offsetHeight;
      countdownNum.style.animation = '';
      play('point');
    }
    if (countdownT >= COUNTDOWN_STEPS) {
      countdownNum.textContent = 'GO!';
      countdownNum.classList.add('is-go');
      play('boost');
      state = 'playing';
      lastNow = performance.now();
      setTimeout(() => {
        countdownEl.hidden = true;
      }, 700);
    }
    updateCamera(dt);
    return;
  }

  if (state !== 'playing') {
    updateCamera(dt);
    return;
  }

  raceTime += dt;

  stepCar(player, keys, dt);
  // Dorong balik ke dalam area kota.
  player.x = Math.max(-LIMIT, Math.min(LIMIT, player.x));
  player.z = Math.max(-LIMIT, Math.min(LIMIT, player.z));
  playerModel.sync(player);

  for (const ai of ais) {
    stepAI(ai, dt);
    if (passedCheckpoint(ai.car, ai.wpIndex)) {
      ai.wpIndex += 1;
      if (ai.wpIndex >= WAYPOINTS.length) {
        ai.wpIndex = 0;
        ai.lap += 1;
      }
    }
  }

  // Checkpoint pemain.
  if (passedCheckpoint(player, wpIndex)) {
    wpIndex += 1;
    if (wpIndex >= WAYPOINTS.length) {
      wpIndex = 0;
      lastLap = raceTime - lapStart;
      lapStart = raceTime;
      if (bestLap === null || lastLap < bestLap) {
        bestLap = lastLap;
        toast(`Lap terbaik ${fmtTime(bestLap)}`, 1800);
      } else {
        toast(`Lap ${fmtTime(lastLap)}`, 1600);
      }
      if (lap >= TOTAL_LAPS) {
        updateHud();
        drawMinimap();
        finishRace();
        return;
      }
      lap += 1;
      play('pickup');
    } else {
      play('point');
    }
  }

  updateCamera(dt);
  updateHud();
  drawMinimap();
}

// ============================================================
// Loop render
// ============================================================
function frame(now) {
  requestAnimationFrame(frame);
  const dt = lastNow ? Math.min((now - lastNow) / 1000, 0.05) : 0;
  lastNow = now;
  update(dt);
  renderer.render(scene, camera);
}

// ============================================================
// Input
// ============================================================
function setKey(code, down) {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      keys.up = down;
      break;
    case 'KeyS':
    case 'ArrowDown':
      keys.down = down;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      keys.left = down;
      break;
    case 'KeyD':
    case 'ArrowRight':
      keys.right = down;
      break;
    default:
      return false;
  }
  return true;
}

function onKeyDown(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target && e.target.tagName;
  const onControl = tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA';

  if (state === 'playing' && setKey(e.code, true)) {
    e.preventDefault();
    return;
  }
  if (e.repeat) return;

  switch (e.code) {
    case 'KeyP':
      if (state === 'playing' || state === 'paused') togglePause();
      break;
    case 'Escape':
      if (state === 'playing') setPaused(true);
      else if (state === 'paused') setPaused(false);
      break;
    case 'KeyR':
      if (state === 'playing' || state === 'paused' || state === 'over') startGame();
      break;
    case 'KeyM':
      toggleMute();
      break;
    case 'Enter':
    case 'Space':
      if (onControl) break;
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
  if (state === 'playing') setKey(e.code, false);
}

function toggleMute() {
  muted = !muted;
  btnSound.setAttribute('aria-pressed', String(!muted));
  soundLabel.textContent = muted ? 'Bisu' : 'Suara';
}

// Kontrol sentuh: tekan/tahan tombol layar.
function bindTouch() {
  for (const btn of document.querySelectorAll('.rc-touch button')) {
    const key = btn.dataset.key;
    const press = (e) => {
      e.preventDefault();
      if (state === 'playing') keys[key] = true;
    };
    const release = (e) => {
      e.preventDefault();
      keys[key] = false;
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
  }
}

// ============================================================
// Mulai
// ============================================================
init();
bindTouch();
window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);

btnStart.addEventListener('click', () => {
  audio = audio || createAudio();
  audio.unlock();
  startGame();
});
btnAgain.addEventListener('click', startGame);
btnPause.addEventListener('click', togglePause);
btnResume.addEventListener('click', () => setPaused(false));
btnRestartPause.addEventListener('click', startGame);
btnSound.addEventListener('click', toggleMute);

ui.classList.add('is-ready');
loaderEl.classList.add('is-done');
lastNow = performance.now();
requestAnimationFrame(frame);
