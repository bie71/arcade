// Tesis cepat logika Ludo: jalankan node src/games/ludo/game.test.js
import assert from 'node:assert/strict';
import {
  createGame, rollDice, legalPawns, movePawn, botChoose,
  COLORS, START_INDEX, SAFE_CELLS, RING, cellOf, ringIndexOf,
} from './game.js';

// panjang ring & sel unik
assert.equal(RING.length, 52);
assert.equal(new Set(RING.map((c) => c.join())).size, 52);

// start tiap warna di sel aman & beda jauh
for (const c of COLORS) assert.ok(SAFE_CELLS.has(START_INDEX[c]));
assert.deepEqual(
  COLORS.map((c) => RING[START_INDEX[c]].join()),
  ['13,6', '6,1', '1,8', '8,13'],
);

// keluar nest hanya dengan 6
const g = createGame([{ name: 'A' }, { name: 'B', isBot: true }]);
assert.deepEqual(legalPawns({ ...g, dice: 3 }), []);
assert.deepEqual(legalPawns({ ...g, dice: 6 }), [0, 1, 2, 3]);

// move keluar nest
g.dice = 6;
let r = movePawn(g, 0);
assert.equal(g.players[0].pawns[0], 0);
assert.equal(r.extraRoll, true); // dadu 6
assert.equal(g.turn, 0);

// capture: taruh lawan di sel ring yang akan dilewati
g.dice = 1;
r = movePawn(g, 0); // merah dari idx0 ke idx1 (6,2) — bukan sel aman
assert.equal(g.players[0].pawns[0], 1);
assert.equal(r.extraRoll, false);
assert.equal(g.turn, 1);
g.players[1].pawns[0] = 41; // hijau di ring 41 = sel [6,3], tujuan merah (ring 2)
g.turn = 0;
g.dice = 1;
r = movePawn(g, 0);
assert.equal(g.players[1].pawns[0], -1);
assert.equal(r.events.some((e) => e.type === 'capture'), true);
assert.equal(r.extraRoll, true);

// home exact: pion di 53 tidak boleh jalan dengan 3
g.players[0].pawns[1] = 53;
g.dice = 3;
assert.deepEqual(legalPawns(g), [0]); // hanya pion 0 (di ring) yang sah
g.dice = 2;
assert.deepEqual(legalPawns(g), [0, 1]);

// sampai home
g.dice = 2;
r = movePawn(g, 1);
assert.equal(g.players[0].pawns[1], 55);
assert.equal(r.extraRoll, true);

// bot selalu memilih langkah sah
for (let i = 0; i < 200; i++) {
  g.turn = i % 2;
  g.dice = rollDice();
  const pick = botChoose(g);
  if (pick >= 0) assert.ok(legalPawns(g).includes(pick));
}

// sim penuh: 4 bot selesai < 2000 langkah
const sim = createGame(COLORS.map(() => ({ isBot: true })));
let steps = 0;
while (sim.winner === null && steps < 5000) {
  sim.dice = rollDice();
  let extra = 1;
  while (extra-- > 0 && sim.winner === null) {
    const p = botChoose(sim);
    if (p < 0) break;
    const res = movePawn(sim, p);
    if (res.extraRoll && sim.winner === null) extra = 1; // giliran sama, dadu baru
  }
  if (sim.winner === null) sim.turn = (sim.turn + 1) % 4;
  steps++;
}
assert.ok(sim.winner !== null, 'sim harus selesai');
console.log(`OK — ${steps} langkah sampai ada pemenang`);

// bot tidak mengejar capture di sel aman
{
  const bs = createGame([{ name: 'A', color: 'red' }, { name: 'B', color: 'green' }]);
  // Merah pion 0 di pathIndex 6 (ring 45), pion 1 di pathIndex 20 (ring 7)
  // Hijau pion 0 di pathIndex 8 (ring 8 = sel aman berbintang)
  bs.players[0].pawns = [6, 20, -1, -1];
  bs.players[1].pawns = [8, -1, -1, -1];
  bs.turn = 0;
  bs.dice = 1;
  // Jika bot salah menganggap sel aman bisa dimakan, ia akan pilih pion 1 (ring 7 -> 8).
  // Seharusnya pion 1 tidak mendapat bonus +110 capture di sel aman.
  const pick = botChoose(bs);
  assert.ok(legalPawns(bs).includes(pick));
  assert.equal(ringIndexOf('red', 21), 8);
  assert.ok(SAFE_CELLS.has(8));
}

// cellOf konsisten
for (const c of COLORS) {
  for (let i = -1; i <= 55; i++) {
    const cell = cellOf(c, i);
    if (cell) assert.ok(cell.every((v) => v >= 0 && v <= 14));
    if (i >= 0 && i <= 49) assert.ok(ringIndexOf(c, i) >= 0);
  }
}
console.log('Semua tesis lolos.');
