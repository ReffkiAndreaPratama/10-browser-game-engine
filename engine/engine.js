"use strict";
/* Fixed-timestep engine loop + keyboard/mouse input.
 *
 * Engine.advance(frameDt) consumes wall-clock frame time and fires the fixed
 * update as many times as needed (capped), so physics is identical at any
 * refresh rate — and fully driveable from tests with synthetic timestamps. */

class Engine {
  constructor({ step, fixedDt = 1 / 60, maxSteps = 5 }) {
    this.stepFn = step;
    this.fixedDt = fixedDt;
    this.maxSteps = maxSteps;
    this.accumulator = 0;
    this.totalSteps = 0;
    this.totalTime = 0;
  }

  advance(frameDt) {
    this.accumulator = Math.min(this.accumulator + frameDt, this.fixedDt * this.maxSteps * 2);
    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxSteps) {
      this.stepFn(this.fixedDt);
      this.accumulator -= this.fixedDt;
      this.totalSteps += 1;
      this.totalTime += this.fixedDt;
      steps += 1;
    }
    if (steps === this.maxSteps) this.accumulator = 0; // drop debt, avoid spiral
    return steps;
  }
}

class Input {
  constructor() {
    this.held = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, down: false };
    this._queue = [];
    if (typeof window !== "undefined") this._bind();
  }

  _bind() {
    window.addEventListener("keydown", (e) => {
      if (!e.repeat) { this.held.add(e.code); this.pressed.add(e.code); }
    });
    window.addEventListener("keyup", (e) => this.held.delete(e.code));
    window.addEventListener("mousemove", (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    window.addEventListener("mousedown", () => { this.mouse.down = true; });
    window.addEventListener("mouseup", () => { this.mouse.down = false; });
  }

  isHeld(code) { return this.held.has(code); }
  wasPressed(code) { return this.pressed.has(code); }
  endFrame() { this.pressed.clear(); }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { Engine, Input };
}
if (typeof window !== "undefined") {
  window.Engine = Engine;
  window.Input = Input;
}
