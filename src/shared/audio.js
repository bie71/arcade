// SFX arcade sederhana pakai WebAudio, tanpa file audio.
export function createAudio() {
  let ctx = null;

  function getContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone({ freq = 440, to = freq, duration = 0.1, type = 'square', volume = 0.05, delay = 0 }) {
    const ac = getContext();
    if (!ac) return;

    const start = ac.currentTime + delay;
    const end = start + duration;
    const osc = ac.createOscillator();
    const gain = ac.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, end);

    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  return {
    // Panggil dari user gesture (klik/tombol) supaya AudioContext boleh bunyi.
    unlock() {
      getContext();
    },
    start() {
      tone({ freq: 440, to: 880, duration: 0.14, volume: 0.05 });
      tone({ freq: 660, to: 1320, duration: 0.18, volume: 0.05, delay: 0.09 });
    },
    point() {
      tone({ freq: 880, to: 1175, duration: 0.07, type: 'triangle', volume: 0.035 });
    },
    gameOver() {
      tone({ freq: 300, to: 70, duration: 0.45, type: 'sawtooth', volume: 0.07 });
      tone({ freq: 150, to: 55, duration: 0.5, volume: 0.04, delay: 0.03 });
    },
  };
}
