import { createEngine } from '../../shared/engine.js';
import { createAudio } from '../../shared/audio.js';
import { createUI } from '../../shared/ui.js';
import { createInput } from './input.js';
import { createAsteroidRenderer } from './renderer.js';
import { createAsteroidGame } from './game.js';

// Composition root halaman game: rakit shared core + layer game.
const engine = createEngine(document.getElementById('game'));
const renderer = createAsteroidRenderer(engine);
const input = createInput();
const audio = createAudio();

const ui = createUI({
  title: 'Asteroid Dodge',
  tagline: 'Hindari asteroid neon selama mungkin. Makin lama bertahan, makin cepat semuanya.',
});

const game = createAsteroidGame({ engine, renderer, input, ui, audio });
ui.onAction = () => game.action();
game.boot();
