// Tesis cepat logika Tumpuk: jalankan `node src/games/tumpuk/game.test.js`
import assert from 'node:assert/strict';
import {
  START_W, START_D, BLOCK_H, SWING, PERFECT_EPS, GROW_EVERY,
  createGame, stepMoving, dropBlock, speedForLayer,
} from './game.js';

// Awal
const g = createGame();
assert.equal(g.stack.length, 1);
assert.equal(g.score, 0);
assert.equal(g.over, false);
assert.equal(g.moving.axis, 'x');
assert.equal(g.moving.y, BLOCK_H);

// Gerak bolak-balik memantul di ±SWING
for (let i = 0; i < 400; i++) stepMoving(g, 0.02);
assert.ok(g.moving.x >= -SWING && g.moving.x <= SWING, 'Blok harus tetap di rentang ±SWING');

// Perfect snap & combo
g.moving.x = PERFECT_EPS * 0.5;
let res = dropBlock(g);
assert.equal(res.result, 'perfect');
assert.equal(res.placed.x, 0);
assert.equal(g.combo, 1);
assert.equal(g.score, 1);
assert.equal(g.moving.axis, 'z');

// Slice ke arah positif di sumbu z
g.moving.z = 1.0;
res = dropBlock(g);
assert.equal(res.result, 'slice');
assert.ok(Math.abs(res.placed.d - (START_D - 1.0)) < 0.001, 'Lebar overlap harus tepat');
assert.ok(Math.abs(res.chopped.d - 1.0) < 0.001, 'Potongan overhang harus tepat');
assert.equal(g.combo, 0);
assert.equal(g.moving.axis, 'x');

// Pertumbuhan ukuran setiap GROW_EVERY perfect berturut-turut (tidak melebihi START_W/START_D)
const beforeW = g.moving.w;
const beforeD = g.moving.d;
let grewCount = 0;
for (let i = 0; i < GROW_EVERY; i++) {
  g.moving[g.moving.axis] = g.stack[g.stack.length - 1][g.moving.axis];
  const r = dropBlock(g);
  assert.equal(r.result, 'perfect');
  if (r.grew) grewCount++;
}
assert.equal(grewCount, 1);
assert.ok(g.moving.w > beforeW || g.moving.d > beforeD);
assert.ok(g.moving.w <= START_W && g.moving.d <= START_D);

// Kecepatan naik seiring tinggi menara
assert.ok(speedForLayer(20) > speedForLayer(1));

// Meleset total → game over
g.moving[g.moving.axis] = SWING;
const miss = dropBlock(g);
assert.equal(miss.result, 'miss');
assert.equal(g.over, true);
assert.equal(g.moving, null);
assert.equal(dropBlock(g).result, 'over');

// Simulasi 30 lapis campuran
const sim = createGame();
for (let i = 0; i < 30; i++) {
  const prev = sim.stack[sim.stack.length - 1];
  sim.moving[sim.moving.axis] = prev[sim.moving.axis] + (i % 4 === 0 ? 0.25 : 0.01);
  const r = dropBlock(sim);
  assert.ok(!sim.over, `Lapisan ${i} seharusnya tidak miss`);
  assert.ok(r.placed.w > 0 && r.placed.d > 0);
}
assert.equal(sim.stack.length, 31);
assert.ok(sim.score >= 30);

console.log(`Semua tesis Tumpuk lolos. (skor sim: ${sim.score}, combo terbaik: ${sim.bestCombo})`);
