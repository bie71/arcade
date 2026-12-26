// Noise deterministik untuk dune & penempatan objek prosedural.
// Sama pola dengan melayang/noise.js — tanpa Math.random agar dune
// selalu sama tiap kali dimuat.

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668263527) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126777);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Value noise dengan interpolasi halus (quintic).
export function valueNoise2(x, y, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

// FBM dengan rentang kira-kira 0..1.
export function fbm2(x, y, octaves = 4, seed = 0) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = x;
  let py = y;

  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2(px, py, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    px = px * 2.03 + 13.7;
    py = py * 2.03 - 7.1;
  }

  return sum / norm;
}
