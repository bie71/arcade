import * as THREE from 'three';
import { SUN, PLANETS } from './data.js';
import {
  createSurfaceMaterial,
  createCloudMaterial,
  createAtmosphereMaterial,
  createSunMaterial,
  createRingMaterial,
  createNebulaMaterial,
  createStarMaterial,
  createGlowTexture,
} from './shaders.js';

const PLANET_GEOMETRY = new THREE.SphereGeometry(1, 64, 48);
const MOON_GEOMETRY = new THREE.SphereGeometry(1, 36, 26);
const UP = new THREE.Vector3(0, 1, 0);

function circlePoints(radius, segments = 180) {
  const points = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return points;
}

function createOrbitLine(radius, color, opacity) {
  const geometry = new THREE.BufferGeometry().setFromPoints(circlePoints(radius));
  const material = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.LineLoop(geometry, material);
}

function createStars(pixelRatio) {
  const COUNT = 7000;
  const BAND_COUNT = 1800;
  const total = COUNT + BAND_COUNT;
  const positions = new Float32Array(total * 3);
  const sizes = new Float32Array(total);
  const phases = new Float32Array(total);
  const colors = new Float32Array(total * 3);

  const palette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#bcd6ff'),
    new THREE.Color('#9bbcff'),
    new THREE.Color('#ffe4bd'),
    new THREE.Color('#ffd0c2'),
    new THREE.Color('#d9c8ff'),
  ];

  const dir = new THREE.Vector3();
  const bandQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.3, 1.05));

  for (let i = 0; i < total; i++) {
    if (i < COUNT) {
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      dir.set(s * Math.cos(theta), u, s * Math.sin(theta));
    } else {
      // Bintang tambahan terkonsentrasi di pita galaksi
      const theta = Math.random() * Math.PI * 2;
      const spread = (Math.random() + Math.random() + Math.random() - 1.5) * 0.2;
      dir.set(Math.cos(theta), spread, Math.sin(theta)).applyQuaternion(bandQuat).normalize();
    }

    const radius = 1000 + Math.random() * 1500;
    positions[i * 3] = dir.x * radius;
    positions[i * 3 + 1] = dir.y * radius;
    positions[i * 3 + 2] = dir.z * radius;

    const bright = Math.random();
    sizes[i] = i < COUNT ? 1.2 + Math.pow(bright, 3) * 5.2 : 0.8 + Math.pow(bright, 2) * 2.6;
    phases[i] = Math.random();

    const color = palette[Math.floor(Math.random() * palette.length)];
    const dim = 0.55 + Math.random() * 0.45;
    colors[i * 3] = color.r * dim;
    colors[i * 3 + 1] = color.g * dim;
    colors[i * 3 + 2] = color.b * dim;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

  const material = createStarMaterial(pixelRatio);
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, material };
}

function createAsteroidBelt(scene) {
  const COUNT = 760;
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshStandardMaterial({
    color: 0x8d8175,
    roughness: 0.94,
    metalness: 0.05,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  const dummy = new THREE.Object3D();
  const radius = 166;
  const depth = 30;

  for (let i = 0; i < COUNT; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = radius + (Math.random() + Math.random() - 1) * (depth / 2);
    dummy.position.set(
      Math.cos(angle) * r,
      (Math.random() - 0.5) * 7,
      Math.sin(angle) * r,
    );
    dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    const scale = 0.35 + Math.pow(Math.random(), 2.2) * 1.5;
    dummy.scale.set(scale, scale * (0.7 + Math.random() * 0.5), scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}

export function createGalaxyScene(scene, renderer) {
  const pixelRatio = renderer.getPixelRatio();
  const disposables = [];
  const timedMaterials = [];
  const bodies = new Map();
  const planets = [];
  const planetOrbitLines = [];
  const moonOrbitLines = [];

  scene.background = new THREE.Color(0x03040c);

  // ---------- Langit: nebula + bintang ----------
  const nebulaMaterial = createNebulaMaterial();
  const nebula = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 32), nebulaMaterial);
  nebula.frustumCulled = false;
  nebula.renderOrder = -100;
  scene.add(nebula);
  timedMaterials.push(nebulaMaterial);

  const { points: starPoints, material: starMaterial } = createStars(pixelRatio);
  scene.add(starPoints);
  timedMaterials.push(starMaterial);

  // ---------- Cahaya ----------
  const sunLight = new THREE.PointLight(0xffe2b8, 2.6, 0, 0);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x334466, 0.7));

  // ---------- Matahari ----------
  const sunGroup = new THREE.Group();
  scene.add(sunGroup);
  const sunMaterial = createSunMaterial();
  const sunMesh = new THREE.Mesh(PLANET_GEOMETRY, sunMaterial);
  sunMesh.scale.setScalar(SUN.radius);
  sunGroup.add(sunMesh);
  timedMaterials.push(sunMaterial);

  const glowTexture = createGlowTexture();
  disposables.push(glowTexture);
  const glowLayers = [
    { scale: 62, opacity: 0.62 },
    { scale: 118, opacity: 0.2 },
    { scale: 205, opacity: 0.07 },
  ].map((layer) => {
    const material = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffd9a0,
      transparent: true,
      opacity: layer.opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.setScalar(layer.scale * (SUN.radius / 16));
    sprite.userData.baseScale = sprite.scale.x;
    sunGroup.add(sprite);
    disposables.push(material);
    return sprite;
  });

  bodies.set(SUN.id, {
    config: SUN,
    object: sunGroup,
    mesh: sunMesh,
    radius: SUN.radius,
    viewFactor: SUN.viewFactor,
    isMoon: false,
  });

  // ---------- Planet ----------
  for (const planet of PLANETS) {
    const orbitGroup = new THREE.Group();
    orbitGroup.rotation.x = planet.inclination ?? 0;
    orbitGroup.rotation.z = (planet.inclination ?? 0) * 0.45;
    scene.add(orbitGroup);

    const orbitLine = createOrbitLine(planet.orbitRadius, planet.accent, 0.14);
    orbitGroup.add(orbitLine);
    planetOrbitLines.push({ line: orbitLine, planetId: planet.id });

    const pivot = new THREE.Group();
    pivot.rotation.y = planet.orbitAngle ?? 0;
    orbitGroup.add(pivot);

    const planetGroup = new THREE.Group();
    planetGroup.position.x = planet.orbitRadius;
    pivot.add(planetGroup);

    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = planet.tilt ?? 0;
    planetGroup.add(tiltGroup);

    const surfaceMaterial = createSurfaceMaterial(planet.surface);
    timedMaterials.push(surfaceMaterial);
    const mesh = new THREE.Mesh(PLANET_GEOMETRY, surfaceMaterial);
    mesh.scale.setScalar(planet.radius);
    mesh.userData.bodyId = planet.id;
    tiltGroup.add(mesh);

    let cloudMesh = null;
    if (planet.cloud) {
      const cloudMaterial = createCloudMaterial({
        ...planet.cloud,
        seed: planet.cloud.seed ?? (planet.surface.seed ?? 1) + 7.7,
      });
      timedMaterials.push(cloudMaterial);
      cloudMesh = new THREE.Mesh(PLANET_GEOMETRY, cloudMaterial);
      cloudMesh.scale.setScalar(planet.radius * 1.018);
      tiltGroup.add(cloudMesh);
    }

    if (planet.atmosphere) {
      const atmosphereMaterial = createAtmosphereMaterial(planet.atmosphere);
      const shell = new THREE.Mesh(PLANET_GEOMETRY, atmosphereMaterial);
      shell.scale.setScalar(planet.radius * 1.07);
      shell.renderOrder = 2;
      tiltGroup.add(shell);
      timedMaterials.push(atmosphereMaterial);
    }

    if (planet.rings) {
      const ringMaterial = createRingMaterial(planet.rings);
      // Geometri memakai rasio (inner/outer) lalu diskalakan sebesar radius planet,
      // supaya shader cincin bisa memetakan pita dari koordinat objek.
      const ringGeometry = new THREE.RingGeometry(planet.rings.inner, planet.rings.outer, 160, 6);
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.scale.setScalar(planet.radius);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 1;
      tiltGroup.add(ring);
      timedMaterials.push(ringMaterial);
    }

    const entry = {
      config: planet,
      object: planetGroup,
      mesh,
      radius: planet.radius,
      viewFactor: planet.viewFactor ?? 4.4,
      isMoon: false,
    };
    bodies.set(planet.id, entry);

    // ---------- Satelit alami ----------
    const moons = [];
    for (const moon of planet.moons) {
      const moonPlane = new THREE.Group();
      moonPlane.rotation.x = moon.inclination ?? 0;
      planetGroup.add(moonPlane);

      const moonOrbit = createOrbitLine(moon.distance, planet.accent, 0.0);
      moonOrbitLines.push({ line: moonOrbit, parentId: planet.id });
      moonPlane.add(moonOrbit);

      const moonPivot = new THREE.Group();
      moonPivot.rotation.y = moon.phase ?? 0;
      moonPlane.add(moonPivot);

      const moonGroup = new THREE.Group();
      moonGroup.position.x = moon.distance;
      moonPivot.add(moonGroup);

      const moonMaterial = createSurfaceMaterial(moon.surface);
      timedMaterials.push(moonMaterial);
      const moonMesh = new THREE.Mesh(MOON_GEOMETRY, moonMaterial);
      moonMesh.scale.setScalar(moon.radius);
      moonMesh.userData.bodyId = moon.id;
      moonGroup.add(moonMesh);

      if (moon.atmosphere) {
        const atmosphereMaterial = createAtmosphereMaterial(moon.atmosphere);
        const shell = new THREE.Mesh(MOON_GEOMETRY, atmosphereMaterial);
        shell.scale.setScalar(moon.radius * 1.09);
        shell.renderOrder = 2;
        moonGroup.add(shell);
        timedMaterials.push(atmosphereMaterial);
      }

      bodies.set(moon.id, {
        config: { ...moon, parentId: planet.id, parentName: planet.name },
        object: moonGroup,
        mesh: moonMesh,
        radius: moon.radius,
        viewFactor: moon.viewFactor ?? 8.5,
        isMoon: true,
        parentId: planet.id,
      });

      moons.push({
        config: moon,
        pivot: moonPivot,
        mesh: moonMesh,
        angle: moon.phase ?? 0,
        speed: moon.speed ?? 0.2,
        spin: moon.spin ?? 0.1,
      });
    }

    planets.push({
      config: planet,
      pivot,
      orbitAngle: planet.orbitAngle ?? 0,
      orbitSpeed: planet.orbitSpeed ?? 0.01,
      mesh,
      cloudMesh,
      spin: planet.spin ?? 0.1,
      moons,
    });
  }

  // ---------- Sabuk asteroid ----------
  const asteroidBelt = createAsteroidBelt(scene);

  let focusId = 'system';

  function setFocus(id) {
    focusId = id;
    const body = bodies.get(id);
    const activePlanet = body?.isMoon ? body.parentId : id;

    for (const item of planetOrbitLines) {
      if (id === 'system') {
        item.line.material.opacity = 0.2;
      } else {
        item.line.material.opacity = item.planetId === activePlanet ? 0.5 : 0.055;
      }
    }
    for (const item of moonOrbitLines) {
      const show = body?.isMoon
        ? item.parentId === body.parentId
        : item.parentId === id;
      item.line.material.opacity = show ? 0.34 : 0;
    }
    return activePlanet;
  }

  function update(dt, elapsed) {
    for (const material of timedMaterials) {
      if (material.uniforms?.uTime) material.uniforms.uTime.value = elapsed;
    }

    for (const planet of planets) {
      planet.orbitAngle += planet.orbitSpeed * dt;
      planet.pivot.rotation.y = planet.orbitAngle;
      planet.mesh.rotation.y += planet.spin * dt;
      if (planet.cloudMesh) planet.cloudMesh.rotation.y += planet.spin * 0.35 * dt;

      for (const moon of planet.moons) {
        moon.angle += moon.speed * dt;
        moon.pivot.rotation.y = moon.angle;
        moon.mesh.rotation.y += moon.spin * dt;
      }
    }

    asteroidBelt.rotation.y += dt * 0.008;
    for (let i = 0; i < glowLayers.length; i++) {
      const sprite = glowLayers[i];
      const pulse = 1 + Math.sin(elapsed * 0.9 + i * 1.7) * 0.025;
      sprite.scale.setScalar(sprite.userData.baseScale * pulse);
    }

    // Pastikan posisi dunia (dipakai kamera, label, dan picking) selalu segar.
    scene.updateMatrixWorld();
  }

  function getWorldPosition(id, target = new THREE.Vector3()) {
    const body = bodies.get(id);
    if (!body) return target.set(0, 0, 0);
    body.object.getWorldPosition(target);
    return target;
  }

  return {
    bodies,
    setFocus,
    update,
    getWorldPosition,
    starfield: starPoints,
    starMaterial,
    get focusId() {
      return focusId;
    },
    up: UP,
  };
}
