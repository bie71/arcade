// Autentikasi Google (GIS) + sesi backend arcade.
// Login non-redirect: tombol GIS -> id_token -> POST /v1/auth/google.
const API = 'https://api.idebox.my.id';
const SESSION_KEY = 'arcade:session';
const CLIENT_ID_CACHE = 'arcade:google_client_id';

let user = null;
let token = null;

function loadSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (raw?.token && raw?.user) {
      token = raw.token;
      user = raw.user;
    }
  } catch {
    // localStorage tidak tersedia; tetap mode tamu
  }
}

function persistSession() {
  try {
    if (token && user) localStorage.setItem(SESSION_KEY, JSON.stringify({ token, user }));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // abaikan
  }
}

async function api(path, options) {
  const headers = { ...(options?.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options?.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, { ...options, headers });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.json();
}

// Auto-select akun Google yang sudah pernah dipakai (opsional, non-blocking).
export function initAuth({ onUser }) {
  loadSession();
  if (user) onUser?.(user);

  const container = document.getElementById('auth-slot');
  if (!container) return;

  if (user) {
    renderUser(container, onUser);
    return;
  }

  const renderButton = (clientId) => {
    window.google?.accounts.id.initialize({
      client_id: clientId,
      callback: async (response) => {
        try {
          const data = await api('/v1/auth/google', {
            method: 'POST',
            body: JSON.stringify({ id_token: response.credential }),
          });
          token = data.token;
          user = await api('/v1/auth/google/me');
          persistSession();
          renderUser(container, onUser);
          onUser?.(user);
        } catch (err) {
          console.warn('[arcade] Login gagal:', err);
        }
      },
    });
    window.google.accounts.id.renderButton(container, {
      theme: 'filled_black',
      size: 'medium',
      shape: 'pill',
      text: 'signin_with',
    });
  };

  // Muat client_id dari backend, lalu script GIS.
  const clientId =
    localStorage.getItem(CLIENT_ID_CACHE) ||
    fetch(`${API}/v1/auth/google/config`)
      .then((r) => r.json())
      .then((cfg) => {
        localStorage.setItem(CLIENT_ID_CACHE, cfg.client_id);
        return cfg.client_id;
      })
      .catch(() => null);

  Promise.resolve(clientId).then((id) => {
    if (!id) return;
    if (window.google?.accounts?.id) {
      renderButton(id);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => renderButton(id);
    document.head.appendChild(script);
  });
}

function renderUser(container, onUser) {
  container.replaceChildren();
  const wrap = document.createElement('div');
  wrap.className = 'auth-user';
  if (user.picture) {
    const img = document.createElement('img');
    img.className = 'auth-user__avatar';
    img.src = user.picture;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    wrap.appendChild(img);
  }
  const name = document.createElement('span');
  name.className = 'auth-user__name';
  name.textContent = user.name || user.email || 'Pemain';
  wrap.appendChild(name);

  const logoutBtn = document.createElement('button');
  logoutBtn.type = 'button';
  logoutBtn.className = 'auth-user__logout';
  logoutBtn.textContent = 'Keluar';
  logoutBtn.addEventListener('click', async () => {
    try {
      await api('/v1/auth/google/logout', { method: 'POST' });
    } catch {
      // logout lokal tetap dilakukan
    }
    token = null;
    user = null;
    persistSession();
    window.google?.accounts?.id.disableAutoSelect();
    onUser?.(null);
    // Kembali ke tombol login tanpa reload.
    initAuth({ onUser });
  });
  wrap.appendChild(logoutBtn);
  container.appendChild(wrap);
}

// Dipakai storage.js & leaderboard: null kalau belum login.
// Halaman game tidak menjalankan initAuth (tidak ada #auth-slot), jadi
// muat sesi dari localStorage saat token diminta dan belum ada.
export function getToken() {
  if (!token) loadSession();
  return token;
}

// Profil pemain sesi ini (untuk matchmaking): null kalau tamu.
export function getUser() {
  if (!user) loadSession();
  return user;
}
