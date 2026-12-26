// ============================================================
// Gurun — sky.js: langit senja shader (gradient + piringan matahari).
// ============================================================

import * as THREE from 'three';
import { SUN_DIR } from './terrain.js';

function srgb(hex) {
  return new THREE.Color(hex);
}

export function createSky(scene) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: srgb(0x4a3c60) },
      uMid: { value: srgb(0xc86a44) },
      uHorizon: { value: srgb(0xffdfb0) },
      uSunDir: { value: SUN_DIR.clone() },
      uSunColor: { value: srgb(0xffe8b8) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vDir = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vDir;

      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;

        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));
        col = mix(col, uZenith, smoothstep(0.18, 0.78, h));

        // Pita hangat tipis di dekat horizon.
        float band = exp(-abs(h) * 12.0);
        col = mix(col, uHorizon, band * 0.4);

        // Piringan matahari + glow di arah SUN_DIR.
        float sd = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 140.0) * 1.15 + pow(sd, 9.0) * 0.28);
        float disc = smoothstep(0.99935, 0.99975, sd);
        col = mix(col, vec3(1.0, 0.94, 0.8) * 1.5, disc);

        // Di bawah horizon menyatu dengan kabut gurun.
        col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.16, h));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 18), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  scene.add(mesh);
  return mesh;
}
