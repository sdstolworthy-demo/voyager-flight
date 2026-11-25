// Scripted hazard formations. Each `build` gets `place(kind, overrides)` so this module
// stays free of world internals and can be tested on its own.

import config from "../game.config.json";

export const WAVE_TIMING = config.waves;

export const WAVES = [
  {
    name: "asteroidField",
    title: "ASTEROID FIELD",
    from: 20,
    build(place, rng, width) {
      // Two rows of rock with one safe lane; the lane holds the reward.
      const gapX = 140 + rng() * (width - 280);
      for (const [row, y] of [-40, -220].entries()) {
        for (let x = 35 + row * 35; x < width; x += 70) {
          if (Math.abs(x - gapX) < 80) continue;
          place("asteroid", { x, y, r: 18 + rng() * 8, vx: 0, vy: 0 });
        }
      }
      for (const y of [-40, -130, -220]) place("disc", { x: gapX, y });
    },
  },
  {
    name: "alienSquad",
    title: "ALIEN SQUADRON",
    from: 30,
    build(place, rng, width) {
      const cx = 220 + rng() * (width - 440);
      const formation = [
        [-160, -150],
        [-80, -90],
        [0, -30],
        [80, -90],
        [160, -150],
      ];
      for (const [dx, y] of formation) place("alien", { x: cx + dx, baseX: cx + dx, y, wobble: 30, vy: 40 });
      for (const dx of [-120, 120]) place("disc", { x: cx + dx, y: -40 });
    },
  },
  {
    name: "pulsarGate",
    title: "PULSAR GATE",
    from: 50,
    build(place, rng, width) {
      const cx = 260 + rng() * (width - 520);
      const phase = rng() * 3;
      place("pulsar", { x: cx - 180, y: -60, phase, spinRate: 1 });
      place("pulsar", { x: cx + 180, y: -60, phase, spinRate: -1 });
      for (const y of [-20, -80, -140, -200]) place("disc", { x: cx, y });
    },
  },
];

export function pickWave(time, rng) {
  const open = WAVES.filter((w) => time >= w.from);
  return open.length ? open[Math.floor(rng() * open.length)] : null;
}
