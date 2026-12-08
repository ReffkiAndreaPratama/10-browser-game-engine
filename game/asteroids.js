"use strict";
/* Neon Drift — the demo game, as a pure simulation.
 *
 * No DOM, no canvas: state in, events out. The browser layer (web/main.js)
 * renders the state and turns events into particles/sound. Because the sim
 * only depends on (dt, input, rng), the Node test suite can play entire
 * games headlessly and assert exact outcomes. */

const core = typeof module !== "undefined" && module.exports
  ? require("../engine/core.js")
  : window.EngineCore;
const { Vec, clamp, TAU, makeRng, circlesCollide } = core;

const WORLD = { w: 960, h: 600 };
const SHIP_RADIUS = 14;
const THRUST = 300;
const ROT_SPEED = 3.4;
const BULLET_SPEED = 560;
const BULLET_LIFE = 1.1;
const FIRE_COOLDOWN = 0.18;
const ASTEROID_RADII = { 3: 46, 2: 27, 1: 14 };
const ASTEROID_SCORES = { 3: 20, 2: 50, 1: 100 };

class NeonDrift {
  constructor(seed = 1234) {
    this.rng = makeRng(seed);
    this.reset();
  }

  reset() {
    this.ship = {
      pos: { x: WORLD.w / 2, y: WORLD.h / 2 },
      vel: { x: 0, y: 0 },
      angle: -Math.PI / 2,
      r: SHIP_RADIUS,
      invulnerable: 3,
      thrusting: false,
    };
    this.bullets = [];
    this.asteroids = [];
    this.fireTimer = 0;
    this.score = 0;
    this.lives = 3;
    this.wave = 0;
    this.gameOver = false;
    this.waveDelay = 0.8;
    this.events = [];
    this.time = 0;
  }

  spawnWave() {
    this.wave += 1;
    const count = 3 + this.wave;
    for (let i = 0; i < count; i++) {
      let pos;
      let tries = 0;
      do {
        pos = { x: this.rng.range(0, WORLD.w), y: this.rng.range(0, WORLD.h) };
        tries++;
      } while (Vec.dist(pos, this.ship.pos) < 190 && tries < 40);
      this.asteroids.push(this._makeAsteroid(pos, 3));
    }
    this.events.push({ type: "wave", wave: this.wave, pos: { x: WORLD.w / 2, y: 40 } });
  }

  _makeAsteroid(pos, size) {
    const ang = this.rng.range(0, TAU);
    const speed = this.rng.range(28, 78) * (size === 1 ? 1.5 : 1);
    const verts = [];
    const sides = this.rng.int(8, 12);
    for (let i = 0; i < sides; i++) verts.push(this.rng.range(0.72, 1.18));
    return {
      pos: { ...pos },
      vel: { x: Math.cos(ang) * speed, y: Math.sin(ang) * speed },
      r: ASTEROID_RADII[size],
      size,
      angle: this.rng.range(0, TAU),
      spin: this.rng.range(-1.1, 1.1),
      verts,
    };
  }

  update(dt, input) {
    if (this.gameOver) return;
    this.time += dt;
    const ship = this.ship;

    if (this.asteroids.length === 0) {
      this.waveDelay -= dt;
      if (this.waveDelay <= 0) this.spawnWave();
    }

    // Rotation + thrust
    if (input.left) ship.angle -= ROT_SPEED * dt;
    if (input.right) ship.angle += ROT_SPEED * dt;
    ship.thrusting = Boolean(input.thrust);
    if (ship.thrusting) {
      const f = Vec.fromAngle(ship.angle);
      ship.vel.x += f.x * THRUST * dt;
      ship.vel.y += f.y * THRUST * dt;
    }
    const drag = Math.exp(-0.55 * dt);
    ship.vel.x *= drag; ship.vel.y *= drag;
    ship.pos.x += ship.vel.x * dt;
    ship.pos.y += ship.vel.y * dt;
    this._wrap(ship.pos);
    if (ship.invulnerable > 0) ship.invulnerable -= dt;

    // Firing
    this.fireTimer -= dt;
    if (input.fire && this.fireTimer <= 0) {
      this.fireTimer = FIRE_COOLDOWN;
      const dir = Vec.fromAngle(ship.angle);
      const muzzle = { x: ship.pos.x + dir.x * (ship.r + 6), y: ship.pos.y + dir.y * (ship.r + 6) };
      this.bullets.push({
        pos: muzzle,
        vel: { x: dir.x * BULLET_SPEED + ship.vel.x * 0.5, y: dir.y * BULLET_SPEED + ship.vel.y * 0.5 },
        r: 3,
        life: BULLET_LIFE,
      });
      this.events.push({ type: "shoot", pos: { ...muzzle } });
    }

    // Bullets
    for (const b of this.bullets) {
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.life -= dt;
    }
    this.bullets = this.bullets.filter((b) => b.life > 0 && b.pos.x > -20 && b.pos.x < WORLD.w + 20 && b.pos.y > -20 && b.pos.y < WORLD.h + 20);

    // Asteroids drift
    for (const a of this.asteroids) {
      a.pos.x += a.vel.x * dt;
      a.pos.y += a.vel.y * dt;
      a.angle += a.spin * dt;
      this._wrap(a.pos);
    }

    this._collisions();
  }

  _wrap(pos) {
    if (pos.x < -30) pos.x = WORLD.w + 30;
    if (pos.x > WORLD.w + 30) pos.x = -30;
    if (pos.y < -30) pos.y = WORLD.h + 30;
    if (pos.y > WORLD.h + 30) pos.y = -30;
  }

  _collisions() {
    // Bullets vs asteroids
    const deadAsteroids = new Set();
    const deadBullets = new Set();
    for (let bi = 0; bi < this.bullets.length; bi++) {
      const b = this.bullets[bi];
      for (let ai = 0; ai < this.asteroids.length; ai++) {
        if (deadAsteroids.has(ai)) continue;
        const a = this.asteroids[ai];
        if (circlesCollide({ pos: b.pos, r: b.r }, a)) {
          deadBullets.add(bi);
          deadAsteroids.add(ai);
          this._destroyAsteroid(a);
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((_, i) => !deadBullets.has(i));
    if (deadAsteroids.size) {
      this.asteroids = this.asteroids.filter((_, i) => !deadAsteroids.has(i));
    }

    // Ship vs asteroids
    const ship = this.ship;
    if (ship.invulnerable <= 0) {
      for (const a of this.asteroids) {
        if (circlesCollide({ pos: ship.pos, r: ship.r - 2 }, a)) {
          this.lives -= 1;
          this.events.push({ type: "shipHit", pos: { ...ship.pos }, lives: this.lives });
          if (this.lives <= 0) {
            this.gameOver = true;
            this.events.push({ type: "gameOver", pos: { ...ship.pos }, score: this.score });
          } else {
            ship.pos = { x: WORLD.w / 2, y: WORLD.h / 2 };
            ship.vel = { x: 0, y: 0 };
            ship.invulnerable = 3;
          }
          break;
        }
      }
    }

    if (deadAsteroids.size > 0 && this.asteroids.length === 0 && !this.gameOver) {
      this.waveDelay = 1.4;
    }
  }

  _destroyAsteroid(a) {
    this.score += ASTEROID_SCORES[a.size];
    this.events.push({ type: "explode", pos: { ...a.pos }, size: a.size });
    if (a.size > 1) {
      for (let i = 0; i < 2; i++) {
        const child = this._makeAsteroid({ ...a.pos }, a.size - 1);
        // Children inherit half the parent velocity plus a random kick.
        child.vel = {
          x: a.vel.x * 0.5 + this.rng.range(-70, 70),
          y: a.vel.y * 0.5 + this.rng.range(-70, 70),
        };
        this.asteroids.push(child);
      }
    }
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }
}

NeonDrift.WORLD = WORLD;

if (typeof module !== "undefined" && module.exports) {
  module.exports = { NeonDrift, WORLD };
}
