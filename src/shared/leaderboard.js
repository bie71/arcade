// Panel leaderboard: top 10 skor per game, dipakai di hub & tiap game.
import './ui.css';
import { getLeaderboard, getAllLeaderboard } from './storage.js';

export function createLeaderboard(gameId, { mount } = {}) {
  const root = mount || document.createElement('aside');
  root.classList.add('lb');
  root.innerHTML = `
    <div class="lb__head">
      <span class="lb__title">Leaderboard</span>
      <span class="lb__hint">Top 10 · ${gameId === 'all' ? 'total skor' : gameId}</span>
    </div>
    <ol class="lb__list" data-list aria-live="polite">
      <li class="lb__empty">Memuat…</li>
    </ol>
  `;

  const list = root.querySelector('[data-list]');

  async function refresh() {
    const entries =
      gameId === 'all' ? await getAllLeaderboard(10) : await getLeaderboard(gameId, 10);
    if (!entries.length) {
      list.innerHTML = '<li class="lb__empty">Belum ada skor tercatat.</li>';
      return;
    }
    list.replaceChildren(
      ...entries.map((entry, i) => {
        const li = document.createElement('li');
        li.className = 'lb__row';
        if (i < 3) li.classList.add(`lb__row--${i + 1}`);
        const rank = document.createElement('span');
        rank.className = 'lb__rank';
        rank.textContent = String(i + 1);
        const name = document.createElement('span');
        name.className = 'lb__name';
        name.textContent = entry.name || entry.user_name || 'Anonim';
        const score = document.createElement('span');
        score.className = 'lb__score';
        score.textContent = String(entry.score ?? 0);
        li.append(rank, name, score);
        return li;
      }),
    );
  }

  refresh();
  return { refresh, root };
}
