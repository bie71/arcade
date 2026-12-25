import * as THREE from 'three';
import { WAYPOINTS } from './city.js';

// ============================================================
// Fisika arcade mobil
// ============================================================
export const CAR = {
  ACCEL: 26,
  BRAKE: 38,
  REVERSE_MAX: -10,
  MAX_SPEED: 34,
  DRAG: 0.014,
  ROLL: 4.5,
  TURN: 2.35,
  GRIP: 7.5,
};

export function createCarState(x, z, yaw) {
  return { x, z, yaw, speed: 0, steering: 0 };
}

// Satu langkah fisika: throttle/brake input, drag, belok bergantung kecepatan.
export function stepCar(car, input, dt) {
  if (input.up) car.speed += CAR.ACCEL * dt;
  if (input.down) {
    if (car.speed > 0.5) car.speed -= CAR.BRAKE * dt;
    else car.speed = Math.max(CAR.REVERSE_MAX, car.speed - CAR.ACCEL * 0.6 * dt);
  }

  // Drag + gesekan gulir.
  car.speed -= car.speed * CAR.DRAG * dt * Math.abs(car.speed) * 0.5;
  if (!input.up && !input.down) {
    const roll = CAR.ROLL * dt;
    if (Math.abs(car.speed) <= roll) car.speed = 0;
    else car.speed -= Math.sign(car.speed) * roll;
  }
  car.speed = Math.max(CAR.REVERSE_MAX, Math.min(CAR.MAX_SPEED, car.speed));

  // Belok: makin cepat makin lebar (stabilitas), mundur membalik arah.
  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const speedK = Math.min(Math.abs(car.speed) / 12, 1);
  const dir = car.speed >= 0 ? 1 : -1;
  car.yaw += steerInput * CAR.TURN * speedK * dir * dt;
  car.steering += (steerInput - car.steering) * Math.min(GRIP_KP * dt, 1);

  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  car.x += fx * car.speed * dt;
  car.z += fz * car.speed * dt;
  return car;
}

const GRIP_KP = 8;

// ============================================================
// Model mobil: box body + kabin + 4 roda
// ============================================================
export function createCarModel(color = 0xffb15c) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x141c2c, roughness: 0.6 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.7, 4.4), bodyMat);
  body.position.y = 0.65;
  body.castShadow = true;
  group.add(body);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 2.1), darkMat);
  cabin.position.set(0, 1.25, -0.2);
  cabin.castShadow = true;
  group.add(cabin);

  // Spoiler belakang
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.5), darkMat);
  wing.position.set(0, 1.25, -2.05);
  group.add(wing);

  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [wx, wz] of [
    [-1.02, 1.42],
    [1.02, 1.42],
    [-1.02, -1.42],
    [1.02, -1.42],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.position.set(wx, 0.42, wz);
    group.add(wheel);
    wheels.push(wheel);
  }

  // Lampu depan & belakang (emissive biar hidup di kota malam).
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff4d8,
    emissive: 0xffedbe,
    emissiveIntensity: 1.6,
  });
  for (const lx of [-0.7, 0.7]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.1), headMat);
    lamp.position.set(lx, 0.72, 2.22);
    group.add(lamp);
  }
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff5a4a,
    emissive: 0xff3b2a,
    emissiveIntensity: 1.2,
  });
  for (const lx of [-0.7, 0.7]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.1), tailMat);
    lamp.position.set(lx, 0.78, -2.22);
    group.add(lamp);
  }

  function sync(car) {
    group.position.set(car.x, 0, car.z);
    group.rotation.y = car.yaw;
    const roll = -car.steering * Math.min(Math.abs(car.speed) / CAR.MAX_SPEED, 1) * 0.06;
    group.rotation.z = roll;
    const spin = car.speed * 0.016;
    for (const wheel of wheels) wheel.rotation.x += spin;
  }

  return { group, sync };
}

// ============================================================
// AI lawan: kejar waypoint dengan belok halus
// ============================================================
export function createAI(offsetIndex, color) {
  const start = waypointPos(offsetIndex);
  const car = createCarState(start.x, start.z, initialYaw(offsetIndex));
  return {
    car,
    color,
    wpIndex: offsetIndex % WAYPOINTS.length,
    model: createCarModel(color),
    lap: 1,
  };
}

function waypointPos(i) {
  const wp = WAYPOINTS[i % WAYPOINTS.length];
  return { x: wp.x, z: wp.z };
}

function initialYaw(i) {
  const a = WAYPOINTS[i % WAYPOINTS.length];
  const b = WAYPOINTS[(i + 1) % WAYPOINTS.length];
  return Math.atan2(b.x - a.x, b.z - a.z);
}

// AI: belok ke arah waypoint, gas penuh, sedikit melambat di tikungan tajam.
export function stepAI(ai, dt) {
  const target = WAYPOINTS[ai.wpIndex];
  const dx = target.x - ai.car.x;
  const dz = target.z - ai.car.z;
  const desiredYaw = Math.atan2(dx, dz);
  let dyaw = desiredYaw - ai.car.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;

  const dist = Math.hypot(dx, dz);
  const turn = Math.abs(dyaw);
  // AI: belok ke arah waypoint, gas penuh, sedikit melambat di tikungan tajam.
  // Lawan sedikit lebih lambat dari maksimal pemain biar bisa dikalahkan.
  const input = { up: true, down: false, left: dyaw > 0.06, right: dyaw < -0.06 };
  const corner = Math.min(turn / 0.9, 1);
  if (corner > 0.4) ai.car.speed = Math.min(ai.car.speed, 30 - corner * 8);
  stepCar(ai.car, input, dt);

  if (dist < 6) ai.wpIndex = (ai.wpIndex + 1) % WAYPOINTS.length;
  ai.model.sync(ai.car);
}

// ============================================================
// Checkpoint & posisi balapan
// ============================================================
// Checkpoint: setiap waypoint punya radius pemicu; lap bertambah saat
// melewati waypoint 0 lagi dengan urutan minimal (anti cut).
export const CHECKPOINT_RADIUS = 9;

export function nextCheckpoint(car, index) {
  return WAYPOINTS[index % WAYPOINTS.length];
}

export function passedCheckpoint(car, index) {
  const wp = WAYPOINTS[index % WAYPOINTS.length];
  return Math.hypot(car.x - wp.x, car.z - wp.z) < CHECKPOINT_RADIUS;
}

// Posisi balapan: lap tertinggi, lalu progres waypoint, lalu jarak ke waypoint.
export function racePosition(entries) {
  return [...entries].sort((a, b) => {
    const pa = a.lap * WAYPOINTS.length + a.wpIndex;
    const pb = b.lap * WAYPOINTS.length + b.wpIndex;
    if (pb !== pa) return pb - pa;
    const wa = WAYPOINTS[a.wpIndex % WAYPOINTS.length];
    const wb = WAYPOINTS[b.wpIndex % WAYPOINTS.length];
    const da = Math.hypot(a.car.x - wa.x, a.car.z - wa.z);
    const db = Math.hypot(b.car.x - wb.x, b.car.z - wb.z);
    return da - db;
  });
}
