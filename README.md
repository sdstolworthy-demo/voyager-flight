# Voyager: One Light-Day

Overhead space scroller for Voyager 1 reaching 1 light-day from Earth (Nov 2026).
Hosted on Amplify. No runtime dependencies.

## Play

- Move: arrows or `W` `A` `S` `D` (touch: drag)
- Start / resume: `Enter` or tap. Pause: `P` or `Esc`

Score = golden records collected. Three lives, 2 s shield after a hit.
Dodge asteroids, little green aliens, comets (warned by a `!`), black holes (they pull) and pulsars (beams blink on and off).
At 24.000 light-hours a banner fires and a shower of records drops.

- **Power-ups:** `S` shield absorbs one hit (15 s). `M` magnet pulls in records (8 s).
- **Gravity assist:** stay inside a black hole's gold ring for 0.25 s and get out. You get a speed boost and 3 records.
- **Waves:** asteroid field (with one safe lane), alien squadron, pulsar gate. Random spawns pause while a wave runs.
- **Mission log:** real Voyager 1 moments on a fast clock. Jupiter, Saturn, Pale Blue Dot (ring of records), heliopause (violet sky), power fading, Oort cloud (more comets), Gliese 445.

## Leaderboard (Harbor backend)

- Game over asks for a pilot name (or Skip). Every run is saved with the hazard that took the last life.
- `L` or the ★ Leaderboard button shows the top 10 named runs and the % of deaths per hazard.
- Schema: `migrations/20261126030044_leaderboard_and_death_stats.sql`. Anonymous clients may only INSERT into `runs` (checked name, cause and score); reads go through `leaderboard()`.
- The build reads `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` (see `vite.config.js`). Without them the board shows "offline".
- Remove a bad name: `aws amplifygen3 db query --env production "delete from runs where pilot = 'BADNAME'"`

## Tuning (`game.config.json`)

Every gameplay number lives in `game.config.json`, baked in at build time.
Change it, bump `version` (shown bottom-right in game), commit, deploy. Roll back by redeploying the previous commit.

Bad changes that make a visible reason to roll back:

| Change | Effect |
| --- | --- |
| `probe.maxSpeed: 60` | Probe crawls, can't dodge |
| `spawn.asteroid: { "base": 0.12, "min": 0.08, "from": 0 }` | Asteroid storm |
| `pulsar.onFraction: 1`, `spawn.pulsar.from: 0` | Beams never switch off |
| `spawn.disc.from: 9999` | No records, score stuck at 0 |
| `lives: 1`, `invulnSeconds: 0` | One touch and it's over |

## Develop

```bash
npm install
npm run dev
npm test
npm run build    # -> dist/
```

## Deploy

```bash
aws amplifygen3 deploy                    # preview env
aws amplifygen3 deploy --env production
```

## Layout

| File | Job |
| --- | --- |
| `src/world.js` | Pure rules: probe, spawns, hazards, milestone |
| `src/game.js` | State machine and fixed-step loop (deps injected) |
| `src/render.js` | Canvas drawing |
| `src/input.js` | Keyboard and drag steering |
| `src/audio.js` | WebAudio chimes |
| `amplify.jsonc` | Amplify Gen 3 build config |
