import { describe, expect, it, vi } from "vitest";
import { createGame } from "../src/game.js";
import { spawn } from "../src/world.js";
import { createRng } from "../src/rng.js";

function fakeCanvas() {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  return { width: 0, height: 0, getContext: () => ctx };
}

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), map };
}

function buildGame({ storage = fakeStorage() } = {}) {
  const audio = {
    collect: vi.fn(),
    hit: vi.fn(),
    milestone: vi.fn(),
    gameOver: vi.fn(),
    click: vi.fn(),
    powerup: vi.fn(),
    shieldBreak: vi.fn(),
    slingshot: vi.fn(),
    alert: vi.fn(),
    log: vi.fn(),
    startMusic: vi.fn(),
    stopMusic: vi.fn(),
    setIntensity: vi.fn(),
    toggleMute: vi.fn(),
  };
  const game = createGame({
    canvas: fakeCanvas(),
    input: { read: () => ({ x: 0, y: 0, target: null }), onAction: vi.fn(), onPause: vi.fn() },
    audio,
    storage,
    now: () => 0,
    requestFrame: vi.fn(),
    random: () => 0.5,
  });
  return { game, audio, storage };
}

function quiet(world) {
  for (const kind of Object.keys(world.timers)) world.timers[kind] = Infinity;
  world.waveTimer = Infinity;
  world.momentIndex = Infinity;
}

function hitProbe(game) {
  const { world } = game.state;
  world.probe.invuln = 0;
  spawn(world, "asteroid", createRng(1), { x: world.probe.x, y: world.probe.y, vx: 0, vy: 0, scroll: 0 });
  game.simulate(1 / 120);
}

describe("game state machine", () => {
  it("starts on the title screen", () => {
    expect(buildGame().game.state.phase).toBe("title");
  });

  it("launches on action", () => {
    const { game } = buildGame();
    game.handleAction();
    expect(game.state.phase).toBe("playing");
  });

  it.each([
    ["playing", "paused"],
    ["paused", "playing"],
    ["title", "title"],
  ])("pause toggles %s -> %s", (from, to) => {
    const { game } = buildGame();
    game.state.phase = from;
    game.handlePause();
    expect(game.state.phase).toBe(to);
  });

  it("reads the saved high score", () => {
    const { game } = buildGame({ storage: fakeStorage({ "voyager-run.highScore": "17" }) });
    expect(game.state.highScore).toBe(17);
  });

  it("plays a chime on collect", () => {
    const { game, audio } = buildGame();
    game.handleAction();
    quiet(game.state.world);
    const { probe } = game.state.world;
    spawn(game.state.world, "disc", createRng(1), { x: probe.x, y: probe.y, scroll: 0 });
    game.simulate(1 / 120);
    expect(audio.collect).toHaveBeenCalledOnce();
  });

  it("ends after three hits and saves the high score", () => {
    const { game, storage } = buildGame();
    game.handleAction();
    quiet(game.state.world);
    game.state.world.score = 9;
    for (let i = 0; i < 3; i++) hitProbe(game);
    expect({ phase: game.state.phase, saved: storage.map.get("voyager-run.highScore") }).toEqual({
      phase: "gameover",
      saved: "9",
    });
  });

  it("restarts with a fresh score after game over", () => {
    const { game } = buildGame();
    game.handleAction();
    game.state.world.score = 5;
    game.state.phase = "gameover";
    game.handleAction();
    expect(game.state.world.score).toBe(0);
  });

  it("shows the milestone banner at 1 light-day", () => {
    const { game, audio } = buildGame();
    game.handleAction();
    quiet(game.state.world);
    game.state.world.time = 59.999;
    game.simulate(1 / 120);
    expect({ banner: game.state.bannerTime > 0, sound: audio.milestone.mock.calls.length }).toEqual({ banner: true, sound: 1 });
  });

  it("queues a mission log card when a moment fires", () => {
    const { game } = buildGame();
    game.handleAction();
    quiet(game.state.world);
    game.state.world.momentIndex = 0;
    game.state.world.time = 10;
    game.simulate(1 / 120);
    expect(game.state.cards[0]?.kicker).toBe("MISSION LOG");
  });

  it("shows queued cards one at a time", () => {
    const { game } = buildGame();
    game.handleAction();
    quiet(game.state.world);
    game.state.cards = [
      { kicker: "A", title: "a", life: 0.01, total: 1 },
      { kicker: "B", title: "b", life: 1, total: 1 },
    ];
    game.simulate(1 / 60);
    expect(game.state.cards.map((c) => c.kicker)).toEqual(["B"]);
  });

  it("renders a busy late-game frame without throwing", () => {
    const { game } = buildGame();
    game.handleAction();
    for (let i = 0; i < 120 * 70; i++) game.simulate(1 / 120);
    game.state.world.probe.shield = 3;
    game.state.world.probe.magnet = 3;
    expect(() => game.frame()).not.toThrow();
  });

  it("starts the music on launch", () => {
    const { game, audio } = buildGame();
    game.handleAction();
    expect(audio.startMusic).toHaveBeenCalledOnce();
  });

  it("a pickup pops a ring and bumps the counter", () => {
    const { game } = buildGame();
    game.handleAction();
    quiet(game.state.world);
    const { probe } = game.state.world;
    spawn(game.state.world, "disc", createRng(1), { x: probe.x, y: probe.y, scroll: 0 });
    game.simulate(1 / 120);
    expect({ rings: game.state.rings.length, pulse: game.state.hudPulse > 0 }).toEqual({ rings: 1, pulse: true });
  });

  it("a hit flashes red and freezes the action briefly", () => {
    const { game } = buildGame();
    game.handleAction();
    quiet(game.state.world);
    hitProbe(game);
    expect({ flash: game.state.flash?.color, frozen: game.state.hitstop > 0 }).toEqual({ flash: "255,60,60", frozen: true });
  });

  it("hitstop holds the world clock still", () => {
    let clock = 0;
    const audio = new Proxy({}, { get: () => vi.fn() });
    const game = createGame({
      canvas: fakeCanvas(),
      input: { read: () => ({ x: 0, y: 0, target: null }), onAction: vi.fn() },
      audio,
      storage: fakeStorage(),
      now: () => clock,
      requestFrame: vi.fn(),
      random: () => 0.5,
    });
    game.handleAction();
    quiet(game.state.world);
    game.state.hitstop = 0.05;
    clock = 40;
    game.frame();
    expect(game.state.world.time).toBe(0);
  });

  it("records the run with the hazard that took the last life", () => {
    const leaderboard = { recordRun: vi.fn(), open: vi.fn(), isBusy: () => false };
    const game = createGame({
      canvas: fakeCanvas(),
      input: { read: () => ({ x: 0, y: 0, target: null }), onAction: vi.fn() },
      audio: new Proxy({}, { get: () => vi.fn() }),
      storage: fakeStorage(),
      now: () => 0,
      requestFrame: vi.fn(),
      random: () => 0.5,
      leaderboard,
    });
    game.handleAction();
    quiet(game.state.world);
    game.state.world.score = 7;
    game.state.world.lives = 1;
    const { world } = game.state;
    spawn(world, "pulsar", createRng(1), { x: world.probe.x, y: world.probe.y, scroll: 0 });
    game.simulate(1 / 120);
    expect(leaderboard.recordRun).toHaveBeenCalledWith({ score: 7, cause: "pulsar", seconds: expect.any(Number) });
  });

  it.each([
    ["title", "title"],
    ["playing", "paused"],
    ["gameover", "gameover"],
  ])("opening the leaderboard from %s leaves the game %s", (from, to) => {
    const leaderboard = { recordRun: vi.fn(), open: vi.fn(), isBusy: () => false };
    const game = createGame({
      canvas: fakeCanvas(),
      input: { read: () => ({ x: 0, y: 0, target: null }), onAction: vi.fn() },
      audio: new Proxy({}, { get: () => vi.fn() }),
      storage: fakeStorage(),
      now: () => 0,
      requestFrame: vi.fn(),
      leaderboard,
    });
    game.state.phase = from;
    game.handleLeaderboard();
    expect(game.state.phase).toBe(to);
  });

  it("ignores Enter while a leaderboard overlay is open", () => {
    const game = createGame({
      canvas: fakeCanvas(),
      input: { read: () => ({ x: 0, y: 0, target: null }), onAction: vi.fn() },
      audio: new Proxy({}, { get: () => vi.fn() }),
      storage: fakeStorage(),
      now: () => 0,
      requestFrame: vi.fn(),
      leaderboard: { recordRun: vi.fn(), open: vi.fn(), isBusy: () => true },
    });
    game.state.phase = "gameover";
    game.handleAction();
    expect(game.state.phase).toBe("gameover");
  });

  it("renders every phase without throwing", () => {
    const { game } = buildGame();
    for (const phase of ["title", "playing", "paused", "gameover"]) {
      game.state.phase = phase;
      expect(() => game.frame()).not.toThrow();
    }
  });
});
