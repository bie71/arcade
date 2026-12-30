// ============================================================
// Ludo 3D — papan klasik 2-4 pemain di atas meja arcade.
// Aturan main tetap 100% dari game.js; file ini cuma rendering
// Three.js + alur UI (intro, dadu, giliran, skor).
// ============================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildStudioEnv, makeBrassMaterial, makeWoodPBR, makeDicePBR } from '../../shared/materials.js';
import { getHighScore, saveHighScore } from '../../shared/storage.js';
import { createLeaderboard } from '../../shared/leaderboard.js';
import { createAudio } from '../../shared/audio.js';
import { startMatch } from '../../shared/online.js';
import {
  COLORS,
  COLOR_LABEL,
  RING,
  SAFE_CELLS,
  START_INDEX,
  NEST_SLOTS,
  HOME_COL,
  createGame,
  rollDice,
  legalPawns,
  movePawn,
  botChoose,
  cellOf,
} from './game.js';

// ============================================================
// Elemen DOM (HUD tetap HTML di atas canvas)
// ============================================================
const boardEl = document.getElementById('board');
const canvas = document.getElementById('ludo-canvas');
const playersEl = document.getElementById('players');

// Leaderboard global di panel samping.
const ludoLb = createLeaderboard('ludo', { mount: document.getElementById('ld-leaderboard') });
const logEl = document.getElementById('log');
const diceBtn = document.getElementById('btn-dice');
const diceFace = document.getElementById('dice-face');
const diceHint = document.getElementById('dice-hint');
const turnDot = document.getElementById('turn-dot');
const turnName = document.getElementById('turn-name');
const turnTimer = document.getElementById('turn-timer');
const turnBarFill = document.getElementById('turn-bar-fill');
const introEl = document.getElementById('intro');
const setupEl = document.getElementById('setup');
const overEl = document.getElementById('over');
const seatList = document.getElementById('seat-list');
const overTitle = document.getElementById('over-title');
const overDetail = document.getElementById('over-detail');
const btnSound = document.getElementById('btn-sound');
const soundLabel = document.getElementById('sound-label');
const btnPlay = document.getElementById('btn-play');
const btnBack = document.getElementById('btn-back');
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

// Warna 3D: sedikit lebih terang dari CSS supaya tetap pop di bawah lampu.
const PAWN_HEX = {
  red: '#ff6b5e',
  green: '#58cf8a',
  yellow: '#ffd75e',
  blue: '#5aa9ff',
};

// ============================================================
// State UI (sama seperti versi 2D)
// ============================================================
const audio = createAudio();
let muted = false;

// Bungkus audio supaya bisa dibisukan lewat tombol Suara.
const sfx = new Proxy(audio, {
  get(target, prop) {
    const fn = target[prop];
    return typeof fn === 'function' && !muted ? fn.bind(target) : () => {};
  },
});

// Gestur apa pun (klik/tap/keydown) me-resume AudioContext.
window.addEventListener('pointerdown', () => sfx.resumeFromGesture(), { capture: true });
window.addEventListener('keydown', () => sfx.resumeFromGesture(), { capture: true });
let mode = null; // 'bot' | 'pass' | 'mix' | 'online'
let seats = []; // { name, isBot } per baris seat
let online = null; // { mySeat, handled:Set } saat mode online
let state = null;
let phase = 'intro'; // intro | roll | pick | anim | over
let pendingExtra = false; // giliran sama karena dadu 6 / capture / home
let botTimer = 0;
// Batas waktu per giliran (detik). Habis → auto lempar / auto pilih pion.
const TURN_LIMIT = 30;
let turnDeadline = 0;
let turnTick = 0;
let botRethrow = false;
let diceShuffleTimer = 0;
let runId = 0; // token supaya animasi lama tidak nyangkut setelah restart

// ============================================================
// Koordinat papan 3D
// Papan lokal: x = -(kolom - 7) * CELL, z = -(baris - 7) * CELL.
// Grup papan diputar X -55° dan kamera di sisi -Z, jadi tampilan
// tetap sama seperti papan klasik (hijau kiri-atas, merah kiri-bawah).
// ============================================================
const CELL = 0.62;
const TILE = CELL * 0.9;
const BOARD_SPAN = 15 * CELL;
const BOARD_HALF = BOARD_SPAN / 2;
const TILT_X = THREE.MathUtils.degToRad(-55);
const TABLE_Y = -4.05;

const cellX = (c) => -(c - 7) * CELL;
const cellZ = (r) => -(r - 7) * CELL;

// Palet papan klasik.
const C_BRIGHT = {
  red: new THREE.Color('#e4584d'),
  green: new THREE.Color('#52c483'),
  yellow: new THREE.Color('#f3cb52'),
  blue: new THREE.Color('#5499ec'),
};
const C_BASE = {
  red: new THREE.Color('#b63d34'),
  green: new THREE.Color('#3a9c66'),
  yellow: new THREE.Color('#c79f35'),
  blue: new THREE.Color('#3d7bc7'),
};
const C_PATH = new THREE.Color('#ece5d3');
const C_CREAM = new THREE.Color('#f4eee0');
const C_DOT = new THREE.Color('#22303f');

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

// ============================================================
// Variabel 3D
// ============================================================
let renderer = null;
let scene = null;
let camera = null;
let boardGroup = null;
let tableMesh = null;
let tilesMesh = null;
let homeMesh = null;
let pawnGeo = null;
let ringGeo = null;
let pawns = []; // [playerIdx][pawnIdx] -> { mesh, mat, ring, color }
let pawnList = []; // semua pion (untuk raycast & dispose)
let movableSet = new Set(); // kode "pi:k" pion yang boleh jalan
let diceGroup = null;
let diceRestPos = new THREE.Vector3();
const DICE_YAW = 0.32;
let diceTextures = [];
let dustPoints = null;
let dustBase = null;
let dustSpeeds = null;
let dustPhase = null;
const tmpColor = new THREE.Color();
let playerLight = null;
let keyLight = null;
let spotLight = null;
let pulseRing = null;
let pulseFx = null;
let previewRing = null;

// Kamera orbit terbatas: yaw ±30°, pitch tetap, zoom terbatas.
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
let hoverKey = null;

// Animasi tween sederhana (dipakai pion, dadu, efek).
const tweens = [];
let clockTime = 0;
let lastFrame = 0;
let rafId = 0;
let timeScale = 1; // pengali waktu animasi (debug/verifikasi otomatis)
let disposed = false;
let resizeObserver = null;

// Quaternion akhir dadu supaya angka `value` ada di muka atas (+Y).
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
const easeInOutQuad = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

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

  // Serat kayu: garis-garis panjang bergelombang.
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
  // Beberapa mata kayu samar.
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

  // Muka dadu krem dengan sudut membulat dan bayangan tepi.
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

  // Pips gelap dengan sedikit kilau.
  for (const p of DICE_PIPS[value]) {
    const col = p % 3;
    const row = Math.floor(p / 3);
    const x = 32 + col * 32;
    const y = 32 + row * 32;
    g.fillStyle = '#18212e';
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

// Background galaxy: nebula ungu-biru + bintang + bintang jatuh.
function makeBgTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');

  // Dasar gradasi deep-space.
  const grad = g.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, '#050716');
  grad.addColorStop(0.5, '#0a0f2e');
  grad.addColorStop(1, '#12082a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 1024);

  // Nebula: beberapa blob radial warna lembut.
  const nebulae = [
    [260, 300, 340, 'rgba(88, 60, 200, 0.20)'],
    [720, 220, 300, 'rgba(40, 90, 220, 0.16)'],
    [520, 640, 380, 'rgba(150, 50, 180, 0.12)'],
    [140, 760, 260, 'rgba(30, 140, 200, 0.10)'],
  ];
  for (const [x, y, r, col] of nebulae) {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 1024, 1024);
  }

  // Bintang: kecil, sedang, dan beberapa yang terang dengan kilau silang.
  for (let i = 0; i < 320; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = Math.random() * 1.4 + 0.3;
    const a = 0.3 + Math.random() * 0.6;
    g.fillStyle = `rgba(200, 220, 255, ${a})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Bintang terang + cross flare.
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 700;
    const r = 2 + Math.random() * 2.5;
    const rg = g.createRadialGradient(x, y, 0, x, y, r * 4);
    rg.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    rg.addColorStop(0.3, 'rgba(180, 210, 255, 0.5)');
    rg.addColorStop(1, 'rgba(180, 210, 255, 0)');
    g.fillStyle = rg;
    g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    g.strokeStyle = 'rgba(220, 235, 255, 0.55)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x - r * 3.5, y);
    g.lineTo(x + r * 3.5, y);
    g.moveTo(x, y - r * 3.5);
    g.lineTo(x, y + r * 3.5);
    g.stroke();
  }

  // Bintang jatuh (garis tipis miring).
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * 900;
    const y = Math.random() * 400;
    const len = 40 + Math.random() * 70;
    const lg = g.createLinearGradient(x, y, x + len, y + len * 0.35);
    lg.addColorStop(0, 'rgba(255, 255, 255, 0)');
    lg.addColorStop(0.7, 'rgba(200, 225, 255, 0.5)');
    lg.addColorStop(1, 'rgba(255, 255, 255, 0.9)');
    g.strokeStyle = lg;
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + len * 0.35);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDustTexture() {  const c = document.createElement('canvas');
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
// Papan 3D: 15x15 sel digabung jadi satu geometry (1 draw call)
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

  const isBase = (r, c) =>
    (r <= 5 && c <= 5) || (r <= 5 && c >= 9) || (r >= 9 && c <= 5) || (r >= 9 && c >= 9);
  const baseColor = (r, c) => {
    if (r <= 5 && c <= 5) return 'green';
    if (r <= 5 && c >= 9) return 'yellow';
    if (r >= 9 && c <= 5) return 'red';
    return 'blue';
  };

  // Warna sel start + home stretch (sama persis dengan aturan lama).
  const cellColor = new Map();
  for (const color of COLORS) {
    const si = START_INDEX[color];
    cellColor.set(RING[si].join(), color);
    for (const [r, c] of HOME_COL[color]) cellColor.set(`${r},${c}`, color);
  }
  const ringIndex = new Map(RING.map((cell, i) => [cell.join(), i]));

  const geoms = [];

  // 1) Empat basis sudut 6x6 + piringan nest + ring slot pion.
  for (const color of COLORS) {
    const cols = color === 'green' || color === 'red' ? [0, 5] : [9, 14];
    const rows = color === 'green' || color === 'yellow' ? [0, 5] : [9, 14];
    const centerC = (cols[0] + cols[1]) / 2;
    const centerR = (rows[0] + rows[1]) / 2;
    const bx = cellX(centerC);
    const bz = cellZ(centerR);
    const span = 6 * CELL;
    pushBox(geoms, bx, -0.012, bz, span - 0.06, 0.07, span - 0.06, C_BASE[color]);
    // Piringan krem tempat pion duduk di nest.
    pushBox(geoms, bx, 0.004, bz, span - 0.95, 0.045, span - 0.95, C_CREAM);
    // Ring slot (4 posisi NEST_SLOTS).
    for (const [r, c] of NEST_SLOTS[color]) {
      const ring = new THREE.RingGeometry(0.2, 0.25, 28).rotateX(-Math.PI / 2);
      ring.translate(cellX(c), 0.009, cellZ(r));
      pushColored(geoms, ring, C_BRIGHT[color]);
    }
  }

  // 2) Sel lintasan + home stretch (sel tengah 3x3 ditangani terpisah).
  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      if (isBase(r, c)) continue;
      if (r >= 6 && r <= 8 && c >= 6 && c <= 8) continue;
      const key = `${r},${c}`;
      const color = cellColor.get(key);
      const col = color ? C_BRIGHT[color] : C_PATH;
      pushBox(geoms, cellX(c), 0, cellZ(r), TILE, 0.07, TILE, col);

      // Sel aman: titik gelap kecil di tengah sel.
      const idx = ringIndex.get(key);
      if (idx !== undefined && SAFE_CELLS.has(idx)) {
        const dot = new THREE.CircleGeometry(0.075, 20).rotateX(-Math.PI / 2);
        dot.translate(cellX(c), 0.008, cellZ(r));
        pushColored(geoms, dot, C_DOT);
      }
    }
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
  tilesMesh.name = 'ludo-tiles';
  group.add(tilesMesh);

  // 3) Tengah papan: alas gelap + 4 segitiga home (hijau/kuning/biru/merah).
  const centerBase = new THREE.Mesh(
    new THREE.BoxGeometry(3 * CELL, 0.06, 3 * CELL),
    new THREE.MeshStandardMaterial({ color: '#141c2c', roughness: 0.6, metalness: 0.2 }),
  );
  centerBase.position.y = -0.028;
  centerBase.receiveShadow = true;
  group.add(centerBase);

  const hh = 1.46 * CELL;
  const hy = 0.008;
  const triDefs = [
    // Home stretch tiap warna: green kiri (+X), yellow atas (+Z), blue kanan (-X), red bawah (-Z).
    ['green', [hh, hy, -hh], [hh, hy, hh], [0, hy, 0]],
    ['yellow', [-hh, hy, hh], [hh, hy, hh], [0, hy, 0]],
    ['blue', [-hh, hy, -hh], [-hh, hy, hh], [0, hy, 0]],
    ['red', [hh, hy, -hh], [-hh, hy, -hh], [0, hy, 0]],
  ];
  const triPos = [];
  const triCol = [];
  const triNorm = [];
  for (const [color, a, b, c] of triDefs) {
    triPos.push(...a, ...b, ...c);
    const col = C_BRIGHT[color];
    for (let i = 0; i < 3; i++) {
      triCol.push(col.r, col.g, col.b);
      triNorm.push(0, 1, 0);
    }
  }
  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute('position', new THREE.Float32BufferAttribute(triPos, 3));
  triGeo.setAttribute('color', new THREE.Float32BufferAttribute(triCol, 3));
  triGeo.setAttribute('normal', new THREE.Float32BufferAttribute(triNorm, 3));
  homeMesh = new THREE.Mesh(
    triGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
  );
  homeMesh.receiveShadow = true;
  homeMesh.name = 'ludo-home';
  group.add(homeMesh);

  // 4) Rangka kayu walnut PBR ber-bevel (albedo + bump + roughness + oil clearcoat) + lis kuningan.
  const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
  const walnut = makeWoodPBR(THREE, { pale: '#6d4426', dark: '#27150a', size: 512, repeatX: 2, repeatY: 2, seed: 23, maxAniso });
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

  // 4 sudut kuningan konduktor sejati (memantul kartu cahaya PMREM).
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
// Pion 3D: alas bulat + batang kerucut + bola kepala (tinggi ~0.3)
// ============================================================
function buildPawnGeometry() {
  // Pion pion klasik: alas lebar → kaki gradual → kerah → leher → kepala.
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
  const merged = mergeGeometries(
    [base, baseRing, lowerBody, upperBody, collar, neck, head],
    false,
  );
  for (const g of [base, baseRing, lowerBody, upperBody, collar, neck, head]) g.dispose();
  return merged;
}

// Pajangan pion warna-warni di nest saat layar intro (sebelum game mulai).
let attractGroup = null;
function buildAttractPawns() {
  if (!boardGroup || attractGroup) return;
  attractGroup = new THREE.Group();
  attractGroup.name = 'attract-pawns';
  for (const color of COLORS) {
    for (let k = 0; k < 4; k++) {
      const mat = new THREE.MeshStandardMaterial({
        color: PAWN_HEX[color],
        roughness: 0.22,
        metalness: 0.25,
        emissive: PAWN_HEX[color],
        emissiveIntensity: 0.08,
      });
      const mesh = new THREE.Mesh(pawnGeo, mat);
      mesh.castShadow = true;
      mesh.position.copy(nestVec(color, k));
      attractGroup.add(mesh);
    }
  }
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
  // Bersihkan pion lama (kalau mulai game baru).
  clearAttractPawns();
  for (const row of pawns) {
    for (const p of row) {
      boardGroup.remove(p.mesh);
      p.mat.dispose();
      p.ring.material.dispose();
    }
  }
  pawns = [];
  pawnList = [];
  movableSet.clear();

  state.players.forEach((player, pi) => {
    pawns[pi] = [];
    player.pawns.forEach((_, k) => {
      const mat = new THREE.MeshStandardMaterial({
        color: PAWN_HEX[player.color],
        roughness: 0.22,
        metalness: 0.25,
        emissive: PAWN_HEX[player.color],
        emissiveIntensity: 0.06,
      });
      const mesh = new THREE.Mesh(pawnGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.userData = { pi, k };
      mesh.name = `pawn-${player.color}-${k}`;

      // Ring highlight di bawah pion (muncul kalau pion bisa jalan).
      const ringMat = new THREE.MeshBasicMaterial({
        color: PAWN_HEX[player.color],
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

      boardGroup.add(mesh);
      const entry = { mesh, mat, ring, color: player.color };
      pawns[pi][k] = entry;
      pawnList.push(mesh);
    });
  });
}

// Hitung posisi target tiap pion (termasuk sebaran kalau satu sel diisi >1 pion).
function computeTargets() {
  const groups = new Map();
  for (let pi = 0; pi < state.players.length; pi++) {
    const player = state.players[pi];
    for (let k = 0; k < 4; k++) {
      const pos = player.pawns[k];
      let r;
      let c;
      if (pos === -1) {
        [r, c] = NEST_SLOTS[player.color][k];
      } else {
        [r, c] = cellOf(player.color, pos);
      }
      const key = pos === 55 ? 'home' : `${r},${c}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ pi, k, r, c, pos });
    }
  }

  const targets = [];
  for (const list of groups.values()) {
    const n = list.length;
    list.forEach((it, idx) => {
      let x = cellX(it.c);
      let z = cellZ(it.r);
      if (it.pos === 55) {
        // Pion yang sudah pulang: formasi 2x2 rapat di tengah papan.
        x = cellX(7) + (idx % 2 === 0 ? -0.24 : 0.24);
        z = cellZ(7) + (idx < 2 ? -0.24 : 0.24);
      } else if (n > 1) {
        // Sel ditumpuk: sebar sedikit supaya semua pion kelihatan.
        const offs =
          n === 2
            ? [[-0.13, 0], [0.13, 0]]
            : [
                [-0.13, -0.13],
                [0.13, -0.13],
                [-0.13, 0.13],
                [0.13, 0.13],
              ];
        const o = offs[idx % offs.length];
        x += o[0];
        z += o[1];
      }
      targets[`${it.pi}:${it.k}`] = new THREE.Vector3(x, 0, z);
    });
  }
  return targets;
}

// Tempatkan semua pion sesuai state sekarang (tanpa animasi).
function snapPawns() {
  if (!state || !boardGroup) return;
  const targets = computeTargets();
  for (let pi = 0; pi < pawns.length; pi++) {
    for (let k = 0; k < 4; k++) {
      const entry = pawns[pi] && pawns[pi][k];
      if (!entry) continue;
      const t = targets[`${pi}:${k}`];
      if (t) entry.mesh.position.copy(t);
      entry.mesh.rotation.set(0, 0, 0);
      entry.mesh.scale.setScalar(1);
    }
  }
}

function pawnIndex(pi, k) {
  return `${pi}:${k}`;
}

// Tandai pion yang boleh jalan (emissive pulse + ring).
function highlightMovable(moves) {
  movableSet.clear();
  if (moves && state) {
    for (const k of moves) movableSet.add(pawnIndex(state.turn, k));
  }
  for (let pi = 0; pi < pawns.length; pi++) {
    for (let k = 0; k < 4; k++) {
      const entry = pawns[pi][k];
      const on = movableSet.has(pawnIndex(pi, k));
      entry.ring.visible = on;
      if (!on) {
        entry.mat.emissiveIntensity = 0.06;
      }
    }
  }
}

// ============================================================
// Scene: ruangan arcade gelap, meja kayu, lampu, debu
// ============================================================
function buildScene() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  // r188 menghapus PCFSoftShadowMap; PCFShadowMap tetap lembut dengan radius.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = makeBgTexture();
  scene.fog = new THREE.Fog('#0a0f2e', 26, 58);

  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);

  // ---------- Meja kayu gelap ----------
  const woodTex = makeWoodTexture();
  diceTextures.push(woodTex);
  const tableMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: '#8a6a52',
    roughness: 0.82,
    metalness: 0.04,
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
  scene.add(boardGroup);

  // Pijakan gelap di bawah papan (biar papan tidak terlihat melayang).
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
    const pbr = makeDicePBR(THREE, DICE_PIPS[value], { pipColor: '#1b2230', maxAniso: diceMaxAniso });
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
  // Guratan tepi dadu supaya tidak terlihat seperti kotak datar.
  diceMesh.castShadow = true;
  diceMesh.receiveShadow = false;
  diceGroup.add(diceMesh);
  diceRestPos.set(-3.25, TABLE_Y + 0.4, -3.75);
  diceGroup.position.copy(diceRestPos);
  diceGroup.quaternion
    .setFromAxisAngle(AXIS_Y, DICE_YAW)
    .multiply(DICE_FACE_QUAT[2]);
  scene.add(diceGroup);
  // Simpan material sisi untuk dispose otomatis lewat traverse.

  // ---------- Pencahayaan ----------
  const ambient = new THREE.AmbientLight('#7086b3', 0.55);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight('#3b4f7a', '#2a170f', 0.42);
  scene.add(hemi);

  keyLight = new THREE.DirectionalLight('#fff0d2', 2.1);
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

  // Spotlight hangat dari atas papan.
  spotLight = new THREE.SpotLight('#ffb15c', 320, 42, 0.62, 0.75, 1.6);
  spotLight.position.set(0.5, 11.5, -2.5);
  spotLight.target.position.set(0, -0.6, 0.2);
  scene.add(spotLight);
  scene.add(spotLight.target);

  // Accent point light warna pemain aktif (di dekat tepi depan papan).
  playerLight = new THREE.PointLight(PAWN_HEX.red, 38, 16, 2);
  playerLight.position.set(0, 0.8, -5.6);
  scene.add(playerLight);

  // Rim light cyan dingin dari belakang kiri untuk suasana arcade.
  const rim = new THREE.PointLight('#35f2ff', 46, 26, 2);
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

  // ---------- Efek ring saat capture ----------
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

  // ---------- Preview tujuan saat hover pion ----------
  previewRing = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.38, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  previewRing.visible = false;
  previewRing.position.y = 0.035;
  boardGroup.add(previewRing);

  updateCamera(0);
  handleResize();

  // ---------- Event resize & cleanup ----------
  resizeObserver = new ResizeObserver(() => handleResize());
  resizeObserver.observe(boardEl);
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', onOrientationChange);
  window.addEventListener('pagehide', dispose3D);
  window.addEventListener('beforeunload', dispose3D);

  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);
}

function updateCamera(dt) {
  if (!camera) return;
  // Smooth menuju target orbit.
  const smooth = dt > 0 ? 1 - Math.exp(-dt * 9) : 1;
  ORBIT.yaw += (ORBIT.yawTarget - ORBIT.yaw) * smooth;
  ORBIT.radius += (ORBIT.radiusTarget - ORBIT.radius) * smooth;

  const ce = Math.cos(ORBIT.elevation);
  const se = Math.sin(ORBIT.elevation);
  camera.position.set(
    ORBIT_TARGET.x + ORBIT.radius * ce * Math.sin(ORBIT.yaw),
    ORBIT_TARGET.y + ORBIT.radius * se,
    ORBIT_TARGET.z - ORBIT.radius * ce * Math.cos(ORBIT.yaw),
  );
  camera.lookAt(ORBIT_TARGET);
}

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

// ============================================================
// Efek visual: pulse pion, debu, ring capture, lampu
// ============================================================
function triggerPulse(pos, color) {
  if (!pulseRing) return;
  pulseFx = { t: 0, duration: 0.5 };
  pulseRing.position.set(pos.x, 0.03, pos.z);
  pulseRing.material.color.set(color);
  pulseRing.visible = true;
}

function updateSceneFx(dt) {
  // Highlight pion yang bisa jalan: emissive berdenyut + ring membesar-mengecil.
  const pulse = 0.5 + 0.5 * Math.sin(clockTime * 6.5);
  for (let pi = 0; pi < pawns.length; pi++) {
    for (let k = 0; k < 4; k++) {
      const entry = pawns[pi][k];
      if (!entry) continue;
      if (movableSet.has(pawnIndex(pi, k))) {
        entry.mat.emissiveIntensity = 0.55 + pulse * 0.85;
        const s = 1 + pulse * 0.16;
        entry.ring.scale.setScalar(s);
        entry.ring.material.opacity = 0.65 + pulse * 0.3;
      }
    }
  }

  // Hover pion: kursor pointer + emissive extra.
  for (const key of movableSet) {
    const [pi, k] = key.split(':').map(Number);
    const entry = pawns[pi] && pawns[pi][k];
    if (!entry) continue;
    if (key === hoverKey) {
      entry.mat.emissiveIntensity = 1.75;
      entry.ring.scale.setScalar(1.28);
    }
  }

  // Debu melayang pelan.
  if (dustPoints) {
    const arr = dustPoints.geometry.attributes.position.array;
    const count = dustSpeeds.length;
    for (let i = 0; i < count; i++) {
      const phase = dustPhase[i];
      const y = TABLE_Y + 0.2 + (((dustBase[i * 3 + 1] - TABLE_Y - 0.2) + clockTime * dustSpeeds[i]) % 12.5);
      arr[i * 3] = dustBase[i * 3] + Math.sin(clockTime * 0.22 + phase) * 0.7;
      arr[i * 3 + 1] = y + Math.sin(clockTime * 0.5 + phase) * 0.08;
      arr[i * 3 + 2] = dustBase[i * 3 + 2] + Math.cos(clockTime * 0.17 + phase) * 0.5;
    }
    dustPoints.geometry.attributes.position.needsUpdate = true;
    dustPoints.material.opacity = 0.42 + Math.sin(clockTime * 0.8) * 0.08;
  }

  // Point light accent mengikuti warna & denyut pemain aktif.
  if (playerLight && state && state.players[state.turn]) {
    const color = PAWN_HEX[state.players[state.turn].color];
    tmpColor.set(color);
    playerLight.color.lerp(tmpColor, Math.min(1, dt * 6));
    playerLight.intensity = 36 + Math.sin(clockTime * 2.4) * 8;
  }

  // Ring capture melebar lalu hilang.
  if (pulseFx && pulseRing) {
    pulseFx.t += dt;
    const k = Math.min(1, pulseFx.t / pulseFx.duration);
    const e = easeOutCubic(k);
    pulseRing.scale.setScalar(0.4 + e * 3.4);
    pulseRing.material.opacity = (1 - k) * 0.9;
    if (k >= 1) {
      pulseRing.visible = false;
      pulseFx = null;
    }
  }
}

// ============================================================
// Loop render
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
  updateDiceIdle(dt);

  if (renderer && scene && camera) renderer.render(scene, camera);
}

function updateDiceIdle() {
  // Kalau dadu tidak sedang dilempar, biarkan diam di tempatnya.
}

// ============================================================
// Kontrol kamera (orbit terbatas + zoom) & raycast pion
// ============================================================
function eventToNdc(ev) {
  const rect = canvas.getBoundingClientRect();
  pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
}

// Cari pion milik pemain aktif yang terkena raycast.
function pickActivePawn(ev) {
  if (!camera || !pawnList.length || phase !== 'pick' || !state) return null;
  if (currentPlayer().isBot) return null;
  if (online && state.turn !== online.mySeat) return null;
  eventToNdc(ev);
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(pawnList, false);
  for (const hit of hits) {
    const { pi, k } = hit.object.userData;
    if (pi === state.turn) return { pi, k };
  }
  return null;
}

function updateHover(ev) {
  let key = null;
  const hit = pickActivePawn(ev);
  if (hit && movableSet.has(pawnIndex(hit.pi, hit.k))) key = pawnIndex(hit.pi, hit.k);
  if (key !== hoverKey) {
    hoverKey = key;
    canvas.classList.toggle('ld-hover-pawn', !!key);
    if (previewRing) {
      if (hit && key && state && state.dice) {
        const pl = state.players[hit.pi];
        const from = pl.pawns[hit.k];
        const toPath = from === -1 ? 0 : from + state.dice;
        const cell = cellOf(pl.color, toPath);
        if (cell) {
          previewRing.position.set(cellX(cell[1]), 0.035, cellZ(cell[0]));
          previewRing.material.color.set(PAWN_HEX[pl.color]);
          previewRing.visible = true;
        } else {
          previewRing.visible = false;
        }
      } else {
        previewRing.visible = false;
      }
    }
  }
}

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
    // Seret horizontal memutar papan; pitch tetap.
    ORBIT.yawTarget = THREE.MathUtils.clamp(
      dragStartYaw - dx * 0.0055,
      -ORBIT.maxYaw,
      ORBIT.maxYaw,
    );
    return;
  }
  updateHover(ev);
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
    // Klik pendek (bukan seret) → cek pion yang bisa jalan.
    if (ev.type === 'pointerup' && dragMoved < 7) {
      const hit = pickActivePawn(ev);
      if (hit && movableSet.has(pawnIndex(hit.pi, hit.k))) {
        onPawnClick(hit.pi, hit.k);
      }
    }
    updateHover(ev);
  } else if (activePointers.size === 1) {
    const [[id, pt]] = activePointers.entries();
    dragging = true;
    dragPointerId = id;
    dragStartX = pt.x;
    dragStartY = pt.y;
    dragStartYaw = ORBIT.yawTarget;
    dragMoved = 99;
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
  canvas.addEventListener('pointerleave', () => {
    if (!dragging) {
      hoverKey = null;
      canvas.classList.remove('ld-hover-pawn');
    }
  });
  canvas.addEventListener('wheel', onWheel, { passive: false });
}

// ============================================================
// Animasi pion
// ============================================================
function cellVec(r, c, y = 0) {
  return new THREE.Vector3(cellX(c), y, cellZ(r));
}

function nestVec(color, k, y = 0) {
  const [r, c] = NEST_SLOTS[color][k];
  return cellVec(r, c, y);
}

// Efek gedubrak kecil saat pion mendarat.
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

// Satu lompatan busur dari posisi sekarang ke `to`.
async function hopPawn(entry, to, dur = 150, height = 0.3) {
  const mesh = entry.mesh;
  const from = mesh.position.clone();
  const ok = await tween(dur, (k) => {
    mesh.position.lerpVectors(from, to, k);
    mesh.position.y = Math.sin(Math.PI * k) * height;
    // Sedikit anggukan badan saat melompat.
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

// Pion keluar dari nest ke sel start (lompatan lebih tinggi).
async function animateOut(entry, color) {
  const [r, c] = cellOf(color, 0);
  return hopPawn(entry, cellVec(r, c), 260, 0.52);
}

// Pion jalan sel per sel: ~150ms per sel dengan arc lompatan.
async function animateMove(entry, color, fromPath, toPath) {
  for (let step = fromPath + 1; step <= toPath; step++) {
    const [r, c] = cellOf(color, step);
    const ok = await hopPawn(entry, cellVec(r, c), 150, 0.3);
    if (!ok) return false;
  }
  return true;
}

// Pion lawan ditendang balik ke nest dengan putaran.
async function animateCapture(entry, color, pawnIdx) {
  const mesh = entry.mesh;
  const from = mesh.position.clone();
  const to = nestVec(color, pawnIdx);
  const ok = await tween(
    620,
    (k) => {
      const e = easeOutCubic(k);
      mesh.position.lerpVectors(from, to, e);
      mesh.position.y = Math.sin(Math.PI * k) * 1.0;
      mesh.rotation.y = k * Math.PI * 3;
      mesh.rotation.z = Math.sin(Math.PI * k) * 0.5;
      const s = 1 + Math.sin(Math.PI * k) * 0.12;
      mesh.scale.setScalar(s);
    },
    () => {
      mesh.position.copy(to);
      mesh.rotation.set(0, 0, 0);
      mesh.scale.setScalar(1);
    },
  );
  return ok;
}

// Pion pemenang melompat-lompat terus sampai game diulang.
async function bounceWinner(entry, delaySec, myId) {
  const mesh = entry.mesh;
  const baseY = mesh.position.y;
  if (delaySec > 0) {
    const waited = await tween(delaySec * 1000, () => {});
    if (!waited || myId !== runId) return;
  }
  while (myId === runId && phase === 'over') {
    const ok = await tween(480, (k) => {
      mesh.position.y = Math.sin(Math.PI * k) * 0.42;
    });
    mesh.position.y = baseY;
    if (!ok || myId !== runId) break;
  }
  mesh.position.y = baseY;
}

function startWinBounce(winner) {
  const myId = runId;
  for (let k = 0; k < 4; k++) {
    const entry = pawns[winner] && pawns[winner][k];
    if (entry) bounceWinner(entry, k * 0.1, myId);
  }
}

// ============================================================
// Animasi dadu 3D (~600ms): putaran acak + pantulan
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

  const ok = await tween(
    dur,
    (k) => {
      const e = easeOutCubic(k);
      // Lompatan utama lalu pantulan-pantulan kecil, selesai tepat di k=1.
      const hop = Math.abs(Math.sin(k * Math.PI * 3)) * 1.25 * (1 - k * 0.55);
      diceGroup.position.set(
        from.x + driftX * Math.sin(Math.PI * k),
        from.y + hop,
        from.z + driftZ * Math.sin(Math.PI * k),
      );
      spin.setFromAxisAngle(axis, (1 - e) * turns);
      diceGroup.quaternion.copy(spin).multiply(restQ);
    },
    settle,
  );
  if (!ok) settle();
  return ok;
}

// ============================================================
// Panel pemain & log (HTML)
// ============================================================
function renderPlayers() {
  playersEl.replaceChildren(
    ...state.players.map((player, i) => {
      const row = document.createElement('div');
      row.className = 'ld-player' + (i === state.turn ? ' ld-player--active' : '');
      const dot = document.createElement('span');
      dot.className = `ld-player__dot`;
      dot.style.background = `var(--ld-${player.color})`;
      const name = document.createElement('span');
      name.className = 'ld-player__name';
      name.textContent = player.name;
      const info = document.createElement('span');
      info.className = 'ld-player__info';
      const home = player.pawns.filter((p) => p === 55).length;
      info.textContent = `${home}/4 home`;
      row.append(dot, name, info);
      if (player.isBot) {
        const tag = document.createElement('span');
        tag.className = 'ld-player__tag';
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
  return `<b>${state.players[i].name}</b>`;
}

// ============================================================
// Alur permainan (sama seperti sebelumnya, ditambah animasi 3D)
// ============================================================
function stopDiceShuffle() {
  if (diceShuffleTimer) {
    clearInterval(diceShuffleTimer);
    diceShuffleTimer = 0;
  }
  diceBtn.classList.remove('ld-dice--rolling');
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
  stopDiceShuffle();
  clearInterval(turnTick);
  cancelTweens();
  runId += 1;
  pulseFx = null;
  if (pulseRing) pulseRing.visible = false;
  hoverKey = null;
  canvas.classList.remove('ld-hover-pawn');

  if (mode !== 'online' && online) {
    online.stop?.();
    online = null;
  }

  state = createGame(seats.filter((s) => !s.off));
  pendingExtra = false;
  botRethrow = false;
  phase = 'roll';
  ORBIT.yaw = 0;
  ORBIT.yawTarget = 0;
  ORBIT.radius = 19.6;
  ORBIT.radiusTarget = 19.6;
  resetDiceMesh();

  buildPawns();
  snapPawns();
  highlightMovable(null);
  renderPlayers();
  updateTurn();
  addLog('Permainan dimulai. Semoga hoki!');
  setDiceEnabled(canRollNow());
  maybeBotRoll();
}

function currentPlayer() {
  return state.players[state.turn];
}

function setDiceEnabled(enabled) {
  diceBtn.disabled = !enabled;
}

function updateTurn() {
  const player = currentPlayer();
  turnName.textContent = player.name;
  turnDot.className = `ld-turn__dot ld-turn__dot--${player.color}`;
  if (playerLight) playerLight.color.set(PAWN_HEX[player.color]);
  turnBarFill.className = `ld-turn-bar__fill ld-turn-bar__fill--${player.color}`;
  startTurnClock();
}

// Timer 30 detik per giliran. Habis → aksi otomatis (lempar atau pilih pion).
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
      // Waktu habis → auto main (lempar/pilih pion). Selalu nunggu 30s dulu,
      // tiap giliran AFK di-auto ulang.
      autoPlayTurn();
    }
  }, 250);
}

function renderTimer(left) {
  if (left === null) {
    turnTimer.textContent = '';
    turnTimer.classList.remove('ld-turn__timer--warn');
    turnBarFill.classList.remove('ld-turn-bar__fill--warn');
    turnBarFill.style.transform = 'scaleX(1)';
    return;
  }
  const total = TURN_LIMIT;
  turnTimer.textContent = `${Math.ceil(left)}s`;
  turnBarFill.style.transform = `scaleX(${left / total})`;
  const warn = left <= 5;
  turnTimer.classList.toggle('ld-turn__timer--warn', warn);
  turnBarFill.classList.toggle('ld-turn-bar__fill--warn', warn);
}

function autoPlayTurn() {
  if (!state || phase === 'over') return;
  // Online: biarkan pemain remote bertindak sendiri; event mereka yang sinkron.
  if (online && state.turn !== online.mySeat) return;
  if (phase === 'roll') {
    addLog(`<b>${currentPlayer().name}</b> kehabisan waktu — dilempar otomatis.`);
    doRoll();
  } else if (phase === 'pick') {
    const moves = legalPawns(state);
    if (moves.length) {
      addLog(`<b>${currentPlayer().name}</b> kehabisan waktu — pion dipilih otomatis.`);
      onPawnClick(state.turn, moves[0]);
    }
  }
}

function setHint(html) {
  diceHint.innerHTML = html;
}

function maybeBotRoll() {
  if (phase !== 'roll' || !currentPlayer().isBot) return;
  setDiceEnabled(false);
  const myId = runId;
  botTimer = setTimeout(() => {
    if (myId === runId) doRoll();
  }, 700);
}

function doRoll() {
  if (!state || phase !== 'roll') return;
  phase = 'anim';
  setDiceEnabled(false);
  sfx.unlock();

  const value = rollDice();
  const myId = runId;
  diceBtn.classList.add('ld-dice--rolling');
  sfx.diceRoll(0.6);

  // Animasi HUD: angka berganti-ganti sebelum hasil akhir muncul.
  let ticks = 0;
  stopDiceShuffle();
  diceBtn.classList.add('ld-dice--rolling');
  diceShuffleTimer = setInterval(() => {
    try {
      diceFace.textContent = String(1 + Math.floor(Math.random() * 6));
      if (++ticks >= 8) {
        clearInterval(diceShuffleTimer);
        diceShuffleTimer = 0;
      }
    } catch (err) {
      console.error('[ludo] doRoll:', err);
      window.__errs = (window.__errs || []).concat(String(err));
      clearInterval(diceShuffleTimer);
      diceShuffleTimer = 0;
    }
  }, 55);

  // Dadu 3D berguling ~600ms; setelah berhenti baru lanjut cek langkah.
  rollDice3D(value, 600)
    .then((ok) => {
      if (!ok || myId !== runId) return;
      stopDiceShuffle();
      diceFace.textContent = String(value);
      if (state) state.dice = value;
      sfx.diceLand();
      afterRoll();
    })
    .catch((err) => {
      console.error('[ludo] rollDice3D:', err);
      window.__errs = (window.__errs || []).concat(String(err));
      stopDiceShuffle();
      diceFace.textContent = String(value);
      if (state) state.dice = value;
      sfx.diceLand();
      if (myId === runId) afterRoll();
    });
}

function afterRoll(sendEvent = true) {
  if (!state) return;
  const player = currentPlayer();
  const moves = legalPawns(state);
  if (online && sendEvent) online.send('roll', { seat: state.turn, dice: state.dice });
  addLog(`${colorName(state.turn)} melempar <b>${state.dice}</b>.`);

  if (moves.length === 0) {
    setHint(`${player.name} tidak ada langkah. Giliran berikutnya.`);
    // Tidak lewat movePawn → maju giliran di sini (endMove tidak lagi
    // menambah turn; itu tugas movePawn/nextTurn).
    state.turn = (state.turn + 1) % state.players.length;
    endMove(false);
    return;
  }

  phase = 'pick';
  startTurnClock();
  if (player.isBot) {
    setDiceEnabled(false);
    const pick = botChoose(state);
    const myId = runId;
    botTimer = setTimeout(() => {
      if (myId === runId) onPawnClick(state.turn, pick);
    }, 650);
  } else if (moves.length === 1 && (!online || state.turn === online.mySeat)) {
    // Auto-move kalau cuma ada 1 pion legal — bikin tempo permainan lebih gesit.
    setHint(`Otomatis menjalankan pion <b>${player.name}</b>…`);
    highlightMovable(moves);
    const onlyPawn = moves[0];
    const myId = runId;
    botTimer = setTimeout(() => {
      if (myId === runId && phase === 'pick') onPawnClick(state.turn, onlyPawn);
    }, 380);
  } else {
    setHint(`Pilih pion <b>${player.name}</b> yang mau dijalankan.`);
    highlightMovable(moves);
  }
}

async function onPawnClick(pi, k) {
  if (phase !== 'pick' || !state || pi !== state.turn) return;
  if (!legalPawns(state).includes(k)) return;
  if (online) online.send('move', { seat: pi, pawn: k });

  const player = currentPlayer();
  highlightMovable(null);
  hoverKey = null;
  if (previewRing) previewRing.visible = false;
  canvas.classList.remove('ld-hover-pawn');
  phase = 'anim';

  const myId = runId;
  const { events, extraRoll } = movePawn(state, k);
  pendingExtra = extraRoll;

  // Jalankan log + animasi untuk tiap event (bergerak & capture bareng).
  const jobs = [];
  for (const ev of events) {
    if (ev.type === 'out') {
      addLog(`${colorName(ev.player)} mengeluarkan pion dari nest.`);
      sfx.point();
      jobs.push(animateOut(pawns[ev.player][ev.pawn], state.players[ev.player].color));
    } else if (ev.type === 'move') {
      addLog(`${colorName(ev.player)} maju <b>${state.dice}</b> langkah.`);
      jobs.push(
        animateMove(pawns[ev.player][ev.pawn], state.players[ev.player].color, ev.from, ev.to),
      );
    } else if (ev.type === 'capture') {
      addLog(`${colorName(ev.by)} <b>menangkap</b> pion ${colorName(ev.player)}!`);
      sfx.capture();
      const captured = pawns[ev.player][ev.pawn];
      triggerPulse(captured.mesh.position.clone(), PAWN_HEX[state.players[ev.player].color]);
      jobs.push(animateCapture(captured, state.players[ev.player].color, ev.pawn));
    } else if (ev.type === 'home') {
      addLog(`${colorName(ev.player)} membawa pion <b> Pulang</b>!`);
      sfx.home();
    }
  }

  const results = await Promise.all(jobs);
  if (myId !== runId) return;
  if (results.some((r) => r === false)) return;

  // Rapikan semua pion sesuai state terbaru (sebaran sel + formasi home).
  snapPawns();
  renderPlayers();

  if (state.winner !== null) {
    finishGame();
    return;
  }

  setHint(extraRoll ? `${player.name} dapat giliran ekstra!` : 'Giliran berikutnya…');
  endMove(extraRoll);
}

function endMove(extraRoll) {
  if (!state || state.winner !== null) return; // finishGame yang tangani
  // movePawn() sudah majuin state.turn kalau bukan giliran ekstra —
  // jangan ditambah di sini lagi (dulu dobel → pemain ke-skip).
  updateTurn();
  phase = 'roll';
  setDiceEnabled(canRollNow());
  maybeBotRoll();
}

function finishGame() {
  phase = 'over';
  clearInterval(turnTick);
  renderTimer(null);
  setDiceEnabled(false);
  highlightMovable(null);
  hoverKey = null;
  canvas.classList.remove('ld-hover-pawn');

  const winner = state.winner;
  const winnerName = state.players[winner].name;
  const humanWon = !state.players[winner].isBot;
  const myCaptures = state.players[winner].captures;
  if (online) online.send('finish', {});

  // Skor: menang = 100 + bonus capture, kalah = 0.
  const score = humanWon ? 100 + myCaptures * 5 : 0;

  overTitle.textContent = `${winnerName} Menang!`;
  overDetail.innerHTML = humanWon
    ? `Kamu mengantarkan 4 pion pulang dengan <b>${myCaptures} capture</b>. Skor: <b>${score}</b>.`
    : `Bot lebih dulu membawa 4 pionnya pulang. Coba lagi!`;
  overEl.hidden = false;

  // Pion pemenang melompat-lompat di papan.
  startWinBounce(winner);
  sfx.gameOver();
  if (humanWon) {
    saveHighScore('ludo', score).then(({ isNewBest }) => {
      if (isNewBest) addLog(`Rekor baru: <b>${score}</b>!`);
      ludoLb?.refresh();
    });
  }
}

// ============================================================
// Setup pemain
// ============================================================
const MODE_LABEL = {
  bot: '1 Pemain vs 3 Bot',
  pass: '2-4 Pemain Lokal',
  mix: 'Campuran',
  online: 'Online',
};

function openSetup(chosenMode) {
  mode = chosenMode;
  const seatNames = ['Merah', 'Hijau', 'Kuning', 'Biru'];

  if (mode === 'bot') {
    seats = [
      { name: 'Kamu (Merah)', isBot: false, color: COLORS[0] },
      { name: 'Bot Hijau', isBot: true, color: COLORS[1] },
      { name: 'Bot Kuning', isBot: true, color: COLORS[2] },
      { name: 'Bot Biru', isBot: true, color: COLORS[3] },
    ];
    startGame();
    return;
  }

  if (mode === 'online') {
    startOnline();
    return;
  }

  // pass & mix: atur tiap seat manusia / bot / off (tidak ikut).
  seats = seatNames.map((n, i) => ({ name: n, isBot: mode === 'mix', off: false, color: COLORS[i] }));
  renderSeats();
  introEl.hidden = true;
  setupEl.hidden = false;
}

function renderSeats() {
  seatList.replaceChildren(
    ...seats.map((seat, i) => {
      const row = document.createElement('div');
      row.className = 'ld-seat' + (seat.off ? ' ld-seat--off' : '');
      const dot = document.createElement('span');
      dot.className = 'ld-seat__dot';
      dot.style.background = `var(--ld-${COLORS[i]})`;
      const name = document.createElement('span');
      name.className = 'ld-seat__name';
      name.textContent = seat.off ? `${seat.name} (tidak ikut)` : seat.isBot ? `Bot ${seat.name}` : seat.name;
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className =
        'ld-seat__toggle' + (seat.off ? '' : seat.isBot ? ' ld-seat__toggle--on' : '');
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

// ============================================================
// Event listener UI
// ============================================================
// Mode online: cari lawan via backend (login) atau match lokal (tamu).
// Game tetap lokal; giliran remote masuk lewat event polling.
function startOnline() {
  introEl.hidden = true;
  overEl.hidden = true;
  setHint('Mencari lawan…');
  online = { mySeat: null, handled: new Set() };
  startMatch('ludo', {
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
          color: COLORS[i],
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
        } else if (ev.type === 'move' && state && phase === 'pick') {
          onPawnClick(ev.seat, ev.pawn);
        }
      }
    },
  });
}

// Boleh lempar dadu sekarang? (bukan bot + giliran sendiri saat online)
function canRollNow() {
  return (
    state &&
    phase === 'roll' &&
    !currentPlayer().isBot &&
    (!online || state.turn === online.mySeat)
  );
}

document.querySelectorAll('.ld-mode').forEach((btn) => {
  btn.addEventListener('click', () => openSetup(btn.dataset.mode));
});

btnPlay.addEventListener('click', () => {
  setupEl.hidden = true;
  startGame();
});

btnBack.addEventListener('click', () => {
  setupEl.hidden = true;
  introEl.hidden = false;
});

diceBtn.addEventListener('click', () => {
  if (canRollNow()) doRoll();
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

// Panel pemain & log bisa disembunyikan biar papan terlihat penuh.
let panelHidden = false;
function setPanelHidden(hidden) {
  panelHidden = hidden;
  appEl.classList.toggle('ld-app--panel-hidden', hidden);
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
  clearInterval(turnTick);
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
  pawnList = [];
  tilesMesh = null;
  homeMesh = null;
  tableMesh = null;
}

// ============================================================
// Init
// ============================================================
function init() {
  try {
    buildScene();
    buildAttractPawns();
    bindPointerControls();
  } catch (err) {
    console.error('[ludo] init 3D:', err);
    window.__errs = (window.__errs || []).concat(String(err));
    if (boardEl) {
      boardEl.innerHTML =
        '<p class="ld-board-fallback">WebGL tidak tersedia di browser ini. Coba browser lain untuk memainkan Ludo 3D.</p>';
    }
  }

  const best = getHighScore('ludo');
  if (best > 0) addLog(`Rekor kamu: <b>${best}</b>.`);

  // Hook debug kecil untuk verifikasi otomatis (tidak mengubah aturan main).
  window.__ludoDebug = {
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
    get movable() {
      return [...movableSet];
    },
    get tweenCount() {
      return tweens.length;
    },
    setTimeScale(v) {
      timeScale = Math.max(0.25, Number(v) || 1);
    },
    roll: () => doRoll(),
    clickPawn: (pi, k) => onPawnClick(pi, k),
    snap: () => snapPawns(),
    projectPawn(pi, k) {
      const entry = pawns[pi] && pawns[pi][k];
      if (!entry || !camera) return null;
      entry.mesh.updateWorldMatrix(true, false);
      const v = new THREE.Vector3(0, 0.18, 0).applyMatrix4(entry.mesh.matrixWorld).project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
      };
    },
  };
}

init();

