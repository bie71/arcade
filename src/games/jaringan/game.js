// Logika murni puzzle Jaringan (Sambung Jalur 3D).
// Tanpa DOM & tanpa Three.js — bisa diuji langsung dengan `node game.test.js`.

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

export const DIRS = [
  { bit: N, opp: S, dr: -1, dc: 0 },
  { bit: E, opp: W, dr: 0, dc: 1 },
  { bit: S, opp: N, dr: 1, dc: 0 },
  { bit: W, opp: E, dr: 0, dc: -1 },
];

export const TOTAL_LEVELS = 15;
export const HINTS_PER_LEVEL = 2;

export function rotateMask(mask, steps = 1) {
  const k = ((steps % 4) + 4) % 4;
  let m = mask & 0xf;
  for (let i = 0; i < k; i++) {
    // N(1)->E(2)->S(4)->W(8)->N(1)
    m = ((m << 1) & 0xf) | ((m >> 3) & 1);
  }
  return m;
}

export function tileKind(mask) {
  const m = mask & 0xf;
  const deg = ((m & 1) !== 0) + ((m & 2) !== 0) + ((m & 4) !== 0) + ((m & 8) !== 0);
  if (deg === 0) return 'empty';
  if (deg === 1) return 'cap';
  if (deg === 2) {
    if (m === (N | S) || m === (E | W)) return 'straight';
    return 'corner';
  }
  if (deg === 3) return 'tee';
  return 'cross';
}

// Berapa kali putar 90° searah jarum jam agar `currentMask` persis sama dengan `targetMask`.
// Mengembalikan 0..3, atau -1 bila bentuk ubin berbeda.
export function turnsToMatch(currentMask, targetMask) {
  const target = targetMask & 0xf;
  for (let t = 0; t < 4; t++) {
    if (rotateMask(currentMask, t) === target) return t;
  }
  return -1;
}

// RNG deterministik (Mulberry32) untuk generator level acak & harian.
export function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailySeed(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  return y * 10000 + m * 100 + d;
}

// Buat puzzle terjamin bisa diselesaikan via randomized spanning tree + loop pendek opsional.
export function generateLevel({
  seed,
  size,
  targets = 1,
  lockedCount = 0,
  decoyRatio = 0.25,
  loopCount = 0,
  title = '',
  subtitle = '',
  id = 0,
  source = null,
}) {
  const rng = createRng(seed);
  const rows = size;
  const cols = size;
  const mask = Array.from({ length: rows }, () => Array(cols).fill(0));
  const visited = Array.from({ length: rows }, () => Array(cols).fill(false));

  const src = source || {
    r: Math.floor(rng() * rows),
    c: 0,
  };
  if (source === null && size >= 5) {
    src.r = Math.floor(rows / 2);
    src.c = Math.floor(cols / 2);
  }

  // Randomized DFS spanning tree mulai dari sumber.
  const stack = [[src.r, src.c]];
  visited[src.r][src.c] = true;
  const dist = Array.from({ length: rows }, () => Array(cols).fill(0));

  while (stack.length) {
    const [r, c] = stack[stack.length - 1];
    const neighbors = [];
    for (const d of DIRS) {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc]) {
        neighbors.push({ nr, nc, d });
      }
    }
    if (!neighbors.length) {
      stack.pop();
      continue;
    }
    const pick = neighbors[Math.floor(rng() * neighbors.length)];
    mask[r][c] |= pick.d.bit;
    mask[pick.nr][pick.nc] |= pick.d.opp;
    visited[pick.nr][pick.nc] = true;
    dist[pick.nr][pick.nc] = dist[r][c] + 1;
    stack.push([pick.nr, pick.nc]);
  }

  // Opsional tambahkan beberapa edge ekstra agar tercipta persimpangan silang/loop menarik.
  for (let i = 0; i < loopCount; i++) {
    const r = Math.floor(rng() * rows);
    const c = Math.floor(rng() * cols);
    const d = DIRS[Math.floor(rng() * DIRS.length)];
    const nr = r + d.dr;
    const nc = c + d.dc;
    if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !(mask[r][c] & d.bit)) {
      mask[r][c] |= d.bit;
      mask[nr][nc] |= d.opp;
    }
  }

  // Pilih target di node terjauh dari sumber (maksimum jarak yang tersebar).
  const candidates = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === src.r && c === src.c) continue;
      candidates.push({ r, c, d: dist[r][c] });
    }
  }
  candidates.sort((a, b) => b.d - a.d || rng() - 0.5);

  const chosenTargets = [];
  for (const cand of candidates) {
    if (chosenTargets.length >= targets) break;
    // Jaga jarak antar target kalau memungkinkan.
    const tooClose = chosenTargets.some(
      (t) => Math.abs(t.r - cand.r) + Math.abs(t.c - cand.c) < (size >= 5 ? 3 : 2),
    );
    if (!tooClose) chosenTargets.push({ r: cand.r, c: cand.c });
  }
  for (const cand of candidates) {
    if (chosenTargets.length >= targets) break;
    if (!chosenTargets.some((t) => t.r === cand.r && t.c === cand.c)) {
      chosenTargets.push({ r: cand.r, c: cand.c });
    }
  }

  // Tandai mana tile yang termasuk jalur utama (wajib menghubungkan source -> semua target)
  // vs tile pengecoh (bisa dibiarkan sedikit diputar atau dikurangi agar papan tidak selalu penuh).
  const onPath = Array.from({ length: rows }, () => Array(cols).fill(false));
  const parent = new Map();
  const q = [[src.r, src.c]];
  const seen = new Set([`${src.r},${src.c}`]);
  while (q.length) {
    const [r, c] = q.shift();
    for (const d of DIRS) {
      if (!(mask[r][c] & d.bit)) continue;
      const nr = r + d.dr;
      const nc = c + d.dc;
      const key = `${nr},${nc}`;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && (mask[nr][nc] & d.opp) && !seen.has(key)) {
        seen.add(key);
        parent.set(key, `${r},${c}`);
        q.push([nr, nc]);
      }
    }
  }
  for (const t of chosenTargets) {
    let cur = `${t.r},${t.c}`;
    while (cur) {
      const [cr, cc] = cur.split(',').map(Number);
      onPath[cr][cc] = true;
      cur = parent.get(cur);
    }
  }

  // Buang sebagian tile non-jalur menjadi kosong untuk level awal agar board lega & terbaca.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (onPath[r][c]) continue;
      if (rng() > decoyRatio) {
        // Putus sambungan dari tetangga agar tidak meninggalkan ujung buntu di jalur utama jika decoy dihapus.
        for (const d of DIRS) {
          const nr = r + d.dr;
          const nc = c + d.dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !onPath[nr][nc]) {
            mask[nr][nc] &= ~d.opp;
          }
        }
        // Jangan potong edge dari tile jalur utama, cukup biarkan node ini kosong & bersihkan bitnya.
        mask[r][c] = 0;
        for (const d of DIRS) {
          const nr = r + d.dr;
          const nc = c + d.dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
            mask[nr][nc] &= ~d.opp;
          }
        }
      }
    }
  }

  // Pilih ubin terkunci di jalur (tidak termasuk source agar lebih menarik, atau boleh di persimpangan).
  const lockedSet = new Set();
  const lockPool = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = tileKind(mask[r][c]);
      if (!onPath[r][c] || k === 'cross' || k === 'empty') continue;
      const isSpecial =
        (r === src.r && c === src.c) || chosenTargets.some((t) => t.r === r && t.c === c);
      if (!isSpecial) lockPool.push({ r, c });
    }
  }
  for (let i = lockPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [lockPool[i], lockPool[j]] = [lockPool[j], lockPool[i]];
  }
  for (let i = 0; i < Math.min(lockedCount, lockPool.length); i++) {
    lockedSet.add(`${lockPool[i].r},${lockPool[i].c}`);
  }

  // Acak rotasi awal: mayoritas ubin jalur terputar 1..2 (sesekali 3) klik agar snappy,
  // dan tile terkunci tetap tepat di rotasi solusi.
  const solution = mask.map((row) => [...row]);
  const initialRot = Array.from({ length: rows }, () => Array(cols).fill(0));
  const targetKeys = new Set(chosenTargets.map((t) => `${t.r},${t.c}`));

  const rotatablePath = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const m = solution[r][c];
      const key = `${r},${c}`;
      if (m === 0 || tileKind(m) === 'cross' || lockedSet.has(key)) continue;
      if (onPath[r][c]) rotatablePath.push({ r, c });

      // Putar agar rata-rata 1-2 klik searah jarum jam per ubin (lebih gesit dimainkan).
      const isImportant = onPath[r][c];
      if (isImportant) {
        const roll = rng();
        if (tileKind(m) === 'straight') {
          initialRot[r][c] = 1; // lurus cuma butuh 1 putar
        } else {
          initialRot[r][c] = roll < 0.4 ? 3 : roll < 0.8 ? 2 : 1;
          // Catatan: rot=3 berarti butuh 1 putaran CW untuk kembali ke 0 (solusi).
        }
      } else {
        initialRot[r][c] = Math.floor(rng() * 4);
      }
    }
  }

  // Pastikan level tidak langsung selesai saat awal (untuk berjaga-jaga karena simetri garis lurus / cabang).
  const cells = buildCells(solution, initialRot, src, targetKeys, lockedSet);
  let state = { rows, cols, cells, moves: 0, hintsUsed: 0 };
  let evalRes = evaluateBoard(state);
  if (evalRes.solved && rotatablePath.length > 0) {
    // Paksa putar 1 ubin jalur yang tidak simetris 180°.
    const pick = rotatablePath.find(
      (p) => rotateMask(solution[p.r][p.c], 1) !== solution[p.r][p.c],
    ) || rotatablePath[0];
    initialRot[pick.r][pick.c] = (initialRot[pick.r][pick.c] + 1) % 4;
    state.cells[pick.r][pick.c].rot = initialRot[pick.r][pick.c];
    evalRes = evaluateBoard(state);
  }
  // Kalau masih saja selesai (mis. karena loop cadangan), putar 1 lagi di jalur target.
  if (evalRes.solved) {
    for (const p of rotatablePath) {
      for (let t = 1; t <= 3; t++) {
        state.cells[p.r][p.c].rot = t;
        if (!evaluateBoard(state).solved) {
          initialRot[p.r][p.c] = t;
          break;
        }
      }
      if (!evaluateBoard(state).solved) break;
    }
  }

  const finalCells = buildCells(solution, initialRot, src, targetKeys, lockedSet);
  // Hitung par sebagai jumlah putaran searah jarum jam minimum menuju solusi pada ubin jalur utama.
  let par = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!onPath[r][c]) continue;
      const cell = finalCells[r][c];
      if (cell.locked) continue;
      const curMask = rotateMask(cell.solutionMask, cell.rot);
      const t = turnsToMatch(curMask, cell.solutionMask);
      if (t > 0) par += t;
    }
  }
  par = Math.max(1, par);

  return {
    id,
    seed,
    rows,
    cols,
    title: title || `Sektor ${id || seed}`,
    subtitle: subtitle || `${size}×${size} · ${targets} inti`,
    source: src,
    targets: chosenTargets,
    lockedCount: lockedSet.size,
    par,
    cells: finalCells,
    initialRot,
    onPath,
  };
}

function buildCells(solution, initialRot, src, targetKeys, lockedSet) {
  return solution.map((row, r) =>
    row.map((solutionMask, c) => {
      const key = `${r},${c}`;
      return {
        r,
        c,
        solutionMask,
        rot: initialRot[r][c],
        isSource: r === src.r && c === src.c,
        isTarget: targetKeys.has(key),
        locked: lockedSet.has(key),
        kind: tileKind(solutionMask),
      };
    }),
  );
}

// Daftar 15 level terkurasi dengan progresi kesulitan bertahap.
// Semua dibangun lewat seed deterministik yang sudah teruji di `game.test.js`.
const LEVEL_SPECS = [
  { id: 1, seed: 1011, size: 3, targets: 1, lockedCount: 0, decoyRatio: 0.0, loopCount: 0, title: 'Sinyal Pertama', subtitle: 'Putar ubin sampai arus cyan menyala' },
  { id: 2, seed: 1027, size: 3, targets: 1, lockedCount: 0, decoyRatio: 0.25, loopCount: 0, title: 'Tikungan Tajam', subtitle: 'Abaikan cabang yang buntu' },
  { id: 3, seed: 1043, size: 3, targets: 2, lockedCount: 0, decoyRatio: 0.4, loopCount: 0, title: 'Dua Cabang', subtitle: 'Nyalakan kedua inti sekaligus' },
  { id: 4, seed: 2019, size: 4, targets: 1, lockedCount: 1, decoyRatio: 0.3, loopCount: 0, title: 'Jangkar Emas', subtitle: 'Ubin baut emas terkunci sebagai patokan' },
  { id: 5, seed: 2053, size: 4, targets: 2, lockedCount: 1, decoyRatio: 0.45, loopCount: 0, title: 'Arus Kembar', subtitle: 'Gunakan simpul T untuk membagi daya' },
  { id: 6, seed: 2089, size: 4, targets: 2, lockedCount: 1, decoyRatio: 0.65, loopCount: 1, title: 'Simpang Ragu', subtitle: 'Waspadai jalur pengecoh' },
  { id: 7, seed: 3013, size: 4, targets: 3, lockedCount: 2, decoyRatio: 0.7, loopCount: 1, title: 'Segitiga Daya', subtitle: 'Tiga tujuan dalam satu papan 4×4' },
  { id: 8, seed: 4007, size: 5, targets: 2, lockedCount: 1, decoyRatio: 0.45, loopCount: 0, title: 'Reaktor Tengah', subtitle: 'Arus memancar dari jantung papan' },
  { id: 9, seed: 4051, size: 5, targets: 2, lockedCount: 2, decoyRatio: 0.65, loopCount: 1, title: 'Sirkuit Ganda', subtitle: 'Rencanakan putaran dari jangkar emas' },
  { id: 10, seed: 4099, size: 5, targets: 3, lockedCount: 2, decoyRatio: 0.75, loopCount: 1, title: 'Jala Neon', subtitle: 'Tiga inti, cabang mulai padat' },
  { id: 11, seed: 4177, size: 5, targets: 3, lockedCount: 3, decoyRatio: 0.85, loopCount: 2, title: 'Labirin Arus', subtitle: 'Cari jalur terpendek untuk bintang 3' },
  { id: 12, seed: 5021, size: 6, targets: 2, lockedCount: 2, decoyRatio: 0.55, loopCount: 1, title: 'Matriks Luas', subtitle: 'Papan 6×6 pertama' },
  { id: 13, seed: 5087, size: 6, targets: 3, lockedCount: 3, decoyRatio: 0.7, loopCount: 1, title: 'Tiga Menara', subtitle: 'Tiga kutub energi di sudut berjauhan' },
  { id: 14, seed: 5149, size: 6, targets: 3, lockedCount: 3, decoyRatio: 0.85, loopCount: 2, title: 'Inti Gelap', subtitle: 'Banyak jalur semu — fokus ke sumber' },
  { id: 15, seed: 5233, size: 6, targets: 4, lockedCount: 4, decoyRatio: 0.9, loopCount: 2, title: 'Jaringan Penuh', subtitle: 'Empat inti, ujian akhir' },
];

export function createLevel(levelId) {
  const spec = LEVEL_SPECS.find((s) => s.id === levelId) || LEVEL_SPECS[0];
  return generateLevel(spec);
}

export function listLevelSpecs() {
  return LEVEL_SPECS.map(({ id, size, targets, lockedCount, title, subtitle }) => ({
    id,
    size,
    targets,
    lockedCount,
    title,
    subtitle,
  }));
}

export function createDailyLevel(date = new Date()) {
  const seed = dailySeed(date);
  return generateLevel({
    id: 0,
    seed,
    size: 5,
    targets: 3,
    lockedCount: 2,
    decoyRatio: 0.75,
    loopCount: 1,
    title: 'Tantangan Harian',
    subtitle: `Papan acak 5×5 · ${seed}`,
  });
}

// Buat state permainan yang bisa di-clone untuk undo.
export function createGameState(level) {
  return {
    levelId: level.id,
    seed: level.seed,
    rows: level.rows,
    cols: level.cols,
    par: level.par,
    cells: level.cells.map((row) => row.map((c) => ({ ...c }))),
    moves: 0,
    hintsUsed: 0,
    history: [],
    hintCell: null,
    onPath: level.onPath.map((row) => [...row]),
  };
}

export function currentMask(cell) {
  return rotateMask(cell.solutionMask, cell.rot);
}

// Evaluasi BFS propagasi energi dari sel sumber.
export function evaluateBoard(state) {
  const { rows, cols, cells } = state;
  const powered = Array.from({ length: rows }, () => Array(cols).fill(false));
  const dist = Array.from({ length: rows }, () => Array(cols).fill(-1));
  const queue = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cells[r][c].isSource) {
        powered[r][c] = true;
        dist[r][c] = 0;
        queue.push([r, c]);
      }
    }
  }

  let head = 0;
  let poweredCount = queue.length;
  let maxDist = 0;

  while (head < queue.length) {
    const [r, c] = queue[head++];
    const m = currentMask(cells[r][c]);
    for (const d of DIRS) {
      if (!(m & d.bit)) continue;
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (powered[nr][nc]) continue;
      const nm = currentMask(cells[nr][nc]);
      if (nm & d.opp) {
        powered[nr][nc] = true;
        dist[nr][nc] = dist[r][c] + 1;
        if (dist[nr][nc] > maxDist) maxDist = dist[nr][nc];
        poweredCount++;
        queue.push([nr, nc]);
      }
    }
  }

  let targetsTotal = 0;
  let targetsPowered = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cells[r][c].isTarget) {
        targetsTotal++;
        if (powered[r][c]) targetsPowered++;
      }
    }
  }

  return {
    powered,
    dist,
    poweredCount,
    maxDist,
    targetsTotal,
    targetsPowered,
    solved: targetsTotal > 0 && targetsPowered === targetsTotal,
  };
}

// Putar satu ubin 90° searah jarum jam (delta = +1) atau berlawanan (delta = -1).
// Mengembalikan event perubahan untuk animasi view & audio.
export function rotateTile(state, r, c, delta = 1) {
  if (r < 0 || r >= state.rows || c < 0 || c >= state.cols) {
    return { ok: false, reason: 'bounds' };
  }
  const cell = state.cells[r][c];
  if (cell.locked || cell.kind === 'empty') {
    return { ok: false, reason: cell.locked ? 'locked' : 'empty' };
  }
  if (cell.kind === 'cross') {
    return { ok: false, reason: 'symmetric' };
  }

  const step = delta < 0 ? -1 : 1;
  const prevEval = evaluateBoard(state);
  state.history.push({
    rot: cell.rot,
    r,
    c,
    delta: step,
    moves: state.moves,
    hintCell: state.hintCell ? { ...state.hintCell } : null,
  });

  const fromRot = cell.rot;
  cell.rot = (cell.rot + step + 4) % 4;
  state.moves += 1;

  if (state.hintCell && state.hintCell.r === r && state.hintCell.c === c) {
    if (turnsToMatch(currentMask(cell), cell.solutionMask) === 0) {
      state.hintCell = null;
    }
  }

  const nextEval = evaluateBoard(state);
  return {
    ok: true,
    r,
    c,
    delta: step,
    fromRot,
    toRot: cell.rot,
    prevPowered: prevEval.poweredCount,
    nextPowered: nextEval.poweredCount,
    prevTargets: prevEval.targetsPowered,
    nextTargets: nextEval.targetsPowered,
    eval: nextEval,
  };
}

export function undoMove(state) {
  const snap = state.history.pop();
  if (!snap) return null;
  state.cells[snap.r][snap.c].rot = snap.rot;
  state.moves = snap.moves;
  state.hintCell = snap.hintCell;
  return {
    r: snap.r,
    c: snap.c,
    delta: snap.delta ?? 1,
    toRot: snap.rot,
    eval: evaluateBoard(state),
  };
}

export function resetState(state, level) {
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      state.cells[r][c].rot = level.initialRot[r][c];
    }
  }
  state.moves = 0;
  state.history = [];
  state.hintCell = null;
  return evaluateBoard(state);
}

// Cari satu ubin jalur yang paling dekat dari sumber & belum sesuai rotasi solusi.
export function findHint(state) {
  const ev = evaluateBoard(state);
  const unaligned = [];
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const cell = state.cells[r][c];
      if (!state.onPath[r][c] || cell.locked || cell.kind === 'cross' || cell.kind === 'empty') {
        continue;
      }
      const turns = turnsToMatch(currentMask(cell), cell.solutionMask);
      if (turns > 0) {
        // Prioritaskan ubin yang sudah dialiri arus atau menempel ke sumber.
        const priority = ev.powered[r][c] ? 0 : cell.isSource ? 0 : 1;
        unaligned.push({ r, c, turns, priority, dist: r + c });
      }
    }
  }
  if (!unaligned.length) return null;
  unaligned.sort((a, b) => a.priority - b.priority || a.dist - b.dist);
  return unaligned[0];
}

export function computeStars(moves, par) {
  if (moves <= par) return 3;
  if (moves <= Math.ceil(par * 1.45) + 1) return 2;
  return 1;
}

export function computeScore({ rows, cols, moves, par, elapsedSec, hintsUsed }) {
  const stars = computeStars(moves, par);
  const base = rows * cols * 20;
  const starBonus = stars === 3 ? 350 : stars === 2 ? 200 : 100;
  const speedBonus = Math.max(0, Math.round(120 - elapsedSec * 1.5));
  const hintPenalty = hintsUsed * 50;
  return {
    stars,
    score: Math.max(50, base + starBonus + speedBonus - hintPenalty),
  };
}
