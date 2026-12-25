import { getHighScore } from './shared/storage.js';
import { initAuth } from './shared/auth.js';
import { createLeaderboard } from './shared/leaderboard.js';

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
    id: 'racing',
    title: 'Balapan Kota',
    tag: 'Balap · 3D',
    description:
      'Balapan 3 putaran melintasi kota malam: kalahkan 3 mobil lawan, lewati checkpoint, dan catat lap tercepat untuk memecah rekor.',
    controls: 'A D · W S',
    accent: '#ffb15c',
    href: '/src/games/racing/index.html',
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
];

const glyphs = {
  berlayar: `
    <path d="M14 68c6-4 12-4 18 0s12 4 18 0 12-4 18 0 12 4 18 0" />
    <path d="M30 62h44l-7 10H37l-7-10Z" />
    <path d="M54 16v44M54 20l20 31H54V20ZM50 28 36 51h14V28Z" />
  `,
  galaxy: `
    <circle cx="50" cy="52" r="19" />
    <ellipse cx="50" cy="52" rx="42" ry="15" transform="rotate(-22 50 52)" />
    <circle cx="82" cy="30" r="6" />
    <path d="M20 24v10M15 29h10M78 72v8M74 76h8" />
  `,
  melayang: `
    <path d="M16 66 84 24 62 80 46 58 16 66Z" />
    <path d="m46 58 38-34M46 58l12-14" />
    <path d="M12 44c8-8 16-8 24 0" opacity=".6" />
  `,
  ludo: `
    <rect x="14" y="14" width="26" height="26" rx="7" />
    <rect x="60" y="14" width="26" height="26" rx="7" />
    <rect x="14" y="60" width="26" height="26" rx="7" />
    <rect x="60" y="60" width="26" height="26" rx="7" />
    <path d="M40 40h20v20H40z" />
  `,
  // Ikon bawaan untuk game yang belum punya glyph khusus.
  default: `
    <rect x="20" y="38" width="60" height="30" rx="14" />
    <path d="M34 48v10M29 53h10" />
    <circle cx="62" cy="50" r="2.4" />
    <circle cx="70" cy="57" r="2.4" />
    <path d="M50 68v10M34 78h32" />
  `,
};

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
      <svg class="card-glyph" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${glyphs[game.id] || glyphs.default}
      </svg>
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
initAuth({ onUser: () => {
  if (grid) {
    grid.innerHTML = [
      ...games.map(gameCard),
      ...Array.from({ length: placeholderCount }, (_, i) => placeholderCard(games.length + i)),
    ].join('');
  }
} });

// Panel leaderboard global di hero hub.
const lbMount = document.getElementById('hero-leaderboard');
if (lbMount) createLeaderboard('all', { mount: lbMount });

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
