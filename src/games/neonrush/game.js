import * as THREE from 'three';
import { LANES, LANE_WIDTH, ROAD_HALF } from './scene.js';
import {
  TRAFFIC_VARIANTS,
  createOrb,
  createPlayerCar,
  createTrafficCar,
} from './vehicles.js';
import { getHighScore, saveHighScore } from '../../shared/storage.js';

const GAME_ID = 'neonrush';
const PLAYER_Z = 0;
const STEER_LIMIT = ROAD_HALF - 1.25;
const SPAWN_Z = -88;
const DESPAWN_Z = 26;
const TRAFFIC_POOL = 16;
const ORB_POOL = 6;
const COMBO_WINDOW = 3.6;
const PLAYER_HALF_W = 1.0;
const PLAYER_HALF_L = 2.15;
const CRASH_TIME = 1.15;
const TRAFFIC_COLORS = [0xff3d9a, 0xff5c4d, 0xffa23e, 0x9b6bff, 0xff2e8a, 0x6b7dff];

const _target = new THREE.Vector3();

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function nearestLaneIndex(x) {
  return clamp(Math.round((x - LANES[0]) / LANE_WIDTH), 0, LANES.length - 1);
}

export function createNeonGame({
  scene,
  camera,
  world,
  effects,
  input,
  ui,
  audio,
  glowTexture,
  shadowTexture,
}) {
  // ---------- Aktor ----------
  const player = createPlayerCar({ glowTexture, shadowTexture });
  scene.add(player.group);

  const traffic = [];
  for (let i = 0; i < TRAFFIC_POOL; i++) {
    const car = createTrafficCar({
      variant: TRAFFIC_VARIANTS[i % TRAFFIC_VARIANTS.length],
      glowTexture,
      shadowTexture,
    });
    car.group.visible = false;
    car.active = false;
    car.lane = 0;
    car.speedFactor = 0.5;
    car.counted = false;
    scene.add(car.group);
    traffic.push(car);
  }

  const orbs = [];
  for (let i = 0; i < ORB_POOL; i++) {
    const orb = createOrb({ glowTexture });
    orb.group.visible = false;
    orb.active = false;
    orb.phase = i * 1.3;
    scene.add(orb.group);
    orbs.push(orb);
  }

  // ---------- State ----------
  const state = {
    mode: 'start', // start | playing | crashing | over
    best: getHighScore(GAME_ID),
    score: 0,
    distance: 0,
    speed: 14,
    baseSpeed: 30,
    boostMeter: 0.55,
    boosting: false,
    combo: 0,
    comboMax: 0,
    comboTimer: 0,
    nearMisses: 0,
    orbs: 0,
    crashTimer: 0,
    shake: 0,
  };

  let playerX = LANES[1];
  let playerVx = 0;
  let elapsed = 0;
  let rowAccum = 0;
  let orbAccum = 0;
  let nextOrbGap = 30;
  let boostVisual = 0;

  // Kamera chase.
  let fov = 60;
  let camX = playerX * 0.52;
  let camY = 5.45;
  let camZ = 10.5;

  const api = {
    onHud: null,
    onEvent: null,
  };

  // ---------- Kesulitan ----------
  function difficulty() {
    return 1 - Math.exp(-state.distance / 3000);
  }

  function rowGapFor(d) {
    return 28 - 8 * d;
  }

  // ---------- Spawn ----------
  function laneBlockedNearSpawn(lane) {
    for (const car of traffic) {
      if (car.active && car.lane === lane && car.group.position.z < SPAWN_Z + 14) {
        return true;
      }
    }
    return false;
  }

  function spawnRow(forcedBlocked = null, zOverride = null) {
    const d = difficulty();
    const playerLane = nearestLaneIndex(playerX);
    let blockedCount = forcedBlocked ?? 1 + Math.floor(d * 1.8 + Math.random() * 0.85);
    blockedCount = clamp(blockedCount, 1, 3);

    const freeLanes = [0, 1, 2, 3].filter((lane) => !laneBlockedNearSpawn(lane));
    if (freeLanes.length <= 1) return;

    let chosen = [];
    for (let attempt = 0; attempt < 8; attempt++) {
      const shuffled = freeLanes
        .map((lane) => ({ lane, order: Math.random() }))
        .sort((a, b) => a.order - b.order)
        .map((item) => item.lane);
      chosen = shuffled.slice(0, Math.min(blockedCount, shuffled.length - 1));
      const openLanes = [0, 1, 2, 3].filter((lane) => !chosen.includes(lane));
      // Kalau tiga lajur diblok, sisakan lajur kosong yang masih terjangkau.
      const maxLaneJump = blockedCount >= 3 ? 2 : 3;
      if (openLanes.some((lane) => Math.abs(lane - playerLane) <= maxLaneJump)) break;
    }

    for (const lane of chosen) {
      const car = traffic.find((item) => !item.active);
      if (!car) break;
      car.active = true;
      car.counted = false;
      car.lane = lane;
      car.speedFactor = 0.5 + Math.random() * 0.07 + d * 0.05;
      car.group.visible = true;
      car.group.rotation.set(0, 0, 0);
      car.group.position.set(LANES[lane], 0, (zOverride ?? SPAWN_Z) - Math.random() * 5);
      car.setColor(TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)]);
    }
  }

  function spawnOrb() {
    const orb = orbs.find((item) => !item.active);
    if (!orb) return;

    const free = [0, 1, 2, 3].filter(
      (lane) =>
        !traffic.some(
          (car) =>
            car.active &&
            car.lane === lane &&
            car.group.position.z > -120 &&
            car.group.position.z < -8,
        ),
    );
    if (free.length === 0) return;

    const lane = free[Math.floor(Math.random() * free.length)];
    const gold = Math.random() < 0.16;
    orb.active = true;
    orb.setKind(gold);
    orb.group.visible = true;
    orb.group.position.set(LANES[lane], 0, -72 - Math.random() * 5);
  }

  function clearEntities() {
    for (const car of traffic) {
      car.active = false;
      car.group.visible = false;
    }
    for (const orb of orbs) {
      orb.active = false;
      orb.group.visible = false;
    }
  }

  // ---------- Skor & kombo ----------
  function bumpCombo() {
    state.combo += 1;
    state.comboTimer = COMBO_WINDOW;
    if (state.combo > state.comboMax) state.comboMax = state.combo;
  }

  function rewardNearMiss(dx) {
    state.nearMisses += 1;
    bumpCombo();
    const gain = 25 * state.combo;
    state.score += gain;
    state.boostMeter = Math.min(1, state.boostMeter + 0.1);
    audio.nearMiss(state.combo);
    _target.set(playerX + Math.sign(dx || 1) * 1.55, 0.9, 0);
    effects.pickup(_target, false);
    api.onEvent?.({ type: 'nearMiss', gain, combo: state.combo });
  }

  // ---------- Crash & selesai ----------
  function crash(carZ) {
    if (state.mode !== 'playing') return;
    state.mode = 'crashing';
    state.crashTimer = 0;
    state.boosting = false;
    state.shake = 1.3;
    state.combo = 0;
    state.comboTimer = 0;
    input.enabled = false;
    _target.set(playerX, 0.7, clamp(carZ ?? 0, -1.2, 1.6));
    effects.crash(_target);
    audio.crash();
  }

  function finishRun() {
    state.mode = 'over';
    state.boosting = false;
    const finalScore = Math.floor(state.score);
    const { best, isNewBest } = saveHighScore(GAME_ID, finalScore);
    state.best = best;
    audio.gameOver();
    ui.showGameOver({
      score: finalScore,
      best,
      isNewBest,
      extra: [
        { label: `${Math.floor(state.distance)} m` },
        { label: `Salip ${state.nearMisses}` },
        { label: `Kombo x${Math.max(1, state.comboMax)}` },
      ],
    });
  }

  // ---------- Reset & mulai ----------
  function resetRun() {
    state.mode = 'playing';
    state.score = 0;
    state.distance = 0;
    state.speed = 20;
    state.baseSpeed = 30;
    state.boostMeter = 0.55;
    state.boosting = false;
    state.combo = 0;
    state.comboMax = 0;
    state.comboTimer = 0;
    state.nearMisses = 0;
    state.orbs = 0;
    state.crashTimer = 0;
    state.shake = 0;

    playerX = LANES[1];
    playerVx = 0;
    player.group.visible = true;
    player.group.position.set(playerX, 0, PLAYER_Z);
    player.group.rotation.set(0, 0, 0);

    clearEntities();
    rowAccum = 0;
    orbAccum = 0;
    nextOrbGap = 24;
    spawnRow(1, -62);

    ui.hidePanel();
    ui.showHud();
    ui.setScore(0);
    ui.setBest(state.best);

    input.reset();
    input.enabled = true;
    audio.unlock();
    audio.start();
  }

  function action() {
    if (state.mode === 'start' || state.mode === 'over') resetRun();
  }

  // ---------- Update pemain ----------
  function updateSteering(dt) {
    if (state.mode !== 'playing') return;

    if (input.mode === 'pointer') {
      const nx = input.pointer.nx;
      const lane = nx < -0.5 ? 0 : nx < 0 ? 1 : nx < 0.5 ? 2 : 3;
      const target = LANES[lane];
      const previous = playerX;
      playerX += (target - playerX) * Math.min(1, dt * 9.5);
      playerVx = (playerX - previous) / Math.max(dt, 1e-4);
    } else {
      const axis = input.axisX;
      const maxV = 14.5;
      playerVx += (axis * maxV - playerVx) * Math.min(1, dt * 10);
      playerX += playerVx * dt;
      if (playerX < -STEER_LIMIT) {
        playerX = -STEER_LIMIT;
        playerVx = Math.max(0, playerVx);
      } else if (playerX > STEER_LIMIT) {
        playerX = STEER_LIMIT;
        playerVx = Math.min(0, playerVx);
      }
    }
  }

  function updateSpeed(dt) {
    if (state.mode === 'playing') {
      const d = difficulty();
      state.baseSpeed = 30 + 16 * d;

      const wantBoost = input.boost && state.boostMeter > 0.015;
      const wasBoost = state.boosting;
      state.boosting = wantBoost;
      if (state.boosting) {
        state.boostMeter = Math.max(0, state.boostMeter - 0.42 * dt);
        if (!wasBoost) audio.boost();
      }

      const target = state.baseSpeed * (state.boosting ? 1.55 : 1);
      const rate = state.boosting ? 4.2 : 2.2;
      state.speed += (target - state.speed) * Math.min(1, dt * rate);
    } else if (state.mode === 'start') {
      state.boosting = false;
      state.speed += (14 - state.speed) * Math.min(1, dt * 2);
    } else if (state.mode === 'crashing') {
      state.speed *= Math.exp(-2.6 * dt);
    } else {
      state.boosting = false;
      state.speed *= Math.exp(-3 * dt);
    }
  }

  // ---------- Update entitas ----------
  function updateTraffic(dt) {
    for (const car of traffic) {
      if (!car.active) continue;
      const pos = car.group.position;
      const trafficSpeed = state.baseSpeed * car.speedFactor;
      pos.z += (state.speed - trafficSpeed) * dt;
      car.spinWheels(dt, trafficSpeed);

      if (state.mode === 'playing') {
        const dx = pos.x - playerX;
        const absDx = Math.abs(dx);
        const hitX = car.halfWidth + PLAYER_HALF_W;
        const hitZ = car.halfLength + PLAYER_HALF_L;

        if (absDx < hitX * 0.82 && Math.abs(pos.z) < hitZ * 0.86) {
          crash(pos.z);
        } else if (!car.counted && pos.z - car.halfLength > PLAYER_HALF_L - 0.5) {
          car.counted = true;
          if (absDx - hitX < 1.7) rewardNearMiss(dx);
        }
      }

      if (pos.z > DESPAWN_Z) {
        car.active = false;
        car.group.visible = false;
      }
    }
  }

  function updateOrbs(dt) {
    for (const orb of orbs) {
      if (!orb.active) continue;
      const pos = orb.group.position;
      pos.z += state.speed * dt;
      orb.update(dt, elapsed, orb.phase);

      if (
        state.mode === 'playing' &&
        Math.abs(pos.z) < 1.6 &&
        Math.abs(pos.x - playerX) < 1.35
      ) {
        orb.active = false;
        orb.group.visible = false;
        bumpCombo();
        const gold = orb.gold;
        const gain = (gold ? 60 : 20) * state.combo;
        state.orbs += 1;
        state.score += gain;
        state.boostMeter = Math.min(1, state.boostMeter + (gold ? 0.34 : 0.16));
        _target.set(pos.x, 0.9, 0);
        effects.pickup(_target, gold);
        audio.pickup(gold);
        api.onEvent?.({ type: 'orb', gain, combo: state.combo, gold });
        continue;
      }

      if (pos.z > DESPAWN_Z) {
        orb.active = false;
        orb.group.visible = false;
      }
    }
  }

  // ---------- Kamera ----------
  // Layar potret sempit: kamera ditarik lebih tinggi/jauh dan FOV dilebarkan
  // supaya keempat lajur tetap masuk bingkai.
  function cameraLayout() {
    const aspect = Math.max(0.3, camera.aspect || 1.6);
    const portrait = clamp((1.3 - aspect) / 0.8, 0, 1);
    return {
      portrait,
      y: 5.45 + 2.6 * portrait,
      z: 10.5 + 6.5 * portrait,
      fov: 60 + 24 * portrait,
    };
  }

  function updateCamera(dt) {
    const layout = cameraLayout();
    const boosting = state.boosting ? 1 : 0;
    camX += (playerX * 0.52 - camX) * Math.min(1, dt * 4.5);
    camY += (layout.y - boosting * 0.45 - camY) * Math.min(1, dt * 2.5);
    camZ +=
      (layout.z - boosting * (0.9 + 1.2 * layout.portrait) + (state.mode === 'crashing' ? 1.2 : 0) - camZ) *
      Math.min(1, dt * 2.5);

    state.shake = Math.max(0, state.shake - dt * 1.5);
    const shake = state.shake * state.shake;
    const sx = (Math.random() * 2 - 1) * shake * 0.6;
    const sy = (Math.random() * 2 - 1) * shake * 0.45;

    camera.position.set(camX + sx, camY + sy, camZ);
    camera.lookAt(camX * 0.72, 1.15 + sy * 0.4, -16);

    const targetFov = layout.fov + boostVisual * 9 + (state.mode === 'crashing' ? 4 : 0);
    fov += (targetFov - fov) * Math.min(1, dt * 4);
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  // ---------- HUD ----------
  function emitHud() {
    api.onHud?.({
      mode: state.mode,
      score: Math.floor(state.score),
      best: Math.max(state.best, Math.floor(state.score)),
      speedKmh: Math.round(state.speed * 4.1),
      boost: state.boostMeter,
      boosting: state.boosting,
      combo: state.combo,
      comboFrac: state.combo > 0 ? clamp(state.comboTimer / COMBO_WINDOW, 0, 1) : 0,
    });
  }

  // ---------- Loop utama ----------
  function update(dt) {
    elapsed += dt;

    updateSteering(dt);
    updateSpeed(dt);

    const scroll = state.speed * dt;
    boostVisual += ((state.boosting ? 1 : 0) - boostVisual) * Math.min(1, dt * 5);

    if (state.mode === 'playing') {
      state.distance += scroll;
      state.score += scroll * 0.55 * (state.boosting ? 1.35 : 1);

      if (state.combo > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) {
          state.combo = 0;
          state.comboTimer = 0;
        }
      }

      const d = difficulty();
      rowAccum += scroll;
      if (rowAccum >= rowGapFor(d)) {
        rowAccum = 0;
        spawnRow();
      }

      orbAccum += scroll;
      if (orbAccum >= nextOrbGap) {
        orbAccum = 0;
        nextOrbGap = 24 + Math.random() * 20;
        spawnOrb();
      }
    }

    updateTraffic(dt);
    updateOrbs(dt);

    // Mobil pemain: miring saat menyetir, lalu terguling ketika menabrak.
    if (state.mode === 'crashing') {
      state.crashTimer += dt;
      const k = Math.min(1, state.crashTimer / CRASH_TIME);
      player.group.rotation.y -= dt * 5.5 * (1 - k * 0.55);
      player.group.rotation.z += dt * 3.4 * (1 - k * 0.55);
      player.group.position.y = Math.sin(Math.min(1, state.crashTimer * 2.4) * Math.PI) * 1.15;
      if (state.crashTimer >= CRASH_TIME) finishRun();
    }

    if (state.mode === 'playing' || state.mode === 'crashing') {
      player.group.position.x = playerX;
      player.group.position.z = PLAYER_Z;
    }

    if (state.mode === 'playing') {
      const steer = clamp(playerVx / 14.5, -1, 1);
      player.group.rotation.y = -steer * 0.16;
      player.group.rotation.z = steer * 0.1;
      player.group.position.y = Math.sin(elapsed * 9.5) * 0.012 * (state.speed / 32);
    }

    player.update(dt, { speed: state.speed, boost: boostVisual, time: elapsed });

    world.update(dt, scroll, boostVisual, elapsed);
    effects.updateSpeedLines(dt, state.speed, boostVisual);
    effects.update(dt);
    updateCamera(dt);
    emitHud();
  }

  function boot() {
    player.group.position.set(playerX, 0, PLAYER_Z);
    const layout = cameraLayout();
    camY = layout.y;
    camZ = layout.z;
    fov = layout.fov;
    camera.position.set(camX, camY, camZ);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(camX * 0.72, 1.15, -16);
    ui.setBest(state.best);
    ui.showStart({ best: state.best });
    // Render satu frame awal supaya dunia sudah tampil di balik panel.
    emitHud();
  }

  if (import.meta.env.DEV) {
    api.debugInfo = () => ({
      playerX,
      playerVx,
      traffic: traffic
        .filter((car) => car.active)
        .map((car) => ({ lane: car.lane, x: car.group.position.x, z: car.group.position.z })),
      orbs: orbs
        .filter((orb) => orb.active)
        .map((orb) => ({ x: orb.group.position.x, z: orb.group.position.z, gold: orb.gold })),
    });
  }

  return Object.assign(api, {
    update,
    action,
    boot,
    state,
  });
}
