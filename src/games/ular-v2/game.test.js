// Tesis cepat logika Ular Tangga V2: jalankan node src/games/ular-v2/game.test.js
import assert from 'node:assert/strict';
import {
  SIZE, PLAYERS, LADDERS, SNAKES, PORTALS, TRAMPOLINES, TRAPS, STARS, POWERUPS,
  rollDice, landOn, squareKind, takeTurn, nextTurn, botPowerUp, randomPowerUp,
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

// Portal dua arah & simetris
for (const [a, b] of PORTALS) {
  assert.equal(PORTALS.get(b), a, `portal ${a}->${b} harus dua arah`);
  assert.ok(a !== b, `portal ${a} tidak boleh ke diri sendiri`);
}

// Kotak spesial dalam rentang
for (const n of TRAMPOLINES) assert.ok(n >= 1 && n <= 100, `trampolin ${n} dalam rentang`);
for (const n of TRAPS) assert.ok(n >= 1 && n <= 100, `jebakan ${n} dalam rentang`);
for (const n of STARS) assert.ok(n >= 1 && n <= 100, `bintang ${n} dalam rentang`);

// Tidak ada kotak yang jadi dua hal sekaligus (tangga/ular/portal/trampolin/jebakan/bintang)
const used = new Map();
function claim(n, label) {
  assert.ok(!used.has(n), `kotak ${n} bentrok: ${used.get(n)} vs ${label}`);
  used.set(n, label);
}
for (const k of LADDERS.keys()) claim(k, 'tangga');
for (const k of SNAKES.keys()) claim(k, 'ular');
for (const k of PORTALS.keys()) claim(k, 'portal');
for (const k of TRAMPOLINES) claim(k, 'trampolin');
for (const k of TRAPS) claim(k, 'jebakan');
for (const k of STARS) claim(k, 'bintang');
// Kotak 1 & 100 tidak boleh spesial
for (const n of [1, 100]) assert.ok(!used.has(n), `kotak ${n} harus polos`);

// landOn
assert.equal(landOn(4), 25); // tangga
assert.equal(landOn(27), 5); // ular
assert.equal(landOn(15), 85); // portal
assert.equal(landOn(22), 25); // trampolin +3
assert.equal(landOn(9), 6); // jebakan -3
assert.equal(landOn(10), 10); // polos

// squareKind
assert.equal(squareKind(4), 'ladder');
assert.equal(squareKind(27), 'snake');
assert.equal(squareKind(15), 'portal');
assert.equal(squareKind(22), 'trampoline');
assert.equal(squareKind(9), 'trap');
assert.equal(squareKind(6), 'star');
assert.equal(squareKind(10), null);

// takeTurn: gerak biasa
let st = { pos: [0, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
let r = takeTurn(st, 0, 3);
assert.equal(st.pos[0], 3);
assert.deepEqual(r.events, ['move']);
assert.equal(r.extra, false);
assert.equal(st.turn, 0);

// lewat 100 → mantul mundur (98 + 5 = 103 → 97)
st = { pos: [98, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
r = takeTurn(st, 0, 5);
assert.equal(st.pos[0], 97);
assert.ok(r.events.includes('bounce'));

// dadu 6 = extra
st = { pos: [10, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
r = takeTurn(st, 0, 6);
assert.equal(st.pos[0], 16);
assert.equal(r.extra, true);

// menang pas di 100
st = { pos: [95, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
r = takeTurn(st, 0, 5);
assert.equal(st.pos[0], 100);
assert.equal(st.winner, 0);
assert.ok(r.events.includes('win'));

// portal: 15 → 85
st = { pos: [10, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
r = takeTurn(st, 0, 5);
assert.equal(st.pos[0], 85);
assert.ok(r.events.includes('portal'));

// trampolin: 22 → 25
st = { pos: [19, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
r = takeTurn(st, 0, 3);
assert.equal(st.pos[0], 25);
assert.ok(r.events.includes('trampoline'));

// jebakan: 9 → 6
st = { pos: [6, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
r = takeTurn(st, 0, 3);
assert.equal(st.pos[0], 6);
assert.ok(r.events.includes('trap'));

// bintang: dapat power-up
st = { pos: [3, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
r = takeTurn(st, 0, 3);
assert.equal(st.pos[0], 6);
assert.ok(r.events.includes('powerup'));
assert.ok(POWERUPS.includes(r.gainedPowerUp));
assert.ok(st.powerUps[0]);

// shield: kena ular tapi tetap di tempat
st = { pos: [24, 0, 0, 0], turn: 0, winner: null, powerUps: ['shield', null, null, null] };
r = takeTurn(st, 0, 3, 'shield');
assert.equal(st.pos[0], 27); // mendarat di kotak ular tapi tidak turun
assert.equal(r.blockedHazard, 'snake');
assert.ok(r.events.includes('shield'));
assert.ok(!r.events.includes('snake'));
assert.equal(st.powerUps[0], null); // shield kepakai

// shield: TIDAK menahan tangga (efek positif tetap jalan)
st = { pos: [1, 0, 0, 0], turn: 0, winner: null, powerUps: ['shield', null, null, null] };
r = takeTurn(st, 0, 3, 'shield');
assert.equal(st.pos[0], 25);
assert.equal(r.blockedHazard, null);
assert.ok(r.events.includes('ladder'));

// shield: TIDAK menahan trampolin (efek positif tetap jalan)
st = { pos: [19, 0, 0, 0], turn: 0, winner: null, powerUps: ['shield', null, null, null] };
r = takeTurn(st, 0, 3, 'shield');
assert.equal(st.pos[0], 25);
assert.ok(r.events.includes('trampoline'));

// shield: menahan portal turun (52 -> 32)
st = { pos: [49, 0, 0, 0], turn: 0, winner: null, powerUps: ['shield', null, null, null] };
r = takeTurn(st, 0, 3, 'shield');
assert.equal(st.pos[0], 52);
assert.equal(r.blockedHazard, 'portal');
assert.ok(!r.events.includes('portal'));

// double: dadu x2; extra roll ikut dadu ASLI bukan roll hasil double
st = { pos: [10, 0, 0, 0], turn: 0, winner: null, powerUps: ['double', null, null, null] };
r = takeTurn(st, 0, 3, 'double');
assert.equal(st.pos[0], 16); // 10 + 6
assert.equal(r.extra, false); // dadu asli 3, bukan 6
assert.ok(r.events.includes('double'));
assert.equal(st.powerUps[0], null);

st = { pos: [10, 0, 0, 0], turn: 0, winner: null, powerUps: ['double', null, null, null] };
r = takeTurn(st, 0, 6, 'double');
assert.equal(st.pos[0], 22 + 3); // 10 + 12 = 22 (trampolin -> 25)
assert.equal(r.landedAt, 22);
assert.equal(r.extra, true); // dadu asli 6 tetap dapat extra roll

// reroll: ambil max (dice=1 → reroll jadi >= 1; deterministik dengan mock)
st = { pos: [10, 0, 0, 0], turn: 0, winner: null, powerUps: ['reroll', null, null, null] };
r = takeTurn(st, 0, 4, 'reroll');
assert.ok(r.events.includes('reroll'));
assert.ok(st.pos[0] >= 14); // max(4, second) >= 4
assert.equal(st.powerUps[0], null);

// swap: tukar dengan pemain terdepan
st = { pos: [10, 80, 30, 0], turn: 0, winner: null, powerUps: ['swap', null, null, null] };
r = takeTurn(st, 0, 2, 'swap');
assert.equal(st.pos[0], 80); // tukar dengan pemain 1
assert.equal(st.pos[1], 10);
assert.ok(r.events.includes('swap'));
assert.equal(st.powerUps[0], null);

// swap hangus kalau tidak ada lawan di depan (81+2=83, bukan kotak spesial)
st = { pos: [81, 10, 0, 0], turn: 0, winner: null, powerUps: ['swap', null, null, null] };
r = takeTurn(st, 0, 2, 'swap');
assert.ok(r.events.includes('swap-fizzled'));
assert.equal(st.pos[0], 83); // jalan normal

// nextTurn
st = { pos: [1, 1, 1, 1], turn: 0, winner: null, powerUps: [null, null, null, null] };
nextTurn(st, false);
assert.equal(st.turn, 1);
nextTurn(st, true);
assert.equal(st.turn, 1); // extra: tetap

// nextTurn: roster variabel (2 & 3 pemain)
st = { pos: [0, 0], turn: 1, winner: null, powerUps: [null, null] };
nextTurn(st, false, 2);
assert.equal(st.turn, 0); // wrap di 2 pemain
st = { pos: [0, 0, 0], turn: 2, winner: null, powerUps: [null, null, null] };
nextTurn(st, false, 3);
assert.equal(st.turn, 0); // wrap di 3 pemain

// botPowerUp
st = { pos: [96, 0, 0, 0], turn: 0, winner: null, powerUps: ['double', null, null, null] };
assert.equal(botPowerUp(st, 0, 2), 'double'); // 96 + 2*2 = 100 → menang, pakai
st.powerUps[0] = 'double';
st.pos = [95, 0, 0, 0];
assert.equal(botPowerUp(st, 0, 2), null); // 95 + 4 = 99 bukan menang
st.powerUps[0] = 'shield';
st.pos = [0, 0, 0, 0];
assert.equal(botPowerUp(st, 0, 2), null); // area aman, shield disimpan
st.pos = [24, 0, 0, 0];
assert.equal(botPowerUp(st, 0, 2), 'shield'); // ular di kotak 27 (jarak 3), shield dipakai
st.powerUps[0] = 'swap';
st.pos = [10, 80, 30, 0];
assert.equal(botPowerUp(st, 0, 2), 'swap'); // lawan di depan jauh
st.powerUps[0] = 'reroll';
assert.equal(botPowerUp(st, 0, 1), 'reroll'); // dadu kecil
assert.equal(botPowerUp(st, 0, 5), null); // dadu besar, reroll disimpan

// randomPowerUp selah POWERUPS
for (let i = 0; i < 100; i++) assert.ok(POWERUPS.includes(randomPowerUp()));

// sim penuh: 4 bot selesai < 10000 giliran
const sim = { pos: [0, 0, 0, 0], turn: 0, winner: null, powerUps: [null, null, null, null] };
let rolls = 0;
while (sim.winner === null && rolls < 10000) {
  const d = rollDice();
  const pu = botPowerUp(sim, sim.turn, d);
  const res = takeTurn(sim, sim.turn, d, pu);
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
