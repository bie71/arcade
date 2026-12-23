import { Asteroid, Ship, rand } from './entities.js';
import { getHighScore, saveHighScore } from '../../shared/storage.js';

const GAME_ID = 'asteroid';
const ASTEROID_COLORS = [0xff2e88, 0xb14bff, 0xff5cf0, 0x7c5cff];

// Orkestrator game: state (start / playing / over), spawn, skor, collision.
export function createAsteroidGame({ engine, renderer, input, ui, audio }) {
  const { bounds, scene } = engine;
  const ship = new Ship();
  const asteroids = [];
  scene.add(ship.object);

  let state = 'start';
  let best = getHighScore(GAME_ID);
  let score = 0;
  let shownScore = 0;
  let elapsed = 0;
  let spawnTimer = 0;
  let nextBonus = 100;

  function removeAsteroid(index) {
    const asteroid = asteroids[index];
    asteroids.splice(index, 1);
    scene.remove(asteroid.object);
    asteroid.dispose();
  }

  function clearAsteroids() {
    for (const asteroid of asteroids) {
      scene.remove(asteroid.object);
      asteroid.dispose();
    }
    asteroids.length = 0;
  }

  function spawnAsteroid() {
    const radius = rand(2.6, 5.6);
    const baseSpeed = 20 + Math.min(elapsed * 1.1, 48);
    // Asteroid besar sedikit lebih lambat daripada yang kecil.
    const speed = baseSpeed * (4 / radius) ** 0.35 * rand(0.88, 1.15);
    const drift = rand(-1, 1) * (4 + Math.min(elapsed * 0.3, 16));
    const margin = Math.min(radius + 1, Math.max(0, bounds.halfW - 1));
    const x = rand(-bounds.halfW + margin, bounds.halfW - margin);
    const color = ASTEROID_COLORS[Math.floor(Math.random() * ASTEROID_COLORS.length)];

    const asteroid = new Asteroid({
      x,
      y: bounds.halfH + radius + 2,
      radius,
      vx: drift,
      vy: -speed,
      color,
    });
    asteroids.push(asteroid);
    scene.add(asteroid.object);
  }

  function updateAsteroids(dt) {
    for (let i = asteroids.length - 1; i >= 0; i--) {
      const asteroid = asteroids[i];
      asteroid.update(dt, bounds);
      if (asteroid.y < -bounds.halfH - asteroid.radius - 4) {
        removeAsteroid(i);
      }
    }
  }

  function crash() {
    state = 'over';
    ship.object.visible = false;
    audio.gameOver();

    const finalScore = Math.floor(score);
    const result = saveHighScore(GAME_ID, finalScore);
    best = result.best;
    ui.setBest(best);
    ui.showGameOver({ score: finalScore, best, isNewBest: result.isNewBest });
  }

  function updatePlaying(dt) {
    elapsed += dt;
    score += dt * (10 + elapsed * 0.6);

    const whole = Math.floor(score);
    if (whole !== shownScore) {
      shownScore = whole;
      ui.setScore(shownScore);
      if (shownScore >= nextBonus) {
        nextBonus += 100;
        audio.point();
      }
    }

    ship.update(dt, bounds, input);

    spawnTimer -= dt;
    while (spawnTimer <= 0) {
      spawnAsteroid();
      spawnTimer += Math.max(0.26, 0.8 - elapsed * 0.011);
    }

    for (let i = asteroids.length - 1; i >= 0; i--) {
      const asteroid = asteroids[i];
      asteroid.update(dt, bounds);

      if (asteroid.y < -bounds.halfH - asteroid.radius - 4) {
        removeAsteroid(i);
        continue;
      }

      const dx = asteroid.x - ship.x;
      const dy = asteroid.y - ship.y;
      const hitDistance = asteroid.hitRadius + ship.radius;
      if (dx * dx + dy * dy < hitDistance * hitDistance) {
        crash();
        return;
      }
    }
  }

  function update(dt) {
    if (state === 'playing') {
      updatePlaying(dt);
    } else {
      if (state === 'start') ship.update(dt, bounds, input);
      updateAsteroids(dt);
    }
    renderer.update(dt, bounds);
  }

  // Dipanggil tombol utama di overlay (Mulai / Main Lagi) atau Enter/Space.
  function action() {
    if (state === 'playing') return;

    audio.unlock();
    audio.start();

    clearAsteroids();
    score = 0;
    shownScore = 0;
    elapsed = 0;
    spawnTimer = 0.5;
    nextBonus = 100;
    ship.reset(bounds);

    state = 'playing';
    ui.hidePanel();
    ui.showHud();
    ui.setScore(0);
    ui.setBest(best);
  }

  function boot() {
    ship.reset(bounds);
    ui.setBest(best);
    ui.showStart({ best });
    engine.start(update);
  }

  return { action, boot };
}
