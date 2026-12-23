import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Kapal layar prosedural (sekunar dua tiang) + pulau-pulau kecil.
// Semua bagian kapal berada di layer 1 agar ikut terender di peta pantulan
// planar laut, sementara kamera utama juga mengaktifkan layer 1.

const Z_MIN = -16.2;
const Z_MAX = 18.2;
const HULL_LEN = Z_MAX - Z_MIN;
const MAX_BEAM = 4.72;

export const SHIP_HULL = { zMin: Z_MIN, zMax: Z_MAX, bowZ: 16.8 };

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function halfBeam(z) {
  const u = (z - Z_MIN) / HULL_LEN;
  const stern = 0.66 + 0.34 * smoothstep(0, 0.2, u);
  const bow = 1 - Math.pow(smoothstep(0.56, 1.0, u), 1.65) * 0.95;
  return MAX_BEAM * stern * bow * (0.9 + 0.1 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))));
}

function draftAt(z) {
  const u = (z - Z_MIN) / HULL_LEN;
  return 2.35 * (0.52 + 0.48 * smoothstep(0, 0.4, u)) * (1 - 0.58 * smoothstep(0.72, 1.0, u));
}

function freeboardAt(z) {
  const u = (z - Z_MIN) / HULL_LEN;
  return 2.05 + 1.05 * Math.pow(u, 2.2) + 0.55 * Math.pow(1 - u, 3);
}

// Setengah lebar lambung pada ketinggian tertentu (untuk geladak & gelagar).
function sectionPoint(z, t, out) {
  const b = halfBeam(z);
  const d = draftAt(z);
  const f = freeboardAt(z);
  const a = t * Math.PI * 0.5;
  out.x = b * Math.pow(Math.max(0, Math.sin(a)), 0.72);
  out.y = -d * Math.pow(Math.max(0, Math.cos(a)), 0.55) + f * Math.pow(t, 2.0);
  return out;
}

export function hullHalfWidths(n = 36) {
  const arr = new Array(n);
  for (let i = 0; i < n; i++) {
    const z = lerp(Z_MIN, Z_MAX, i / (n - 1));
    arr[i] = halfBeam(z) * 0.84;
  }
  arr[n - 1] = 0.25;
  arr[0] = halfBeam(Z_MIN) * 0.8;
  return arr;
}

function buildHullGeometry(stations = 46, ring = 13) {
  const pos = [];
  const uv = [];
  const idx = [];
  const p = { x: 0, y: 0 };
  const cols = ring * 2 - 1; // starboard keel→rail, lalu port rail→keel
  for (let i = 0; i < stations; i++) {
    const z = lerp(Z_MIN, Z_MAX, i / (stations - 1));
    for (let j = 0; j < ring; j++) {
      const t = j / (ring - 1);
      sectionPoint(z, t, p);
      pos.push(p.x, p.y, z);
      uv.push((i / (stations - 1)) * 5, t);
    }
    for (let j = ring - 2; j >= 0; j--) {
      const t = j / (ring - 1);
      sectionPoint(z, t, p);
      pos.push(-p.x, p.y, z);
      uv.push((i / (stations - 1)) * 5, t);
    }
  }
  for (let i = 0; i < stations - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // tutup buritan (transom)
  const sternCenter = pos.length / 3;
  const zs = Z_MIN + 0.02;
  pos.push(0, -0.9, zs);
  uv.push(0.5, 0);
  const base = 0;
  const last = (stations - 1) * cols;
  // haluan (stem) ditutup dengan satu titik
  const bowCenter = pos.length / 3;
  pos.push(0, 1.4, Z_MAX + 0.05);
  uv.push(0.5, 0.6);
  for (let j = 0; j < cols - 1; j++) {
    idx.push(sternCenter, base + j, base + j + 1);
    idx.push(bowCenter, last + j + 1, last + j);
  }

  // sisi geladak (cap) di antara kedua sisi atas lambung
  const capStart = pos.length / 3;
  for (let i = 0; i < stations; i++) {
    const z = lerp(Z_MIN, Z_MAX, i / (stations - 1));
    const b = halfBeam(z);
    const f = freeboardAt(z);
    pos.push(b, f, z, -b, f, z);
    uv.push(i / (stations - 1), 1, i / (stations - 1), 0);
  }
  for (let i = 0; i < stations - 1; i++) {
    const a = capStart + i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildDeckGeometry(stations = 40) {
  const pos = [];
  const uv = [];
  const idx = [];
  const across = 6;
  for (let i = 0; i < stations; i++) {
    const u = i / (stations - 1);
    const z = lerp(Z_MIN + 0.35, Z_MAX - 0.55, u);
    const b = halfBeam(z) - 0.12;
    const f = freeboardAt(z);
    for (let j = 0; j < across; j++) {
      const s = (j / (across - 1)) * 2 - 1;
      const x = s * b;
      const crown = 0.14 * (1 - s * s);
      pos.push(x, f + crown + 0.04, z);
      uv.push((x + MAX_BEAM) / (MAX_BEAM * 2), u * 2.2);
    }
  }
  for (let i = 0; i < stations - 1; i++) {
    for (let j = 0; j < across - 1; j++) {
      const a = i * across + j;
      const b = a + across;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Bilah kayu memanjang mengikuti bentuk lambung (rail atas + wale).
function railCurve(z0, z1, heightFn, inset = 1.0, steps = 28, sideSign = 1) {
  const pts = [];
  const p = { x: 0, y: 0 };
  for (let i = 0; i <= steps; i++) {
    const z = lerp(z0, z1, i / steps);
    let x, y;
    if (heightFn === 'rail') {
      x = halfBeam(z) * inset;
      y = freeboardAt(z) + 0.08;
    } else {
      // tinggi absolut pada sisi lambung
      const b = halfBeam(z);
      const d = draftAt(z);
      const f = freeboardAt(z);
      const target = heightFn;
      // cari t yang y-nya mendekati target
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 12; k++) {
        const mid = (lo + hi) * 0.5;
        sectionPoint(z, mid, p);
        if (p.y < target) lo = mid;
        else hi = mid;
      }
      sectionPoint(z, (lo + hi) * 0.5, p);
      x = p.x * inset + 0.02;
      y = p.y;
      if (target > f) y = f;
    }
    pts.push(new THREE.Vector3(x * sideSign, y, z));
  }
  return new THREE.CatmullRomCurve3(pts);
}

function makeSailGeometry({ boomLen, hoist, gaffLen, belly, luffOffset = 0.12, segU = 14, segV = 10 }) {
  // Layar gaff: sisi bawah di boom (y=0), sisi atas di gaff (naik ke belakang).
  // sumbu z negatif = ke buritan; belly ke +x.
  const pos = [];
  const uv = [];
  const idx = [];
  // u: luff (tiang) → leech (tepi belakang), v: bawah (boom) → atas (gaff)
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const z = -u * lerp(boomLen, gaffLen, v);
      const y = v * (hoist + u * gaffLen * 0.34);
      const b = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      const x = luffOffset + belly * b * (0.55 + 0.45 * v);
      pos.push(x, y, z);
      uv.push(u * 1.15, v);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + segU + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeJibGeometry({ height = 14, reach = 19, belly = 1.1, segU = 10, segV = 10 }) {
  // Segitiga: titik atas di tiang (0,height,0), tack di (0, 4.4, reach*0.52),
  // clew di (0, 4.0, 0.5). belly ke +x.
  const top = new THREE.Vector3(0.1, height, 0);
  const tack = new THREE.Vector3(0.1, 4.6, reach * 0.5);
  const clew = new THREE.Vector3(0.1, 4.2, 0.6);
  const pos = [];
  const uv = [];
  const idx = [];
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const l1 = new THREE.Vector3().lerpVectors(top, clew, v);
      const l2 = new THREE.Vector3().lerpVectors(top, tack, v);
      vA.lerpVectors(l1, l2, u);
      vB.copy(vA);
      const w = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      pos.push(vB.x + belly * w, vB.y, vB.z);
      uv.push(v, u);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + segU + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function taperedCylinder(rBottom, rTop, len, radial = 8) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, radial, 1, false);
  geo.translate(0, len * 0.5, 0);
  return geo;
}

function addRigging(parent, masts, ropeMat) {
  const pts = [];
  const add = (a, b) => {
    pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const mainTop = V(0, mainMastTopY, masts.mainZ);
  const foreTop = V(0, foreMastTopY, masts.foreZ);
  const bowTip = V(0, 5.2, 25.6);
  // stai depan & penyangga cucur
  add(V(0, 19.5, masts.foreZ), bowTip);
  add(V(0, 13.0, masts.foreZ), V(0, 5.2, 24.8));
  add(V(0, 5.2, 24.4), V(0, 3.0, 16.6));
  // stai belakang dari puncak tiang utama ke buritan
  add(V(0, 24.2, masts.mainZ), V(0, 3.2, -15.8));
  add(V(0, 17.0, masts.foreZ), V(0, 22.4, masts.mainZ));
  // tembakan (shrouds) kiri-kanan untuk kedua tiang
  const shroud = (mastZ, topY, deckZList, outX) => {
    for (const dz of deckZList) {
      for (const s of [-1, 1]) {
        const z = mastZ + dz * 5.5;
        const x = halfBeam(z) * 0.94 * s;
        add(V(s * 0.25, topY, mastZ + dz * 0.15), V(x, freeboardAt(z) + 0.2, z));
      }
    }
  };
  shroud(masts.mainZ, 21.5, [-0.9, 0.1, 1.0], 1);
  shroud(masts.foreZ, 18.6, [-0.8, 0.1, 0.9], 1);
  // tangga tali (ratlines) sederhana di sisi utama
  for (let side = -1; side <= 1; side += 2) {
    for (let lvl = 0; lvl < 6; lvl++) {
      const t = 0.22 + lvl * 0.12;
      const y = lerp(freeboardAt(masts.mainZ + 4) + 0.6, 19, t);
      const zA = masts.mainZ - 4.6;
      const zB = masts.mainZ + 5.6;
      add(
        V(side * (halfBeam(zA) + 0.15), y, lerp(zA, masts.mainZ, (y - 2) / 20)),
        V(side * (halfBeam(zB) - 0.9), y + 0.4, lerp(zB, masts.mainZ, (y - 2) / 20))
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(geo, ropeMat);
  lines.frustumCulled = false;
  parent.add(lines);
}

const mainMastTopY = 24.2;
const foreMastTopY = 20.6;

export function createShip({ textures, maxAnisotropy = 8 }) {
  const group = new THREE.Group();
  group.name = 'ship';

  const kit = textures;
  for (const t of Object.values(kit)) t.anisotropy = Math.min(8, maxAnisotropy);

  const hullMat = new THREE.MeshStandardMaterial({
    map: kit.hull,
    roughness: 0.7,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const deckMat = new THREE.MeshStandardMaterial({ map: kit.deck, roughness: 0.82, metalness: 0.02 });
  const woodMat = new THREE.MeshStandardMaterial({ map: kit.wood, roughness: 0.68, metalness: 0.02 });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: kit.wood,
    color: new THREE.Color(0.55, 0.46, 0.38),
    roughness: 0.74,
    metalness: 0.02,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x2e2c28, roughness: 0.42, metalness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.34, metalness: 0.9 });
  const sailMat = new THREE.MeshStandardMaterial({
    map: kit.sail,
    color: new THREE.Color(0xe8dfcb),
    roughness: 0.93,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const ropeMat = new THREE.LineBasicMaterial({ color: 0x241d16, transparent: true, opacity: 0.9 });

  const shadowed = (mesh, cast = true, receive = true) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  };

  // ---- Lambung ----
  const hull = shadowed(new THREE.Mesh(buildHullGeometry(), hullMat));
  group.add(hull);

  const deck = shadowed(new THREE.Mesh(buildDeckGeometry(), deckMat), false, true);
  group.add(deck);

  // rail + wale kiri-kanan
  const railZ0 = Z_MIN + 0.6;
  const railZ1 = Z_MAX - 1.4;
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve(railZ0, railZ1, 'rail', 0.985, 30, side), 48, 0.13, 6, false), darkWoodMat);
    shadowed(rail);
    group.add(rail);
    const wale = new THREE.Mesh(new THREE.TubeGeometry(railCurve(Z_MIN + 0.9, Z_MAX - 1.6, 0.95, 1.0, 30, side), 48, 0.11, 6, false), darkWoodMat);
    shadowed(wale);
    group.add(wale);
  }

  // balustrade geladak: tiang-tiang kecil + pegangan atas
  const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.85, 6);
  postGeo.translate(0, 0.425, 0);
  const postCount = 22;
  const posts = new THREE.InstancedMesh(postGeo, darkWoodMat, postCount * 2);
  const m4 = new THREE.Matrix4();
  let pi = 0;
  for (let i = 0; i < postCount; i++) {
    const z = lerp(railZ0 + 0.4, railZ1, i / (postCount - 1));
    for (const side of [-1, 1]) {
      m4.makeTranslation(side * (halfBeam(z) - 0.2), freeboardAt(z) + 0.06, z);
      posts.setMatrixAt(pi++, m4);
    }
  }
  posts.castShadow = true;
  group.add(posts);

  // ---- Geladak belakang (quarterdeck) & kabin ----
  const cabinMat = darkWoodMat;
  const deckZ = -9.6;
  const cabinFloorY = freeboardAt(deckZ);
  const cabin = new THREE.Group();
  cabin.position.set(0, cabinFloorY, -11.2);
  const cabinBody = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.7, 5.2), cabinMat));
  cabinBody.position.y = 0.85;
  cabin.add(cabinBody);
  const cabinRoof = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.16, 5.6), woodMat));
  cabinRoof.position.y = 1.78;
  cabin.add(cabinRoof);
  // jendela kabin menyala hangat
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x1c1610,
    emissive: new THREE.Color(1.0, 0.62, 0.24),
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  for (let i = -1; i <= 1; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.06), winMat);
    w.position.set(i * 1.55, 1.05, 2.62);
    cabin.add(w);
    const wp = w.clone();
    wp.position.set(i * 1.55, 1.05, -2.72);
    cabin.add(wp);
  }
  for (const s of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.9), winMat);
      w.position.set(s * 2.72, 1.05, i * 1.5);
      cabin.add(w);
    }
  }
  group.add(cabin);

  // palka & skylight di geladak tengah
  const hatch = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 3.2), darkWoodMat));
  hatch.position.set(0, freeboardAt(1.5) + 0.28, 1.6);
  group.add(hatch);
  const grate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 2.8), woodMat);
  grate.position.set(0, hatch.position.y + 0.24, 1.6);
  group.add(grate);
  const skylight = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.6), woodMat));
  skylight.position.set(0, freeboardAt(-3.4) + 0.32, -3.4);
  group.add(skylight);
  const skyGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 1.2), winMat);
  skyGlass.position.set(0, skylight.position.y + 0.28, -3.4);
  group.add(skyGlass);

  // kemudi kapal (gagang kemudi di buritan)
  const helm = new THREE.Group();
  helm.position.set(0, freeboardAt(-12.8) + 0.1, -12.8);
  const pedestal = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.05, 10), darkWoodMat));
  pedestal.position.y = 0.52;
  helm.add(pedestal);
  const wheel = new THREE.Group();
  wheel.position.y = 1.25;
  const rim = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.065, 8, 22), brassMat));
  rim.rotation.y = Math.PI / 2;
  wheel.add(rim);
  const spokeGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.2, 6);
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(spokeGeo, brassMat);
    sp.rotation.x = (i / 4) * Math.PI * 2;
    wheel.add(sp);
  }
  helm.add(wheel);
  group.add(helm);

  // capstan (mesin jangkar) & tiang cucur
  const capstan = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 1.1, 10), darkWoodMat));
  capstan.position.set(0, freeboardAt(7.6) + 0.55, 7.6);
  group.add(capstan);
  const bowsprit = shadowed(new THREE.Mesh(taperedCylinder(0.28, 0.14, 12.5, 8), woodMat));
  bowsprit.position.set(0, 3.9, 15.2);
  bowsprit.rotation.x = 1.3; // condong ke depan-atas
  group.add(bowsprit);

  // ---- Tiang ----
  const masts = { mainZ: -4.2, foreZ: 5.2 };
  const addMast = (z, topY, baseY, rBase, rTop) => {
    const h = topY - baseY;
    const mast = shadowed(new THREE.Mesh(taperedCylinder(rBase, rTop, h, 10), woodMat));
    mast.position.set(0, baseY, z);
    group.add(mast);
    // sambungan besi (bands) & crows nest kecil di tiang utama
    for (let i = 1; i <= 3; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(rBase * 0.92 - i * 0.02, rBase * 0.94 - i * 0.02, 0.16, 10), metalMat);
      band.position.set(0, baseY + (h * i) / 4, z);
      group.add(band);
    }
  };
  addMast(masts.mainZ, mainMastTopY, freeboardAt(masts.mainZ) - 0.6, 0.42, 0.16);
  addMast(masts.foreZ, foreMastTopY, freeboardAt(masts.foreZ) - 0.6, 0.36, 0.14);

  // top platform tiang utama
  const topPlate = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.7, 0.16, 10), woodMat));
  topPlate.position.set(0, 18.6, masts.mainZ);
  group.add(topPlate);

  // ---- Layar & boom ----
  const booms = [];
  const sails = [];
  const makeGaffRig = ({ z, pivotY, boomLen, hoist, gaffLen, belly, scaleTrim = 1, name }) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, pivotY, z);
    group.add(pivot);

    // boom berputar mengelilingi tiang
    const boomMesh = shadowed(new THREE.Mesh(taperedCylinder(0.16, 0.12, boomLen + 0.6, 8), woodMat));
    boomMesh.rotation.x = -Math.PI / 2;
    boomMesh.position.set(0.18, 0, 0.3);
    pivot.add(boomMesh);

    // grup layar + gaff (disusutkan saat layar digulung)
    const body = new THREE.Group();
    pivot.add(body);
    const sail = shadowed(new THREE.Mesh(makeSailGeometry({ boomLen, hoist, gaffLen, belly, luffOffset: 0.2 }), sailMat), true, false);
    sail.name = name;
    body.add(sail);
    const gaffMesh = shadowed(new THREE.Mesh(taperedCylinder(0.1, 0.085, gaffLen * 1.06, 7), woodMat));
    gaffMesh.position.set(0.18, hoist + gaffLen * 0.17, -gaffLen * 0.5);
    gaffMesh.rotation.x = -Math.PI / 2 + Math.atan2(0.34, 1);
    body.add(gaffMesh);

    booms.push({ pivot, body, sail, scaleTrim, sign: 1 });
    return { pivot, body, sail };
  };

  const mainRig = makeGaffRig({
    z: masts.mainZ,
    pivotY: freeboardAt(masts.mainZ) + 2.6,
    boomLen: 11.2,
    hoist: 10.2,
    gaffLen: 7.4,
    belly: 1.05,
    scaleTrim: 1,
    name: 'mainsail',
  });
  const foreRig = makeGaffRig({
    z: masts.foreZ,
    pivotY: freeboardAt(masts.foreZ) + 2.35,
    boomLen: 8.6,
    hoist: 8.2,
    gaffLen: 5.8,
    belly: 0.85,
    scaleTrim: 0.9,
    name: 'foresail',
  });

  // jib (segitiga di depan tiang depan)
  const jibPivot = new THREE.Group();
  jibPivot.position.set(0, 0, masts.foreZ);
  group.add(jibPivot);
  const jib = shadowed(new THREE.Mesh(makeJibGeometry({ height: 18.4, reach: 20.4, belly: 1.25 }), sailMat), true, false);
  jibPivot.add(jib);
  // tali jib
  const jibLinePts = new Float32Array([0.1, 4.2, masts.foreZ + 0.7, 0.4, freeboardAt(7) + 0.4, 8.4]);
  const jibLineGeo = new THREE.BufferGeometry();
  jibLineGeo.setAttribute('position', new THREE.BufferAttribute(jibLinePts, 3));
  const jibLine = new THREE.Line(jibLineGeo, ropeMat);
  group.add(jibLine);

  // ---- Tali-temali ----
  addRigging(group, masts, ropeMat);

  // ---- Bendera di puncak tiang utama ----
  const flagGeo = new THREE.PlaneGeometry(3.0, 1.85, 12, 5);
  flagGeo.translate(1.5, 0, 0);
  const flagBase = flagGeo.attributes.position.array.slice();
  const flagMat = new THREE.MeshStandardMaterial({
    map: kit.flag,
    roughness: 0.82,
    side: THREE.DoubleSide,
    metalness: 0.0,
  });
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0, mainMastTopY + 0.35, masts.mainZ - 0.2);
  flag.castShadow = false;
  group.add(flag);

  // lentera buritan
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffc06a, emissive: new THREE.Color(1.6, 0.95, 0.4), emissiveIntensity: 1.2 })
  );
  lantern.position.set(0, freeboardAt(Z_MIN) + 1.25, Z_MIN - 0.15);
  group.add(lantern);

  // semua bagian kapal di layer 1 (ikut pantulan planar)
  group.traverse((o) => {
    o.layers.set(1);
  });
  group.traverse((o) => {
    if (o.isMesh) o.frustumCulled = false;
  });

  let flagTime = 0;
  const windLocal = { x: 1, z: 0 };

  return {
    group,
    hullInfo: { halfWidths: hullHalfWidths(36), zMin: Z_MIN, zMax: Z_MAX, bowZ: SHIP_HULL.bowZ },
    wheel,
    update({ dt = 0, time = 0, boom = 0, sail = 0.7, rudderAngle = 0, windLocalX = 1, windLocalZ = 0 }) {
      flagTime = time;
      windLocal.x = windLocalX;
      windLocal.z = windLocalZ;
      // boom: positif = ke kanan kapal (starboard, -X lokal). Layar membentang dari tiang ke arah boom.
      for (const b of booms) {
        b.pivot.rotation.y = boom * b.scaleTrim;
        b.body.scale.y = 0.14 + 0.86 * sail;
        // layar menggembung ke sisi boom berada (geometri menggembung ke +X)
        b.sail.scale.x = boom <= 0.02 ? 1 : -1;
      }
      // jib (mengarah ke depan, +Z) berayun ke sisi boom; disusutkan saat layar digulung
      jibPivot.rotation.y = -boom * 0.42;
      jib.scale.x = boom <= 0.02 ? 1 : -1;
      jib.scale.y = 0.12 + 0.88 * sail;
      // kemudi berputar sesuai sudut kemudi
      wheel.rotation.x = -rudderAngle * 3.2;

      // bendera mengepak mengikuti arah angin semu lokal
      const wl = Math.hypot(windLocal.x, windLocal.z);
      const ang = wl > 1e-3 ? Math.atan2(-windLocal.z, -windLocal.x) : Math.PI;
      flag.rotation.y = ang + Math.sin(time * 1.7) * 0.12;
      const pos = flagGeo.attributes.position;
      const arr = pos.array;
      const strength = Math.min(1, wl / 8);
      for (let i = 0; i < arr.length; i += 3) {
        const bx = flagBase[i];
        const by = flagBase[i + 1];
        const k = bx / 3.0;
        const wave = Math.sin(bx * 2.6 - time * 7.5 + by * 1.2) * 0.2 + Math.sin(bx * 5.1 - time * 11.3) * 0.07;
        arr[i + 2] = flagBase[i + 2] + wave * k * (0.35 + 0.65 * strength);
        arr[i + 1] = flagBase[i + 1] - k * k * 0.28 * (1 - 0.4 * strength);
      }
      pos.needsUpdate = true;
    },
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      for (const m of [hullMat, deckMat, woodMat, darkWoodMat, metalMat, brassMat, sailMat, flagMat, ropeMat, winMat]) m.dispose();
    },
  };
}

// ===========================================================================
// Pulau-pulau kecil: perbukitan batu berumput dengan pantai pasir, karang, dan
// pohon tropis. Semuanya di layer 1 agar terpantul di laut.
// ===========================================================================

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function terrainNoise(x, y, z) {
  return (
    Math.sin(x * 1.7 + Math.cos(z * 1.3 + y)) * 0.5 +
    Math.sin(z * 2.3 + Math.cos(x * 2.1 - y * 0.8)) * 0.28 +
    Math.sin((x + y + z) * 3.7) * 0.14 +
    0.5
  );
}

function makeIsland(seed, radius, height) {
  const rand = seeded(seed);
  const off = rand() * 40;
  // IcosahedronGeometry tidak terindeks: setiap segitiga punya verteks sendiri.
  // Gabungkan dulu agar normal dihitung mulus antar segitiga (bukan faset datar).
  const base = new THREE.IcosahedronGeometry(1, 10);
  const geo = mergeVertices(base, 1e-3);
  base.dispose();
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color('#e0c99a');
  const cSandWet = new THREE.Color('#ab9670');
  const cGrass = new THREE.Color('#6f9442');
  const cGrassDark = new THREE.Color('#426b2f');
  const cRock = new THREE.Color('#8a8172');
  const cRockDark = new THREE.Color('#615a51');
  const tmpC = new THREE.Color();
  const tmpRock = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = terrainNoise(x * 1.6 + off, y * 1.6, z * 1.6 + off);
    const n2 = terrainNoise(x * 4.1 - off, y * 4.1 + off, z * 4.1);
    const ridge = Math.pow(Math.max(0, y), 1.15);
    const ring = 0.72 + 0.3 * n1 + 0.08 * n2;
    const px = x * radius * ring;
    const pz = z * radius * ring;
    let py;
    if (y >= 0) {
      py = ridge * height * (0.62 + 0.55 * n1 + 0.14 * n2) + (n2 - 0.5) * height * 0.06;
    } else {
      py = y * 2.2 - 0.7;
      // paparan pasir landai di sekitar garis pantai
      const flat = Math.max(0, 1 - Math.abs(y) * 5.0);
      py = Math.min(py, 0.35 * flat);
    }
    pos.setXYZ(i, px, py, pz);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const slope = 1 - nrm.getY(i);
    const hN = py / height;
    const grain = terrainNoise(pos.getX(i) * 0.07, py * 0.1, pos.getZ(i) * 0.07);
    const beachTop = 3.0 + grain * 2.0;
    if (py < 0.3) {
      tmpC.copy(cSandWet).lerp(cSand, Math.min(1, Math.max(0, (py + 0.6) / 0.9)));
    } else if (py < beachTop && slope < 0.55) {
      // pita pantai pasir lebar, lalu menyatu ke rumput di bagian atasnya
      tmpC.copy(cSand).lerp(cGrass, Math.min(1, Math.max(0, (py - (beachTop - 1.2)) / 1.2)));
    } else {
      tmpC.copy(cGrass).lerp(cGrassDark, Math.min(1, Math.max(0, grain * 1.1 + hN * 0.45)));
      // batu hanya di lereng curam dan puncak tinggi; sisanya tetap hijau
      const rockMix = Math.min(1, Math.max(0, (slope - 0.22) * 3.0 + (hN - 0.8) * 2.2 + (grain - 0.5) * 0.4));
      tmpRock.copy(cRock).lerp(cRockDark, Math.min(1, slope * 1.5));
      tmpC.lerp(tmpRock, rockMix);
    }
    const shade = 0.9 + 0.18 * grain;
    colors[i * 3] = tmpC.r * shade;
    colors[i * 3 + 1] = tmpC.g * shade;
    colors[i * 3 + 2] = tmpC.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: false });
  const land = new THREE.Mesh(geo, mat);
  land.castShadow = true;
  land.receiveShadow = true;
  group.add(land);

  // karang di garis pantai
  const rockMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#6b6258'), roughness: 0.95, flatShading: true });
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockCount = Math.round(8 + radius * 0.14);
  for (let i = 0; i < rockCount; i++) {
    const a = rand() * Math.PI * 2;
    const rr = radius * (0.74 + rand() * 0.34);
    const s = 0.9 + rand() * (1.3 + radius * 0.035);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.set(Math.cos(a) * rr, -0.3 + rand() * 0.8, Math.sin(a) * rr);
    rock.scale.set(s * (0.8 + rand() * 0.7), s * (0.55 + rand() * 0.5), s * (0.8 + rand() * 0.7));
    rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  }

  // pohon: batang ramping melengkung + tajuk bulat hijau
  const trunkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#5a4630'), roughness: 0.9 });
  const leafMatA = new THREE.MeshStandardMaterial({ color: new THREE.Color('#3d6e32'), roughness: 0.9 });
  const leafMatB = new THREE.MeshStandardMaterial({ color: new THREE.Color('#5a8d42'), roughness: 0.9 });
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  const treeCount = Math.round(16 + radius * 0.5);
  let placed = 0;
  let guard = 0;
  while (placed < treeCount && guard++ < treeCount * 20) {
    const vi = Math.floor(rand() * pos.count);
    const py = pos.getY(vi);
    const ny = nrm.getY(vi);
    if (py < 2.2 || py > height * 0.72 || ny < 0.72) continue;
    const tx = pos.getX(vi);
    const tz = pos.getZ(vi);
    const th = 3.4 + rand() * 3.2;
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(tx, py - 0.25, tz);
    trunk.scale.set(1 + th * 0.08, th, 1 + th * 0.08);
    trunk.rotation.z = (rand() - 0.5) * 0.24;
    trunk.rotation.x = (rand() - 0.5) * 0.2;
    trunk.castShadow = true;
    group.add(trunk);
    const leafMat = rand() > 0.5 ? leafMatA : leafMatB;
    const blobs = 2 + (rand() > 0.45 ? 1 : 0);
    const topX = tx + Math.sin(trunk.rotation.z) * -th * 0.6;
    const topZ = tz + Math.sin(trunk.rotation.x) * th * 0.6;
    for (let k = 0; k < blobs; k++) {
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      const s = 1.5 + rand() * 1.2;
      leaf.position.set(
        topX + (rand() - 0.5) * 2.0,
        py + th * 0.92 + k * 0.7 + rand() * 0.4,
        topZ + (rand() - 0.5) * 2.0
      );
      leaf.scale.set(s * 1.25, s * 0.72, s * 1.25);
      leaf.rotation.set(rand() * 2, rand() * 2, rand() * 2);
      leaf.castShadow = true;
      group.add(leaf);
    }
    placed++;
  }

  group.traverse((o) => {
    o.layers.set(1);
  });
  return group;
}

export function createIslands() {
  const defs = [
    { x: 128, z: 330, r: 44, h: 23, seed: 11 },
    { x: -205, z: 130, r: 33, h: 20, seed: 29 },
    { x: -35, z: -430, r: 40, h: 27, seed: 47 },
    { x: 445, z: -65, r: 58, h: 46, seed: 73 },
    { x: -380, z: -520, r: 36, h: 25, seed: 101 },
  ];
  const group = new THREE.Group();
  group.name = 'islands';
  const list = [];
  for (const d of defs) {
    const g = makeIsland(d.seed, d.r, d.h);
    g.position.set(d.x, 0, d.z);
    g.rotation.y = (d.seed % 17) * 0.37;
    group.add(g);
    list.push({ x: d.x, z: d.z, r: d.r * 0.72, group: g });
  }
  return {
    group,
    list,
    shift(dx, dz) {
      for (const c of list) {
        c.x -= dx;
        c.z -= dz;
        c.group.position.set(c.x, 0, c.z);
      }
    },
  };
}
