import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const ACCENTS = {
  berlayar: '#e6b45f',
  galaxy: '#ffb15c',
  melayang: '#86d8ff',
  ludo: '#58cf8a',
  'ular-v2': '#9b59b6',
  jaringan: '#35f2ff',
  tumpuk: '#f0be67',
};

const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

/* ------------------------------------------------------------------ */
/* Layar CRT: animasi 2D kecil di dalam texture                        */
/* ------------------------------------------------------------------ */

// Rounded rect path helper, dipakai beberapa drawer.
function rr(ctx, x, y, ww, hh, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + ww, y, x + ww, y + hh, rad);
  ctx.arcTo(x + ww, y + hh, x, y + hh, rad);
  ctx.arcTo(x, y + hh, x, y, rad);
  ctx.arcTo(x, y, x + ww, y, rad);
  ctx.closePath();
}

function drawScanlines(ctx, w, h) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
  const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.72);
  v.addColorStop(0, 'rgba(0, 0, 0, 0)');
  v.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

function drawBerlayar(ctx, w, h, t) {
  const horizon = h * 0.58;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#07162e');
  sky.addColorStop(0.55, '#1d3f66');
  sky.addColorStop(1, '#f0a25a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);

  for (let i = 0; i < 28; i++) {
    const x = (i * 97.3) % w;
    const y = (i * 53.7) % (horizon * 0.52);
    ctx.globalAlpha = 0.28 + 0.32 * Math.sin(t * 1.6 + i);
    ctx.fillStyle = '#dff3ff';
    ctx.fillRect(x, y, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;

  const sunX = w * 0.68;
  const sunY = horizon - 26 + Math.sin(t * 0.4) * 3;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 64);
  sunGlow.addColorStop(0, 'rgba(255, 236, 178, 1)');
  sunGlow.addColorStop(0.32, 'rgba(255, 181, 92, 0.82)');
  sunGlow.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 64, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe3a3';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 17, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 196, 140, 0.26)';
  for (let i = 0; i < 4; i++) {
    const cx = ((t * 7 + i * 118) % (w + 140)) - 70;
    const cy = 40 + i * 26;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 46, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const sea = ctx.createLinearGradient(0, horizon, 0, h);
  sea.addColorStop(0, '#1d4c6b');
  sea.addColorStop(0.5, '#0c2a45');
  sea.addColorStop(1, '#061626');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, w, h - horizon);

  ctx.fillStyle = 'rgba(255, 184, 98, 0.26)';
  for (let i = 0; i < 11; i++) {
    const y = horizon + 6 + i * 10;
    const ww = 28 - i * 1.5 + Math.sin(t * 2.2 + i) * 6;
    ctx.fillRect(sunX - ww / 2 + Math.sin(t * 1.3 + i * 0.8) * 6, y, ww, 2.4);
  }

  for (let row = 0; row < 7; row++) {
    const y = horizon + 10 + row * 14;
    ctx.strokeStyle = `rgba(150, 220, 255, ${0.1 + row * 0.026})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = -10; x <= w + 10; x += 8) {
      const yy = y + Math.sin(x * 0.035 + t * (1.2 + row * 0.15) + row * 1.3) * (2.2 + row * 0.35);
      if (x === -10) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  const sx = w * 0.36 + Math.sin(t * 0.6) * 10;
  const sy = horizon + 20 + Math.sin(t * 1.4) * 3;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.sin(t * 1.1) * 0.04);
  ctx.fillStyle = '#1a1108';
  ctx.beginPath();
  ctx.moveTo(-54, -4);
  ctx.lineTo(56, -4);
  ctx.lineTo(40, 16);
  ctx.lineTo(-38, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a2410';
  ctx.fillRect(-4, -76, 4, 72);
  ctx.fillStyle = '#f3d7a1';
  ctx.beginPath();
  ctx.moveTo(0, -72);
  ctx.lineTo(44, -20);
  ctx.lineTo(0, -14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e6b45f';
  ctx.beginPath();
  ctx.moveTo(-4, -64);
  ctx.lineTo(-36, -18);
  ctx.lineTo(-4, -12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff8a4c';
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.lineTo(19, -72);
  ctx.lineTo(0, -66);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('SCORE 004280', 14, 26);
  ctx.fillStyle = '#ffcf7a';
  ctx.fillText('WIND 14 kn', 14, 46);
  drawScanlines(ctx, w, h);
}

function drawGalaxy(ctx, w, h, t) {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#1c183c');
  bg.addColorStop(0.5, '#0a0a1e');
  bg.addColorStop(1, '#04030c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const nebula = (x, y, r, color) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  nebula(w * 0.24, h * 0.3, 110, 'rgba(120, 80, 220, 0.22)');
  nebula(w * 0.78, h * 0.68, 120, 'rgba(255, 110, 80, 0.16)');

  for (let i = 0; i < 70; i++) {
    const x = (i * 131.7) % w;
    const y = (i * 79.3) % h;
    const a = 0.3 + 0.55 * Math.abs(Math.sin(t * 1.8 + i * 1.7));
    ctx.fillStyle = `rgba(226, 240, 255, ${a})`;
    ctx.fillRect(x, y, i % 5 === 0 ? 2 : 1.2, i % 5 === 0 ? 2 : 1.2);
  }

  const cx = w * 0.5;
  const cy = h * 0.52;

  const sunGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 58);
  sunGlow.addColorStop(0, 'rgba(255, 246, 214, 1)');
  sunGlow.addColorStop(0.25, 'rgba(255, 190, 90, 0.9)');
  sunGlow.addColorStop(0.6, 'rgba(255, 130, 50, 0.28)');
  sunGlow.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff2c9';
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.fill();

  const planets = [
    { r: 50, speed: 1.15, phase: 0.4, size: 5, color: '#c9a7ff', ring: false },
    { r: 78, speed: 0.82, phase: 2.2, size: 7.5, color: '#86d8ff', ring: false },
    { r: 108, speed: 0.58, phase: 4.1, size: 9, color: '#ffb15c', ring: true },
    { r: 138, speed: 0.4, phase: 1.1, size: 6.5, color: '#ff6f91', ring: false },
  ];

  ctx.lineWidth = 1;
  for (const p of planets) {
    ctx.strokeStyle = 'rgba(160, 185, 235, 0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, p.r, p.r * 0.42, -0.16, 0, Math.PI * 2);
    ctx.stroke();
  }

  const cosR = Math.cos(-0.16);
  const sinR = Math.sin(-0.16);
  for (const p of planets) {
    const ang = t * p.speed + p.phase;
    const ex = Math.cos(ang) * p.r;
    const ey = Math.sin(ang) * p.r * 0.42;
    const x = cx + ex * cosR - ey * sinR;
    const y = cy + ex * sinR + ey * cosR;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, p.size * 2.6);
    glow.addColorStop(0, p.color);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, p.size * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, p.size, 0, Math.PI * 2);
    ctx.fill();
    if (p.ring) {
      ctx.strokeStyle = 'rgba(255, 232, 190, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, p.size * 2, p.size * 0.62, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('TATA SURYA', 14, 26);
  ctx.fillStyle = '#ffb15c';
  ctx.fillText('PLANET 03 / 08', 14, 46);
  drawScanlines(ctx, w, h);
}

function drawMelayang(ctx, w, h, t) {
  const horizon = h * 0.72;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#0a3557');
  sky.addColorStop(0.55, '#2f8fbd');
  sky.addColorStop(1, '#cfeeff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const sunX = w * 0.24;
  const sunY = h * 0.22;
  const sg = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 70);
  sg.addColorStop(0, 'rgba(255, 250, 225, 0.95)');
  sg.addColorStop(0.3, 'rgba(255, 236, 170, 0.5)');
  sg.addColorStop(1, 'rgba(255, 236, 170, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 70, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  for (let i = 0; i < 5; i++) {
    const cx = ((t * 10 + i * 105) % (w + 140)) - 70;
    const cy = 48 + ((i * 37) % 90);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 38 + i * 4, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const hills = (base, amp, color, speed) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 10) {
      const y = base - Math.sin((x + t * speed) * 0.02) * amp - Math.sin((x + t * speed) * 0.053) * amp * 0.4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };
  hills(horizon + 4, 22, '#1d5a7a', 14);
  hills(horizon + 24, 16, '#123f5a', 26);

  const rings = [
    { x: w * 0.82, y: h * 0.42, r: 16 },
    { x: w * 0.55, y: h * 0.34, r: 12 },
  ];
  for (const ring of rings) {
    const bob = Math.sin(t * 2 + ring.x) * 5;
    ctx.strokeStyle = '#ef6a45';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y + bob, ring.r, ring.r * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 244, 220, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y + bob, ring.r - 4, ring.r * 0.62 - 3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const px = w * 0.36 + Math.sin(t * 0.9) * 34;
  const py = h * 0.44 + Math.sin(t * 2.1) * 18;
  const tilt = Math.cos(t * 2.1) * 0.28;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  ctx.moveTo(px - 90, py + 26);
  ctx.quadraticCurveTo(px - 42, py + 4, px - 12, py + 4);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(tilt);
  ctx.fillStyle = '#f8eed9';
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.lineTo(-20, -14);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-20, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ef6a45';
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(26, 0);
  ctx.lineTo(-20, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('JARAK 1620 m', 14, 26);
  ctx.fillStyle = '#86d8ff';
  ctx.fillText('COMBO x4', 14, 46);
  drawScanlines(ctx, w, h);
}

// Koordinat ring lintasan utama Ludo (52 sel) untuk animasi pion di layar CRT.
const LUDO_RING = (() => {
  const cells = [];
  for (let c = 1; c <= 5; c++) cells.push([6, c]);
  for (let r = 5; r >= 0; r--) cells.push([r, 6]);
  cells.push([0, 7], [0, 8]);
  for (let r = 1; r <= 5; r++) cells.push([r, 8]);
  for (let c = 9; c <= 14; c++) cells.push([6, c]);
  cells.push([7, 14], [8, 14]);
  for (let c = 13; c >= 9; c--) cells.push([8, c]);
  for (let r = 9; r <= 14; r++) cells.push([r, 8]);
  cells.push([14, 7], [14, 6]);
  for (let r = 13; r >= 9; r--) cells.push([r, 6]);
  for (let c = 5; c >= 0; c--) cells.push([8, c]);
  cells.push([7, 0], [6, 0]);
  return cells;
})();

function drawLudo(ctx, w, h, t) {
  const bg = ctx.createRadialGradient(w * 0.36, h * 0.45, 12, w * 0.36, h * 0.45, w * 0.78);
  bg.addColorStop(0, '#14261f');
  bg.addColorStop(0.55, '#091313');
  bg.addColorStop(1, '#04070c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const palette = {
    red: '#ff6b5e',
    green: '#58cf8a',
    yellow: '#ffd75e',
    blue: '#5aa9ff',
  };
  const order = ['red', 'green', 'yellow', 'blue'];
  const size = 232;
  const bx = 18;
  const by = (h - size) / 2;
  const cell = size / 15;

  // Papan dasar krem gelap dengan bingkai hijau lembut.
  ctx.save();
  ctx.shadowColor = 'rgba(88, 207, 138, 0.35)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#e9e2cf';
  rr(ctx, bx, by, size, size, 8);
  ctx.fill();
  ctx.restore();

  const cellX = (c) => bx + c * cell;
  const cellY = (r) => by + r * cell;
  const cellCenter = (r, c) => ({ x: cellX(c) + cell / 2, y: cellY(r) + cell / 2 });

  // Empat basis sudut: hijau kiri-atas, kuning kanan-atas, merah kiri-bawah, biru kanan-bawah.
  const bases = [
    { r: 0, c: 0, color: palette.green },
    { r: 0, c: 9, color: palette.yellow },
    { r: 9, c: 0, color: palette.red },
    { r: 9, c: 9, color: palette.blue },
  ];
  for (const base of bases) {
    ctx.fillStyle = base.color;
    ctx.fillRect(cellX(base.c), cellY(base.r), cell * 6, cell * 6);
    ctx.fillStyle = '#f5efdf';
    rr(ctx, cellX(base.c + 1), cellY(base.r + 1), cell * 4, cell * 4, 5);
    ctx.fill();
    ctx.fillStyle = base.color;
    for (const [dr, dc] of [[1, 1], [1, 4], [4, 1], [4, 4]]) {
      const p = cellCenter(base.r + dr, base.c + dc);
      ctx.beginPath();
      ctx.arc(p.x, p.y, cell * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Jalur home stretch berwarna menuju tengah papan.
  const homes = {
    red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
    blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  };
  for (const color of order) {
    ctx.fillStyle = palette[color];
    for (const [r, c] of homes[color]) {
      ctx.fillRect(cellX(c) + 0.5, cellY(r) + 0.5, cell - 1, cell - 1);
    }
  }

  // Sel start berwarna dan bintang kecil di sel aman.
  for (const [r, c, color] of [
    [6, 1, palette.red],
    [1, 8, palette.green],
    [8, 13, palette.yellow],
    [13, 6, palette.blue],
  ]) {
    ctx.fillStyle = color;
    ctx.fillRect(cellX(c) + 0.5, cellY(r) + 0.5, cell - 1, cell - 1);
  }
  ctx.fillStyle = 'rgba(22, 34, 32, 0.55)';
  for (const [r, c] of [[2, 6], [6, 12], [12, 8], [8, 2], [0, 6], [6, 0], [14, 8], [8, 14]]) {
    const p = cellCenter(r, c);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Segitiga home di tengah papan.
  const cx = bx + size / 2;
  const cy = by + size / 2;
  const half = cell * 1.5;
  const tri = (color, points) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    ctx.lineTo(points[2], points[3]);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fill();
  };
  tri(palette.green, [cx - half, cy - half, cx + half, cy - half]);
  tri(palette.yellow, [cx + half, cy - half, cx + half, cy + half]);
  tri(palette.blue, [cx - half, cy + half, cx + half, cy + half]);
  tri(palette.red, [cx - half, cy - half, cx - half, cy + half]);
  ctx.fillStyle = '#f5efdf';
  ctx.beginPath();
  ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Garis grid 15x15 tipis di atas semua sel.
  ctx.strokeStyle = 'rgba(10, 20, 20, 0.2)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 15; i++) {
    const x = bx + i * cell;
    const y = by + i * cell;
    ctx.beginPath();
    ctx.moveTo(x, by);
    ctx.lineTo(x, by + size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.lineTo(bx + size, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(88, 207, 138, 0.5)';
  ctx.lineWidth = 1.5;
  rr(ctx, bx, by, size, size, 8);
  ctx.stroke();

  // Empat pion dot berputar mengelilingi ring sesuai waktu.
  for (let i = 0; i < 4; i++) {
    const color = palette[order[i]];
    const raw = (t * 2.25 + i * 13) % 52;
    const idx = Math.floor(raw);
    const frac = raw - idx;
    const a = LUDO_RING[idx];
    const b = LUDO_RING[(idx + 1) % 52];
    const pr = a[0] + (b[0] - a[0]) * frac;
    const pc = a[1] + (b[1] - a[1]) * frac;
    const px = bx + (pc + 0.5) * cell;
    const py = by + (pr + 0.5) * cell;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4 + i * 1.7);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(px + 1.2, py + 2, 5.4, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.28 + pulse * 0.25;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, 5 + pulse * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f7f2e6';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Panel kanan: judul, dadu berubah angka, dan indikator giliran.
  const panelX = bx + size + (w - bx - size) / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eef7ff';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText('LUDO', panelX, 46);
  ctx.fillStyle = '#58cf8a';
  ctx.font = '500 9px "JetBrains Mono", monospace';
  ctx.fillText('4 PEMAIN', panelX, 62);

  const face = 1 + (Math.floor(t * 2.4) % 6);
  const spinPhase = (t * 2.4) % 1;
  const diceSize = 54;
  const dx = panelX;
  const dy = 124 - Math.sin(spinPhase * Math.PI) * 5;
  const pips = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(Math.sin(t * 4.8) * 0.09);
  ctx.shadowColor = 'rgba(88, 207, 138, 0.45)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#f5efdf';
  rr(ctx, -diceSize / 2, -diceSize / 2, diceSize, diceSize, 10);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(9, 13, 22, 0.25)';
  ctx.lineWidth = 1.5;
  rr(ctx, -diceSize / 2, -diceSize / 2, diceSize, diceSize, 10);
  ctx.stroke();
  ctx.fillStyle = '#16241f';
  const step = diceSize * 0.27;
  for (const slot of pips[face]) {
    const gx = (slot % 3) - 1;
    const gy = Math.floor(slot / 3) - 1;
    ctx.beginPath();
    ctx.arc(gx * step, gy * step, 4.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const turnIdx = Math.floor(t * 1.3) % 4;
  const turnColor = palette[order[turnIdx]];
  for (let i = 0; i < 4; i++) {
    const active = i === turnIdx;
    const x = panelX + (i - 1.5) * 19;
    ctx.globalAlpha = active ? 1 : 0.5;
    ctx.fillStyle = palette[order[i]];
    ctx.beginPath();
    ctx.arc(x, 188, active ? 6.4 : 4.6, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = '#f5efdf';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = turnColor;
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillText(`${order[turnIdx].toUpperCase()} JALAN`, panelX, 214);
  ctx.fillStyle = 'rgba(238, 247, 255, 0.55)';
  ctx.font = '500 8px "JetBrains Mono", monospace';
  ctx.fillText('SPASI = DADU', panelX, 238);
  ctx.textAlign = 'left';

  drawScanlines(ctx, w, h);
}

// Ular Tangga: papan 10x10, dadu bergoyang, pion melompat kotak.
function drawUlar(ctx, w, h, t) {
  // Latar kayu hangat: dinding coklat + serat kayu.
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#241609');
  bg.addColorStop(1, '#3a2410');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120, 80, 44, 0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    const y0 = (i / 14) * h + Math.sin(i * 2.3) * 4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const y = y0 + Math.sin(x * 0.02 + i) * 3;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Papan miring isometrik: grid 10x10 warna bergantian.
  const cell = Math.min(w, h) / 13;
  const bw = cell * 10;
  const bx0 = (w - bw) / 2;
  const by0 = (h - bw) / 2 + 4;
  const skew = 0.18; // biar terasa 3D miring
  const col = (c, r) => {
    const shade = (c + r) % 2 === 0;
    const base = shade ? '#e8d8a8' : '#b8845a';
    const start = c === 0 && r === 9;
    const end = c === 9 && r === 0;
    return start ? '#8aa860' : end ? '#d8a84e' : base;
  };
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      const x = bx0 + c * cell;
      const y = by0 + r * cell + Math.sin((c + r) * 0.7 + t * 0.6) * 1.2;
      ctx.fillStyle = col(c, r);
      ctx.beginPath();
      ctx.moveTo(x, y + cell * skew);
      ctx.lineTo(x + cell, y);
      ctx.lineTo(x + cell, y + cell * (1 - skew));
      ctx.lineTo(x, y + cell);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Nomor kotak (hint ular tangga).
  ctx.fillStyle = 'rgba(60, 40, 25, 0.55)';
  ctx.font = `500 ${Math.max(5, cell * 0.22)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      const n = 100 - r * 10 - c; // boustrophedon klasik
      if (n % 7 === 0 || n === 100) {
        const x = bx0 + c * cell + cell / 2;
        const y = by0 + r * cell + cell * 0.55 + Math.sin((c + r) * 0.7 + t * 0.6) * 1.2;
        ctx.fillText(String(n), x, y);
      }
    }
  }

  // Ular: kurva S meliuk di papan.
  const snake = (x0, y0, len, phase, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(3, cell * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= len; i++) {
      const p = i / len;
      const x = x0 + Math.sin(p * 6 + t * 1.4 + phase) * cell * 1.6;
      const y = y0 + p * cell * 4 + Math.sin(p * 3 + t) * 2;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // kepala
    const hx = x0 + Math.sin(t * 1.4 + phase) * cell * 1.6;
    const hy = y0 + Math.sin(t) * 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(3.5, cell * 0.22), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d2b3a';
    ctx.beginPath();
    ctx.arc(hx - cell * 0.07, hy - 1, Math.max(1, cell * 0.06), 0, Math.PI * 2);
    ctx.arc(hx + cell * 0.07, hy - 1, Math.max(1, cell * 0.06), 0, Math.PI * 2);
    ctx.fill();
  };
  snake(bx0 + cell * 2, by0 + cell * 2.2, 10, 0.4, '#4fae6a');
  snake(bx0 + cell * 7, by0 + cell * 1.6, 9, 2.2, '#d06a3c');

  // Tangga: dua garis sejajar + anak tangga.
  const ladder = (x0, y0, x1, y1) => {
    ctx.strokeStyle = 'rgba(240, 220, 170, 0.9)';
    ctx.lineWidth = Math.max(2, cell * 0.09);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.moveTo(x0 + cell * 0.35, y0 + 2);
    ctx.lineTo(x1 + cell * 0.35, y1 + 2);
    ctx.stroke();
    const steps = 5;
    for (let i = 1; i < steps; i++) {
      const p = i / steps;
      const ax = x0 + (x1 - x0) * p;
      const ay = y0 + (y1 - y0) * p;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + cell * 0.35, ay + 2);
      ctx.stroke();
    }
  };
  ladder(bx0 + cell * 1.2, by0 + cell * 8, bx0 + cell * 3.2, by0 + cell * 3.5);
  ladder(bx0 + cell * 6.4, by0 + cell * 8.6, bx0 + cell * 8.4, by0 + cell * 4.2);

  // Pion: melompat antar kotak (hop).
  const hop = Math.abs(Math.sin(t * 2.2));
  const px = bx0 + cell * 5 + Math.cos(t * 0.5) * cell * 2;
  const py = by0 + cell * 5 + Math.sin(t * 0.7) * cell * 2;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(px, py + cell * 0.32, cell * 0.2 * (1 - hop * 0.4), cell * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8e2d0';
  ctx.beginPath();
  ctx.arc(px, py - hop * cell * 0.35, cell * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b04a4a';
  ctx.beginPath();
  ctx.arc(px, py - hop * cell * 0.35 - cell * 0.14, cell * 0.09, 0, Math.PI * 2);
  ctx.fill();

  // Dadu kecil di pojok: face berganti saat "diguling".
  const die = (6 - Math.floor(t * 1.2) % 6) || 6;
  const dx = w - 26;
  const dy = h - 26;
  ctx.fillStyle = '#f4efe2';
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  rr(ctx, dx - 9, dy - 9, 18, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2e3a2e';
  const dots = { 1: [[0, 0]], 2: [[-3, -3], [3, 3]], 3: [[-3, -3], [0, 0], [3, 3]], 4: [[-3, -3], [3, -3], [-3, 3], [3, 3]], 5: [[-3, -3], [3, -3], [0, 0], [-3, 3], [3, 3]], 6: [[-3, -3.2], [3, -3.2], [-3, 0], [3, 0], [-3, 3.2], [3, 3.2]] }[die] || [];
  for (const [ox, oy] of dots) {
    ctx.beginPath();
    ctx.arc(dx + ox, dy + oy, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'left';

  drawScanlines(ctx, w, h);
}

// Ular Tangga V2: kerangka sama seperti Ular Tangga + ikon kotak spesial v2.
const V2_PORTALS = [15, 85, 52, 32, 88, 12, 38, 68];
const V2_TRAMPS = [22, 47, 71, 93];
const V2_TRAPS = [9, 34, 58, 82];
const V2_STARS = [6, 29, 55, 77, 96];
const V2_LINE = [15, 85, 52, 32, 88, 12, 38, 68];

function drawUlarV2(ctx, w, h, t) {
  drawUlar(ctx, w, h, t);

  const cell = Math.min(w, h) / 13;
  const bw = cell * 10;
  const bx0 = (w - bw) / 2;
  const by0 = (h - bw) / 2 + 4;
  const cellPos = (n) => {
    const r = Math.floor((100 - n) / 10);
    const c = (100 - n) % 10;
    return {
      x: bx0 + c * cell + cell / 2,
      y: by0 + r * cell + cell * 0.62 + Math.sin((c + r) * 0.7 + t * 0.6) * 1.2,
    };
  };

  // Garis putus-putus ungu antar pasangan portal.
  ctx.save();
  ctx.strokeStyle = 'rgba(214, 164, 255, 0.85)';
  ctx.lineWidth = Math.max(1, cell * 0.07);
  ctx.setLineDash([cell * 0.28, cell * 0.2]);
  ctx.beginPath();
  for (let i = 0; i < V2_LINE.length; i += 2) {
    const a = cellPos(V2_LINE[i]);
    const b = cellPos(V2_LINE[i + 1]);
    const mx = (a.x + b.x) / 2;
    const my = Math.min(a.y, b.y) - cell * 1.1;
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
  }
  ctx.stroke();
  ctx.restore();

  // Ikon kotak spesial.
  const glyph = (n, sym, color) => {
    const p = cellPos(n);
    ctx.fillStyle = color;
    ctx.font = `700 ${Math.max(7, cell * 0.4)}px "Space Grotesk", "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sym, p.x, p.y);
  };
  ctx.save();
  for (const n of V2_PORTALS) glyph(n, 'O', '#f3d1ff');
  for (const n of V2_TRAMPS) glyph(n, '^', '#0c3b1f');
  for (const n of V2_TRAPS) glyph(n, 'v', '#5c1414');
  for (const n of V2_STARS) glyph(n, '*', '#8a5a00');
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawJaringan(ctx, w, h, t) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#070c1e');
  bg.addColorStop(0.55, '#0c132a');
  bg.addColorStop(1, '#160f2c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Bintang ruang angkasa
  for (let i = 0; i < 36; i++) {
    const sx = (i * 97.3) % w;
    const sy = (i * 53.7) % h;
    ctx.globalAlpha = 0.3 + 0.45 * Math.sin(t * 1.8 + i);
    ctx.fillStyle = i % 5 === 0 ? '#ffe4b5' : '#dff2ff';
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  const cols = 4;
  const rows = 4;
  const cell = Math.min(w, h) * 0.155;
  const gap = cell * 0.13;
  const step = cell + gap;
  const startX = (w - (cols * step - gap)) / 2;
  const startY = (h - (rows * step - gap)) / 2;

  // Tray papan kayu walnut
  ctx.fillStyle = '#4d2f1a';
  rr(ctx, startX - gap * 1.1, startY - gap * 1.1, cols * step + gap * 1.2, rows * step + gap * 1.2, cell * 0.22);
  ctx.fill();
  ctx.strokeStyle = '#c48d43';
  ctx.lineWidth = Math.max(1.5, cell * 0.05);
  ctx.stroke();

  const layout = [
    [6, 10, 12, 0],
    [5, 0, 5, 4],
    [3, 10, 13, 5],
    [0, 2, 9, 1],
  ];
  const lit = new Set(['0,0', '1,0', '2,0', '2,1', '2,2', '1,2', '0,2', '0,1']);
  const pulse = 0.78 + 0.22 * Math.sin(t * 3.2);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = startX + c * step;
      const y = startY + r * step;
      const m = layout[r][c];
      const isLit = lit.has(`${r},${c}`);
      const isLocked = r === 1 && c === 2;

      ctx.fillStyle = !m ? '#341e11' : isLocked ? '#7d4f2c' : '#c79660';
      rr(ctx, x, y, cell, cell, cell * 0.15);
      ctx.fill();
      ctx.strokeStyle = isLocked ? '#e6b45f' : 'rgba(46,26,12,0.5)';
      ctx.lineWidth = Math.max(1, cell * 0.04);
      ctx.stroke();

      if (m) {
        const cx = x + cell / 2;
        const cy = y + cell / 2;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2, cell * 0.18);
        ctx.strokeStyle = isLit ? `rgba(54,236,255,${pulse})` : 'rgba(74,61,54,0.92)';
        if (isLit) {
          ctx.shadowColor = '#36ecff';
          ctx.shadowBlur = cell * 0.28;
        }
        ctx.beginPath();
        if (m & 1) { ctx.moveTo(cx, cy); ctx.lineTo(cx, y + cell * 0.08); }
        if (m & 2) { ctx.moveTo(cx, cy); ctx.lineTo(x + cell * 0.92, cy); }
        if (m & 4) { ctx.moveTo(cx, cy); ctx.lineTo(cx, y + cell * 0.92); }
        if (m & 8) { ctx.moveTo(cx, cy); ctx.lineTo(x + cell * 0.08, cy); }
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  const sx = startX + cell / 2;
  const sy = startY + cell / 2;
  ctx.fillStyle = '#36ecff';
  ctx.beginPath();
  ctx.arc(sx, sy, cell * 0.2, 0, Math.PI * 2);
  ctx.fill();

  const tx = startX + 3 * step + cell / 2;
  const ty = startY + 3 * step + cell / 2;
  ctx.fillStyle = '#ffc95e';
  ctx.beginPath();
  ctx.arc(tx, ty, cell * 0.19, 0, Math.PI * 2);
  ctx.fill();
  drawScanlines(ctx, w, h);
}

function drawTumpuk(ctx, w, h, t) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#070c1e');
  bg.addColorStop(0.55, '#0e152e');
  bg.addColorStop(1, '#1a1030');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Bintang
  for (let i = 0; i < 36; i++) {
    const sx = (i * 97.3) % w;
    const sy = (i * 53.7) % h;
    ctx.globalAlpha = 0.28 + 0.45 * Math.sin(t * 1.9 + i);
    ctx.fillStyle = i % 5 === 0 ? '#ffe4b5' : '#dff2ff';
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  const layers = [
    { width: 0.46, color: '#7c4829' },
    { width: 0.42, color: '#9d6238' },
    { width: 0.39, color: '#b57b48' },
    { width: 0.34, color: '#c99762' },
    { width: 0.32, color: '#d6ac76' },
  ];
  const blockH = h * 0.095;
  const cx = w * 0.5;
  const baseY = h * 0.84;

  layers.forEach((l, i) => {
    const bw = w * l.width;
    const y = baseY - i * (blockH + 2);
    ctx.fillStyle = l.color;
    rr(ctx, cx - bw / 2, y - blockH, bw, blockH, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,232,196,0.22)';
    ctx.fillRect(cx - bw / 2 + 4, y - blockH + 2, bw - 8, 3);
  });

  // Balok meluncur di atas menara
  const slideX = cx + Math.sin(t * 2.1) * (w * 0.22);
  const topY = baseY - layers.length * (blockH + 2) - blockH;
  const mw = w * 0.32;
  ctx.fillStyle = '#f0be67';
  rr(ctx, slideX - mw / 2, topY, mw, blockH, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,244,214,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawScanlines(ctx, w, h);
}

const SCREEN_DRAWERS = {
  berlayar: drawBerlayar,
  galaxy: drawGalaxy,
  melayang: drawMelayang,
  ludo: drawLudo,
  'ular-v2': drawUlarV2,
  jaringan: drawJaringan,
  tumpuk: drawTumpuk,
};
export { SCREEN_DRAWERS };

/* ------------------------------------------------------------------ */
/* Texture pendukung                                                   */
/* ------------------------------------------------------------------ */

// Background galaxy statis (sama tema dengan ludo): nebula + bintang.
function makeGalaxyTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, '#050716');
  grad.addColorStop(0.5, '#0a0f2e');
  grad.addColorStop(1, '#12082a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 1024);

  const nebulae = [
    [260, 300, 340, 'rgba(88, 60, 200, 0.20)'],
    [720, 220, 300, 'rgba(40, 90, 220, 0.16)'],
    [520, 640, 380, 'rgba(150, 50, 180, 0.12)'],
    [140, 760, 260, 'rgba(30, 140, 200, 0.10)'],
  ];
  for (const [x, y, r, col] of nebulae) {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 1024, 1024);
  }

  for (let i = 0; i < 320; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = Math.random() * 1.4 + 0.3;
    const a = 0.3 + Math.random() * 0.6;
    g.fillStyle = `rgba(200, 220, 255, ${a})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 700;
    const r = 2 + Math.random() * 2.5;
    const rg = g.createRadialGradient(x, y, 0, x, y, r * 4);
    rg.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    rg.addColorStop(0.3, 'rgba(180, 210, 255, 0.5)');
    rg.addColorStop(1, 'rgba(180, 210, 255, 0)');
    g.fillStyle = rg;
    g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    g.strokeStyle = 'rgba(220, 235, 255, 0.55)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x - r * 3.5, y);
    g.lineTo(x + r * 3.5, y);
    g.moveTo(x, y - r * 3.5);
    g.lineTo(x, y + r * 3.5);
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * 900;
    const y = Math.random() * 400;
    const len = 40 + Math.random() * 70;
    const lg = g.createLinearGradient(x, y, x + len, y + len * 0.35);
    lg.addColorStop(0, 'rgba(255, 255, 255, 0)');
    lg.addColorStop(0.7, 'rgba(200, 225, 255, 0.5)');
    lg.addColorStop(1, 'rgba(255, 255, 255, 0.9)');
    g.strokeStyle = lg;
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + len * 0.35);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRadialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.45)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMarqueeTexture(def) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d');
  const paint = () => {
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, 512, 112);
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(0.5, `${def.accent}40`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 112);

    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 500, 100);
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, 14, 484, 84);
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = def.accent;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fff8ea';
    try {
      ctx.letterSpacing = '3px';
    } catch {}
    const title = def.title.toUpperCase();
    let size = 46;
    ctx.font = `700 ${size}px "Space Grotesk", "Inter", sans-serif`;
    while (size > 22 && ctx.measureText(title).width > 444) {
      size -= 2;
      ctx.font = `700 ${size}px "Space Grotesk", "Inter", sans-serif`;
    }
    ctx.fillText(title, 256, 47);
    ctx.shadowBlur = 0;
    ctx.fillStyle = def.accent;
    try {
      ctx.letterSpacing = '4px';
    } catch {}
    let subSize = 12;
    ctx.font = `600 ${subSize}px "JetBrains Mono", monospace`;
    while (subSize > 8 && ctx.measureText(def.marqueeSub).width > 456) {
      subSize -= 1;
      ctx.font = `600 ${subSize}px "JetBrains Mono", monospace`;
    }
    ctx.fillText(def.marqueeSub, 256, 86);
  };
  paint();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData = { paint, ctx };
  return tex;
}

function makeWallSignTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 1024, 256);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 190px "Space Grotesk", "Inter", sans-serif';
  try {
    ctx.letterSpacing = '26px';
  } catch {}
  ctx.shadowColor = '#35f2ff';
  ctx.shadowBlur = 42;
  ctx.strokeStyle = '#35f2ff';
  ctx.lineWidth = 5;
  ctx.strokeText('ARCADE', 512, 128);
  ctx.shadowColor = '#ff3d9a';
  ctx.shadowBlur = 26;
  ctx.fillStyle = 'rgba(255, 233, 248, 0.92)';
  ctx.fillText('ARCADE', 512, 128);
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#ff3d9a';
  ctx.lineWidth = 3;
  ctx.strokeText('ARCADE', 512, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWallTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 512; i += 64) {
    const g = ctx.createLinearGradient(i, 0, i + 64, 0);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.035)');
    g.addColorStop(0.5, 'rgba(0, 0, 0, 0.08)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
    ctx.fillStyle = g;
    ctx.fillRect(i, 0, 64, 512);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(i, 0, 2, 512);
  }
  ctx.fillStyle = 'rgba(120, 170, 255, 0.05)';
  for (let y = 0; y < 512; y += 8) ctx.fillRect(0, y, 512, 1);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Kabinet arcade                                                      */
/* ------------------------------------------------------------------ */

const GEO = {
  kick: new RoundedBoxGeometry(1.08, 0.09, 0.7, 2, 0.02),
  lower: new RoundedBoxGeometry(1.1, 0.92, 0.72, 4, 0.035),
  upper: new RoundedBoxGeometry(1.14, 0.98, 0.62, 4, 0.035),
  marqueeBox: new RoundedBoxGeometry(1.16, 0.3, 0.3, 3, 0.03),
  cap: new RoundedBoxGeometry(1.22, 0.09, 0.48, 3, 0.03),
  bezel: new RoundedBoxGeometry(1.0, 0.8, 0.06, 3, 0.03),
  coinDoor: new RoundedBoxGeometry(0.44, 0.42, 0.03, 2, 0.012),
  deck: new RoundedBoxGeometry(1.18, 0.15, 0.64, 3, 0.03),
  strip: new THREE.BoxGeometry(1, 1, 1),
};

const UI_SHIELD = 'a, button, .card, .idebox-btn, .topbar, .hero-copy, main, .foot';

function createCabinet(def, index, shared) {
  const { floorGlowTex, contactTex } = shared;
  const group = new THREE.Group();
  const accent = new THREE.Color(def.accent);
  const accentBright = accent.clone().multiplyScalar(1.75);
  const glowMats = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x141a2c,
    metalness: 0.55,
    roughness: 0.4,
  });
  const bodyMatSide = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x1c2540).lerp(accent, 0.18),
    metalness: 0.5,
    roughness: 0.45,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x080b14,
    metalness: 0.35,
    roughness: 0.5,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x232c45).lerp(accent, 0.12),
    metalness: 0.4,
    roughness: 0.36,
  });
  const glowMat = (brightness = 1) => {
    const m = new THREE.MeshBasicMaterial({
      color: accentBright.clone().multiplyScalar(brightness),
      toneMapped: false,
      fog: false,
    });
    m.userData.baseColor = m.color.clone();
    glowMats.push(m);
    return m;
  };
  const btnGlowMat = (color, brightness = 1.1) => {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(brightness),
      toneMapped: false,
      fog: false,
    });
    m.userData.baseColor = m.color.clone();
    glowMats.push(m);
    return m;
  };

  const add = (geo, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Badan
  add(GEO.kick, darkMat, 0, 0.045, 0);
  add(GEO.lower, bodyMat, 0, 0.52, 0);
  add(GEO.upper, bodyMatSide, 0, 1.63, -0.06);
  add(GEO.cap, bodyMat, 0, 2.375, -0.02);
  add(GEO.marqueeBox, darkMat, 0, 2.22, -0.01);

  // Strips aksen samping
  const lowerStripeL = add(GEO.strip, glowMat(0.9), -0.556, 0.55, 0.14);
  lowerStripeL.scale.set(0.012, 0.62, 0.06);
  lowerStripeL.castShadow = false;
  const lowerStripeR = add(GEO.strip, glowMat(0.9), 0.556, 0.55, 0.14);
  lowerStripeR.scale.set(0.012, 0.62, 0.06);
  lowerStripeR.castShadow = false;
  const upperStripeL = add(GEO.strip, glowMat(0.75), -0.578, 1.63, 0.12);
  upperStripeL.scale.set(0.012, 0.68, 0.05);
  upperStripeL.castShadow = false;
  const upperStripeR = add(GEO.strip, glowMat(0.75), 0.578, 1.63, 0.12);
  upperStripeR.scale.set(0.012, 0.68, 0.05);
  upperStripeR.castShadow = false;

  // Underside glow menuju lantai
  const underGlow = add(GEO.strip, glowMat(1.2), 0, 0.125, 0.36);
  underGlow.scale.set(0.9, 0.022, 0.02);
  underGlow.castShadow = false;

  // Layar + bezel
  add(GEO.bezel, darkMat, 0, 1.7, 0.275);
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 384;
  screenCanvas.height = 288;
  const screenCtx = screenCanvas.getContext('2d');
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 4;
  const screenMat = new THREE.MeshBasicMaterial({
    map: screenTex,
    toneMapped: false,
    fog: false,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.62), screenMat);
  screen.position.set(0, 1.71, 0.307);
  group.add(screen);

  // Marquee
  const marqueeTex = makeMarqueeTexture(def);
  const marqueeMat = new THREE.MeshBasicMaterial({
    map: marqueeTex,
    toneMapped: false,
    fog: false,
  });
  const marquee = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.225), marqueeMat);
  marquee.position.set(0, 2.22, 0.146);
  group.add(marquee);

  // Panel kontrol
  const deckGroup = new THREE.Group();
  deckGroup.position.set(0, 1.11, 0.1);
  deckGroup.rotation.x = 0.3;
  group.add(deckGroup);

  const deck = new THREE.Mesh(GEO.deck, deckMat);
  deck.castShadow = true;
  deck.receiveShadow = true;
  deckGroup.add(deck);

  const deckLip = new THREE.Mesh(GEO.strip, glowMat(1.0));
  deckLip.scale.set(1.06, 0.02, 0.02);
  deckLip.position.set(0, -0.075, 0.315);
  deckGroup.add(deckLip);

  // Joystick
  const joyBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.022, 20), darkMat);
  joyBase.position.set(-0.3, 0.086, 0.04);
  deckGroup.add(joyBase);
  const joyStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.02, 0.15, 14),
    new THREE.MeshStandardMaterial({ color: 0x9aa3b5, metalness: 0.8, roughness: 0.28 }),
  );
  joyStem.position.set(-0.3, 0.16, 0.035);
  joyStem.rotation.x = -0.18;
  joyStem.castShadow = true;
  deckGroup.add(joyStem);
  const joyBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 24, 18),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ff3d6e').lerp(accent, 0.25),
      metalness: 0.15,
      roughness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      emissive: accent.clone().multiplyScalar(0.25),
    }),
  );
  joyBall.position.set(-0.3, 0.245, 0.012);
  joyBall.castShadow = true;
  deckGroup.add(joyBall);

  // Tombol-tombol
  const buttonGeo = new THREE.CylinderGeometry(0.047, 0.05, 0.034, 20);
  const buttonColors = [def.accent, '#ff3d9a', '#35f2ff'];
  buttonColors.forEach((color, i) => {
    const btn = new THREE.Mesh(buttonGeo, btnGlowMat(color, 1.05));
    btn.position.set(0.08 + i * 0.14, 0.088, 0.045 - i * 0.012);
    deckGroup.add(btn);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.012, 20), darkMat);
    ring.position.set(btn.position.x, 0.078, btn.position.z);
    deckGroup.add(ring);
  });

  // Pintu koin
  add(GEO.coinDoor, darkMat, 0, 0.58, 0.362);
  const slotMat = glowMat(1.05);
  for (const sx of [-0.085, 0.085]) {
    const slot = add(GEO.strip, slotMat, sx, 0.64, 0.382);
    slot.scale.set(0.026, 0.08, 0.012);
    slot.castShadow = false;
  }
  const coinBar = add(GEO.strip, glowMat(0.8), 0, 0.47, 0.382);
  coinBar.scale.set(0.18, 0.012, 0.01);
  coinBar.castShadow = false;

  // Halo di dinding belakang
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    new THREE.MeshBasicMaterial({
      map: shared.haloTex,
      color: accent.clone().multiplyScalar(0.55),
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  halo.position.set(0, 1.85, -3.14 - (def.z ?? 0));
  halo.userData.isHalo = true;
  halo.userData.noPick = true;
  group.add(halo);

  // Cahaya aksen di depan layar
  const light = new THREE.PointLight(accent, 2.4, 3.4, 2);
  light.position.set(0, 1.75, 0.85);
  group.add(light);

  // Pantulan cahaya di lantai
  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.8),
    new THREE.MeshBasicMaterial({
      map: floorGlowTex,
      color: accent.clone().multiplyScalar(0.75),
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(0, 0.006, 0.95);
  floorGlow.userData.noPick = true;
  group.add(floorGlow);

  // Bayangan kontak
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.35),
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      color: 0x000000,
      toneMapped: false,
      fog: false,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.004, 0.12);
  contact.userData.noPick = true;
  group.add(contact);

  const baseZ = def.z ?? 0;
  const baseRotY = def.rotY ?? 0;
  group.position.set(def.x, 0, baseZ);
  group.rotation.y = baseRotY;

  const state = {
    id: def.id,
    group,
    light,
    glowMats,
    halo,
    floorGlow,
    baseZ,
    baseRotY,
    baseX: def.x,
    highlight: 0,
    screenCanvas,
    screenCtx,
    screenTex,
    marqueeTex,
    order: index,
  };

  group.traverse((obj) => {
    if (obj.isMesh && !obj.userData.isHalo && !obj.userData.noPick) obj.userData.cabinetId = def.id;
  });

  return state;
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export function initHubScene({ canvas, shell, games, reducedMotion = false }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x04050f, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = makeGalaxyTexture();
  scene.fog = new THREE.FogExp2(0x0a0f2e, 0.03);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  const camBase = new THREE.Vector3(-2.05, 2.4, 9.6);
  const targetBase = new THREE.Vector3(-2.05, 2.0, 0);
  const lookAt = targetBase.clone();
  camera.position.copy(camBase);
  camera.lookAt(lookAt);

  // Lingkungan PMREM neon untuk refleksi PBR
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x05060f);
  const envCard = (color, pos, rot, scale) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    envScene.add(mesh);
  };
  envCard(new THREE.Color('#35f2ff').multiplyScalar(2.4), [-6, 2, 0], [0, Math.PI / 2, 0], [10, 6, 1]);
  envCard(new THREE.Color('#ff3d9a').multiplyScalar(2.0), [6, 2.4, -1], [0, -Math.PI / 2, 0], [10, 6, 1]);
  envCard(new THREE.Color('#ffb15c').multiplyScalar(1.8), [0, 2.2, 7], [0, Math.PI, 0], [8, 5, 1]);
  envCard(new THREE.Color('#bfe8ff').multiplyScalar(2.8), [0, 7, 0], [Math.PI / 2, 0, 0], [12, 3, 1]);
  envCard(new THREE.Color('#1b2a55'), [0, -4, 0], [-Math.PI / 2, 0, 0], [20, 20, 1]);
  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;
  envScene.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  pmrem.dispose();

  // Lantai reflektif
  const reflector = new Reflector(new THREE.PlaneGeometry(36, 30), {
    clipBias: 0.004,
    textureWidth: 1024,
    textureHeight: 640,
    color: 0x1a2336,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;
  reflector.visible = false; // bg galaxy: lantai tidak dipakai
  scene.add(reflector);

  // Dinding belakang (galaxy bg: dinding + neon disembunyikan, tetap dibuat
  // biar struktur render tidak berubah).
  const wallTex = makeWallTexture();
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 11),
    new THREE.MeshStandardMaterial({
      map: wallTex,
      color: 0x8a97b8,
      roughness: 0.82,
      metalness: 0.15,
      envMapIntensity: 0.4,
    }),
  );
  wall.position.set(0, 2.2, -3.2);
  wall.receiveShadow = true;
  wall.visible = false;
  scene.add(wall);

  const wallTrim = new THREE.Mesh(
    new THREE.BoxGeometry(26, 0.12, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x0b0f1c, metalness: 0.6, roughness: 0.4 }),
  );
  wallTrim.position.set(0, 0.06, -3.08);
  wallTrim.visible = false;
  scene.add(wallTrim);

  // Neon dinding
  const neonMatCyan = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#35f2ff').multiplyScalar(1.9),
    toneMapped: false,
    fog: false,
  });
  const neonMatPink = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff3d9a').multiplyScalar(1.9),
    toneMapped: false,
    fog: false,
  });
  const tubeGeo = new THREE.CylinderGeometry(0.026, 0.026, 3.5, 12);
  for (const [x, mat] of [
    [-2.95, neonMatCyan],
    [2.95, neonMatPink],
    [-4.15, neonMatPink],
    [4.15, neonMatCyan],
  ]) {
    const tube = new THREE.Mesh(tubeGeo, mat);
    tube.position.set(x, 2.25, -3.12);
    tube.visible = false;
    scene.add(tube);
  }
  const baseNeon = new THREE.Mesh(
    new THREE.BoxGeometry(11.8, 0.035, 0.035),
    neonMatCyan,
  );
  baseNeon.position.set(0, 0.18, -3.1);
  baseNeon.visible = false;
  scene.add(baseNeon);

  // Sign ARCADE di dinding
  const signTex = makeWallSignTexture();
  const signMat = new THREE.MeshBasicMaterial({
    map: signTex,
    transparent: true,
    toneMapped: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.86,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), signMat);
  sign.position.set(0, 3.75, -3.1);
  sign.visible = false;
  scene.add(sign);
  const signGlow = new THREE.PointLight(0x6fe6ff, 8, 9, 2);
  signGlow.position.set(0, 3.5, -2.2);
  signGlow.visible = false;
  scene.add(signGlow);

  // Kabinet-kabinet
  const shared = {
    haloAll: null,
    halo: makeRadialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'),
    halo2: null,
    floorGlowTex: makeRadialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'),
    contactTex: makeRadialTexture('rgba(0,0,0,0.92)', 'rgba(0,0,0,0)'),
  };
  shared.haloTex = makeRadialTexture('rgba(255,255,255,0.85)', 'rgba(255,255,255,0)');

  // Tata letak otomatis untuk jumlah game berapa pun; `layout` hanya untuk
  // menimpa posisi game tertentu bila perlu.
  const layout = {
    berlayar: { x: -2.15, z: -0.38, rotY: 0.17 },
    galaxy: { x: 0, z: 0.16, rotY: 0 },
    melayang: { x: 2.15, z: -0.38, rotY: -0.17 },
  };
  const count = games.length;
  const spacing = count <= 3 ? 2.15 : Math.max(1.55, 5.85 / (count - 1));
  const mid = (count - 1) / 2;
  const xMax = Math.max(mid * spacing, 0.001);
  const autoPos = (i) => {
    const x = (i - mid) * spacing;
    const t = Math.abs(x) / xMax;
    return { x, z: 0.16 - t * 0.54, rotY: -(x / xMax) * 0.17 };
  };
  const useLayout = count <= 3;
  const defs = games.map((g, i) => ({
    id: g.id,
    title: g.title,
    accent: ACCENTS[g.id] || g.accent || '#35f2ff',
    marqueeSub: g.tag ? `${g.tag.toUpperCase()} · INSERT COIN` : 'INSERT COIN',
    href: g.href,
    ...((useLayout && layout[g.id]) || autoPos(i)),
  }));

  const cabinets = defs.map((def, i) => createCabinet(def, i, shared));
  cabinets.forEach((c) => {
    c.group.visible = false; // galaxy bg: kabinet disembunyikan
    scene.add(c.group);
  });

  // Lampu utama
  scene.add(new THREE.HemisphereLight(0x2b3f74, 0x04050f, 0.5));

  const keySpot = new THREE.SpotLight(0xd8ecff, 175, 18, 0.7, 0.75, 2);
  keySpot.position.set(-0.8, 5.4, 4.6);
  keySpot.target.position.set(-0.5, 1.2, -0.4);
  keySpot.castShadow = true;
  keySpot.shadow.mapSize.set(1024, 1024);
  keySpot.shadow.camera.near = 1;
  keySpot.shadow.camera.far = 16;
  keySpot.shadow.bias = -0.0006;
  keySpot.shadow.normalBias = 0.02;
  scene.add(keySpot, keySpot.target);

  const rimSpot = new THREE.SpotLight(0x8f7dff, 85, 16, 0.7, 0.9, 2);
  rimSpot.position.set(-4.6, 4.8, 3.2);
  rimSpot.target.position.set(-2, 1.4, -0.5);
  scene.add(rimSpot, rimSpot.target);

  const warmFill = new THREE.PointLight(0xffa25c, 7, 10, 2);
  warmFill.position.set(3.9, 2.6, 3.0);
  scene.add(warmFill);

  // Kerucut cahaya volumetrik
  const coneMat = (accent) => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(accent) },
        uOpacity: { value: 0.105 },
        uHeight: { value: 5.2 },
      },
      vertexShader: /* glsl */ `
        varying float vY;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        uniform float uHeight;
        void main() {
          vY = position.y / uHeight + 0.5;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalV = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vY;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        void main() {
          float vertical = pow(clamp(vY, 0.0, 1.0), 1.7);
          float edge = pow(clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0), 1.5);
          float alpha = vertical * edge * uOpacity;
          gl_FragColor = vec4(uColor * (0.65 + vertical * 0.9), alpha);
        }
      `,
    });
  };
  for (const c of cabinets) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.45, 5.2, 36, 1, true), coneMat(c.halo.material.color.getHex()));
    cone.position.set(c.group.position.x, 2.6, c.group.position.z + 0.35);
    cone.renderOrder = 5;
    cone.visible = false; // galaxy bg: light cone tidak dipakai
    scene.add(cone);
  }

  // Debu di udara
  const dustCount = 170;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustPhase = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 11;
    dustPositions[i * 3 + 1] = 0.3 + Math.random() * 4.3;
    dustPositions[i * 3 + 2] = -2.5 + Math.random() * 6;
    dustPhase[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustTex = makeRadialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      size: 0.05,
      map: dustTex,
      color: 0xbfe4ff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
      fog: false,
    }),
  );
  scene.add(dust);

  // Composer + bloom
  const isSmall = window.matchMedia('(max-width: 820px)').matches;
  const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: isSmall ? 0 : 2,
  });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), isSmall ? 0.42 : 0.52, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ---------------- Interaksi ---------------- */

  const state = {
    activeId: null,
    hoverId: null,
    pointer: new THREE.Vector2(0, 0),
    pointerTarget: new THREE.Vector2(0, 0),
    pointerPx: new THREE.Vector2(0.5, 0.5),
    screenTimer: 0,
    time: 0.6,
    ready: false,
  };
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2(2, 2);
  let cabinetMeshes = [];
  let disposed = false;
  let rafId = 0;
  let last = performance.now();

  const refreshMeshes = () => {
    cabinetMeshes = [];
    for (const c of cabinets) {
      if (!c.group.visible) continue; // kabinet disembunyikan → tidak clickable
      c.group.traverse((o) => {
        if (o.isMesh && o.userData.cabinetId) cabinetMeshes.push(o);
      });
    }
  };
  refreshMeshes();

  const pickCabinet = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(cabinetMeshes, false);
    return hits.length ? hits[0].object.userData.cabinetId : null;
  };

  const onPointerMove = (e) => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    state.pointerPx.set(e.clientX / w, e.clientY / h);
    state.pointerTarget.set((e.clientX / w) * 2 - 1, (e.clientY / h) * 2 - 1);
    if (reducedMotion) return;
    const target = e.target instanceof Element ? e.target : null;
    const onUi = target?.closest(UI_SHIELD);
    state.hoverId = onUi ? null : pickCabinet(e.clientX, e.clientY);
    document.body.style.cursor = state.hoverId ? 'pointer' : '';
  };

  const onPointerLeave = () => {
    state.pointerTarget.set(0, 0);
    state.hoverId = null;
    document.body.style.cursor = '';
  };

  const onPointerDown = (e) => {
    if (e.button !== 0 || reducedMotion) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest(UI_SHIELD)) return;
    const id = pickCabinet(e.clientX, e.clientY);
    const cabinet = cabinets.find((c) => c.id === id);
    if (cabinet) {
      const def = defs.find((d) => d.id === id);
      if (def?.href) window.location.href = def.href;
    }
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.documentElement.addEventListener('pointerleave', onPointerLeave);

  /* ---------------- Ukuran ---------------- */

  let width = 1;
  let height = 1;
  let dpr = 1;

  const applySize = () => {
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    const rawDpr = window.devicePixelRatio || 1;
    dpr = Math.min(rawDpr, width < 820 ? 1.35 : 1.6);
    const maxPixels = 2.7e6;
    const pixels = width * height * dpr * dpr;
    if (pixels > maxPixels) dpr *= Math.sqrt(maxPixels / pixels);

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
    bloom.resolution.set(width, height);

    const aspect = width / height;
    camera.aspect = aspect;
    const portrait = aspect < 0.8;
    if (portrait) {
      camera.fov = 40;
      camBase.set(0, 4.35, 11.4);
      targetBase.set(0, 4.2, 0);
    } else {
      camera.fov = 35;
      camBase.set(0, 2.5, 10.2);
      targetBase.set(0, 2.0, 0);
    }
    sign.visible = !portrait;
    camera.updateProjectionMatrix();

    const rw = Math.min(1024, Math.max(256, Math.round(width * dpr * 0.62)));
    const rh = Math.min(768, Math.max(256, Math.round(height * dpr * 0.62)));
    reflector.getRenderTarget().setSize(rw, rh);
  };
  applySize();

  /* ---------------- Update ---------------- */

  const updateScreens = (t, force = false) => {
    for (const c of cabinets) {
      const draw = SCREEN_DRAWERS[c.id];
      if (!draw) continue;
      const ctx = c.screenCtx;
      ctx.save();
      draw(ctx, c.screenCanvas.width, c.screenCanvas.height, t + c.order * 3.1);
      ctx.restore();
      c.screenTex.needsUpdate = true;
    }
    for (const c of cabinets) {
      const paint = c.marqueeTex.userData?.paint;
      if (paint && force) {
        paint();
        c.marqueeTex.needsUpdate = true;
      }
    }
  };

  const renderFrame = (dt, now) => {
    const t = state.time;

    // Parallax pointer
    const lambda = 3.2;
    const k = reducedMotion ? 1 : 1 - Math.exp(-lambda * dt);
    state.pointer.x += (state.pointerTarget.x - state.pointer.x) * k;
    state.pointer.y += (state.pointerTarget.y - state.pointer.y) * k;
    const px = state.pointer.x;
    const py = state.pointer.y;

    camera.position.set(
      camBase.x + px * 0.55,
      camBase.y - py * 0.28,
      camBase.z + Math.sin(t * 0.22) * 0.08,
    );
    lookAt.set(targetBase.x + px * 0.22, targetBase.y - py * 0.1 + Math.sin(t * 0.3) * 0.03, 0);
    camera.lookAt(lookAt);

    keySpot.position.x = -0.8 + px * 0.8;
    keySpot.target.position.x = -0.5 + px * 0.35;
    keySpot.target.updateMatrixWorld();
    signGlow.position.x = px * 0.5;

    // Sorotan kabinet
    const effective = state.hoverId || state.activeId;
    for (const c of cabinets) {
      const target = effective === c.id ? 1 : 0;
      c.highlight = damp(c.highlight, target, 7, dt || 0.016);
      const h = c.highlight;

      c.group.position.z = c.baseZ + h * 0.26;
      c.group.position.y = Math.sin(h * Math.PI * 0.5) * 0.02;
      c.group.rotation.y = c.baseRotY + Math.sign(c.baseX) * -h * 0.06;
      c.light.intensity = 2.4 + h * 5.6;
      c.halo.material.opacity = 0.6 + h * 0.35;
      c.floorGlow.material.opacity = 0.62 + h * 0.3;
      for (const mat of c.glowMats) {
        mat.color.copy(mat.userData.baseColor).multiplyScalar(1 + h * 0.9);
      }
    }

    // Debu
    const pos = dustGeo.attributes.position.array;
    for (let i = 0; i < dustCount; i++) {
      const iy = i * 3 + 1;
      pos[iy] += dt * (0.035 + Math.sin(dustPhase[i]) * 0.02);
      pos[i * 3] += Math.sin(t * 0.3 + dustPhase[i]) * dt * 0.03;
      if (pos[iy] > 4.7) pos[iy] = 0.3;
    }
    dustGeo.attributes.position.needsUpdate = true;

    // Layar CRT ~12 fps
    state.screenTimer += dt;
    if (state.screenTimer > 1 / 14) {
      state.screenTimer = 0;
      updateScreens(t);
    }

    composer.render();
    void now;
  };

  const tick = (now) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if (document.hidden) {
      last = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    state.time += dt;
    renderFrame(dt, now);
  };

  // Render awal, lalu tampilkan
  updateScreens(state.time, true);
  cabinets.forEach((c) => {
    c.highlight = 0;
  });
  renderFrame(0, performance.now());
  state.ready = true;
  shell.classList.add('is-ready');
  document.documentElement.classList.remove('no-webgl');

  const onVisibility = () => {
    last = performance.now();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const onResize = () => {
    applySize();
    if (reducedMotion) renderFrame(0, performance.now());
  };
  window.addEventListener('resize', onResize, { passive: true });

  // Font web mungkin baru siap setelah frame pertama: gambar ulang marquee.
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (disposed) return;
      updateScreens(state.time, true);
      if (reducedMotion) renderFrame(0, performance.now());
    });
  }

  if (!reducedMotion) rafId = requestAnimationFrame(tick);

  const onContextLost = (e) => {
    e.preventDefault();
    cancelAnimationFrame(rafId);
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  return {
    setActive(id) {
      state.activeId = id;
      if (reducedMotion) renderFrame(0, performance.now());
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      document.body.style.cursor = '';
      scene.traverse((obj) => {
        if (obj.isMesh || obj.isPoints) {
          if (obj.geometry && obj.geometry !== GEO.kick) obj.geometry.dispose?.();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (!m) return;
            m.map?.dispose?.();
            m.dispose?.();
          });
        }
      });
      reflector.dispose?.();
      composer.dispose?.();
      renderer.dispose();
    },
  };
}
