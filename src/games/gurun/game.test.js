// ============================================================
// Tesis cepat logika Gurun: jalankan node src/games/gurun/game.test.js
// ============================================================
import assert from 'node:assert/strict';
import { createGame, resetGame, stepGame, jump, slopeAhead, spawnObstacles } from './physics.js';

// Terrain dummy: dune turun linear ke -Z (slope konstan 0.5),
// plus gundukan kecil di x=20 untuk test lateral.
const H = (x, z) => 0.5 * -z + (x > 18 && x < 24 ? 3 : 0);

// createGame wajib punya terrainHeight
assert.throws(() => createGame(), /terrainHeight/);

const g = createGame({ terrainHeight: H });
resetGame(g);

// reset state awal
assert.equal(g.crashed, false);
assert.equal(g.score, 0);
assert.ok(g.obstacles.length > 0, 'obstacle sudah di-spawn');

// slopeAhead: dune linear turun ke -Z -> slope positif konstan 0.5
assert.ok(Math.abs(slopeAhead(H, 0, -50) - 0.5) < 1e-9);

// step maju: z berkurang, score naik, speed naik karena slope
const z0 = g.z;
const s0 = g.speed;
const r = stepGame(g, 1, {});
assert.ok(g.z < z0, 'maju ke -Z');
assert.ok(g.score > 0, 'score naik');
assert.ok(g.speed > s0, 'slope menurun menambah kecepatan');
assert.equal(r.crashed, false);

// turn kanan: yaw positif, x bertambah
const g2 = createGame({ terrainHeight: H });
resetGame(g2);
const x0 = g2.x;
stepGame(g2, 1, { turn: 1 });
assert.ok(g2.yaw > 0, 'yaw kanan positif');
assert.ok(g2.x > x0, 'geser ke kanan (+x)');

// yaw di-clamp maksimum 0.85 rad
for (let i = 0; i < 60; i++) stepGame(g2, 0.05, { turn: 1 });
assert.ok(g2.yaw <= 0.85 + 1e-9, 'yaw ter-clamp');

// lompat: airborne true, vy positif, mendarat lagi
const g3 = createGame({ terrainHeight: H });
resetGame(g3);
assert.equal(jump(g3), true);
assert.equal(g3.airborne, true);
assert.ok(g3.vy > 0);
// tidak bisa lompat dua kali berturut-turut
assert.equal(jump(g3), false);
// setelah cukup lama, mendarat
for (let i = 0; i < 200; i++) stepGame(g3, 0.05, {});
assert.equal(g3.airborne, false, 'mendarat setelah lompatan');

// speed selalu dalam batas
const g4 = createGame({ terrainHeight: H });
resetGame(g4);
for (let i = 0; i < 400; i++) stepGame(g4, 0.05, {});
assert.ok(g4.speed >= g4.cfg.minSpeed - 1e-9 && g4.speed <= g4.cfg.maxSpeed + 1e-9, 'speed dalam batas');

// crash: taruh batu tepat di depan pemain
const g5 = createGame({ terrainHeight: H });
resetGame(g5);
g5.obstacles = [{ x: g5.x, z: g5.z - 5, r: 2, kind: 'rock' }];
let crashed = false;
for (let i = 0; i < 40 && !crashed; i++) {
  const res = stepGame(g5, 0.05, {});
  crashed = res.crashed;
}
assert.equal(g5.crashed, true, 'crash nabrak batu');
assert.ok(g5.crashReason.length > 0);
// setelah crash, step tidak menggerakkan lagi
const zCrash = g5.z;
stepGame(g5, 0.05, {});
assert.equal(g5.z, zCrash, 'diam setelah crash');

// lompat di atas batu: tidak crash (batu didekatkan & timing diatur)
const g6 = createGame({ terrainHeight: H });
resetGame(g6);
// maju 3 step (~1.1 m) biar pas, lompat, batu di 6 m depan: puncak lompatan
// (y ~2.6) kelewatan batu sebelum y turun di bawah 2.2
g6.obstacles = [{ x: g6.x, z: g6.z - 6, r: 1.0, kind: 'rock' }];
for (let i = 0; i < 3; i++) stepGame(g6, 0.05, {});
stepGame(g6, 0.05, { jump: true });
let crashedHigh = false;
for (let i = 0; i < 60 && !crashedHigh; i++) {
  const res = stepGame(g6, 0.05, {});
  crashedHigh = res.crashed;
}
assert.equal(crashedHigh, false, 'lompat menghindari batu rendah');

// spawnObstacles buang batu di belakang
const g7 = createGame({ terrainHeight: H });
resetGame(g7);
g7.z = -500;
spawnObstacles(g7);
for (const o of g7.obstacles) {
  assert.ok(o.z > g7.z - 120, 'obstacle lama dibuang');
}

// dt besar tetap stabil (di-clamp 0.05)
const g8 = createGame({ terrainHeight: H });
resetGame(g8);
const before = g8.speed;
stepGame(g8, 5, {});
assert.ok(Math.abs(g8.speed - before) < g8.cfg.maxSpeed, 'dt besar tidak meledak');

console.log('game.test.js: semua assert lulus ✓');
