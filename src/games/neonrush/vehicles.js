import * as THREE from 'three';

function bright(hexOrColor, multiplier) {
  const color = hexOrColor instanceof THREE.Color ? hexOrColor.clone() : new THREE.Color(hexOrColor);
  return color.multiplyScalar(multiplier);
}

// Profil samping mobil (depan = +x pada shape, dipetakan ke -Z dunia).
function buildBodyGeometry({ length, width, height, boxy = false }) {
  const hl = length / 2;
  const shape = new THREE.Shape();

  if (boxy) {
    shape.moveTo(-hl, 0.16);
    shape.lineTo(-hl, height * 0.94);
    shape.lineTo(-hl * 0.88, height);
    shape.lineTo(hl * 0.28, height * 0.97);
    shape.lineTo(hl * 0.56, 0.66);
    shape.lineTo(hl * 0.98, 0.5);
    shape.lineTo(hl, 0.16);
  } else {
    shape.moveTo(-hl, 0.15);
    shape.lineTo(-hl * 0.98, 0.55);
    shape.lineTo(-hl * 0.86, height * 0.68);
    shape.lineTo(-hl * 0.46, height * 0.73);
    shape.lineTo(-hl * 0.1, height * 0.93);
    shape.lineTo(hl * 0.12, height * 0.94);
    shape.lineTo(hl * 0.36, height * 0.67);
    shape.lineTo(hl * 0.66, height * 0.58);
    shape.lineTo(hl, height * 0.4);
    shape.lineTo(hl, 0.15);
  }
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - 0.2,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  // Shape x -> -Z (depan mobil), extrude z -> X (lebar).
  geometry.rotateY(Math.PI / 2);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  geometry.translate(-(box.min.x + box.max.x) / 2, 0, 0);
  return geometry;
}

function buildCanopyGeometry({ length, width, height }) {
  const hl = length / 2;
  const shape = new THREE.Shape();
  shape.moveTo(hl * 0.32, height * 0.64);
  shape.lineTo(hl * 0.1, height * 0.99);
  shape.lineTo(-hl * 0.4, height * 0.96);
  shape.lineTo(-hl * 0.64, height * 0.7);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width * 0.66 - 0.08,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.045,
    bevelSegments: 2,
  });
  geometry.rotateY(Math.PI / 2);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  geometry.translate(-(box.min.x + box.max.x) / 2, 0, 0);
  return geometry;
}

function addWheels(group, { length, width, radius, hubMaterial = null }) {
  const wheelGeometry = new THREE.CylinderGeometry(radius, radius, 0.3, 16);
  wheelGeometry.rotateZ(Math.PI / 2);
  const wheelMaterial = new THREE.MeshStandardMaterial({
    color: 0x07070f,
    roughness: 0.86,
    metalness: 0.15,
  });

  const wheels = [];
  for (const z of [-length * 0.3, length * 0.31]) {
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
      wheel.position.set(side * (width / 2 - 0.03), radius, z);
      group.add(wheel);
      wheels.push(wheel);

      if (hubMaterial) {
        const hubGeometry = new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, 0.32, 12);
        hubGeometry.rotateZ(Math.PI / 2);
        const hub = new THREE.Mesh(hubGeometry, hubMaterial);
        hub.position.x = side * 0.01;
        wheel.add(hub);
      }
    }
  }
  return { wheels, radius };
}

function addShadow(group, shadowTexture, width, length) {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.5, length * 1.35),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.035;
  shadow.renderOrder = 1;
  group.add(shadow);
  return shadow;
}

function addUnderglow(group, glowTexture, width, length, color, opacity) {
  const material = new THREE.MeshBasicMaterial({
    map: glowTexture,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.055;
  mesh.renderOrder = 2;
  group.add(mesh);
  return material;
}

function litBox(group, width, height, depth, color, multiplier, x, y, z) {
  const material = new THREE.MeshBasicMaterial({ color: bright(color, multiplier) });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

// ---------- Mobil pemain ----------
export function createPlayerCar({ glowTexture, shadowTexture }) {
  const group = new THREE.Group();
  const dimensions = { length: 4.3, width: 2.0, height: 1.04 };
  const hl = dimensions.length / 2;
  const hw = dimensions.width / 2;

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xb9c6f2,
    metalness: 0.78,
    roughness: 0.26,
    envMapIntensity: 1.05,
  });
  const body = new THREE.Mesh(buildBodyGeometry(dimensions), bodyMaterial);
  group.add(body);

  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x070b1f,
    metalness: 0.92,
    roughness: 0.12,
    envMapIntensity: 1.5,
  });
  const canopy = new THREE.Mesh(buildCanopyGeometry(dimensions), glassMaterial);
  group.add(canopy);

  const darkMaterial = new THREE.MeshStandardMaterial({
    color: 0x0c0e1e,
    metalness: 0.5,
    roughness: 0.45,
  });

  // Spoiler belakang.
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(dimensions.width * 0.92, 0.06, 0.34), darkMaterial);
  spoiler.position.set(0, 0.9, hl * 0.86);
  group.add(spoiler);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.08), darkMaterial);
    strut.position.set(side * dimensions.width * 0.32, 0.79, hl * 0.86);
    group.add(strut);
  }

  // Strip samping neon.
  for (const side of [-1, 1]) {
    const strip = litBox(group, 0.035, 0.045, dimensions.length * 0.56, 0x35f2ff, 1.9, side * (hw + 0.015), 0.36, 0.1);
    strip.renderOrder = 3;
  }

  // Lampu depan (cyan) dan lampu belakang (pink).
  litBox(group, dimensions.width * 0.6, 0.075, 0.05, 0x9ff8ff, 2.4, 0, 0.44, -hl - 0.08);
  litBox(group, dimensions.width * 0.78, 0.075, 0.05, 0xff3d9a, 2.5, 0, 0.58, hl + 0.08);

  // Knalpot / thruster.
  const pipeMaterial = new THREE.MeshBasicMaterial({ color: bright(0x9ff8ff, 2.2) });
  const pipes = [];
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.06), pipeMaterial);
    pipe.position.set(side * 0.46, 0.3, hl + 0.09);
    group.add(pipe);
    pipes.push(pipe);
  }

  const hubMaterial = new THREE.MeshStandardMaterial({
    color: 0x35f2ff,
    emissive: 0x35f2ff,
    emissiveIntensity: 1.5,
    metalness: 0.4,
    roughness: 0.3,
  });
  const { wheels, radius } = addWheels(group, {
    length: dimensions.length,
    width: dimensions.width,
    radius: 0.37,
    hubMaterial,
  });

  addShadow(group, shadowTexture, dimensions.width, dimensions.length);
  const underglowMaterial = addUnderglow(group, glowTexture, dimensions.width * 1.75, dimensions.length * 1.4, 0x35f2ff, 0.5);

  // Pendar thruster di belakang mobil.
  const exhaustMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0x7df9ff,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustGlow = new THREE.Sprite(exhaustMaterial);
  exhaustGlow.position.set(0, 0.4, hl + 0.8);
  exhaustGlow.scale.set(2.8, 1.8, 1);
  group.add(exhaustGlow);

  return {
    group,
    dimensions,
    halfWidth: hw,
    halfLength: hl,
    update(dt, { speed, boost, time }) {
      for (const wheel of wheels) {
        wheel.rotation.x -= (speed * dt) / radius;
      }
      const flicker = 0.88 + Math.sin(time * 41) * 0.08 + Math.random() * 0.06;
      underglowMaterial.opacity = 0.42 + boost * 0.34 + Math.sin(time * 4.2) * 0.035;
      exhaustMaterial.opacity = 0.28 + boost * 0.62;
      exhaustMaterial.color.setHex(boost > 0.25 ? 0xffb86b : 0x7df9ff);
      exhaustGlow.scale.set((2.4 + boost * 2.4) * flicker, (1.5 + boost * 1.4) * flicker, 1);
      const pipeScale = 0.85 + boost * 0.55;
      for (const pipe of pipes) pipe.scale.set(pipeScale, 1, 1);
    },
  };
}

// ---------- Mobil lalu lintas ----------
export const TRAFFIC_VARIANTS = [
  { id: 'sedan', length: 4.7, width: 2.05, height: 1.02, boxy: false, wheelRadius: 0.37 },
  { id: 'compact', length: 3.95, width: 1.95, height: 1.06, boxy: false, wheelRadius: 0.35 },
  { id: 'van', length: 6.0, width: 2.36, height: 1.45, boxy: true, wheelRadius: 0.43 },
];

export function createTrafficCar({ variant, glowTexture, shadowTexture }) {
  const group = new THREE.Group();
  const { length, width, height, boxy } = variant;
  const hl = length / 2;
  const hw = width / 2;

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xff3d9a,
    metalness: 0.62,
    roughness: 0.3,
    emissive: 0x000000,
    envMapIntensity: 1.05,
  });
  group.add(new THREE.Mesh(buildBodyGeometry(variant), bodyMaterial));

  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x060a1c,
    metalness: 0.9,
    roughness: 0.15,
    envMapIntensity: 1.4,
  });

  if (boxy) {
    // Jendela samping & depan untuk van.
    for (const side of [-1, 1]) {
      const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(0.035, height * 0.26, length * 0.34), glassMaterial);
      windowMesh.position.set(side * (hw + 0.01), height * 0.72, -length * 0.12);
      group.add(windowMesh);
    }
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(width * 0.74, height * 0.28, 0.05), glassMaterial);
    windshield.position.set(0, height * 0.77, -length * 0.36);
    windshield.rotation.x = 0.32;
    group.add(windshield);

    const roofBox = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.62, 0.28, length * 0.36),
      new THREE.MeshStandardMaterial({ color: 0x1b1d33, metalness: 0.4, roughness: 0.55 }),
    );
    roofBox.position.set(0, height + 0.14, length * 0.08);
    group.add(roofBox);
  } else {
    group.add(new THREE.Mesh(buildCanopyGeometry(variant), glassMaterial));
  }

  const { wheels, radius } = addWheels(group, {
    length,
    width,
    radius: variant.wheelRadius,
  });

  // Lampu belakang terang (kita melihat bagian belakang mobil).
  litBox(group, width * 0.8, 0.085, 0.05, 0xff2e63, 1.9, 0, boxy ? height * 0.5 : 0.58, hl + 0.09);
  litBox(group, width * 0.24, 0.06, 0.05, 0xffc857, 1.4, 0, boxy ? height * 0.86 : 0.8, hl + 0.09);
  litBox(group, width * 0.5, 0.05, 0.05, 0xfff1e0, 1.4, 0, 0.42, -hl - 0.08);

  addShadow(group, shadowTexture, width, length);
  const glowMaterial = addUnderglow(group, glowTexture, width * 1.5, length * 1.2, 0xff3d9a, 0.18);

  return {
    group,
    variant,
    halfWidth: hw,
    halfLength: hl,
    length,
    width,
    wheels,
    wheelRadius: radius,
    active: false,
    setColor(hex) {
      bodyMaterial.color.setHex(hex);
      bodyMaterial.emissive.setHex(hex);
      bodyMaterial.emissive.multiplyScalar(0.12);
      glowMaterial.color.setHex(hex);
    },
    spinWheels(dt, speed) {
      for (const wheel of wheels) {
        wheel.rotation.x -= (speed * dt) / radius;
      }
    },
  };
}

// ---------- Orb energi ----------
export function createOrb({ glowTexture }) {
  const group = new THREE.Group();
  const visual = new THREE.Group();
  group.add(visual);

  const coreMaterial = new THREE.MeshStandardMaterial({
    color: 0x35f2ff,
    emissive: 0x35f2ff,
    emissiveIntensity: 2.4,
    metalness: 0.25,
    roughness: 0.25,
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), coreMaterial);
  visual.add(core);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: bright(0x9ff8ff, 1.8),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.035, 8, 40), ringMaterial);
  ring.rotation.x = Math.PI / 2.4;
  visual.add(ring);

  const haloMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0x35f2ff,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.scale.set(3.6, 3.6, 1);
  visual.add(halo);

  return {
    group,
    visual,
    gold: false,
    setKind(gold) {
      this.gold = gold;
      const main = gold ? 0xffc857 : 0x35f2ff;
      const accent = gold ? 0xffe9a8 : 0x9ff8ff;
      coreMaterial.color.setHex(main);
      coreMaterial.emissive.setHex(main);
      ringMaterial.color.copy(bright(accent, 1.8));
      haloMaterial.color.setHex(main);
    },
    update(dt, time, phase = 0) {
      visual.position.y = 1.3 + Math.sin(time * 3.2 + phase) * 0.2;
      visual.rotation.y += dt * 2.4;
      core.rotation.x += dt * 2.1;
      ring.rotation.z += dt * 3.1;
      const pulse = 1 + Math.sin(time * 5 + phase) * 0.07;
      halo.scale.set(3.6 * pulse, 3.6 * pulse, 1);
    },
  };
}
