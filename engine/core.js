"use strict";
/* Core math + RNG for the browser engine. Pure functions, no DOM — testable
 * under Node and usable in the browser via a plain <script> tag. */

const Vec = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
  scale: (a, s) => ({ x: a.x * s, y: a.y * s }),
  len: (a) => Math.hypot(a.x, a.y),
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
  norm: (a) => {
    const l = Math.hypot(a.x, a.y) || 1;
    return { x: a.x / l, y: a.y / l };
  },
  rot: (a, ang) => ({
    x: a.x * Math.cos(ang) - a.y * Math.sin(ang),
    y: a.x * Math.sin(ang) + a.y * Math.cos(ang),
  }),
  fromAngle: (ang) => ({ x: Math.cos(ang), y: Math.sin(ang) }),
  dot: (a, b) => a.x * b.x + a.y * b.y,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/* mulberry32 — tiny deterministic PRNG so games/tests are reproducible. */
function makeRng(seed) {
  let state = seed >>> 0;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => Math.floor(lo + next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length) % arr.length],
  };
}

function circlesCollide(a, b) {
  return Vec.dist(a.pos, b.pos) <= a.r + b.r;
}

/* Particle pool: fixed-size ring buffer, allocation-free after warm-up. */
class Particles {
  constructor(capacity = 512) {
    this.capacity = capacity;
    this.particles = [];
    for (let i = 0; i < capacity; i++) {
      this.particles.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: "#fff" });
    }
    this.cursor = 0;
  }

  spawn({ x, y, vx = 0, vy = 0, life = 0.6, size = 2, color = "#ffffff" }) {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;
    p.alive = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size; p.color = color;
  }

  burst(pos, { count = 18, color = "#ffb454", speed = 180, life = 0.7, size = 3, rng = Math.random }) {
    const rand = typeof rng === "function" ? rng : () => rng.next();
    for (let i = 0; i < count; i++) {
      const ang = rand() * TAU;
      const spd = speed * (0.25 + rand() * 0.75);
      this.spawn({
        x: pos.x, y: pos.y,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: life * (0.5 + rand() * 0.5),
        size: size * (0.5 + rand()),
        color,
      });
    }
  }

  update(dt) {
    for (const p of this.particles) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-1.6 * dt);
      p.vy *= Math.exp(-1.6 * dt);
    }
  }

  aliveCount() {
    let n = 0;
    for (const p of this.particles) if (p.alive) n++;
    return n;
  }

  draw(ctx) {
    for (const p of this.particles) {
      if (!p.alive) continue;
      const t = p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.5, p.size * t), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { Vec, clamp, lerp, TAU, wrapAngle, makeRng, circlesCollide, Particles };
}
if (typeof window !== "undefined") {
  window.EngineCore = { Vec, clamp, lerp, TAU, wrapAngle, makeRng, circlesCollide, Particles };
}
