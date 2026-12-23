const PREFIX = 'arcade:highscore:';

export function getHighScore(gameId) {
  try {
    const value = Number(localStorage.getItem(PREFIX + gameId));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

// Simpan hanya kalau lebih tinggi dari rekor sebelumnya.
export function saveHighScore(gameId, score) {
  const previous = getHighScore(gameId);
  const value = Math.floor(score);

  if (value > previous) {
    try {
      localStorage.setItem(PREFIX + gameId, String(value));
    } catch {
      // localStorage bisa diblokir; skor tetap berlaku untuk sesi ini
    }
    return { best: value, isNewBest: true };
  }

  return { best: previous, isNewBest: false };
}
