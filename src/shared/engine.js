import * as THREE from 'three';

const VIEW_HEIGHT = 100;

// Renderer + orthographic camera + frame clock + resize helper.
// World space: tinggi view selalu 100 unit, lebar mengikuti aspect ratio.
export function createEngine(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060f);

  const camera = new THREE.OrthographicCamera(-50, 50, 50, -50, 0.1, 100);
  camera.position.z = 10;

  const bounds = { halfW: 50, halfH: 50, width: 1, height: 1 };
  const resizeListeners = new Set();

  let update = null;
  let rafId = 0;
  let running = false;
  let lastTime = 0;

  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);

    bounds.halfH = VIEW_HEIGHT / 2;
    bounds.halfW = (VIEW_HEIGHT / 2) * (width / height);
    bounds.width = width;
    bounds.height = height;

    camera.left = -bounds.halfW;
    camera.right = bounds.halfW;
    camera.top = bounds.halfH;
    camera.bottom = -bounds.halfH;
    camera.updateProjectionMatrix();

    for (const listener of resizeListeners) listener(bounds);
  }

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);

    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;

    if (update) update(dt);
    renderer.render(scene, camera);
  }

  const onOrientation = () => {
    resize();
    window.setTimeout(resize, 120);
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', onOrientation);
  resize();

  return {
    renderer,
    scene,
    camera,
    bounds,
    onResize(listener) {
      resizeListeners.add(listener);
      return () => resizeListeners.delete(listener);
    },
    start(updateFn) {
      update = updateFn;
      if (running) return;
      running = true;
      lastTime = 0;
      rafId = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(rafId);
    },
  };
}
