import { MOMENTS, OORT_COMET_SCALE } from "./moments.js";
import { WAVE_TIMING, pickWave } from "./waves.js";

// Pure game rules. No DOM, no clock, no Math.random: randomness comes in as `rng`
// so every run is reproducible in tests.

export const WORLD = { width: 960, height: 600 };
export const PROBE = { radius: 14, maxSpeed: 380, response: 9 };
export const START_LIVES = 3;
export const INVULN_SECONDS = 2;

// Voyager 1 crosses 24 light-hours from Earth in Nov 2026. The run starts just short of it
// so the milestone lands about a minute into play.
export const LIGHT_DAY_HOURS = 24;
export const START_DISTANCE_HOURS = 23.75;
export const HOURS_PER_SECOND = 0.25 / 60;
export const MILESTONE_DISC_BURST = 12;

// Spawn interval (seconds) shrinks from `base` to `min` as difficulty rises; `from` unlocks the kind.
export const SPAWN = {
  disc: { base: 1.3, min: 0.9, from: 0 },
  asteroid: { base: 1.7, min: 0.55, from: 0 },
  alien: { base: 4.5, min: 1.6, from: 6 },
  comet: { base: 11, min: 4, from: 18 },
  blackhole: { base: 17, min: 9, from: 28 },
  pulsar: { base: 19, min: 10, from: 40 },
  powerup: { base: 16, min: 12, from: 10 },
};

// Kinds that hold off while a scripted wave is on screen.
const CALM_KINDS = new Set(["asteroid", "alien", "comet"]);

export const HAZARDS = new Set(["asteroid", "alien", "comet", "blackhole", "pulsar"]);

export const BLACK_HOLE = { core: 22, pullRadius: 230, pull: 1100 };
export const PULSAR = { core: 14, beamLength: 270, beamWidth: 7, period: 3.2, onFraction: 0.55 };
export const COMET_WARN_SECONDS = 0.9;
export const POWERUP = { r: 15, shieldSeconds: 15, magnetSeconds: 8, magnetRadius: 230, magnetSpeed: 520 };
// Skim a black hole inside `band` for `minSeconds`, get out alive, and it flings you.
export const SLINGSHOT = { band: 95, minSeconds: 0.25, boost: 1.8, invuln: 1, discs: 3 };

export function difficulty(time) {
  return Math.min(1, Math.max(0, time / 150));
}

export function scrollSpeed(time) {
  return 120 + 170 * difficulty(time);
}

export function lightHours(time) {
  return START_DISTANCE_HOURS + time * HOURS_PER_SECOND;
}

export function createWorld() {
  const timers = {};
  for (const [kind, cfg] of Object.entries(SPAWN)) timers[kind] = cfg.from + cfg.base * 0.5;
  return {
    time: 0,
    probe: { x: WORLD.width / 2, y: WORLD.height - 90, vx: 0, vy: 0, invuln: 0, shield: 0, magnet: 0 },
    entities: [],
    timers,
    score: 0,
    lives: START_LIVES,
    milestoneReached: false,
    waveTimer: WAVE_TIMING.first,
    calm: 0,
    momentIndex: 0,
    interstellar: false,
    spawnScale: {},
    over: false,
    nextId: 1,
  };
}

export function pulsarBeamOn(pulsar, time) {
  const t = (((time + pulsar.phase) % PULSAR.period) + PULSAR.period) % PULSAR.period;
  return t < PULSAR.period * PULSAR.onFraction;
}

export function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// The beam is one line through the core, so both ends sweep.
export function pulsarBeamHits(pulsar, x, y, radius) {
  const ex = Math.cos(pulsar.angle) * PULSAR.beamLength;
  const ey = Math.sin(pulsar.angle) * PULSAR.beamLength;
  const d = distanceToSegment(x, y, pulsar.x - ex, pulsar.y - ey, pulsar.x + ex, pulsar.y + ey);
  return d < PULSAR.beamWidth + radius * 0.7;
}

export function blackHolePull(hole, x, y) {
  const dx = hole.x - x;
  const dy = hole.y - y;
  const d = Math.hypot(dx, dy);
  if (d >= BLACK_HOLE.pullRadius || d === 0) return { ax: 0, ay: 0 };
  const strength = BLACK_HOLE.pull * (1 - d / BLACK_HOLE.pullRadius);
  return { ax: (dx / d) * strength, ay: (dy / d) * strength };
}

const lerp = (a, b, t) => a + (b - a) * t;
const between = (rng, lo, hi) => lo + (hi - lo) * rng();

const SPAWNERS = {
  disc: (rng) => ({ r: 13, x: between(rng, 40, WORLD.width - 40), y: -20, spin: rng() * Math.PI * 2 }),
  asteroid: (rng) => {
    const r = between(rng, 16, 40);
    return {
      r,
      x: between(rng, r, WORLD.width - r),
      y: -r - 10,
      vx: between(rng, -45, 45),
      vy: between(rng, 0, 70),
      angle: rng() * Math.PI * 2,
      spinRate: between(rng, -1.5, 1.5),
      shapeSeed: Math.floor(rng() * 1e9),
    };
  },
  alien: (rng) => {
    const x = between(rng, 80, WORLD.width - 80);
    return { r: 17, x, baseX: x, y: -30, vy: between(rng, 20, 50), wobble: between(rng, 40, 90), freq: between(rng, 1.5, 3), phase: rng() * 6.28 };
  },
  comet: (rng) => {
    const fromLeft = rng() < 0.5;
    const x = fromLeft ? between(rng, 0, WORLD.width * 0.35) : between(rng, WORLD.width * 0.65, WORLD.width);
    return { r: 11, x, y: -30, vx: (fromLeft ? 1 : -1) * between(rng, 180, 280), vy: between(rng, 240, 320), warn: COMET_WARN_SECONDS };
  },
  blackhole: (rng) => ({ r: BLACK_HOLE.core, x: between(rng, 160, WORLD.width - 160), y: -BLACK_HOLE.core - 40, scroll: 0.55 }),
  pulsar: (rng) => ({
    r: PULSAR.core,
    x: between(rng, 200, WORLD.width - 200),
    y: -40,
    scroll: 0.7,
    angle: rng() * Math.PI,
    spinRate: (rng() < 0.5 ? -1 : 1) * between(rng, 0.8, 1.3),
    phase: rng() * PULSAR.period,
  }),
  powerup: (rng) => ({ r: POWERUP.r, x: between(rng, 60, WORLD.width - 60), y: -24, power: rng() < 0.5 ? "shield" : "magnet" }),
  planet: (rng) => ({ r: 90, x: rng() < 0.5 ? 120 : WORLD.width - 120, y: -150, scroll: 0.3, planet: "jupiter" }),
};

export function spawn(world, kind, rng, overrides = {}) {
  const entity = { id: world.nextId++, kind, vx: 0, vy: 0, scroll: 1, age: 0, ...SPAWNERS[kind](rng), ...overrides };
  world.entities.push(entity);
  return entity;
}

function runSpawners(world, dt, rng) {
  const d = difficulty(world.time);
  for (const [kind, cfg] of Object.entries(SPAWN)) {
    if (world.time < cfg.from) continue;
    if (world.calm > 0 && CALM_KINDS.has(kind)) continue;
    world.timers[kind] -= dt;
    if (world.timers[kind] > 0) continue;
    spawn(world, kind, rng);
    world.timers[kind] = lerp(cfg.base, cfg.min, d) * between(rng, 0.7, 1.3) * (world.spawnScale[kind] ?? 1);
  }
  world.calm = Math.max(0, world.calm - dt);
}

function runWaves(world, dt, rng, events) {
  world.waveTimer -= dt;
  if (world.waveTimer > 0) return;
  world.waveTimer = lerp(WAVE_TIMING.base, WAVE_TIMING.min, difficulty(world.time));
  const wave = pickWave(world.time, rng);
  if (!wave) return;
  wave.build((kind, overrides) => spawn(world, kind, rng, overrides), rng, WORLD.width);
  world.calm = WAVE_TIMING.calmSeconds;
  events.push({ type: "wave", name: wave.name, title: wave.title });
}

function runMoments(world, rng, events) {
  const moment = MOMENTS[world.momentIndex];
  if (!moment || world.time < moment.at) return;
  world.momentIndex += 1;
  if (moment.planet) spawn(world, "planet", rng, { planet: moment.planet, ...PLANET_LOOK[moment.planet] });
  for (let i = 0; i < (moment.discs ?? 0); i++) {
    const a = (i / moment.discs) * Math.PI * 2;
    spawn(world, "disc", rng, { x: WORLD.width / 2 + Math.cos(a) * 90, y: -120 + Math.sin(a) * 90 });
  }
  if (moment.effect === "interstellar") world.interstellar = true;
  if (moment.effect === "oort") world.spawnScale.comet = OORT_COMET_SCALE;
  events.push({ type: "moment", title: moment.title, text: moment.text });
}

const PLANET_LOOK = {
  jupiter: { r: 110, x: 110 },
  saturn: { r: 70, x: WORLD.width - 130 },
  earth: { r: 4, x: WORLD.width * 0.62, scroll: 0.15 },
  star: { r: 40, x: WORLD.width - 160, scroll: 0.2 },
};

function moveProbe(world, input, dt) {
  const { probe } = world;
  let desiredX;
  let desiredY;
  if (input.target) {
    // Touch/mouse: steer toward the finger, slowing as it gets close.
    desiredX = (input.target.x - probe.x) * 6;
    desiredY = (input.target.y - probe.y) * 6;
  } else {
    const len = Math.hypot(input.x, input.y) || 1;
    const scale = Math.min(1, len) / len;
    desiredX = input.x * scale * PROBE.maxSpeed;
    desiredY = input.y * scale * PROBE.maxSpeed;
  }
  const speed = Math.hypot(desiredX, desiredY);
  if (speed > PROBE.maxSpeed) {
    desiredX *= PROBE.maxSpeed / speed;
    desiredY *= PROBE.maxSpeed / speed;
  }
  const blend = 1 - Math.exp(-PROBE.response * dt);
  probe.vx += (desiredX - probe.vx) * blend;
  probe.vy += (desiredY - probe.vy) * blend;

  for (const e of world.entities) {
    if (e.kind !== "blackhole") continue;
    const { ax, ay } = blackHolePull(e, probe.x, probe.y);
    probe.vx += ax * dt;
    probe.vy += ay * dt;
  }

  const r = PROBE.radius;
  probe.x = Math.max(r, Math.min(WORLD.width - r, probe.x + probe.vx * dt));
  probe.y = Math.max(r, Math.min(WORLD.height - r, probe.y + probe.vy * dt));
  probe.invuln = Math.max(0, probe.invuln - dt);
  probe.shield = Math.max(0, probe.shield - dt);
  probe.magnet = Math.max(0, probe.magnet - dt);
}

function moveEntities(world, dt) {
  const scroll = scrollSpeed(world.time);
  for (const e of world.entities) {
    e.age += dt;
    if (e.kind === "comet" && e.warn > 0) {
      e.warn -= dt;
      continue;
    }
    if (e.kind === "alien") {
      // Aliens drift toward the probe's lane, plus a wobble.
      const homing = Math.sign(world.probe.x - e.baseX) * Math.min(45, Math.abs(world.probe.x - e.baseX));
      e.baseX += homing * dt;
      e.x = e.baseX + Math.sin(e.age * e.freq + e.phase) * e.wobble;
    }
    if (e.kind === "asteroid" || e.kind === "pulsar") e.angle += e.spinRate * dt;
    if (e.kind === "disc" && world.probe.magnet > 0) pullToProbe(e, world.probe, dt);
    e.x += e.vx * dt;
    e.y += (scroll * e.scroll + e.vy) * dt;
  }
  world.entities = world.entities.filter(
    (e) => e.y < WORLD.height + 320 && e.x > -320 && e.x < WORLD.width + 320,
  );
}

function pullToProbe(disc, probe, dt) {
  const dx = probe.x - disc.x;
  const dy = probe.y - disc.y;
  const d = Math.hypot(dx, dy);
  if (d === 0 || d > POWERUP.magnetRadius) return;
  const step = Math.min(d, POWERUP.magnetSpeed * dt);
  disc.x += (dx / d) * step;
  disc.y += (dy / d) * step;
}

function hitsProbe(e, probe, time) {
  const d = Math.hypot(e.x - probe.x, e.y - probe.y);
  switch (e.kind) {
    case "blackhole":
      return d < BLACK_HOLE.core + PROBE.radius * 0.5;
    case "pulsar":
      return d < PULSAR.core + PROBE.radius * 0.8 || (pulsarBeamOn(e, time) && pulsarBeamHits(e, probe.x, probe.y, PROBE.radius));
    case "comet":
      return e.warn <= 0 && d < e.r + PROBE.radius * 0.8;
    default:
      // Slight forgiveness: near misses should feel like near misses.
      return d < e.r * 0.85 + PROBE.radius * 0.8;
  }
}

function resolveCollisions(world, events) {
  const { probe } = world;
  const removed = new Set();
  for (const e of world.entities) {
    if (e.kind === "disc") {
      if (Math.hypot(e.x - probe.x, e.y - probe.y) < e.r + PROBE.radius) {
        removed.add(e.id);
        world.score += 1;
        events.push({ type: "collect", x: e.x, y: e.y });
      }
      continue;
    }
    if (e.kind === "powerup") {
      if (Math.hypot(e.x - probe.x, e.y - probe.y) < e.r + PROBE.radius) {
        removed.add(e.id);
        if (e.power === "shield") probe.shield = POWERUP.shieldSeconds;
        else probe.magnet = POWERUP.magnetSeconds;
        events.push({ type: "powerup", power: e.power, x: e.x, y: e.y });
      }
      continue;
    }
    if (!HAZARDS.has(e.kind)) continue;
    if (probe.invuln > 0 || world.over || !hitsProbe(e, probe, world.time)) continue;
    // Pulsars stay put (you fly through while invulnerable); everything else is spent on impact.
    if (e.kind !== "pulsar") removed.add(e.id);
    if (probe.shield > 0) {
      probe.shield = 0;
      probe.invuln = 1;
      events.push({ type: "shieldBreak", kind: e.kind, x: probe.x, y: probe.y });
      continue;
    }
    world.lives -= 1;
    probe.invuln = INVULN_SECONDS;
    events.push({ type: "hit", kind: e.kind, x: probe.x, y: probe.y });
    if (world.lives <= 0) {
      world.over = true;
      events.push({ type: "gameover" });
    }
  }
  if (removed.size) world.entities = world.entities.filter((e) => !removed.has(e.id));
}

function checkSlingshots(world, dt, events, rng) {
  const { probe } = world;
  for (const hole of world.entities) {
    if (hole.kind !== "blackhole" || hole.slung) continue;
    const d = Math.hypot(hole.x - probe.x, hole.y - probe.y);
    if (d < SLINGSHOT.band) {
      hole.closeTime = (hole.closeTime ?? 0) + dt;
      continue;
    }
    if ((hole.closeTime ?? 0) >= SLINGSHOT.minSeconds) {
      hole.slung = true;
      probe.vx *= SLINGSHOT.boost;
      probe.vy *= SLINGSHOT.boost;
      probe.invuln = Math.max(probe.invuln, SLINGSHOT.invuln);
      for (let i = 1; i <= SLINGSHOT.discs; i++) spawn(world, "disc", rng, { x: probe.x, y: probe.y - 60 - i * 60 });
      events.push({ type: "slingshot", x: probe.x, y: probe.y });
    }
    hole.closeTime = 0;
  }
}

function checkMilestone(world, events, rng) {
  if (world.milestoneReached || lightHours(world.time) < LIGHT_DAY_HOURS) return;
  world.milestoneReached = true;
  // Celebrate with a shower of golden records across the top.
  for (let i = 0; i < MILESTONE_DISC_BURST; i++) {
    const x = ((i + 0.5) / MILESTONE_DISC_BURST) * WORLD.width;
    spawn(world, "disc", rng, { x, y: -20 - (i % 3) * 60 });
  }
  events.push({ type: "milestone" });
}

/** Advance the world by dt seconds. Mutates `world`; returns the events that happened. */
export function stepWorld(world, input, dt, rng) {
  const events = [];
  if (world.over) return events;
  world.time += dt;
  runSpawners(world, dt, rng);
  runWaves(world, dt, rng, events);
  runMoments(world, rng, events);
  moveProbe(world, input, dt);
  moveEntities(world, dt);
  resolveCollisions(world, events);
  checkSlingshots(world, dt, events, rng);
  checkMilestone(world, events, rng);
  return events;
}
