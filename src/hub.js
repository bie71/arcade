import { getHighScore } from './shared/storage.js';
import { initAuth } from './shared/auth.js';
import { createLeaderboard } from './shared/leaderboard.js';
import { SCREEN_DRAWERS } from './hub-scene.js';

// Daftar game di hub.
// Nambah game baru: buat folder di src/games/<id>/, daftarkan halamannya di
// vite.config.js, lalu tambahkan satu entri di array ini.
const games = [
  {
    id: 'berlayar',
    title: 'Berlayar',
    tag: 'Simulasi · 3D',
    description:
      'Kendalikan kapal layar di laut lepas: atur kemudi, buka layar, dan manfaatkan angin untuk melaju cepat di antara pulau.',
    controls: 'A D · W S · Q E · C F',
    accent: '#e6b45f',
    href: '/src/games/berlayar/index.html',
  },
  {
    id: 'galaxy',
    title: 'Jelajah Tata Surya',
    tag: 'Eksplorasi · 3D',
    description:
      'Terbang melintasi tata surya, hampiri delapan planet dan 14 satelitnya, lalu buka data dan fakta tiap benda langit.',
    controls: 'Seret · Gulir · Klik',
    accent: '#ffb15c',
    href: '/src/games/galaxy/index.html',
  },
  {
    id: 'melayang',
    title: 'Melayang',
    tag: 'Terbang · 3D',
    description:
      'Kendarai pesawat kertas melintasi lembah: tembus ring beruntun untuk combo, dan manfaatkan arus naik agar tetap melayang.',
    controls: 'A D · W S',
    accent: '#86d8ff',
    href: '/src/games/melayang/index.html',
  },
  {
    id: 'ludo',
    title: 'Ludo',
    tag: 'Papan · 2-4 Pemain',
    description:
      'Ludo klasik di satu layar: lempar dadu, keluarkan pion dari nest dengan angka 6, dan jadi pemain pertama yang membawa keempat pionnya pulang.',
    controls: 'Klik pion · Spasi lempar dadu',
    accent: '#58cf8a',
    href: '/src/games/ludo/index.html',
  },
  {
    id: 'ular-v2',
    title: 'Ular Tangga V2',
    tag: 'Papan · 3D',
    description:
      'Varian Ular Tangga dengan kotak spesial: portal, trampolin, jebakan, dan bintang yang memberi power-up (Shield, Double, Swap, Re-roll).',
    controls: 'Spasi lempar dadu · Pakai power-up',
    accent: '#9b59b6',
    href: '/src/games/ular-v2/index.html',
  },
  {
    id: 'jaringan',
    title: 'Jaringan',
    tag: 'Puzzle · 3D',
    description:
      'Putar jalur pipa di papan 3D agar arus cyan mengalir dari sumber ke semua inti energi. Tersedia 15 level & Tantangan Harian.',
    controls: 'Klik ubin · Z undo · H petunjuk',
    accent: '#35f2ff',
    href: '/src/games/jaringan/index.html',
  },
  {
    id: 'tumpuk',
    title: 'Tumpuk',
    tag: 'Refleks · 3D',
    description:
      'Jatuhkan balok kayu tepat di atas menara yang mengapung di luar angkasa. Bagian meleset terpotong — 3× perfect bikin balok melebar lagi!',
    controls: 'Klik / Tap · Spasi',
    accent: '#f0be67',
    href: '/src/games/tumpuk/index.html',
  },
];

const placeholderCount = 0;

// Progres eksplorasi tata surya disimpan oleh game galaxy di localStorage.
function getGalaxyProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem('arcade:galaxy:discovered') || '[]');
    return Array.isArray(raw) ? Math.min(raw.length, 23) : 0;
  } catch {
    return 0;
  }
}

function gameCard(game, index) {
  const best = getHighScore(game.id);
  const galaxyProgress = getGalaxyProgress();
  const bestLabel =
    game.id === 'galaxy'
      ? galaxyProgress > 0
        ? `${galaxyProgress} dijelajahi`
        : 'Belum dijelajahi'
      : best > 0
        ? `Rekor ${best}`
        : 'Belum ada rekor';
  return `
    <a class="card" href="${game.href}" style="--accent: ${game.accent}" data-game="${game.id}">
      <canvas class="card-shot" width="384" height="288" data-shot="${game.id}" aria-hidden="true"></canvas>
      <div class="card-top">
        <span class="card-index">${String(index + 1).padStart(2, '0')}</span>
        <span class="card-tag">${game.tag}</span>
      </div>
      <h2 class="card-title">${game.title}</h2>
      <p class="card-desc">${game.description}</p>
      <div class="card-meta">
        <span>${game.controls}</span>
        <span class="card-best">${bestLabel}</span>
      </div>
      <div class="card-foot">
        <span>Main sekarang</span>
        <span class="card-arrow" aria-hidden="true">→</span>
      </div>
    </a>
  `;
}

function placeholderCard(index) {
  return `
    <div class="card card-soon" aria-disabled="true">
      <div class="card-top">
        <span class="card-index">${String(index + 1).padStart(2, '0')}</span>
        <span class="card-tag">Segera</span>
      </div>
      <h2 class="card-title">Slot berikutnya</h2>
      <p class="card-desc">Game baru tinggal ditambahkan di <code>src/games/</code>, lalu didaftarkan di hub.</p>
      <div class="card-foot">
        <span>Dalam pengembangan</span>
      </div>
    </div>
  `;
}

const grid = document.getElementById('games-grid');
const count = document.getElementById('count');
const statGames = document.getElementById('stat-games');

// Login Google (GIS) di navbar; kartu & rekor dirender ulang saat user berganti.
// Panel leaderboard global di hero hub. Dirender ulang saat user berganti
// (skor server baru terlihat setelah login / submit skor).
const lbMount = document.getElementById('hero-leaderboard');
const heroLb = lbMount ? createLeaderboard('all', { mount: lbMount }) : null;

initAuth({ onUser: () => {
  if (grid) {
    grid.innerHTML = [
      ...games.map(gameCard),
      ...Array.from({ length: placeholderCount }, (_, i) => placeholderCard(games.length + i)),
    ].join('');
  }
  heroLb?.refresh();
} });

if (count) count.textContent = `${games.length} tersedia`;
if (statGames) statGames.textContent = String(games.length);
if (grid) {
  grid.innerHTML = [
    ...games.map(gameCard),
    ...Array.from({ length: placeholderCount }, (_, i) => placeholderCard(games.length + i)),
  ].join('');
}

/* ---------------- Latar 3D interaktif ---------------- */

const canvas = document.getElementById('hub-scene');
const shell = document.getElementById('scene-shell');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let hubScene = null;
let activeGameId = null;

const cards = grid ? [...grid.querySelectorAll('.card[data-game]')] : [];

// Screenshot mini: gambar SCREEN_DRAWERS tiap game ke canvas di card.
// 12 FPS biar hemat — cukup untuk preview.
const shotCanvases = cards
  .map((card) => card.querySelector('.card-shot'))
  .filter(Boolean);
let shotRaf = 0;
function startShots() {
  if (reducedMotion || !shotCanvases.length) return;
  let last = 0;
  const loop = (now) => {
    shotRaf = requestAnimationFrame(loop);
    if (now - last < 83) return;
    last = now;
    const t = now / 1000;
    for (const cv of shotCanvases) {
      const draw = SCREEN_DRAWERS[cv.dataset.shot];
      if (!draw) continue;
      const ctx = cv.getContext('2d');
      ctx.save();
      draw(ctx, cv.width, cv.height, t);
      ctx.restore();
    }
  };
  shotRaf = requestAnimationFrame(loop);
}
function stopShots() {
  cancelAnimationFrame(shotRaf);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopShots();
  else startShots();
});
startShots();

function setActiveGame(id) {
  activeGameId = id;
  hubScene?.setActive(id);
}

for (const card of cards) {
  const id = card.dataset.game;

  card.addEventListener('pointerenter', () => setActiveGame(id));
  card.addEventListener('pointerleave', () => {
    if (activeGameId === id) setActiveGame(null);
  });
  card.addEventListener('focus', () => setActiveGame(id));
  card.addEventListener('blur', () => {
    if (activeGameId === id) setActiveGame(null);
  });
  card.addEventListener('pointermove', (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${((e.clientX - rect.left) / rect.width) * 100}%`);
    card.style.setProperty('--my', `${((e.clientY - rect.top) / rect.height) * 100}%`);
  });
}

function hasWebGL() {
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') || probe.getContext('webgl'));
  } catch {
    return false;
  }
}

if (canvas && shell && hasWebGL()) {
  window.addEventListener('orientationchange', () => {
    window.dispatchEvent(new Event('resize'));
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
  });

  import('./hub-scene.js')
    .then(({ initHubScene }) => {
      hubScene = initHubScene({
        canvas,
        shell,
        games,
        reducedMotion,
      });
      if (activeGameId) hubScene.setActive(activeGameId);
    })
    .catch((err) => {
      console.warn('[arcade] Latar 3D tidak dapat dimuat:', err);
      document.documentElement.classList.add('no-webgl');
    });
} else {
  document.documentElement.classList.add('no-webgl');
}
