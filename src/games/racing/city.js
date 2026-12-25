import * as THREE from 'three';

// ============================================================
// Konstanta sirkuit
// ============================================================
export const TRACK = {
  // Lebar jalan & ukuran kota.
  ROAD_WIDTH: 14,
  BLOCK: 36, // jarak antar pusat jalan (grid kota)
  CITY: 5, // jumlah blok per sisi (grid 5x5 jalan)
  ROAD_Y: 0.01, // sedikit di atas tanah anti z-fighting
  SIDEWALK_W: 3.2,
};

// Titik control rute (searah jarum jam melingkari blok tengah).
export const WAYPOINTS = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: -1 },
  { x: 1, z: -1 },
  { x: 1, z: 1 },
  { x: 2, z: 1 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
  { x: -2, z: -2 },
  { x: -2, z: -1 },
  { x: -1, z: -1 },
  { x: -1, z: 1 },
  { x: -2, z: 1 },
].map((p) => ({ x: p.x * TRACK.BLOCK, z: p.z * TRACK.BLOCK }));

// Grid jalan: garis horizontal & vertikal pada index -2..2.
const GRID_INDEX = [-2, -1, 0, 1, 2];

function makeWindowTexture() {
  // Texture jendela gedung prosedural: grid titik terang di fasading gelap.
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#17233a';
  ctx.fillRect(0, 0, s, s);
  const cols = 6;
  const cell = s / cols;
  for (let y = 0; y < cols; y++) {
    for (let x = 0; x < cols; x++) {
      if (Math.random() < 0.42) continue; // sebagian jendela mati
      const warm = Math.random() < 0.75;
      ctx.fillStyle = warm ? 'rgba(255,196,110,0.9)' : 'rgba(134,216,255,0.8)';
      ctx.fillRect(x * cell + cell * 0.28, y * cell + cell * 0.3, cell * 0.44, cell * 0.4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoadTexture() {
  // Texture aspal + marka tengah putus-putus (diulang sepanjang jalan).
  const w = 64;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1c2434';
  ctx.fillRect(0, 0, w, h);
  // Tepi jalan
  ctx.fillStyle = 'rgba(251,245,232,0.55)';
  ctx.fillRect(2, 0, 2, h);
  ctx.fillRect(w - 4, 0, 2, h);
  // Marka tengah putus-putus
  ctx.fillStyle = 'rgba(251,245,232,0.75)';
  ctx.fillRect(w / 2 - 1.5, h * 0.08, 3, h * 0.42);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================
// Kota: tanah, jalan, gedung, pencahayaan
// ============================================================
export function createCity() {
  const group = new THREE.Group();
  const windowTex = makeWindowTexture();
  const roadTex = makeRoadTexture();
  const roadMats = [];

  // ---- Tanah kota ----
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(440, 440),
    new THREE.MeshStandardMaterial({ color: 0x111a29, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // ---- Jalan (grid) ----
  const span = (TRACK.CITY - 1) * TRACK.BLOCK + TRACK.ROAD_WIDTH + 24;
  const roadGeo = new THREE.PlaneGeometry(TRACK.ROAD_WIDTH, span);
  const ROAD_LEN = span;
  for (const i of GRID_INDEX) {
    const at = i * TRACK.BLOCK;
    for (const vertical of [true, false]) {
      const mat = new THREE.MeshStandardMaterial({
        map: roadTex.clone(),
        roughness: 0.92,
      });
      mat.map.repeat.set(1, ROAD_LEN / 16);
      mat.map.needsUpdate = true;
      roadMats.push(mat);
      const road = new THREE.Mesh(roadGeo, mat);
      road.rotation.x = -Math.PI / 2;
      if (!vertical) road.rotation.z = Math.PI / 2;
      road.position.set(vertical ? at : 0, TRACK.ROAD_Y, vertical ? 0 : at);
      road.receiveShadow = true;
      group.add(road);
    }
  }

  // ---- Gedung di tiap blok antar jalan ----
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const buildingMats = [];
  const buildingMat = new THREE.MeshStandardMaterial({
    map: windowTex,
    roughness: 0.85,
  });
  buildingMat.map.repeat.set(2, 3);
  buildingMats.push(buildingMat);

  const buildings = new THREE.InstancedMesh(
    boxGeo,
    buildingMat,
    (TRACK.CITY - 1) * (TRACK.CITY - 1) * 2,
  );
  const dummy = new THREE.Object3D();
  let bi = 0;
  for (let gx = 0; gx < TRACK.CITY - 1; gx++) {
    for (let gz = 0; gz < TRACK.CITY - 1; gz++) {
      const cx = (gx - 1.5) * TRACK.BLOCK;
      const cz = (gz - 1.5) * TRACK.BLOCK;
      // Dua gedung per blok dengan tinggi acak.
      for (const [ox, oz, w, d] of [
        [-7.5, -7.5, 13, 13],
        [7, 6, 12, 15],
      ]) {
        const h = 10 + ((gx * 7 + gz * 13 + ox) % 4) * 6 + (ox > 0 ? 4 : 0);
        dummy.position.set(cx + ox, h / 2, cz + oz);
        dummy.scale.set(w, h, d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        buildings.setMatrixAt(bi++, dummy.matrix);
      }
    }
  }
  buildings.castShadow = true;
  buildings.receiveShadow = true;
  group.add(buildings);

  return { group, roadMats, buildingMats };
}

// Proyeksi dunia -> koordinat minimap (canvas 2D).
export function worldToMinimap(x, z, size = 150) {
  const span = (TRACK.CITY - 1) * TRACK.BLOCK + TRACK.ROAD_WIDTH;
  const scale = (size - 14) / span;
  return {
    x: size / 2 + x * scale,
    y: size / 2 + z * scale,
  };
}
