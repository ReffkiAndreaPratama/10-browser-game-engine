"use strict";
/* Browser glue for Neon Drift: canvas rendering, keyboard input, tiny
 * WebAudio blips. All simulation lives in game/asteroids.js (DOM-free). */

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
// Engine, Input, Particles, Vec, TAU and NeonDrift are lexical globals
// provided by the classic scripts loaded before this one.
const game = new NeonDrift(2026);
const particles = new Particles(768);
const input = new Input();
const engine = new Engine({ step: (dt) => stepGame(dt), fixedDt: 1 / 60, maxSteps: 5 });
const audio = new (window.AudioContext || window.webkitAudioContext)();

let paused = false;
let shake = 0;
let starSeed = 2026;

function beep(freq, dur = 0.08, type = "square", vol = 0.05) {
  if (audio.state === "suspended") audio.resume();
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + dur);
}

function readInput() {
  return {
    left: input.isHeld("ArrowLeft") || input.isHeld("KeyA"),
    right: input.isHeld("ArrowRight") || input.isHeld("KeyD"),
    thrust: input.isHeld("ArrowUp") || input.isHeld("KeyW"),
    fire: input.isHeld("Space"),
  };
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev.type === "shoot") {
      beep(880, 0.06, "square", 0.03);
    } else if (ev.type === "explode") {
      beep(ev.size === 3 ? 120 : ev.size === 2 ? 180 : 260, 0.18, "sawtooth", 0.07);
      particles.burst(ev.pos, { count: 20 + ev.size * 6, color: "#ffb454", speed: 200, life: 0.8 });
      particles.burst(ev.pos, { count: 10, color: "#5ad1ff", speed: 120, life: 0.5 });
    } else if (ev.type === "shipHit") {
      beep(90, 0.35, "sawtooth", 0.1);
      shake = 14;
      particles.burst(ev.pos, { count: 36, color: "#ff6b6b", speed: 260, life: 1 });
    } else if (ev.type === "wave") {
      beep(440, 0.12, "triangle", 0.05);
      setTimeout(() => beep(660, 0.12, "triangle", 0.05), 110);
    } else if (ev.type === "gameOver") {
      beep(60, 0.6, "sawtooth", 0.12);
      particles.burst(ev.pos, { count: 70, color: "#ffffff", speed: 320, life: 1.2 });
    }
  }
}

function stepGame(dt) {
  if (paused) return;
  game.update(dt, readInput());
  handleEvents(game.drainEvents());
  particles.update(dt);
  if (game.ship.thrusting) {
    const back = Vec.fromAngle(game.ship.angle + Math.PI);
    particles.spawn({
      x: game.ship.pos.x + back.x * 16 + (Math.random() - 0.5) * 6,
      y: game.ship.pos.y + back.y * 16 + (Math.random() - 0.5) * 6,
      vx: back.x * 120 + (Math.random() - 0.5) * 40,
      vy: back.y * 120 + (Math.random() - 0.5) * 40,
      life: 0.35, size: 3, color: "#ff9f43",
    });
  }
  shake = Math.max(0, shake - dt * 30);
  updateHud();
}

function updateHud() {
  document.getElementById("hud-score").textContent = game.score;
  document.getElementById("hud-wave").textContent = Math.max(1, game.wave);
  document.getElementById("hud-lives").textContent = "♥".repeat(Math.max(0, game.lives)) || "—";
}

function drawStarfield() {
  // Deterministic stars from a tiny LCG so they don't shimmer per frame.
  let s = starSeed;
  const rand = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  ctx.fillStyle = "#0b0f16";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#33415c";
  for (let i = 0; i < 120; i++) {
    const x = rand() * canvas.width, y = rand() * canvas.height;
    ctx.globalAlpha = 0.3 + rand() * 0.7;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
}

function drawShip() {
  const ship = game.ship;
  ctx.save();
  ctx.translate(ship.pos.x, ship.pos.y);
  ctx.rotate(ship.angle);
  if (ship.invulnerable > 0 && Math.floor(performance.now() / 120) % 2 === 0) ctx.globalAlpha = 0.35;
  ctx.strokeStyle = "#5ad1ff";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(18, 0); ctx.lineTo(-12, -11); ctx.lineTo(-7, 0); ctx.lineTo(-12, 11); ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = "rgba(90,209,255,0.18)";
  ctx.fill();
  if (ship.thrusting) {
    ctx.beginPath();
    ctx.moveTo(-12, -6); ctx.lineTo(-26 - Math.random() * 8, 0); ctx.lineTo(-12, 6);
    ctx.strokeStyle = "#ff9f43";
    ctx.stroke();
  }
  ctx.restore();
}

function drawAsteroids() {
  ctx.strokeStyle = "#c9d4e8";
  ctx.lineWidth = 2;
  for (const a of game.asteroids) {
    ctx.save();
    ctx.translate(a.pos.x, a.pos.y);
    ctx.rotate(a.angle);
    ctx.beginPath();
    a.verts.forEach((v, i) => {
      const ang = (TAU * i) / a.verts.length;
      const x = Math.cos(ang) * a.r * v, y = Math.sin(ang) * a.r * v;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = "rgba(201,212,232,0.10)";
    ctx.fill();
    ctx.restore();
  }
}

function draw() {
  drawStarfield();
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawAsteroids();
  ctx.fillStyle = "#ffd166";
  for (const b of game.bullets) {
    ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y, b.r + 1, 0, TAU); ctx.fill();
  }
  if (!game.gameOver) drawShip();
  particles.draw(ctx);
  ctx.restore();

  if (paused) {
    ctx.fillStyle = "rgba(5,8,13,0.55)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#e8eef7";
    ctx.font = "36px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("Paused — P to resume", canvas.width / 2, canvas.height / 2);
  }
  if (game.gameOver) {
    ctx.fillStyle = "rgba(5,8,13,0.6)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ff6b6b";
    ctx.font = "44px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("GAME OVER", canvas.width / 2, canvas.height / 2 - 20);
    ctx.fillStyle = "#e8eef7";
    ctx.font = "22px sans-serif";
    ctx.fillText(`Score ${game.score} · Wave ${game.wave} — press R to retry`, canvas.width / 2, canvas.height / 2 + 24);
  }
  ctx.textAlign = "left";
}

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyP") paused = !paused;
  if (e.code === "KeyR") { game.reset(); particles.particles.forEach((p) => { p.alive = false; }); }
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  engine.advance(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
