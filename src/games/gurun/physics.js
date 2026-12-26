// ============================================================
// Logika inti Gurun — murni, tanpa DOM, supaya bisa dites pakai node.
// Sandboard menuruni dune: akselerasi dari kemiringan (slope),
// steering kiri/kanan, lompat, crash kalau nabrak batu.
//
// Konvensi arah: pemain selalu melaju ke -Z (maju). x = samping.
// terrainHeight(x, z) dipakai dari terrain.js (injeksi lewat createGame).
// ============================================================

import { clamp } from './noise.js';

export const PHYS = {
  gravity: 16, // m/s² ke bawah (y)
  baseAccel: 9.0, // akselerasi maju maksimum dari slope
  minSpeed: 7,
  maxSpeed: 46,
  friction: 0.55, // hambatan pasir (per detik, proporsional kecepatan)
  turnRate: 1.9, // rad/s pada kecepatan penuh
  jumpVy: 9.5,
  jumpCooldown: 0.5,
  boardHeight: 0.85, // tinggi board di atas permukaan pasir
  crashMargin: 0.35,
};

// Gradien terrain ke arah maju (-Z): positif = menurun = makin cepat.
export function slopeAhead(height, x, z, eps = 1.2) {
  return (height(x, z - eps) - height(x, z + eps)) / (2 * eps);
}

export function createGame(opts = {}) {
  const cfg = { ...PHYS, ...opts };
  const height = opts.terrainHeight;
  if (typeof height !== 'function') {
    throw new Error('createGame butuh opts.terrainHeight(x, z)');
  }

  const g = {
    cfg,
    height,
    x: 0,
    y: 0, // tinggi di atas permukaan (ground = 0)
    z: 0,
    speed: cfg.minSpeed,
    yaw: 0, // 0 = lurus maju (-Z), positif = miring kanan
    vy: 0,
    airborne: false,
    jumpTimer: 0,
    distance: 0,
    score: 0,
    boost: 0,
    crashed: false,
    crashReason: '',
    obstacles: [], // { x, z, r, kind }
    nextObstacleZ: -60,
  };

  return g;
}

export function resetGame(g) {
  g.x = 0;
  g.y = 0;
  g.z = 0;
  g.speed = g.cfg.minSpeed;
  g.yaw = 0;
  g.vy = 0;
  g.airborne = false;
  g.jumpTimer = 0;
  g.distance = 0;
  g.score = 0;
  g.boost = 0;
  g.crashed = false;
  g.crashReason = '';
  g.obstacles = [];
  g.nextObstacleZ = -60;
  spawnObstacles(g);
}

// Batu diletakkan prosedural di depan pemain, mengikuti jalur turun.
export function spawnObstacles(g) {
  const target = g.z - 260;
  while (g.nextObstacleZ > target) {
    const z = g.nextObstacleZ;
    // Jalur aman lebar di tengah; batu lebih sering di pinggir.
    const lane = Math.random();
    const x = lane < 0.5
      ? (Math.random() - 0.5) * 26
      : (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 22);
    g.obstacles.push({ x, z, r: 1.4 + Math.random() * 2.4, kind: 'rock' });
    g.nextObstacleZ -= 26 + Math.random() * 34;
  }
  // Buang batu yang sudah jauh di belakang.
  g.obstacles = g.obstacles.filter((o) => o.z > g.z - 120);
}

export function jump(g) {
  if (g.crashed || g.airborne || g.jumpTimer > 0) return false;
  g.airborne = true;
  g.vy = g.cfg.jumpVy;
  g.jumpTimer = g.cfg.jumpCooldown;
  return true;
}

// input: { turn: -1..1 (+ = kanan), jump: bool }
export function stepGame(g, dt, input = {}) {
  if (g.crashed) return { crashed: false, gained: 0 };
  const turn = clamp(input.turn || 0, -1, 1);
  if (input.jump) jump(g);

  const dtc = Math.min(dt, 0.05);

  // ---- Steering: respons mengikuti kecepatan ----
  const turnScale = 0.55 + 0.45 * clamp(g.speed / 30, 0, 1);
  g.yaw += turn * g.cfg.turnRate * turnScale * dtc;
  g.yaw = clamp(g.yaw, -0.85, 0.85);

  // ---- Akselerasi dari slope (menurun = cepat) + boost ----
  const slope = slopeAhead(g.height, g.x, g.z);
  const accel = g.cfg.baseAccel * clamp(slope, 0, 1.4) + g.boost * 12;
  g.speed += (accel - g.cfg.friction * (g.speed / g.cfg.maxSpeed) * 4) * dtc;
  g.speed = clamp(g.speed, g.cfg.minSpeed, g.cfg.maxSpeed);
  g.boost = Math.max(0, g.boost - dtc * 0.8);

  // ---- Gerak maju ke -Z dengan yaw ----
  const cosY = Math.cos(g.yaw);
  const sinY = Math.sin(g.yaw);
  g.z -= g.speed * cosY * dtc;
  g.x += g.speed * sinY * dtc;
  g.distance += g.speed * cosY * dtc;

  // ---- Vertikal: naik-turun mengikuti dune / lompatan ----
  const ground = g.height(g.x, g.z);
  if (g.airborne) {
    g.vy -= g.cfg.gravity * dtc;
    g.y += g.vy * dtc;
    g.jumpTimer = Math.max(0, g.jumpTimer - dtc);
    if (g.y <= 0) {
      g.y = 0;
      g.airborne = false;
      g.vy = 0;
    }
  } else {
    // Melekat di permukaan: y mengikuti beda tinggi dune (disederhanakan).
    g.y = Math.max(0, g.y + (ground - ground) * 0); // ground ditangani renderer
  }

  // ---- Score: jarak + bonus kecepatan ----
  const gained = g.speed * cosY * dtc * (1 + g.boost);
  g.score += gained;

  spawnObstacles(g);

  // ---- Crash: nabrak batu (hanya saat rendah, bukan melompat di atasnya) ----
  if (g.y < 2.2) {
    for (const o of g.obstacles) {
      const dx = g.x - o.x;
      const dz = g.z - o.z;
      const hitR = o.r + 0.9;
      if (dx * dx + dz * dz < hitR * hitR) {
        g.crashed = true;
        g.crashReason = 'Nabrak batu.';
        break;
      }
    }
  }

  return { crashed: g.crashed, gained };
}
