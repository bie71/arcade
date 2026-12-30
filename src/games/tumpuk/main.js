import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  START_W, START_D, BLOCK_H,
  createGame, stepMoving, dropBlock,
} from './game.js';
import { createAudio } from '../../shared/audio.js';
import { getHighScore, saveHighScore } from '../../shared/storage.js';
import { createLeaderboard } from '../../shared/leaderboard.js';

const GAME_ID = 'tumpuk';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- Audio kayu & pentatonik perfect ---------------- */
const sharedAudio = createAudio();
let soundOn = true;
let sfxCtx = null;

function ac() {
  if (!soundOn) return null;
  if (!sfxCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    sfxCtx = new AudioCtx();
  }
  if (sfxCtx.state === 'suspended') sfxCtx.resume().catch(() => {});
  return sfxCtx;
}

function playTone(freq, to, dur, type = 'triangle', vol = 0.08, delay = 0) {
  const ctx = ac();
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function playNoise(dur, vol, from, to, q = 0.9) {
  const ctx = ac();
  if (!ctx) return;
  const start = ctx.currentTime;
  const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const f = 1 - i / frames;
    data[i] = (Math.random() * 2 - 1) * f * f;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(start);
  src.stop(start + dur + 0.02);
}

const PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
const sfx = {
  slice() {
    playNoise(0.055, 0.2, 1100, 260, 0.9);
    playTone(170, 88, 0.08, 'triangle', 0.16);
  },
  perfect(combo) {
    const note = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, combo - 1))];
    playNoise(0.032, 0.14, 1400, 420, 1.0);
    playTone(note, note * 1.02, 0.26, 'triangle', 0.13);
    playTone(note * 2, note * 2, 0.2, 'sine', 0.055, 0.03);
  },
  grow() {
    playTone(523.25, 783.99, 0.18, 'sine', 0.08, 0.05);
    playTone(659.25, 1046.5, 0.22, 'triangle', 0.07, 0.11);
  },
  miss() {
    playNoise(0.24, 0.16, 620, 130, 0.7);
    playTone(220, 68, 0.45, 'sawtooth', 0.08);
  },
};

/* ---------------- DOM Refs ---------------- */
const canvas = document.getElementById('scene');
const hudBest = document.getElementById('hud-best');
const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const scoreWrap = document.getElementById('score-wrap');
const popEl = document.getElementById('pop');
const btnSound = document.getElementById('btn-sound');
const soundLabel = document.getElementById('sound-label');

const introEl = document.getElementById('intro');
const overEl = document.getElementById('over');
const overKicker = document.getElementById('over-kicker');
const overScore = document.getElementById('over-score');
const overBest = document.getElementById('over-best');
const overLayers = document.getElementById('over-layers');
const overPerfects = document.getElementById('over-perfects');
const overCombo = document.getElementById('over-combo');

const introLb = createLeaderboard(GAME_ID, { mount: document.getElementById('intro-lb') });
const overLb = createLeaderboard(GAME_ID, { mount: document.getElementById('over-lb') });

/* ---------------- Tekstur Prosedural Kayu & Space ---------------- */
const WOOD_PALETTE = [
  { base: '#c99762', streak: '#9c6c3b', accent: '#e3be8d' }, // Maple / Oak
  { base: '#b57b48', streak: '#875126', accent: '#d89d68' }, // Cedar
  { base: '#9d6238', streak: '#6c3e1d', accent: '#c48655' }, // Teak
  { base: '#7c4829', streak: '#4f2b14', accent: '#a86b44' }, // Walnut
  { base: '#8e513a', streak: '#5c2f1f', accent: '#b9785d' }, // Rosewood
  { base: '#d6ac76', streak: '#a67b48', accent: '#ecd0a3' }, // Birch
  { base: '#c48c58', streak: '#8e5b2f', accent: '#e0b07f' }, // Sandalwood
];

function makeWoodTexture(idx) {
  const pal = WOOD_PALETTE[idx % WOOD_PALETTE.length];
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, 256, 128);
  let s = (idx + 3) * 16807;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.1 + idx) * 2.6;
    ctx.strokeStyle = rand() > 0.35 ? pal.streak : pal.accent;
    ctx.globalAlpha = 0.1 + rand() * 0.14;
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const woodMaterials = WOOD_PALETTE.map((_, i) =>
  new THREE.MeshStandardMaterial({
    map: makeWoodTexture(i),
    roughness: 0.56,
    metalness: 0.06,
  }),
);

function makeSpaceBackground() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  bg.addColorStop(0, '#070c1e');
  bg.addColorStop(0.5, '#0d142c');
  bg.addColorStop(1, '#1a1030');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  const nebula = (x, y, r, color) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  nebula(190, 140, 260, 'rgba(56, 118, 198, 0.25)');
  nebula(820, 320, 310, 'rgba(138, 72, 186, 0.22)');
  nebula(520, 100, 220, 'rgba(28, 168, 196, 0.14)');
  nebula(180, 400, 200, 'rgba(220, 140, 62, 0.12)');

  let s = 7331;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * 1024;
    const y = rand() * 512;
    const r = rand() < 0.9 ? 0.6 + rand() * 0.9 : 1.5 + rand() * 1.0;
    ctx.globalAlpha = 0.35 + rand() * 0.65;
    ctx.fillStyle = rand() < 0.15 ? '#ffe4b5' : rand() < 0.3 ? '#b8f0ff' : '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- Three.js Scene ---------------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = makeSpaceBackground();

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 140);
const camPos = new THREE.Vector3(7.2, 6.4, 7.2);
const camTarget = new THREE.Vector3(0, 0, 0);

// Pencahayaan hangat + rim cyan lembut
scene.add(new THREE.HemisphereLight(0xcfe5ff, 0x2b1b11, 1.05));
const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.75);
keyLight.position.set(8, 16, 6);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x6ddcff, 0.65);
rimLight.position.set(-8, 6, -7);
scene.add(rimLight);
const warmRim = new THREE.DirectionalLight(0xffbe76, 0.45);
warmRim.position.set(5, -3, -8);
scene.add(warmRim);

// Bintang 3D melayang mengikuti kamera vertikal
const starGeo = new THREE.BufferGeometry();
const STAR_COUNT = 260;
const starPos = new Float32Array(STAR_COUNT * 3);
for (let i = 0; i < STAR_COUNT; i++) {
  starPos[i * 3] = (Math.random() - 0.5) * 38;
  starPos[i * 3 + 1] = (Math.random() - 0.5) * 34;
  starPos[i * 3 + 2] = (Math.random() - 0.5) * 38;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const stars = new THREE.Points(
  starGeo,
  new THREE.PointsMaterial({ color: 0xe6f4ff, size: 0.11, transparent: true, opacity: 0.72, depthWrite: false }),
);
scene.add(stars);

// Planet bercincin jauh di latar ruang angkasa
const planetGroup = new THREE.Group();
planetGroup.position.set(-14, 4, -18);
planetGroup.add(new THREE.Mesh(
  new THREE.SphereGeometry(2.8, 28, 20),
  new THREE.MeshStandardMaterial({ color: 0x3b4d7a, roughness: 0.78, emissive: 0x171d3b, emissiveIntensity: 0.4 }),
));
const pRing = new THREE.Mesh(
  new THREE.RingGeometry(3.6, 5.2, 48),
  new THREE.MeshBasicMaterial({ color: 0xd9a86c, transparent: true, opacity: 0.3, side: THREE.DoubleSide }),
);
pRing.rotation.x = Math.PI * 0.38;
pRing.rotation.y = Math.PI * 0.14;
planetGroup.add(pRing);
scene.add(planetGroup);

// Group menara, blok jatuh, dan efek ring perfect
const towerGroup = new THREE.Group();
scene.add(towerGroup);
const debris = []; // { mesh, vx, vy, vz, rx, ry, rz, life, age }
const fxRings = []; // { mesh, age, dur }

// Pedestal kuningan tipis di bawah balok dasar
const pedestal = new THREE.Mesh(
  new RoundedBoxGeometry(START_W + 0.42, 0.24, START_D + 0.42, 3, 0.06),
  new THREE.MeshStandardMaterial({ color: 0x9c6e32, roughness: 0.35, metalness: 0.78, emissive: 0x2e1a04, emissiveIntensity: 0.25 }),
);
pedestal.position.y = -BLOCK_H / 2 - 0.12;
scene.add(pedestal);

function createBlockMesh({ x, z, w, d, y, colorIdx }) {
  const geo = new RoundedBoxGeometry(w, BLOCK_H, d, 2, 0.045);
  const mat = woodMaterials[colorIdx % woodMaterials.length];
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  return mesh;
}

function spawnPerfectFx(placed, combo) {
  if (reducedMotion) return;
  const count = combo >= 3 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(placed.w + 0.08 + i * 0.12, 0.04, placed.d + 0.08 + i * 0.12));
    const mat = new THREE.LineBasicMaterial({
      color: i === 0 ? 0xffd277 : 0x4be8ff,
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.LineSegments(geo, mat);
    line.position.set(placed.x, placed.y + BLOCK_H / 2, placed.z);
    scene.add(line);
    fxRings.push({ mesh: line, age: 0, dur: 0.45 + i * 0.15 });
  }
}

function spawnDebris(piece, isMiss = false) {
  const mesh = createBlockMesh(piece);
  // Clone material supaya bisa fade-out tanpa mengganggu blok lain.
  mesh.material = mesh.material.clone();
  mesh.material.transparent = true;
  mesh.material.opacity = 1;
  scene.add(mesh);
  const impulse = isMiss ? 1.5 : 2.1;
  debris.push({
    mesh,
    vx: piece.axis === 'x' ? piece.dir * impulse : (Math.random() - 0.5) * 0.4,
    vy: isMiss ? 0.6 : 1.0,
    vz: piece.axis === 'z' ? piece.dir * impulse : (Math.random() - 0.5) * 0.4,
    rx: piece.axis === 'z' ? -piece.dir * 3.2 : (Math.random() - 0.5) * 1.4,
    ry: (Math.random() - 0.5) * 1.8,
    rz: piece.axis === 'x' ? piece.dir * 3.2 : (Math.random() - 0.5) * 1.4,
    age: 0,
    life: isMiss ? 1.9 : 1.4,
  });
}

/* ---------------- Game State ---------------- */
let mode = 'intro'; // intro | play | over
let game = createGame();
let movingMesh = null;
let best = getHighScore(GAME_ID);
let camShake = 0;
let popTimer = 0;
const parallax = { tx: 0, ty: 0, x: 0, y: 0 };

function showPop(text) {
  popEl.textContent = text;
  popEl.classList.add('is-show');
  clearTimeout(popTimer);
  popTimer = setTimeout(() => popEl.classList.remove('is-show'), 650);
}

function clearTower() {
  while (towerGroup.children.length) {
    const ch = towerGroup.children[0];
    ch.geometry?.dispose();
    towerGroup.remove(ch);
  }
  for (const d of debris) {
    scene.remove(d.mesh);
    d.mesh.geometry?.dispose();
    d.mesh.material?.dispose();
  }
  debris.length = 0;
  for (const f of fxRings) {
    scene.remove(f.mesh);
    f.mesh.geometry?.dispose();
    f.mesh.material?.dispose();
  }
  fxRings.length = 0;
  if (movingMesh) {
    scene.remove(movingMesh);
    movingMesh.geometry?.dispose();
    movingMesh = null;
  }
}

function updateHud() {
  hudBest.textContent = String(best);
  hudScore.textContent = String(game.score);
  if (game.combo >= 1) {
    hudCombo.hidden = false;
    hudCombo.textContent = `PERFECT ×${game.combo}`;
  } else {
    hudCombo.hidden = true;
  }
}

function resetGame({ toPlay = true } = {}) {
  clearTower();
  game = createGame();
  const baseMesh = createBlockMesh(game.stack[0]);
  towerGroup.add(baseMesh);

  movingMesh = createBlockMesh(game.moving);
  scene.add(movingMesh);

  camShake = 0;
  updateHud();
  mode = toPlay ? 'play' : 'intro';
  introEl.hidden = toPlay;
  overEl.hidden = true;
  scoreWrap.hidden = !toPlay;
  fitCamera();
}

function handleDrop() {
  if (mode !== 'play') return;
  sharedAudio.unlock();
  const res = dropBlock(game);
  if (res.result === 'over') return;

  if (movingMesh) {
    scene.remove(movingMesh);
    movingMesh.geometry?.dispose();
    movingMesh = null;
  }

  if (res.result === 'miss') {
    sfx.miss();
    camShake = 0.3;
    spawnDebris(res.fallen, true);
    handleGameOver();
    return;
  }

  const placedMesh = createBlockMesh(res.placed);
  towerGroup.add(placedMesh);

  if (res.result === 'perfect') {
    sfx.perfect(game.combo);
    spawnPerfectFx(res.placed, game.combo);
    showPop(res.grew ? `PERFECT ×${game.combo} · LEBAR +` : `PERFECT ×${game.combo}`);
    if (res.grew) sfx.grow();
  } else {
    sfx.slice();
    spawnDebris(res.chopped, false);
  }

  // Bump skor
  hudScore.classList.remove('is-bump');
  void hudScore.offsetWidth;
  hudScore.classList.add('is-bump');
  setTimeout(() => hudScore.classList.remove('is-bump'), 150);

  if (game.moving) {
    movingMesh = createBlockMesh(game.moving);
    scene.add(movingMesh);
  }

  updateHud();
}

async function handleGameOver() {
  mode = 'over';
  const { best: newBest, isNewBest } = await saveHighScore(GAME_ID, game.score);
  best = newBest;
  hudBest.textContent = String(best);

  overKicker.textContent = isNewBest ? 'REKOR BARU!' : 'Menara selesai';
  overScore.textContent = String(game.score);
  overBest.textContent = isNewBest ? '★ Rekor tertinggi baru!' : `Rekor ${best}`;
  overLayers.textContent = String(Math.max(0, game.stack.length - 1));
  overPerfects.textContent = String(game.perfects);
  overCombo.textContent = `×${game.bestCombo}`;

  setTimeout(() => {
    overEl.hidden = false;
    overLb.refresh();
  }, reducedMotion ? 100 : 480);
}

/* ---------------- Sizing & Camera ---------------- */
function fitCamera() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.aspect = aspect;
  camera.fov = aspect < 0.6 ? 48 : aspect < 0.8 ? 44 : 36;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', fitCamera);
window.addEventListener('orientationchange', () => {
  fitCamera();
  window.setTimeout(fitCamera, 120);
});
window.addEventListener('pointermove', (e) => {
  parallax.tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
  parallax.ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (mode === 'play') handleDrop();
});

document.getElementById('btn-start').addEventListener('click', () => {
  sharedAudio.unlock();
  resetGame({ toPlay: true });
});

document.getElementById('btn-again').addEventListener('click', () => {
  sharedAudio.unlock();
  resetGame({ toPlay: true });
});

btnSound.addEventListener('click', () => {
  soundOn = !soundOn;
  btnSound.setAttribute('aria-pressed', String(soundOn));
  soundLabel.textContent = soundOn ? 'Suara' : 'Bisu';
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const k = e.key.toLowerCase();
  if (k === 'm') {
    btnSound.click();
  } else if (k === 'r') {
    if (mode !== 'intro') resetGame({ toPlay: true });
  } else if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    if (mode === 'play') handleDrop();
    else if (mode === 'over' && !overEl.hidden) resetGame({ toPlay: true });
    else if (mode === 'intro') resetGame({ toPlay: true });
  }
});

/* ---------------- Loop Animasi ---------------- */
let lastTime = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
  lastTime = now;

  if (mode === 'play' && game.moving) {
    stepMoving(game, dt);
    if (movingMesh) {
      movingMesh.position.set(game.moving.x, game.moving.y, game.moving.z);
    }
  } else if (mode === 'intro' && movingMesh && game.moving) {
    // Pratinjau pelan saat layar pembuka
    movingMesh.position.x = Math.sin(now * 0.0014) * 1.4;
  }

  // Kamera mengikuti tinggi menara; pull-out saat game over
  const topY = Math.max(0, (game.stack.length - 1) * BLOCK_H);
  const isOver = mode === 'over';
  const pullOut = isOver ? Math.min(18, 8.2 + topY * 0.48) : 7.6;
  const targetY = isOver ? topY * 0.45 : topY;

  parallax.x += (parallax.tx - parallax.x) * Math.min(1, dt * 3.5);
  parallax.y += (parallax.ty - parallax.y) * Math.min(1, dt * 3.5);
  const sx = camShake > 0.005 ? (Math.random() - 0.5) * camShake : 0;
  const sy = camShake > 0.005 ? (Math.random() - 0.5) * camShake : 0;
  camShake *= Math.exp(-dt * 9);

  const px = reducedMotion ? 0 : parallax.x * 0.7;
  const py = reducedMotion ? 0 : parallax.y * 0.35;
  camPos.lerp(new THREE.Vector3(pullOut + px, targetY + (isOver ? 6.2 + topY * 0.28 : 5.4) - py, pullOut - px * 0.5), Math.min(1, dt * 4.5));
  camTarget.lerp(new THREE.Vector3(0, targetY, 0), Math.min(1, dt * 5));
  camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
  camera.lookAt(camTarget);

  // Space backdrop ikut tinggi menara
  stars.position.y = targetY * 0.85;
  planetGroup.position.y = targetY * 0.92 + 4;
  if (!reducedMotion) {
    stars.rotation.y += dt * 0.012;
    planetGroup.rotation.y += dt * 0.04;
  }

  // Debris jatuh dengan gravitasi
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.age += dt;
    if (d.age >= d.life) {
      scene.remove(d.mesh);
      d.mesh.geometry?.dispose();
      d.mesh.material?.dispose();
      debris.splice(i, 1);
      continue;
    }
    d.vy -= 14 * dt;
    d.mesh.position.x += d.vx * dt;
    d.mesh.position.y += d.vy * dt;
    d.mesh.position.z += d.vz * dt;
    d.mesh.rotation.x += d.rx * dt;
    d.mesh.rotation.y += d.ry * dt;
    d.mesh.rotation.z += d.rz * dt;
    d.mesh.material.opacity = Math.max(0, 1 - d.age / d.life);
  }

  // Efek ring perfect membesar & pudar
  for (let i = fxRings.length - 1; i >= 0; i--) {
    const f = fxRings[i];
    f.age += dt;
    if (f.age >= f.dur) {
      scene.remove(f.mesh);
      f.mesh.geometry?.dispose();
      f.mesh.material?.dispose();
      fxRings.splice(i, 1);
      continue;
    }
    const p = f.age / f.dur;
    const s = 1 + p * 0.42;
    f.mesh.scale.set(s, 1, s);
    f.mesh.material.opacity = 1 - p;
  }

  renderer.render(scene, camera);
}

/* ---------------- Boot ---------------- */
resetGame({ toPlay: false });
introLb.refresh();
requestAnimationFrame(animate);
