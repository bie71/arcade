import * as THREE from 'three';

const PARTICLE_CAPACITY = 150;
const SPEED_LINE_COUNT = 64;

function bright(hex, multiplier) {
  return new THREE.Color(hex).multiplyScalar(multiplier);
}

export function createEffects(scene, { glowTexture }) {
  // ---------- Partikel ledakan ----------
  const positions = new Float32Array(PARTICLE_CAPACITY * 3);
  const baseColors = new Float32Array(PARTICLE_CAPACITY * 3);
  const colors = new Float32Array(PARTICLE_CAPACITY * 3);
  const velocities = new Float32Array(PARTICLE_CAPACITY * 3);
  const lives = new Float32Array(PARTICLE_CAPACITY);
  const maxLives = new Float32Array(PARTICLE_CAPACITY);

  positions.fill(-9999);
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const particleMaterial = new THREE.PointsMaterial({
    map: glowTexture,
    size: 0.95,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particles = new THREE.Points(particleGeometry, particleMaterial);
  particles.frustumCulled = false;
  scene.add(particles);

  let particleBudget = 0;

  function explode({ position, count = 90, speed = 16, palette, life = 1.15 }) {
    particleBudget = PARTICLE_CAPACITY;
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      if (i >= count) {
        lives[i] = 0;
        positions[i * 3 + 1] = -9999;
        continue;
      }
      const angle = Math.random() * Math.PI * 2;
      const elevation = Math.random() * Math.PI * 0.62;
      const kick = speed * (0.25 + Math.pow(Math.random(), 0.7) * 0.95);
      positions[i * 3] = position.x + (Math.random() - 0.5) * 0.9;
      positions[i * 3 + 1] = position.y + Math.random() * 0.7;
      positions[i * 3 + 2] = position.z + (Math.random() - 0.5) * 1.4;
      velocities[i * 3] = Math.cos(angle) * Math.cos(elevation) * kick;
      velocities[i * 3 + 1] = Math.sin(elevation) * kick + 3.5;
      velocities[i * 3 + 2] = Math.sin(angle) * Math.cos(elevation) * kick;

      const color = palette[Math.floor(Math.random() * palette.length)];
      baseColors[i * 3] = color.r;
      baseColors[i * 3 + 1] = color.g;
      baseColors[i * 3 + 2] = color.b;
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      maxLives[i] = life * (0.55 + Math.random() * 0.6);
      lives[i] = maxLives[i];
    }
    particleGeometry.attributes.position.needsUpdate = true;
    particleGeometry.attributes.color.needsUpdate = true;
  }

  // ---------- Cincin shockwave ----------
  const rings = [];
  const ringGeometry = new THREE.RingGeometry(0.78, 0.96, 48);
  for (let i = 0; i < 5; i++) {
    const material = new THREE.MeshBasicMaterial({
      color: 0xff3d9a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, material, active: false, t: 0, duration: 0.5, maxScale: 10 });
  }

  function spawnRing({ position, color, maxScale = 10, duration = 0.5 }) {
    const ring = rings.find((item) => !item.active) || rings[0];
    ring.active = true;
    ring.t = 0;
    ring.duration = duration;
    ring.maxScale = maxScale;
    ring.mesh.position.set(position.x, 0.18, position.z);
    ring.mesh.scale.setScalar(0.6);
    ring.material.color.setHex(color);
    ring.material.opacity = 0.9;
    ring.mesh.visible = true;
  }

  // ---------- Kilatan sprite ----------
  const flashes = [];
  for (let i = 0; i < 4; i++) {
    const material = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    scene.add(sprite);
    flashes.push({ sprite, material, active: false, t: 0, duration: 0.3, from: 4, to: 12 });
  }

  function spawnFlash({ position, color, from = 4, to = 12, duration = 0.32, opacity = 0.85 }) {
    const flash = flashes.find((item) => !item.active) || flashes[0];
    flash.active = true;
    flash.t = 0;
    flash.duration = duration;
    flash.from = from;
    flash.to = to;
    flash.opacity = opacity;
    flash.sprite.position.copy(position);
    flash.material.color.setHex(color);
    flash.material.opacity = opacity;
    flash.sprite.scale.setScalar(from);
    flash.sprite.visible = true;
  }

  // ---------- Garis kecepatan saat boost ----------
  const lineGeometry = new THREE.BoxGeometry(0.032, 0.032, 1);
  const lineMaterial = new THREE.MeshBasicMaterial({
    color: bright(0xbdf6ff, 1.5),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const speedLines = new THREE.InstancedMesh(lineGeometry, lineMaterial, SPEED_LINE_COUNT);
  speedLines.frustumCulled = false;
  speedLines.visible = false;
  scene.add(speedLines);

  const lineData = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < SPEED_LINE_COUNT; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    lineData.push({
      x: side * (2.8 + Math.random() * 14),
      y: 0.4 + Math.random() * 7.5,
      z: -110 + Math.random() * 125,
      length: 2.4 + Math.random() * 5.5,
      factor: 0.8 + Math.random() * 1.4,
    });
  }

  function updateSpeedLines(dt, speed, boostFactor) {
    const strength = Math.min(1, Math.max(0, boostFactor));
    speedLines.visible = strength > 0.02;
    lineMaterial.opacity = strength * 0.42;
    if (!speedLines.visible) return;

    for (let i = 0; i < SPEED_LINE_COUNT; i++) {
      const line = lineData[i];
      line.z += speed * line.factor * dt * 1.35;
      if (line.z > 14) {
        line.z = -115 - Math.random() * 35;
        line.x = (i % 2 === 0 ? -1 : 1) * (2.8 + Math.random() * 14);
        line.y = 0.4 + Math.random() * 7.5;
      }
      dummy.position.set(line.x, line.y, line.z);
      dummy.scale.set(1, 1, line.length * (0.7 + strength * 1.1));
      dummy.updateMatrix();
      speedLines.setMatrixAt(i, dummy.matrix);
    }
    speedLines.instanceMatrix.needsUpdate = true;
  }

  function update(dt) {
    // Partikel.
    if (particleBudget > 0) {
      let alive = 0;
      for (let i = 0; i < PARTICLE_CAPACITY; i++) {
        if (lives[i] <= 0) continue;
        lives[i] -= dt;
        if (lives[i] <= 0) {
          positions[i * 3 + 1] = -9999;
          colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = 0;
          continue;
        }
        alive++;
        const idx = i * 3;
        velocities[idx] *= Math.exp(-1.1 * dt);
        velocities[idx + 1] -= 17 * dt;
        velocities[idx + 2] *= Math.exp(-1.1 * dt);
        positions[idx] += velocities[idx] * dt;
        positions[idx + 1] += velocities[idx + 1] * dt;
        positions[idx + 2] += velocities[idx + 2] * dt;
        if (positions[idx + 1] < 0.08) {
          positions[idx + 1] = 0.08;
          velocities[idx + 1] *= -0.42;
          velocities[idx] *= 0.7;
          velocities[idx + 2] *= 0.7;
        }
        const fade = Math.min(1, lives[i] / (maxLives[i] * 0.55));
        colors[idx] = baseColors[idx] * fade;
        colors[idx + 1] = baseColors[idx + 1] * fade;
        colors[idx + 2] = baseColors[idx + 2] * fade;
      }
      particleBudget = alive;
      particleGeometry.attributes.position.needsUpdate = true;
      particleGeometry.attributes.color.needsUpdate = true;
    }

    // Cincin.
    for (const ring of rings) {
      if (!ring.active) continue;
      ring.t += dt;
      const k = Math.min(1, ring.t / ring.duration);
      const ease = 1 - Math.pow(1 - k, 2.4);
      ring.mesh.scale.setScalar(0.6 + ease * ring.maxScale);
      ring.material.opacity = Math.pow(1 - k, 1.6) * 0.9;
      if (k >= 1) {
        ring.active = false;
        ring.mesh.visible = false;
      }
    }

    // Kilatan.
    for (const flash of flashes) {
      if (!flash.active) continue;
      flash.t += dt;
      const k = Math.min(1, flash.t / flash.duration);
      flash.material.opacity = Math.pow(1 - k, 1.8) * flash.opacity;
      flash.sprite.scale.setScalar(flash.from + (flash.to - flash.from) * (1 - Math.pow(1 - k, 2)));
      if (k >= 1) {
        flash.active = false;
        flash.sprite.visible = false;
      }
    }
  }

  return {
    update,
    updateSpeedLines,
    crash(position) {
      explode({
        position,
        count: 95,
        speed: 17,
        palette: [
          bright(0xffd166, 2.2),
          bright(0xff8b3d, 2.4),
          bright(0xff3d9a, 2.3),
          bright(0x35f2ff, 2.1),
          bright(0xffffff, 1.8),
        ],
      });
      spawnRing({ position, color: 0xff5fb0, maxScale: 11, duration: 0.62 });
      spawnRing({ position: { x: position.x, z: position.z }, color: 0x35f2ff, maxScale: 7, duration: 0.48 });
      spawnFlash({ position: new THREE.Vector3(position.x, 1.4, position.z), color: 0xffd6e8, from: 4, to: 15, duration: 0.42, opacity: 0.95 });
    },
    pickup(position, gold) {
      spawnRing({ position, color: gold ? 0xffc857 : 0x35f2ff, maxScale: 3.6, duration: 0.36 });
      spawnFlash({
        position: new THREE.Vector3(position.x, 1.3, position.z),
        color: gold ? 0xffd98a : 0x9ff8ff,
        from: 1.6,
        to: 4.6,
        duration: 0.26,
        opacity: 0.7,
      });
    },
  };
}
