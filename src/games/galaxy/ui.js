import { SUN, PLANETS, TOTAL_DISCOVERABLE } from './data.js';

function shortType(type = '') {
  return type.split(' · ')[0];
}

function indexSubtitle(body, parent) {
  if (parent) return `Satelit ${parent.name}`;
  if (body.id === 'sun') return 'Bintang';
  return shortType(body.type);
}

export function createGalaxyUI(handlers) {
  const app = document.getElementById('app');
  const loader = document.getElementById('loader');
  const intro = document.getElementById('intro');
  const progress = document.getElementById('progress');
  const foundCount = document.getElementById('found-count');
  const foundTotal = document.getElementById('found-total');
  const foundBar = document.getElementById('found-bar');
  const btnPanorama = document.getElementById('btn-panorama');
  const btnTour = document.getElementById('btn-tour');
  const btnIndex = document.getElementById('btn-index');
  const indexPanel = document.getElementById('index-panel');
  const indexList = document.getElementById('index-list');
  const indexClose = document.getElementById('index-close');
  const scrim = document.getElementById('scrim');
  const infoPanel = document.getElementById('info-panel');
  const tourPill = document.getElementById('tour-pill');
  const tourStop = document.getElementById('tour-stop');
  const toastEl = document.getElementById('toast');
  const btnStart = document.getElementById('btn-start');

  let discovered = new Set();
  let activeId = 'system';
  let indexOpen = false;
  let infoOpen = false;
  let started = false;
  let introOpen = true;
  let toastTimer = 0;

  infoPanel.inert = true;
  foundTotal.textContent = String(TOTAL_DISCOVERABLE);

  // ---------- Indeks ----------
  function indexItem(body, parent) {
    return `
      <button
        class="gx-item${parent ? ' gx-item--moon' : ''}"
        type="button"
        data-id="${body.id}"
        style="--accent: ${body.accent}"
      >
        <span class="gx-item__dot" aria-hidden="true"></span>
        <span class="gx-item__body">
          <b>${body.name}</b>
          <small>${indexSubtitle(body, parent)}</small>
        </span>
        <span class="gx-item__check" aria-hidden="true"></span>
      </button>
    `;
  }

  function buildIndex() {
    const parts = [indexItem(SUN, null)];
    for (const planet of PLANETS) {
      parts.push('<div class="gx-index__group">');
      parts.push(indexItem(planet, null));
      if (planet.moons.length) {
        parts.push('<div class="gx-index__moons">');
        for (const moon of planet.moons) parts.push(indexItem(moon, planet));
        parts.push('</div>');
      }
      parts.push('</div>');
    }
    indexList.innerHTML = parts.join('');
  }

  // ---------- Info ----------
  function moonChip(moon) {
    const found = discovered.has(moon.id);
    return `
      <button
        class="gx-moon-chip${found ? ' is-found' : ''}"
        type="button"
        data-info="body"
        data-id="${moon.id}"
        style="--accent: ${moon.accent}"
      >
        <span class="gx-moon-chip__dot" aria-hidden="true"></span>
        <span class="gx-moon-chip__body">
          <b>${moon.name}</b>
          <small>${found ? 'Sudah dikunjungi' : 'Belum dikunjungi'}</small>
        </span>
        <span class="gx-moon-chip__go" aria-hidden="true">→</span>
      </button>
    `;
  }

  function buildInfoHtml(data) {
    const { config, isMoon, parentId, parentName, prevName, nextName, nextUnfound, allFound } =
      data;
    const accent = config.accent || '#6fe3ff';
    const safeName = config.name;

    const crumbs = isMoon
      ? `<button class="gx-info__crumb" type="button" data-info="panorama">Tata Surya</button>
         <i aria-hidden="true">/</i>
         <button class="gx-info__crumb" type="button" data-info="body" data-id="${parentId}">${parentName}</button>
         <i aria-hidden="true">/</i>
         <span aria-current="false">${safeName}</span>`
      : `<button class="gx-info__crumb" type="button" data-info="panorama">Tata Surya</button>
         <i aria-hidden="true">/</i>
         <span aria-current="true">${safeName}</span>`;

    const stats = config.stats
      .map(
        (stat) => `
          <div class="gx-stat">
            <dt>${stat.label}</dt>
            <dd>${stat.value}</dd>
          </div>`,
      )
      .join('');

    let moonsSection = '';
    if (!isMoon && config.id !== 'sun') {
      if (config.moons?.length) {
        moonsSection = `
          <section aria-label="Satelit alami ${safeName}">
            <div class="gx-info__section-head">
              <span>Satelit Alami</span>
              <span class="gx-count">${config.moons.length}</span>
            </div>
            <div class="gx-moons">${config.moons.map(moonChip).join('')}</div>
          </section>`;
      } else {
        moonsSection = `<p class="gx-info__empty">Tidak memiliki satelit alami. Merkurius dan Venus adalah satu-satunya planet di tata surya tanpa bulan.</p>`;
      }
    }

    const nextLabel = allFound ? 'Misi selesai' : 'Temukan berikutnya';
    const nextNameText = allFound
      ? 'Semua benda sudah dijelajahi ✓'
      : nextUnfound
        ? `${nextUnfound.name} →`
        : 'Benda belum ditemukan →';

    return `
      <header class="gx-info__head">
        <div class="gx-info__crumbs">${crumbs}</div>
        <button class="gx-icon-btn" type="button" data-info="close" aria-label="Tutup detail">×</button>
      </header>
      <div class="gx-info__scroll">
        <p class="gx-info__type">${config.type}</p>
        <h2 class="gx-info__name">${safeName}</h2>
        <p class="gx-info__desc">${config.description}</p>
        <dl class="gx-info__stats">${stats}</dl>
        <div class="gx-info__fact">
          <span class="gx-info__fact-label">Fakta cepat</span>
          <p>${config.fact}</p>
        </div>
        ${moonsSection}
      </div>
      <footer class="gx-info__foot">
        <button class="gx-info__step" type="button" data-info="prev" aria-label="Sebelumnya: ${prevName}">‹</button>
        <button class="gx-info__next" type="button" data-info="unfound"${allFound ? ' disabled' : ''}>
          <span class="gx-info__next-label">${nextLabel}</span>
          <span class="gx-info__next-name">${nextNameText}</span>
        </button>
        <button class="gx-info__step" type="button" data-info="next" aria-label="Berikutnya: ${nextName}">›</button>
      </footer>
    `;
  }

  function showInfo(data) {
    infoPanel.style.setProperty('--accent', data.config.accent || '#6fe3ff');
    infoPanel.setAttribute('aria-label', `Detail ${data.config.name}`);
    infoPanel.innerHTML = buildInfoHtml(data);
    infoPanel.scrollTop = 0;
    const scroll = infoPanel.querySelector('.gx-info__scroll');
    if (scroll) scroll.scrollTop = 0;
    infoPanel.inert = false;
    infoPanel.classList.add('is-open');
    infoOpen = true;
  }

  function closeInfo() {
    if (!infoOpen) return;
    infoOpen = false;
    infoPanel.classList.remove('is-open');
    infoPanel.inert = true;
  }

  // ---------- Index buka/tutup ----------
  function toggleIndex(force, { focus = false } = {}) {
    const next = typeof force === 'boolean' ? force : !indexOpen;
    if (next === indexOpen) return;
    indexOpen = next;
    indexPanel.classList.toggle('is-open', indexOpen);
    indexPanel.inert = !indexOpen;
    btnIndex.setAttribute('aria-expanded', String(indexOpen));
    scrim.classList.toggle('is-open', indexOpen);
    if (indexOpen) {
      indexClose.focus({ preventScroll: true });
    } else if (focus) {
      btnIndex.focus({ preventScroll: true });
    }
  }

  indexPanel.inert = true;

  // ---------- Progress ----------
  function setProgress(found, total = TOTAL_DISCOVERABLE) {
    foundCount.textContent = String(found);
    foundTotal.textContent = String(total);
    foundBar.style.width = `${total > 0 ? (found / total) * 100 : 0}%`;
    progress.setAttribute('aria-valuenow', String(found));
    progress.setAttribute('aria-valuemax', String(total));
    progress.classList.toggle('is-complete', found >= total);
  }

  function setDiscovered(set) {
    discovered = set;
    indexList.querySelectorAll('.gx-item').forEach((item) => {
      item.classList.toggle('is-found', discovered.has(item.dataset.id));
    });
  }

  function setActive(id) {
    activeId = id;
    indexList.querySelectorAll('.gx-item').forEach((item) => {
      item.classList.toggle('is-active', item.dataset.id === activeId);
    });
  }

  function setTour(active) {
    btnTour.setAttribute('aria-pressed', String(active));
    tourPill.hidden = !active;
  }

  // ---------- Intro & loader ----------
  function hideLoader() {
    loader.classList.add('is-done');
    loader.setAttribute('aria-hidden', 'true');
  }

  function showIntro() {
    introOpen = true;
    intro.classList.remove('is-leaving');
    intro.removeAttribute('aria-hidden');
  }

  function beginExperience() {
    if (started) return;
    started = true;
    introOpen = false;
    intro.classList.add('is-leaving');
    intro.setAttribute('aria-hidden', 'true');
    app.classList.add('is-started');
    toggleIndex(false);
  }

  function showLoadError(message) {
    loader.innerHTML = `<p class="gx-loader__error">${message}</p>`;
  }

  // ---------- Toast ----------
  function toast(text, { tone = 'cyan', duration = 2800 } = {}) {
    window.clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.classList.toggle('is-gold', tone === 'gold');
    toastEl.classList.add('is-visible');
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, duration);
  }

  // ---------- Event ----------
  btnStart.addEventListener('click', () => handlers.onStart());
  btnPanorama.addEventListener('click', () => handlers.onPanorama());
  btnTour.addEventListener('click', () => handlers.onTourToggle());
  tourStop.addEventListener('click', () => handlers.onStopTour());
  btnIndex.addEventListener('click', () => toggleIndex());
  indexClose.addEventListener('click', () => toggleIndex(false, { focus: true }));
  scrim.addEventListener('click', () => toggleIndex(false, { focus: true }));

  indexList.addEventListener('click', (event) => {
    const item = event.target.closest('.gx-item');
    if (!item) return;
    handlers.onSelect(item.dataset.id);
    toggleIndex(false, { focus: true });
  });

  infoPanel.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-info]');
    if (!trigger || trigger.disabled) return;
    const action = trigger.dataset.info;
    if (action === 'close') handlers.onCloseInfo();
    else if (action === 'panorama') handlers.onPanorama();
    else if (action === 'body') handlers.onSelect(trigger.dataset.id);
    else if (action === 'prev') handlers.onPrev();
    else if (action === 'next') handlers.onNext();
    else if (action === 'unfound') handlers.onNextUnfound();
  });

  buildIndex();

  return {
    hideLoader,
    showIntro,
    beginExperience,
    showLoadError,
    showInfo,
    closeInfo,
    setProgress,
    setDiscovered,
    setActive,
    setTour,
    toggleIndex,
    toast,
    get infoOpen() {
      return infoOpen;
    },
    get indexOpen() {
      return indexOpen;
    },
    get started() {
      return started;
    },
    get introOpen() {
      return introOpen;
    },
    get activeId() {
      return activeId;
    },
  };
}
