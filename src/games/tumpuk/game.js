// Logika murni game Tumpuk (3D wood stacker).
// Tanpa DOM & tanpa Three.js — bisa diuji dengan `node game.test.js`.

export const START_W = 3.2;
export const START_D = 3.2;
export const BLOCK_H = 0.56;
export const SWING = 4.3;
export const PERFECT_EPS = 0.12;
export const GROW_EVERY = 3;
export const GROW_STEP = 0.22;

export const BASE_SPEED = 3.2;
export const MAX_SPEED = 8.4;

export function speedForLayer(layer) {
  // Naik bertahap: cepat terasa menantang tapi tetap adil.
  return Math.min(MAX_SPEED, BASE_SPEED + layer * 0.11);
}

export function createGame() {
  const base = {
    x: 0,
    z: 0,
    w: START_W,
    d: START_D,
    y: 0,
    colorIdx: 0,
    perfect: false,
  };
  return {
    stack: [base],
    moving: {
      axis: 'x',
      x: -SWING,
      z: 0,
      w: START_W,
      d: START_D,
      dir: 1,
      speed: speedForLayer(1),
      y: BLOCK_H,
      colorIdx: 1,
    },
    score: 0,
    combo: 0,
    bestCombo: 0,
    perfects: 0,
    over: false,
  };
}

export function stepMoving(state, dt) {
  if (state.over || !state.moving || dt <= 0) return;
  const m = state.moving;
  const next = m[m.axis] + m.dir * m.speed * dt;
  if (next >= SWING) {
    m[m.axis] = SWING;
    m.dir = -1;
  } else if (next <= -SWING) {
    m[m.axis] = -SWING;
    m.dir = 1;
  } else {
    m[m.axis] = next;
  }
}

// Jatuhkan blok bergerak di atas blok teratas menara.
// Mengembalikan { result: 'miss'|'perfect'|'slice', placed?, chopped?, grew?, points? }
export function dropBlock(state) {
  if (state.over || !state.moving) return { result: 'over' };

  const prev = state.stack[state.stack.length - 1];
  const m = state.moving;
  const axis = m.axis;
  const sizeKey = axis === 'x' ? 'w' : 'd';

  const delta = m[axis] - prev[axis];
  const absDelta = Math.abs(delta);
  const size = m[sizeKey];

  // Meleset total → blok jatuh, permainan selesai.
  if (absDelta >= size) {
    state.over = true;
    const fallen = {
      x: m.x,
      z: m.z,
      w: m.w,
      d: m.d,
      y: m.y,
      colorIdx: m.colorIdx,
      axis,
      dir: delta >= 0 ? 1 : -1,
    };
    state.moving = null;
    return { result: 'miss', fallen };
  }

  let placed = {
    x: m.x,
    z: m.z,
    w: m.w,
    d: m.d,
    y: m.y,
    colorIdx: m.colorIdx,
    perfect: false,
  };
  let chopped = null;
  let result = 'slice';
  let grew = false;
  let points = 1;

  if (absDelta <= PERFECT_EPS) {
    // Perfect drop: snap pas di atas blok sebelumnya!
    result = 'perfect';
    placed[axis] = prev[axis];
    placed.perfect = true;
    state.combo += 1;
    state.perfects += 1;
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    points = state.combo >= 5 ? 3 : state.combo >= 2 ? 2 : 1;

    // Setiap 3 perfect berturut-turut, blok sedikit melebar kembali (maks ukuran awal).
    if (state.combo % GROW_EVERY === 0) {
      const nextW = Math.min(START_W, +(placed.w + GROW_STEP).toFixed(3));
      const nextD = Math.min(START_D, +(placed.d + GROW_STEP).toFixed(3));
      if (nextW > placed.w || nextD > placed.d) {
        placed.w = nextW;
        placed.d = nextD;
        grew = true;
      }
    }
  } else {
    // Slice overhang
    const overlap = +(size - absDelta).toFixed(4);
    const chopSize = +absDelta.toFixed(4);
    placed[sizeKey] = overlap;
    placed[axis] = prev[axis] + delta / 2;

    const sign = delta >= 0 ? 1 : -1;
    chopped = {
      x: placed.x,
      z: placed.z,
      w: placed.w,
      d: placed.d,
      y: placed.y,
      colorIdx: m.colorIdx,
      axis,
      dir: sign,
    };
    chopped[sizeKey] = chopSize;
    chopped[axis] = placed[axis] + sign * (overlap / 2 + chopSize / 2);

    state.combo = 0;
  }

  state.stack.push(placed);
  state.score += points;

  // Siapkan blok berikutnya dengan sumbu bergantian (x <-> z).
  const layer = state.stack.length;
  const nextAxis = axis === 'x' ? 'z' : 'x';
  const startSign = layer % 2 === 0 ? 1 : -1;
  state.moving = {
    axis: nextAxis,
    x: nextAxis === 'x' ? startSign * SWING : placed.x,
    z: nextAxis === 'z' ? startSign * SWING : placed.z,
    w: placed.w,
    d: placed.d,
    dir: -startSign,
    speed: speedForLayer(layer),
    y: layer * BLOCK_H,
    colorIdx: layer,
  };

  return { result, placed, chopped, grew, points };
}
