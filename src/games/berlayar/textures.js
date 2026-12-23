import * as THREE from 'three';

// Tekstur prosedural berbasis canvas — tidak ada aset eksternal yang perlu diunduh.
// Semua fungsi memakai PRNG ber-seed agar tampilan konsisten di setiap muat.

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function finish(canvas, { repeat = true, aniso = 8, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function grain(ctx, w, h, rand, { count = 900, alpha = 0.05, horizontal = true, light = '#ffffff', dark = '#000000' } = {}) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 12 + rand() * 80;
    ctx.strokeStyle = rand() > 0.5 ? light : dark;
    ctx.globalAlpha = alpha * (0.4 + rand() * 0.8);
    ctx.lineWidth = 0.6 + rand() * 1.1;
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (rand() - 0.5) * 2);
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 2, y + len);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function blotches(ctx, w, h, rand, { count = 26, maxR = 70, color = '0,0,0', alpha = 0.07 } = {}) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 12 + rand() * maxR;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${color},${alpha})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

// ---------- Lambung kapal: pita cat ochre, papan gelap, dan perut tembaga ----------
function makeHullTexture(aniso) {
  const W = 512;
  const H = 512;
  const [c, ctx] = canvasOf(W, H);

  // v=1 (atas canvas) = rel; v=0 (bawah canvas) = lunas
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, '#3a2a1e');
  g.addColorStop(0.08, '#2c1e16');
  g.addColorStop(0.085, '#c69a52');
  g.addColorStop(0.1, '#d3ab63');
  g.addColorStop(0.225, '#b88b45');
  g.addColorStop(0.235, '#1c1310');
  g.addColorStop(0.6, '#241914');
  g.addColorStop(0.61, '#5a2a1d');
  g.addColorStop(0.82, '#472016');
  g.addColorStop(1.0, '#2f1610');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const rand = rng(1337);

  // Garis papan (membujur sepanjang kapal = horizontal di canvas)
  const rows = 24;
  for (let i = 0; i < rows; i++) {
    const y = (i / rows) * H;
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, y, W, 2);
    ctx.fillStyle = 'rgba(255,225,180,0.06)';
    ctx.fillRect(0, y + 2, W, 1);
    // sambungan papan
    const off = (i % 2) * 60 + rand() * 30;
    for (let x = off; x < W; x += 150 + rand() * 40) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(x, y, 1.5, H / rows);
    }
  }

  // goresan cat, garam, dan kotoran
  grain(ctx, W, H, rand, { count: 1100, alpha: 0.055 });
  blotches(ctx, W, H, rand, { count: 30, maxR: 90, color: '20,10,5', alpha: 0.1 });
  blotches(ctx, W, H, rand, { count: 14, maxR: 60, color: '225,205,170', alpha: 0.05 });

  // garis batas cat gelap tipis di atas pita ochre
  ctx.fillStyle = 'rgba(12,8,6,0.85)';
  ctx.fillRect(0, 0.078 * H, W, 4);
  ctx.fillRect(0, 0.232 * H, W, 5);
  ctx.fillRect(0, 0.6 * H, W, 6);

  return finish(c, { aniso });
}

// ---------- Geladak: papan kayu jati abu-abu kecokelatan ----------
function makeDeckTexture(aniso) {
  const W = 512;
  const H = 512;
  const [c, ctx] = canvasOf(W, H);
  const rand = rng(4242);
  ctx.fillStyle = '#8d7354';
  ctx.fillRect(0, 0, W, H);

  // variasi nada antar papan
  const rows = 20;
  const rowH = H / rows;
  for (let i = 0; i < rows; i++) {
    const tone = 0.82 + rand() * 0.32;
    ctx.fillStyle = `rgba(${Math.round(140 * tone)},${Math.round(114 * tone)},${Math.round(80 * tone)},0.55)`;
    ctx.fillRect(0, i * rowH, W, rowH);
    // celah dempul
    ctx.fillStyle = 'rgba(24,17,12,0.85)';
    ctx.fillRect(0, i * rowH, W, 2.2);
    ctx.fillStyle = 'rgba(255,230,195,0.07)';
    ctx.fillRect(0, i * rowH + 2.2, W, 1);
    // sambungan papan
    let x = rand() * 120;
    while (x < W) {
      ctx.fillStyle = 'rgba(24,17,12,0.7)';
      ctx.fillRect(x, i * rowH, 2, rowH);
      x += 110 + rand() * 110;
    }
  }
  grain(ctx, W, H, rand, { count: 900, alpha: 0.07 });
  // papan yang lebih lapuk / terjemur matahari
  blotches(ctx, W, H, rand, { count: 18, maxR: 80, color: '235,225,205', alpha: 0.08 });
  blotches(ctx, W, H, rand, { count: 20, maxR: 70, color: '20,14,8', alpha: 0.1 });
  return finish(c, { aniso });
}

// ---------- Kayu tiang & tiang layar: serat memanjang vertikal ----------
function makeWoodTexture(aniso) {
  const W = 256;
  const H = 256;
  const [c, ctx] = canvasOf(W, H);
  const rand = rng(909);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#5b3a22');
  g.addColorStop(0.5, '#734b2d');
  g.addColorStop(1, '#523420');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) {
    const x = rand() * W;
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(30,16,8,0.25)' : 'rgba(190,140,88,0.14)';
    ctx.lineWidth = 0.6 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 8, H * 0.33, x + (rand() - 0.5) * 8, H * 0.66, x, H);
    ctx.stroke();
  }
  blotches(ctx, W, H, rand, { count: 10, maxR: 50, color: '20,10,5', alpha: 0.12 });
  return finish(c, { aniso });
}

// ---------- Layar kanvas: panel-panel kain dengan jahitan ----------
function makeSailTexture(aniso) {
  const W = 512;
  const H = 512;
  const [c, ctx] = canvasOf(W, H);
  const rand = rng(77);

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f3ead6');
  g.addColorStop(0.55, '#e9dec6');
  g.addColorStop(1, '#d9cbb0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // panel kain vertikal (searah tinggi layar)
  const panels = 9;
  for (let i = 0; i <= panels; i++) {
    const x = (i / panels) * W;
    const tone = 0.5 + rand() * 0.5;
    ctx.fillStyle = `rgba(${Math.round(120 + tone * 40)},${Math.round(102 + tone * 34)},${Math.round(78 + tone * 26)},0.12)`;
    ctx.fillRect(x, 0, W / panels, H);
    // jahitan panel: dua garis tipis + titik-titik jahitan
    ctx.strokeStyle = 'rgba(96,80,58,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,238,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 3, 0);
    ctx.lineTo(x + 3, H);
    ctx.stroke();
    ctx.fillStyle = 'rgba(80,64,44,0.5)';
    for (let y = 6; y < H; y += 12) {
      ctx.fillRect(x - 2.5, y, 5, 1.5);
    }
  }

  // lapisan kedua (horizontal) dan tekstur tenun halus
  grain(ctx, W, H, rand, { count: 1700, alpha: 0.045, horizontal: true });
  grain(ctx, W, H, rand, { count: 700, alpha: 0.03, horizontal: false });

  // noda air / jamur samar
  blotches(ctx, W, H, rand, { count: 16, maxR: 90, color: '120,96,60', alpha: 0.09 });
  blotches(ctx, W, H, rand, { count: 8, maxR: 70, color: '255,250,235', alpha: 0.08 });

  // tali pengikat karang (reef points) dekat kaki layar
  ctx.fillStyle = 'rgba(90,72,50,0.55)';
  for (let i = 1; i < 12; i++) {
    const x = (i / 12) * W + 6;
    ctx.fillRect(x, H * 0.84, 2, 26);
  }
  ctx.strokeStyle = 'rgba(90,72,50,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.84);
  ctx.lineTo(W, H * 0.84);
  ctx.stroke();

  return finish(c, { aniso });
}

// ---------- Bendera: bidang hijau laut dengan matahari emas dan ombak ----------
function makeFlagTexture(aniso) {
  const W = 320;
  const H = 200;
  const [c, ctx] = canvasOf(W, H);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#0d3a46');
  g.addColorStop(1, '#12505c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // pita krem diagonal
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.rotate(-0.18);
  ctx.fillStyle = '#efe4c8';
  ctx.fillRect(-W, -16, W * 2, 30);
  ctx.fillStyle = '#d9a441';
  ctx.fillRect(-W, -19, W * 2, 3);
  ctx.fillRect(-W, 14, W * 2, 3);
  ctx.restore();

  // matahari emas
  ctx.fillStyle = '#f1bf5e';
  ctx.beginPath();
  ctx.arc(W * 0.34, H * 0.42, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f1bf5e';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.34 + Math.cos(a) * 42, H * 0.42 + Math.sin(a) * 42);
    ctx.lineTo(W * 0.34 + Math.cos(a) * 54, H * 0.42 + Math.sin(a) * 54);
    ctx.stroke();
  }

  // ombak krem di bawah
  ctx.strokeStyle = '#e6d8b8';
  ctx.lineWidth = 5;
  for (let row = 0; row < 3; row++) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 8) {
      const y = H * 0.72 + row * 18 + Math.sin(x * 0.045 + row * 1.7) * 7;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // tepi kain gelap tipis
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, W, H);

  return finish(c, { repeat: false, aniso });
}

export function createTextures(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return {
    hull: makeHullTexture(aniso),
    deck: makeDeckTexture(aniso),
    wood: makeWoodTexture(aniso),
    sail: makeSailTexture(aniso),
    flag: makeFlagTexture(aniso),
  };
}
