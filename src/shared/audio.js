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

  function noise({ duration = 0.25, volume = 0.05, delay = 0, from = 1200, to = 180, q = 0.8 }) {
    const ac = getContext();
    if (!ac) return;

    const start = ac.currentTime + delay;
    const frames = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buffer = ac.createBuffer(1, frames, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      const fade = 1 - i / frames;
      data[i] = (Math.random() * 2 - 1) * fade * fade;
    }

    const src = ac.createBufferSource();
    src.buffer = buffer;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + duration);

    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter).connect(gain).connect(ac.destination);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  return {
    // Panggil dari user gesture (klik/tombol) supaya AudioContext boleh bunyi.
    unlock() {
      const ac = getContext();
      if (ac && ac.state === 'suspended') {
        ac.resume().catch(() => {});
      }
    },
    // Dipanggil dari setiap pointerdown di dokumen: gestur pertama apa pun
    // me-resume AudioContext (kebijakan autoplay browser).
    resumeFromGesture() {
      const ac = getContext();
      if (ac && ac.state === 'suspended') {
        ac.resume().catch(() => {});
      }
    },
    start() {
      tone({ freq: 440, to: 880, duration: 0.14, volume: 0.09 });
      tone({ freq: 660, to: 1320, duration: 0.18, volume: 0.09, delay: 0.09 });
    },
    // Suara dadu: dadu kayu dilempar ke meja kayu — rattle derak
    // (noise burst pendek-pendek, pitch acak) makin lama makin jarang,
    // persis dinamika dadu mantul yang melambat.
    diceRoll(duration = 0.6) {
      // Pola interval mantul: makin akhir makin jarang (geometri pantulan).
      const hits = [0.05, 0.14, 0.26, 0.42, 0.62, 0.85]; // fraksi dari duration
      hits.forEach((frac, i) => {
        const at = duration * frac;
        const decay = 1 - i / hits.length;
        // Slap kayu: noise burst pendek, lowpass kencang biar "tok" bukan "sss".
        noise({
          duration: 0.045 + Math.random() * 0.02,
          volume: 0.16 + decay * 0.1,
          delay: at,
          from: 900 + Math.random() * 700,
          to: 250,
          q: 0.7,
        });
        // Badan dadu mantul: thud rendah.
        tone({
          freq: 160 + Math.random() * 80,
          to: 70,
          duration: 0.06,
          type: 'triangle',
          volume: 0.18 + decay * 0.1,
          delay: at + 0.005,
        });
      });
    },
    diceLand() {
      // Knock akhir: dadu berhenti — thud berat + sedikit geser.
      noise({ duration: 0.09, volume: 0.2, from: 800, to: 200, q: 0.6 });
      tone({ freq: 120, to: 55, duration: 0.11, type: 'triangle', volume: 0.26 });
      noise({ duration: 0.12, volume: 0.08, from: 500, to: 150, q: 0.5, delay: 0.07 });
    },
    point() {
      tone({ freq: 880, to: 1175, duration: 0.07, type: 'triangle', volume: 0.07 });
    },
    pickup(gold = false) {
      if (gold) {
        tone({ freq: 880, to: 1320, duration: 0.09, type: 'triangle', volume: 0.09 });
        tone({ freq: 1320, to: 1760, duration: 0.12, type: 'triangle', volume: 0.08, delay: 0.07 });
      } else {
        tone({ freq: 720, to: 1440, duration: 0.09, type: 'triangle', volume: 0.08 });
      }
    },
    nearMiss(combo = 1) {
      const lift = Math.min(combo, 10) * 36;
      tone({ freq: 380 + lift, to: 840 + lift, duration: 0.1, type: 'sine', volume: 0.064 });
      noise({ duration: 0.16, volume: 0.056, from: 1900, to: 500, q: 1.2 });
    },
    boost() {
      tone({ freq: 130, to: 420, duration: 0.38, type: 'sawtooth', volume: 0.09 });
      tone({ freq: 260, to: 840, duration: 0.32, type: 'triangle', volume: 0.07 });
      noise({ duration: 0.4, volume: 0.08, from: 400, to: 2400, q: 0.6 });
    },
    crash() {
      noise({ duration: 0.7, volume: 0.2, from: 900, to: 80, q: 0.5 });
      tone({ freq: 150, to: 40, duration: 0.55, type: 'sawtooth', volume: 0.14 });
      tone({ freq: 320, to: 70, duration: 0.4, type: 'square', volume: 0.08, delay: 0.03 });
    },
    gameOver() {
      tone({ freq: 300, to: 70, duration: 0.45, type: 'sawtooth', volume: 0.12 });
      tone({ freq: 150, to: 55, duration: 0.5, volume: 0.08, delay: 0.03 });
    },
  };
}
