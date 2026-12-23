// Overlay DOM: HUD skor, start screen, dan game over.
export function createUI({ title, tagline }) {
  const layer = document.createElement('div');
  layer.className = 'ui-layer';
  layer.innerHTML = `
    <div class="ui-hud" data-hud hidden>
      <div class="ui-stat">
        <span>Skor</span>
        <strong data-score>0</strong>
      </div>
      <div class="ui-stat ui-stat--right">
        <span>Terbaik</span>
        <strong data-best>0</strong>
      </div>
    </div>
    <div class="ui-panel" data-panel hidden>
      <div class="ui-card" role="dialog" aria-modal="true" aria-labelledby="ui-title">
        <p class="ui-kicker" data-kicker></p>
        <h1 class="ui-title" id="ui-title" data-title></h1>
        <p class="ui-tagline" data-tagline></p>
        <div class="ui-pills" data-stats></div>
        <div class="ui-actions">
          <button type="button" class="ui-btn" data-action></button>
          <a class="ui-btn ui-btn--ghost" href="/">Kembali ke Hub</a>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(layer);

  const hud = layer.querySelector('[data-hud]');
  const scoreEl = layer.querySelector('[data-score]');
  const bestEl = layer.querySelector('[data-best]');
  const panel = layer.querySelector('[data-panel]');
  const card = layer.querySelector('.ui-card');
  const kickerEl = layer.querySelector('[data-kicker]');
  const titleEl = layer.querySelector('[data-title]');
  const taglineEl = layer.querySelector('[data-tagline]');
  const statsEl = layer.querySelector('[data-stats]');
  const actionBtn = layer.querySelector('[data-action]');

  let panelOpen = false;

  function renderStats(pills) {
    statsEl.replaceChildren(
      ...pills.map(({ label, tone }) => {
        const pill = document.createElement('span');
        pill.className = tone ? `ui-pill ui-pill--${tone}` : 'ui-pill';
        pill.textContent = label;
        return pill;
      }),
    );
  }

  function openPanel() {
    panelOpen = true;
    panel.hidden = false;
    actionBtn.focus({ preventScroll: true });
  }

  actionBtn.addEventListener('click', () => api.onAction?.());

  // Enter / Space memicu aksi utama saat panel terbuka.
  window.addEventListener('keydown', (event) => {
    if (!panelOpen || (event.code !== 'Enter' && event.code !== 'Space')) return;
    if (document.activeElement === actionBtn) return; // tombol yang fokus sudah menangani sendiri
    event.preventDefault();
    actionBtn.click();
  });

  const api = {
    onAction: null,
    setScore(value) {
      scoreEl.textContent = String(value);
    },
    setBest(value) {
      bestEl.textContent = String(value);
    },
    showHud() {
      hud.hidden = false;
    },
    hidePanel() {
      panelOpen = false;
      panel.hidden = true;
      if (document.activeElement === actionBtn) actionBtn.blur();
    },
    showStart({ best = 0 } = {}) {
      card.classList.remove('ui-card--over');
      kickerEl.textContent = 'Arcade';
      titleEl.textContent = title;
      taglineEl.textContent = tagline;
      renderStats([{ label: `Terbaik ${best}`, tone: 'best' }]);
      actionBtn.textContent = 'Mulai';
      hud.hidden = true;
      openPanel();
    },
    showGameOver({
      score = 0,
      best = 0,
      isNewBest = false,
      title: overTitle = 'Tabrak!',
      tagline,
      extra = [],
    } = {}) {
      card.classList.add('ui-card--over');
      kickerEl.textContent = 'Game Over';
      titleEl.textContent = overTitle;
      taglineEl.textContent =
        tagline ??
        (isNewBest ? 'Rekor baru! Coba pertahankan.' : 'Coba lagi, kamu pasti bisa lebih jauh.');
      renderStats([
        { label: `Skor ${score}` },
        { label: `Terbaik ${best}`, tone: 'best' },
        ...(isNewBest ? [{ label: 'Rekor Baru', tone: 'new' }] : []),
        ...extra,
      ]);
      actionBtn.textContent = 'Main Lagi';
      hud.hidden = false;
      openPanel();
    },
  };

  return api;
}
