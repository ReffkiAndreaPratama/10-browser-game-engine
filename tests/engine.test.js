"use strict";
/* Node test suite for the engine core + Neon Drift simulation.
 * Run: node --test tests/   (or: npm test) */

const test = require("node:test");
const assert = require("node:assert/strict");
const { Vec, clamp, lerp, wrapAngle, makeRng, circlesCollide, Particles } = require("../engine/core.js");
const { Engine } = require("../engine/engine.js");
const { NeonDrift, WORLD } = require("../game/asteroids.js");

const IDLE = { left: false, right: false, thrust: false, fire: false };

function run(game, seconds, input = IDLE) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) game.update(1 / 60, input);
}

/* ---------------- core math ---------------- */

test("vector ops", () => {
  assert.deepEqual(Vec.add({ x: 1, y: 2 }, { x: 3, y: 4 }), { x: 4, y: 6 });
  assert.equal(Vec.len({ x: 3, y: 4 }), 5);
  assert.deepEqual(Vec.norm({ x: 0, y: 5 }), { x: 0, y: 1 });
  assert.equal(Vec.dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  const rotated = Vec.rot({ x: 1, y: 0 }, Math.PI / 2);
  assert.ok(Math.abs(rotated.x) < 1e-9 && Math.abs(rotated.y - 1) < 1e-9);
});

test("clamp/lerp/wrapAngle", () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(lerp(0, 10, 0.25), 2.5);
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-Math.PI * 3) + Math.PI) < 1e-9);
});

test("rng is deterministic and bounded", () => {
  const a = makeRng(42), b = makeRng(42);
  const seqA = Array.from({ length: 20 }, () => a.next());
  const seqB = Array.from({ length: 20 }, () => b.next());
  assert.deepEqual(seqA, seqB);
  const c = makeRng(7);
  for (let i = 0; i < 500; i++) {
    const v = c.range(2, 5);
    assert.ok(v >= 2 && v < 5);
    const k = c.int(1, 6);
    assert.ok(k >= 1 && k <= 6);
  }
});

test("circle collision", () => {
  assert.ok(circlesCollide({ pos: { x: 0, y: 0 }, r: 10 }, { pos: { x: 15, y: 0 }, r: 10 }));
  assert.ok(!circlesCollide({ pos: { x: 0, y: 0 }, r: 10 }, { pos: { x: 25, y: 0 }, r: 10 }));
});

/* ---------------- particles ---------------- */

test("particles spawn, age and die", () => {
  const p = new Particles(64);
  p.spawn({ x: 0, y: 0, vx: 100, life: 0.5 });
  assert.equal(p.aliveCount(), 1);
  p.update(0.25);
  assert.equal(p.aliveCount(), 1);
  p.update(0.3);
  assert.equal(p.aliveCount(), 0);
});

test("particle burst respects capacity", () => {
  const p = new Particles(10);
  const rng = makeRng(1);
  p.burst({ x: 0, y: 0 }, { count: 500, rng: () => rng.next() });
  assert.equal(p.aliveCount(), 10);
});

/* ---------------- engine loop ---------------- */

test("engine advances in fixed steps", () => {
  let steps = 0;
  const e = new Engine({ step: () => { steps++; }, fixedDt: 1 / 60, maxSteps: 5 });
  assert.equal(e.advance(1 / 60), 1);
  assert.equal(e.advance(0), 0);
  assert.equal(e.advance(3 / 60), 3);
  assert.equal(steps, 4);
});

test("engine caps catch-up work", () => {
  let steps = 0;
  const e = new Engine({ step: () => { steps++; }, fixedDt: 1 / 60, maxSteps: 5 });
  const ran = e.advance(10); // huge frame: must not spiral
  assert.equal(ran, 5);
  assert.equal(steps, 5);
});

/* ---------------- Neon Drift sim ---------------- */

test("wave spawns away from the ship", () => {
  const g = new NeonDrift(5);
  run(g, 2);
  assert.equal(g.wave, 1);
  assert.ok(g.asteroids.length >= 4);
  for (const a of g.asteroids) {
    assert.ok(Vec.dist(a.pos, g.ship.pos) > 150, "asteroid spawned too close");
  }
});

test("thrust accelerates the ship, rotation turns it", () => {
  const g = new NeonDrift(9);
  const startAngle = g.ship.angle;
  g.update(1 / 60, { ...IDLE, right: true });
  assert.ok(g.ship.angle > startAngle);
  const record = { ...g.ship.pos };
  run(g, 1, { ...IDLE, thrust: true });
  assert.notDeepEqual(g.ship.pos, record);
  assert.ok(Vec.len(g.ship.vel) > 10, "ship should be moving under thrust");
});

test("fire spawns a bullet on cooldown", () => {
  const g = new NeonDrift(11);
  g.update(1 / 60, { ...IDLE, fire: true });
  assert.equal(g.bullets.length, 1);
  g.update(1 / 60, { ...IDLE, fire: true });
  assert.equal(g.bullets.length, 1, "cooldown blocks immediate refire");
});

test("bullet destroys asteroid and it splits", () => {
  const g = new NeonDrift(13);
  run(g, 1.5); // let wave 1 spawn
  g.drainEvents();
  const target = g.asteroids.find((a) => a.size === 3);
  assert.ok(target, "expected a size-3 asteroid");
  // Park a bullet on top of it with velocity toward its centre next step.
  g.bullets.push({ pos: { ...target.pos }, vel: { x: 0, y: 0 }, r: 3, life: 1 });
  const countBefore = g.asteroids.length;
  g.update(1 / 60, IDLE);
  const types = g.drainEvents().map((e) => e.type);
  assert.ok(types.includes("explode"), "explosion event expected");
  assert.equal(g.score, 20);
  // -1 destroyed, +2 children
  assert.equal(g.asteroids.length, countBefore + 1);
  assert.ok(g.asteroids.some((a) => a.size === 2));
});

test("ship collision costs a life and grants invulnerability", () => {
  const g = new NeonDrift(17);
  run(g, 1.5);
  g.ship.invulnerable = 0;
  const rock = { pos: { ...g.ship.pos }, vel: { x: 0, y: 0 }, r: 46, size: 3, angle: 0, spin: 0, verts: [1, 1, 1, 1, 1, 1, 1, 1] };
  g.asteroids.push(rock);
  const events = g.update(1 / 60, IDLE), drained = g.drainEvents();
  assert.equal(g.lives, 2);
  assert.ok(drained.some((e) => e.type === "shipHit"));
  assert.ok(g.ship.invulnerable > 0);
});

test("three hits end the game", () => {
  const g = new NeonDrift(19);
  run(g, 1.5);
  for (let hit = 0; hit < 3; hit++) {
    g.ship.invulnerable = 0;
    g.ship.pos = { x: WORLD.w / 2, y: WORLD.h / 2 };
    g.asteroids.push({ pos: { ...g.ship.pos }, vel: { x: 0, y: 0 }, r: 40, size: 3, angle: 0, spin: 0, verts: [1, 1, 1, 1, 1, 1, 1, 1] });
    g.update(1 / 60, IDLE);
  }
  assert.equal(g.lives, 0);
  assert.ok(g.gameOver);
});

test("full-wave clear advances to wave 2; sim is deterministic", () => {
  const play = (seed) => {
    const g = new NeonDrift(seed);
    run(g, 1.5);
    // Orbit-fire bot: aim roughly at the nearest asteroid each tick.
    for (let t = 0; t < 60 * 120 && !g.gameOver; t++) {
      let best = null, bestD = Infinity;
      for (const a of g.asteroids) {
        const d = Vec.dist(a.pos, g.ship.pos);
        if (d < bestD) { bestD = d; best = a; }
      }
      if (!best) {
        g.update(1 / 60, IDLE); // breathing room between waves
        if (g.wave >= 2) break;
        continue;
      }
      const want = Math.atan2(best.pos.y - g.ship.pos.y, best.pos.x - g.ship.pos.x);
      const diff = wrapAngle(want - g.ship.angle);
      const input = { left: diff < -0.05, right: diff > 0.05, thrust: false, fire: Math.abs(diff) < 0.08 };
      g.ship.invulnerable = 9999; // bot aims, doesn't dodge — isolate shooting
      g.update(1 / 60, input);
      if (g.wave >= 2) break;
    }
    return g;
  };
  const a = play(23);
  const b = play(23);
  assert.ok(a.wave >= 2, `bot should clear wave 1 (reached wave ${a.wave}, score ${a.score})`);
  assert.equal(a.score, b.score);
  assert.equal(a.wave, b.wave);
});
