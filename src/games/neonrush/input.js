// Input Neon Rush:
// - Keyboard: ← → / A D untuk menyetir, Spasi / Shift / W / ↑ untuk boost.
// - Pointer / sentuh: posisi X menyetir, tahan untuk boost.
// Mode terakhir yang dipakai yang menang.
export function createInput() {
  const keys = new Set();
  const pointer = { nx: 0, active: false, down: false };
  let mode = 'keys';
  let enabled = false;

  const isLeft = (code) => code === 'ArrowLeft' || code === 'KeyA';
  const isRight = (code) => code === 'ArrowRight' || code === 'KeyD';
  const isBoost = (code) =>
    code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight' || code === 'ArrowUp' || code === 'KeyW';
  const isGameKey = (code) => isLeft(code) || isRight(code) || isBoost(code);

  function onKeyDown(event) {
    if (!enabled || !isGameKey(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
    if (isLeft(event.code) || isRight(event.code)) mode = 'keys';
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function readPointer(event) {
    pointer.active = true;
    pointer.nx = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
  }

  // Gerakan mouse biasa tidak boleh mencuri kendali dari keyboard; pointer baru
  // aktif setelah pemain menekan / menyentuh layar.
  function onPointerMove(event) {
    if (!enabled || !pointer.active) return;
    readPointer(event);
  }

  function onPointerDown(event) {
    if (!enabled) return;
    readPointer(event);
    mode = 'pointer';
    pointer.down = true;
  }

  function onPointerUp() {
    pointer.down = false;
  }

  function onBlur() {
    keys.clear();
    pointer.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });
  window.addEventListener('blur', onBlur);

  return {
    pointer,
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = value;
      if (!value) onBlur();
    },
    get mode() {
      return mode;
    },
    get axisX() {
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    get boost() {
      const keyBoost = [...keys].some(isBoost);
      return keyBoost || (mode === 'pointer' && pointer.down);
    },
    // Bersihkan state saat mulai / game over supaya input lama tidak nyangkut.
    reset() {
      keys.clear();
      pointer.down = false;
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
