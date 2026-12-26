import { getToken } from './auth.js';

const API = 'https://api.idebox.my.id';
const PREFIX = 'arcade:highscore:';
const PROGRESS_PREFIX = 'arcade:progress:';

async function api(path, options) {
  const token = getToken();
  const headers = { ...(options?.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options?.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, { ...options, headers });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.json();
}

// --- Mode offline (localStorage) ---
function localGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function localSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage bisa diblokir; nilai tetap dipakai untuk sesi ini
  }
}

export function getHighScore(gameId) {
  const value = Number(localGet(PREFIX + gameId, 0));
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

// Simpan hanya kalau lebih tinggi dari rekor sebelumnya.
// Ada session -> POST /v1/arcade/scores; tidak -> localStorage.
export async function saveHighScore(gameId, score) {
  const previous = getHighScore(gameId);
  const value = Math.floor(score);

  if (value > previous) {
    localSet(PREFIX + gameId, value);
    if (getToken()) {
      try {
        await api('/v1/arcade/scores', {
          method: 'POST',
          body: JSON.stringify({ game_id: gameId, score: value }),
        });
      } catch (err) {
        console.warn('[arcade] Gagal kirim skor ke server:', err);
      }
    }
    return { best: value, isNewBest: true };
  }

  return { best: previous, isNewBest: false };
}

// --- Progres per game (mis. benda langit yang sudah dijelajahi) ---
export async function getProgress(gameId, fallback = null) {
  const local = localGet(PROGRESS_PREFIX + gameId, null);
  if (!getToken()) return local ?? fallback;
  try {
    const data = await api(`/v1/arcade/progress/${gameId}`);
    return data.progress ?? local ?? fallback;
  } catch {
    return local ?? fallback;
  }
}

export async function saveProgress(gameId, progress) {
  localSet(PROGRESS_PREFIX + gameId, progress);
  if (getToken()) {
    try {
      await api(`/v1/arcade/progress/${gameId}`, {
        method: 'PUT',
        body: JSON.stringify({ progress }),
      });
    } catch (err) {
      console.warn('[arcade] Gagal simpan progres ke server:', err);
    }
  }
}

// --- Leaderboard per game (top 10) ---
export async function getLeaderboard(gameId, limit = 10) {
  try {
    const data = await api(`/v1/arcade/leaderboard/${gameId}?limit=${limit}`);
    return Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

// --- Leaderboard gabungan antar-game (total skor terbaik per pemain) ---
export async function getAllLeaderboard(limit = 10) {
  try {
    const data = await api(`/v1/arcade/leaderboard/all?limit=${limit}`);
    return Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}
