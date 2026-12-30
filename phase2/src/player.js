import * as THREE from "three";
import { CFG, laneX, clampLane } from "./config.js";
import { createDinoModel } from "./models/dinoModel.js";

const lerp = (a, b, t) => a + (b - a) * t;
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

/**
 * The player-controlled dino: lane changes (A/D), jump (Space/W/Up), duck and
 * fast-fall (S/Down). It never leaves z = 0 - the world comes at it.
 */
export class Player {
  constructor(scene, palette) {
    this.model = createDinoModel(palette);
    this.group = this.model.group;
    this.visual = this.model.visual;
    this.parts = this.model.parts;
    scene.add(this.group);

    this.onLand = null; // callback for dust / sound
    this.onJump = null;

    this.reset();
  }

  reset() {
    this.lane = 1;
    this.x = 0;
    this.vx = 0;
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.duckHeld = false;
    this.ducking = false;
    this.duckAmount = 0;
    this.phase = 0;
    this.idleTime = 0;
    this.landSquash = 0;
    this.crashTime = 0;
    this.crashed = false;
    this.roll = 0;
    this.yaw = 0;
    this.group.position.set(0, 0, 0);
    this.visual.position.set(0, 0, 0);
    this.visual.rotation.set(0, 0, 0);
    this.visual.scale.set(1, 1, 1);
    this.parts.jawPivot.rotation.x = 0;
    this.parts.legL.rotation.x = 0;
    this.parts.legR.rotation.x = 0;
  }

  /** Step one lane left (-1) or right (+1). Returns true if a lane changed. */
  changeLane(direction) {
    if (this.crashed) return false;
    const next = clampLane(this.lane + direction);
    if (next === this.lane) return false;
    this.lane = next;
    return true;
  }

  /** Start a jump if on the ground. Returns true if the dino jumped. */
  jump() {
    if (this.crashed) return false;
    if (!this.grounded) {
      // Small buffer: pressing jump right before landing still jumps.
      this.jumpBuffer = 0.1;
      return false;
    }
    this.vy = CFG.jumpVelocity;
    this.grounded = false;
    this.ducking = false;
    this.jumpBuffer = 0;
    if (this.onJump) this.onJump();
    return true;
  }

  /** Hold (true) / release (false) the duck key. */
  setDuck(held) {
    if (this.crashed) return;
    this.duckHeld = held;
    if (held && !this.grounded) {
      // fast-fall in the air, like Chrome's speed drop
      if (this.vy > CFG.fastFall) this.vy = CFG.fastFall;
    }
  }

  crash() {
    this.crashed = true;
    this.crashTime = 0;
    this.duckHeld = false;
    this.ducking = false;
  }

  /** Axis-aligned collision box in world space. */
  hitbox() {
    const d = CFG.dino;
    if (this.ducking && this.grounded) {
      return {
        x: this.x,
        y: this.y + d.duckHeight / 2,
        z: d.centerZ,
        hx: d.halfWidth,
        hy: d.duckHeight / 2,
        hz: d.halfDepth,
      };
    }
    return {
      x: this.x,
      y: this.y + d.standHeight / 2,
      z: d.centerZ,
      hx: d.halfWidth,
      hy: d.standHeight / 2,
      hz: d.halfDepth,
    };
  }

  /**
   * @param {number} dt seconds
   * @param {number} speed current world speed (m/s)
   * @param {boolean} running true while the run is live (title/crash freeze physics)
   */
  update(dt, speed, running) {
    const p = this.parts;

    /* ---------------- physics ---------------- */
    if (running && !this.crashed) {
      const prevX = this.x;
      const targetX = laneX(this.lane);
      const k = 1 - Math.exp(-CFG.laneSmoothRate * dt);
      this.x += (targetX - this.x) * k;
      this.vx = dt > 0 ? (this.x - prevX) / dt : 0;

      if (!this.grounded) {
        this.vy -= CFG.gravity * dt;
        this.y += this.vy * dt;
        if (this.y <= 0 && this.vy < 0) {
          this.y = 0;
          this.vy = 0;
          this.grounded = true;
          this.landSquash = 1;
          if (this.duckHeld) this.ducking = true;
          if (this.onLand) this.onLand();
        }
      } else {
        // on the road the duck pose simply follows whether the key is held
        this.ducking = this.duckHeld;
      }

      if (this.jumpBuffer > 0) {
        this.jumpBuffer -= dt;
        if (this.grounded) this.jump();
      }

      // running / ducking step cycle
      const stepRate = 6.4 + speed * 0.22; // steps per second
      if (this.grounded) {
        this.phase += dt * Math.PI * stepRate * (this.ducking ? 1.3 : 1);
      }
    } else {
      this.vx = damp(this.vx, 0, 12, dt);
      if (!this.crashed) this.idleTime += dt;
      // knocked out of the air by a crash: drop back to the road
      if (!this.grounded) {
        this.vy -= CFG.gravity * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          this.grounded = true;
          this.landSquash = 1;
        }
      }
    }

    if (!this.grounded) this.phase += dt * 4; // slow cycle for the tucked jump pose

    /* ---------------- pose ---------------- */
    this.duckAmount = damp(this.duckAmount, this.ducking && this.grounded ? 1 : 0, 24, dt);
    this.landSquash = damp(this.landSquash, 0, 14, dt);
    const duck = this.duckAmount;
    const airborne = !this.grounded;

    // whole-model squash (duck) + landing squash
    const squashY = lerp(1, CFG.duckFactor, duck) * (1 - 0.1 * this.landSquash * (1 - duck));
    const stretchZ = lerp(1, 1.16, duck);
    this.visual.scale.set(lerp(1, 1.06, duck), squashY, stretchZ);

    // lean into lane changes (visual only)
    const leanTarget = running ? THREE.MathUtils.clamp(-this.vx * 0.045, -0.3, 0.3) : 0;
    const yawTarget = running ? THREE.MathUtils.clamp(-this.vx * 0.03, -0.22, 0.22) : 0;
    this.roll = damp(this.roll, leanTarget, 14, dt);
    this.yaw = damp(this.yaw, yawTarget, 14, dt);

    const sin = Math.sin(this.phase);
    const cos = Math.cos(this.phase);

    let legLTarget = 0;
    let legRTarget = 0;
    let tailYaw = 0;
    let tailPitch = -0.36;
    let armTarget = 0.3;
    let headPitch = 0;
    let bob = 0;
    let visualPitch = 0;
    let visualY = 0;

    if (this.crashed) {
      // stumble: nose dips, bounces back a little, jaw drops open
      this.crashTime += dt;
      const t = this.crashTime;
      const settle = 1 - Math.exp(-t * 10);
      visualPitch = -0.3 * settle + 0.2 * Math.exp(-t * 5.5) * Math.sin(t * 19);
      visualY = Math.max(0, 0.16 * Math.exp(-t * 7) * Math.sin(t * 15));
      legLTarget = -0.35;
      legRTarget = 0.45;
      tailPitch = -0.05;
      armTarget = 0.9;
      headPitch = 0.12;
      p.jawPivot.rotation.x = -Math.min(1, t * 5) * 0.62;
    } else if (airborne) {
      // tucked jump pose: front leg forward, back leg trailing
      const rise = THREE.MathUtils.clamp(this.vy / CFG.jumpVelocity, -1, 1);
      legLTarget = 0.62 - rise * 0.12;
      legRTarget = -0.5 + rise * 0.1;
      tailPitch = -0.12 - rise * 0.1;
      armTarget = 0.75;
      headPitch = -0.06;
      p.jawPivot.rotation.x = damp(p.jawPivot.rotation.x, 0, 20, dt);
    } else if (running) {
      // run cycle
      const swing = 0.82 + Math.min(0.2, speed * 0.012);
      legLTarget = sin * swing;
      legRTarget = -sin * swing;
      tailYaw = Math.sin(this.phase * 0.5 + 0.3) * 0.2;
      tailPitch = -0.36 + cos * 0.05;
      armTarget = 0.3 + Math.sin(this.phase) * 0.28;
      headPitch = Math.sin(this.phase * 2) * 0.022 + duck * 0.08;
      bob = Math.abs(sin) * 0.055 * (1 - duck * 0.7);
      visualPitch = duck * 0.05 - Math.abs(cos) * 0.012;
      p.jawPivot.rotation.x = damp(p.jawPivot.rotation.x, 0, 20, dt);
    } else {
      // title screen idle: breathing, lazy tail sway
      const breath = Math.sin(this.idleTime * 2.4);
      visualY = breath * 0.012;
      tailYaw = Math.sin(this.idleTime * 1.6) * 0.22;
      tailPitch = -0.36 + breath * 0.03;
      headPitch = Math.sin(this.idleTime * 1.2) * 0.035;
      armTarget = 0.3 + breath * 0.05;
      p.jawPivot.rotation.x = damp(p.jawPivot.rotation.x, 0, 20, dt);
    }

    // apply with smoothing where it matters
    p.legL.rotation.x = damp(p.legL.rotation.x, legLTarget, 26, dt);
    p.legR.rotation.x = damp(p.legR.rotation.x, legRTarget, 26, dt);
    p.tailPivot.rotation.x = damp(p.tailPivot.rotation.x, tailPitch, 12, dt);
    p.tailPivot.rotation.y = damp(p.tailPivot.rotation.y, tailYaw, 12, dt);
    p.armL.rotation.x = damp(p.armL.rotation.x, armTarget, 16, dt);
    p.armR.rotation.x = damp(p.armR.rotation.x, armTarget * 0.9, 16, dt);
    p.headPivot.rotation.x = damp(p.headPivot.rotation.x, headPitch, 14, dt);

    this.visual.position.y = bob + visualY;
    this.visual.rotation.x = damp(this.visual.rotation.x, visualPitch, 20, dt);
    this.visual.rotation.z = this.roll;
    this.visual.rotation.y = this.yaw;

    this.group.position.set(this.x, this.y, 0);
  }
}
