import * as THREE from "three";
import { CFG } from "./config.js";

const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

/**
 * Three over-the-shoulder camera presets (very close, chase, very high/far).
 * The camera smoothly glides to the new viewpoint when cycled, follows the
 * dino's lane with a per-view strength, bobs gently with the stride and can
 * shake on a crash.
 */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.views = CFG.views;
    this.index = 1; // start on the classic chase view
    this.snap = true;

    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.targetPos = new THREE.Vector3();
    this.targetLook = new THREE.Vector3();
    this.shakeAmount = 0;
    this.shakeTime = 0;
    this.fov = this.currentView.fov;
    this.bobPhase = 0;
    this.reducedMotion = false;
  }

  /**
   * Reduced motion: no head bob, no crash shake, no Dutch tilt and instant
   * camera cuts (the camera never glides or sways).
   */
  setReducedMotion(reduced) {
    this.reducedMotion = !!reduced;
    if (this.reducedMotion) {
      this.shakeAmount = 0;
      this.shakeTime = 0;
    }
  }

  get currentView() {
    return this.views[this.index];
  }

  get label() {
    return this.currentView.label;
  }

  /** Advance to the next (or previous) camera view. */
  cycle(direction = 1) {
    const n = this.views.length;
    this.index = (this.index + direction + n) % n;
    return this.currentView;
  }

  /** Jump directly to view `index` (0-based). */
  set(index) {
    if (index >= 0 && index < this.views.length) this.index = index;
    return this.currentView;
  }

  /** Trigger camera shake (amount ~0.2 subtle .. 0.8 heavy). */
  shake(amount) {
    if (this.reducedMotion) return;
    this.shakeAmount = Math.max(this.shakeAmount, amount);
    this.shakeTime = 0;
  }

  /**
   * @param {number} dt
   * @param {object} player  the dino (uses x, y, phase, grounded)
   * @param {boolean} running true while the world is actually running
   * @param {boolean} titleMode true on the title screen: frame the dino left of centre
   *                            (over-the-shoulder hero shot, clear of the controls panel)
   */
  update(dt, player, running, titleMode = false) {
    const view = this.currentView;

    // gentle head bob synced to the stride (only when running on the ground)
    this.bobPhase = player.phase;
    const stride = !this.reducedMotion && running && player.grounded ? Math.abs(Math.sin(player.phase)) : 0;

    let tx = player.x * view.followX + view.offset.x;
    let ty = view.offset.y + player.y * (view.id === "close" ? 0.24 : 0.16) + stride * view.bob;
    let tz = view.offset.z;
    let lookX = player.x * view.look.x + view.look.xOffset;
    let lookY = view.look.y + player.y * 0.32;
    const lookZ = view.look.z;

    if (titleMode) {
      // pan the camera to the right so the idle dino sits on the left third
      const fit = Math.min(1, this.camera.aspect / 1.55);
      const shift = (view.id === "close" ? 1.3 : view.id === "high" ? 1.3 : 2.5) * fit;
      if (view.id === "chase") {
        tz -= 1.2;
        ty -= 0.35;
      }
      tx += shift;
      ty *= 0.95;
      lookX += shift * 1.02;
      lookY -= 0.1;
    }

    this.targetPos.set(tx, ty, tz);
    this.targetLook.set(lookX, lookY, lookZ);

    const instant = this.snap || this.reducedMotion;
    const posRate = instant ? Infinity : view.id === "close" ? 7.5 : 5.2;
    const lookRate = instant ? Infinity : 9;

    if (instant) {
      this.pos.copy(this.targetPos);
      this.look.copy(this.targetLook);
      this.fov = view.fov;
      this.snap = false;
    } else {
      this.pos.x = damp(this.pos.x, this.targetPos.x, posRate, dt);
      this.pos.y = damp(this.pos.y, this.targetPos.y, posRate * 0.9, dt);
      this.pos.z = damp(this.pos.z, this.targetPos.z, posRate, dt);
      this.look.x = damp(this.look.x, this.targetLook.x, lookRate, dt);
      this.look.y = damp(this.look.y, this.targetLook.y, lookRate, dt);
      this.look.z = damp(this.look.z, this.targetLook.z, lookRate, dt);
      this.fov = damp(this.fov, view.fov, 5, dt);
    }

    // crash shake: decaying jitter
    let shakeX = 0;
    let shakeY = 0;
    if (!this.reducedMotion && this.shakeAmount > 0.001) {
      this.shakeTime += dt;
      const k = this.shakeAmount * Math.exp(-this.shakeTime * 6.5);
      shakeX = Math.sin(this.shakeTime * 71 + 1.3) * k * 0.55;
      shakeY = Math.cos(this.shakeTime * 63) * k * 0.45;
      if (this.shakeTime > 1.6) this.shakeAmount = 0;
    } else {
      this.shakeTime = 0;
    }

    const camera = this.camera;
    camera.position.set(this.pos.x + shakeX, Math.max(0.25, this.pos.y + shakeY), this.pos.z);
    camera.lookAt(this.look.x + shakeX * 0.4, this.look.y + shakeY * 0.4, this.look.z);

    // tiny Dutch tilt while swerving between lanes (close view only, very subtle)
    if (view.id === "close" && !this.reducedMotion) {
      camera.rotateZ(THREE.MathUtils.clamp(-player.vx * 0.006, -0.035, 0.035));
    }

    if (Math.abs(camera.fov - this.fov) > 0.01) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    if (camera.near !== view.near) {
      camera.near = view.near;
      camera.updateProjectionMatrix();
    }
  }
}
