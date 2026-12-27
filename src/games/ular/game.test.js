// Tesis cepat logika Ular Tangga: jalankan node src/games/ular/game.test.js
import assert from 'node:assert/strict';
import {
  SIZE, PLAYERS, LADDERS, SNAKES, rollDice, landOn, takeTurn, nextTurn,
} from './game.js';

// Papan & pemain
assert.equal(SIZE, 10);
assert.equal(PLAYERS.length, 4);
assert.equal(PLAYERS[0].isBot, false);
assert.equal(PLAYERS[1].isBot, true);

// Semua tangga & ular dalam rentang 1..100, arah benar
for (const [from, to] of LADDERS) {
  assert.ok(from >= 1 && from <= 100 && to >= 1 && to <= 100, `tangga ${from}->${to} dalam rentang`);
  assert.ok(to > from, `tangga harus naik: ${from}->${to}`);
}
for (const [from, to] of SNAKES) {
  assert.ok(from >= 1 && from <= 100 && to >= 1 && to <= 100, `ular ${from}->${to} dalam rentang`);
  assert.ok(to < from, `ular harus turun: ${from}->${to}`);
}

// Tidak ada kotak yang jadi mulai tangga DAN mulai ular sekaligus
for (const k of LADDERS.keys()) assert.ok(!SNAKES.has(k), `kotak ${k} tangga+ular bentrok`);
for (const k of SNAKES.keys()) assert.ok(!LADDERS.has(k), `kotak ${k} ular+tangga bentrok`);
// Ujung tangga tidak boleh jadi mulai ular (biar rapi, opsional tapi bagus)
for (const to of LADDERS.values()) assert.ok(!SNAKES.has(to), `ujung tangga ${to} kena ular`);

// landOn
assert.equal(landOn(4), 25); // tangga
assert.equal(landOn(27), 5); // ular
assert.equal(landOn(10), 10); // polos

// takeTurn: gerak biasa
let st = { pos: [0, 0, 0, 0], turn: 0, winner: null };
let r = takeTurn(st, 0, 3);
assert.equal(st.pos[0], 3);
assert.deepEqual(r.events, ['move']);
assert.equal(r.extra, false);
assert.equal(st.turn, 0);

// blokir kalau lewat 100
st = { pos: [98, 0, 0, 0], turn: 0, winner: null };
r = takeTurn(st, 0, 3);
assert.equal(st.pos[0], 98);
assert.deepEqual(r.events, ['blocked']);
assert.equal(r.extra, false);

// dadu 6 = extra
st = { pos: [10, 0, 0, 0], turn: 0, winner: null };
r = takeTurn(st, 0, 6);
assert.equal(st.pos[0], 16);
assert.equal(r.extra, true);

// menang di 100
st = { pos: [95, 0, 0, 0], turn: 0, winner: null };
r = takeTurn(st, 0, 5);
assert.equal(st.pos[0], 100);
assert.equal(st.winner, 0);
assert.ok(r.events.includes('win'));

// nextTurn
st = { pos: [1, 1, 1, 1], turn: 0, winner: null };
nextTurn(st, false);
assert.equal(st.turn, 1);
nextTurn(st, true);
assert.equal(st.turn, 1); // extra: tetap

// nextTurn: roster variabel (2 & 3 pemain)
st = { pos: [0, 0], turn: 1, winner: null };
nextTurn(st, false, 2);
assert.equal(st.turn, 0); // wrap di 2 pemain
st = { pos: [0, 0, 0], turn: 2, winner: null };
nextTurn(st, false, 3);
assert.equal(st.turn, 0); // wrap di 3 pemain
st = { pos: [0, 0], turn: 0, winner: null };
nextTurn(st, false, 2);
assert.equal(st.turn, 1);

// sim penuh: 4 bot selesai < 10000 giliran
const sim = { pos: [0, 0, 0, 0], turn: 0, winner: null };
let rolls = 0;
while (sim.winner === null && rolls < 10000) {
  const d = rollDice();
  const res = takeTurn(sim, sim.turn, d);
  rolls++;
  if (res.extra && sim.winner === null) continue; // main lagi
  nextTurn(sim, res.extra);
}
assert.ok(sim.winner !== null, `sim harus selesai (giliran: ${rolls})`);
console.log(`OK — sim selesai dalam ${rolls} lemparan, pemenang: ${sim.winner}`);

// distribusi dadu kasar
const counts = [0, 0, 0, 0, 0, 0];
for (let i = 0; i < 6000; i++) counts[rollDice() - 1]++;
for (const c of counts) assert.ok(c > 800 && c < 1200, `distribusi dadu janggal: ${counts}`);
console.log('Semua tesis lolos.');
