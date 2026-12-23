import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createAudio } from '../../shared/audio.js';
import { createUI } from '../../shared/ui.js';
import { createGlowTexture, createShadowTexture } from './textures.js';
import { createInput } from './input.js';
import { createWorld } from './scene.js';
import { createEffects } from './effects.js';
import { createNeonGame } from './game.js';

const canvas = document.getElementById('game');
const extraEl = document.getElementById('nr-extra');
const popupsEl = document.getElementById('nr-popups');
const comboEl = document.getElementById('nr-combo');
const comboValueEl = document.getElementById('nr-combo-value');
const comboTimerEl = document.getElementById('nr-combo-timer');
const speedEl = document.getElementById('nr-speed');
const boostEl = document.getElementById('nr-boost');
const boostFillEl = document.getElementById('nr-boost-fill');
const boostMeterEl = document.getElementById('nr-boost-meter');

function getDpr() {
  const cap = window.innerWidth < 760 ? 1.75 : 2;
  return Math.min(window.devicePixelRatio || 1, cap);
}

// ---------- Renderer & scene ----------
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1600);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  alpha: false,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.setClearColor(0x241043, 1);

let composer = null;

function applySize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = getDpr();
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  if (composer) {
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
  }
}

applySize();

// ---------- Aset prosedural ----------
const glowTexture = createGlowTexture();
const shadowTexture = createShadowTexture();

const world = createWorld(scene, renderer, { glowTexture });
const effects = createEffects(scene, { glowTexture });

// ---------- Post-processing: bloom neon ----------
const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
  type: THREE.HalfFloatType,
  samples: Math.min(4, renderer.capabilities.maxSamples || 4),
});
composer = new EffectComposer(renderer, renderTarget);
composer.setPixelRatio(getDpr());
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.34,
  0.55,
  0.76,
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
applySize();

// ---------- UI, audio, input ----------
const audio = createAudio();
const ui = createUI({
  title: 'Neon Rush',
  tagline:
    'Salip mobil di jalanan neon, kumpulkan orb energi, dan tembak boost. Makin mepet salipanmu, makin besar kombonya!',
});
const input = createInput();

let lastCombo = 0;

function addPopup(text, kind, combo) {
  const el = document.createElement('div');
  el.className = `nr-popup is-${kind}`;
  el.style.setProperty('--dx', `${Math.round((Math.random() * 2 - 1) * 96)}px`);
  el.textContent = text;
  if (combo >= 2) {
    const em = document.createElement('em');
    em.textContent = `x${combo}`;
    el.appendChild(em);
  }
  popupsEl.appendChild(el);
  while (popupsEl.childElementCount > 10) popupsEl.firstElementChild.remove();

  const remove = () => el.remove();
  el.addEventListener('animationend', remove, { once: true });
  window.setTimeout(remove, 1300);
}

function updateHud(hud) {
  ui.setScore(hud.score);
  ui.setBest(hud.best);

  speedEl.textContent = String(hud.speedKmh);
  boostFillEl.style.transform = `scaleX(${hud.boost.toFixed(3)})`;
  boostMeterEl.setAttribute('aria-valuenow', String(Math.round(hud.boost * 100)));
  boostEl.classList.toggle('is-active', hud.boosting);
  boostEl.classList.toggle('is-low', hud.boost < 0.14 && !hud.boosting);

  const showExtra = hud.mode === 'playing' || hud.mode === 'crashing';
  extraEl.hidden = !showExtra;
  document.body.classList.toggle('is-playing', hud.mode === 'playing');

  const showCombo = hud.combo >= 2 && hud.mode === 'playing';
  comboEl.classList.toggle('is-visible', showCombo);
  if (showCombo) {
    comboValueEl.textContent = String(hud.combo);
    comboTimerEl.style.transform = `scaleX(${hud.comboFrac.toFixed(3)})`;
  }
  if (hud.combo !== lastCombo) {
    lastCombo = hud.combo;
    comboEl.classList.remove('is-pop');
    if (showCombo) {
      void comboEl.offsetWidth;
      comboEl.classList.add('is-pop');
    }
  }
}

function handleEvent(event) {
  if (event.type === 'nearMiss') {
    addPopup(`SALIP +${event.gain}`, 'near', event.combo);
  } else if (event.type === 'orb') {
    addPopup(`+${event.gain}`, event.gold ? 'gold' : 'orb', event.combo);
  }
}

// ---------- Game ----------
const game = createNeonGame({
  scene,
  camera,
  world,
  effects,
  input,
  ui,
  audio,
  glowTexture,
  shadowTexture,
});
game.onHud = updateHud;
game.onEvent = handleEvent;
ui.onAction = () => game.action();
if (import.meta.env.DEV) window.__neon = game;

window.addEventListener('resize', applySize);

// ---------- Loop ----------
let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  game.update(dt);
  composer.render();
  window.requestAnimationFrame(frame);
}

game.boot();
composer.render();
window.requestAnimationFrame(frame);
