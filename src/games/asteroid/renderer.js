import * as THREE from 'three';

const STAR_COUNT = 220;
const STAR_X_RANGE = 150;

// Scene dressing khusus Asteroid Dodge: starfield yang hanyut ke bawah.
export function createAsteroidRenderer(engine) {
  const { scene } = engine;
  const positions = new Float32Array(STAR_COUNT * 3);
  const speeds = new Float32Array(STAR_COUNT);

  for (let i = 0; i < STAR_COUNT; i++) {
    positions[i * 3] = -STAR_X_RANGE + Math.random() * STAR_X_RANGE * 2;
    positions[i * 3 + 1] = -60 + Math.random() * 120;
    positions[i * 3 + 2] = -5;
    speeds[i] = 1.5 + Math.random() * 5.5;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: 0x9fb8ff,
    size: 2.2 * engine.renderer.getPixelRatio(),
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  scene.add(new THREE.Points(geometry, material));

  return {
    update(dt, bounds) {
      const bottom = -bounds.halfH - 6;
      const span = bounds.halfH * 2 + 12;

      for (let i = 0; i < STAR_COUNT; i++) {
        let y = positions[i * 3 + 1] - speeds[i] * dt;
        if (y < bottom) y += span;
        positions[i * 3 + 1] = y;
      }

      geometry.attributes.position.needsUpdate = true;
    },
  };
}
