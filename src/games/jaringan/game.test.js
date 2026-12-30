// Tesis cepat logika Jaringan: jalankan `node src/games/jaringan/game.test.js`
import assert from 'node:assert/strict';
import {
  N, E, S, W, TOTAL_LEVELS,
  rotateMask, tileKind, turnsToMatch,
  createLevel, createDailyLevel, generateLevel, createGameState,
  evaluateBoard, rotateTile, undoMove, resetState, findHint,
  computeStars, computeScore,
} from './game.js';

// Rotasi & simetri
assert.equal(rotateMask(N, 1), E);
assert.equal(rotateMask(E, 1), S);
assert.equal(rotateMask(S, 1), W);
assert.equal(rotateMask(W, 1), N);
assert.equal(rotateMask(N | E, 2), S | W);
assert.equal(rotateMask(N | S, 2), N | S);
assert.equal(turnsToMatch(E | W, N | S), 1);
assert.equal(turnsToMatch(N | S, N | S), 0);
assert.equal(turnsToMatch(N | E, N | S), -1);

assert.equal(tileKind(0), 'empty');
assert.equal(tileKind(N), 'cap');
assert.equal(tileKind(N | S), 'straight');
assert.equal(tileKind(N | E), 'corner');
assert.equal(tileKind(N | E | S), 'tee');
assert.equal(tileKind(N | E | S | W), 'cross');

// Semua 15 level valid, tidak langsung selesai, dan 100% bisa diselesaikan via solusi.
console.log('Verifikasi 15 level:');
for (let id = 1; id <= TOTAL_LEVELS; id++) {
  const lvl = createLevel(id);
  const st = createGameState(lvl);
  const initEval = evaluateBoard(st);
  assert.equal(initEval.solved, false, `Level ${id} tidak boleh langsung selesai saat mulai`);
  assert.ok(initEval.targetsTotal >= 1, `Level ${id} harus punya minimal 1 target`);
  assert.ok(lvl.par >= 1, `Level ${id} par harus >= 1`);

  // Kunci harus sudah cocok dengan solusi.
  for (let r = 0; r < lvl.rows; r++) {
    for (let c = 0; c < lvl.cols; c++) {
      const cell = lvl.cells[r][c];
      if (cell.locked) {
        assert.equal(cell.rot, 0, `Level ${id} ubin terkunci (${r},${c}) harus di rotasi solusi`);
      }
    }
  }

  // Selesaikan pakai findHint berulang sampai menang.
  let guard = 0;
  let solved = false;
  while (!solved && guard < 200) {
    const h = findHint(st);
    assert.ok(h, `Level ${id} harus selalu punya hint sebelum selesai`);
    const res = rotateTile(st, h.r, h.c);
    assert.ok(res.ok, `Hint pada level ${id} harus bisa diputar`);
    solved = res.eval.solved;
    guard++;
  }
  assert.ok(solved, `Level ${id} harus terselesaikan via hint`);
  assert.ok(guard <= lvl.par, `Level ${id} diselesaikan ${guard} klik <= par ${lvl.par}`);
  assert.ok(guard >= (lvl.rows >= 4 ? 5 : 3), `Level ${id} terlalu mudah (${guard} klik)`);

  // Uji reset.
  const resetEv = resetState(st, lvl);
  assert.equal(resetEv.solved, false, `Level ${id} setelah reset tidak boleh solved`);
  assert.equal(st.moves, 0);

  console.log(`  Lvl ${String(id).padStart(2, '0')} (${lvl.rows}×${lvl.cols}, target=${initEval.targetsTotal}, lock=${lvl.lockedCount}, par=${lvl.par}, hintMoves=${guard})`);
}

// Uji 1000 siklus random move -> undo -> cek state identik.
const testLvl = createLevel(10);
const undoState = createGameState(testLvl);
const snapshot = () => JSON.stringify(undoState.cells.map((row) => row.map((c) => c.rot))) + `:${undoState.moves}`;
for (let i = 0; i < 1000; i++) {
  const before = snapshot();
  const r = Math.floor(Math.random() * undoState.rows);
  const c = Math.floor(Math.random() * undoState.cols);
  const delta = i % 2 === 0 ? 1 : -1;
  const res = rotateTile(undoState, r, c, delta);
  if (res.ok) {
    assert.equal(res.delta, delta, 'Delta harus sesuai arah putar');
    assert.notEqual(snapshot(), before, 'Rotasi sukses harus mengubah state');
    const u = undoMove(undoState);
    assert.ok(u, 'Undo harus berhasil');
    assert.equal(u.delta, delta, 'Undo harus mengembalikan delta asli');
    assert.equal(snapshot(), before, 'Undo harus mengembalikan state persis sama');
  }
}

// Uji 50 seed generator acak (size 4, 5, 6) + daily level.
for (let i = 0; i < 50; i++) {
  const size = 4 + (i % 3);
  const lvl = generateLevel({ seed: 9000 + i * 37, size, targets: 2, lockedCount: 1, decoyRatio: 0.6, loopCount: 1 });
  const st = createGameState(lvl);
  assert.equal(evaluateBoard(st).solved, false, `Seed ${lvl.seed} tidak boleh langsung solved`);
  for (let r = 0; r < lvl.rows; r++) {
    for (let c = 0; c < lvl.cols; c++) {
      st.cells[r][c].rot = 0;
    }
  }
  assert.equal(evaluateBoard(st).solved, true, `Seed ${lvl.seed} wajib solved saat rotasi=0`);
}

const daily = createDailyLevel(new Date('2026-12-30T00:00:00Z'));
assert.equal(daily.rows, 5);
assert.equal(evaluateBoard(createGameState(daily)).solved, false);

// Scoring & bintang
assert.equal(computeStars(5, 5), 3);
assert.equal(computeStars(7, 5), 2);
assert.equal(computeStars(20, 5), 1);
const s1 = computeScore({ rows: 4, cols: 4, moves: 6, par: 6, elapsedSec: 10, hintsUsed: 0 });
const s2 = computeScore({ rows: 4, cols: 4, moves: 12, par: 6, elapsedSec: 40, hintsUsed: 2 });
assert.ok(s1.score > s2.score, 'Skor 3 bintang cepat tanpa hint harus lebih tinggi');

console.log('Semua tesis Jaringan lolos.');
