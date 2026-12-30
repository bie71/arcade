import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ALL_BODIES } from './data.js';
import { createGalaxyScene } from './scene.js';
import { createGalaxyUI } from './ui.js';

const STORAGE_KEY = 'arcade:galaxy:discovered';
const TOTAL = ALL_BODIES.length;
const TOUR_DWELL = 6400;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const BODY_INFO = new Map(ALL_BODIES.map((body, index) => [body.id, { body, index }]));

const canvas = document.getElementById('space');
const loaderEl = document.getElementById('loader');

let ui = null;
let renderer = null;
let camera = null;
let controls = null;
let composer = null;
let bloomPass = null;
let galaxy = null;

let started = false;
let mode = 'intro'; // intro | flight | system | focus
let currentId = 'system';
let welcomePending = false;
let flight = null;
let viewShift = -1;
let viewShiftW = 0;
let viewShiftH = 0;
let followPrev = new THREE.Vector3();
let tourActive = false;
let tourIndex = 0;
let tourNextAt = 0;
let elapsed = 0;
let lastFrame = 0;
let firstFrame = true;

let discovered = loadDiscovered();

// Rekaman proyeksi tiap benda langit untuk label & picking (dipakai ulang tiap frame).
const projected = new Map();
const labels = new Map();

// ---------- Vektor kerja (hindari alokasi di loop) ----------
const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const IDENTITY_Q = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _wp = new THREE.Vector3();
const _view = new THREE.Vector3();
const _ndc = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _ringDir = new THREE.Vector3();

// ---------- Penyimpanan progres ----------
function loadDiscovered() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(raw)) return new Set(raw.filter((id) => BODY_INFO.has(id)));
  } catch {
    // localStorage bisa diblokir; mulai dengan progres kosong.
  }
  return new Set();
}

function saveDiscovered() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...discovered]));
  } catch {
    // Abaikan — progres tetap berlaku untuk sesi ini.
  }
}

// ---------- UI ----------
ui = createGalaxyUI({
  onStart,
  onPanorama: goPanorama,
  onTourToggle,
  onStopTour: () => stopTour(),
  onSelect: (id) => selectBody(id),
  onCloseInfo: () => ui.closeInfo(),
  onPrev: () => stepBody(-1),
  onNext: () => stepBody(1),
  onNextUnfound,
});

ui.setDiscovered(discovered);
ui.setProgress(discovered.size, TOTAL);

// ---------- Util ----------
function easeInOut(t) {
  return t * t * t * (t * (6 * t - 15) + 10);
}

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function getBaseFov() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return aspect < 0.8 ? 54 : 44;
}

function overviewOffset(out) {
  const dir = _vGoalDir.set(0.32, 0.58, 0.75).normalize();
  const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
  const halfH = halfV * camera.aspect;
  const fit = 452 / Math.max(0.08, Math.min(halfH, Math.max(halfV * 1.5, 0.25)));
  const dist = THREE.MathUtils.clamp(fit * 1.1, 640, 1700);
  return out.copy(dir).multiplyScalar(dist);
}
const _vGoalDir = new THREE.Vector3();

function updatePixelRatioUniforms() {
  if (galaxy?.starMaterial?.uniforms?.uPixelRatio) {
    galaxy.starMaterial.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  }
}

// ---------- Label ----------
function buildLabels() {
  const host = document.getElementById('labels');
  for (const body of ALL_BODIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `gx-label${body.parentId ? ' is-moon' : ''}`;
    btn.dataset.id = body.id;
    btn.style.setProperty('--accent', body.accent || '#6fe3ff');
    btn.textContent = body.name;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!started || mode === 'flight') return;
      if (body.id === currentId) return;
      selectBody(body.id);
    });
    host.appendChild(btn);
    labels.set(body.id, btn);
  }
}

function updateLabelClasses() {
  for (const [id, el] of labels) {
    el.classList.toggle('is-found', discovered.has(id));
    el.classList.toggle('is-active', id === currentId);
  }
}

function isLabelAllowed(id) {
  const body = BODY_INFO.get(id).body;
  if (currentId === 'system') return !body.parentId;
  if (id === 'sun' || id === currentId) return true;
  const cur = BODY_INFO.get(currentId).body;
  if (id === cur.parentId) return true;
  if (!body.parentId) return false;
  if (cur.parentId) return body.parentId === cur.parentId;
  return body.parentId === currentId;
}

function updateProjections() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);

  for (const [id, entry] of galaxy.bodies) {
    galaxy.getWorldPosition(id, _wp);
    const dist = camera.position.distanceTo(_wp);
    _view.copy(_wp).applyMatrix4(camera.matrixWorldInverse);
    _ndc.copy(_wp).project(camera);

    let p = projected.get(id);
    if (!p) {
      p = {};
      projected.set(id, p);
    }
    p.x = (_ndc.x * 0.5 + 0.5) * w;
    p.y = (-_ndc.y * 0.5 + 0.5) * h;
    p.inFront = _view.z < -camera.near && _ndc.z < 1;
    p.dist = dist;
    p.radiusPx = (entry.radius / Math.max(dist, 1e-4)) * (h * 0.5) / halfV;
    p.hitScale = entry.config.rings ? 1.95 : 1.18;
  }
}

const labelSizes = new Map();
const labelCandidates = [];
const placedRects = [];

function labelPriority(id) {
  if (id === currentId) return 0;
  if (id === 'sun') return 1;
  const body = BODY_INFO.get(id).body;
  if (!body.parentId) return 2;
  return 3;
}

function updateLabels() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const host = document.getElementById('labels');
  const hide = mode === 'flight' || !started;
  host.classList.toggle('is-hidden', hide);
  if (hide) return;

  labelCandidates.length = 0;
  for (const [id, el] of labels) {
    const p = projected.get(id);
    const onScreen =
      p.inFront && p.x > -90 && p.x < w + 90 && p.y > -70 && p.y < h + 90 && isLabelAllowed(id);
    if (!onScreen) {
      el.classList.remove('is-visible');
      continue;
    }
    const x = Math.min(Math.max(p.x, 46), w - 46);
    const y = Math.max(p.y - Math.min(p.radiusPx, h * 0.42) - 10, 82);
    labelCandidates.push({ id, el, x, y });
  }

  // Utamakan label aktif, lalu Matahari, planet, dan satelit; sembunyikan yang bertabrakan.
  labelCandidates.sort((a, b) => {
    const pa = labelPriority(a.id);
    const pb = labelPriority(b.id);
    if (pa !== pb) return pa - pb;
    return BODY_INFO.get(a.id).index - BODY_INFO.get(b.id).index;
  });

  placedRects.length = 0;
  for (const cand of labelCandidates) {
    const { id, el, x, y } = cand;
    let size = labelSizes.get(id);
    if (!size) {
      size = { w: el.offsetWidth || 92, h: el.offsetHeight || 24 };
      if (size.w > 0 && el.offsetWidth > 0) labelSizes.set(id, size);
    }
    const l = x - size.w / 2 - 5;
    const r = x + size.w / 2 + 5;
    const t = y - size.h - 4;
    const b = y + 4;
    let blocked = false;
    if (id !== currentId) {
      for (const rect of placedRects) {
        if (l < rect.r && r > rect.l && t < rect.b && b > rect.t) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) {
      el.classList.remove('is-visible');
      continue;
    }
    placedRects.push({ l, r, t, b });
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    el.classList.add('is-visible');
  }
}

function pickBodyAt(x, y) {
  let bestId = null;
  let bestScore = Infinity;
  for (const [id, p] of projected) {
    if (!p.inFront) continue;
    const body = BODY_INFO.get(id).body;
    const isMoon = Boolean(body.parentId);
    if (isMoon) {
      if (currentId === 'system' && p.radiusPx < 2.8) continue;
      if (currentId !== 'system' && !isLabelAllowed(id)) continue;
    }
    const hit = Math.max(p.radiusPx * p.hitScale + 8, isMoon ? 14 : 17);
    const d = Math.hypot(x - p.x, y - p.y);
    if (d > hit) continue;
    const score = d / hit - Math.min(p.radiusPx, 26) * 0.006;
    if (score < bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

function handleCanvasClick(x, y) {
  if (!started || mode === 'flight') return;
  const id = pickBodyAt(x, y);
  if (id) {
    if (id === currentId) return;
    selectBody(id);
  } else if (currentId !== 'system' || ui.infoOpen) {
    goPanorama();
  }
}

// ---------- Data panel ----------
function buildInfoData(id) {
  const info = BODY_INFO.get(id);
  const index = info.index;
  const body = info.body;
  const prev = ALL_BODIES[(index - 1 + TOTAL) % TOTAL];
  const next = ALL_BODIES[(index + 1) % TOTAL];

  let nextUnfound = null;
  for (let k = 1; k <= TOTAL; k++) {
    const candidate = ALL_BODIES[(index + k) % TOTAL];
    if (!discovered.has(candidate.id)) {
      nextUnfound = candidate;
      break;
    }
  }

  return {
    config: body,
    isMoon: Boolean(body.parentId),
    parentId: body.parentId ?? null,
    parentName: body.parentName ?? '',
    prevName: prev.name,
    nextName: next.name,
    nextUnfound,
    allFound: discovered.size >= TOTAL,
  };
}

function revealBody(id) {
  if (discovered.has(id)) return;
  discovered.add(id);
  saveDiscovered();
  ui.setDiscovered(discovered);
  ui.setProgress(discovered.size, TOTAL);
  updateLabelClasses();

  const body = BODY_INFO.get(id).body;
  if (discovered.size >= TOTAL) {
    ui.toast(`Misi selesai — semua ${TOTAL} benda langit telah dijelajahi!`, {
      tone: 'gold',
      duration: 7200,
    });
  } else {
    ui.toast(`Temuan baru: ${body.name} · ${discovered.size}/${TOTAL}`, { duration: 2600 });
  }
}

// ---------- Kamera ----------
function bodyFocusOffset(id, out) {
  const entry = galaxy.bodies.get(id);
  const pos = galaxy.getWorldPosition(id, _v1);

  if (id === 'sun') {
    const dir = _v2.copy(camera.position).sub(pos);
    if (dir.lengthSq() < 1e-4) dir.set(0.5, 0.35, 1);
    dir.normalize();
    dir.y = Math.max(dir.y, 0.18);
    dir.normalize();
    return out.copy(dir).multiplyScalar(entry.radius * 7.4);
  }

  const toBody = _v2.copy(pos).normalize();
  const side = _v3.crossVectors(UP, toBody);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const sign = hashString(id) % 2 === 0 ? 1 : -1;
  const lift = entry.config.rings ? 0.46 : entry.isMoon ? 0.3 : 0.22;

  const dir = _ringDir
    .copy(toBody)
    .multiplyScalar(-0.7)
    .addScaledVector(side, sign * 0.62)
    .addScaledVector(UP, lift)
    .normalize();

  // Di layar potret (ponsel) FOV horizontal jauh lebih sempit — mundurkan kamera agar benda pas di layar.
  const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
  const halfH = halfV * camera.aspect;
  const portraitFit = Math.max(1, (halfV * 0.9) / Math.max(halfH, 0.05));
  const dist = entry.radius * (entry.viewFactor ?? (entry.isMoon ? 8.5 : 4.4)) * portraitFit;
  out.copy(dir).multiplyScalar(dist);

  // Jangan sampai kamera berada di dalam planet induk saat menghampiri satelit.
  if (entry.parentId) {
    const parentPos = galaxy.getWorldPosition(entry.parentId, _v4);
    const parentR = galaxy.bodies.get(entry.parentId).radius;
    const minClear = parentR * 1.8 + entry.radius * 0.6;
    _q.setFromAxisAngle(UP, sign * 0.8);
    for (let i = 0; i < 12; i++) {
      _v3.copy(pos).add(out);
      if (_v3.distanceTo(parentPos) > minClear) break;
      out.applyQuaternion(_q);
    }
  }
  return out;
}

function startFlight({ getTarget, toOffset, duration, onArrive }) {
  const target0 = getTarget(new THREE.Vector3());
  const fromOffset = camera.position.clone().sub(target0);
  const r0 = Math.max(fromOffset.length(), 0.01);
  const dir0 = fromOffset.divideScalar(r0);
  const r1 = toOffset.length();
  const dir1 = toOffset.clone().divideScalar(Math.max(r1, 1e-5));
  const q = new THREE.Quaternion().setFromUnitVectors(dir0, dir1);

  flight = {
    t: 0,
    duration: Math.max(duration, 0.0001),
    getTarget,
    toOffset: toOffset.clone(),
    onArrive,
    fromTarget: controls.target.clone(),
    dir0,
    r0,
    r1,
    q,
    bulge: 0.1 + Math.min(0.24, (Math.abs(r0 - r1) / (r0 + r1 + 1)) * 0.4),
  };
  mode = 'flight';
  controls.enabled = false;
}

function updateFlight(dt) {
  flight.t = Math.min(1, flight.t + dt / flight.duration);
  const e = easeInOut(flight.t);
  const target = flight.getTarget(_v1);

  _q.slerpQuaternions(IDENTITY_Q, flight.q, e);
  _v2.copy(flight.dir0).applyQuaternion(_q);
  const radius =
    THREE.MathUtils.lerp(flight.r0, flight.r1, e) * (1 + flight.bulge * Math.sin(Math.PI * e));

  camera.position.copy(target).addScaledVector(_v2, radius);
  controls.target.lerpVectors(flight.fromTarget, target, e);
  camera.lookAt(controls.target);

  if (flight.t >= 1) {
    const done = flight;
    flight = null;
    camera.position.copy(target).add(done.toOffset);
    controls.target.copy(target);
    camera.lookAt(target);
    done.onArrive();
  }
}

function arriveAtBody(id) {
  const entry = galaxy.bodies.get(id);
  const isSun = id === 'sun';
  galaxy.getWorldPosition(id, followPrev);
  controls.target.copy(followPrev);
  controls.minDistance = isSun ? entry.radius * 2.3 : Math.max(entry.radius * 1.9, 1.25);
  controls.maxDistance = isSun ? 520 : Math.max(entry.radius * 26, 120);
  controls.enabled = true;
  controls.update();
  mode = 'focus';
  if (tourActive) tourNextAt = performance.now() + TOUR_DWELL;
}

function flyToBody(id, { instant = false } = {}) {
  const dest = bodyFocusOffset(id, new THREE.Vector3());
  const bodyPos = galaxy.getWorldPosition(id, _v2);
  const landing = _v3.copy(bodyPos).add(dest);
  const travel = camera.position.distanceTo(landing);
  const duration = instant || REDUCED_MOTION ? 0.0001 : THREE.MathUtils.clamp(1.15 + travel / 520, 1.3, 3.0);

  startFlight({
    getTarget: (v) => galaxy.getWorldPosition(id, v),
    toOffset: dest,
    duration,
    onArrive: () => arriveAtBody(id),
  });
}

function flyToSystem({ duration = 1.9 } = {}) {
  const dest = overviewOffset(new THREE.Vector3());
  startFlight({
    getTarget: (v) => v.set(0, 0, 0),
    toOffset: dest,
    duration: REDUCED_MOTION ? 0.0001 : duration,
    onArrive: () => {
      mode = 'system';
      controls.target.set(0, 0, 0);
      controls.minDistance = 64;
      controls.maxDistance = 2200;
      controls.enabled = true;
      controls.update();
      maybeShowWelcome();
    },
  });
}

function updateIntroCamera() {
  const goal = overviewOffset(_v1);
  const sway = Math.sin(elapsed * 0.07) * 0.3;
  const cos = Math.cos(sway);
  const sin = Math.sin(sway);
  camera.position
    .set(goal.x * cos - goal.z * sin, goal.y * 1.03, goal.x * sin + goal.z * cos)
    .multiplyScalar(0.86);
  camera.lookAt(0, 0, 0);
}

// ---------- Aksi eksplorasi ----------
function maybeShowWelcome() {
  if (!welcomePending) return;
  welcomePending = false;
  if (!started || currentId !== 'system' || tourActive) return;
  if (discovered.size > 0) {
    ui.toast(`Selamat datang kembali · ${discovered.size}/${TOTAL} benda langit sudah dijelajahi`, {
      duration: 3600,
    });
  } else {
    ui.toast('Klik benda langit untuk memindai · buka Indeks untuk daftar lengkap', {
      duration: 3800,
    });
  }
}

function onStart() {
  if (started || !galaxy) return;
  started = true;
  welcomePending = true;
  ui.beginExperience();
  flyToSystem({ duration: 2.0 });
}

function selectBody(id, { fromTour = false, instant = false } = {}) {
  const info = BODY_INFO.get(id);
  if (!info || !galaxy) return;
  welcomePending = false;
  if (!fromTour && tourActive) stopTour();
  tourNextAt = 0;

  currentId = id;
  galaxy.setFocus(id);
  ui.setActive(id);
  ui.showInfo(buildInfoData(id));
  revealBody(id);
  updateLabelClasses();
  flyToBody(id, { instant });
}

function goPanorama() {
  if (!galaxy) return;
  welcomePending = false;
  if (tourActive) stopTour(true);
  tourNextAt = 0;
  currentId = 'system';
  galaxy.setFocus('system');
  ui.setActive('system');
  ui.closeInfo();
  updateLabelClasses();
  if (!started) return;
  flyToSystem({ duration: 1.65 });
}

function stepBody(dir) {
  if (!started) return;
  const cur = currentId === 'system' ? null : BODY_INFO.get(currentId).index;
  let next;
  if (cur === null) next = dir > 0 ? 0 : TOTAL - 1;
  else next = (cur + dir + TOTAL) % TOTAL;
  selectBody(ALL_BODIES[next].id);
}

function onNextUnfound() {
  if (discovered.size >= TOTAL) {
    ui.toast('Semua benda langit sudah dijelajahi.', { tone: 'gold', duration: 2400 });
    return;
  }
  const start = currentId === 'system' ? 0 : BODY_INFO.get(currentId).index + 1;
  for (let k = 0; k < TOTAL; k++) {
    const body = ALL_BODIES[(start + k) % TOTAL];
    if (!discovered.has(body.id)) {
      selectBody(body.id);
      return;
    }
  }
}

function startTour() {
  if (!started || !galaxy) return;
  if (tourActive) return;
  tourActive = true;
  ui.setTour(true);
  tourIndex = currentId === 'system' ? 0 : (BODY_INFO.get(currentId).index + 1) % TOTAL;
  ui.toggleIndex(false);
  ui.toast('Tur otomatis dimulai — seret layar atau klik untuk mengambil alih', {
    duration: 3200,
  });
  selectBody(ALL_BODIES[tourIndex].id, { fromTour: true });
}

function stopTour(silent = false) {
  if (!tourActive) return;
  tourActive = false;
  tourNextAt = 0;
  ui.setTour(false);
  if (!silent) ui.toast('Tur dihentikan', { duration: 1600 });
}

function onTourToggle() {
  if (tourActive) stopTour();
  else startTour();
}

// ---------- Input pointer & keyboard ----------
let pointerDown = null;
const pointer = { x: -9999, y: -9999, inside: false };
let lastHoverId = null;

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;
  pointerDown = { x: event.clientX, y: event.clientY, t: performance.now(), id: event.pointerId };
  canvas.classList.add('is-dragging');
  if (tourActive) stopTour();
});

window.addEventListener('pointerup', (event) => {
  canvas.classList.remove('is-dragging');
  if (!pointerDown || event.pointerId !== pointerDown.id) return;
  const down = pointerDown;
  pointerDown = null;
  const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
  const dt = performance.now() - down.t;
  if (moved < 8 && dt < 600) handleCanvasClick(event.clientX, event.clientY);
});

window.addEventListener('pointercancel', () => {
  canvas.classList.remove('is-dragging');
  pointerDown = null;
});

canvas.addEventListener('pointermove', (event) => {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.inside = true;
});

canvas.addEventListener('pointerleave', () => {
  pointer.inside = false;
  lastHoverId = null;
  canvas.classList.remove('is-pointing');
});

window.addEventListener('keydown', (event) => {
  const tag = event.target instanceof HTMLElement ? event.target.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (!started) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onStart();
    }
    return;
  }

  switch (event.key) {
    case 'Escape':
      if (ui.indexOpen) ui.toggleIndex(false, { focus: true });
      else if (tourActive) stopTour();
      else if (currentId !== 'system' || ui.infoOpen) goPanorama();
      break;
    case 'i':
    case 'I':
      ui.toggleIndex();
      break;
    case 't':
    case 'T':
      onTourToggle();
      break;
    case 'ArrowRight':
      event.preventDefault();
      stepBody(1);
      break;
    case 'ArrowLeft':
      event.preventDefault();
      stepBody(-1);
      break;
    case 'p':
    case 'P':
      goPanorama();
      break;
    default:
      break;
  }
});

function updateHover() {
  if (!started || mode === 'flight' || !pointer.inside || pointerDown) {
    if (lastHoverId !== null) {
      lastHoverId = null;
      canvas.classList.remove('is-pointing');
    }
    return;
  }
  const id = pickBodyAt(pointer.x, pointer.y);
  if (id !== lastHoverId) {
    lastHoverId = id;
    canvas.classList.toggle('is-pointing', Boolean(id) && id !== currentId);
  }
}

// Saat panel info terbuka di desktop, geser pusat proyeksi ke kiri agar benda tidak tertutup panel.
function syncViewOffset() {
  if (!camera) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  let shift = 0;
  if (ui.infoOpen && w > 760) {
    const panel = document.getElementById('info-panel');
    const rect = panel?.getBoundingClientRect();
    const occupied = rect && rect.width > 0 ? w - rect.left : 380;
    shift = Math.round(Math.min(occupied * 0.5, w * 0.17));
  }
  if (shift === viewShift && w === viewShiftW && h === viewShiftH) return;
  viewShift = shift;
  viewShiftW = w;
  viewShiftH = h;
  if (shift > 0) camera.setViewOffset(w, h, shift, 0, w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

// ---------- Resize ----------
function getDpr() {
  return Math.min(window.devicePixelRatio || 1, window.innerWidth < 820 ? 1.6 : 2);
}

function onResize() {
  if (!renderer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = getDpr();

  camera.aspect = w / Math.max(1, h);
  camera.fov = getBaseFov();
  camera.updateProjectionMatrix();

  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  updatePixelRatioUniforms();

  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => {
  onResize();
  window.setTimeout(onResize, 120);
});

// ---------- Loop ----------
function frame(now) {
  window.requestAnimationFrame(frame);
  if (!renderer) return;

  const rawDt = (now - lastFrame) / 1000;
  lastFrame = now;
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  // Terbang kamera memakai waktu nyata (dibatasi 0,25 dtk) agar tidak melambat di perangkat lambat.
  const flightDt = Math.min(Math.max(rawDt, 0), 0.25);
  elapsed += dt;

  galaxy.update(dt, elapsed);

  if (mode === 'intro') {
    updateIntroCamera();
  } else if (mode === 'flight') {
    updateFlight(flightDt);
  } else if (mode === 'focus') {
    galaxy.getWorldPosition(currentId, _v1);
    _v2.copy(_v1).sub(followPrev);
    camera.position.add(_v2);
    controls.target.copy(_v1);
    followPrev.copy(_v1);
    controls.update();
  } else {
    controls.update();
  }

  // Bintang mengikuti kamera agar terasa seperti langit tak terhingga.
  galaxy.starfield.position.copy(camera.position);
  syncViewOffset();
  camera.updateMatrixWorld();

  updateProjections();
  updateLabels();
  updateHover();

  if (tourActive && mode === 'focus' && tourNextAt && now >= tourNextAt) {
    tourNextAt = 0;
    tourIndex = (tourIndex + 1) % TOTAL;
    selectBody(ALL_BODIES[tourIndex].id, { fromTour: true });
  }

  composer.render();

  if (firstFrame) {
    firstFrame = false;
    window.requestAnimationFrame(() => ui.hideLoader());
  }
}

// ---------- Inisialisasi WebGL ----------
function init() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = getDpr();

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  renderer.setClearColor(0x03040c, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(getBaseFov(), w / Math.max(1, h), 0.2, 7000);

  const introPos = overviewOffset(new THREE.Vector3()).multiplyScalar(0.86);
  camera.position.copy(introPos);
  camera.lookAt(0, 0, 0);

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.85;
  controls.enablePan = false;
  controls.minDistance = 64;
  controls.maxDistance = 2200;
  controls.target.set(0, 0, 0);
  controls.enabled = false;
  controls.update();

  controls.addEventListener('start', () => {
    if (tourActive) stopTour();
  });

  galaxy = createGalaxyScene(scene, renderer);

  const renderTarget = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: Math.min(4, renderer.capabilities.maxSamples || 4),
  });
  composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);

  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.7, 0.82);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // Coba render pertama sebelum loop dimulai supaya shader sudah terkompilasi.
  buildLabels();
  updateLabelClasses();
  galaxy.update(0, 0);
  galaxy.starfield.position.copy(camera.position);
  camera.updateMatrixWorld();
  updateProjections();

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    loaderEl.classList.remove('is-done');
    ui.showLoadError('Koneksi grafis terputus. Muat ulang halaman untuk melanjutkan eksplorasi.');
  });

  lastFrame = performance.now();
  window.requestAnimationFrame(frame);
}

try {
  init();
} catch (error) {
  console.error('[Jelajah Tata Surya] Gagal memulai WebGL:', error);
  ui.showLoadError(
    'Browser ini belum bisa menjalankan tampilan 3D (WebGL). Coba perbarui browser atau aktifkan akselerasi grafis.',
  );
}
