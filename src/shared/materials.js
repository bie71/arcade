// Helper material & tekstur PBR prosedural untuk papan kayu arcade (Ludo & Ular Tangga V2).
// Mengikuti prinsip:
// - `3d-wood-material`: albedo + bump + roughness dari satu field serat & pori yang sama
// - `3d-metal-material`: konduktor metalness 1.0, F0 linear, studio kartu terang PMREM
// - `3d-high-resolution-textures`: sRGB untuk albedo, NoColorSpace untuk data map, anisotropy

function makeRand(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
}

// Studio gelap dengan kartu cahaya kontras tinggi agar kuningan/dadu/pion vernis memantul tajam.
export function buildStudioEnv(THREE, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c0b0f);

  const addCard = (w, h, x, y, z, color, intensity) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };

  // Jendela hangat utama + kartu isi sejuk agar highlight di kuningan & pion punya struktur.
  addCard(8.5, 5.5, -5.5, 7.2, 5.2, 0xfff0d4, 3.1);
  addCard(5.2, 4.4, 6.8, 3.2, 2.5, 0x99d8f5, 1.45);
  addCard(4.6, 5.0, 2.2, 4.5, -6.5, 0xffd096, 1.9);
  addCard(7.5, 2.8, 0, 8.5, 0, 0xdbe6f2, 1.1);
  addCard(10, 10, 0, -4.5, 0, 0x26180f, 0.35);

  const rt = pmrem.fromScene(envScene, 0.014);
  pmrem.dispose();
  envScene.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return rt.texture;
}

// Konduktor kuningan/emas sejati (metalness 1.0, linear F0).
export function makeBrassMaterial(THREE, envMap, roughness = 0.24) {
  const f0 = new THREE.Color().setRGB(0.89, 0.72, 0.36, THREE.LinearSRGBColorSpace);
  return new THREE.MeshStandardMaterial({
    color: f0,
    metalness: 1.0,
    roughness,
    envMap,
    envMapIntensity: 1.05,
  });
}

// Kayu PBR prosedural: albedo + bump + roughness dari satu field serat, pori, dan mata kayu.
export function makeWoodPBR(THREE, {
  pale = '#7a5030',
  dark = '#2d190d',
  size = 512,
  repeatX = 1,
  repeatY = 1,
  seed = 17,
  maxAniso = 4,
} = {}) {
  const colorCv = document.createElement('canvas');
  const bumpCv = document.createElement('canvas');
  const roughCv = document.createElement('canvas');
  colorCv.width = bumpCv.width = roughCv.width = size;
  colorCv.height = bumpCv.height = roughCv.height = size;

  const cg = colorCv.getContext('2d');
  const bg = bumpCv.getContext('2d');
  const rg = roughCv.getContext('2d');

  // Parse hex -> RGB
  const parse = (hex) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const p = parse(pale);
  const d = parse(dark);

  const imgC = cg.createImageData(size, size);
  const imgB = bg.createImageData(size, size);
  const imgR = rg.createImageData(size, size);

  const cD = imgC.data;
  const bD = imgB.data;
  const rD = imgR.data;

  const rand = makeRand(seed);
  // Dua mata kayu opsional untuk variasi organik.
  const knots = [
    { x: size * (0.22 + rand() * 0.16), y: size * (0.25 + rand() * 0.5), r: size * 0.09 },
    { x: size * (0.68 + rand() * 0.16), y: size * (0.2 + rand() * 0.6), r: size * 0.075 },
  ];

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const band = Math.sin(ny * Math.PI * 2 * 3 + seed) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      // Pembelokan serat di sekitar mata kayu
      let knotDeflect = 0;
      let knotCore = 0;
      for (const k of knots) {
        const dx = (x - k.x) * 0.55;
        const dy = y - k.y;
        const dist = Math.hypot(dx, dy);
        if (dist < k.r * 2.2) {
          const w = 1 - dist / (k.r * 2.2);
          knotDeflect += w * w * 1.4;
          if (dist < k.r * 0.72) knotCore = Math.max(knotCore, 1 - dist / (k.r * 0.72));
        }
      }

      // Gelombang pertumbuhan cincin tahunan (latewood tajam + earlywood lembut)
      const wobble =
        Math.sin(nx * Math.PI * 2 * 2 + ny * 4.2 + seed) * 0.65 +
        Math.sin(nx * Math.PI * 2 * 5 - ny * 2.7) * 0.25 +
        knotDeflect;
      const growth = ny * 14 + wobble * 1.35 + band * 0.6;
      const phase = growth - Math.floor(growth);
      const late = Math.pow(Math.max(0, Math.sin(phase * Math.PI)), 2.8);

      // Pori / pembuluh halus mengikuti arah x
      const poreNoise = Math.sin(x * 0.42 + y * 2.1 + wobble * 5) * Math.sin(y * 1.7 + x * 0.09);
      const pores = poreNoise > 0.76 ? (poreNoise - 0.76) * 4.1 : 0;

      // Medullary rays halus
      const ray = Math.sin(x * 0.09 + seed) > 0.92 && Math.sin(y * 0.9) > 0.2 ? 0.14 : 0;

      const tTone = Math.max(0.04, Math.min(0.95, 0.16 + late * 0.48 + pores * 0.26 + knotCore * 0.45 - ray * 0.5));
      const idx = (y * size + x) * 4;

      cD[idx] = Math.round(p[0] + (d[0] - p[0]) * tTone);
      cD[idx + 1] = Math.round(p[1] + (d[1] - p[1]) * tTone);
      cD[idx + 2] = Math.round(p[2] + (d[2] - p[2]) * tTone);
      cD[idx + 3] = 255;

      // Relief tinggi (pori masuk ke dalam, latewood sedikit menonjol)
      const hVal = Math.max(0, Math.min(255, Math.round(136 + late * 44 - pores * 95 - knotCore * 40)));
      bD[idx] = bD[idx + 1] = bD[idx + 2] = hVal;
      bD[idx + 3] = 255;

      // Roughness bervariasi: latewood & pori lebih kasar, medullary rays lebih mengkilap
      const rVal = Math.max(70, Math.min(245, Math.round(142 + late * 28 + pores * 54 - ray * 42)));
      rD[idx] = rD[idx + 1] = rD[idx + 2] = rVal;
      rD[idx + 3] = 255;
    }
  }

  cg.putImageData(imgC, 0, 0);
  bg.putImageData(imgB, 0, 0);
  rg.putImageData(imgR, 0, 0);

  const cfg = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, maxAniso);
    return tex;
  };

  return {
    map: cfg(colorCv, true),
    bumpMap: cfg(bumpCv, false),
    roughnessMap: cfg(roughCv, false),
  };
}

// Dadu gading 512px tajam + cekungan titik bumpMap & roughnessMap (pip matte, badan satin vernis).
export function makeDicePBR(THREE, pipIndices, {
  pipColor = '#1d2432',
  bodyColor = '#f4eee0',
  maxAniso = 4,
} = {}) {
  const size = 512;
  const colorCv = document.createElement('canvas');
  const bumpCv = document.createElement('canvas');
  const roughCv = document.createElement('canvas');
  colorCv.width = bumpCv.width = roughCv.width = size;
  colorCv.height = bumpCv.height = roughCv.height = size;

  const cg = colorCv.getContext('2d');
  const bg = bumpCv.getContext('2d');
  const rg = roughCv.getContext('2d');

  // Pinggiran bevel halus gelap + muka gading hangat
  cg.fillStyle = '#241710';
  cg.fillRect(0, 0, size, size);
  bg.fillStyle = '#707070';
  bg.fillRect(0, 0, size, size);
  rg.fillStyle = '#a0a0a0';
  rg.fillRect(0, 0, size, size);

  const roundPath = (g, pad, rad) => {
    g.beginPath();
    g.moveTo(pad + rad, pad);
    g.arcTo(size - pad, pad, size - pad, size - pad, rad);
    g.arcTo(size - pad, size - pad, pad, size - pad, rad);
    g.arcTo(pad, size - pad, pad, pad, rad);
    g.arcTo(pad, pad, size - pad, pad, rad);
    g.closePath();
  };

  roundPath(cg, 18, 76);
  cg.fillStyle = bodyColor;
  cg.fill();

  // Gradasi gading halus + mikro grain
  const grad = cg.createRadialGradient(size * 0.45, size * 0.38, 24, size * 0.5, size * 0.5, size * 0.62);
  grad.addColorStop(0, 'rgba(255,255,255,0.42)');
  grad.addColorStop(1, 'rgba(165,135,96,0.16)');
  cg.fillStyle = grad;
  cg.fill();

  cg.strokeStyle = 'rgba(255,255,255,0.65)';
  cg.lineWidth = 8;
  cg.stroke();

  roundPath(bg, 18, 76);
  bg.fillStyle = '#ececec';
  bg.fill();
  roundPath(rg, 18, 76);
  rg.fillStyle = '#5a5a5a'; // badan gading halus/satin
  rg.fill();

  // Titik pip cekung dengan highlight tepi & pusat matte
  for (const p of pipIndices) {
    const col = p % 3;
    const row = Math.floor(p / 3);
    const x = size * 0.25 + col * size * 0.25;
    const y = size * 0.25 + row * size * 0.25;
    const pr = 37;

    // Albedo pip
    cg.fillStyle = pipColor;
    cg.beginPath();
    cg.arc(x, y, pr, 0, Math.PI * 2);
    cg.fill();
    cg.strokeStyle = 'rgba(255,255,255,0.22)';
    cg.lineWidth = 3;
    cg.stroke();

    // Bump cekungan dalam pip
    const bGrad = bg.createRadialGradient(x, y, pr * 0.15, x, y, pr + 6);
    bGrad.addColorStop(0, '#101010');
    bGrad.addColorStop(0.82, '#3a3a3a');
    bGrad.addColorStop(1, '#ececec');
    bg.fillStyle = bGrad;
    bg.beginPath();
    bg.arc(x, y, pr + 6, 0, Math.PI * 2);
    bg.fill();

    // Roughness pip lebih matte dibanding badan gading
    rg.fillStyle = '#d4d4d4';
    rg.beginPath();
    rg.arc(x, y, pr, 0, Math.PI * 2);
    rg.fill();
  }

  const mk = (cv, isColor) => {
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, maxAniso);
    return tex;
  };
  return {
    map: mk(colorCv, true),
    bumpMap: mk(bumpCv, false),
    roughnessMap: mk(roughCv, false),
  };
}
