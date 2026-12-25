// ============================================================
// Ludo — papan klasik 2-4 pemain.
// Aturan: keluar nest dengan 6, capture, sel aman, home stretch,
// dan dadu harus pas untuk masuk home.
// ============================================================
import { getHighScore, saveHighScore } from '../../shared/storage.js';
import { createAudio } from '../../shared/audio.js';
import {
  COLORS,
  COLOR_LABEL,
  RING,
  SAFE_CELLS,
  START_INDEX,
  NEST_SLOTS,
  HOME_COL,
  createGame,
  rollDice,
  legalPawns,
  movePawn,
  botChoose,
  cellOf,
} from './game.js';

// ============================================================
// Elemen DOM
// ============================================================
const boardEl = document.getElementById('board');
const playersEl = document.getElementById('players');
const logEl = document.getElementById('log');
const diceBtn = document.getElementById('btn-dice');
const diceFace = document.getElementById('dice-face');
const diceHint = document.getElementById('dice-hint');
const turnDot = document.getElementById('turn-dot');
const turnName = document.getElementById('turn-name');
const introEl = document.getElementById('intro');
const setupEl = document.getElementById('setup');
const overEl = document.getElementById('over');
const seatList = document.getElementById('seat-list');
const overTitle = document.getElementById('over-title');
const overDetail = document.getElementById('over-detail');
const btnSound = document.getElementById('btn-sound');
const soundLabel = document.getElementById('sound-label');
const btnPlay = document.getElementById('btn-play');
const btnBack = document.getElementById('btn-back');
const btnAgain = document.getElementById('btn-again');
const btnRestart = document.getElementById('btn-restart');

// Pips dadu: titik-titik untuk angka 1-6.
const DICE_PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// ============================================================
// State UI
// ============================================================
const audio = createAudio();
let muted = false;

// Bungkus audio supaya bisa dibisukan lewat tombol Suara.
const sfx = new Proxy(audio, {
  get(target, prop) {
    const fn = target[prop];
    return typeof fn === 'function' && !muted ? fn.bind(target) : () => {};
  },
});
let mode = null; // 'bot' | 'pass' | 'mix'
let seats = []; // { name, isBot } per baris seat
let state = null;
let phase = 'intro'; // intro | roll | pick | anim | over
let pendingExtra = false; // giliran sama karena dadu 6 / capture / home
let botTimer = 0;
let botRethrow = false;

// ============================================================
// Papan: render sekali, pion dipindah lewat absolute position
// ============================================================
const cellEls = []; // key "r,c" -> elemen sel
const pawnEls = []; // [playerIdx][pawnIdx] -> elemen pion

function key(r, c) {
  return `${r},${c}`;
}

function buildBoard() {
  const frag = document.createDocumentFragment();

  const isBase = (r, c) =>
    (r <= 5 && c <= 5) || (r <= 5 && c >= 9) || (r >= 9 && c <= 5) || (r >= 9 && c >= 9);
  const baseColor = (r, c) => {
    if (r <= 5 && c <= 5) return 'green';
    if (r <= 5 && c >= 9) return 'yellow';
    if (r >= 9 && c <= 5) return 'red';
    return 'blue';
  };

  const cellColor = new Map();
  for (const color of COLORS) {
    const si = START_INDEX[color];
    cellColor.set(RING[si].join(), color);
    for (const [r, c] of HOME_COL[color]) cellColor.set(`${r},${c}`, color);
  }

  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      const el = document.createElement('div');
      el.className = 'ld-cell';
      el.dataset.key = key(r, c);

      if (isBase(r, c)) {
        const color = baseColor(r, c);
        el.classList.add('ld-base', `ld-base--${color}`);
        const nest = document.createElement('div');
        nest.className = 'ld-nest';
        el.appendChild(nest);
      } else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
        el.classList.add('ld-home-center');
      } else {
        const k = key(r, c);
        const color = cellColor.get(k);
        if (color) {
          el.classList.add(`ld-cell--${color}`);
          if (color === 'red' && r === 7) el.classList.add(`ld-cell--home-red`);
          if (color === 'green' && c === 7) el.classList.add(`ld-cell--home-green`);
          if (color === 'yellow' && r === 7) el.classList.add(`ld-cell--home-yellow`);
          if (color === 'blue' && c === 7) el.classList.add(`ld-cell--home-blue`);
        } else {
          el.classList.add('ld-cell--path');
        }
        const ringIdx = RING.findIndex((cell) => cell.join() === k);
        if (ringIdx >= 0 && SAFE_CELLS.has(ringIdx)) el.classList.add('ld-cell--safe');
      }

      cellEls.push(el);
      frag.appendChild(el);
    }
  }
  boardEl.appendChild(frag);
}


// Posisi pion di papan dalam persen. Nest pakai slot tetap milik pion.
function placePawn(el, color, pathIndex, pawnIdx) {
  const [r, c] = pathIndex === -1 ? NEST_SLOTS[color][pawnIdx] : cellOf(color, pathIndex);
  el.style.left = `${(c / 15) * 100}%`;
  el.style.top = `${(r / 15) * 100}%`;
}

function buildPawns() {
  for (const row of pawnEls) for (const el of row) el.remove();
  pawnEls.length = 0;

  state.players.forEach((player, pi) => {
    pawnEls[pi] = [];
    player.pawns.forEach((_, k) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `ld-pawn ld-pawn--${player.color}`;
      el.dataset.player = pi;
      el.dataset.pawn = k;
      el.setAttribute('aria-label', `Pion ${k + 1} ${COLOR_LABEL[player.color]}`);
      placePawn(el, player.color, player.pawns[k], k);
      el.addEventListener('click', () => onPawnClick(pi, k));
      pawnEls[pi][k] = el;
      boardEl.appendChild(el);
    });
  });
}

// Tandai pion yang boleh jalan.
function highlightMovable(moves) {
  for (const row of pawnEls) {
    for (const el of row) el.classList.remove('ld-pawn--movable');
  }
  if (!moves) return;
  for (const k of moves) pawnEls[state.turn][k].classList.add('ld-pawn--movable');
}

// ============================================================
// Panel pemain & log
// ============================================================
function renderPlayers() {
  playersEl.replaceChildren(
    ...state.players.map((player, i) => {
      const row = document.createElement('div');
      row.className = 'ld-player' + (i === state.turn ? ' ld-player--active' : '');
      const dot = document.createElement('span');
      dot.className = `ld-player__dot`;
      dot.style.background = `var(--ld-${player.color})`;
      const name = document.createElement('span');
      name.className = 'ld-player__name';
      name.textContent = player.name;
      const info = document.createElement('span');
      info.className = 'ld-player__info';
      const home = player.pawns.filter((p) => p === 55).length;
      info.textContent = `${home}/4 home`;
      row.append(dot, name, info);
      if (player.isBot) {
        const tag = document.createElement('span');
        tag.className = 'ld-player__tag';
        tag.textContent = 'Bot';
        row.appendChild(tag);
      }
      return row;
    }),
  );
}

function addLog(html) {
  const li = document.createElement('li');
  li.innerHTML = html;
  logEl.prepend(li);
  while (logEl.children.length > 40) logEl.lastChild.remove();
}

function colorName(i) {
  return `<b>${state.players[i].name}</b>`;
}

// ============================================================
// Alur permainan
// ============================================================
function startGame() {
  introEl.hidden = true;
  setupEl.hidden = true;
  overEl.hidden = true;
  state = createGame(seats);
  pendingExtra = false;
  botRethrow = false;
  phase = 'roll';
  buildPawns();
  renderPlayers();
  updateTurn();
  addLog('Permainan dimulai. Semoga hoki!');
  setDiceEnabled(!currentPlayer().isBot);
  maybeBotRoll();
}

function currentPlayer() {
  return state.players[state.turn];
}

function setDiceEnabled(enabled) {
  diceBtn.disabled = !enabled;
}

function updateTurn() {
  const player = currentPlayer();
  turnName.textContent = player.name;
  turnDot.className = `ld-turn__dot ld-turn__dot--${player.color}`;
}

function setHint(html) {
  diceHint.innerHTML = html;
}

function maybeBotRoll() {
  if (phase !== 'roll' || !currentPlayer().isBot) return;
  setDiceEnabled(false);
  botTimer = setTimeout(() => doRoll(), 700);
}

function doRoll() {
  if (phase !== 'roll') return;
  phase = 'anim';
  setDiceEnabled(false);
  sfx.unlock();

  const value = rollDice();
  diceBtn.classList.add('ld-dice--rolling');

  // Animasi dadu berganti-ganti angka sebelum berhenti.
  let ticks = 0;
  const shuffle = setInterval(() => {
    try {
      diceFace.textContent = String(1 + Math.floor(Math.random() * 6));
      if (++ticks >= 8) {
        clearInterval(shuffle);
        diceFace.textContent = String(value);
        diceBtn.classList.remove('ld-dice--rolling');
        state.dice = value;
        afterRoll();
      }
    } catch (err) {
      console.error('[ludo] doRoll:', err);
      window.__errs = (window.__errs || []).concat(String(err));
      clearInterval(shuffle);
    }
  }, 55);
}

function afterRoll() {
  const player = currentPlayer();
  const moves = legalPawns(state);
  addLog(`${colorName(state.turn)} melempar <b>${state.dice}</b>.`);

  if (moves.length === 0) {
    setHint(`${player.name} tidak ada langkah. Giliran berikutnya.`);
    endMove(false);
    return;
  }

  phase = 'pick';
  if (player.isBot) {
    setDiceEnabled(false);
    const pick = botChoose(state);
    botTimer = setTimeout(() => onPawnClick(state.turn, pick), 650);
  } else {
    setHint(`Pilih pion <b>${player.name}</b> yang mau dijalankan.`);
    highlightMovable(moves);
  }
}

function onPawnClick(pi, k) {
  if (phase !== 'pick' || pi !== state.turn) return;
  if (!legalPawns(state).includes(k)) return;

  const player = currentPlayer();
  if (!player.isBot) highlightMovable(null);
  phase = 'anim';

  const wasHome = player.pawns[k] === 55;
  const { events, extraRoll } = movePawn(state, k);
  pendingExtra = extraRoll;

  for (const ev of events) {
    if (ev.type === 'out') {
      addLog(`${colorName(ev.player)} mengeluarkan pion dari nest.`);
      sfx.point();
    } else if (ev.type === 'move') {
      addLog(`${colorName(ev.player)} maju <b>${state.dice}</b> langkah.`);
      sfx.pickup();
    } else if (ev.type === 'capture') {
      addLog(`${colorName(ev.by)} <b>menangkap</b> pion ${colorName(ev.player)}!`);
      sfx.crash();
    } else if (ev.type === 'home') {
      addLog(`${colorName(ev.player)} membawa pion <b> Pulang</b>!`);
      sfx.boost();
    }
    if (ev.type === 'move' || ev.type === 'out' || ev.type === 'capture') {
      placePawn(pawnEls[ev.player][ev.pawn], state.players[ev.player].color, state.players[ev.player].pawns[ev.pawn], ev.pawn);
    }
  }
  if (wasHome) placePawn(pawnEls[state.turn][k], player.color, 55, k);

  renderPlayers();

  if (state.winner !== null) {
    finishGame();
    return;
  }

  setHint(extraRoll ? `${player.name} dapat giliran ekstra!` : 'Giliran berikutnya…');
  endMove(extraRoll);
}

function endMove(extraRoll) {
  if (state.winner !== null) return; // finishGame yang tangani
  if (!extraRoll) {
    state.turn = (state.turn + 1) % state.players.length;
    updateTurn();
  }
  phase = 'roll';
  setDiceEnabled(!currentPlayer().isBot);
  maybeBotRoll();
}

function finishGame() {
  phase = 'over';
  setDiceEnabled(false);
  highlightMovable(null);

  const winner = state.winner;
  const winnerName = state.players[winner].name;
  const humanWon = !state.players[winner].isBot;
  const myCaptures = state.players[winner].captures;

  // Skor: menang = 100 + bonus capture, kalah = 0.
  const score = humanWon ? 100 + myCaptures * 5 : 0;

  overTitle.textContent = `${winnerName} Menang!`;
  overDetail.innerHTML = humanWon
    ? `Kamu mengantarkan 4 pion pulang dengan <b>${myCaptures} capture</b>. Skor: <b>${score}</b>.`
    : `Bot lebih dulu membawa 4 pionnya pulang. Coba lagi!`;
  overEl.hidden = false;

  sfx.gameOver();
  if (humanWon) {
    saveHighScore('ludo', score).then(({ isNewBest }) => {
      if (isNewBest) addLog(`Rekor baru: <b>${score}</b>!`);
    });
  }
}

// ============================================================
// Setup pemain
// ============================================================
const MODE_LABEL = {
  bot: '1 Pemain vs 3 Bot',
  pass: '2-4 Pemain Lokal',
  mix: 'Campuran',
};

function openSetup(chosenMode) {
  mode = chosenMode;
  const seatNames = ['Merah', 'Hijau', 'Kuning', 'Biru'];

  if (mode === 'bot') {
    seats = [
      { name: 'Kamu (Merah)', isBot: false },
      { name: 'Bot Hijau', isBot: true },
      { name: 'Bot Kuning', isBot: true },
      { name: 'Bot Biru', isBot: true },
    ];
    startGame();
    return;
  }

  // pass & mix: atur tiap seat manusia atau bot.
  seats = seatNames.map((n) => ({ name: n, isBot: mode === 'mix' ? true : false }));
  renderSeats();
  introEl.hidden = true;
  setupEl.hidden = false;
}

function renderSeats() {
  seatList.replaceChildren(
    ...seats.map((seat, i) => {
      const row = document.createElement('div');
      row.className = 'ld-seat';
      const dot = document.createElement('span');
      dot.className = 'ld-seat__dot';
      dot.style.background = `var(--ld-${COLORS[i]})`;
      const name = document.createElement('span');
      name.className = 'ld-seat__name';
      name.textContent = seat.isBot ? `Bot ${seat.name}` : seat.name;
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ld-seat__toggle' + (seat.isBot ? ' ld-seat__toggle--on' : '');
      toggle.textContent = seat.isBot ? 'Bot' : 'Manusia';
      const humanCount = seats.filter((s) => !s.isBot).length;
      // Minimal 1 manusia di mode pass, minimal 1 pemain aktif di mode mix.
      toggle.disabled =
        mode === 'pass' ? !seat.isBot && humanCount <= 1 : seat.isBot && humanCount <= 0;
      toggle.addEventListener('click', () => {
        seat.isBot = !seat.isBot;
        renderSeats();
      });
      row.append(dot, name, toggle);
      return row;
    }),
  );
}

// ============================================================
// Event listeners
// ============================================================
document.querySelectorAll('.ld-mode').forEach((btn) => {
  btn.addEventListener('click', () => openSetup(btn.dataset.mode));
});

btnPlay.addEventListener('click', () => {
  setupEl.hidden = true;
  startGame();
});

btnBack.addEventListener('click', () => {
  setupEl.hidden = true;
  introEl.hidden = false;
});

diceBtn.addEventListener('click', () => {
  if (phase === 'roll' && !currentPlayer().isBot) doRoll();
});

btnAgain.addEventListener('click', () => {
  overEl.hidden = true;
  startGame();
});

btnRestart.addEventListener('click', () => {
  if (phase === 'intro') return;
  clearTimeout(botTimer);
  overEl.hidden = true;
  startGame();
});

btnSound.addEventListener('click', () => {
  muted = !muted;
  btnSound.setAttribute('aria-pressed', String(!muted));
  soundLabel.textContent = muted ? 'Bisu' : 'Suara';
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space' && phase === 'roll' && !currentPlayer().isBot) {
    event.preventDefault();
    doRoll();
  } else if (event.code === 'KeyR') {
    btnRestart.click();
  } else if (event.code === 'KeyM') {
    btnSound.click();
  }
});

// ============================================================
// Init
// ============================================================
buildBoard();
getHighScore('ludo').then((best) => {
  if (best > 0) addLog(`Rekor kamu: <b>${best}</b>.`);
});
