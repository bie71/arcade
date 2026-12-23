// Model pelayaran sederhana namun fisik: angin nyata vs angin semu, gaya layar
// (normal terhadap bidang layar), hambatan lambung maju/menyamping, dan kemudi
// yang responsnya mengikuti kecepatan air. Semua satuan SI (meter, detik, radian).
//
// Konvensi arah: 0 = Utara = +Z, bertambah searah jarum jam (90° = Timur = +X).
// Haluan (heading) nol = Utara (+Z), bertambah searah jarum jam.
// forward = (-sin yaw, cos yaw), right = (-cos yaw, -sin yaw). (right = sisi kanan kapal)
// Sudut boom 0 = searah lunas ke belakang, positif = boom ke kanan (kanan kapal).

export const KNOTS_PER_MS = 1.943844;

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

const DEFAULTS = {
  x: 0,
  z: 0,
  yaw: 0,
  windFrom: (135 * Math.PI) / 180, // angin dari Tenggara
  windBase: 11, // m/s (~21 knot)
  mass: 56000, // kg
  rhoAir: 1.225,
  sailArea: 640, // m² total layar
  liftCoef: 1.2,
  dragFwdQuad: 720,
  dragFwdLin: 520,
  dragLatQuad: 20000,
  dragLatLin: 14000,
  sailSpeed: 0.55, // perubahan buka/tutup layar per detik
  boomSpeed: 1.25, // rad/s saat trim manual
  maxBoom: (76 * Math.PI) / 180,
  maxYawRate: 0.23, // rad/s pada kecepatan penuh
  rudderSpeed: 4.2,
  hullRadius: 7.5,
};

export function createSailing(opts = {}) {
  const cfg = { ...DEFAULTS, ...opts };

  const sim = {
    cfg,
    x: cfg.x,
    z: cfg.z,
    yaw: cfg.yaw,
    vx: 0,
    vz: 0,
    yawRate: 0,
    rudder: 0, // input -1..1 (kiri..kanan)
    rudderAngle: 0, // rad, halus
    sail: 0.7, // 0..1 buka layar
    sailTarget: 0.7,
    autoTrim: true,
    boom: 0, // rad, positif = boom ke kanan
    boomTarget: 0,
    windFrom: cfg.windFrom,
    windDirBase: cfg.windFrom,
    windSpeed: cfg.windBase,
    time: 0,
    distance: 0,

    // keluaran untuk HUD / visual
    speed: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    apparentSpeed: 0,
    apparentFrom: 0, // arah DATANG angin semu (rad, konvensi kompas)
    windFlowLocalX: 0,
    windFlowLocalZ: 0,
    forceForward: 0,
    forceLateral: 0,
    luff: 0,
    heel: 0, // positif = sisi kanan (starboard) turun
    pointOfSail: 'beam',
    inIrons: false,
  };

  const tmp = { nx: 0, nz: 0, nf: 0, nr: 0 };

  // Vektor normal bidang layar (ternormalisasi) untuk aliran angin semu
  // (wf = komponen maju, wr = komponen kanan) dan sudut boom tertentu.
  function sailNormal(wf, wr, boom, out) {
    const cb = Math.cos(boom);
    const sb = Math.sin(boom);
    // chord = -forward*cos(b) + right*sin(b)
    const cf = -cb;
    const cr = sb;
    const wc = wf * cf + wr * cr;
    out.nf = wf - cf * wc;
    out.nr = wr - cr * wc;
    return out;
  }

  // Sudut boom yang memberi gaya maju terbesar untuk arah angin semu saat ini.
  function bestBoomFor(wf, wr) {
    let best = 0;
    let bestF = 0; // harus benar-benar mendorong maju
    const step = (2.5 * Math.PI) / 180;
    for (let b = -cfg.maxBoom; b <= cfg.maxBoom + 1e-6; b += step) {
      const n = sailNormal(wf, wr, b, tmp);
      if (n.nf > bestF) {
        bestF = n.nf;
        best = b;
      }
    }
    return best;
  }

  function updateWind() {
    const t = sim.time;
    sim.windFrom =
      sim.windDirBase + 0.24 * Math.sin(t * 0.043) + 0.1 * Math.sin(t * 0.097 + 1.7);
    sim.windSpeed =
      cfg.windBase * (0.9 + 0.08 * Math.sin(t * 0.13) + 0.05 * Math.sin(t * 0.31 + 1.3));
  }

  // Hitung state aerodinamis saat ini tanpa mengintegrasikan posisi.
  function evaluateAero() {
    const sinY = Math.sin(sim.yaw);
    const cosY = Math.cos(sim.yaw);
    const fx = -sinY;
    const fz = cosY;
    const rx = -cosY;
    const rz = -sinY;

    // aliran angin sebenarnya (menuju ke mana angin bertiup)
    const wfx = sim.windSpeed * Math.sin(sim.windFrom);
    const wfz = -sim.windSpeed * Math.cos(sim.windFrom);
    const afx = wfx - sim.vx;
    const afz = wfz - sim.vz;
    const wa = Math.hypot(afx, afz);
    sim.apparentSpeed = wa;
    sim.windFlowLocalX = afx * rx + afz * rz; // ke kanan
    sim.windFlowLocalZ = afx * fx + afz * fz; // ke depan

    // arah DATANG angin semu (dari mana angin semu datang)
    if (wa > 0.05) {
      const flowYaw = Math.atan2(-afx, afz);
      sim.apparentFrom = wrapAngle(flowYaw + Math.PI);
    } else {
      sim.apparentFrom = sim.windFrom;
    }

    const wf = sim.windFlowLocalZ / (wa || 1);
    const wr = sim.windFlowLocalX / (wa || 1);
    const n = sailNormal(wf, wr, sim.boom, tmp);
    // layar "kecut" (luffing) saat angin sejajar bidang layar
    const trimError = Math.hypot(n.nf, n.nr);
    sim.luff = clamp(1 - trimError / 0.3, 0, 1) * clamp(sim.sail * 4, 0, 1);

    // Gaya = q · S · buka · (CL · n + 0.06 · w)
    const q = 0.5 * cfg.rhoAir * wa * wa;
    const scale = q * cfg.sailArea * sim.sail;
    const ff = scale * (cfg.liftCoef * n.nf + 0.06 * wf);
    const fr = scale * (cfg.liftCoef * n.nr + 0.06 * wr);
    return { ff, fr, fx, fz, rx, rz, wa, wf, wr };
  }

  sim.update = function update(dt) {
    if (!(dt > 0)) return sim;
    dt = Math.min(dt, 0.05);
    sim.time += dt;
    updateWind();

    // Layar naik/turun halus
    const sailDiff = sim.sailTarget - sim.sail;
    const maxSailStep = cfg.sailSpeed * dt;
    sim.sail += clamp(sailDiff, -maxSailStep, maxSailStep);

    // Auto trim atau manual
    const a0 = evaluateAero();
    if (sim.autoTrim) {
      if (a0.wa > 0.15) sim.boomTarget = bestBoomFor(a0.wf, a0.wr);
    }
    const boomDiff = wrapAngle(sim.boomTarget - sim.boom);
    const maxBoomStep = cfg.boomSpeed * dt;
    sim.boom += clamp(boomDiff, -maxBoomStep, maxBoomStep);
    sim.boom = clamp(sim.boom, -cfg.maxBoom, cfg.maxBoom);

    // Kemudi halus
    const targetRudder = sim.rudder * 0.62;
    sim.rudderAngle += (targetRudder - sim.rudderAngle) * Math.min(1, dt * cfg.rudderSpeed);

    // Aerodinamika
    const aero = evaluateAero();
    sim.forceForward = aero.ff;
    sim.forceLateral = aero.fr;

    // Gaya dalam kerangka kapal → dunia
    let Fx = aero.ff * aero.fx + aero.fr * aero.rx;
    let Fz = aero.ff * aero.fz + aero.fr * aero.rz;

    // Kecepatan dalam kerangka kapal
    const u = sim.vx * aero.fx + sim.vz * aero.fz;
    const v = sim.vx * aero.rx + sim.vz * aero.rz;
    sim.forwardSpeed = u;
    sim.lateralSpeed = v;

    // Hambatan lambung
    let dragF = -u * Math.abs(u) * cfg.dragFwdQuad - u * cfg.dragFwdLin;
    dragF -= Math.abs(sim.rudderAngle) * u * Math.abs(u) * 90; // kemudi membuang laju
    const dragR = -v * Math.abs(v) * cfg.dragLatQuad - v * cfg.dragLatLin;

    Fx += dragF * aero.fx + dragR * aero.rx;
    Fz += dragF * aero.fz + dragR * aero.rz;

    sim.vx += (Fx / cfg.mass) * dt;
    sim.vz += (Fz / cfg.mass) * dt;

    // Laju yaw mengikuti kecepatan air (kapal lambat hampir tak bisa berbelok)
    const speedAbs = Math.hypot(sim.vx, sim.vz);
    const steerFactor = clamp(speedAbs * 0.03, 0.015, cfg.maxYawRate);
    const dirSign = u >= -0.15 ? 1 : -1;
    const yawTarget = sim.rudder * steerFactor * dirSign;
    const yawBlend = 1 - Math.exp(-dt * 0.85 * (0.35 + clamp(speedAbs / 6, 0, 1)));
    sim.yawRate += (yawTarget - sim.yawRate) * yawBlend;
    sim.yaw = wrapAngle(sim.yaw + sim.yawRate * dt);

    // Integrasi posisi
    sim.x += sim.vx * dt;
    sim.z += sim.vz * dt;
    sim.distance += Math.abs(u) * dt;
    sim.speed = Math.hypot(sim.vx, sim.vz);
    sim.forwardSpeed = u;

    // Helling (visual): layar mendorong kapal miring ke sisi bawah angin
    const heelFromSail = clamp((sim.forceLateral / (cfg.mass * 9.81)) * 1.9, -0.3, 0.3);
    const bank = -sim.yawRate * clamp(sim.speed / 7, 0, 1) * 0.3;
    sim.heel += (heelFromSail + bank - sim.heel) * Math.min(1, dt * 1.6);

    // Status titik layar terhadap angin nyata (untuk HUD)
    const rel = Math.abs(wrapAngle(sim.windFrom - sim.yaw));
    sim.pointOfSail =
      rel < 0.56 ? 'irons' : rel < 1.05 ? 'close' : rel < 1.92 ? 'beam' : rel < 2.7 ? 'broad' : 'run';
    sim.inIrons = sim.pointOfSail === 'irons';
    return sim;
  };

  // Dorong kapal keluar dari pulau/karang. circles: [{x,z,r}] dalam koordinat lokal.
  sim.collide = function collide(circles) {
    let hit = 0;
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      const dx = sim.x - c.x;
      const dz = sim.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.r + cfg.hullRadius;
      if (d < minD && d > 1e-4) {
        const nx = dx / d;
        const nz = dz / d;
        const push = minD - d;
        sim.x += nx * push;
        sim.z += nz * push;
        const vn = sim.vx * nx + sim.vz * nz;
        if (vn < 0) {
          sim.vx -= nx * vn * 1.35;
          sim.vz -= nz * vn * 1.35;
          hit = Math.max(hit, Math.min(1, -vn / 5));
        }
        sim.vx *= 0.72;
        sim.vz *= 0.72;
        sim.yawRate *= 0.5;
      }
    }
    return hit;
  };

  sim.setSailTarget = function setSailTarget(value) {
    sim.sailTarget = clamp(value, 0, 1);
  };

  sim.adjustSail = function adjustSail(dir, dt) {
    sim.sailTarget = clamp(sim.sailTarget + dir * 0.55 * dt, 0, 1);
  };

  sim.adjustTrim = function adjustTrim(dir, dt) {
    if (sim.autoTrim) {
      sim.boomTarget = sim.boom;
      sim.autoTrim = false;
    }
    sim.boomTarget = clamp(sim.boomTarget + dir * cfg.boomSpeed * dt, -cfg.maxBoom, cfg.maxBoom);
  };

  sim.toggleAutoTrim = function toggleAutoTrim() {
    sim.autoTrim = !sim.autoTrim;
    if (!sim.autoTrim) sim.boomTarget = sim.boom;
    return sim.autoTrim;
  };

  // Terapkan pergeseran floating origin (koordinat dunia lama → baru).
  sim.shift = function shift(dx, dz) {
    sim.x -= dx;
    sim.z -= dz;
  };

  sim.reset = function reset({ x = cfg.x, z = cfg.z, yaw = cfg.yaw } = {}) {
    sim.x = x;
    sim.z = z;
    sim.yaw = yaw;
    sim.vx = 0;
    sim.vz = 0;
    sim.yawRate = 0;
    sim.rudder = 0;
    sim.rudderAngle = 0;
    sim.distance = 0;
    sim.heel = 0;
    sim.sailTarget = 0.7;
    sim.sail = 0.7;
    sim.autoTrim = true;
    sim.boom = 0;
    sim.boomTarget = 0;
    sim.time = 0;
    sim.speed = 0;
    sim.forwardSpeed = 0;
    sim.luff = 0;
    sim.yawRate = 0;
  };

  return sim;
}
