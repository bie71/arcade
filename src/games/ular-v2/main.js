// ============================================================
// Ular Tangga V2 3D — papan 10x10 + portal/trampolin/jebakan/bintang + power-up.
// Aturan main 100% dari game.js; file ini cuma rendering Three.js + UI.
// ============================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildStudioEnv, makeBrassMaterial, makeWoodPBR, makeDicePBR } from '../../shared/materials.js';
import { getHighScore, saveHighScore } from '../../shared/storage.js';
import { createLeaderboard } from '../../shared/leaderboard.js';
import { createAudio } from '../../shared/audio.js';
import {
  SIZE, PLAYERS, LADDERS, SNAKES, PORTALS, TRAMPOLINES, TRAPS, STARS,
  POWERUP_LABEL, rollDice, takeTurn, nextTurn, landOn, botPowerUp,
} from './game.js';
import { startMatch } from '../../shared/online.js';

// ============================================================
// Elemen DOM (HUD tetap HTML di atas canvas)
// ============================================================
const boardEl = document.getElementById('board');
const canvas = document.getElementById('ular-canvas');
const playersEl = document.getElementById('players');
const ularLb = createLeaderboard('ular-v2', { mount: document.getElementById('ul-leaderboard') });
const logEl = document.getElementById('log');
const diceBtn = document.getElementById('btn-dice');
const diceFace = document.getElementById('dice-face');
const diceHint = document.getElementById('dice-hint');
const powerupBox = document.getElementById('powerup-box');
const powerupBtn = document.getElementById('btn-powerup');
const powerupLabel = document.getElementById('powerup-label');
const turnDot = document.getElementById('turn-dot');
const turnName = document.getElementById('turn-name');
const turnTimer = document.getElementById('turn-timer');
const turnBarFill = document.getElementById('turn-bar-fill');
const TURN_LIMIT = 30;
const introEl = document.getElementById('intro');
const setupEl = document.getElementById('setup');
const seatList = document.getElementById('seat-list');
const btnPlay = document.getElementById('btn-play');
const btnBack = document.getElementById('btn-back');
const overEl = document.getElementById('over');
const overTitle = document.getElementById('over-title');
const overDetail = document.getElementById('over-detail');
const btnSound = document.getElementById('btn-sound');
const soundLabel = document.getElementById('sound-label');
const btnAgain = document.getElementById('btn-again');
const btnRestart = document.getElementById('btn-restart');
const btnPanel = document.getElementById('btn-panel');
const btnPanelToggle = document.getElementById('btn-panel-toggle');
const appEl = document.getElementById('app');

// Pips dadu: indeks 0-8 pada grid 3x3 untuk angka 1-6.
const DICE_PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// ============================================================
// State UI
// ============================================================
const audio = createAudio();
let muted = false;

const sfx = new Proxy(audio, {
  get(target, prop) {
    const fn = target[prop];
    return typeof fn === 'function' && !muted ? fn.bind(target) : () => {};
  },
});

window.addEventListener('pointerdown', () => sfx.resumeFromGesture(), { capture: true });
window.addEventListener('keydown', () => sfx.resumeFromGesture(), { capture: true });

let state = null;
let phase = 'intro'; // intro | roll | anim | over
let botTimer = 0;
let diceShuffleTimer = 0;
let runId = 0;

// Mode & susunan pemain (diisi openSetup; dipakai startGame dkk).
const SEAT_COLORS = PLAYERS.map((p) => p.color);
const SEAT_NAMES = ['Merah', 'Hijau', 'Kuning', 'Biru'];
let mode = 'bot';
let seats = [];
let activeSeats = []; // seats tanpa yang off; index = index pemain di state
let online = null; // { mySeat, handled:Set } saat mode online
let turnTick = 0;
let turnDeadline = 0;

// ============================================================
// Koordinat papan 3D
// Papan 10x10. Kotak n (1..100): baris = floor((n-1)/10) dari bawah,
// kolom mengikuti boustrophedon (belok kiri-kanan tiap baris).
// Grup papan diputar X -55° supaya terlihat isometrik seperti ludo.
// ============================================================
const CELL = 0.92;
const TILE = CELL * 0.9;
const BOARD_SPAN = SIZE * CELL;
const BOARD_HALF = BOARD_SPAN / 2;
const TILT_X = THREE.MathUtils.degToRad(-55);
const TABLE_Y = -4.05;

// Posisi kotak n (1..100) di ruang lokal papan (x kanan+, z ke arah pemain+).
// Baris 0 (kotak 1-10) di z paling depan (bawah layar), naik ke belakang.
export function cellRC(n) {
  const idx = n - 1;
  const row = Math.floor(idx / SIZE);
  const col = row % 2 === 0 ? idx % SIZE : SIZE - 1 - (idx % SIZE);
  return { row, col }; // row 0 = bawah layar (dekat kamera), row 9 = atas
}

const cellX = (col) => ((SIZE - 1) / 2 - col) * CELL; // col 0 → x positif: kotak 1 mulai dari kiri layar
const cellZ = (row) => (row - (SIZE - 1) / 2) * CELL; // row 0 → z negatif (dekat kamera), kotak 1 di bawah

function cellVec(n, y = 0) {
  if (n <= 0) return new THREE.Vector3(cellX(-0.9), y, cellZ(-0.6)); // area start di luar papan
  const { row, col } = cellRC(n);
  return new THREE.Vector3(cellX(col), y, cellZ(row));
}

// Palet papan (kayu klasik).
const C_TILE_A = new THREE.Color('#e8d8a8');
const C_TILE_B = new THREE.Color('#b8845a');
const C_START = new THREE.Color('#8aa860');
const C_END = new THREE.Color('#d8a84e');
const C_WOOD = new THREE.Color('#2b1a12');
const C_PORTAL = new THREE.Color('#9b59b6');
const C_TRAMP = new THREE.Color('#2ecc71');
const C_TRAP = new THREE.Color('#e74c3c');
const C_STAR = new THREE.Color('#f39c12');

const raycaster = new THREE.Raycaster();

// ============================================================
// Variabel 3D
// ============================================================
let renderer = null;
let scene = null;
let camera = null;
let boardGroup = null;
let tableMesh = null;
let tilesMesh = null;
let pawnGeo = null;
let ringGeo = null;
let pawns = []; // [{ mesh, mat, ring, color }]
let diceGroup = null;
let diceRestPos = new THREE.Vector3();
const DICE_YAW = 0.32;
let diceTextures = [];
let dustPoints = null;
let dustBase = null;
let dustSpeeds = null;
let dustPhase = null;
let playerLight = null;
let pulseRing = null;
let pulseFx = null;

// Kamera orbit terbatas.
const ORBIT_TARGET = new THREE.Vector3(0, -1.0, 0.3);
const ORBIT = {
  yaw: 0,
  yawTarget: 0,
  radius: 19.6,
  radiusTarget: 19.6,
  minRadius: 16.8,
  maxRadius: 22.5,
  elevation: THREE.MathUtils.degToRad(15),
  maxYaw: THREE.MathUtils.degToRad(30),
};
let dragging = false;
let dragStartX = 0;
let dragStartY = 0;
let dragStartYaw = 0;
let dragMoved = 0;
let dragPointerId = -1;
const activePointers = new Map();
let lastPinchDist = 0;

// Animasi tween sederhana.
const tweens = [];
let clockTime = 0;
let lastFrame = 0;
let rafId = 0;
let timeScale = 1;
let disposed = false;
let resizeObserver = null;

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const DICE_FACE_QUAT = {
  1: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
  2: new THREE.Quaternion(),
  3: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
  4: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
  5: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI),
  6: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
};

const easeOutCubic = (k) => 1 - Math.pow(1 - k, 3);

// ============================================================
// Tween & efek
// ============================================================
function tween(duration, update, done) {
  return new Promise((resolve) => {
    const item = { t: 0, duration, update, done, resolve, cancelled: false };
    tweens.push(item);
  });
}

// Fallback tick: rAF berhenti di tab background, padahal giliran bot menunggu
// promise tween selesai — tanpa ini game nyangkut kalau tab tidak aktif.
const tweenFallback = setInterval(() => {
  if (disposed) {
    clearInterval(tweenFallback);
    return;
  }
  if (tweens.length === 0) return;
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000)) * timeScale;
  lastFrame = now;
  updateTweens(dt * 1000);
}, 50);

function cancelTweens() {
  for (const item of tweens) {
    item.cancelled = true;
    item.resolve(false);
  }
  tweens.length = 0;
}

function updateTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const item = tweens[i];
    if (item.cancelled) continue;
    item.t += dt;
    const k = item.duration > 0 ? Math.min(1, item.t / item.duration) : 1;
    item.update(k);
    if (k >= 1) {
      tweens.splice(i, 1);
      if (item.done) item.done();
      item.resolve(true);
    }
  }
}

// ============================================================
// Tekstur prosedural (kayu meja, muka dadu, partikel debu)
// ============================================================
function makeWoodTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#2a1a12');
  grad.addColorStop(0.5, '#1f130d');
  grad.addColorStop(1, '#2c1b13');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 70; i++) {
    const y0 = (i / 70) * 512 + Math.sin(i * 1.7) * 6;
    g.strokeStyle = i % 3 === 0 ? 'rgba(92, 58, 38, 0.34)' : 'rgba(10, 6, 4, 0.32)';
    g.lineWidth = 1 + (i % 4) * 0.6;
    g.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const y = y0 + Math.sin(x * 0.012 + i * 0.6) * 7 + Math.sin(x * 0.03 + i) * 2;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const cx = 80 + i * 118;
    const cy = 120 + ((i * 97) % 280);
    const rg = g.createRadialGradient(cx, cy, 2, cx, cy, 46);
    rg.addColorStop(0, 'rgba(8, 5, 3, 0.5)');
    rg.addColorStop(0.55, 'rgba(70, 42, 26, 0.28)');
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.ellipse(cx, cy, 46, 22, 0.2, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.anisotropy = 4;
  return tex;
}

function makeDiceTexture(value) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');

  g.fillStyle = '#20140f';
  g.fillRect(0, 0, size, size);
  const r = 20;
  g.fillStyle = '#f4efe2';
  g.beginPath();
  g.moveTo(6 + r, 6);
  g.arcTo(122, 6, 122, 122, r);
  g.arcTo(122, 122, 6, 122, r);
  g.arcTo(6, 122, 6, 6, r);
  g.arcTo(6, 6, 122, 6, r);
  g.closePath();
  g.fill();

  g.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  g.lineWidth = 3;
  g.stroke();

  const inner = g.createRadialGradient(64, 56, 8, 64, 64, 86);
  inner.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
  inner.addColorStop(1, 'rgba(160, 130, 90, 0.12)');
  g.fillStyle = inner;
  g.fill();

  for (const p of DICE_PIPS[value]) {
    const col = p % 3;
    const row = Math.floor(p / 3);
    const x = 32 + col * 32;
    const y = 32 + row * 32;
    g.fillStyle = '#4a3020';
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.25)';
    g.beginPath();
    g.arc(x - 2.5, y - 2.5, 2.6, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBgTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');

  // Dinding ruangan kayu hangat: atas terang (cahaya lampu), bawah gelap.
  const grad = g.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, '#3a2410');
  grad.addColorStop(0.55, '#241609');
  grad.addColorStop(1, '#140c06');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 1024);

  // Serat kayu horizontal halus di dinding.
  for (let i = 0; i < 90; i++) {
    const y0 = (i / 90) * 1024 + Math.sin(i * 2.3) * 8;
    g.strokeStyle = i % 3 === 0 ? 'rgba(120, 80, 44, 0.16)' : 'rgba(10, 5, 2, 0.14)';
    g.lineWidth = 1 + (i % 3) * 0.7;
    g.beginPath();
    for (let x = 0; x <= 1024; x += 24) {
      const y = y0 + Math.sin(x * 0.008 + i * 0.8) * 6;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }

  // Cahaya lampu hangat di atas (kayu tersinari dari lampu langit-langit).
  const glows = [
    [260, 180, 380, 'rgba(232, 168, 84, 0.13)'],
    [760, 150, 330, 'rgba(200, 120, 56, 0.10)'],
    [520, 240, 420, 'rgba(232, 194, 94, 0.08)'],
    [120, 210, 260, 'rgba(160, 90, 40, 0.10)'],
  ];
  for (const [x, y, r, col] of glows) {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 1024, 1024);
  }

  // Debu halus melayang di cahaya.
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = Math.random() * 1.2 + 0.3;
    const a = 0.12 + Math.random() * 0.3;
    g.fillStyle = `rgba(255, 226, 170, ${a})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Nomor kotak di papan: canvas kecil, angka coklat tua.
function makeTileNumberTexture(n, isEnd) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = isEnd ? 'rgba(74, 44, 16, 0.85)' : 'rgba(74, 48, 26, 0.72)';
  g.font = '700 30px "Space Grotesk", "Inter", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeDustTexture() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, 'rgba(255, 240, 214, 1)');
  rg.addColorStop(0.4, 'rgba(255, 226, 180, 0.5)');
  rg.addColorStop(1, 'rgba(255, 226, 180, 0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================
// Papan 3D: 10x10 sel digabung jadi satu geometry + ular & tangga
// ============================================================
function pushColored(geoms, geom, color) {
  const count = geom.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  geoms.push(geom);
}

function pushBox(geoms, x, topY, z, w, h, d, color) {
  const geom = new THREE.BoxGeometry(w, h, d);
  geom.translate(x, topY - h / 2, z);
  pushColored(geoms, geom, color);
}

function buildBoardMesh() {
  const group = new THREE.Group();
  group.rotation.x = TILT_X;

  const geoms = [];

  // 100 sel, warna bergantian; start hijau, kotak 100 emas, kotak spesial v2.
  for (let n = 1; n <= 100; n++) {
    const { row, col } = cellRC(n);
    let colr;
    if (n === 1) colr = C_START;
    else if (n === 100) colr = C_END;
    else if (PORTALS.has(n)) colr = C_PORTAL;
    else if (TRAMPOLINES.has(n)) colr = C_TRAMP;
    else if (TRAPS.has(n)) colr = C_TRAP;
    else if (STARS.has(n)) colr = C_STAR;
    else colr = (row + col) % 2 === 0 ? C_TILE_A : C_TILE_B;
    pushBox(geoms, cellX(col), 0, cellZ(row), TILE, 0.07, TILE, colr);
  }

  const merged = mergeGeometries(geoms, false);
  for (const g of geoms) g.dispose();
  const tileMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.06,
  });
  tilesMesh = new THREE.Mesh(merged, tileMat);
  tilesMesh.receiveShadow = true;
  tilesMesh.name = 'ular-tiles';
  group.add(tilesMesh);

  // Nomor kotak 1..100 sebagai plane bertekstur di atas tiap sel.
  const numberTexs = [];
  for (let n = 1; n <= 100; n++) {
    const { row, col } = cellRC(n);
    const tex = makeTileNumberTexture(n, n === 100);
    numberTexs.push(tex);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE * 0.86, TILE * 0.86).rotateX(Math.PI / 2).scale(-1, 1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    plane.position.set(cellX(col), 0.036, cellZ(row));
    plane.renderOrder = 1;
    group.add(plane);
  }

  // Ikon kotak spesial v2: portal (O), trampolin (^), jebakan (v), bintang (*).
  const specialTex = (sym, color) => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = color;
    g.font = '700 34px "Space Grotesk", "Inter", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(sym, 32, 36);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const specialDefs = [];
  for (let n = 1; n <= 100; n++) {
    if (PORTALS.has(n)) specialDefs.push([n, 'O', '#f3d1ff']);
    else if (TRAMPOLINES.has(n)) specialDefs.push([n, '^', '#083b1f']);
    else if (TRAPS.has(n)) specialDefs.push([n, 'v', '#ffffff']);
    else if (STARS.has(n)) specialDefs.push([n, '*', '#ffffff']);
  }
  for (const [n, sym, symCol] of specialDefs) {
    const { row, col } = cellRC(n);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE * 0.5, TILE * 0.5).rotateX(Math.PI / 2).scale(-1, 1, 1),
      new THREE.MeshBasicMaterial({ map: specialTex(sym, symCol), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    plane.position.set(cellX(col), 0.042, cellZ(row));
    plane.renderOrder = 2;
    group.add(plane);
  }

  // Garis hubung portal (putus-putus ungu) antar pasangan kotak.
  const portalPairs = [[15, 85], [52, 32], [88, 12], [38, 68]];
  const portalMat = new THREE.LineDashedMaterial({
    color: new THREE.Color('#d6a4ff'),
    dashSize: 0.22,
    gapSize: 0.16,
    transparent: true,
    opacity: 0.85,
  });
  for (const [a, b] of portalPairs) {
    const va = cellVec(a, 0.16);
    const vb = cellVec(b, 0.16);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    mid.y += 0.9;
    const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
    const pts = curve.getPoints(24);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, portalMat);
    line.computeLineDistances();
    line.renderOrder = 3;
    group.add(line);
  }

  // Rangka kayu walnut PBR ber-bevel + lis kuningan konduktor sejati.
  const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
  const walnut = makeWoodPBR(THREE, { pale: '#784c2c', dark: '#2c180b', size: 512, repeatX: 2, repeatY: 2, seed: 41, maxAniso });
  diceTextures.push(walnut.map, walnut.bumpMap, walnut.roughnessMap);
  const slab = new THREE.Mesh(
    new RoundedBoxGeometry(BOARD_SPAN + 0.46, 0.44, BOARD_SPAN + 0.46, 4, 0.08),
    new THREE.MeshPhysicalMaterial({
      map: walnut.map,
      bumpMap: walnut.bumpMap,
      bumpScale: 0.025,
      roughnessMap: walnut.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
      clearcoat: 0.24,
      clearcoatRoughness: 0.42,
      ior: 1.45,
    }),
  );
  slab.position.y = -0.085 - 0.22;
  slab.castShadow = true;
  slab.receiveShadow = true;
  group.add(slab);

  const edge = BOARD_HALF + 0.22;
  const brassMat = makeBrassMaterial(THREE, scene?.environment || null, 0.24);
  const stripDefs = [
    [0, -edge, BOARD_SPAN + 0.5, 0.042],
    [0, edge, BOARD_SPAN + 0.5, 0.042],
    [-edge, 0, 0.042, BOARD_SPAN + 0.5],
    [edge, 0, 0.042, BOARD_SPAN + 0.5],
  ];
  for (const [x, z, sx, sz] of stripDefs) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.032, sz), brassMat);
    strip.position.set(x, -0.072, z);
    group.add(strip);
  }

  // 4 sudut kuningan sejati (memantul kartu cahaya PMREM).
  const goldMat = makeBrassMaterial(THREE, scene?.environment || null, 0.18);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), goldMat);
      stud.position.set(sx * (edge - 0.01), -0.055, sz * (edge - 0.01));
      group.add(stud);
    }
  }

  return group;
}

// ============================================================
// Ular 2D: sprite digambar di canvas — badan meliuk, sisik detail,
// kepala dengan mata, lidah, dan noktah hidung.
// ============================================================
function makeSnakeTexture(hue) {
  // hue: warna dasar ular ('green' | 'orange')
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  const body = hue === 'orange' ? '#c07a40' : '#6f9a52';
  const belly = hue === 'orange' ? '#e0b070' : '#b8c88a';
  const dark = hue === 'orange' ? '#8a4e22' : '#4a6e34';
  const outline = hue === 'orange' ? '#5a3012' : '#2e4a20';

  // Badan: kurva S horizontal, tebal di tengah, mengecil ke ekor.
  const cx = (p) => 20 + p * (W - 60);
  const cy = (p) => H / 2 + Math.sin(p * Math.PI * 2.2) * H * 0.24;
  const width = (p) => 9 + Math.sin(p * Math.PI) * 15 - p * 5;

  g.lineCap = 'round';
  g.lineJoin = 'round';

  // Bayangan halus di bawah badan.
  g.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  g.lineWidth = 26;
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const p = i / 40;
    if (i === 0) g.moveTo(cx(p), cy(p) + 3);
    else g.lineTo(cx(p), cy(p) + 3);
  }
  g.stroke();

  // Badan dasar.
  g.strokeStyle = body;
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const p = i / 40;
    const w = width(p);
    if (i === 0) g.moveTo(cx(p), cy(p));
    else g.lineTo(cx(p), cy(p));
  }
  g.lineWidth = 22;
  g.stroke();

  // Gradasi badan: sisi atas lebih terang.
  g.strokeStyle = belly;
  g.globalAlpha = 0.35;
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const p = i / 40;
    if (i === 0) g.moveTo(cx(p), cy(p) - 5);
    else g.lineTo(cx(p), cy(p) - 5);
  }
  g.lineWidth = 8;
  g.stroke();
  g.globalAlpha = 1;

  // Sisik: deretan lengkungan kecil sepanjang badan.
  g.strokeStyle = dark;
  g.lineWidth = 1.4;
  for (let i = 2; i < 38; i++) {
    const p = i / 40;
    const w = width(p);
    const x = cx(p);
    const y = cy(p);
    // Sisik atas & bawah (deretan setengah lingkaran kecil).
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(x, y + s * w * 0.42, 4.2, s > 0 ? 0 : Math.PI, s > 0 ? Math.PI : Math.PI * 2);
      g.stroke();
    }
    // Garis tengah badan (belang).
    if (i % 3 === 0) {
      g.beginPath();
      g.moveTo(x - 2, y);
      g.lineTo(x + 2, y);
      g.stroke();
    }
  }

  // Bintik gelap acak di punggung (pola ular).
  g.fillStyle = dark;
  for (let i = 0; i < 26; i++) {
    const p = 0.08 + (i / 26) * 0.84;
    const w = width(p);
    const x = cx(p) + Math.sin(i * 2.7) * w * 0.4;
    const y = cy(p) + Math.cos(i * 3.1) * w * 0.35;
    g.globalAlpha = 0.4;
    g.beginPath();
    g.ellipse(x, y, 3.2, 2.2, Math.sin(i), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // Kepala di ujung kanan (arah jalan).
  const hx = cx(1) + 6;
  const hy = cy(1);
  // Leher.
  g.strokeStyle = body;
  g.lineWidth = 20;
  g.beginPath();
  g.moveTo(cx(1), cy(1));
  g.lineTo(hx - 4, hy);
  g.stroke();
  // Kepala: elips memanjang.
  g.fillStyle = body;
  g.strokeStyle = outline;
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(hx + 8, hy, 16, 11, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  // Moncong.
  g.fillStyle = belly;
  g.beginPath();
  g.ellipse(hx + 16, hy + 3, 8, 6, 0, 0, Math.PI * 2);
  g.fill();
  // Mata: putih + pupil vertikal.
  for (const s of [-1, 1]) {
    g.fillStyle = '#f5e8c8';
    g.beginPath();
    g.arc(hx + 6, hy + s * 5.5, 3.6, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = outline;
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = '#1a1208';
    g.beginPath();
    g.ellipse(hx + 6.5, hy + s * 5.5, 1.1, 2.4, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Lidah bercabang merah keluar dari moncong.
  g.strokeStyle = '#c03828';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(hx + 24, hy + 3);
  g.lineTo(hx + 32, hy + 1);
  g.moveTo(hx + 32, hy + 1);
  g.lineTo(hx + 36, hy - 2);
  g.moveTo(hx + 32, hy + 1);
  g.lineTo(hx + 36, hy + 4);
  g.stroke();
  // Lubang hidung.
  g.fillStyle = outline;
  g.beginPath();
  g.arc(hx + 18, hy - 1, 1.1, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildSnakeMeshes(group) {
  const texGreen = makeSnakeTexture('green');
  const texOrange = makeSnakeTexture('orange');

  let si = 0;
  for (const [from, to] of SNAKES) {
    const a = cellVec(from);
    const b = cellVec(to);
    // Ular 2D: plane horizontal di atas papan, dari kotak ekor ke kepala.
    const dir = b.clone().sub(a);
    const len = dir.length();
    const angle = Math.atan2(dir.z, dir.x);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const tex = si % 2 === 0 ? texGreen : texOrange;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(len + 0.55, 0.62).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    plane.position.set(mid.x, 0.09, mid.z);
    plane.rotation.y = -angle;
    plane.renderOrder = 2;
    group.add(plane);
    si += 1;
  }
}

// ============================================================
// Tangga 3D: 2 batang sejajar + anak tangga, dari kotak bawah ke atas.
// ============================================================
function buildLadderMeshes(group) {
  const railMat = new THREE.MeshStandardMaterial({
    color: '#d8b06a',
    roughness: 0.5,
    metalness: 0.35,
  });
  const stepMat = new THREE.MeshStandardMaterial({
    color: '#c49a52',
    roughness: 0.55,
    metalness: 0.25,
  });

  for (const [from, to] of LADDERS) {
    const a = cellVec(from);
    const b = cellVec(to);
    const dir = b.clone().sub(a);
    const len = dir.length();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(0.16);

    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len + 0.1, 8), railMat);
      rail.position.copy(a).add(b).multiplyScalar(0.5).add(side.clone().multiplyScalar(s));
      rail.position.y += 0.16;
      rail.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir.clone().normalize(),
      );
      rail.castShadow = true;
      group.add(rail);
    }

    const steps = Math.max(3, Math.round(len / 0.34));
    for (let i = 0; i <= steps; i++) {
      const p = i / steps;
      const pos = a.clone().lerp(b, p);
      pos.y += 0.14;
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.035, 0.09), stepMat);
      step.position.copy(pos);
      step.lookAt(pos.clone().add(dir));
      step.castShadow = true;
      group.add(step);
    }
  }
}

// ============================================================
// Pion 3D: alas bulat + batang kerucut + bola kepala (tinggi ~0.3)
// ============================================================
function buildPawnGeometry() {
  const base = new THREE.CylinderGeometry(0.175, 0.21, 0.05, 24).translate(0, 0.025, 0);
  const baseRing = new THREE.TorusGeometry(0.19, 0.014, 10, 28)
    .rotateX(Math.PI / 2)
    .translate(0, 0.05, 0);
  const lowerBody = new THREE.CylinderGeometry(0.085, 0.165, 0.1, 24).translate(0, 0.1, 0);
  const upperBody = new THREE.CylinderGeometry(0.052, 0.088, 0.09, 24).translate(0, 0.195, 0);
  const collar = new THREE.TorusGeometry(0.072, 0.02, 10, 24)
    .rotateX(Math.PI / 2)
    .translate(0, 0.243, 0);
  const neck = new THREE.CylinderGeometry(0.03, 0.045, 0.035, 16).translate(0, 0.262, 0);
  const head = new THREE.SphereGeometry(0.082, 20, 16).translate(0, 0.315, 0);
  // Mahkota pion: kerucut kecil di atas kepala.
  const crown = new THREE.ConeGeometry(0.045, 0.07, 16).translate(0, 0.39, 0);
  // Hidung: bola kecil di depan kepala (arah +z = depan pion).
  const nose = new THREE.SphereGeometry(0.022, 12, 10).translate(0, 0.315, 0.075);
  const merged = mergeGeometries(
    [base, baseRing, lowerBody, upperBody, collar, neck, head, crown, nose],
    false,
  );
  for (const g of [base, baseRing, lowerBody, upperBody, collar, neck, head, crown, nose]) g.dispose();
  return merged;
}

// Mata pion: dua bola kecil hitam di depan kepala (mesh terpisah, warna gelap).
function buildPawnEyes() {
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#1a1208' });
  const group = new THREE.Group();
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), eyeMat);
    eye.position.set(sx * 0.035, 0.335, 0.068);
    group.add(eye);
  }
  return group;
}

// Pajangan pion warna-warni di papan saat layar intro.
let attractGroup = null;
function buildAttractPawns() {
  if (!boardGroup || attractGroup) return;
  attractGroup = new THREE.Group();
  attractGroup.name = 'attract-pawns';
  PLAYERS.forEach((player, i) => {
    const mat = new THREE.MeshStandardMaterial({
      color: player.color,
      roughness: 0.22,
      metalness: 0.25,
      emissive: player.color,
      emissiveIntensity: 0.08,
    });
    const mesh = new THREE.Mesh(pawnGeo, mat);
    mesh.castShadow = true;
    // Barisan di depan papan (area start).
    mesh.position.copy(cellVec(0)).add(new THREE.Vector3((i - 1.5) * 0.55, 0, -0.4));
    attractGroup.add(mesh);
  });
  boardGroup.add(attractGroup);
}

function clearAttractPawns() {
  if (!attractGroup || !boardGroup) return;
  boardGroup.remove(attractGroup);
  attractGroup.traverse((obj) => {
    if (obj.material) obj.material.dispose();
  });
  attractGroup = null;
}

function buildPawns() {
  clearAttractPawns();
  for (const p of pawns) {
    boardGroup.remove(p.mesh);
    p.mat.dispose();
    p.ring.material.dispose();
    p.eyes?.children.forEach((e) => e.material.dispose());
  }
  pawns = [];

  activeSeats.forEach((player, pi) => {
    const mat = new THREE.MeshStandardMaterial({
      color: player.color,
      roughness: 0.22,
      metalness: 0.25,
      emissive: player.color,
      emissiveIntensity: 0.06,
    });
    const mesh = new THREE.Mesh(pawnGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.userData = { pi };
    // Mata: anak mesh, ikut rotasi pion. Depan pion = +z.
    const eyes = buildPawnEyes();
    mesh.add(eyes);

    const ringMat = new THREE.MeshBasicMaterial({
      color: player.color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.008;
    ring.visible = false;
    ring.renderOrder = 2;
    mesh.add(ring);

    const shieldMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.032, 10, 28).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#4be8ff',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    shieldMesh.position.y = 0.34;
    shieldMesh.visible = false;
    mesh.add(shieldMesh);

    boardGroup.add(mesh);
    pawns[pi] = { mesh, mat, ring, color: player.color, eyes, shieldMesh };
  });
}

// Tempatkan pion sesuai state (posisi 0 = area start di luar papan).
// Depan pion = +z local. Pion menghadap ke atas papan (arah kotak 100, +z world).
// posisi 0 (start) menghadap ke papan juga (+z).
function facePawn(entry, pos) {
  if (!entry?.mesh) return;
  // Kotak 1 di z negatif (dekat kamera), 100 di z positif (jauh). Pion jalan ke +z.
  // Depan pion +z local → rotation.y = 0 sudah menghadap +z world. Default: 0.
  entry.mesh.rotation.y = 0;
}

function snapPawns() {
  if (!state || !boardGroup) return;
  activeSeats.forEach((_, pi) => {
    const entry = pawns[pi];
    if (!entry) return;
    const pos = state.pos[pi];
    const v = pos <= 0
      ? cellVec(0).add(new THREE.Vector3((pi - 1.5) * 0.55, 0, -0.4))
      : cellVec(pos);
    entry.mesh.position.copy(v);
    entry.mesh.rotation.set(0, 0, 0);
    entry.mesh.scale.setScalar(1);
    facePawn(entry, pos);
  });
}

function highlightActive(on) {
  for (let pi = 0; pi < pawns.length; pi++) {
    const entry = pawns[pi];
    if (!entry) continue;
    const active = on && state && pi === state.turn;
    entry.ring.visible = !!active;
    if (!active) entry.mat.emissiveIntensity = 0.06;
    else entry.mat.emissiveIntensity = 0.22;
  }
}

// ============================================================
// Scene: ruangan arcade gelap, meja kayu, lampu, debu
// ============================================================
async function buildScene() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = makeBgTexture();
  scene.fog = new THREE.Fog('#1c1108', 26, 58);

  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);

  // ---------- Meja: foto latar di bawah papan ----------
  let bgPhotoTex = null;
  try {
    bgPhotoTex = await new THREE.TextureLoader().loadAsync('/assets/ular-bg.jpg');
    bgPhotoTex.colorSpace = THREE.SRGBColorSpace;
    bgPhotoTex.anisotropy = 4;
    // Bidang meja diputar -90° pada sumbu X; balik vertikal supaya sisi atas
    // foto menghadap ke atas layar, bukan ke arah kamera.
    bgPhotoTex.flipY = false;
  } catch (e) {
    bgPhotoTex = makeWoodTexture();
  }
  diceTextures.push(bgPhotoTex);
  const tableMat = new THREE.MeshStandardMaterial({
    map: bgPhotoTex,
    color: '#b8a088',
    roughness: 0.9,
    metalness: 0.02,
  });
  tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), tableMat);
  tableMesh.rotation.x = -Math.PI / 2;
  tableMesh.position.set(0, TABLE_Y, 4);
  tableMesh.receiveShadow = true;
  scene.add(tableMesh);

  // ---------- Papan ----------
  scene.environment = buildStudioEnv(THREE, renderer);
  pawnGeo = buildPawnGeometry();
  ringGeo = new THREE.RingGeometry(0.205, 0.27, 36).rotateX(-Math.PI / 2);
  boardGroup = buildBoardMesh();
  buildSnakeMeshes(boardGroup);
  buildLadderMeshes(boardGroup);
  scene.add(boardGroup);

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_SPAN * 0.72, 0.12, BOARD_SPAN * 0.72),
    new THREE.MeshStandardMaterial({ color: '#1a110c', roughness: 0.7, metalness: 0.15 }),
  );
  plinth.position.set(0, TABLE_Y + 0.06, 0.5);
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  scene.add(plinth);

  // ---------- Dadu 3D PBR 512px (pip cekung + clearcoat gading) ----------
  diceGroup = new THREE.Group();
  const diceMaxAniso = renderer.capabilities.getMaxAnisotropy();
  const diceMats = [1, 6, 2, 5, 3, 4].map((value) => {
    const pbr = makeDicePBR(THREE, DICE_PIPS[value], { pipColor: '#462b1c', maxAniso: diceMaxAniso });
    diceTextures.push(pbr.map, pbr.bumpMap, pbr.roughnessMap);
    return new THREE.MeshPhysicalMaterial({
      map: pbr.map,
      bumpMap: pbr.bumpMap,
      bumpScale: 0.032,
      roughnessMap: pbr.roughnessMap,
      roughness: 0.65,
      metalness: 0.04,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
    });
  });
  const diceMesh = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.64), diceMats);
  diceMesh.castShadow = true;
  diceGroup.add(diceMesh);
  diceRestPos.set(-3.25, TABLE_Y + 0.4, -3.75);
  diceGroup.position.copy(diceRestPos);
  diceGroup.quaternion
    .setFromAxisAngle(AXIS_Y, DICE_YAW)
    .multiply(DICE_FACE_QUAT[2]);
  scene.add(diceGroup);

  // ---------- Pencahayaan ----------
  const ambient = new THREE.AmbientLight('#c9a06a', 0.5);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight('#8a6438', '#241408', 0.45);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#fff0d2', 2.1);
  keyLight.position.set(7.5, 13, -9.5);
  keyLight.target.position.set(0, -0.4, 0.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.camera.left = -8.5;
  keyLight.shadow.camera.right = 8.5;
  keyLight.shadow.camera.top = 8.5;
  keyLight.shadow.camera.bottom = -8.5;
  keyLight.shadow.bias = -0.0006;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = 3;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const spotLight = new THREE.SpotLight('#ffb15c', 320, 42, 0.62, 0.75, 1.6);
  spotLight.position.set(0.5, 11.5, -2.5);
  spotLight.target.position.set(0, -0.6, 0.2);
  scene.add(spotLight);
  scene.add(spotLight.target);

  playerLight = new THREE.PointLight('#ffb46a', 38, 16, 2);
  playerLight.position.set(0, 0.8, -5.6);
  scene.add(playerLight);

  const rim = new THREE.PointLight('#ffd9a0', 46, 26, 2);
  rim.position.set(-7.5, 3.2, 6.5);
  scene.add(rim);
  const rimWarm = new THREE.PointLight('#ff9a4d', 26, 22, 2);
  rimWarm.position.set(7.8, 1.6, 4.5);
  scene.add(rimWarm);

  // ---------- Partikel debu halus ----------
  const DUST_COUNT = 170;
  const dustPos = new Float32Array(DUST_COUNT * 3);
  dustBase = new Float32Array(DUST_COUNT * 3);
  dustSpeeds = new Float32Array(DUST_COUNT);
  dustPhase = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    const x = (Math.random() - 0.5) * 24;
    const y = TABLE_Y + 0.2 + Math.random() * 12.5;
    const z = -9 + Math.random() * 21;
    dustBase[i * 3] = x;
    dustBase[i * 3 + 1] = y;
    dustBase[i * 3 + 2] = z;
    dustPos[i * 3] = x;
    dustPos[i * 3 + 1] = y;
    dustPos[i * 3 + 2] = z;
    dustSpeeds[i] = 0.06 + Math.random() * 0.16;
    dustPhase[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = makeDustTexture();
  diceTextures.push(dustTex);
  const dustMat = new THREE.PointsMaterial({
    map: dustTex,
    color: '#ffe2b8',
    size: 0.13,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  // ---------- Efek ring saat naik/turun ----------
  const pulseMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.44, 40).rotateX(-Math.PI / 2), pulseMat);
  pulseRing.visible = false;
  pulseRing.position.y = 0.03;
  boardGroup.add(pulseRing);

  updateCamera(0);
  handleResize();
}

// ---------- Event resize & cleanup ----------
function onOrientationChange() {
  handleResize();
  window.setTimeout(handleResize, 120);
}

function handleResize() {
  if (!renderer || !camera || disposed) return;
  const w = Math.max(1, boardEl.clientWidth);
  const h = Math.max(1, boardEl.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.aspect = aspect;
  // Hitung FOV agar seluruh papan muat di layar portrait maupun landscape kecil.
  const fitSpan = BOARD_SPAN + 2.0;
  const neededFov = THREE.MathUtils.radToDeg(
    2 * Math.atan(fitSpan / (2 * ORBIT.radius * Math.max(0.35, aspect))),
  );
  camera.fov = aspect < 1 ? THREE.MathUtils.clamp(neededFov, 40, 72) : 38;
  camera.updateProjectionMatrix();
}

let camShake = 0;

function triggerCamShake(amount = 0.22) {
  camShake = Math.max(camShake, amount);
}

function updateCamera(dt) {
  if (!camera) return;
  const smooth = dt > 0 ? 1 - Math.exp(-dt * 9) : 1;
  ORBIT.yaw += (ORBIT.yawTarget - ORBIT.yaw) * smooth;
  ORBIT.radius += (ORBIT.radiusTarget - ORBIT.radius) * smooth;

  let sx = 0;
  let sy = 0;
  if (camShake > 0.005) {
    sx = (Math.random() - 0.5) * camShake;
    sy = (Math.random() - 0.5) * camShake;
    camShake *= Math.exp(-dt * 9);
  } else {
    camShake = 0;
  }

  const ce = Math.cos(ORBIT.elevation);
  const se = Math.sin(ORBIT.elevation);
  camera.position.set(
    ORBIT_TARGET.x + ORBIT.radius * ce * Math.sin(ORBIT.yaw) + sx,
    ORBIT_TARGET.y + ORBIT.radius * se + sy,
    ORBIT_TARGET.z - ORBIT.radius * ce * Math.cos(ORBIT.yaw),
  );
  camera.lookAt(ORBIT_TARGET);
}

// ============================================================
// Kontrol kamera (orbit terbatas + zoom)
// ============================================================
function getPinchDist() {
  const pts = [...activePointers.values()];
  return pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
}

function onPointerDown(ev) {
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (activePointers.size === 2) {
    dragging = false;
    dragPointerId = -1;
    lastPinchDist = getPinchDist();
  } else if (activePointers.size === 1) {
    dragging = true;
    dragPointerId = ev.pointerId;
    dragStartX = ev.clientX;
    dragStartY = ev.clientY;
    dragStartYaw = ORBIT.yawTarget;
    dragMoved = 0;
  }
  try {
    canvas.setPointerCapture(ev.pointerId);
  } catch {
    /* pointer capture opsional */
  }
}

function onPointerMove(ev) {
  if (activePointers.has(ev.pointerId)) {
    activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  }
  if (activePointers.size >= 2) {
    const dist = getPinchDist();
    if (lastPinchDist > 0 && dist > 0) {
      ORBIT.radiusTarget = THREE.MathUtils.clamp(
        ORBIT.radiusTarget * (lastPinchDist / dist),
        ORBIT.minRadius,
        ORBIT.maxRadius,
      );
    }
    lastPinchDist = dist;
    return;
  }
  if (dragging && ev.pointerId === dragPointerId) {
    const dx = ev.clientX - dragStartX;
    const dy = ev.clientY - dragStartY;
    dragMoved = Math.max(dragMoved, Math.hypot(dx, dy));
    ORBIT.yawTarget = THREE.MathUtils.clamp(
      dragStartYaw - dx * 0.0055,
      -ORBIT.maxYaw,
      ORBIT.maxYaw,
    );
  }
}

function onPointerUp(ev) {
  activePointers.delete(ev.pointerId);
  if (activePointers.size < 2) lastPinchDist = 0;
  if (dragging && ev.pointerId === dragPointerId) {
    dragging = false;
    dragPointerId = -1;
    try {
      canvas.releasePointerCapture(ev.pointerId);
    } catch {
      /* pointer capture opsional */
    }
  } else if (activePointers.size === 1) {
    const [[id, pt]] = activePointers.entries();
    dragging = true;
    dragPointerId = id;
    dragStartX = pt.x;
    dragStartY = pt.y;
    dragStartYaw = ORBIT.yawTarget;
  }
}

function onWheel(ev) {
  ev.preventDefault();
  ORBIT.radiusTarget = THREE.MathUtils.clamp(
    ORBIT.radiusTarget + ev.deltaY * 0.008,
    ORBIT.minRadius,
    ORBIT.maxRadius,
  );
}

function bindPointerControls() {
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
}

// ============================================================
// Efek visual: pulse ring, debu
// ============================================================
function triggerPulse(pos, color) {
  if (!pulseRing) return;
  pulseFx = { t: 0, duration: 0.5 };
  pulseRing.position.set(pos.x, 0.03, pos.z);
  pulseRing.material.color.set(color);
  pulseRing.visible = true;
}

function updateSceneFx(dt) {
  // Ring pulse.
  if (pulseFx) {
    pulseFx.t += dt;
    const k = Math.min(1, pulseFx.t / pulseFx.duration);
    pulseRing.material.opacity = 0.9 * (1 - k);
    pulseRing.scale.setScalar(1 + k * 2.2);
    if (k >= 1) {
      pulseRing.visible = false;
      pulseFx = null;
    }
  }

  // Debu melayang pelan.
  if (dustPoints) {
    const posAttr = dustPoints.geometry.attributes.position;
    const arr = posAttr.array;
    for (let i = 0; i < dustSpeeds.length; i++) {
      const s = dustSpeeds[i];
      arr[i * 3] = dustBase[i * 3] + Math.sin(clockTime * s * 4 + dustPhase[i]) * 0.6;
      arr[i * 3 + 1] = dustBase[i * 3 + 1] + Math.sin(clockTime * s * 3 + dustPhase[i] * 1.3) * 0.4;
      arr[i * 3 + 2] = dustBase[i * 3 + 2] + Math.cos(clockTime * s * 3.4 + dustPhase[i] * 0.7) * 0.6;
    }
    posAttr.needsUpdate = true;
  }
}

// ============================================================
// Loop utama
// ============================================================
function tick(now) {
  if (disposed) return;
  rafId = requestAnimationFrame(tick);
  const rawDt = Math.max(0.001, (now - lastFrame) / 1000);
  const dt = Math.min(0.05, rawDt) * timeScale;
  lastFrame = now;
  clockTime += dt;

  updateTweens(dt * 1000);
  updateCamera(dt);
  updateSceneFx(dt);

  if (renderer && scene && camera) renderer.render(scene, camera);
}

// ============================================================
// Animasi pion
// ============================================================
function squashPawn(entry, amount = 0.2, dur = 120) {
  const mesh = entry.mesh;
  tween(
    dur,
    (k) => {
      const s = Math.sin(Math.PI * k);
      mesh.scale.set(1 + s * amount * 0.55, 1 - s * amount, 1 + s * amount * 0.55);
    },
    () => {
      mesh.scale.setScalar(1);
    },
  );
}

async function hopPawn(entry, to, dur = 150, height = 0.3) {
  const mesh = entry.mesh;
  const from = mesh.position.clone();
  const ok = await tween(dur, (k) => {
    mesh.position.lerpVectors(from, to, k);
    mesh.position.y = Math.sin(Math.PI * k) * height;
    mesh.rotation.x = Math.sin(Math.PI * k) * 0.3;
  });
  if (!ok) {
    mesh.rotation.x = 0;
    return false;
  }
  mesh.rotation.x = 0;
  mesh.position.copy(to);
  squashPawn(entry, 0.18, 110);
  sfx.pawnHop();
  return true;
}

// Lompat sel per sel dari `from` ke `to` (bisa naik/turun baris).
async function animateSteps(entry, from, to) {
  if (to <= 0) {
    // kembali ke area start
    const v = cellVec(0).add(new THREE.Vector3((pawns.indexOf(entry) - 1.5) * 0.55, 0, -0.4));
    return hopPawn(entry, v, 320, 0.5);
  }
  const step = from < to ? 1 : -1;
  for (let n = from + step; ; n += step) {
    const done = n === to;
    const ok = await hopPawn(entry, cellVec(n), 130, 0.3);
    if (!ok) return false;
    if (done) break;
  }
  return true;
}

// Naik tangga: menyusuri garis tangga dari kotak bawah ke kotak atas,
// dengan lonjakan kecil di tiap anak tangga (rasa "step-step naik").
async function animateLadder(entry, from, to) {
  const mesh = entry.mesh;
  const a = cellVec(from);
  const b = cellVec(to);
  const steps = Math.max(4, Math.round(a.distanceTo(b) / 0.55));
  for (let i = 1; i <= steps; i++) {
    const p = i / steps;
    const target = a.clone().lerp(b, p);
    target.y = Math.sin(Math.PI * p) * 0.35 + p * 0.1;
    const ok = await hopPawn(entry, target, 130, 0.18);
    if (!ok) return false;
  }
  mesh.position.copy(b);
  return true;
}

// Kena ular: pion merayap mengikuti badan ular — jalur sinusoidal di
// sepanjang garis dari kotak kepala ke kotak ekor, turun perlahan.
async function animateSnake(entry, from, to) {
  const mesh = entry.mesh;
  const a = cellVec(from);
  const b = cellVec(to);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
  const dur = Math.min(1100, 380 + len * 55);
  const ok = await tween(dur, (k) => {
    const p = a.clone().lerp(b, k);
    // Rayapan: menyimpang kiri-kanan dari garis lurus, melandai ke belakang.
    const sway = Math.sin(k * Math.PI * 4) * 0.28 * Math.sin(Math.PI * Math.min(1, k * 1.15));
    p.add(side.clone().multiplyScalar(sway));
    p.y = Math.sin(Math.PI * k) * 0.22;
    mesh.position.copy(p);
    mesh.rotation.y = Math.sin(k * Math.PI * 4) * 0.5;
  });
  if (!ok) return false;
  mesh.rotation.y = 0;
  mesh.position.copy(b);
  squashPawn(entry, 0.22, 120);
  return true;
}

// Pion pemenang melompat-lompat terus sampai game diulang.
async function bounceWinner(entry, myId) {
  const mesh = entry.mesh;
  const baseY = mesh.position.y;
  while (myId === runId && phase === 'over') {
    const ok = await tween(480, (k) => {
      mesh.position.y = Math.sin(Math.PI * k) * 0.42;
    });
    mesh.position.y = baseY;
    if (!ok || myId !== runId) break;
  }
  mesh.position.y = baseY;
}

// Bintang v2: pion berputar + melompat kecil di tempat (sparkle),
// tetap di kotak yang sama.
async function animateStar(entry) {
  const mesh = entry.mesh;
  const base = mesh.position.clone();
  const ok = await tween(700, (k) => {
    mesh.rotation.y = k * Math.PI * 3;
    mesh.position.y = base.y + Math.abs(Math.sin(k * Math.PI * 3)) * 0.3;
    const pop = 1 + Math.sin(k * Math.PI * 2) * 0.15;
    mesh.scale.setScalar(pop);
  });
  mesh.rotation.y = 0;
  mesh.scale.setScalar(1);
  mesh.position.copy(base);
  return ok;
}

// Portal v2: pion menyusut, melesat ke atas melengkung, muncul di tujuan.
async function animatePortal(entry, from, to) {
  const mesh = entry.mesh;
  const a = cellVec(from);
  const b = cellVec(to);
  const baseScale = mesh.scale.x;
  // fase 1: tersedot ke dalam portal (menyusut + berputar)
  let ok = await tween(320, (k) => {
    const s = baseScale * (1 - k * 0.85);
    mesh.scale.setScalar(Math.max(0.15, s));
    mesh.position.lerpVectors(a, a.clone().add(new THREE.Vector3(0, 0.55, 0)), k);
    mesh.rotation.y = k * Math.PI * 4;
  });
  if (!ok) return false;
  // fase 2: melesat melengkung tinggi ke kotak tujuan (masih kecil)
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y += 1.4;
  const curve = new THREE.QuadraticBezierCurve3(a.clone().add(new THREE.Vector3(0, 0.55, 0)), mid, b);
  ok = await tween(480, (k) => {
    mesh.position.copy(curve.getPoint(k));
    mesh.rotation.y = (4 + k * 2) * Math.PI;
  });
  if (!ok) return false;
  // fase 3: muncul dari portal tujuan (kembali normal + squash)
  ok = await tween(220, (k) => {
    mesh.scale.setScalar(baseScale * (0.15 + 0.85 * k));
    mesh.position.y = Math.sin(Math.PI * k) * 0.25;
  });
  mesh.scale.setScalar(baseScale);
  mesh.rotation.y = 0;
  mesh.position.copy(b);
  if (ok) squashPawn(entry, 0.2, 120);
  return ok;
}

// Trampolin v2: menekan dulu (squash), lompat sangat tinggi melengkung,
// mendarat dengan squash besar.
async function animateTrampoline(entry, from, to) {
  const mesh = entry.mesh;
  const a = cellVec(from);
  const b = cellVec(to);
  const baseScale = mesh.scale.x;
  // fase 1: menekan trampolin (squash + turun)
  let ok = await tween(220, (k) => {
    const squash = 1 - Math.sin(Math.PI * k) * 0.4;
    mesh.scale.set(baseScale * (2 - squash), baseScale * squash, baseScale * (2 - squash));
    mesh.position.lerpVectors(a, a.clone().add(new THREE.Vector3(0, -0.08, 0)), k);
  });
  if (!ok) return false;
  // fase 2: melesat tinggi melengkung ke tujuan
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y += 1.6;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  ok = await tween(560, (k) => {
    mesh.position.copy(curve.getPoint(k));
    mesh.rotation.x = Math.sin(k * Math.PI) * 0.5;
    const stretch = 1 + Math.sin(Math.PI * k) * 0.25;
    mesh.scale.set(baseScale / stretch, baseScale * stretch, baseScale / stretch);
  });
  mesh.rotation.x = 0;
  mesh.scale.setScalar(baseScale);
  if (!ok) return false;
  mesh.position.copy(b);
  squashPawn(entry, 0.35, 180);
  return true;
}

// Jebakan v2: pion jatuh ke lubang (tenggelam + berputar) lalu melompat
// mundur ke kotak tujuan dengan agak berantakan.
async function animateTrap(entry, from, to) {
  const mesh = entry.mesh;
  const a = cellVec(from);
  const b = cellVec(to);
  const baseY = a.y;
  // fase 1: tenggelam ke dalam jebakan
  let ok = await tween(420, (k) => {
    mesh.position.copy(a);
    mesh.position.y = baseY - k * 0.35;
    mesh.rotation.z = k * Math.PI * 1.5;
    mesh.scale.setScalar(1 - k * 0.3);
  });
  if (!ok) return false;
  mesh.scale.setScalar(1);
  mesh.rotation.z = 0;
  // fase 2: terpental mundur ke tujuan (mantul kecil sekali)
  ok = await tween(450, (k) => {
    mesh.position.lerpVectors(a, b, k);
    mesh.position.y = baseY + Math.sin(Math.PI * k) * 0.55;
    mesh.rotation.y = Math.sin(k * Math.PI * 3) * 0.4;
  });
  mesh.rotation.y = 0;
  mesh.position.copy(b);
  if (ok) squashPawn(entry, 0.25, 140);
  return ok;
}

// ============================================================
// Animasi dadu 3D (~600ms)
// ============================================================
async function rollDice3D(value, dur = 600) {
  if (!diceGroup) return false;
  const from = diceRestPos.clone();
  const restQ = new THREE.Quaternion()
    .setFromAxisAngle(AXIS_Y, DICE_YAW)
    .multiply(DICE_FACE_QUAT[value]);
  const axis = new THREE.Vector3(Math.random() * 0.9 - 0.45, 1, Math.random() * 0.9 - 0.45).normalize();
  const turns = Math.PI * 2 * (2.2 + Math.random() * 1.8);
  const driftX = (Math.random() - 0.5) * 0.55;
  const driftZ = (Math.random() - 0.5) * 0.4;
  const spin = new THREE.Quaternion();

  const settle = () => {
    diceGroup.position.copy(from);
    diceGroup.quaternion.copy(restQ);
    diceGroup.scale.setScalar(1);
  };

  const ok = await tween(dur, (k) => {
    const e = k;
    diceGroup.position.set(
      from.x + Math.sin(e * Math.PI) * driftX,
      from.y + Math.abs(Math.sin(e * Math.PI * 2)) * 0.9,
      from.z + Math.sin(e * Math.PI) * driftZ,
    );
    spin.setFromAxisAngle(axis, turns * e);
    diceGroup.quaternion.copy(spin).multiply(restQ);
    const squash = 1 - Math.sin(Math.PI * Math.min(1, e * 1.15)) * 0.12;
    diceGroup.scale.set(squash, 2 - squash, squash);
  });
  if (!ok) return false;
  settle();
  return true;
}

// ============================================================
// UI & alur permainan
// ============================================================
function openSetup(chosenMode) {
  mode = chosenMode;
  if (mode === 'bot') {
    seats = [
      { name: 'Kamu', isBot: false, off: false, color: SEAT_COLORS[0] },
      { name: 'Bot Hijau', isBot: true, off: false, color: SEAT_COLORS[1] },
      { name: 'Bot Kuning', isBot: true, off: false, color: SEAT_COLORS[2] },
      { name: 'Bot Biru', isBot: true, off: false, color: SEAT_COLORS[3] },
    ];
    startGame();
    return;
  }
  if (mode === 'online') {
    startOnline();
    return;
  }
  // pass & mix: atur tiap seat manusia / bot / off (tidak ikut).
  seats = SEAT_NAMES.map((n, i) => ({ name: n, isBot: mode === 'mix', off: false, color: SEAT_COLORS[i] }));
  renderSeats();
  introEl.hidden = true;
  setupEl.hidden = false;
}

function renderSeats() {
  seatList.replaceChildren(
    ...seats.map((seat, i) => {
      const row = document.createElement('div');
      row.className = 'ul-seat' + (seat.off ? ' ul-seat--off' : '');
      const dot = document.createElement('span');
      dot.className = 'ul-seat__dot';
      dot.style.background = seat.color;
      const name = document.createElement('span');
      name.className = 'ul-seat__name';
      name.textContent = seat.off ? `${seat.name} (tidak ikut)` : seat.isBot ? `Bot ${seat.name}` : seat.name;
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className =
        'ul-seat__toggle' + (seat.off ? '' : seat.isBot ? ' ul-seat__toggle--on' : '');
      toggle.textContent = seat.off ? 'Off' : seat.isBot ? 'Bot' : 'Manusia';
      // Siklus: Manusia → Bot → Off → Manusia. Wajib ada minimal 1 pemain aktif.
      const activeCount = seats.filter((s) => !s.off).length;
      toggle.addEventListener('click', () => {
        if (seat.off) {
          seat.off = false;
          seat.isBot = false;
        } else if (seat.isBot) {
          if (activeCount <= 1) return; // minimal 1 pemain
          seat.off = true;
        } else {
          seat.isBot = true;
        }
        renderSeats();
      });
      row.append(dot, name, toggle);
      return row;
    }),
  );
}

// Mode online: cari lawan via backend (login) atau match lokal (tamu),
// jalankan game lokal yang sama; giliran remote masuk lewat event polling.
function startOnline() {
  introEl.hidden = true;
  setupEl.hidden = true;
  overEl.hidden = true;
  setHint('Mencari lawan…');
  online = { mySeat: null, handled: new Set() };
  startMatch('ular-v2', {
    cb: (match, fresh, mySeat) => {
      online.mySeat = mySeat;
      if (match.status === 'waiting') {
        setHint('Menunggu pemain kedua…');
        return;
      }
      if (!seats.length) {
        seats = (match.players || []).slice(0, 4).map((p, i) => ({
          name: p.name || `Pemain ${i + 1}`,
          isBot: false,
          off: false,
          color: SEAT_COLORS[i],
        }));
        startGame();
      }
      for (const ev of fresh) {
        if (online.handled.has(ev.seq)) continue;
        online.handled.add(ev.seq);
        if (ev.type === 'roll' && state && state.winner === null && phase !== 'anim') {
          state.dice = ev.dice;
          phase = 'anim';
          afterRoll(false); // jangan kirim ulang event remote
        }
      }
    },
  });
}

// Boleh lempar dadu sekarang? (manusia/bot-milik-pemain + giliran sendiri saat online)
function canRollNow() {
  return (
    state &&
    phase === 'roll' &&
    !activeSeats[state.turn].isBot &&
    (!online || state.turn === online.mySeat)
  );
}

function renderPlayers() {
  playersEl.replaceChildren(
    ...activeSeats.map((player, i) => {
      const row = document.createElement('div');
      row.className = 'ul-player' + (state && i === state.turn ? ' ul-player--active' : '');
      const dot = document.createElement('span');
      dot.className = 'ul-player__dot';
      dot.style.background = player.color;
      const name = document.createElement('span');
      name.className = 'ul-player__name';
      name.textContent = player.name;
      const info = document.createElement('span');
      info.className = 'ul-player__info';
      info.textContent = state ? `kotak ${state.pos[i]}` : 'kotak 0';
      row.append(dot, name, info);
      if (player.isBot) {
        const tag = document.createElement('span');
        tag.className = 'ul-player__tag';
        tag.textContent = 'Bot';
        row.appendChild(tag);
      }
      return row;
    }),
  );
}

function addLog(html) {
  const li = document.createElement('li');
  li.innerHTML = html;
  logEl.prepend(li);
  while (logEl.children.length > 40) logEl.lastChild.remove();
}

function colorName(i) {
  return `<b>${activeSeats[i].name}</b>`;
}

function stopDiceShuffle() {
  if (diceShuffleTimer) {
    clearInterval(diceShuffleTimer);
    diceShuffleTimer = 0;
  }
  diceBtn.classList.remove('ul-dice--rolling');
}

function resetDiceMesh() {
  if (!diceGroup) return;
  diceGroup.position.copy(diceRestPos);
  diceGroup.scale.setScalar(1);
  diceGroup.quaternion.setFromAxisAngle(AXIS_Y, DICE_YAW).multiply(DICE_FACE_QUAT[2]);
}

function startGame() {
  introEl.hidden = true;
  setupEl.hidden = true;
  overEl.hidden = true;
  clearTimeout(botTimer);
  clearInterval(turnTick);
  renderTimer(null);
  stopDiceShuffle();
  cancelTweens();
  runId += 1;
  pulseFx = null;
  if (pulseRing) pulseRing.visible = false;

  if (mode !== 'online' && online) {
    online.stop?.();
    online = null;
  }

  activeSeats = seats.filter((s) => !s.off);
  pendingPowerUp = null;
  state = {
    pos: activeSeats.map(() => 0),
    turn: 0,
    winner: null,
    powerUps: activeSeats.map(() => null),
  };
  phase = 'roll';
  ORBIT.yaw = 0;
  ORBIT.yawTarget = 0;
  ORBIT.radius = 19.6;
  ORBIT.radiusTarget = 19.6;
  resetDiceMesh();

  buildPawns();
  snapPawns();
  highlightActive(false);
  renderPlayers();
  renderPowerUps();
  updateTurn();
  addLog('Permainan dimulai. Semoga hoki!');
  setDiceEnabled(canRollNow());
  maybeBotRoll();
}

function setDiceEnabled(enabled) {
  diceBtn.disabled = !enabled;
}

function updateTurn() {
  const player = activeSeats[state.turn];
  turnName.textContent = player.name;
  turnDot.style.background = player.color;
  playerLight.color.set(player.color);
  // Tampilkan aura Shield di pion yang sedang memegang / menyiapkan Shield.
  pawns.forEach((p, i) => {
    if (p?.shieldMesh) {
      p.shieldMesh.visible = state.powerUps?.[i] === 'shield';
    }
  });
  const curPos = state.pos[state.turn];
  if (!player.isBot && curPos >= 94 && curPos < 100) {
    const need = 100 - curPos;
    setHint(`<b>${player.name}</b> butuh angka <b>${need}</b> untuk finis!`);
  }
  startTurnClock();
}

// Timer 30 detik per giliran. Habis → lempar dadu otomatis (samain kyk ludo).
function startTurnClock() {
  clearInterval(turnTick);
  turnDeadline = performance.now() + TURN_LIMIT * 1000;
  renderTimer(TURN_LIMIT);
  turnTick = setInterval(() => {
    if (!state || phase === 'over' || phase === 'intro') {
      clearInterval(turnTick);
      renderTimer(null);
      return;
    }
    const left = Math.max(0, (turnDeadline - performance.now()) / 1000);
    renderTimer(left);
    if (left <= 0) {
      clearInterval(turnTick);
      autoPlayTurn();
    }
  }, 250);
}

function renderTimer(left) {
  if (left === null) {
    turnTimer.textContent = '';
    turnTimer.classList.remove('ul-turn__timer--warn');
    turnBarFill.classList.remove('ul-turn-bar__fill--warn');
    turnBarFill.style.transform = 'scaleX(1)';
    return;
  }
  turnTimer.textContent = `${Math.ceil(left)}s`;
  turnBarFill.style.transform = `scaleX(${left / TURN_LIMIT})`;
  const warn = left <= 5;
  turnTimer.classList.toggle('ul-turn__timer--warn', warn);
  turnBarFill.classList.toggle('ul-turn-bar__fill--warn', warn);
}

function autoPlayTurn() {
  if (!state || phase !== 'roll') return;
  if (online && state.turn !== online.mySeat) return;
  if (activeSeats[state.turn].isBot) return; // bot punya jadwal sendiri
  addLog(`<b>${activeSeats[state.turn].name}</b> kehabisan waktu — dilempar otomatis.`);
  doRoll();
}

function setHint(html) {
  diceHint.innerHTML = html;
}

function maybeBotRoll() {
  if (phase !== 'roll' || !activeSeats[state.turn].isBot) return;
  setDiceEnabled(false);
  const myId = runId;
  botTimer = setTimeout(() => {
    if (myId === runId) doRoll();
  }, 700);
}

// Power-up v2: dipilih manusia sebelum lempar dadu; bot pakai botPowerUp().
let pendingPowerUp = null;

function renderPowerUps() {
  if (!state) return;
  const pi = state.turn;
  const pu = state.powerUps?.[pi] || null;
  if (!powerupBox) return;
  if (!pu) {
    powerupBox.hidden = true;
    powerupLabel.textContent = '';
    return;
  }
  const wasHidden = powerupBox.hidden;
  powerupBox.hidden = false;
  powerupLabel.textContent = `${activeSeats[pi].name}: ${POWERUP_LABEL[pu]}`;
  const active = canRollNow() && !activeSeats[pi].isBot;
  powerupBtn.disabled = !active || pendingPowerUp === pu;
  powerupBtn.textContent = pendingPowerUp === pu ? 'Siap dipakai!' : 'Pakai';
  // Pop-in saat pertama muncul untuk pemain ini.
  if (wasHidden) {
    powerupBox.classList.remove('ul-powerup--pop');
    void powerupBox.offsetWidth;
    powerupBox.classList.add('ul-powerup--pop');
  }
}

powerupBtn?.addEventListener('click', () => {
  if (!state || !canRollNow() || activeSeats[state.turn].isBot) return;
  const pu = state.powerUps?.[state.turn];
  if (!pu) return;
  pendingPowerUp = pu;
  addLog(`${colorName(state.turn)} menyiapkan <b>${POWERUP_LABEL[pu]}</b> untuk lemparan ini.`);
  setHint(`<b>${POWERUP_LABEL[pu]}</b> aktif — lempar dadu!`);
  renderPowerUps();
});

function doRoll(extraPowerUp = null) {
  if (!state || phase !== 'roll') return;
  phase = 'anim';
  setDiceEnabled(false);
  sfx.unlock();

  const value = rollDice();
  const myId = runId;
  const pi = state.turn;
  // Bot: pilih power-up otomatis; manusia: dari tombol Pakai (pendingPowerUp).
  let pendingPu = extraPowerUp;
  if (!pendingPu && activeSeats[pi].isBot && state.powerUps?.[pi]) {
    pendingPu = botPowerUp(state, pi, value);
  }
  if (!pendingPu) pendingPu = pendingPowerUp;
  pendingPowerUp = null;
  // Swap butuh posisi saat ini — aman karena takeTurn pakai state.pos terkini.
  diceBtn.classList.add('ul-dice--rolling');
  sfx.diceRoll(0.6);

  let ticks = 0;
  stopDiceShuffle();
  diceBtn.classList.add('ul-dice--rolling');
  diceShuffleTimer = setInterval(() => {
    try {
      diceFace.textContent = String(1 + Math.floor(Math.random() * 6));
      if (++ticks >= 8) {
        clearInterval(diceShuffleTimer);
        diceShuffleTimer = 0;
      }
    } catch (err) {
      console.error('[ular-v2] doRoll:', err);
      window.__errs = (window.__errs || []).concat(String(err));
      clearInterval(diceShuffleTimer);
      diceShuffleTimer = 0;
    }
  }, 55);

  rollDice3D(value, 600)
    .then((ok) => {
      if (!ok || myId !== runId) return;
      stopDiceShuffle();
      diceFace.textContent = String(value);
      if (state) state.dice = value;
      sfx.diceLand();
      afterRoll(true, pendingPu);
    })
    .catch((err) => {
      console.error('[ular-v2] rollDice3D:', err);
      window.__errs = (window.__errs || []).concat(String(err));
      stopDiceShuffle();
      diceFace.textContent = String(value);
      if (state) state.dice = value;
      sfx.diceLand();
      if (myId === runId) afterRoll(true, pendingPu);
    });
}

async function afterRoll(sendEvent = true, powerUp = null) {
  if (!state) return;
  const pi = state.turn;
  const dice = state.dice;
  const from = state.pos[pi];
  if (online && sendEvent) online.send('roll', { seat: pi, dice, powerUp });
  state.rolls = (state.rolls || 0) + 1;
  addLog(`${colorName(pi)} melempar <b>${dice}</b>.`);

  // Power-up v2: shield/double/swap/reroll — dipakai sebelum lempar dadu.
  if (powerUp && POWERUP_LABEL[powerUp]) {
    addLog(`${colorName(pi)} memakai <b>${POWERUP_LABEL[powerUp]}</b>.`);
  }

  // Blokir kalau melewati 100 — di v2 mantul mundur, jadi tidak pernah diblokir.
  // (dipindah ke takeTurn: to > 100 → mantul)

  const { pos, landedAt, blockedHazard, events, extra, gainedPowerUp } = takeTurn(state, pi, dice, powerUp);

  highlightActive(false);
  const entry = pawns[pi];
  const myId = runId;

  // Animasi lompat sel per sel menuju kotak pendaratan sebenarnya (sudah akurat untuk Double & Bounce).
  let ok = true;
  if (landedAt !== from && !events.includes('swap')) {
    ok = await animateSteps(entry, from, landedAt);
  } else {
    ok = await hopPawn(entry, cellVec(landedAt), 260, 0.45);
  }
  if (!ok || myId !== runId) return;

  if (events.includes('bounce')) {
    addLog(`${colorName(pi)} kelebihan langkah — mantul ke kotak ${landedAt}.`);
  }

  if (blockedHazard) {
    const hazName = blockedHazard === 'snake' ? 'ular' : blockedHazard === 'trap' ? 'jebakan' : 'portal turun';
    addLog(`🛡️ <b>Shield</b> ${colorName(pi)} menahan ${hazName}!`);
    sfx.shieldBlock();
    triggerPulse(entry.mesh.position.clone(), '#4be8ff');
  }

  // Tangga: pion menyusuri tangga naik. Ular: pion merayap turun badan ular.
  if (events.includes('ladder')) {
    addLog(`${colorName(pi)} <b>naik tangga</b> ke kotak ${pos}!`);
    sfx.ladder();
    triggerPulse(entry.mesh.position.clone(), '#ffd75e');
    ok = await animateLadder(entry, landedAt, pos);
  } else if (events.includes('snake')) {
    addLog(`${colorName(pi)} <b>kena ular</b> turun ke kotak ${pos}.`);
    sfx.snake();
    triggerCamShake(Math.min(0.32, 0.14 + Math.abs(landedAt - pos) * 0.004));
    triggerPulse(entry.mesh.position.clone(), '#c8543e');
    ok = await animateSnake(entry, landedAt, pos);
  } else if (events.includes('win')) {
    addLog(`${colorName(pi)} mencapai <b>100</b>!`);
    sfx.home();
  }
  if (!ok || myId !== runId) return;

  // Efek kotak spesial v2: portal, trampolin, jebakan, power-up, swap.
  const vPos = entry.mesh.position.clone();
  if (events.includes('swap')) {
    addLog(`${colorName(pi)} <b>menukar posisi</b> ke kotak ${pos}!`);
    sfx.portal();
    triggerPulse(vPos, '#4be8ff');
  } else if (events.includes('portal')) {
    addLog(`${colorName(pi)} <b>masuk portal</b> ke kotak ${pos}!`);
    sfx.portal();
    triggerPulse(vPos, '#9b59b6');
    ok = await animatePortal(entry, landedAt, pos);
  } else if (events.includes('trampoline')) {
    addLog(`${colorName(pi)} <b>trampolin</b> melompat ke kotak ${pos}!`);
    sfx.trampoline();
    triggerPulse(vPos, '#2ecc71');
    ok = await animateTrampoline(entry, landedAt, pos);
  } else if (events.includes('trap')) {
    addLog(`${colorName(pi)} <b>kena jebakan</b> mundur ke kotak ${pos}.`);
    sfx.trap();
    triggerCamShake(0.18);
    triggerPulse(vPos, '#e74c3c');
    ok = await animateTrap(entry, landedAt, pos);
  }
  if (events.includes('powerup')) {
    addLog(`${colorName(pi)} menemukan <b>${POWERUP_LABEL[gainedPowerUp]}</b> di kotak ${pos}!`);
    sfx.pickup(true);
    triggerPulse(vPos, '#f39c12');
    ok = await animateStar(entry);
    renderPowerUps();
  }
  if (!ok || myId !== runId) return;

  snapPawns();
  pawns.forEach((p, i) => {
    if (p?.shieldMesh) p.shieldMesh.visible = state.powerUps?.[i] === 'shield';
  });
  renderPlayers();
  renderPowerUps();

  if (state.winner !== null) {
    finishGame();
    return;
  }

  setHint(extra ? `${activeSeats[pi].name} dapat giliran ekstra!` : 'Giliran berikutnya…');
  endMove(extra);
}

function endMove(extra) {
  if (!state || state.winner !== null) return;
  nextTurn(state, extra, activeSeats.length);
  updateTurn();
  phase = 'roll';
  setDiceEnabled(canRollNow());
  highlightActive(true);
  maybeBotRoll();
}

function finishGame() {
  phase = 'over';
  clearInterval(turnTick);
  renderTimer(null);
  setDiceEnabled(false);
  highlightActive(false);

  const winner = state.winner;
  const winnerName = activeSeats[winner].name;
  const humanWon = !activeSeats[winner].isBot;
  if (online) online.send('finish', {});

  // Skor: menang = 100 - jumlah lemparan*2 (makin cepat makin tinggi), min 20.
  const score = humanWon ? Math.max(20, 120 - state.rolls * 2) : 0;

  overTitle.textContent = `${winnerName} Menang!`;
  overDetail.innerHTML = humanWon
    ? `Kamu mencapai kotak 100 lebih dulu. Skor: <b>${score}</b>.`
    : `Bot lebih dulu mencapai kotak 100. Coba lagi!`;
  overEl.hidden = false;

  const myId = runId;
  if (pawns[winner]) bounceWinner(pawns[winner], myId);
  sfx.gameOver();
  if (humanWon) {
    saveHighScore('ular-v2', score).then(({ isNewBest }) => {
      if (isNewBest) addLog(`Rekor baru: <b>${score}</b>!`);
      ularLb?.refresh();
    });
  }
}

// ============================================================
// Event listener UI
// ============================================================
document.querySelectorAll('.ul-mode').forEach((btn) => {
  btn.addEventListener('click', () => openSetup(btn.dataset.mode));
});

btnPlay.addEventListener('click', () => startGame());

btnBack.addEventListener('click', () => {
  setupEl.hidden = true;
  introEl.hidden = false;
});

btnAgain.addEventListener('click', () => {
  overEl.hidden = true;
  startGame();
});

btnRestart.addEventListener('click', () => {
  if (phase === 'intro') return;
  clearTimeout(botTimer);
  overEl.hidden = true;
  startGame();
});

btnSound.addEventListener('click', () => {
  muted = !muted;
  btnSound.setAttribute('aria-pressed', String(!muted));
  soundLabel.textContent = muted ? 'Bisu' : 'Suara';
});

let panelHidden = false;
function setPanelHidden(hidden) {
  panelHidden = hidden;
  appEl.classList.toggle('ul-app--panel-hidden', hidden);
  btnPanel.setAttribute('aria-pressed', String(!hidden));
  if (btnPanelToggle) {
    btnPanelToggle.setAttribute('aria-pressed', String(!hidden));
    btnPanelToggle.textContent = hidden ? 'Info' : 'Tutup';
  }
}
btnPanel.addEventListener('click', () => setPanelHidden(!panelHidden));
if (btnPanelToggle) {
  btnPanelToggle.addEventListener('click', () => setPanelHidden(!panelHidden));
}
if (
  window.matchMedia(
    '(max-width: 760px) and (min-height: 521px), (pointer: coarse) and (orientation: portrait)',
  ).matches
) {
  setPanelHidden(true);
}

diceBtn.addEventListener('click', () => {
  if (canRollNow()) doRoll();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space' && canRollNow()) {
    event.preventDefault();
    doRoll();
  } else if (event.code === 'KeyR') {
    btnRestart.click();
  } else if (event.code === 'KeyM') {
    btnSound.click();
  } else if (event.code === 'KeyP') {
    btnPanel.click();
  }
});

// Kumpulkan error runtime buat diagnosis cepat.
window.addEventListener('error', (event) => {
  window.__errs = (window.__errs || []).concat(String(event.message || event.error));
});
window.addEventListener('unhandledrejection', (event) => {
  window.__errs = (window.__errs || []).concat(String(event.reason));
});

// ============================================================
// Cleanup WebGL saat pindah halaman
// ============================================================
function dispose3D() {
  if (disposed) return;
  disposed = true;
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('orientationchange', onOrientationChange);
  window.removeEventListener('pagehide', dispose3D);
  window.removeEventListener('beforeunload', dispose3D);
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (canvas) {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
  }
  clearTimeout(botTimer);
  clearInterval(diceShuffleTimer);
  cancelTweens();

  if (scene) {
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) mat.dispose();
      }
    });
  }
  for (const tex of diceTextures) {
    if (tex && typeof tex.dispose === 'function') tex.dispose();
  }
  diceTextures = [];

  if (renderer) {
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch {
      /* konteks mungkin sudah hilang */
    }
    renderer = null;
  }
  scene = null;
  camera = null;
  boardGroup = null;
  diceGroup = null;
  dustPoints = null;
  pawns = [];
  tilesMesh = null;
  tableMesh = null;
}

// ============================================================
// Init
// ============================================================
async function init() {
  try {
    await buildScene();
    buildAttractPawns();
    bindPointerControls();
    resizeObserver = new ResizeObserver(() => handleResize());
    resizeObserver.observe(boardEl);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', onOrientationChange);
    window.addEventListener('pagehide', dispose3D);
    window.addEventListener('beforeunload', dispose3D);
    lastFrame = performance.now();
    rafId = requestAnimationFrame(tick);
  } catch (err) {
    console.error('[ular] init 3D:', err);
    window.__errs = (window.__errs || []).concat(String(err));
    if (boardEl) {
      boardEl.innerHTML =
        '<p class="ul-board-fallback">WebGL tidak tersedia di browser ini. Coba browser lain untuk memainkan Ular Tangga 3D.</p>';
    }
  }

  const best = getHighScore('ular-v2');
  if (best > 0) addLog(`Rekor kamu: <b>${best}</b>.`);

  // Hook debug kecil untuk verifikasi otomatis (tidak mengubah aturan main).
  window.__ularDebug = {
    get state() {
      return state;
    },
    get phase() {
      return phase;
    },
    get pawns() {
      return pawns;
    },
    get orbit() {
      return ORBIT;
    },
    get scene() {
      return scene;
    },
    get camera() {
      return camera;
    },
    get renderer() {
      return renderer;
    },
    get dice() {
      return diceGroup;
    },
    get tweenCount() {
      return tweens.length;
    },
    setTimeScale(v) {
      timeScale = Math.max(0.25, Number(v) || 1);
    },
    roll: () => doRoll(),
  };
}

init();
