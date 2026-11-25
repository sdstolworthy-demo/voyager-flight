// Small WebAudio synth. Created lazily on first user input because browsers block autoplay.
// Am - F - C - G, one bar each, as MIDI notes (root, third, fifth, octave).
const CHORDS = [
  [57, 60, 64, 69],
  [53, 57, 60, 65],
  [48, 52, 55, 60],
  [55, 59, 62, 67],
];
const ARP = [0, 1, 2, 3, 2, 1, 2, 3];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export function createAudio(AudioContextCtor = globalThis.AudioContext, timers = globalThis) {
  let ctx = null;
  let master = null;
  let muted = false;
  let intensity = 0;
  let musicTimer = null;
  let nextStepTime = 0;
  let step = 0;

  function ensure() {
    if (!AudioContextCtor) return null;
    if (!ctx) {
      ctx = new AudioContextCtor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, duration, { type = "square", volume = 0.12, delay = 0, slideTo, at } = {}) {
    const ac = ensure();
    if (!ac) return;
    const start = at ?? ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + duration);
  }

  function hat(at, volume) {
    const ac = ctx;
    const length = Math.floor(ac.sampleRate * 0.04);
    const buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = ac.createBufferSource();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    src.buffer = buffer;
    filter.type = "highpass";
    filter.frequency.value = 7000;
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(master);
    src.start(at);
  }

  // Look-ahead scheduler: a coarse timer queues notes on the precise audio clock.
  function scheduleMusic() {
    const stepSeconds = 60 / (112 + 28 * intensity) / 2;
    while (nextStepTime < ctx.currentTime + 0.2) {
      const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
      const beat = step % 8;
      tone(midi(chord[ARP[beat]] + 12), stepSeconds * 1.6, { type: "triangle", volume: 0.035, at: nextStepTime });
      if (beat === 0 || beat === 4) tone(midi(chord[0] - 12), stepSeconds * 3.5, { type: "sine", volume: 0.09, at: nextStepTime });
      if (intensity > 0.35 && beat % 2 === 1) hat(nextStepTime, 0.03 + 0.03 * intensity);
      nextStepTime += stepSeconds;
      step += 1;
    }
  }

  return {
    startMusic() {
      if (!ensure() || musicTimer) return;
      step = 0;
      nextStepTime = ctx.currentTime + 0.05;
      musicTimer = timers.setInterval(scheduleMusic, 50);
    },
    stopMusic() {
      if (!musicTimer) return;
      timers.clearInterval(musicTimer);
      musicTimer = null;
    },
    setIntensity(value) {
      intensity = value;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 1;
      return muted;
    },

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
