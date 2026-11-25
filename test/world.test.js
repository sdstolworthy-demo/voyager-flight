import { describe, expect, it } from "vitest";
import { createRng } from "../src/rng.js";
import {
  BLACK_HOLE,
  COMET_WARN_SECONDS,
  INVULN_SECONDS,
  LIGHT_DAY_HOURS,
  MILESTONE_DISC_BURST,
  PROBE,
  PULSAR,
  SPAWN,
  START_LIVES,
  WORLD,
  blackHolePull,
  createWorld,
  difficulty,
  distanceToSegment,
  lightHours,
  pulsarBeamHits,
  pulsarBeamOn,
  scrollSpeed,
  spawn,
  stepWorld,
} from "../src/world.js";

const DT = 1 / 120;
const IDLE = { x: 0, y: 0, target: null };

// A world with spawning pushed far into the future so tests control every entity.
function quietWorld() {
  const world = createWorld();
  for (const kind of Object.keys(world.timers)) world.timers[kind] = Infinity;
  world.waveTimer = Infinity;
  world.momentIndex = Infinity;
  return world;
}

function run(world, seconds, input = IDLE, rng = createRng(7)) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...stepWorld(world, input, DT, rng));
  return events;
}

function place(world, kind, x, y, overrides = {}) {
  return spawn(world, kind, createRng(3), { x, y, vx: 0, vy: 0, scroll: 0, ...overrides });
}

describe("difficulty", () => {
  it.each([
    [-5, 0],
    [0, 0],
    [75, 0.5],
    [150, 1],
    [999, 1],
  ])("difficulty(%d) = %d", (time, expected) => {
    expect(difficulty(time)).toBeCloseTo(expected);
  });

  it("scroll speed rises with time", () => {
    expect(scrollSpeed(150)).toBeGreaterThan(scrollSpeed(0));
  });
});

describe("light-day distance", () => {
  it.each([
    [0, 23.75],
    [60, 24],
    [120, 24.25],
  ])("lightHours(%d) = %d", (time, hours) => {
    expect(lightHours(time)).toBeCloseTo(hours);
  });
});

describe("probe movement", () => {
  it.each([
    [{ x: 1, y: 0 }, "x", 1],
    [{ x: -1, y: 0 }, "x", -1],
    [{ x: 0, y: -1 }, "y", -1],
    [{ x: 0, y: 1 }, "y", 1],
  ])("input %o moves along %s with sign %d", (input, axis, sign) => {
    const world = quietWorld();
    world.probe.y = WORLD.height / 2;
    const before = world.probe[axis];
    run(world, 0.3, { ...input, target: null });
    expect(Math.sign(world.probe[axis] - before)).toBe(sign);
  });

  it.each([
    [{ x: -1, y: 0 }, "x", PROBE.radius],
    [{ x: 1, y: 0 }, "x", WORLD.width - PROBE.radius],
    [{ x: 0, y: -1 }, "y", PROBE.radius],
    [{ x: 0, y: 1 }, "y", WORLD.height - PROBE.radius],
  ])("input %o is clamped at the %s edge", (input, axis, limit) => {
    const world = quietWorld();
    run(world, 5, { ...input, target: null });
    expect(world.probe[axis]).toBeCloseTo(limit);
  });

  it("diagonal input is no faster than straight input", () => {
    const world = quietWorld();
    run(world, 1, { x: 1, y: -1, target: null });
    expect(Math.hypot(world.probe.vx, world.probe.vy)).toBeLessThanOrEqual(PROBE.maxSpeed + 1e-6);
  });

  it("steers to a pointer target", () => {
    const world = quietWorld();
    run(world, 2, { x: 0, y: 0, target: { x: 200, y: 300 } });
    expect(Math.hypot(world.probe.x - 200, world.probe.y - 300)).toBeLessThan(3);
  });
});

describe("golden records", () => {
  it("collecting a disc scores 1 and removes it", () => {
    const world = quietWorld();
    place(world, "disc", world.probe.x, world.probe.y);
    const events = run(world, DT);
    expect({ score: world.score, discs: world.entities.length, type: events[0]?.type }).toEqual({
      score: 1,
      discs: 0,
      type: "collect",
    });
  });

  it("a disc out of reach is not collected", () => {
    const world = quietWorld();
    place(world, "disc", world.probe.x + 100, world.probe.y);
    run(world, DT);
    expect(world.score).toBe(0);
  });
});

describe("hazards", () => {
  it.each(["asteroid", "alien", "blackhole", "pulsar"])("a %s on the probe costs a life", (kind) => {
    const world = quietWorld();
    place(world, kind, world.probe.x, world.probe.y, { wobble: 0, baseX: world.probe.x });
    run(world, DT);
    expect(world.lives).toBe(START_LIVES - 1);
  });

  it("shield time blocks a second hit", () => {
    const world = quietWorld();
    place(world, "asteroid", world.probe.x, world.probe.y);
    run(world, DT);
    place(world, "asteroid", world.probe.x, world.probe.y);
    run(world, DT);
    expect(world.lives).toBe(START_LIVES - 1);
  });

  it("shield wears off after INVULN_SECONDS", () => {
    const world = quietWorld();
    world.probe.invuln = INVULN_SECONDS;
    run(world, INVULN_SECONDS + 0.05);
    expect(world.probe.invuln).toBe(0);
  });

  it("losing the last life ends the run", () => {
    const world = quietWorld();
    world.lives = 1;
    place(world, "asteroid", world.probe.x, world.probe.y);
    const events = run(world, DT);
    expect({ over: world.over, last: events.at(-1).type }).toEqual({ over: true, last: "gameover" });
  });

  it("a finished world no longer advances", () => {
    const world = quietWorld();
    world.over = true;
    run(world, 1);
    expect(world.time).toBe(0);
  });

  it("an asteroid is spent on impact but a pulsar stays", () => {
    const world = quietWorld();
    place(world, "asteroid", world.probe.x, world.probe.y);
    place(world, "pulsar", world.probe.x, world.probe.y);
    run(world, DT);
    expect(world.entities.map((e) => e.kind)).toEqual(["pulsar"]);
  });
});

describe("comets", () => {
  it("hold still while the warning shows", () => {
    const world = quietWorld();
    const comet = spawn(world, "comet", createRng(1));
    const start = { x: comet.x, y: comet.y };
    run(world, COMET_WARN_SECONDS * 0.8);
    expect({ x: comet.x, y: comet.y }).toEqual(start);
  });

  it("cannot hit while warning", () => {
    const world = quietWorld();
    place(world, "comet", world.probe.x, world.probe.y, { warn: COMET_WARN_SECONDS });
    run(world, DT);
    expect(world.lives).toBe(START_LIVES);
  });
});

describe("aliens", () => {
  it("drift toward the probe's lane", () => {
    const world = quietWorld();
    world.probe.x = 800;
    const alien = place(world, "alien", 200, 100, { baseX: 200, wobble: 0 });
    run(world, 1);
    expect(alien.baseX).toBeGreaterThan(200);
  });
});

describe("black holes", () => {
  it.each([
    [{ x: 100, y: 0 }, "pulls toward the core", (p) => p.ax < 0 && p.ay === 0],
    [{ x: BLACK_HOLE.pullRadius + 1, y: 0 }, "does nothing outside the pull radius", (p) => p.ax === 0 && p.ay === 0],
    [{ x: 0, y: 0 }, "does nothing at the exact centre", (p) => p.ax === 0 && p.ay === 0],
  ])("probe at %o: %s", (offset, _label, check) => {
    expect(check(blackHolePull({ x: 0, y: 0 }, offset.x, offset.y))).toBe(true);
  });

  it("drags a still probe in", () => {
    const world = quietWorld();
    world.probe.invuln = 99;
    const hole = place(world, "blackhole", world.probe.x + 150, world.probe.y);
    const before = Math.hypot(hole.x - world.probe.x, hole.y - world.probe.y);
    run(world, 0.5);
    expect(Math.hypot(hole.x - world.probe.x, hole.y - world.probe.y)).toBeLessThan(before);
  });
});

describe("pulsars", () => {
  const base = { x: 0, y: 0, angle: 0, phase: 0 };

  it.each([
    [0, true],
    [PULSAR.period * PULSAR.onFraction - 0.01, true],
    [PULSAR.period * PULSAR.onFraction + 0.01, false],
    [PULSAR.period + 0.1, true],
  ])("beam at t=%d is on: %s", (time, on) => {
    expect(pulsarBeamOn(base, time)).toBe(on);
  });

  it.each([
    [200, 0, true],
    [-200, 0, true],
    [0, 60, false],
    [PULSAR.beamLength + 40, 0, false],
  ])("beam along x hits (%d, %d): %s", (x, y, hit) => {
    expect(pulsarBeamHits(base, x, y, PROBE.radius)).toBe(hit);
  });

  it("an off beam is safe to cross", () => {
    const world = quietWorld();
    place(world, "pulsar", world.probe.x - 150, world.probe.y, { angle: 0, spinRate: 0, phase: PULSAR.period * 0.8 });
    run(world, DT);
    expect(world.lives).toBe(START_LIVES);
  });
});

describe("distanceToSegment", () => {
  it.each([
    [[0, 5, -10, 0, 10, 0], 5],
    [[20, 0, -10, 0, 10, 0], 10],
    [[3, 4, 0, 0, 0, 0], 5],
  ])("%o -> %d", (args, expected) => {
    expect(distanceToSegment(...args)).toBeCloseTo(expected);
  });
});

describe("1 light-day milestone", () => {
  it("fires once when the probe crosses 24 light-hours", () => {
    const world = quietWorld();
    world.probe.x = -1000; // out of reach so the burst is not collected
    world.probe.invuln = 999;
    const events = run(world, 70);
    expect(events.filter((e) => e.type === "milestone")).toHaveLength(1);
  });

  it("drops a shower of golden records", () => {
    const world = quietWorld();
    world.time = 59.999;
    run(world, DT);
    expect(world.entities.filter((e) => e.kind === "disc")).toHaveLength(MILESTONE_DISC_BURST);
  });

  it("is reached at LIGHT_DAY_HOURS", () => {
    const world = quietWorld();
    world.time = 59.999;
    run(world, DT);
    expect(lightHours(world.time) >= LIGHT_DAY_HOURS && world.milestoneReached).toBe(true);
  });
});

describe("spawning", () => {
  it("is reproducible for the same seed", () => {
    const a = createWorld();
    const b = createWorld();
    run(a, 30, IDLE, createRng(42));
    run(b, 30, IDLE, createRng(42));
    expect(a.entities.map((e) => [e.kind, e.x])).toEqual(b.entities.map((e) => [e.kind, e.x]));
  });

  it.each(Object.entries(SPAWN).filter(([, cfg]) => cfg.from > 0))("no %s before t=%o", (kind, cfg) => {
    const world = createWorld();
    world.probe.invuln = Infinity;
    const seen = new Set();
    const rng = createRng(5);
    while (world.time < cfg.from - 0.1) {
      stepWorld(world, IDLE, DT, rng);
      for (const e of world.entities) seen.add(e.kind);
    }
    expect(seen.has(kind)).toBe(false);
  });

  it("every hazard kind shows up in a long run", () => {
    const world = createWorld();
    world.probe.invuln = Infinity;
    const seen = new Set();
    const rng = createRng(9);
    for (let i = 0; i < 120 * 90; i++) {
      stepWorld(world, IDLE, DT, rng);
      for (const e of world.entities) seen.add(e.kind);
    }
    expect([...seen].sort()).toEqual(["alien", "asteroid", "blackhole", "comet", "disc", "planet", "powerup", "pulsar"]);
  });

  it("drops entities that leave the screen", () => {
    const world = quietWorld();
    place(world, "asteroid", 100, WORLD.height + 400);
    run(world, DT);
    expect(world.entities).toHaveLength(0);
  });
});
