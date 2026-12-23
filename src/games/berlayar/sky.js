import * as THREE from 'three';

// Langit siang hari: kubah shader dengan gradasi zenith → horizon, piringan
// matahari, dan awan fbm yang bergeser pelan. Kubus langit dirender dari
// material yang sama agar pantulan laut di ocean.mjs cocok dengan langit.

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uHazeSun;
uniform vec3 uSunDir;
uniform vec3 uSunDisc;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uTime;
uniform float uCloudCover;
varying vec3 vDir;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = m * p + 7.3;
    a *= 0.5;
  }
  return s;
}

// Sama persis dengan oceanHaze() di hazeGLSL — horizon laut menyatu dengan langit.
vec3 horizonColor(vec3 dir) {
  float sd = max(dot(normalize(vec3(dir.x, 0.02, dir.z)), uSunDir), 0.0);
  return uHorizon + uHazeSun * (pow(sd, 8.0) * 0.18 + pow(sd, 64.0) * 0.38);
}

void main() {
  vec3 dir = normalize(vDir);
  float up = max(dir.y, 0.0);
  float t = pow(1.0 - up, 2.6);
  vec3 col = mix(uZenith, uMid, smoothstep(0.0, 0.55, 1.0 - up));
  col = mix(col, horizonColor(dir), t);

  // halo + piringan matahari
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uHazeSun * (pow(sd, 6.0) * 0.26 + pow(sd, 48.0) * 0.7);
  col += uSunDisc * smoothstep(0.99945, 0.99985, sd);

  // awan: bidang langit diproyeksikan, dua lapis (badan + bayangan).
  // Pelat awan dibuat rendah dan berbutir besar agar tetap terbaca di pita
  // langit sempit (0–12°) yang terlihat dari kamera kapal.
  if (dir.y > 0.004) {
    vec2 p = dir.xz / (dir.y + 0.24);
    vec2 drift = vec2(uTime * 0.005, uTime * 0.002);
    float n = fbm(p * 0.86 + drift);
    float n2 = fbm(p * 2.05 - drift * 1.7 + 4.1);
    float field = n * 0.74 + n2 * 0.26;
    float cover = smoothstep(1.0 - uCloudCover, 1.0 - uCloudCover + 0.19, field);
    cover *= smoothstep(0.008, 0.075, dir.y);
    float lit = fbm(p * 0.86 + drift + uSunDir.xz * 0.2) * 0.74 + n2 * 0.26;
    float shade = smoothstep(0.34, 0.76, lit + (field - lit) * 4.0);
    vec3 cloud = mix(uCloudShade, uCloudLit, clamp(shade, 0.0, 1.0));
    cloud += uHazeSun * pow(sd, 5.0) * 0.3;
    col = mix(col, cloud, cover * 0.9);
  }

  // di bawah cakrawala: kabut laut yang lebih gelap
  if (dir.y < 0.0) {
    col = mix(horizonColor(dir), uHorizon * 0.72, smoothstep(0.0, -0.12, dir.y));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

// hazeGLSL untuk ocean.mjs. Mendeklarasikan uSunDir sendiri sehingga modul tidak
// mendeklarasikan ulang; semua uniform memakai objek yang sama dengan langit.
export const HAZE_GLSL = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uHazeSun;
uniform vec3 uSunDir;
vec3 oceanHaze(vec3 dir) {
  float sd = max(dot(normalize(vec3(dir.x, 0.02, dir.z)), uSunDir), 0.0);
  return uHorizon + uHazeSun * (pow(sd, 8.0) * 0.18 + pow(sd, 64.0) * 0.38);
}`;

export function createSky({ sunDirection }) {
  const uniforms = {
    uZenith: { value: new THREE.Color(0.022, 0.11, 0.44) },
    uMid: { value: new THREE.Color(0.085, 0.29, 0.68) },
    uHorizon: { value: new THREE.Color(0.22, 0.46, 0.82) },
    uHazeSun: { value: new THREE.Color(0.85, 0.64, 0.4) },
    uSunDir: { value: sunDirection.clone() },
    uSunDisc: { value: new THREE.Color(20, 17, 12) },
    uCloudLit: { value: new THREE.Color(1.3, 1.25, 1.16) },
    uCloudShade: { value: new THREE.Color(0.36, 0.45, 0.6) },
    uTime: { value: 0 },
    uCloudCover: { value: 0.42 },
  };

  const material = new THREE.ShaderMaterial({
    name: 'sky',
    uniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
  mesh.scale.setScalar(9000);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  mesh.layers.set(0);

  // Kubus langit untuk pantulan laut (tanpa objek dunia).
  const cubeTarget = new THREE.WebGLCubeRenderTarget(256, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const cubeCamera = new THREE.CubeCamera(1, 20000, cubeTarget);
  cubeCamera.children.forEach((c) => {
    if (c.isCamera) {
      c.layers.set(0);
    }
  });
  const cubeScene = new THREE.Scene();
  const cubeSky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  cubeSky.scale.setScalar(5000);
  cubeSky.frustumCulled = false;
  cubeScene.add(cubeSky);

  const hazeUniforms = {
    uHorizon: uniforms.uHorizon,
    uHazeSun: uniforms.uHazeSun,
    uSunDir: uniforms.uSunDir,
    uHazeColor: { value: new THREE.Vector3(0.22, 0.46, 0.82) },
  };

  let cubeTimer = 0;

  return {
    mesh,
    material,
    uniforms,
    cubeTexture: cubeTarget.texture,
    hazeGLSL: HAZE_GLSL,
    hazeUniforms,
    renderCube(renderer) {
      cubeCamera.update(renderer, cubeScene);
    },
    update(dt, sunDir) {
      uniforms.uTime.value += dt;
      if (sunDir) uniforms.uSunDir.value.copy(sunDir);
      cubeTimer -= dt;
      return cubeTimer <= 0;
    },
    markCubeRendered() {
      cubeTimer = 0.25;
    },
    dispose() {
      mesh.geometry.dispose();
      cubeSky.geometry.dispose();
      material.dispose();
      cubeTarget.dispose();
    },
  };
}
