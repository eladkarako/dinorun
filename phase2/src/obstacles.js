import * as THREE from "three";
import { CFG, laneX } from "./config.js";
import { CactusKit, CACTUS_SPECS } from "./models/cactusModel.js";
import { createPteroFactory, PTERO_SPEC } from "./models/pteroModel.js";

/** Flight altitudes (centre of the pterodactyl) for the three ptero levels. */
export const PTERO_ALTITUDE = { low: 0.72, mid: 1.34, high: 3.35 };
/** Visual scale of the ptero model (its collision box lives in PTERO_SPEC). */
const PTERO_SCALE = 0.85;

/**
 * Owns every live obstacle (cacti + pterodactyls), moves them towards the
 * player, animates them and removes the ones that have passed.
 *
 * Obstacle object ("entity"):
 *   {
 *     kind: "cactus" | "ptero",
 *     lane, x, z,                 // world position (z = centre of collision box)
 *     halfWidth, halfDepth,       // collision extents on x / z
 *     yMin, yMax,                 // collision extents on y (world space)
 *     group,                      // THREE.Object3D to remove from the scene
 *     passed,                     // true once the player has cleared it (for stats)
 *   }
 */
export class Obstacles {
  constructor(scene, palette) {
    this.scene = scene;
    this.cactusKit = new CactusKit(palette);
    this.pteroFactory = createPteroFactory(palette);
    this.list = [];
    this.time = 0;
    this._nextId = 1;
  }

  reset() {
    for (const o of this.list) this.scene.remove(o.group);
    this.list.length = 0;
  }

  /** Add a cactus (or a row of 1-3 cacti) in `lane` at z. */
  addCactus(lane, size, count, variant, z) {
    const spec = CACTUS_SPECS[size];
    const group = new THREE.Group();
    const n = Math.max(1, count);
    const offset0 = -((n - 1) * spec.spacing) / 2;
    for (let i = 0; i < n; i++) {
      const cactus = this.cactusKit.create(size, (variant + i * 2 + i) % 6);
      cactus.position.x = offset0 + i * spec.spacing;
      // a tiny per-cactus jitter keeps clusters from looking stamped
      cactus.rotation.y = ((variant * 7 + i * 13) % 7) * 0.06 - 0.18;
      group.add(cactus);
    }
    const x = laneX(lane);
    group.position.set(x, 0, z);
    this.scene.add(group);
    const halfWidth = spec.halfWidth + ((n - 1) * spec.spacing) / 2;
    const entity = {
      id: this._nextId++,
      kind: "cactus",
      size,
      lane,
      x,
      z,
      halfWidth,
      halfDepth: spec.halfDepth,
      yMin: 0,
      yMax: spec.height,
      group,
      passed: false,
      scored: false,
    };
    this.list.push(entity);
    return entity;
  }

  /** Add a pterodactyl in `lane` at z. level = "low" | "mid" | "high". */
  addPtero(lane, level, z) {
    const model = this.pteroFactory.create();
    const altitude = PTERO_ALTITUDE[level] || PTERO_ALTITUDE.mid;
    const x = laneX(lane);
    model.group.scale.setScalar(PTERO_SCALE);
    model.group.position.set(x, altitude, z + PTERO_SPEC.centerZ);
    this.scene.add(model.group);
    const entity = {
      id: this._nextId++,
      kind: "ptero",
      level,
      lane,
      x,
      z,
      baseY: altitude,
      halfWidth: PTERO_SPEC.halfWidth,
      halfDepth: PTERO_SPEC.halfDepth,
      yMin: altitude - PTERO_SPEC.halfHeight,
      yMax: altitude + PTERO_SPEC.halfHeight,
      group: model.group,
      model,
      phase: (this._nextId * 1.7) % 6.28,
      passed: false,
      scored: false,
    };
    this.list.push(entity);
    return entity;
  }

  /** Move all obstacles towards +z, flap wings, drop the ones behind the player. */
  update(dt, speed) {
    this.time += dt;
    const move = speed * dt;
    const t = this.time;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const o = this.list[i];
      o.z += move;
      if (o.kind === "ptero") {
        const m = o.model;
        const bob = Math.sin(t * 3.1 + o.phase) * 0.045;
        const flap = 0.18 + Math.sin(t * 13 + o.phase) * 0.55;
        m.group.position.z = o.z + PTERO_SPEC.centerZ;
        m.group.position.y = o.baseY + bob;
        m.wingL.rotation.z = -flap;
        m.wingR.rotation.z = flap;
        m.wingL.rotation.y = -flap * 0.18;
        m.wingR.rotation.y = flap * 0.18;
        m.body.rotation.x = Math.sin(t * 3.1 + o.phase + 1.2) * 0.035;
        // collision box follows the silhouette closely enough
        o.yMin = o.baseY - PTERO_SPEC.halfHeight;
        o.yMax = o.baseY + PTERO_SPEC.halfHeight;
      } else {
        o.group.position.z = o.z;
      }
      if (o.z > 14) {
        this.scene.remove(o.group);
        this.list.splice(i, 1);
      }
    }
  }
}
