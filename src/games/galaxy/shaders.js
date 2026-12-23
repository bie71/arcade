import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm3(vec3 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    value += amp * noise3(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    amp *= 0.5;
  }
  return value;
}
`;

const SURFACE_VERTEX = /* glsl */ `
varying vec3 vObjPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vObjPos = normalize(position);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const SURFACE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uKind;
uniform float uScale;
uniform float uSeed;
uniform float uBandScale;
uniform float uTurb;
uniform float uIce;
uniform float uHasSpot;
uniform float uSpotLat;
uniform float uSpotLon;
uniform float uSpotSize;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform vec3 uColorD;
uniform vec3 uSpotColor;

varying vec3 vObjPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

${NOISE_GLSL}

void main() {
  vec3 p = vObjPos;
  float t = uTime;
  vec3 surf = uColorA;
  float landMask = 0.0;
  float cloudMask = 0.0;

  if (uKind < 0.5) {
    // Batuan / kawah
    vec3 q = p * uScale + vec3(uSeed);
    float n = fbm3(q + vec3(0.0, t * 0.004, 0.0));
    float n2 = fbm3(q * 2.7 + vec3(5.0));
    float ridges = 1.0 - abs(n2 * 2.0 - 1.0);
    surf = mix(uColorB, uColorA, smoothstep(0.25, 0.65, n));
    surf = mix(surf, uColorC, smoothstep(0.55, 0.92, ridges) * 0.5);
    float crater = smoothstep(0.52, 0.72, fbm3(q * 4.6 + vec3(11.0)));
    surf *= 0.82 + 0.18 * crater;
  } else if (uKind < 1.5) {
    // Bumi: laut, benua, tutup es, lampu kota
    vec3 q = p * uScale + vec3(uSeed);
    float h = fbm3(q + vec3(0.0, t * 0.004, 0.0)) + fbm3(q * 3.1 + vec3(4.0)) * 0.22;
    float land = smoothstep(0.6, 0.65, h);
    vec3 ocean = mix(uColorA, uColorB, smoothstep(0.3, 0.62, h));
    vec3 landCol = mix(uColorC, uColorD, smoothstep(0.64, 0.82, h));
    surf = mix(ocean, landCol, land);
    float ice = smoothstep(0.87, 0.97, abs(p.y) + h * 0.08);
    surf = mix(surf, vec3(0.9, 0.96, 1.0), ice);
    landMask = land * (1.0 - ice);
  } else if (uKind < 2.5) {
    // Raksasa gas dengan pita awan
    float flow = fbm3(p * 2.2 + vec3(uSeed, t * 0.012, 0.0));
    float bands = p.y * uBandScale + flow * uTurb + uSeed * 3.0;
    float b1 = sin(bands) * 0.5 + 0.5;
    float b2 = sin(bands * 2.35 + 1.7) * 0.5 + 0.5;
    float swirl = fbm3(p * 5.0 + vec3(t * 0.02, uSeed, 0.0));
    surf = mix(uColorA, uColorB, smoothstep(0.18, 0.82, b1));
    surf = mix(surf, uColorC, smoothstep(0.55, 0.96, b2) * 0.55);
    surf = mix(surf, uColorD, smoothstep(0.44, 0.76, swirl) * 0.28);
    if (uHasSpot > 0.5) {
      float lon = atan(p.z, p.x);
      float lat = asin(clamp(p.y, -1.0, 1.0));
      float dl = mod(lon - uSpotLon + 3.14159265, 6.2831853) - 3.14159265;
      float d = length(vec2(dl * cos(uSpotLat), lat - uSpotLat));
      float spot = smoothstep(uSpotSize, uSpotSize * 0.3, d + flow * 0.05);
      surf = mix(surf, uSpotColor, spot * 0.86);
    }
  } else if (uKind < 3.5) {
    // Raksasa es / es Europa
    float flow = fbm3(p * 2.0 + vec3(uSeed, t * 0.008, 0.0));
    float bands = p.y * uBandScale + flow * uTurb + uSeed;
    float b = sin(bands) * 0.5 + 0.5;
    surf = mix(uColorA, uColorB, b);
    float streaks = fbm3(p * 4.5 + vec3(uSeed * 2.0, 0.0, t * 0.01));
    surf = mix(surf, uColorC, smoothstep(0.58, 0.95, streaks) * 0.55);
    if (uHasSpot > 0.5) {
      float lon = atan(p.z, p.x);
      float lat = asin(clamp(p.y, -1.0, 1.0));
      float dl = mod(lon - uSpotLon + 3.14159265, 6.2831853) - 3.14159265;
      float d = length(vec2(dl * cos(uSpotLat), lat - uSpotLat));
      float spot = smoothstep(uSpotSize, uSpotSize * 0.3, d + flow * 0.05);
      surf = mix(surf, uSpotColor, spot * 0.8);
    }
  } else {
    // Dunia awan (Venus, Io, Titan, Triton)
    float f = fbm3(p * 2.4 + vec3(0.0, t * 0.015, uSeed));
    float bands = sin(p.y * 9.0 + f * 3.0 + uSeed) * 0.5 + 0.5;
    surf = mix(uColorA, uColorB, bands);
    surf = mix(surf, uColorC, smoothstep(0.5, 0.86, f) * 0.62);
  }

  if (uIce > 0.5) {
    float cap = smoothstep(uIce, uIce + 0.08, abs(p.y) + fbm3(p * 5.0) * 0.08);
    surf = mix(surf, vec3(0.92, 0.95, 1.0), cap);
  }

  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(-vWorldPos);
  float ndl = dot(N, L);
  float day = smoothstep(-0.22, 0.32, ndl) * (0.34 + 0.66 * max(ndl, 0.0));
  vec3 col = surf * (0.12 + day * 0.94);

  if (uKind > 0.5 && uKind < 1.5) {
    float night = smoothstep(0.05, -0.22, ndl);
    float lights = pow(noise3(p * 44.0 + vec3(uSeed)), 10.0) * 12.0;
    col += vec3(1.0, 0.72, 0.36) * lights * landMask * night * 0.3;
    landMask = 0.0;
  }

  vec3 V = normalize(cameraPosition - vWorldPos);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  col += surf * rim * (0.08 + day * 0.16);

  gl_FragColor = vec4(col, 1.0);
}
`;

const CLOUD_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uScale;
uniform float uSeed;
uniform float uSpeed;
uniform float uOpacity;
uniform vec3 uColor;

varying vec3 vObjPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

${NOISE_GLSL}

void main() {
  vec3 p = vObjPos;
  vec3 q = p * uScale + vec3(uSeed, uTime * uSpeed, uSeed * 0.7);
  float n = fbm3(q + fbm3(q * 0.6 + 3.0) * 0.6);
  float mask = smoothstep(0.55, 0.82, n);
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(-vWorldPos);
  float ndl = dot(N, L);
  float day = smoothstep(-0.22, 0.32, ndl) * (0.34 + 0.66 * max(ndl, 0.0));
  float alpha = mask * uOpacity * (0.18 + day * 0.82);
  gl_FragColor = vec4(uColor * (0.3 + day * 0.82), alpha);
}
`;

const ATMOSPHERE_VERTEX = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(-vWorldPos);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.7);
  float sun = smoothstep(-0.5, 0.5, dot(N, L));
  float glow = fresnel * (0.2 + sun * 0.72) * uIntensity;
  gl_FragColor = vec4(uColor * glow * 1.15, glow);
}
`;

const SUN_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec3 vObjPos;
varying vec3 vWorldPos;

${NOISE_GLSL}

void main() {
  vec3 p = vObjPos;
  float n = fbm3(p * 3.0 + vec3(uTime * 0.06, 0.0, uTime * 0.03));
  float n2 = fbm3(p * 6.0 - vec3(0.0, uTime * 0.09, 0.0) + 4.0);
  float v = n * 0.62 + n2 * 0.38;
  vec3 col = mix(vec3(0.86, 0.17, 0.008), vec3(1.0, 0.52, 0.08), smoothstep(0.25, 0.58, v));
  col = mix(col, vec3(1.0, 0.8, 0.4), smoothstep(0.58, 0.84, v));
  vec3 V = normalize(cameraPosition - vWorldPos);
  float limb = pow(1.0 - max(dot(normalize(vWorldPos), V), 0.0), 1.8);
  col *= 0.82 + limb * 0.62;
  gl_FragColor = vec4(col, 1.0);
}
`;

const RING_VERTEX = /* glsl */ `
varying float vRad;
varying vec3 vWorldPos;

void main() {
  float rad = length(position.xy);
  vRad = rad;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const RING_FRAGMENT = /* glsl */ `
uniform float uInner;
uniform float uOuter;
uniform float uOpacity;
uniform float uSeed;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;

varying float vRad;
varying vec3 vWorldPos;

${NOISE_GLSL}

void main() {
  float t = clamp((vRad - uInner) / (uOuter - uInner), 0.0, 1.0);
  float band = 0.55 + 0.45 * sin(t * 92.0 + sin(t * 27.0 + uSeed) * 2.4);
  float fine = 0.5 + 0.5 * sin(t * 260.0 + uSeed * 3.0);
  float grain = noise3(vec3(t * 180.0, uSeed, 0.0));
  vec3 col = mix(uColorA, uColorB, smoothstep(0.2, 0.8, band));
  col = mix(col, uColorC, smoothstep(0.55, 0.95, fine) * 0.5);
  col *= 0.78 + grain * 0.4;
  float edge = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.94, 1.0, t));
  // Celah Cassini dan beberapa celah tipis
  float gap = 1.0 - smoothstep(0.018, 0.055, abs(t - 0.63));
  gap *= 1.0 - 0.7 * (1.0 - smoothstep(0.005, 0.022, abs(t - 0.33)));
  gap *= 1.0 - 0.55 * (1.0 - smoothstep(0.005, 0.02, abs(t - 0.8)));
  gap *= 1.0 - 0.35 * (1.0 - smoothstep(0.003, 0.012, abs(t - 0.17)));
  float alpha = edge * gap * uOpacity * (0.22 + band * 0.72);
  gl_FragColor = vec4(col * 0.92, alpha);
}
`;

const NEBULA_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const NEBULA_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec3 vDir;

${NOISE_GLSL}

void main() {
  vec3 d = normalize(vDir);
  vec3 q = d * 2.2;
  float n1 = fbm3(q + vec3(0.0, uTime * 0.004, 1.2));
  float n2 = fbm3(q * 1.9 + vec3(n1 * 1.6) + 4.0);
  float n3 = fbm3(q * 2.8 + vec3(7.0, 2.0, 0.0));
  float band = exp(-pow(d.y * 1.9 + d.x * 0.6 + d.z * 0.2, 2.0) * 2.4);

  vec3 col = vec3(0.008, 0.012, 0.03);
  col += vec3(0.07, 0.13, 0.36) * smoothstep(0.42, 0.92, n1) * (0.35 + band * 1.1);
  col += vec3(0.28, 0.09, 0.38) * smoothstep(0.48, 0.95, n2) * 0.55;
  col += vec3(0.04, 0.24, 0.3) * smoothstep(0.52, 0.92, n3) * 0.45;
  col += vec3(0.16, 0.16, 0.3) * band * 0.3;
  gl_FragColor = vec4(col, 1.0);
}
`;

const STAR_VERTEX = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uTime;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vTwinkle;

void main() {
  vColor = aColor;
  vTwinkle = 0.68 + 0.32 * sin(uTime * 1.4 + aPhase * 6.28318);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(aSize * uPixelRatio * (780.0 / max(-mv.z, 1.0)), 5.0 * uPixelRatio);
  gl_Position = projectionMatrix * mv;
}
`;

const STAR_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vTwinkle;

void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  float alpha = pow(core, 2.4);
  gl_FragColor = vec4(vColor * vTwinkle * (0.8 + core * 1.8), alpha);
}
`;

function colorUniform(hex) {
  return new THREE.Color(hex);
}

export function createSurfaceMaterial(surface) {
  const colors = surface.colors || ['#888888', '#444444', '#bbbbbb'];
  const spot = surface.spot;
  return new THREE.ShaderMaterial({
    vertexShader: SURFACE_VERTEX,
    fragmentShader: SURFACE_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uKind: { value: surface.kind ?? 0 },
      uScale: { value: surface.scale ?? 3 },
      uSeed: { value: surface.seed ?? 1 },
      uBandScale: { value: surface.bandScale ?? 8 },
      uTurb: { value: surface.turbulence ?? 1 },
      uIce: { value: surface.ice ?? 0 },
      uHasSpot: { value: spot ? 1 : 0 },
      uSpotLat: { value: spot?.lat ?? 0 },
      uSpotLon: { value: spot?.lon ?? 0 },
      uSpotSize: { value: spot?.size ?? 0.2 },
      uSpotColor: { value: colorUniform(spot?.color ?? '#ffffff') },
      uColorA: { value: colorUniform(colors[0]) },
      uColorB: { value: colorUniform(colors[1]) },
      uColorC: { value: colorUniform(colors[2] ?? colors[0]) },
      uColorD: { value: colorUniform(colors[3] ?? colors[2] ?? colors[0]) },
    },
  });
}

export function createCloudMaterial(cloud) {
  return new THREE.ShaderMaterial({
    vertexShader: SURFACE_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: cloud.scale ?? 3 },
      uSeed: { value: cloud.seed ?? 1 },
      uSpeed: { value: cloud.speed ?? 0.01 },
      uOpacity: { value: cloud.opacity ?? 0.6 },
      uColor: { value: colorUniform(cloud.color ?? '#ffffff') },
    },
  });
}

export function createAtmosphereMaterial(atmosphere) {
  return new THREE.ShaderMaterial({
    vertexShader: ATMOSPHERE_VERTEX,
    fragmentShader: ATMOSPHERE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: colorUniform(atmosphere.color ?? '#7cc8ff') },
      uIntensity: { value: atmosphere.intensity ?? 0.9 },
    },
  });
}

export function createSunMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: SURFACE_VERTEX,
    fragmentShader: SUN_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
    },
  });
}

export function createRingMaterial(rings) {
  const colors = rings.colors || ['#f5e6c8', '#cdb38a', '#fff5df'];
  return new THREE.ShaderMaterial({
    vertexShader: RING_VERTEX,
    fragmentShader: RING_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uInner: { value: rings.inner },
      uOuter: { value: rings.outer },
      uOpacity: { value: rings.opacity ?? 0.9 },
      uSeed: { value: rings.seed ?? 2.4 },
      uColorA: { value: colorUniform(colors[0]) },
      uColorB: { value: colorUniform(colors[1]) },
      uColorC: { value: colorUniform(colors[2] ?? colors[0]) },
    },
  });
}

export function createNebulaMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: NEBULA_VERTEX,
    fragmentShader: NEBULA_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTime: { value: 0 },
    },
  });
}

export function createStarMaterial(pixelRatio) {
  return new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
    },
  });
}

export function createGlowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 252, 235, 1)');
  gradient.addColorStop(0.16, 'rgba(255, 226, 160, 0.9)');
  gradient.addColorStop(0.38, 'rgba(255, 150, 55, 0.32)');
  gradient.addColorStop(0.68, 'rgba(255, 90, 25, 0.08)');
  gradient.addColorStop(1, 'rgba(255, 60, 10, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
