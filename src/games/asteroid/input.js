// Input kontrol kapal: mouse/touch (ikuti pointer) atau keyboard (panah / A D).
// Mode terakhir yang dipakai yang menang.
export function createInput() {
  const keys = new Set();
  const pointer = { nx: 0, active: false };
  let mode = 'keys';

  const isLeft = (code) => code === 'ArrowLeft' || code === 'KeyA';
  const isRight = (code) => code === 'ArrowRight' || code === 'KeyD';

  function onKeyDown(event) {
    if (isLeft(event.code) || isRight(event.code)) {
      event.preventDefault();
      mode = 'keys';
    }
    keys.add(event.code);
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onPointer(event) {
    mode = 'pointer';
    pointer.active = true;
    pointer.nx = (event.clientX / window.innerWidth) * 2 - 1;
  }

  function onBlur() {
    keys.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointermove', onPointer);
  window.addEventListener('pointerdown', onPointer);
  window.addEventListener('blur', onBlur);

  return {
    pointer,
    get mode() {
      return mode;
    },
    get axisX() {
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('blur', onBlur);
    },
  };
}
