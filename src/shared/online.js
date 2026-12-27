// Matchmaking online sederhana: cari pemain lain lewat backend, lalu sinkron
// giliran & state via polling. Guest (tanpa sesi) pakai match lokal via
// localStorage (dua tab di browser yang sama dianggap dua pemain).
import { getToken, getUser } from './auth.js';

const API = 'https://api.idebox.my.id';
const POLL_MS = 1500;

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...options, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `${res.status} ${path}`);
  }
  return res.json();
}

export function startMatch(gameId, { cb = () => {}, onEvent = () => {} } = {}) {
  return getToken() ? onlineMatch(gameId, { cb, onEvent }) : localMatch(gameId, { cb, onEvent });
}

// --- Login: match di backend, sinkron lewat polling ---
function onlineMatch(gameId, { cb, onEvent }) {
  let matchId = null;
  let stopped = false;
  let timer = 0;
  let lastSeq = 0;
  const myUserId = getUser()?.id ?? null;

  const poll = async () => {
    if (stopped) return;
    try {
      let match;
      if (!matchId) {
        match = (await api(`/v1/arcade/matches?game_id=${encodeURIComponent(gameId)}`)).match;
        matchId = match.id;
        if (match.status === 'waiting') onEvent('waiting');
      } else {
        match = (await api(`/v1/arcade/matches/${matchId}`)).match;
      }
      const events = match.events || [];
      const fresh = events.filter((e) => e.seq > lastSeq);
      if (fresh.length) lastSeq = Math.max(...fresh.map((e) => e.seq));
      const mySeat = (match.players || []).findIndex((p) => p.user_id === myUserId);
      cb(match, fresh, mySeat);
      if (match.status === 'finished') {
        onEvent('finished', match);
        return;
      }
    } catch (err) {
      console.warn('[arcade] poll match gagal:', err);
    }
    if (!stopped) timer = setTimeout(poll, POLL_MS);
  };

  poll();

  return {
    send: (type, payload = {}) => {
      if (!matchId) return;
      api(`/v1/arcade/matches/${matchId}/events`, {
        method: 'POST',
        body: JSON.stringify({ type, ...payload }),
      }).catch((err) => console.warn('[arcade] kirim event gagal:', err));
    },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

// --- Tamu: match lokal via localStorage, dua tab = dua pemain ---
function localMatch(gameId, { cb, onEvent }) {
  const KEY = `arcade:localmatch:${gameId}`;
  const ME_KEY = `${KEY}:me`;
  let stopped = false;
  let timer = 0;
  let lastSeq = 0;

  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  };
  const write = (m) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(m));
    } catch {
      /* abaikan */
    }
  };

  const ensure = () => {
    let m = read();
    if (!m) {
      sessionStorage.setItem(ME_KEY, 'tamu-1');
      m = {
        id: `local-${Date.now()}`,
        game_id: gameId,
        status: 'waiting',
        seq: 0,
        events: [],
        players: [{ user_id: 'tamu-1', name: 'Kamu', seat: 0 }],
      };
      write(m);
      return m;
    }
    if (m.status === 'waiting' && (m.players || []).length < 2) {
      sessionStorage.setItem(ME_KEY, 'tamu-2');
      m.players.push({ user_id: 'tamu-2', name: 'Tamu 2', seat: 1 });
      m.status = 'playing';
      write(m);
    }
    return m;
  };

  const poll = () => {
    if (stopped) return;
    const m = ensure();
    if (m.status === 'waiting') {
      onEvent('waiting');
      timer = setTimeout(poll, POLL_MS);
      return;
    }
    const events = m.events || [];
    const fresh = events.filter((e) => e.seq > lastSeq);
    if (fresh.length) lastSeq = Math.max(...fresh.map((e) => e.seq));
    const myId = sessionStorage.getItem(ME_KEY) || 'tamu-1';
    const mySeat = (m.players || []).findIndex((p) => p.user_id === myId);
    cb(m, fresh, mySeat);
    if (!stopped) timer = setTimeout(poll, POLL_MS);
  };

  poll();

  return {
    send: (type, payload = {}) => {
      const m = ensure();
      m.events = m.events || [];
      m.seq = (m.seq ?? 0) + 1;
      const ev = { seq: m.seq, actor: sessionStorage.getItem(ME_KEY) || 'tamu-1', type, ...payload };
      m.events.push(ev);
      write(m);
      cb(m, [ev], (m.players || []).findIndex((p) => p.user_id === ev.actor));
    },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}