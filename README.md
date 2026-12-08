# Neon Drift — Browser Game Engine

A tiny, dependency-free 2D game engine for the browser (Canvas 2D), plus a
complete demo game — **Neon Drift**, an Asteroids-style arena shooter — built
on top of it. The engine splits cleanly into a pure simulation core (testable
in Node) and a thin browser shell (input, rendering, sound).

## Play it

```sh
cd 10-browser-game-engine
npm run serve        # python -m http.server 8040
# open http://127.0.0.1:8040/web/
```

Controls: **←/→ or A/D** rotate, **↑/W** thrust, **Space** fire, **P** pause,
**R** restart. Clear waves of asteroids — big rocks split into smaller, faster
ones. Three hits and it's over.

## Engine layout

```
engine/core.js       Vec math, clamp/lerp, mulberry32 seeded RNG,
                     circle collision, fixed-pool Particles
engine/engine.js     fixed-timestep Engine (accumulator, catch-up cap)
                     + Input (keyboard/mouse, edge-triggered presses)
game/asteroids.js    Neon Drift simulation — DOM-free:
                     ship physics, bullets, asteroid splitting, waves,
                     scoring, lives, event stream for effects/sound
web/main.js          browser glue: Canvas rendering, starfield, screen
                     shake, WebAudio blips, HUD
web/index.html       page shell (serve from the project root)
tests/engine.test.js 15 Node tests over the whole stack
```

### Design rules

- **Fixed timestep, capped catch-up.** `Engine.advance(frameDt)` fires the
  update in exact `1/60` slices, at most 5 per frame, then drops leftover
  debt. Physics is identical at 60 Hz and 240 Hz, and a hiccup can't spiral
  into a death loop. Tests drive `advance()` with synthetic timestamps.
- **Simulation emits events; the shell reacts.** The game pushes
  `shoot`/`explode`/`shipHit`/`wave`/`gameOver` events with positions; the
  browser layer turns them into particles, screen shake and sound. Effects
  never leak into the sim.
- **Deterministic RNG everywhere it matters.** A mulberry32 seeded RNG drives
  spawns and splits, so a seed reproduces a run exactly — the test suite
  plays whole games with a homing bot and asserts score/wave equality
  between identical seeds.
- **Zero allocations in the hot loop** where it counts: particles live in a
  preallocated ring pool; vectors are plain `{x, y}` objects.

## Tests

```sh
npm test          # node --test tests/
```

15 tests: vector math, RNG determinism/bounds, collision, particle
spawn/age/capacity, fixed-step accumulation and the catch-up cap, wave spawn
safety radius, thrust/rotation physics, fire cooldown, asteroid splitting
with score, ship damage + invulnerability window, three-hit game over, and a
full bot-played wave clear that must be bit-identical across two runs.

```
ℹ tests 15 · pass 15 · fail 0
```

## Screenshot

Serve the project (`npm run serve`) and open `/web/` — the starfield, neon
ship and particle bursts are all procedural Canvas 2D; there are no assets.

## Extending

The sim/shell split is the extension point: swap `web/main.js`'s renderer for
WebGL (the state it draws — ship, bullets, asteroids, particles — is already
plain data), or write a new `game/*.js` sim against the same
`update(dt, input)` + `drainEvents()` contract and reuse the engine loop.
