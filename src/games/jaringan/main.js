import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  N, E, S, W, DIRS,
  TOTAL_LEVELS, HINTS_PER_LEVEL,
  createLevel, createDailyLevel, listLevelSpecs,
  createGameState, evaluateBoard, currentMask, rotateTile, undoMove, resetState,
  findHint, computeScore,
} from './game.js';
import { createAudio } from '../../shared/audio.js';
import { getProgress, saveProgress, saveHighScore } from '../../shared/storage.js';
import { createLeaderboard } from '../../shared/leaderboard.js';

const GAME_ID = 'jaringan';
const TILE_SIZE = 1.0;
const TILE_GAP = 0.09;
const PITCH = TILE_SIZE + TILE_GAP;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- Audio WebAudio khusus Jaringan ---------------- */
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

function playTone(freq, to, dur, type = 'triangle', vol = 0.06, delay = 0) {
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

function playNoise({ dur = 0.04, vol = 0.14, from = 1100, to = 320, q = 0.9, delay = 0 }) {
  const ctx = ac();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const fade = 1 - i / frames;
    data[i] = (Math.random() * 2 - 1) * fade * fade;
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

const sfx = {
  // Suara "tok!" kayu hangat + chime kristal saat arus menyambung.
  click(powerDelta = 0) {
    const jitter = (Math.random() - 0.5) * 40;
    playNoise({ dur: 0.036, vol: 0.2, from: 1200 + jitter, to: 340, q: 0.9 });
    playTone(195 + jitter * 0.4, 92, 0.055, 'triangle', 0.18);
    if (powerDelta > 0) {
      const lift = Math.min(powerDelta, 5) * 45;
      playTone(620 + lift, 860 + lift, 0.12, 'sine', 0.055, 0.028);
    }
  },
  locked() {
    // Ketukan kayu pendek berat (tidak bisa diputar).
    playNoise({ dur: 0.045, vol: 0.14, from: 520, to: 180, q: 0.8 });
    playTone(115, 68, 0.08, 'triangle', 0.16);
  },
  targetLit(count) {
    const f = 660 + count * 110;
    playTone(f, f * 1.25, 0.18, 'sine', 0.075);
    playTone(f * 1.5, f * 1.5, 0.25, 'triangle', 0.048, 0.055);
  },
  hint() {
    playTone(880, 1175, 0.14, 'sine', 0.06);
  },
  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => playTone(n, n, 0.34, 'triangle', 0.075, i * 0.075));
  },
  undo() {
    playNoise({ dur: 0.03, vol: 0.11, from: 800, to: 260, q: 1.0 });
    playTone(280, 190, 0.065, 'sine', 0.055);
  },
};

/* ---------------- DOM Refs ---------------- */
const canvas = document.getElementById('scene');
const elModeKicker = document.getElementById('mode-kicker');
const elLevelTitle = document.getElementById('level-title');
const elStatLevel = document.getElementById('stat-level');
const elStatMoves = document.getElementById('stat-moves');
const elStatTargets = document.getElementById('stat-targets');
const elStatTime = document.getElementById('stat-time');
const elSubtitle = document.getElementById('subtitle-pill');
const elToast = document.getElementById('toast');
const elHintCount = document.getElementById('hint-count');
const elSoundLabel = document.getElementById('sound-label');

const btnLevels = document.getElementById('btn-levels');
const btnSound = document.getElementById('btn-sound');
const btnDaily = document.getElementById('btn-daily');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const btnUndo = document.getElementById('btn-undo');
const btnReset = document.getElementById('btn-reset');
const btnHint = document.getElementById('btn-hint');

const introOverlay = document.getElementById('intro');
const levelsOverlay = document.getElementById('levels-overlay');
const winOverlay = document.getElementById('win-overlay');
const levelsGrid = document.getElementById('levels-grid');
const campaignSummary = document.getElementById('campaign-summary');

const winKicker = document.getElementById('win-kicker');
const winTitle = document.getElementById('win-title');
const winStars = document.getElementById('win-stars');
const winMoves = document.getElementById('win-moves');
const winPar = document.getElementById('win-par');
const winTime = document.getElementById('win-time');
const winScore = document.getElementById('win-score');
const winTotal = document.getElementById('win-total');
const btnWinNext = document.getElementById('btn-win-next');

const introLb = createLeaderboard(GAME_ID, { mount: document.getElementById('intro-lb') });
const winLb = createLeaderboard(GAME_ID, { mount: document.getElementById('win-lb') });

/* ---------------- Three.js Setup ---------------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

// Tekstur prosedural kayu (tanpa file gambar eksternal)
function makeWoodTexture({ base, streak, accent, seed = 1, repeatX = 1, repeatY = 1 }) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Serat kayu bergelombang halus
  let s = seed * 16807;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.08 + seed) * 3.2;
    const alpha = 0.08 + rand() * 0.14;
    ctx.strokeStyle = rand() > 0.35 ? streak : accent;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
    ctx.stroke();
  }
  // Sedikit bintik serat mikro
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = '#000';
  for (let i = 0; i < 420; i++) {
    ctx.fillRect(rand() * 256, rand() * 256, 6 + rand() * 14, 1);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

// Background nebula luar angkasa statis (mirip vibe ludo / hub)
function makeSpaceBackground() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  bg.addColorStop(0, '#070c1e');
  bg.addColorStop(0.5, '#0b1228');
  bg.addColorStop(1, '#140e28');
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
  nebula(210, 140, 260, 'rgba(56, 118, 198, 0.24)');
  nebula(790, 340, 300, 'rgba(138, 72, 186, 0.22)');
  nebula(540, 110, 210, 'rgba(28, 168, 196, 0.14)');
  nebula(160, 410, 220, 'rgba(220, 140, 62, 0.1)');

  let s = 4242;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * 1024;
    const y = rand() * 512;
    const r = rand() < 0.9 ? 0.6 + rand() * 0.9 : 1.6 + rand() * 0.9;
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

const scene = new THREE.Scene();
scene.background = makeSpaceBackground();

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
const baseCamPos = new THREE.Vector3(0, 10, 7.2);
const targetCamPos = baseCamPos.clone();
const lookTarget = new THREE.Vector3(0, 0, 0.15);

// Pencahayaan hangat buat kayu di ruang angkasa + rim cyan halus
scene.add(new THREE.HemisphereLight(0xcfe5ff, 0x2a1a10, 1.05));
const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.75);
keyLight.position.set(6, 12, 7);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x6ddcff, 0.72);
rimLight.position.set(-7, 5, -5);
scene.add(rimLight);

const warmRim = new THREE.DirectionalLight(0xffbe76, 0.45);
warmRim.position.set(6, 3, -6);
scene.add(warmRim);

// Bintang 3D melayang pelan di sekitar papan kayu
const starGeo = new THREE.BufferGeometry();
const STAR_COUNT = 260;
const starPos = new Float32Array(STAR_COUNT * 3);
for (let i = 0; i < STAR_COUNT; i++) {
  starPos[i * 3] = (Math.random() - 0.5) * 38;
  starPos[i * 3 + 1] = -7 + Math.random() * 14;
  starPos[i * 3 + 2] = (Math.random() - 0.5) * 32 - 3;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starMat = new THREE.PointsMaterial({
  color: 0xdff2ff,
  size: 0.11,
  transparent: true,
  opacity: 0.75,
  depthWrite: false,
});
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// Group papan aktif & partikel percikan
const boardGroup = new THREE.Group();
scene.add(boardGroup);

// Planet bercincin jauh di latar ruang angkasa (ringan & tidak mengganggu papan)
const planetGroup = new THREE.Group();
planetGroup.position.set(-10.5, 1.8, -14);
const planetBody = new THREE.Mesh(
  new THREE.SphereGeometry(2.1, 28, 20),
  new THREE.MeshStandardMaterial({ color: 0x3b4d7a, roughness: 0.78, metalness: 0.08, emissive: 0x161d3a, emissiveIntensity: 0.4 }),
);
planetGroup.add(planetBody);
const planetRing = new THREE.Mesh(
  new THREE.RingGeometry(2.8, 4.1, 48),
  new THREE.MeshBasicMaterial({ color: 0xd9a86c, transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
);
planetRing.rotation.x = Math.PI * 0.38;
planetRing.rotation.y = Math.PI * 0.12;
planetGroup.add(planetRing);
scene.add(planetGroup);

// Meteor / shooting star sesekali melintas di latar space
const meteorGeo = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(-2.4, 0.7, 0),
]);
const meteorMat = new THREE.LineBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0 });
const meteor = new THREE.Line(meteorGeo, meteorMat);
scene.add(meteor);
const meteorState = { active: false, cooldown: 5, t: 0, dur: 1.1, x: 0, y: 0, z: -12, vx: 12, vy: -3.5 };

// Grup bola energi yang mengalir di dalam pipa menyala
const flowGroup = new THREE.Group();
scene.add(flowGroup);
const flowBeadGeo = new THREE.SphereGeometry(0.068, 10, 8);
const flowBeadMat = new THREE.MeshBasicMaterial({ color: 0xdffbff });
let flowEdges = []; // { ax, az, bx, bz, phase, speed, mesh }

const hoverFrame = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(TILE_SIZE + 0.05, 0.22, TILE_SIZE + 0.05)),
  new THREE.LineBasicMaterial({ color: 0x4be8ff, transparent: true, opacity: 0.92 }),
);
hoverFrame.visible = false;
scene.add(hoverFrame);

const hintRing = new THREE.Mesh(
  new THREE.RingGeometry(0.46, 0.57, 32),
  new THREE.MeshBasicMaterial({ color: 0xffcf70, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
);
hintRing.rotation.x = -Math.PI / 2;
hintRing.visible = false;
scene.add(hintRing);

// Sistem partikel sederhana saat inti menyala / menang
const burstParticles = [];
const burstGeo = new THREE.OctahedronGeometry(0.065, 0);
function spawnBurst(x, y, z, color, count = 16) {
  if (reducedMotion) return;
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(burstGeo, mat);
    mesh.position.set(x, y, z);
    const ang = Math.random() * Math.PI * 2;
    const spd = 1.2 + Math.random() * 2.6;
    scene.add(mesh);
    burstParticles.push({
      mesh,
      vx: Math.cos(ang) * spd,
      vy: 1.6 + Math.random() * 2.8,
      vz: Math.sin(ang) * spd,
      life: 0.7 + Math.random() * 0.45,
      age: 0,
    });
  }
}

/* ---------------- Material & Geometri Ubin ---------------- */
const geoPad = new RoundedBoxGeometry(TILE_SIZE, 0.16, TILE_SIZE, 3, 0.05);
const geoEmptyPad = new RoundedBoxGeometry(TILE_SIZE * 0.94, 0.08, TILE_SIZE * 0.94, 2, 0.04);
const geoHub = new THREE.CylinderGeometry(0.16, 0.175, 0.11, 20);
const geoPipeArm = new RoundedBoxGeometry(0.22, 0.1, 0.52, 2, 0.03);
const geoBolt = new THREE.CylinderGeometry(0.048, 0.048, 0.06, 8);
const geoSourceCrystal = new THREE.OctahedronGeometry(0.2, 0);
const geoTargetRing = new THREE.TorusGeometry(0.24, 0.048, 12, 28);
const geoTargetGem = new THREE.OctahedronGeometry(0.12, 0);

const texOak = makeWoodTexture({ base: '#c79660', streak: '#9c6c3b', accent: '#dfba89', seed: 3 });
const texTeak = makeWoodTexture({ base: '#7d4f2c', streak: '#523017', accent: '#a26b3f', seed: 7 });
const texWalnut = makeWoodTexture({ base: '#4d2f1a', streak: '#2e1a0c', accent: '#6d4528', seed: 11, repeatX: 2, repeatY: 2 });
const texCedar = makeWoodTexture({ base: '#341e11', streak: '#1e1008', accent: '#4d2f1b', seed: 17 });

const matPad = new THREE.MeshStandardMaterial({ map: texOak, roughness: 0.62, metalness: 0.04 });
const matPadLocked = new THREE.MeshStandardMaterial({ map: texTeak, roughness: 0.52, metalness: 0.12 });
const matEmpty = new THREE.MeshStandardMaterial({ map: texCedar, roughness: 0.85, metalness: 0.02 });
const matBolt = new THREE.MeshStandardMaterial({ color: 0xe6b45f, roughness: 0.26, metalness: 0.86, emissive: 0x452d08, emissiveIntensity: 0.25 });
const matBoardBase = new THREE.MeshStandardMaterial({ map: texWalnut, roughness: 0.58, metalness: 0.06 });
const matBoardTrim = new THREE.MeshStandardMaterial({ color: 0xb9823a, emissive: 0x3b2205, emissiveIntensity: 0.22, roughness: 0.34, metalness: 0.78 });

const COLOR_OFF = new THREE.Color(0x4a3d36);
const COLOR_ON = new THREE.Color(0x36ecff);
const COLOR_EMISSIVE_OFF = new THREE.Color(0x000000);
const COLOR_EMISSIVE_ON = new THREE.Color(0x16c9f0);
const COLOR_TARGET_ON = new THREE.Color(0xffc95e);

/* ---------------- State Game ---------------- */
let progress = { bestByLevel: {}, dailyBest: {}, lastLevel: 1 };
let isDailyMode = false;
let currentLevelId = 1;
let level = null;
let state = null;
let lastEval = null;
let elapsedSec = 0;
let timerActive = false;
let solvedLocked = false;
let hintsLeft = HINTS_PER_LEVEL;
let tileEntries = []; // flat array of { r, c, root, pipeGroup, pipeMat, targetRing, targetGem, targetMat, sourceCrystal, visualAngle, targetAngle, pop, shake, powerDelay, isPowered, targetPower }
let tileMeshes = [];
let hoverCell = null;
let victoryPulse = 0;
const parallax = { targetX: 0, targetY: 0, x: 0, y: 0 };

/* ---------------- Helper UI ---------------- */
let toastTimer = 0;
function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.remove('is-show'), 1800);
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function totalCampaignStats() {
  let score = 0;
  let stars = 0;
  for (let i = 1; i <= TOTAL_LEVELS; i++) {
    const rec = progress.bestByLevel[i];
    if (rec) {
      score += rec.score || 0;
      stars += rec.stars || 0;
    }
  }
  const dailyBonus = Object.values(progress.dailyBest || {}).reduce(
    (acc, r) => acc + Math.round((r?.score || 0) * 0.25),
    0,
  );
  return { score: score + dailyBonus, stars };
}

function updateHud() {
  elModeKicker.textContent = isDailyMode ? 'Tantangan Harian · 3D' : `Puzzle · ${level.rows}×${level.cols}`;
  elLevelTitle.textContent = level.title;
  elStatLevel.textContent = isDailyMode ? 'HARIAN' : `${String(currentLevelId).padStart(2, '0')}/${TOTAL_LEVELS}`;
  elStatMoves.textContent = `${state.moves}/${state.par}`;
  elStatMoves.style.color = state.moves <= state.par ? '#f7f0e4' : '#f0be67';
  elStatTargets.textContent = `${lastEval.targetsPowered}/${lastEval.targetsTotal}`;
  elStatTargets.style.color = lastEval.targetsPowered === lastEval.targetsTotal ? '#4be8ff' : '#f7f0e4';
  elStatTime.textContent = fmtTime(elapsedSec);
  elHintCount.textContent = String(hintsLeft);
  btnHint.disabled = hintsLeft <= 0 || solvedLocked;
  btnUndo.disabled = state.history.length === 0 || solvedLocked;
  btnPrev.disabled = isDailyMode || currentLevelId <= 1;
  btnNext.disabled = isDailyMode || currentLevelId >= TOTAL_LEVELS;
  btnDaily.classList.toggle('is-active', isDailyMode);
  if (level.subtitle) {
    elSubtitle.textContent = level.subtitle;
    elSubtitle.hidden = false;
  } else {
    elSubtitle.hidden = true;
  }
}

/* ---------------- Bangun Papan 3D ---------------- */
function cellToWorld(r, c, rows, cols) {
  return {
    x: (c - (cols - 1) / 2) * PITCH,
    z: (r - (rows - 1) / 2) * PITCH,
  };
}

function clearBoard() {
  for (const e of tileEntries) {
    e.pipeMat?.dispose();
    e.targetMat?.dispose();
  }
  while (boardGroup.children.length) {
    const ch = boardGroup.children[0];
    boardGroup.remove(ch);
  }
  while (flowGroup.children.length) {
    flowGroup.remove(flowGroup.children[0]);
  }
  flowEdges = [];
  tileEntries = [];
  tileMeshes = [];
  hoverCell = null;
  hoverFrame.visible = false;
  hintRing.visible = false;
}

// Bangun ulang daftar edge BFS dari sumber ke setiap sel teraliri untuk bola energi berjalan.
function rebuildFlowBeads(ev) {
  while (flowGroup.children.length) {
    flowGroup.remove(flowGroup.children[0]);
  }
  flowEdges = [];
  if (reducedMotion || !state || !ev) return;

  const { rows, cols, cells } = state;
  const seen = new Set();
  const queue = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cells[r][c].isSource) {
        seen.add(`${r},${c}`);
        queue.push([r, c]);
      }
    }
  }

  let idx = 0;
  while (queue.length) {
    const [r, c] = queue.shift();
    const m = currentMask(cells[r][c]);
    const a = cellToWorld(r, c, rows, cols);
    for (const d of DIRS) {
      if (!(m & d.bit)) continue;
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const key = `${nr},${nc}`;
      if (seen.has(key) || !ev.powered[nr][nc]) continue;
      if (!(currentMask(cells[nr][nc]) & d.opp)) continue;
      seen.add(key);
      queue.push([nr, nc]);

      const b = cellToWorld(nr, nc, rows, cols);
      const mesh = new THREE.Mesh(flowBeadGeo, flowBeadMat);
      mesh.position.set(a.x, 0.195, a.z);
      flowGroup.add(mesh);
      flowEdges.push({
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        phase: (idx * 0.27) % 1,
        speed: 1.05 + (idx % 3) * 0.12,
        mesh,
      });
      idx++;
    }
  }
}

function buildPipeMesh(solutionMask, pipeMat) {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(geoHub, pipeMat);
  hub.position.y = 0.055;
  g.add(hub);

  const arms = [
    { bit: N, x: 0, z: -0.25, ry: 0 },
    { bit: E, x: 0.25, z: 0, ry: -Math.PI / 2 },
    { bit: S, x: 0, z: 0.25, ry: Math.PI },
    { bit: W, x: -0.25, z: 0, ry: Math.PI / 2 },
  ];
  for (const a of arms) {
    if (!(solutionMask & a.bit)) continue;
    const arm = new THREE.Mesh(geoPipeArm, pipeMat);
    arm.position.set(a.x, 0.055, a.z);
    arm.rotation.y = a.ry;
    g.add(arm);
  }
  return g;
}

function buildBoard3D() {
  clearBoard();
  const { rows, cols, cells } = state;
  const boardW = cols * PITCH + 0.56;
  const boardD = rows * PITCH + 0.56;

  // Base tray
  const baseGeo = new RoundedBoxGeometry(boardW, 0.34, boardD, 4, 0.12);
  const base = new THREE.Mesh(baseGeo, matBoardBase);
  base.position.y = -0.22;
  boardGroup.add(base);

  const trimGeo = new RoundedBoxGeometry(boardW + 0.14, 0.09, boardD + 0.14, 3, 0.04);
  const trim = new THREE.Mesh(trimGeo, matBoardTrim);
  trim.position.y = -0.34;
  boardGroup.add(trim);

  // Corner bolts di tray papan
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(geoBolt, matBolt);
      post.scale.set(1.25, 1.4, 1.25);
      post.position.set(sx * (boardW / 2 - 0.18), -0.02, sz * (boardD / 2 - 0.18));
      boardGroup.add(post);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cells[r][c];
      const { x, z } = cellToWorld(r, c, rows, cols);
      const root = new THREE.Group();
      root.position.set(x, 0, z);
      boardGroup.add(root);

      if (cell.kind === 'empty') {
        const emptyPad = new THREE.Mesh(geoEmptyPad, matEmpty);
        emptyPad.position.y = -0.05;
        root.add(emptyPad);
        continue;
      }

      const pad = new THREE.Mesh(geoPad, cell.locked ? matPadLocked : matPad);
      pad.position.y = -0.02;
      pad.userData = { r, c };
      root.add(pad);
      tileMeshes.push(pad);

      // Baut emas untuk tile terkunci
      if (cell.locked) {
        for (const sx of [-0.36, 0.36]) {
          for (const sz of [-0.36, 0.36]) {
            const bolt = new THREE.Mesh(geoBolt, matBolt);
            bolt.position.set(sx, 0.08, sz);
            root.add(bolt);
          }
        }
      }

      const pipeMat = new THREE.MeshStandardMaterial({
        color: COLOR_OFF.clone(),
        emissive: COLOR_EMISSIVE_OFF.clone(),
        emissiveIntensity: 0,
        roughness: 0.32,
        metalness: 0.65,
      });

      const pipeGroup = buildPipeMesh(cell.solutionMask, pipeMat);
      pipeGroup.position.y = 0.06;
      const startAngle = -cell.rot * (Math.PI / 2);
      pipeGroup.rotation.y = startAngle;
      root.add(pipeGroup);

      let sourceCrystal = null;
      let targetRing = null;
      let targetGem = null;
      let targetMat = null;

      if (cell.isSource) {
        sourceCrystal = new THREE.Mesh(
          geoSourceCrystal,
          new THREE.MeshStandardMaterial({
            color: 0xa6f7ff,
            emissive: 0x26dcff,
            emissiveIntensity: 1.35,
            roughness: 0.15,
            metalness: 0.25,
          }),
        );
        sourceCrystal.position.y = 0.42;
        root.add(sourceCrystal);
      }

      if (cell.isTarget) {
        targetMat = new THREE.MeshStandardMaterial({
          color: 0x5c4f44,
          emissive: 0x000000,
          emissiveIntensity: 0,
          roughness: 0.28,
          metalness: 0.72,
        });
        targetRing = new THREE.Mesh(geoTargetRing, targetMat);
        targetRing.rotation.x = Math.PI / 2;
        targetRing.position.y = 0.19;
        root.add(targetRing);

        targetGem = new THREE.Mesh(geoTargetGem, targetMat);
        targetGem.position.y = 0.34;
        root.add(targetGem);
      }

      const srcDist = Math.abs(r - level.source.r) + Math.abs(c - level.source.c);
      if (!reducedMotion) {
        root.position.y = 1.4;
        root.scale.set(0.01, 0.01, 0.01);
      }

      tileEntries.push({
        r,
        c,
        root,
        pipeGroup,
        pipeMat,
        targetRing,
        targetGem,
        targetMat,
        sourceCrystal,
        visualAngle: startAngle,
        targetAngle: startAngle,
        pop: 0,
        shake: 0,
        introDelay: reducedMotion ? 0 : srcDist * 0.048,
        intro: reducedMotion ? 1 : 0,
        glow: lastEval.powered[r][c] ? 1 : 0,
        targetGlow: lastEval.powered[r][c] ? 1 : 0,
        glowDelay: 0,
        isTargetLit: cell.isTarget && lastEval.powered[r][c],
      });
    }
  }

  fitCamera();
}

function fitCamera() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();

  const spanX = state ? state.cols * PITCH + 0.9 : 5;
  const spanZ = state ? state.rows * PITCH + 0.9 : 5;
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);

  // Sisakan ruang vertikal untuk HUD atas & dock bawah (lebih lega di portrait/landscape HP).
  const vFactor = camera.aspect < 0.85 ? 1.54 : h < 500 ? 1.52 : 1.38;
  const distV = (spanZ * 0.92) / (2 * Math.tan(vFov / 2)) * vFactor;
  const distH = (spanX * 0.92) / (2 * Math.tan(hFov / 2)) * (camera.aspect < 0.85 ? 1.18 : 1.24);
  const dist = Math.max(distV, distH, 6.2);

  baseCamPos.set(0, dist * 0.84, dist * 0.56);
  targetCamPos.copy(baseCamPos);
  camera.position.copy(baseCamPos);
  camera.lookAt(lookTarget);
}

/* ---------------- Apply Evaluasi Energi ---------------- */
function applyEnergyVisuals(ev, animateWave = true) {
  for (const e of tileEntries) {
    const on = ev.powered[e.r][e.c];
    const dist = ev.dist[e.r][e.c];
    e.targetGlow = on ? 1 : 0;
    e.glowDelay = animateWave && on && dist > 0 ? Math.min(0.32, dist * 0.042) : 0;
    if (!animateWave) e.glow = e.targetGlow;

    const wasLit = e.isTargetLit;
    e.isTargetLit = Boolean(e.targetRing && on);
    if (animateWave && e.isTargetLit && !wasLit) {
      const { x, z } = cellToWorld(e.r, e.c, state.rows, state.cols);
      spawnBurst(x, 0.35, z, 0xf59e0b, 18);
    }
  }

  if (state.hintCell) {
    const { x, z } = cellToWorld(state.hintCell.r, state.hintCell.c, state.rows, state.cols);
    hintRing.position.set(x, 0.17, z);
    hintRing.visible = true;
  } else {
    hintRing.visible = false;
  }
  rebuildFlowBeads(ev);
}

/* ---------------- Memuat Level ---------------- */
function loadLevel(id, { daily = false, keepIntro = false } = {}) {
  isDailyMode = daily;
  if (!daily) {
    currentLevelId = Math.max(1, Math.min(TOTAL_LEVELS, id));
    progress.lastLevel = currentLevelId;
    saveProgress(GAME_ID, progress);
  }
  level = daily ? createDailyLevel() : createLevel(currentLevelId);
  state = createGameState(level);
  lastEval = evaluateBoard(state);
  elapsedSec = 0;
  solvedLocked = false;
  hintsLeft = HINTS_PER_LEVEL;
  victoryPulse = 0;

  buildBoard3D();
  applyEnergyVisuals(lastEval, false);
  updateHud();
  winOverlay.hidden = true;
  if (!keepIntro) {
    introOverlay.hidden = true;
    levelsOverlay.hidden = true;
    timerActive = true;
  }
}

function getEntry(r, c) {
  return tileEntries.find((e) => e.r === r && e.c === c);
}

/* ---------------- Interaksi Klik / Tap ---------------- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function pickTile(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(tileMeshes, false);
  if (!hits.length) return null;
  return hits[0].object.userData;
}

function handleTileClick(r, c, delta = 1) {
  if (solvedLocked || !introOverlay.hidden || !levelsOverlay.hidden || !winOverlay.hidden) return;
  sharedAudio.unlock();
  const res = rotateTile(state, r, c, delta);
  const entry = getEntry(r, c);
  if (!res.ok) {
    if (res.reason === 'locked') {
      if (entry) entry.shake = 1;
      sfx.locked();
      showToast('Ubin terkunci');
    }
    return;
  }

  timerActive = true;
  if (entry) {
    entry.targetAngle -= res.delta * (Math.PI / 2);
    entry.pop = 1;
  }

  const prevTargets = lastEval.targetsPowered;
  lastEval = res.eval;
  const powerDelta = res.nextPowered - res.prevPowered;
  sfx.click(powerDelta);
  if (res.nextTargets > prevTargets) {
    sfx.targetLit(res.nextTargets);
  }

  applyEnergyVisuals(lastEval, true);
  updateHud();

  if (lastEval.solved) {
    handleWin();
  }
}

async function handleWin() {
  solvedLocked = true;
  timerActive = false;
  victoryPulse = 1;
  sfx.win();

  for (const e of tileEntries) {
    if (e.targetRing || e.sourceCrystal) {
      const { x, z } = cellToWorld(e.r, e.c, state.rows, state.cols);
      spawnBurst(x, 0.45, z, e.sourceCrystal ? 0x06b6d4 : 0xf59e0b, 26);
    }
  }

  const { stars, score } = computeScore({
    rows: state.rows,
    cols: state.cols,
    moves: state.moves,
    par: state.par,
    elapsedSec,
    hintsUsed: state.hintsUsed,
  });

  if (isDailyMode) {
    const key = String(level.seed);
    const prev = progress.dailyBest[key];
    if (!prev || score > prev.score) {
      progress.dailyBest[key] = { score, stars, moves: state.moves };
    }
  } else {
    const prev = progress.bestByLevel[currentLevelId];
    if (!prev || score > prev.score || stars > prev.stars) {
      progress.bestByLevel[currentLevelId] = {
        score: Math.max(score, prev?.score || 0),
        stars: Math.max(stars, prev?.stars || 0),
        moves: prev ? Math.min(state.moves, prev.moves) : state.moves,
      };
    }
  }
  await saveProgress(GAME_ID, progress);

  const totals = totalCampaignStats();
  await saveHighScore(GAME_ID, totals.score);

  winKicker.textContent = isDailyMode ? 'Tantangan harian selesai' : `Level ${String(currentLevelId).padStart(2, '0')} selesai`;
  winTitle.textContent = stars === 3 ? 'Sempurna!' : 'Energi Aktif!';
  winStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  winMoves.textContent = String(state.moves);
  winPar.textContent = String(state.par);
  winTime.textContent = fmtTime(elapsedSec);
  winScore.textContent = String(score);
  winTotal.textContent = `Total skor kampanye: ${totals.score} · ${totals.stars}/${TOTAL_LEVELS * 3} bintang`;
  btnWinNext.textContent = isDailyMode
    ? 'Lanjut Kampanye →'
    : currentLevelId < TOTAL_LEVELS
      ? 'Level Berikutnya →'
      : 'Main Ulang Kampanye';

  setTimeout(() => {
    winOverlay.hidden = false;
    winLb.refresh();
  }, reducedMotion ? 80 : 580);
}

/* ---------------- Render Pilih Level ---------------- */
function renderLevelGrid() {
  const specs = listLevelSpecs();
  const totals = totalCampaignStats();
  campaignSummary.textContent = `Total skor: ${totals.score} · ${totals.stars}/${TOTAL_LEVELS * 3} bintang`;
  levelsGrid.innerHTML = '';
  for (const s of specs) {
    const rec = progress.bestByLevel[s.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'jr-lvl' + (!isDailyMode && s.id === currentLevelId ? ' is-current' : '');
    const st = rec?.stars || 0;
    btn.innerHTML = `
      <span class="jr-lvl__num">${String(s.id).padStart(2, '0')}</span>
      <span class="jr-lvl__meta">${s.size}×${s.size} · ${s.targets} inti</span>
      <span class="jr-lvl__stars ${st ? '' : 'is-empty'}">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span>
    `;
    btn.addEventListener('click', () => {
      loadLevel(s.id, { daily: false });
    });
    levelsGrid.appendChild(btn);
  }
}

/* ---------------- Event Listeners ---------------- */
canvas.addEventListener('pointermove', (e) => {
  parallax.targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
  parallax.targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
  if (!introOverlay.hidden || !levelsOverlay.hidden || !winOverlay.hidden || solvedLocked) {
    hoverFrame.visible = false;
    canvas.style.cursor = 'default';
    return;
  }
  const hit = pickTile(e.clientX, e.clientY);
  if (!hit) {
    hoverCell = null;
    hoverFrame.visible = false;
    canvas.style.cursor = 'default';
    return;
  }
  hoverCell = hit;
  const cell = state.cells[hit.r][hit.c];
  const { x, z } = cellToWorld(hit.r, hit.c, state.rows, state.cols);
  hoverFrame.position.set(x, 0.04, z);
  hoverFrame.material.color.setHex(cell.locked ? 0xf0be67 : 0x4be8ff);
  hoverFrame.visible = true;
  canvas.style.cursor = cell.locked ? 'not-allowed' : 'pointer';
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
  const hit = pickTile(e.clientX, e.clientY);
  if (!hit) return;
  const isCCW = e.button === 2 || e.shiftKey;
  handleTileClick(hit.r, hit.c, isCCW ? -1 : 1);
});

window.addEventListener('resize', fitCamera);
window.addEventListener('orientationchange', () => {
  fitCamera();
  window.setTimeout(fitCamera, 120);
});

document.getElementById('btn-start').addEventListener('click', () => {
  sharedAudio.unlock();
  introOverlay.hidden = true;
  timerActive = true;
});

document.getElementById('btn-intro-daily').addEventListener('click', () => {
  sharedAudio.unlock();
  loadLevel(1, { daily: true });
});

document.getElementById('btn-intro-levels').addEventListener('click', () => {
  renderLevelGrid();
  introOverlay.hidden = true;
  levelsOverlay.hidden = false;
});

btnLevels.addEventListener('click', () => {
  renderLevelGrid();
  levelsOverlay.hidden = false;
  timerActive = false;
});

document.getElementById('btn-close-levels').addEventListener('click', () => {
  levelsOverlay.hidden = true;
  if (!solvedLocked && introOverlay.hidden && winOverlay.hidden) timerActive = true;
});

btnSound.addEventListener('click', () => {
  soundOn = !soundOn;
  btnSound.setAttribute('aria-pressed', String(soundOn));
  elSoundLabel.textContent = soundOn ? 'Suara' : 'Bisu';
});

btnDaily.addEventListener('click', () => {
  loadLevel(currentLevelId, { daily: !isDailyMode });
});

btnPrev.addEventListener('click', () => {
  if (!isDailyMode && currentLevelId > 1) loadLevel(currentLevelId - 1);
});

btnNext.addEventListener('click', () => {
  if (!isDailyMode && currentLevelId < TOTAL_LEVELS) loadLevel(currentLevelId + 1);
});

btnUndo.addEventListener('click', () => {
  if (solvedLocked) return;
  const u = undoMove(state);
  if (!u) return;
  const entry = getEntry(u.r, u.c);
  if (entry) {
    entry.targetAngle += u.delta * (Math.PI / 2);
    entry.pop = 0.7;
  }
  sfx.undo();
  lastEval = u.eval;
  applyEnergyVisuals(lastEval, true);
  updateHud();
});

btnReset.addEventListener('click', () => {
  if (solvedLocked && !winOverlay.hidden) return;
  lastEval = resetState(state, level);
  solvedLocked = false;
  elapsedSec = 0;
  hintsLeft = HINTS_PER_LEVEL;
  for (const e of tileEntries) {
    const rot = state.cells[e.r][e.c].rot;
    e.targetAngle = -rot * (Math.PI / 2);
    e.pop = 0.4;
  }
  applyEnergyVisuals(lastEval, false);
  updateHud();
  showToast('Papan direset');
});

btnHint.addEventListener('click', () => {
  if (solvedLocked || hintsLeft <= 0) return;
  const h = findHint(state);
  if (!h) {
    showToast('Semua jalur utama sudah pas');
    return;
  }
  hintsLeft -= 1;
  state.hintsUsed += 1;
  state.hintCell = { r: h.r, c: h.c };
  sfx.hint();
  const { x, z } = cellToWorld(h.r, h.c, state.rows, state.cols);
  hintRing.position.set(x, 0.17, z);
  hintRing.visible = true;
  updateHud();
  showToast(`Putar ubin bertanda emas (${h.turns}×)`);
});

btnWinNext.addEventListener('click', () => {
  if (isDailyMode) {
    loadLevel(currentLevelId, { daily: false });
  } else if (currentLevelId < TOTAL_LEVELS) {
    loadLevel(currentLevelId + 1, { daily: false });
  } else {
    loadLevel(1, { daily: false });
  }
});

document.getElementById('btn-win-retry').addEventListener('click', () => {
  loadLevel(currentLevelId, { daily: isDailyMode });
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const k = e.key.toLowerCase();
  if (k === 'm') btnSound.click();
  else if (k === 'l') {
    if (levelsOverlay.hidden) btnLevels.click();
    else document.getElementById('btn-close-levels').click();
  } else if (!introOverlay.hidden || !levelsOverlay.hidden || !winOverlay.hidden) return;
  else if (k === 'z') btnUndo.click();
  else if (k === 'r') btnReset.click();
  else if (k === 'h') btnHint.click();
  else if (k === 'arrowleft') btnPrev.click();
  else if (k === 'arrowright') btnNext.click();
});

/* ---------------- Loop Animasi ---------------- */
let lastTime = 0;
let accumTime = 0;
let lastHudSec = -1;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
  lastTime = now;
  accumTime += dt;

  if (timerActive && !solvedLocked) {
    elapsedSec += dt;
    const secInt = Math.floor(elapsedSec);
    if (secInt !== lastHudSec) {
      lastHudSec = secInt;
      elStatTime.textContent = fmtTime(elapsedSec);
    }
  }

  // Gerak halus partikel latar & planet jauh
  if (!reducedMotion) {
    stars.rotation.y += dt * 0.014;
    planetGroup.rotation.y += dt * 0.05;
    // Shooting star sesekali melintas
    if (!meteorState.active) {
      meteorState.cooldown -= dt;
      if (meteorState.cooldown <= 0) {
        meteorState.active = true;
        meteorState.t = 0;
        meteorState.x = -14 + Math.random() * 6;
        meteorState.y = 4.5 + Math.random() * 3.5;
        meteorState.z = -12 - Math.random() * 6;
        meteor.position.set(meteorState.x, meteorState.y, meteorState.z);
      }
    } else {
      meteorState.t += dt;
      const p = meteorState.t / meteorState.dur;
      if (p >= 1) {
        meteorState.active = false;
        meteorState.cooldown = 6 + Math.random() * 8;
        meteorMat.opacity = 0;
      } else {
        meteor.position.x = meteorState.x + meteorState.vx * meteorState.t;
        meteor.position.y = meteorState.y + meteorState.vy * meteorState.t;
        meteorMat.opacity = Math.sin(p * Math.PI) * 0.75;
      }
    }
  }

  // Transisi kamera lembut (victory zoom-in + parallax mouse halus)
  const zoomMul = solvedLocked ? 0.9 : 1.0;
  const px = reducedMotion ? 0 : parallax.targetX * 0.65;
  const py = reducedMotion ? 0 : parallax.targetY * 0.35;
  parallax.x += (px - parallax.x) * Math.min(1, dt * 4);
  parallax.y += (py - parallax.y) * Math.min(1, dt * 4);
  targetCamPos.set(
    baseCamPos.x * zoomMul + parallax.x,
    baseCamPos.y * zoomMul - parallax.y * 0.4,
    baseCamPos.z * zoomMul + parallax.y * 0.6,
  );
  camera.position.lerp(targetCamPos, Math.min(1, dt * 3.5));
  camera.lookAt(lookTarget);

  if (victoryPulse > 0) {
    victoryPulse = Math.max(0, victoryPulse - dt * 1.1);
  }

  // Update bola energi yang mengalir di sepanjang pipa menyala
  for (const f of flowEdges) {
    const tFlow = (accumTime * f.speed + f.phase) % 1;
    f.mesh.position.set(
      f.ax + (f.bx - f.ax) * tFlow,
      0.195 + Math.sin(tFlow * Math.PI) * 0.015,
      f.az + (f.bz - f.az) * tFlow,
    );
    const sc = 0.78 + Math.sin(tFlow * Math.PI) * 0.42;
    f.mesh.scale.setScalar(sc);
  }

  // Animasi tiap ubin
  const rotLerp = reducedMotion ? 1 : Math.min(1, dt * 18);
  for (const e of tileEntries) {
    // Staggered intro drop-in saat ganti level
    if (e.intro < 1) {
      if (e.introDelay > 0) {
        e.introDelay = Math.max(0, e.introDelay - dt);
        continue;
      }
      e.intro = Math.min(1, e.intro + dt * 3.8);
      const back = 1 + 2.2 * Math.pow(e.intro - 1, 3) + 1.2 * Math.pow(e.intro - 1, 2);
      e.root.scale.setScalar(Math.max(0.01, back));
      e.root.position.y = (1 - Math.min(1, back)) * 1.1;
    } else {
      e.root.scale.setScalar(1);
    }

    e.visualAngle += (e.targetAngle - e.visualAngle) * rotLerp;
    e.pipeGroup.rotation.y = e.visualAngle;

    if (e.intro >= 1) {
      if (e.pop > 0) {
        e.pop = Math.max(0, e.pop - dt * 5.2);
        e.root.position.y = Math.sin(e.pop * Math.PI) * 0.09;
      } else {
        e.root.position.y = 0;
      }
    }

    if (e.shake > 0) {
      e.shake = Math.max(0, e.shake - dt * 6);
      e.root.position.x =
        cellToWorld(e.r, e.c, state.rows, state.cols).x +
        Math.sin(e.shake * Math.PI * 5) * 0.05 * e.shake;
    } else {
      e.root.position.x = cellToWorld(e.r, e.c, state.rows, state.cols).x;
    }

    // Gelombang nyala energi
    if (e.glowDelay > 0) {
      e.glowDelay = Math.max(0, e.glowDelay - dt);
    } else {
      e.glow += (e.targetGlow - e.glow) * (reducedMotion ? 1 : Math.min(1, dt * 12));
    }

    const pulse = e.glow > 0.5 && !reducedMotion
      ? 0.85 + Math.sin(accumTime * 4.5 - (e.r + e.c) * 0.45) * 0.22 + victoryPulse * 0.6
      : 1;
    e.pipeMat.color.lerpColors(COLOR_OFF, COLOR_ON, e.glow);
    e.pipeMat.emissive.lerpColors(COLOR_EMISSIVE_OFF, COLOR_EMISSIVE_ON, e.glow);
    e.pipeMat.emissiveIntensity = e.glow * 1.05 * pulse;

    if (e.sourceCrystal) {
      e.sourceCrystal.rotation.y = accumTime * 1.4;
      e.sourceCrystal.rotation.x = Math.sin(accumTime * 1.1) * 0.25;
      e.sourceCrystal.position.y = 0.44 + Math.sin(accumTime * 2.8) * 0.045;
    }

    if (e.targetRing && e.targetMat) {
      e.targetGem.rotation.y = accumTime * (e.isTargetLit ? 2.4 : 0.7);
      e.targetGem.position.y = 0.34 + Math.sin(accumTime * 3 + e.r) * (e.isTargetLit ? 0.05 : 0.02);
      e.targetMat.color.lerpColors(COLOR_OFF, COLOR_TARGET_ON, e.glow);
      e.targetMat.emissive.lerpColors(COLOR_EMISSIVE_OFF, COLOR_TARGET_ON, e.glow);
      e.targetMat.emissiveIntensity = e.glow * (1.1 + victoryPulse * 0.7);
    }
  }

  // Pulse hint ring
  if (hintRing.visible && !reducedMotion) {
    const s = 1 + Math.sin(accumTime * 5.2) * 0.09;
    hintRing.scale.set(s, s, 1);
    hintRing.material.opacity = 0.65 + Math.sin(accumTime * 5.2) * 0.3;
  }

  // Update burst particles
  for (let i = burstParticles.length - 1; i >= 0; i--) {
    const p = burstParticles[i];
    p.age += dt;
    if (p.age >= p.life) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      burstParticles.splice(i, 1);
      continue;
    }
    p.vy -= 5.2 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += 5 * dt;
    p.mesh.rotation.y += 4 * dt;
    p.mesh.material.opacity = 1 - p.age / p.life;
  }

  renderer.render(scene, camera);
}

/* ---------------- Boot ---------------- */
(async function init() {
  const saved = await getProgress(GAME_ID, null);
  if (saved && typeof saved === 'object') {
    progress = {
      bestByLevel: saved.bestByLevel || {},
      dailyBest: saved.dailyBest || {},
      lastLevel: Number(saved.lastLevel) || 1,
    };
  }
  loadLevel(progress.lastLevel, { daily: false, keepIntro: true });
  introLb.refresh();
  requestAnimationFrame(animate);
})();
