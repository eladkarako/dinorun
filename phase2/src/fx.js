import * as THREE from "three";

/**
 * Lightweight voxel particle system: one pooled mesh per particle (boxes).
 * Used for footstep dust, landing puffs and the crash explosion.
 */
const MAX_PARTICLES = 150;

export class Effects {
  constructor(scene, palette) {
    this.scene = scene;
    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.materials = {
      dust: palette.basic("#cfc9bb", "#4c5c7e"),
      dark: palette.basic("#535353", "#e9e9e9"),
      light: palette.basic("#9a9a9a", "#ffffff"),
      accent: palette.basic("#e7b13c", "#ffd166"),
    };
    this.particles = [];
    this.pool = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.materials.dust);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.pool.push(mesh);
    }
    this.rng = Math.random;
    this.reducedMotion = false;
  }

  /** Reduced motion: far fewer particles, no footstep dust, clear on toggle. */
  setReducedMotion(reduced) {
    this.reducedMotion = !!reduced;
    if (this.reducedMotion) this.clear();
  }

  spawn(options) {
    if (!this.pool.length) return null;
    const mesh = this.pool.pop();
    const p = {
      mesh,
      x: options.x,
      y: options.y,
      z: options.z,
      vx: options.vx || 0,
      vy: options.vy || 0,
      vz: options.vz || 0,
      gravity: options.gravity === undefined ? 16 : options.gravity,
      drag: options.drag || 0,
      worldDrift: options.worldDrift || 0, // extra +z drift (m/s) from the scrolling road
      life: options.life || 0.6,
      maxLife: options.life || 0.6,
      size: options.size || 0.1,
      rx: this.rng() * 6,
      ry: this.rng() * 6,
      spinX: (this.rng() - 0.5) * 12,
      spinY: (this.rng() - 0.5) * 12,
      grow: options.grow || 0,
      floor: options.floor === undefined ? 0.02 : options.floor,
      active: true,
    };
    mesh.material = this.materials[options.kind || "dust"];
    mesh.visible = true;
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.set(p.rx, p.ry, 0);
    mesh.scale.setScalar(p.size);
    this.particles.push(p);
    return p;
  }

  recycle(p) {
    p.mesh.visible = false;
    this.pool.push(p.mesh);
  }

  clear() {
    for (const p of this.particles) this.recycle(p);
    this.particles.length = 0;
  }

  /** Small puff kicked up by a foot hitting the road. */
  footstep(x, speed) {
    if (this.reducedMotion) return;
    const n = 1 + (Math.random() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      this.spawn({
        x: x + (Math.random() - 0.5) * 0.3,
        y: 0.05,
        z: 0.25 + Math.random() * 0.15,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.7 + Math.random() * 1.1,
        vz: 0.2 + Math.random() * 0.5,
        gravity: 5,
        worldDrift: speed * 0.92,
        life: 0.38 + Math.random() * 0.2,
        size: 0.06 + Math.random() * 0.06,
        kind: "dust",
      });
    }
  }

  /** Bigger ring of dust when the dino lands. */
  landing(x, z = 0, speed = 0) {
    const count = this.reducedMotion ? 3 : 9;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      this.spawn({
        x: x + Math.cos(angle) * 0.18,
        y: 0.06,
        z: z + Math.sin(angle) * 0.2,
        vx: Math.cos(angle) * (1.3 + Math.random() * 0.9),
        vy: 0.6 + Math.random() * 0.8,
        vz: Math.sin(angle) * 0.6 + 0.4,
        gravity: 6,
        worldDrift: speed * 0.9,
        life: 0.42 + Math.random() * 0.18,
        size: 0.08 + Math.random() * 0.07,
        kind: "dust",
      });
    }
  }

  /** Explosion of voxel crumbs when the dino crashes. */
  crash(x, y, z) {
    const burst = this.reducedMotion ? 8 : 30;
    const ring = this.reducedMotion ? 2 : 8;
    for (let i = 0; i < burst; i++) {
      const angle = Math.random() * Math.PI * 2;
      const up = 1.5 + Math.random() * 4.5;
      const speedOut = 1.2 + Math.random() * 3.6;
      this.spawn({
        x: x + (Math.random() - 0.5) * 0.5,
        y: Math.max(0.2, y + 0.5 + (Math.random() - 0.5) * 0.8),
        z: z + (Math.random() - 0.5) * 0.6,
        vx: Math.cos(angle) * speedOut,
        vy: up,
        vz: Math.sin(angle) * speedOut * 0.7 + 1.2,
        gravity: 18,
        drag: 0.4,
        life: 0.7 + Math.random() * 0.55,
        size: 0.1 + Math.random() * 0.16,
        kind: i % 5 === 0 ? "light" : "dark",
        floor: 0.06,
      });
    }
    for (let i = 0; i < ring; i++) {
      const angle = Math.random() * Math.PI * 2;
      this.spawn({
        x: x + Math.cos(angle) * 0.35,
        y: 0.08,
        z: z + Math.sin(angle) * 0.35,
        vx: Math.cos(angle) * (2 + Math.random() * 2.2),
        vy: 0.8 + Math.random() * 1.4,
        vz: Math.sin(angle) * 1.5 + 0.6,
        gravity: 7,
        drag: 1.2,
        life: 0.6 + Math.random() * 0.3,
        size: 0.1 + Math.random() * 0.08,
        kind: "dust",
      });
    }
  }

  /** Golden pixel sparks for a 100 point milestone. */
  milestone(x, y, z) {
    const count = this.reducedMotion ? 4 : 14;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      this.spawn({
        x,
        y: y + 0.6,
        z,
        vx: Math.cos(angle) * (1.4 + Math.random() * 1.2),
        vy: 2.2 + Math.random() * 2.2,
        vz: Math.sin(angle) * 1.2,
        gravity: 7,
        drag: 0.8,
        worldDrift: 8,
        life: 0.55 + Math.random() * 0.25,
        size: 0.07 + Math.random() * 0.05,
        kind: "accent",
        floor: 0.03,
      });
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.recycle(p);
        this.particles.splice(i, 1);
        continue;
      }
      const dragK = p.drag ? Math.exp(-p.drag * dt) : 1;
      p.vx *= dragK;
      p.vz *= dragK;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + p.worldDrift) * dt;
      if (p.floor !== null && p.y < p.floor) {
        p.y = p.floor;
        p.vy = Math.abs(p.vy) * 0.28;
        p.vx *= 0.6;
        p.spinX *= 0.5;
        p.spinY *= 0.5;
      }
      p.rx += p.spinX * dt;
      p.ry += p.spinY * dt;
      const t = p.life / p.maxLife;
      const scale = p.size * (p.grow ? 1 + p.grow * (1 - t) : 0.3 + 0.7 * Math.min(1, t * 2.4));
      p.mesh.scale.setScalar(Math.max(0.001, scale));
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.set(p.rx, p.ry, 0);
    }
  }
}
