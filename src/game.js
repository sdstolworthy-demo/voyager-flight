import { createRng } from "./rng.js";
import { createStars, drawOverlay, drawScene } from "./render.js";
import { WORLD, createWorld, difficulty, lightHours, scrollSpeed, stepWorld } from "./world.js";

const FIXED_DT = 1 / 120;
const HIGH_SCORE_KEY = "voyager-run.highScore";
const BANNER_SECONDS = 4.5;
const STREAK_WINDOW = 1.2;
const IDLE_INPUT = { x: 0, y: 0, target: null };
const CARD_SECONDS = 3.2;
const POWER_LABELS = { shield: "SHIELD!", magnet: "MAGNET!" };

const HIT_LINES = {
  asteroid: "Smacked by an asteroid!",
  alien: "Abducted by a little green alien!",
  comet: "Clipped by a comet!",
  blackhole: "Spaghettified by a black hole!",
  pulsar: "Zapped by a pulsar beam!",
};

/**
 * deps: { canvas, input, audio, storage, now, requestFrame, random }
 * All environment access is injected so the loop can run headless in tests.
 */
export function createGame(deps) {
  const { canvas, input, audio, storage, now, requestFrame, random = Math.random, leaderboard = null, meteorNames = null } = deps;
  const ctx = canvas.getContext("2d");

  const state = {
    phase: "title",
    world: createWorld(),
    rng: createRng(1),
    highScore: readHighScore(storage),
    meteorNames,
    stars: createStars(160, random),
    particles: [],
    floaters: [],
    cards: [],
    scroll: 0,
    shake: 0,
    rings: [],
    flash: null,
    hudPulse: 0,
    hitstop: 0,
    speed: 0,
    bannerTime: 0,
    distanceHours: lightHours(0),
    lastHit: "",
    lastCause: null,
    streak: 0,
    sinceCollect: Infinity,
  };

  let lastTime = now();
  let accumulator = 0;
  let elapsed = 0;

  function newGame() {
    state.world = createWorld();
    state.rng = createRng(Math.floor(random() * 2 ** 32));
    state.particles = [];
    state.floaters = [];
    state.cards = [];
    state.rings = [];
    state.flash = null;
    state.hitstop = 0;
    state.bannerTime = 0;
    state.streak = 0;
    state.sinceCollect = Infinity;
    state.distanceHours = lightHours(0);
    state.phase = "playing";
  }

  function handleLeaderboard() {
    if (!leaderboard) return;
    if (state.phase === "playing") state.phase = "paused";
    leaderboard.open();
  }

  function handleAction() {
    // While a leaderboard overlay is up, taps and Enter belong to it, not the game.
    if (leaderboard?.isBusy()) return;
    switch (state.phase) {
      case "title":
      case "gameover":
        audio.click();
        audio.startMusic?.();
        newGame();
        break;
      case "paused":
        state.phase = "playing";
        break;
      default:
        break;
    }
  }

  function handlePause() {
    if (state.phase === "playing") state.phase = "paused";
    else if (state.phase === "paused") state.phase = "playing";
  }

  function simulate(dt) {
    const { world } = state;
    const events = stepWorld(world, input.read() ?? IDLE_INPUT, dt, state.rng);
    state.speed = scrollSpeed(world.time);
    state.scroll += state.speed * dt;
    state.distanceHours = lightHours(world.time);
    state.sinceCollect += dt;
    audio.setIntensity?.(difficulty(world.time));
    emitTrail(dt);
    for (const event of events) handleEvent(event);
    updateEffects(dt);
  }

  // Ion exhaust behind the probe; denser when it moves.
  function emitTrail(dt) {
    const { probe } = state.world;
    if (state.world.over) return;
    const speed = Math.hypot(probe.vx, probe.vy);
    const count = random() < dt * (30 + speed * 0.25) ? 1 : 0;
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x: probe.x + (random() - 0.5) * 6,
        y: probe.y + 14,
        vx: -probe.vx * 0.2 + (random() - 0.5) * 20,
        vy: 90 + random() * 60,
        life: 0.35 + random() * 0.3,
        size: 1.5 + random() * 2,
        color: random() < 0.5 ? "140,200,255" : "200,230,255",
      });
    }
  }

  function ring(x, y, color, maxR = 46, life = 0.4) {
    state.rings.push({ x, y, color, maxR, life, total: life });
  }

  function handleEvent(event) {
    switch (event.type) {
      case "collect":
        state.streak = state.sinceCollect < STREAK_WINDOW ? state.streak + 1 : 0;
        state.sinceCollect = 0;
        audio.collect(state.streak);
        burst(event.x, event.y, 14, "255,204,77", 120);
        state.floaters.push({ x: event.x, y: event.y, text: "+1", life: 0.8, total: 0.8 });
        ring(event.x, event.y, "255,204,77");
        state.hudPulse = 1;
        break;
      case "hit":
        state.lastHit = HIT_LINES[event.kind] ?? "Ouch!";
        state.lastCause = event.kind;
        state.shake = 14;
        audio.hit();
        burst(event.x, event.y, 70, "255,120,60", 240);
        burst(event.x, event.y, 30, "230,235,255", 160);
        state.floaters.push({ x: event.x, y: event.y - 24, text: state.lastHit, life: 1.6, total: 1.6 });
        ring(event.x, event.y, "255,120,60", 120, 0.5);
        flash("255,60,60", 0.35);
        state.hitstop = 0.09;
        break;
      case "powerup":
        audio.powerup();
        burst(event.x, event.y, 20, event.power === "shield" ? "120,220,255" : "255,90,140", 140);
        state.floaters.push({ x: event.x, y: event.y, text: POWER_LABELS[event.power], life: 1, total: 1 });
        ring(event.x, event.y, event.power === "shield" ? "120,220,255" : "255,90,140", 70);
        break;
      case "shieldBreak":
        audio.shieldBreak();
        state.shake = 6;
        burst(event.x, event.y, 40, "120,220,255", 200);
        state.floaters.push({ x: event.x, y: event.y - 24, text: "Shield saved you!", life: 1.2, total: 1.2 });
        ring(event.x, event.y, "120,220,255", 110, 0.5);
        flash("120,220,255", 0.2);
        state.hitstop = 0.05;
        break;
      case "slingshot":
        audio.slingshot();
        state.shake = 5;
        burst(event.x, event.y, 30, "255,204,77", 260);
        state.floaters.push({ x: event.x, y: event.y - 24, text: "GRAVITY ASSIST!", life: 1.4, total: 1.4 });
        ring(event.x, event.y, "255,204,77", 160, 0.6);
        flash("255,204,77", 0.18);
        break;
      case "wave":
        audio.alert();
        state.cards.push({ kicker: "INCOMING", title: event.title, color: "#ff9900", life: CARD_SECONDS, total: CARD_SECONDS });
        break;
      case "moment":
        audio.log();
        state.cards.push({ kicker: "MISSION LOG", title: event.title, text: event.text, color: "#9fd8ff", life: CARD_SECONDS + 1, total: CARD_SECONDS + 1 });
        break;
      case "milestone":
        state.bannerTime = BANNER_SECONDS;
        audio.milestone();
        flash("255,204,77", 0.5);
        for (let i = 0; i < 6; i++) burst(random() * WORLD.width, random() * WORLD.height * 0.6, 30, "255,204,77", 200);
        break;
      case "gameover":
        state.phase = "gameover";
        audio.gameOver();
        state.highScore = Math.max(state.highScore, state.world.score);
        writeHighScore(storage, state.highScore);
        // The hit that took the last life is the cause of death.
        leaderboard?.recordRun({ score: state.world.score, cause: state.lastCause, seconds: state.world.time });
        break;
      default:
        break;
    }
  }

  function flash(color, strength) {
    state.flash = { color, life: strength, total: strength };
  }

  function burst(x, y, count, color, speed) {
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const v = speed * (0.2 + random() * 0.8);
      state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + random() * 0.8, size: 2 + random() * 2.5, color });
    }
  }

  function updateEffects(dt) {
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 1.5;
      p.vy *= 1 - dt * 1.5;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floaters) {
      f.y -= 40 * dt;
      f.life -= dt;
    }
    state.floaters = state.floaters.filter((f) => f.life > 0);
    state.shake = Math.max(0, state.shake - dt * 40);
    for (const r of state.rings) r.life -= dt;
    state.rings = state.rings.filter((r) => r.life > 0);
    if (state.flash && (state.flash.life -= dt) <= 0) state.flash = null;
    state.hudPulse = Math.max(0, state.hudPulse - dt * 4);
    state.bannerTime = Math.max(0, state.bannerTime - dt);
    // Cards queue so a wave alert never covers a mission log entry; the milestone banner pre-empts both.
    const card = state.cards[0];
    if (card && state.bannerTime === 0) {
      card.life -= dt;
      if (card.life <= 0) state.cards.shift();
    }
  }

  function render() {
    drawScene(ctx, state, elapsed);
    switch (state.phase) {
      case "title":
        drawOverlay(
          ctx,
          "VOYAGER: ONE LIGHT-DAY",
          [
            "Voyager 1 is about to be 1 light-day from Earth.",
            "Collect golden records. Dodge aliens, asteroids, comets,",
            "black holes and pulsar beams. Skim a black hole's gold ring",
            "for a gravity assist. Grab S (shield) and M (magnet).",
            "",
            "MOVE: ← → ↑ ↓ / W A S D / drag    P: pause    M: mute",
            "",
            "Press ENTER or tap to launch    L: leaderboard",
          ],
          "#ffcc4d",
          elapsed,
          true,
        );
        break;
      case "paused":
        drawOverlay(ctx, "PAUSED", ["Press P or ENTER to resume"], "#9fd8ff", elapsed);
        break;
      case "gameover":
        drawOverlay(
          ctx,
          "SIGNAL LOST",
          [
            state.lastHit,
            "",
            `Golden records collected: ${state.world.score}`,
            `Best: ${state.highScore}`,
            `Reached ${state.distanceHours.toFixed(3)} light-hours from Earth`,
            "",
            "Press ENTER or tap to fly again    L: leaderboard",
          ],
          "#ff5c5c",
          elapsed,
        );
        break;
      default:
        break;
    }
  }

  function frame() {
    const t = now();
    let dt = (t - lastTime) / 1000;
    lastTime = t;
    if (dt > 0.25) dt = 0.25;
    elapsed += dt;

    if (state.phase === "playing" && state.hitstop > 0) {
      state.hitstop -= dt;
    } else if (state.phase === "playing") {
      accumulator += dt;
      while (accumulator >= FIXED_DT && state.phase === "playing") {
        simulate(FIXED_DT);
        accumulator -= FIXED_DT;
      }
    } else {
      accumulator = 0;
      if (state.phase === "gameover") audio.stopMusic?.();
      if (state.phase !== "paused") {
        state.scroll += 60 * dt;
        updateEffects(dt);
      }
    }
    render();
    requestFrame(frame);
  }

  function start() {
    canvas.width = WORLD.width;
    canvas.height = WORLD.height;
    input.onAction(handleAction);
    input.onPause?.(handlePause);
    input.onMute?.(() => audio.toggleMute?.());
    input.onLeaderboard?.(handleLeaderboard);
    requestFrame(frame);
  }

  return { start, state, handleAction, handlePause, handleLeaderboard, simulate, frame };
}

function readHighScore(storage) {
  try {
    return Number(storage?.getItem(HIGH_SCORE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeHighScore(storage, value) {
  try {
    storage?.setItem(HIGH_SCORE_KEY, String(value));
  } catch {
    // Private mode or quota: the high score is cosmetic, so ignore.
  }
}
