// ============================================================
// Logika inti Ular Tangga — murni, tanpa DOM, supaya bisa dites pakai node.
// Papan 10x10, kotak 1..100, jalur boustrophedon (belok tiap baris).
// ============================================================

export const SIZE = 10;

// Pemain: 0 = manusia, 1-3 = bot. Satu pion per pemain (posisi = kotak 0..100; 0 = belum mulai).
export const PLAYERS = [
  { name: 'Kamu', color: '#c8543e', isBot: false },
  { name: 'Bot Hijau', color: '#6fa050', isBot: true },
  { name: 'Bot Kuning', color: '#e8c25e', isBot: true },
  { name: 'Bot Biru', color: '#5a86b0', isBot: true },
];

// Tangga: dari kotak rendah naik ke kotak tinggi.
export const LADDERS = new Map([
  [4, 25],
  [13, 46],
  [33, 49],
  [42, 63],
  [50, 69],
  [62, 81],
  [74, 92],
]);

// Ular: dari kotak tinggi turun ke kotak rendah.
export const SNAKES = new Map([
  [27, 5],
  [40, 3],
  [43, 18],
  [54, 31],
  [66, 45],
  [76, 58],
  [89, 53],
  [99, 41],
]);

export function rollDice() {
  return 1 + Math.floor(Math.random() * 6);
}

// Posisi akhir setelah mendarat di `square` (ikut tangga/ular sekali).
export function landOn(square) {
  let pos = square;
  if (LADDERS.has(pos)) pos = LADDERS.get(pos);
  else if (SNAKES.has(pos)) pos = SNAKES.get(pos);
  return pos;
}

// Jalankan giliran untuk pemain `pi` dengan dadu `dice`.
// return { pos, events: ['move'|'ladder'|'snake'|'win'], extra }
export function takeTurn(state, pi, dice) {
  const from = state.pos[pi];
  let to = from + dice;

  // Aturan klasik: lemparan melewati 100 tidak sah, tetap di tempat.
  if (to > 100) {
    return { pos: from, events: ['blocked'], extra: false };
  }

  const events = ['move'];
  let pos = to;
  if (LADDERS.has(to)) {
    pos = LADDERS.get(to);
    events.push('ladder');
  } else if (SNAKES.has(to)) {
    pos = SNAKES.get(to);
    events.push('snake');
  }

  state.pos[pi] = pos;

  if (pos === 100) {
    state.winner = pi;
    events.push('win');
    return { pos, events, extra: false };
  }

  // Dadu 6 → main lagi (tapi tidak untuk pemenang).
  const extra = dice === 6;
  return { pos, events, extra };
}

export function nextTurn(state, extra, count = 4) {
  if (extra) return; // main lagi
  state.turn = (state.turn + 1) % count;
}

// ============================================================
// Bot: dadu 6 = main lagi; preferensi netral (ular tangga murni keberuntungan).
// Bot hanya "melempar" — tidak ada pilihan pion.
// ============================================================
export function botRoll() {
  return rollDice();
}
