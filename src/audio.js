// Small WebAudio synth. Created lazily on first user input because browsers block autoplay.
export function createAudio(AudioContextCtor = globalThis.AudioContext) {
  let ctx = null;

  function ensure() {
    if (!AudioContextCtor) return null;
    if (!ctx) ctx = new AudioContextCtor();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, duration, { type = "square", volume = 0.12, delay = 0, slideTo } = {}) {
    const ac = ensure();
    if (!ac) return;
    const start = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  return {
    collect(streak = 0) {
      const base = 880 * Math.pow(2, Math.min(streak, 12) / 12);
      tone(base, 0.09, { type: "triangle", volume: 0.14 });
      tone(base * 1.5, 0.14, { type: "triangle", volume: 0.1, delay: 0.05 });
    },
    hit() {
      tone(180, 0.5, { type: "sawtooth", volume: 0.25, slideTo: 40 });
      tone(70, 0.6, { type: "square", volume: 0.18 });
    },
    milestone() {
      [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) =>
        tone(f, 0.28, { type: "triangle", volume: 0.16, delay: i * 0.13 }),
      );
    },
    gameOver() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, { type: "square", volume: 0.12, delay: i * 0.22 }));
    },
    powerup() {
      tone(440, 0.35, { type: "sine", volume: 0.16, slideTo: 1320 });
    },
    shieldBreak() {
      tone(1200, 0.3, { type: "triangle", volume: 0.14, slideTo: 300 });
    },
    slingshot() {
      tone(200, 0.6, { type: "sawtooth", volume: 0.1, slideTo: 1600 });
      tone(1046, 0.2, { type: "triangle", volume: 0.12, delay: 0.45 });
    },
    alert() {
      [660, 660].forEach((f, i) => tone(f, 0.12, { volume: 0.1, delay: i * 0.18 }));
    },
    log() {
      tone(1568, 0.08, { type: "sine", volume: 0.08 });
      tone(2093, 0.12, { type: "sine", volume: 0.06, delay: 0.09 });
    },
    click() {
      tone(660, 0.06, { volume: 0.08 });
    },
  };
}
