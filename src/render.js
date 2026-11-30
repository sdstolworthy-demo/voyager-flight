import { SOURCE_LABELS, meteorLabel } from "./meteor-names.js";
import { createRng } from "./rng.js";
import { BLACK_HOLE, CONFIG_VERSION, LIGHT_DAY_HOURS, POWERUP, PROBE, PULSAR, SLINGSHOT, START_DISTANCE_HOURS, WORLD, pulsarBeamOn } from "./world.js";

const GOLD = "#ffcc4d";
const AWS_ORANGE = "#ff9900";
const TAU = Math.PI * 2;

export function createStars(count, random = Math.random) {
  const layers = [0.15, 0.35, 0.7];
  return Array.from({ length: count }, (_, i) => ({
    x: random() * WORLD.width,
    y: random() * WORLD.height,
    depth: layers[i % layers.length],
    size: 0.6 + random() * 1.4,
    twinkle: random() * TAU,
  }));
}

export function drawScene(ctx, state, t) {
  const { world } = state;
  ctx.save();
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  drawBackground(ctx, state, t);
  for (const e of world.entities) if (e.kind === "planet") drawPlanet(ctx, e, t);
  for (const e of world.entities) if (e.kind === "blackhole") drawBlackHole(ctx, e, t);
  for (const e of world.entities) if (e.kind === "pulsar") drawPulsar(ctx, e, world.time, t);
  for (const e of world.entities) {
    if (e.kind === "disc") drawDisc(ctx, e, t);
    else if (e.kind === "asteroid") {
      drawAsteroid(ctx, e);
      drawMeteorName(ctx, e, meteorLabel(e, state.meteorNames?.names));
    }
    else if (e.kind === "alien") drawAlien(ctx, e, t);
    else if (e.kind === "comet") drawComet(ctx, e, t);
    else if (e.kind === "powerup") drawPowerup(ctx, e, t);
  }
  drawParticles(ctx, state.particles);
  const blink = world.probe.invuln > 0 && Math.floor(t * 12) % 2 === 0;
  const moving = Math.hypot(world.probe.vx, world.probe.vy) > 40;
  if (state.phase !== "title" && !world.over) {
    drawProbeAuras(ctx, world.probe, t);
    if (!blink) drawProbe(ctx, world.probe.x, world.probe.y, 1, t, state.phase === "playing" && moving);
  }
  drawRingsFx(ctx, state.rings ?? []);
  drawFloaters(ctx, state.floaters);
  ctx.restore();
  drawVignette(ctx);
  drawFlash(ctx, state.flash);
  if (state.phase !== "title") drawHud(ctx, state);
  if (state.bannerTime > 0) drawMilestoneBanner(ctx, state.bannerTime);
  else if (state.cards?.length) drawCard(ctx, state.cards[0]);
  drawVersion(ctx, state.meteorNames?.source);
}

function drawMeteorName(ctx, e, name) {
  if (!name) return;
  ctx.save();
  ctx.font = "11px 'Courier New', monospace";
  ctx.textAlign = "center";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(5,6,15,0.85)";
  ctx.strokeText(name, e.x, e.y + e.r + 14);
  ctx.fillStyle = "rgba(220,210,190,0.9)";
  ctx.fillText(name, e.x, e.y + e.r + 14);
  ctx.restore();
}

// Bottom-right tag so viewers can see which config is live before and after a rollback.
function drawVersion(ctx, namesSource) {
  ctx.save();
  ctx.font = "11px 'Courier New', monospace";
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(154,163,199,0.7)";
  // Shows where the meteor names came from, so the fallback gag is visible on stream.
  const names = namesSource ? ` · names: ${SOURCE_LABELS[namesSource] ?? namesSource}` : "";
  ctx.fillText(`config ${CONFIG_VERSION}${names}`, WORLD.width - 10, WORLD.height - 10);
  ctx.restore();
}

function drawBackground(ctx, state, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD.height);
  // Past the heliopause the sky shifts to a deeper interstellar violet.
  sky.addColorStop(0, state.world.interstellar ? "#0a0418" : "#03040c");
  sky.addColorStop(1, state.world.interstellar ? "#1a0b33" : "#0a0d24");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);

  // A faint nebula band drifting slower than everything else.
  const nebulaY = ((state.scroll * 0.05) % (WORLD.height * 2)) - WORLD.height * 0.5;
  const nebula = ctx.createRadialGradient(WORLD.width * 0.7, nebulaY, 10, WORLD.width * 0.7, nebulaY, 420);
  nebula.addColorStop(0, "rgba(120,60,200,0.18)");
  nebula.addColorStop(1, "rgba(120,60,200,0)");
  ctx.fillStyle = nebula;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);

  for (const s of state.stars) {
    const y = (s.y + state.scroll * s.depth) % WORLD.height;
    const alpha = 0.45 + 0.4 * Math.sin(t * 2 + s.twinkle) * s.depth + s.depth * 0.3;
    ctx.fillStyle = `rgba(220,228,255,${Math.min(1, alpha)})`;
    // Near stars stretch into warp streaks as the scroll speeds up.
    const streak = s.depth > 0.5 ? (state.speed ?? 0) * 0.06 : 0;
    ctx.fillRect(s.x, y - streak, s.size * (0.6 + s.depth), s.size * (0.6 + s.depth) * (1 + s.depth * 1.5) + streak);
  }
}

/** Voyager seen from above: dish facing back toward Earth, booms out to the sides. */
export function drawProbe(ctx, x, y, scale, t, thrusting = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineCap = "round";

  if (thrusting) {
    const flicker = 0.7 + 0.3 * Math.sin(t * 40);
    const glow = ctx.createRadialGradient(0, 18, 1, 0, 18, 16 * flicker);
    glow.addColorStop(0, "rgba(140,200,255,0.8)");
    glow.addColorStop(1, "rgba(140,200,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 18, 16 * flicker, 0, TAU);
    ctx.fill();
  }

  // Magnetometer boom (long, thin) and RTG + science booms.
  ctx.strokeStyle = "#9aa3c7";
  ctx.lineWidth = 1.2;
  line(ctx, 4, -4, 40, -26);
  ctx.lineWidth = 2;
  line(ctx, -6, 2, -26, 8);
  line(ctx, 6, 2, 24, 10);
  ctx.fillStyle = "#5b6280";
  for (let i = 0; i < 3; i++) ctx.fillRect(-14 - i * 5, 3 + i * 1.6, 4, 5);
  ctx.fillStyle = "#c9cfe8";
  ctx.fillRect(21, 6, 8, 7);
  ctx.fillStyle = AWS_ORANGE;
  ctx.fillRect(23, 8, 4, 3);

  // Bus (decagon) peeking out behind the dish.
  ctx.fillStyle = "#3a3f5c";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    ctx.lineTo(Math.cos(a) * 9, -6 + Math.sin(a) * 6);
  }
  ctx.fill();

  // High-gain antenna.
  const dish = ctx.createRadialGradient(-3, -3, 1, 0, 0, PROBE.radius);
  dish.addColorStop(0, "#ffffff");
  dish.addColorStop(0.7, "#d8dcf0");
  dish.addColorStop(1, "#8a91b3");
  ctx.fillStyle = dish;
  ctx.beginPath();
  ctx.arc(0, 0, PROBE.radius, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#6c7395";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, PROBE.radius * 0.55, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = "#4a5072";
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, TAU);
  ctx.fill();

  // The golden record mounted on the bus.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(-6, -9, 2.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawDisc(ctx, e, t) {
  const bob = Math.sin(t * 3 + e.spin) * 2;
  ctx.save();
  ctx.translate(e.x, e.y + bob);
  const halo = ctx.createRadialGradient(0, 0, e.r * 0.6, 0, 0, e.r * 2.2);
  halo.addColorStop(0, "rgba(255,204,77,0.35)");
  halo.addColorStop(1, "rgba(255,204,77,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, e.r * 2.2, 0, TAU);
  ctx.fill();

  const face = ctx.createRadialGradient(-4, -4, 1, 0, 0, e.r);
  face.addColorStop(0, "#fff3c4");
  face.addColorStop(0.5, GOLD);
  face.addColorStop(1, "#b8860b");
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(0, 0, e.r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(120,80,0,0.45)";
  ctx.lineWidth = 0.7;
  for (const k of [0.85, 0.7, 0.55]) {
    ctx.beginPath();
    ctx.arc(0, 0, e.r * k, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = "#8a6200";
  ctx.beginPath();
  ctx.arc(0, 0, e.r * 0.25, 0, TAU);
  ctx.fill();
  // Rotating glint.
  const a = t * 2.5 + e.spin;
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, e.r * 0.72, a, a + 0.7);
  ctx.stroke();
  ctx.restore();
}

const asteroidShapes = new Map();
function asteroidShape(seed) {
  if (!asteroidShapes.has(seed)) {
    const rng = createRng(seed);
    const points = Array.from({ length: 11 }, (_, i) => ({ a: (i / 11) * TAU, k: 0.72 + rng() * 0.32 }));
    const craters = Array.from({ length: 3 }, () => ({ x: rng() - 0.5, y: rng() - 0.5, r: 0.12 + rng() * 0.12 }));
    asteroidShapes.set(seed, { points, craters });
    if (asteroidShapes.size > 200) asteroidShapes.delete(asteroidShapes.keys().next().value);
  }
  return asteroidShapes.get(seed);
}

function drawAsteroid(ctx, e) {
  const { points, craters } = asteroidShape(e.shapeSeed);
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.angle);
  const rock = ctx.createRadialGradient(-e.r * 0.3, -e.r * 0.3, 2, 0, 0, e.r);
  rock.addColorStop(0, "#9b8f84");
  rock.addColorStop(1, "#4a423c");
  ctx.fillStyle = rock;
  ctx.beginPath();
  for (const p of points) ctx.lineTo(Math.cos(p.a) * e.r * p.k, Math.sin(p.a) * e.r * p.k);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#2c2723";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "rgba(30,25,20,0.45)";
  for (const c of craters) {
    ctx.beginPath();
    ctx.arc(c.x * e.r, c.y * e.r, c.r * e.r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawAlien(ctx, e, t) {
  const bob = Math.sin(t * 6 + e.phase) * 2;
  ctx.save();
  ctx.translate(e.x, e.y + bob);
  // Saucer rim.
  ctx.fillStyle = "#7d86a8";
  ctx.beginPath();
  ctx.ellipse(0, 8, e.r * 1.25, e.r * 0.45, 0, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const on = Math.floor(t * 6 + i) % 5 === 0;
    ctx.fillStyle = on ? "#fffa8a" : "#3d4466";
    ctx.beginPath();
    ctx.arc(-e.r + (i * e.r) / 2, 9, 2, 0, TAU);
    ctx.fill();
  }
  // Antennae.
  ctx.strokeStyle = "#5fe36a";
  ctx.lineWidth = 2;
  const sway = Math.sin(t * 5 + e.phase) * 3;
  line(ctx, -5, -10, -9 + sway, -20);
  line(ctx, 5, -10, 9 + sway, -20);
  ctx.fillStyle = "#b6ff8a";
  ctx.beginPath();
  ctx.arc(-9 + sway, -20, 3, 0, TAU);
  ctx.arc(9 + sway, -20, 3, 0, TAU);
  ctx.fill();
  // Head.
  const skin = ctx.createRadialGradient(-4, -6, 2, 0, -2, e.r);
  skin.addColorStop(0, "#9dff8f");
  skin.addColorStop(1, "#2fae3f");
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(0, -2, e.r * 0.8, e.r * 0.75, 0, 0, TAU);
  ctx.fill();
  // Big eyes, with a blink every few seconds.
  const blinking = (t + e.phase) % 3.5 < 0.12;
  ctx.fillStyle = "#0b0d16";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 5.5, -3, 4, blinking ? 0.8 : 5.5, side * 0.35, 0, TAU);
    ctx.fill();
  }
  if (!blinking) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(-7, -6, 1.6, 1.6);
    ctx.fillRect(4, -6, 1.6, 1.6);
  }
  ctx.strokeStyle = "#165c20";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 4, 3, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawComet(ctx, e, t) {
  if (e.warn > 0) {
    // Telegraph where it will enter so the hit feels fair.
    const x = Math.max(16, Math.min(WORLD.width - 16, e.x));
    const pulse = 0.5 + 0.5 * Math.sin(t * 20);
    ctx.save();
    ctx.fillStyle = `rgba(120,220,255,${0.4 + 0.6 * pulse})`;
    ctx.beginPath();
    ctx.moveTo(x, 34);
    ctx.lineTo(x - 11, 14);
    ctx.lineTo(x + 11, 14);
    ctx.closePath();
    ctx.fill();
    ctx.font = "bold 14px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillText("!", x, 12);
    ctx.restore();
    return;
  }
  const speed = Math.hypot(e.vx, e.vy) || 1;
  const ux = -e.vx / speed;
  const uy = -e.vy / speed;
  ctx.save();
  const tail = ctx.createLinearGradient(e.x, e.y, e.x + ux * 140, e.y + uy * 140);
  tail.addColorStop(0, "rgba(160,230,255,0.85)");
  tail.addColorStop(1, "rgba(160,230,255,0)");
  ctx.strokeStyle = tail;
  ctx.lineWidth = e.r * 1.6;
  ctx.lineCap = "round";
  line(ctx, e.x, e.y, e.x + ux * 140, e.y + uy * 140);
  const head = ctx.createRadialGradient(e.x, e.y, 1, e.x, e.y, e.r * 1.4);
  head.addColorStop(0, "#ffffff");
  head.addColorStop(1, "rgba(150,220,255,0)");
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(e.x, e.y, e.r * 1.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawBlackHole(ctx, e, t) {
  ctx.save();
  ctx.translate(e.x, e.y);
  // Pull zone, so players learn the radius.
  ctx.strokeStyle = "rgba(180,120,255,0.12)";
  ctx.setLineDash([6, 10]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  ctx.arc(0, 0, BLACK_HOLE.pullRadius, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // Gold ring marks the slingshot band until this hole has been used.
  if (!e.slung) {
    ctx.strokeStyle = `rgba(255,204,77,${0.18 + 0.12 * Math.sin(t * 4)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, SLINGSHOT.band, 0, TAU);
    ctx.stroke();
  }

  const lens = ctx.createRadialGradient(0, 0, e.r, 0, 0, e.r * 4);
  lens.addColorStop(0, "rgba(255,150,60,0.55)");
  lens.addColorStop(0.4, "rgba(200,80,180,0.18)");
  lens.addColorStop(1, "rgba(80,40,160,0)");
  ctx.fillStyle = lens;
  ctx.beginPath();
  ctx.arc(0, 0, e.r * 4, 0, TAU);
  ctx.fill();

  // Accretion disk: tilted, spinning arcs.
  ctx.rotate(-0.35);
  for (let i = 0; i < 6; i++) {
    const a = t * (2.2 - i * 0.2) + i;
    ctx.strokeStyle = `rgba(255,${170 - i * 18},${60 + i * 10},${0.75 - i * 0.1})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, e.r * (1.5 + i * 0.32), e.r * (0.55 + i * 0.12), 0, a, a + 2.4);
    ctx.stroke();
  }
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(0, 0, e.r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,200,120,0.9)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawPulsar(ctx, e, worldTime, t) {
  const on = pulsarBeamOn(e, worldTime);
  const ex = Math.cos(e.angle) * PULSAR.beamLength;
  const ey = Math.sin(e.angle) * PULSAR.beamLength;
  ctx.save();
  if (on) {
    for (const sign of [1, -1]) {
      const beam = ctx.createLinearGradient(e.x, e.y, e.x + sign * ex, e.y + sign * ey);
      beam.addColorStop(0, "rgba(200,240,255,0.95)");
      beam.addColorStop(1, "rgba(120,180,255,0)");
      ctx.strokeStyle = beam;
      ctx.lineWidth = PULSAR.beamWidth * 2;
      ctx.lineCap = "round";
      line(ctx, e.x, e.y, e.x + sign * ex, e.y + sign * ey);
      ctx.lineWidth = PULSAR.beamWidth * 5;
      ctx.globalAlpha = 0.15;
      line(ctx, e.x, e.y, e.x + sign * ex, e.y + sign * ey);
      ctx.globalAlpha = 1;
    }
  } else {
    ctx.strokeStyle = "rgba(160,200,255,0.25)";
    ctx.setLineDash([4, 8]);
    ctx.lineWidth = 1.5;
    line(ctx, e.x - ex, e.y - ey, e.x + ex, e.y + ey);
    ctx.setLineDash([]);
  }
  const pulse = 1 + 0.25 * Math.sin(t * 18);
  const core = ctx.createRadialGradient(e.x, e.y, 1, e.x, e.y, e.r * 2.2 * pulse);
  core.addColorStop(0, "#ffffff");
  core.addColorStop(0.35, "#9fd8ff");
  core.addColorStop(1, "rgba(80,140,255,0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(e.x, e.y, e.r * 2.2 * pulse, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawPlanet(ctx, e, t) {
  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.planet === "jupiter") {
    ctx.beginPath();
    ctx.arc(0, 0, e.r, 0, TAU);
    ctx.clip();
    const bands = ["#d9b38c", "#b5835a", "#e8d2b0", "#a86f48", "#e0c39a", "#c08a5e", "#ead9bd"];
    const h = (e.r * 2) / bands.length;
    bands.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(-e.r, -e.r + i * h, e.r * 2, h + 1);
    });
    ctx.fillStyle = "#b5523a";
    ctx.beginPath();
    ctx.ellipse(e.r * 0.3, e.r * 0.35, e.r * 0.2, e.r * 0.11, 0, 0, TAU);
    ctx.fill();
    const shade = ctx.createRadialGradient(-e.r * 0.4, -e.r * 0.4, e.r * 0.2, 0, 0, e.r);
    shade.addColorStop(0, "rgba(255,255,255,0.12)");
    shade.addColorStop(1, "rgba(0,0,20,0.55)");
    ctx.fillStyle = shade;
    ctx.fillRect(-e.r, -e.r, e.r * 2, e.r * 2);
  } else if (e.planet === "saturn") {
    drawRings(ctx, e.r, Math.PI, TAU);
    const body = ctx.createRadialGradient(-e.r * 0.3, -e.r * 0.3, 4, 0, 0, e.r);
    body.addColorStop(0, "#f3e1b0");
    body.addColorStop(1, "#b89a5c");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, e.r, 0, TAU);
    ctx.fill();
    drawRings(ctx, e.r, 0, Math.PI);
  } else if (e.planet === "earth") {
    const pulse = 0.6 + 0.4 * Math.sin(t * 3);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 26);
    glow.addColorStop(0, `rgba(120,180,255,${0.7 * pulse})`);
    glow.addColorStop(1, "rgba(120,180,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#8fc4ff";
    ctx.beginPath();
    ctx.arc(0, 0, e.r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(200,220,255,0.8)";
    ctx.font = "11px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillText("you are here", 0, 22);
  } else {
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, e.r * 2.5);
    glow.addColorStop(0, "#fff4e0");
    glow.addColorStop(0.25, "rgba(255,170,110,0.8)");
    glow.addColorStop(1, "rgba(255,120,80,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, e.r * 2.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// Drawn in two halves (back, then front) so the planet sits inside its rings.
function drawRings(ctx, r, start, end) {
  ctx.strokeStyle = "rgba(220,200,150,0.75)";
  for (const [k, w] of [
    [1.6, 6],
    [1.9, 4],
    [2.15, 2],
  ]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * k, r * k * 0.28, 0, start, end);
    ctx.stroke();
  }
}

function drawPowerup(ctx, e, t) {
  const color = e.power === "shield" ? "120,220,255" : "255,90,140";
  const bob = Math.sin(t * 4 + e.id) * 3;
  ctx.save();
  ctx.translate(e.x, e.y + bob);
  ctx.rotate(t * 1.5);
  ctx.strokeStyle = `rgba(${color},0.9)`;
  ctx.fillStyle = `rgba(${color},0.18)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos((i / 6) * TAU) * e.r, Math.sin((i / 6) * TAU) * e.r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.rotate(-t * 1.5);
  ctx.fillStyle = `rgb(${color})`;
  ctx.font = "bold 15px 'Courier New', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(e.power === "shield" ? "S" : "M", 0, 1);
  ctx.restore();
}

function drawProbeAuras(ctx, probe, t) {
  ctx.save();
  if (probe.magnet > 0) {
    ctx.strokeStyle = `rgba(255,90,140,${0.15 + 0.1 * Math.sin(t * 8)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 9]);
    ctx.lineDashOffset = t * 40;
    ctx.beginPath();
    ctx.arc(probe.x, probe.y, POWERUP.magnetRadius * (0.5 + 0.5 * ((t * 1.2) % 1)), 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // The bubble flickers in its last 2 s as a warning.
  const fading = probe.shield < 2 && Math.floor(t * 8) % 2 === 0;
  if (probe.shield > 0 && !fading) {
    const bubble = ctx.createRadialGradient(probe.x, probe.y, 10, probe.x, probe.y, 30);
    bubble.addColorStop(0, "rgba(120,220,255,0)");
    bubble.addColorStop(0.8, "rgba(120,220,255,0.25)");
    bubble.addColorStop(1, "rgba(160,235,255,0.7)");
    ctx.fillStyle = bubble;
    ctx.beginPath();
    ctx.arc(probe.x, probe.y, 30, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// Announcements live in the gap between the two HUD corners, above where hazards enter play.
const STRIP = { width: 420, top: 6, height: 54 };

function drawCard(ctx, card) {
  const alpha = Math.max(0, Math.min(1, card.life * 2, (card.total - card.life) * 4));
  drawStrip(ctx, { ...card, alpha });
}

function drawStrip(ctx, { kicker, title, text, color, alpha }) {
  const cx = WORLD.width / 2;
  const maxText = STRIP.width - 20;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(5,6,15,0.55)";
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.fillRect(cx - STRIP.width / 2, STRIP.top, STRIP.width, STRIP.height);
  ctx.strokeRect(cx - STRIP.width / 2, STRIP.top, STRIP.width, STRIP.height);
  ctx.textAlign = "center";
  ctx.fillStyle = "#9aa3c7";
  ctx.font = "10px 'Courier New', monospace";
  ctx.fillText(kicker, cx, STRIP.top + 13);
  ctx.fillStyle = color;
  fitFont(ctx, title, "bold", 17, maxText);
  ctx.fillText(title, cx, STRIP.top + 32);
  if (text) {
    ctx.fillStyle = "#e8ecff";
    fitFont(ctx, text, "", 12, maxText);
    ctx.fillText(text, cx, STRIP.top + 48);
  }
  ctx.restore();
}

// Shrink the font until the line fits the strip.
function fitFont(ctx, text, weight, size, maxWidth) {
  for (let px = size; px >= 9; px--) {
    ctx.font = `${weight} ${px}px 'Courier New', monospace`.trim();
    if (!(ctx.measureText(text).width > maxWidth)) return;
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.fillStyle = `rgba(${p.color},${Math.min(1, p.life * 1.5)})`;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
}

function drawFloaters(ctx, floaters) {
  ctx.textAlign = "center";
  for (const f of floaters) {
    // Pop in oversized, then settle to normal size.
    const age = (f.total ?? f.life) - f.life;
    const scale = 1 + Math.max(0, 0.6 - age * 4);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(scale, scale);
    ctx.font = "bold 16px 'Courier New', monospace";
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(5,6,15,${Math.min(1, f.life * 2) * 0.8})`;
    ctx.strokeText(f.text, 0, 0);
    ctx.fillStyle = `rgba(255,204,77,${Math.min(1, f.life * 2)})`;
    ctx.fillText(f.text, 0, 0);
    ctx.restore();
  }
}

function drawRingsFx(ctx, rings) {
  for (const r of rings) {
    const k = 1 - r.life / r.total;
    ctx.strokeStyle = `rgba(${r.color},${(1 - k) * 0.9})`;
    ctx.lineWidth = 3 * (1 - k) + 1;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 8 + r.maxR * k, 0, TAU);
    ctx.stroke();
  }
}

function drawFlash(ctx, flash) {
  if (!flash) return;
  // Strength doubles as duration, so bigger flashes are both brighter and longer.
  ctx.fillStyle = `rgba(${flash.color},${Math.min(0.6, flash.life)})`;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
}

let vignette = null;
function drawVignette(ctx) {
  vignette ??= (() => {
    const g = ctx.createRadialGradient(WORLD.width / 2, WORLD.height / 2, WORLD.height * 0.45, WORLD.width / 2, WORLD.height / 2, WORLD.width * 0.65);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.55)");
    return g;
  })();
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
}

function drawHud(ctx, state) {
  const { world } = state;
  ctx.save();
  ctx.font = "bold 20px 'Courier New', monospace";
  ctx.textAlign = "left";
  ctx.fillStyle = GOLD;
  // Counter bumps on every pickup.
  const pulse = 1 + 0.35 * (state.hudPulse ?? 0);
  ctx.save();
  ctx.translate(26, 26);
  ctx.scale(pulse, pulse);
  drawMiniDisc(ctx, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(44, 33);
  ctx.scale(pulse, pulse);
  ctx.fillText(`× ${world.score}`, 0, 0);
  ctx.restore();
  ctx.font = "13px 'Courier New', monospace";
  ctx.fillStyle = "#9aa3c7";
  ctx.fillText(`BEST ${state.highScore}`, 18, 56);
  for (let i = 0; i < world.lives; i++) drawProbe(ctx, 30 + i * 30, 82, 0.6, 0);
  const timers = [
    ["SHIELD", world.probe.shield, POWERUP.shieldSeconds, "#78dcff"],
    ["MAGNET", world.probe.magnet, POWERUP.magnetSeconds, "#ff5a8c"],
  ].filter(([, left]) => left > 0);
  ctx.font = "11px 'Courier New', monospace";
  timers.forEach(([label, left, total, color], i) => {
    const y = 108 + i * 16;
    ctx.fillStyle = color;
    ctx.fillText(label, 18, y + 7);
    ctx.fillStyle = "#1c2140";
    ctx.fillRect(74, y, 80, 6);
    ctx.fillStyle = color;
    ctx.fillRect(74, y, 80 * (left / total), 6);
  });

  const hours = state.distanceHours;
  ctx.textAlign = "right";
  ctx.font = "bold 18px 'Courier New', monospace";
  ctx.fillStyle = world.milestoneReached ? GOLD : "#e8ecff";
  ctx.fillText(`${hours.toFixed(3)} light-hours`, WORLD.width - 18, 32);
  ctx.font = "12px 'Courier New', monospace";
  ctx.fillStyle = "#9aa3c7";
  ctx.fillText(`${(hours * 1.0792528488).toFixed(2)} billion km from Earth`, WORLD.width - 18, 50);

  // Progress toward 1 light-day.
  const barW = 220;
  const progress = Math.min(1, (hours - START_DISTANCE_HOURS) / (LIGHT_DAY_HOURS - START_DISTANCE_HOURS));
  ctx.fillStyle = "#1c2140";
  ctx.fillRect(WORLD.width - 18 - barW, 60, barW, 6);
  ctx.fillStyle = world.milestoneReached ? GOLD : AWS_ORANGE;
  ctx.fillRect(WORLD.width - 18 - barW, 60, barW * progress, 6);
  ctx.fillStyle = "#9aa3c7";
  ctx.fillText(world.milestoneReached ? "1 LIGHT-DAY ✓" : "→ 1 LIGHT-DAY", WORLD.width - 18, 82);
  ctx.restore();
}

function drawMiniDisc(ctx, x, y) {
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#8a6200";
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, TAU);
  ctx.fill();
}

function drawMilestoneBanner(ctx, timeLeft) {
  const alpha = Math.max(0, Math.min(1, timeLeft, (4.5 - timeLeft) * 3));
  drawStrip(ctx, {
    kicker: "★ MILESTONE ★  GOLDEN RECORD SHOWER!",
    title: "1 LIGHT-DAY FROM EARTH!",
    text: "Light takes 24 hours to reach Voyager 1 · 25.9 billion km",
    color: GOLD,
    alpha,
  });
}

export function drawOverlay(ctx, title, lines, color = GOLD, t = 0, showProbe = false) {
  ctx.save();
  ctx.fillStyle = "rgba(5,6,15,0.72)";
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.font = "bold 46px 'Courier New', monospace";
  ctx.fillText(title, WORLD.width / 2, 170);
  if (showProbe) drawProbe(ctx, WORLD.width / 2, 240 + Math.sin(t * 2) * 6, 2.2, t, true);
  ctx.fillStyle = "#cfd6ff";
  ctx.font = "17px 'Courier New', monospace";
  const top = showProbe ? 330 : 230;
  lines.forEach((text, i) => ctx.fillText(text, WORLD.width / 2, top + i * 26));
  ctx.restore();
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
