# Voyager: One Light-Day

Overhead space scroller for Voyager 1 reaching 1 light-day from Earth (Nov 2026).
Hosted on AWS Amplify Gen 3. No runtime dependencies.

## Play

- Move: arrows or `W` `A` `S` `D` (touch: drag)
- Start / resume: `Enter` or tap. Pause: `P` or `Esc`

Score = golden records collected. Three lives, 2 s shield after a hit.
Dodge asteroids, little green aliens, comets (warned by a `!`), black holes (they pull) and pulsars (beams blink on and off).
At 24.000 light-hours a banner fires and a shower of records drops.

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
