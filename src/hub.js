import { getHighScore } from './shared/storage.js';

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
  const bestLabel =
    game.id === 'galaxy'
      ? getGalaxyProgress() > 0
        ? `${getGalaxyProgress()} dijelajahi`
        : 'Belum dijelajahi'
      : best > 0
        ? `Rekor ${best}`
        : 'Belum ada rekor';
  return `
    <a class="card" href="${game.href}" style="--accent: ${game.accent}">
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

document.getElementById('count').textContent = `${games.length} tersedia`;
document.getElementById('games').innerHTML = [
  ...games.map(gameCard),
  ...Array.from({ length: placeholderCount }, (_, i) => placeholderCard(games.length + i)),
].join('');
