import { describe, expect, it } from "vitest";
import { MOMENTS, OORT_COMET_SCALE } from "../src/moments.js";
import { createRng } from "../src/rng.js";
import { WAVES, WAVE_TIMING, pickWave } from "../src/waves.js";
import { POWERUP, SLINGSHOT, START_LIVES, WORLD, createWorld, spawn, stepWorld } from "../src/world.js";

const DT = 1 / 120;
const IDLE = { x: 0, y: 0, target: null };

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

describe("power-ups", () => {
  it.each([
    ["shield", "shield", POWERUP.shieldSeconds],
    ["magnet", "magnet", POWERUP.magnetSeconds],
  ])("picking up %s sets probe.%s", (power, field, seconds) => {
    const world = quietWorld();
    place(world, "powerup", world.probe.x, world.probe.y, { power });
    run(world, DT);
    expect(world.probe[field]).toBeCloseTo(seconds, 1);
  });

  it("a power-up does not add to the score", () => {
    const world = quietWorld();
    place(world, "powerup", world.probe.x, world.probe.y, { power: "shield" });
    run(world, DT);
    expect(world.score).toBe(0);
  });

  it("a shield absorbs one hit with no life lost", () => {
    const world = quietWorld();
    world.probe.shield = 5;
    place(world, "asteroid", world.probe.x, world.probe.y);
    const events = run(world, DT);
    expect({ lives: world.lives, shield: world.probe.shield, event: events[0].type }).toEqual({
      lives: START_LIVES,
      shield: 0,
      event: "shieldBreak",
    });
  });

  it("the shield runs out", () => {
    const world = quietWorld();
    world.probe.shield = 0.5;
    run(world, 0.6);
    expect(world.probe.shield).toBe(0);
  });

  it.each([
    [150, true],
    [POWERUP.magnetRadius + 60, false],
  ])("a magnet pulls a disc %d px away: %s", (offset, pulled) => {
    const world = quietWorld();
    world.probe.magnet = 5;
    const disc = place(world, "disc", world.probe.x + offset, world.probe.y);
    const before = disc.x;
    run(world, 0.05);
    expect(disc.x < before).toBe(pulled);
  });
});

describe("gravity slingshot", () => {
  function skim(seconds) {
    const world = quietWorld();
    world.probe.y = 300;
    const hole = place(world, "blackhole", world.probe.x + SLINGSHOT.band - 20, world.probe.y);
    world.probe.invuln = 99;
    run(world, seconds);
    world.probe.x = hole.x - SLINGSHOT.band - 50;
    world.probe.vx = -200;
    return { world, events: run(world, DT) };
  }

  it("fires after a close pass of minSeconds", () => {
    expect(skim(SLINGSHOT.minSeconds + 0.05).events.some((e) => e.type === "slingshot")).toBe(true);
  });

  it("does not fire after a brief touch", () => {
    expect(skim(0.05).events.some((e) => e.type === "slingshot")).toBe(false);
  });

  it("drops reward discs ahead of the probe", () => {
    const { world } = skim(SLINGSHOT.minSeconds + 0.05);
    expect(world.entities.filter((e) => e.kind === "disc")).toHaveLength(SLINGSHOT.discs);
  });

  it("fires only once per black hole", () => {
    const { world } = skim(SLINGSHOT.minSeconds + 0.05);
    const hole = world.entities.find((e) => e.kind === "blackhole");
    world.probe.x = hole.x - 40;
    run(world, 0.5);
    world.probe.x = hole.x - SLINGSHOT.band - 50;
    expect(run(world, DT).some((e) => e.type === "slingshot")).toBe(false);
  });
});

describe("hazard waves", () => {
  it.each([
    [0, []],
    [25, ["asteroidField"]],
    [35, ["asteroidField", "alienSquad"]],
    [60, ["asteroidField", "alienSquad", "pulsarGate"]],
  ])("at t=%d the open waves are %o", (time, names) => {
    const seen = new Set();
    for (let seed = 0; seed < 200; seed++) seen.add(pickWave(time, createRng(seed))?.name);
    seen.delete(undefined);
    expect([...seen].sort()).toEqual([...names].sort());
  });

  it.each(WAVES.map((w) => [w.name, w]))("%s drops hazards and discs", (_name, wave) => {
    const kinds = new Set();
    wave.build((kind) => kinds.add(kind), createRng(1), WORLD.width);
    expect(kinds.has("disc") && kinds.size > 1).toBe(true);
  });

  it("the asteroid field leaves a lane wider than the probe", () => {
    const xs = [];
    WAVES[0].build((kind, o) => kind === "asteroid" && o.y === -40 && xs.push(o.x), createRng(4), WORLD.width);
    const gaps = xs.sort((a, b) => a - b).slice(1).map((x, i) => x - xs[i]);
    expect(Math.max(...gaps)).toBeGreaterThan(130);
  });

  it("a wave fires on schedule and calms random spawns", () => {
    const world = createWorld();
    world.probe.invuln = Infinity;
    world.time = 30;
    world.waveTimer = DT / 2;
    const events = run(world, DT);
    expect({ wave: events.some((e) => e.type === "wave"), calm: world.calm > 0 }).toEqual({ wave: true, calm: true });
  });

  it("calm holds off asteroid spawns", () => {
    const world = quietWorld();
    world.calm = 2;
    world.timers.asteroid = 0;
    run(world, 0.5);
    expect(world.entities.some((e) => e.kind === "asteroid")).toBe(false);
  });

  it("the first wave comes at WAVE_TIMING.first", () => {
    expect(createWorld().waveTimer).toBe(WAVE_TIMING.first);
  });
});

describe("mission log", () => {
  function atMoment(title) {
    const world = quietWorld();
    const index = MOMENTS.findIndex((m) => m.title === title);
    world.momentIndex = index;
    world.time = MOMENTS[index].at;
    world.probe.invuln = Infinity;
    return { world, events: run(world, DT) };
  }

  it("moments are in time order", () => {
    const times = MOMENTS.map((m) => m.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it.each(MOMENTS.map((m) => [m.title]))("%s posts a log event", (title) => {
    expect(atMoment(title).events.find((e) => e.type === "moment")?.title).toBe(title);
  });

  it("each moment fires once", () => {
    const world = createWorld();
    world.probe.invuln = Infinity;
    const events = run(world, 60);
    const titles = events.filter((e) => e.type === "moment").map((e) => e.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("Jupiter scrolls by as a planet", () => {
    expect(atMoment("1979 · JUPITER").world.entities.some((e) => e.kind === "planet" && e.planet === "jupiter")).toBe(true);
  });

  it("a planet is scenery, not a hazard", () => {
    const world = quietWorld();
    place(world, "planet", world.probe.x, world.probe.y, { planet: "jupiter", r: 110 });
    run(world, DT);
    expect(world.lives).toBe(START_LIVES);
  });

  it("Pale Blue Dot drops a ring of discs", () => {
    const { world } = atMoment("1990 · PALE BLUE DOT");
    expect(world.entities.filter((e) => e.kind === "disc")).toHaveLength(5);
  });

  it("the heliopause turns on interstellar space", () => {
    expect(atMoment("2012 · HELIOPAUSE").world.interstellar).toBe(true);
  });

  it("the Oort cloud makes comets more common", () => {
    expect(atMoment("~2300 · OORT CLOUD").world.spawnScale.comet).toBe(OORT_COMET_SCALE);
  });
});
