// ============================================================
// Logika inti Ular Tangga V2 — murni, tanpa DOM, supaya bisa dites pakai node.
// Papan 10x10, kotak 1..100, jalur boustrophedon (belok tiap baris).
// V2: portal (pindah ke kotak pasangan), trampolin (+3), jebakan (-3),
// bintang (dapat power-up), power-up dipakai sebelum lempar dadu.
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

// Portal: mendarat di sini → langsung pindah ke kotak pasangan (dua arah).
export const PORTALS = new Map([
  [15, 85],
  [85, 15],
  [52, 32],
  [32, 52],
  [88, 12],
  [12, 88],
  [38, 68],
  [68, 38],
]);

// Trampolin: mendarat di sini → maju 3 langkah.
export const TRAMPOLINES = new Set([22, 47, 71, 93]);

// Jebakan: mendarat di sini → mundur 3 langkah.
export const TRAPS = new Set([9, 34, 58, 82]);

// Bintang: mendarat di sini → dapat 1 power-up random.
export const STARS = new Set([6, 29, 55, 77, 96]);

export const POWERUPS = ['shield', 'double', 'swap', 'reroll'];
export const POWERUP_LABEL = {
  shield: 'Shield',
  double: 'Double',
  swap: 'Swap',
  reroll: 'Re-roll',
};

export function rollDice() {
  return 1 + Math.floor(Math.random() * 6);
}

// Power-up random untuk bintang.
export function randomPowerUp() {
  return POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
}

// Posisi akhir setelah mendarat di `square` (ikut tangga/ular/portal/trampolin/jebakan sekali).
export function landOn(square) {
  let pos = square;
  if (LADDERS.has(pos)) return LADDERS.get(pos);
  if (SNAKES.has(pos)) return SNAKES.get(pos);
  if (PORTALS.has(pos)) return PORTALS.get(pos);
  if (TRAMPOLINES.has(pos)) return pos + 3;
  if (TRAPS.has(pos)) return pos - 3;
  return pos;
}

// Jenis kotak spesial (untuk log & efek): 'ladder'|'snake'|'portal'|'trampoline'|'trap'|null
export function squareKind(square) {
  if (LADDERS.has(square)) return 'ladder';
  if (SNAKES.has(square)) return 'snake';
  if (PORTALS.has(square)) return 'portal';
  if (TRAMPOLINES.has(square)) return 'trampoline';
  if (TRAPS.has(square)) return 'trap';
  if (STARS.has(square)) return 'star';
  return null;
}

// Jalankan giliran untuk pemain `pi` dengan dadu `dice`.
// powerUp: null atau salah satu POWERUPS — dipakai SEBELUM lempar dadu.
// return { pos, landedAt, blockedHazard, events: ['move'|...], extra, gainedPowerUp }
export function takeTurn(state, pi, dice, powerUp = null) {
  const from = state.pos[pi];
  const events = [];
  let extra = false;
  let blockedHazard = null;

  // Shield: kebal efek NEGATIF kotak spesial (ular, jebakan, portal turun).
  // Tangga, trampolin, dan portal naik tetap berfungsi!
  let shielded = false;
  if (powerUp === 'shield' && state.powerUps[pi]) {
    state.powerUps[pi] = null;
    shielded = true;
    events.push('shield');
  }

  // Re-roll: lempar dua kali, ambil yang lebih besar.
  let roll = dice;
  if (powerUp === 'reroll' && state.powerUps[pi]) {
    state.powerUps[pi] = null;
    const second = rollDice();
    roll = Math.max(dice, second);
    events.push('reroll');
  }

  // Double: langkah = dadu x2.
  if (powerUp === 'double' && state.powerUps[pi]) {
    state.powerUps[pi] = null;
    roll = dice * 2;
    events.push('double');
  }

  // Swap: tukar posisi dengan pemain yang paling jauh di depan (bukan diri sendiri).
  if (powerUp === 'swap' && state.powerUps[pi]) {
    state.powerUps[pi] = null;
    let far = -1;
    let farPos = -1;
    for (let i = 0; i < state.pos.length; i++) {
      if (i === pi) continue;
      if (state.pos[i] > farPos) {
        farPos = state.pos[i];
        far = i;
      }
    }
    if (far >= 0 && farPos > from) {
      state.pos[pi] = farPos;
      state.pos[far] = from;
      events.push('swap');
      return { pos: farPos, landedAt: farPos, blockedHazard: null, events, extra: false, gainedPowerUp: null };
    }
    // Tidak ada lawan di depan → swap hangus, jalan normal.
    events.push('swap-fizzled');
  }

  let to = from + roll;

  // Aturan klasik: lemparan melewati 100 → mantul mundur.
  if (to > 100) {
    to = 200 - to; // 101 → 99, 105 → 95, dst.
    events.push('bounce');
  }

  events.push('move');
  const landedAt = to;
  let pos = to;

  // Kotak spesial: efek positif selalu jalan; efek negatif ditahan Shield.
  if (LADDERS.has(pos)) {
    pos = LADDERS.get(pos);
    events.push('ladder');
  } else if (TRAMPOLINES.has(pos)) {
    pos = Math.min(100, pos + 3);
    events.push('trampoline');
  } else if (PORTALS.has(pos)) {
    const dest = PORTALS.get(pos);
    if (dest < pos && shielded) {
      blockedHazard = 'portal';
    } else {
      pos = dest;
      events.push('portal');
    }
  } else if (SNAKES.has(pos)) {
    if (shielded) blockedHazard = 'snake';
    else {
      pos = SNAKES.get(pos);
      events.push('snake');
    }
  } else if (TRAPS.has(pos)) {
    if (shielded) blockedHazard = 'trap';
    else {
      pos = Math.max(1, pos - 3);
      events.push('trap');
    }
  }

  state.pos[pi] = pos;

  let gainedPowerUp = null;
  if (STARS.has(pos) && !state.powerUps[pi]) {
    gainedPowerUp = randomPowerUp();
    state.powerUps[pi] = gainedPowerUp;
    events.push('powerup');
  }

  if (pos === 100) {
    state.winner = pi;
    events.push('win');
    return { pos, landedAt, blockedHazard, events, extra: false, gainedPowerUp };
  }

  // Dadu asli 6 → main lagi (tidak terganggu oleh power-up Double).
  extra = dice === 6;
  return { pos, landedAt, blockedHazard, events, extra, gainedPowerUp };
}

export function nextTurn(state, extra, count = 4) {
  if (extra) return; // main lagi
  state.turn = (state.turn + 1) % count;
}

// ============================================================
// Bot: pakai power-up secara cerdas:
// - shield: aktifkan kalau ada bahaya (ular/jebakan/portal turun) dalam 1..6 kotak ke depan.
// - double: pakai kalau jarak ke 100 pas bisa menang (pos + 2*dadu == 100).
// - swap: pakai kalau lawan jauh di depan (>= kotak 70).
// - reroll: pakai kalau dadu kecil (<= 2).
// ============================================================
export function botPowerUp(state, pi, dice) {
  const pu = state.powerUps[pi];
  if (!pu) return null;
  const from = state.pos[pi];
  if (pu === 'double' && from + dice * 2 === 100) return pu;
  if (pu === 'shield') {
    for (let step = 1; step <= 6; step++) {
      const sq = from + step;
      if (sq > 100) break;
      if (SNAKES.has(sq) || TRAPS.has(sq) || (PORTALS.has(sq) && PORTALS.get(sq) < sq)) {
        return pu;
      }
    }
    return null;
  }
  if (pu === 'swap' && Math.max(...state.pos.filter((_, i) => i !== pi)) >= 70) return pu;
  if (pu === 'reroll' && dice <= 2) return pu;
  return null;
}
