import * as THREE from 'three';

const TAU = Math.PI * 2;

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function rand(min, max) {
  return min + Math.random() * (max - min);
}

// Bentuk neon = isi transparan + garis tepi terang.
function makeNeonShape(points, color, fillOpacity) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();

  const group = new THREE.Group();
  const fill = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: fillOpacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const outlineGeo = new THREE.BufferGeometry().setFromPoints(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0.01)),
  );
  const outline = new THREE.LineLoop(outlineGeo, new THREE.LineBasicMaterial({ color }));

  group.add(fill, outline);
  return group;
}

const SHIP_POINTS = [
  [0, 3.4],
  [2.6, -2.4],
  [0, -1.2],
  [-2.6, -2.4],
];

const SHIP_BOTTOM_OFFSET = 9;
const SHIP_KEYBOARD_SPEED = 80;
const SHIP_FOLLOW_RATE = 14;

export class Ship {
  constructor() {
    this.object = new THREE.Group();
    this.object.add(makeNeonShape(SHIP_POINTS, 0x35f2ff, 0.24));

    const flameShape = new THREE.Shape();
    flameShape.moveTo(-1.1, 0);
    flameShape.lineTo(1.1, 0);
    flameShape.lineTo(0, -3.3);
    flameShape.closePath();

    this.flame = new THREE.Mesh(
      new THREE.ShapeGeometry(flameShape),
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.flame.position.set(0, -1.4, -0.02);
    this.object.add(this.flame);

    this.radius = 1.9;
    this.x = 0;
    this.y = 0;
    this.tilt = 0;
  }

  reset(bounds) {
    this.x = 0;
    this.y = -bounds.halfH + SHIP_BOTTOM_OFFSET;
    this.tilt = 0;
    this.object.visible = true;
    this.object.position.set(this.x, this.y, 0.02);
    this.object.rotation.z = 0;
  }

  update(dt, bounds, input) {
    const previousX = this.x;
    const limit = Math.max(0.5, bounds.halfW - 3.2);

    if (input.mode === 'keys') {
      this.x += input.axisX * SHIP_KEYBOARD_SPEED * dt;
    } else if (input.pointer.active) {
      const target = clamp(input.pointer.nx * bounds.halfW, -limit, limit);
      this.x += (target - this.x) * (1 - Math.exp(-SHIP_FOLLOW_RATE * dt));
    }

    this.x = clamp(this.x, -limit, limit);
    this.y = -bounds.halfH + SHIP_BOTTOM_OFFSET;
    this.object.position.set(this.x, this.y, 0.02);

    // Miring sedikit mengikuti arah gerak.
    const vx = dt > 0 ? (this.x - previousX) / dt : 0;
    const targetTilt = clamp(-vx * 0.006, -0.4, 0.4);
    this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 10);
    this.object.rotation.z = this.tilt;

    this.flame.scale.y = 0.75 + Math.random() * 0.5;
  }
}

export class Asteroid {
  constructor({ x, y, radius, vx, vy, color }) {
    this.radius = radius;
    this.hitRadius = radius * 0.82;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.spin = rand(-1.6, 1.6);

    const vertexCount = 7 + Math.floor(Math.random() * 5);
    const offset = Math.random() * TAU;
    const points = [];
    for (let i = 0; i < vertexCount; i++) {
      const angle = offset + (i / vertexCount) * TAU;
      const r = radius * rand(0.72, 1.05);
      points.push([Math.cos(angle) * r, Math.sin(angle) * r]);
    }

    this.object = makeNeonShape(points, color, 0.16);
    this.object.position.set(x, y, 0);
  }

  update(dt, bounds) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Pantul di dinding kiri/kanan supaya asteroid tetap di area main.
    if (this.x < -bounds.halfW + this.radius) {
      this.x = -bounds.halfW + this.radius;
      this.vx = Math.abs(this.vx);
    } else if (this.x > bounds.halfW - this.radius) {
      this.x = bounds.halfW - this.radius;
      this.vx = -Math.abs(this.vx);
    }

    this.object.position.set(this.x, this.y, 0);
    this.object.rotation.z += this.spin * dt;
  }

  dispose() {
    this.object.traverse((node) => {
      node.geometry?.dispose();
      node.material?.dispose();
    });
  }
}
