// ============================================================
// Logika inti Ludo — murni, tanpa DOM, supaya bisa dites pakai node.
// Kordinat papan: [baris, kolom] 0-14, papan klasik 15x15.
// ============================================================

export const COLORS = ['red', 'green', 'yellow', 'blue'];
export const COLOR_LABEL = { red: 'Merah', green: 'Hijau', yellow: 'Kuning', blue: 'Biru' };

// 52 sel lintasan utama, searah jarum jam, mulai dari start merah (6,1).
export const RING = [
  // baris 6, kolom 1-5 (lengan kiri bawah, arah kanan)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // kolom 6, baris 5-0 (naik ke atas)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // puncak
  [0, 7], [0, 8],
  // kolom 8, baris 1-5 (turun)
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // baris 6, kolom 9-14 (lengan kanan atas, arah kanan)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // tepi kanan
  [7, 14], [8, 14],
  // baris 8, kolom 13-9 (lengan kanan bawah, arah kiri)
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // kolom 8, baris 9-14 (turun ke bawah)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // dasar
  [14, 7], [14, 6],
  // kolom 6, baris 13-9 (naik)
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // baris 8, kolom 5-0 (lengan kiri bawah, arah kiri)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // tepi kiri, kembali ke start
  [7, 0], [6, 0],
];

// Sel start tiap warna (indeks di RING) — start harus nempel basis warnanya.
// Urutan ring searah jarum jam: green→yellow→blue→red (0, 13, 26, 39).
export const START_INDEX = { green: 0, yellow: 13, blue: 26, red: 39 };

// Sel aman: 4 sel start + 4 sel berbintang (start + 8).
export const SAFE_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// Sel ring tempat pion belok masuk home stretch (start + 50).
export const HOME_ENTRY = { red: 50, green: 11, yellow: 24, blue: 37 };

// 5 sel home stretch tiap warna (dari dekat tepi ke tengah).
// Arah masuk home harus nyambung sama pintu keluar (home entry) tiap warna:
// green keluar di [7,0] (kiri) → home kiri; yellow [0,7] (atas) → home atas;
// blue [7,14] (kanan) → home kanan; red [14,7] (bawah) → home bawah.
export const HOME_COL = {
  green: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  yellow: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  blue: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  red: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

// 4 slot nest di tiap basis sudut.
export const NEST_SLOTS = {
  red: [[10, 1], [10, 4], [13, 1], [13, 4]],
  green: [[1, 1], [1, 4], [4, 1], [4, 4]],
  yellow: [[1, 10], [1, 13], [4, 10], [4, 13]],
  blue: [[10, 10], [10, 13], [13, 10], [13, 13]],
};

export const HOME_POS = [7, 7]; // tengah papan

// pathIndex: -1 = nest, 0-49 = ring, 50-54 = home stretch, 55 = home (tengah).
export function cellOf(color, pathIndex) {
  if (pathIndex === -1) return null;
  if (pathIndex <= 49) return RING[(START_INDEX[color] + pathIndex) % 52];
  if (pathIndex <= 54) return HOME_COL[color][pathIndex - 50];
  return HOME_POS;
}

// Indeks ring absolut (untuk cek capture & sel aman), atau -1 kalau bukan di ring.
export function ringIndexOf(color, pathIndex) {
  if (pathIndex < 0 || pathIndex > 49) return -1;
  return (START_INDEX[color] + pathIndex) % 52;
}

// seats: array { name, isBot, color? } sepanjang 1-4. Warna ikut seat asli
// (indeks seat = warna di COLORS) supaya seat yang di-off-kan tidak menggeser
// warna pemain lain; fallback urutan COLORS kalau color tidak disediakan.
export function createGame(seats) {
  return {
    players: seats.map((seat, i) => ({
      color: seat.color || COLORS[i],
      name: seat.name,
      isBot: !!seat.isBot,
      pawns: [-1, -1, -1, -1],
      captures: 0,
    })),
    turn: 0,
    dice: null,
    winner: null,
  };
}

export function rollDice() {
  return 1 + Math.floor(Math.random() * 6);
}

// Pion yang boleh jalan dengan dadu saat ini.
export function legalPawns(state) {
  const player = state.players[state.turn];
  const out = [];
  for (let i = 0; i < 4; i++) {
    const pos = player.pawns[i];
    if (pos === -1) {
      if (state.dice === 6) out.push(i); // keluar nest hanya dengan 6
    } else if (pos < 55 && pos + state.dice <= 55) {
      out.push(i); // home harus exact
    }
  }
  return out;
}

// Jalankan langkah (asumsi pawn sah menurut legalPawns). Mengubah state, balikkan
// { events, extraRoll } — extraRoll untuk 6, capture, atau pion sampai home.
export function movePawn(state, pawn) {
  const player = state.players[state.turn];
  const from = player.pawns[pawn];
  const dice = state.dice;
  const events = [];
  let extraRoll = false;

  if (from === -1) {
    player.pawns[pawn] = 0;
    events.push({ type: 'out', player: state.turn, pawn });
  } else {
    const to = from + dice;
    player.pawns[pawn] = to;
    events.push({ type: 'move', player: state.turn, pawn, from, to });

    if (to === 55) {
      events.push({ type: 'home', player: state.turn, pawn });
      extraRoll = true;
    } else if (to <= 49) {
      const cell = ringIndexOf(player.color, to);
      if (!SAFE_CELLS.has(cell)) {
        for (let pi = 0; pi < state.players.length; pi++) {
          if (pi === state.turn) continue;
          const opp = state.players[pi];
          for (let k = 0; k < 4; k++) {
            if (ringIndexOf(opp.color, opp.pawns[k]) === cell) {
              opp.pawns[k] = -1;
              player.captures += 1;
              events.push({ type: 'capture', player: pi, pawn: k, by: state.turn });
              extraRoll = true;
            }
          }
        }
      }
    }
  }

  if (dice === 6) extraRoll = true;

  if (player.pawns.every((p) => p === 55)) {
    state.winner = state.turn;
  } else if (!extraRoll) {
    nextTurn(state);
  }

  return { events, extraRoll };
}

export function nextTurn(state) {
  state.turn = (state.turn + 1) % state.players.length;
}

// ============================================================
// Bot: heuristik sederhana — prioritas capture, keluar nest, pion aman.
// ============================================================
export function botChoose(state) {
  const moves = legalPawns(state);
  if (moves.length === 0) return -1;

  const player = state.players[state.turn];
  const dice = state.dice;
  let best = moves[0];
  let bestScore = -Infinity;

  for (const pawn of moves) {
    const from = player.pawns[pawn];
    const to = from === -1 ? 0 : from + dice;
    let score = 0;

    if (from === -1) score += 40; // keluar nest
    if (to === 55) score += 60; // sampai home
    else if (to >= 50) score += 30; // masuk home stretch

    if (to <= 49) {
      const cell = ringIndexOf(player.color, to);
      for (let pi = 0; pi < state.players.length; pi++) {
        if (pi === state.turn) continue;
        const opp = state.players[pi];
        for (const op of opp.pawns) {
          if (op < 0 || op > 49) continue;
          if (ringIndexOf(opp.color, op) === cell) {
            score += 100; // capture
            if (!SAFE_CELLS.has(cell)) score += 10; // bonus korban tidak di sel aman
          } else if (!SAFE_CELLS.has(cell)) {
            const gap = (ringIndexOf(opp.color, op) - cell + 52) % 52;
            if (gap >= 1 && gap <= 6) score -= 25; // ada lawan di belakang, rawan
          }
        }
      }
      if (SAFE_CELLS.has(cell)) score += 15; // mendarat di sel aman
    }

    score += to * 0.1; // dorongan maju pelan sebagai tie-break
    if (score > bestScore) {
      bestScore = score;
      best = pawn;
    }
  }
  return best;
}
