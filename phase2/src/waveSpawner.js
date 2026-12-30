import { CFG, speedAtDistance } from "./config.js";

/**
 * Procedural obstacle director.
 *
 * Waves are scheduled by "due distance": the distance (in metres) the player
 * will have run when the wave reaches the collision plane. A wave is physically
 * spawned when its due distance comes within CFG.viewAhead of the player, so it
 * slides out of the fog instead of popping in. On reset the first few waves are
 * placed along the road ahead immediately, which gives a quick first obstacle
 * (CFG.clearTime) followed by a steady rhythm from the very start.
 *
 * Fairness rule: every pattern is solvable at every speed. Except for the
 * jumpable "wall" of small cacti, at least one of the three roads is always
 * left completely free.
 */
export class WaveSpawner {
  constructor(obstacles, rng) {
    this.obstacles = obstacles;
    this.rng = rng;
    // Tuning mirrors the selected speed preset (defaults = original Phase 2).
    this.gapScale = 1; // widened by the accessible speed presets (gentle / slow)
    this.startSpeed = CFG.startSpeed;
    this.maxSpeed = CFG.maxSpeed;
    this.accel = CFG.accel;
    this.clearTime = CFG.clearTime;
    this.reset(0);
  }

  /** Apply an accessible speed preset (see settings.js SPEED_PRESETS). */
  setTuning(preset) {
    if (!preset) return;
    this.gapScale = preset.gapScale;
    this.startSpeed = preset.startSpeed;
    this.maxSpeed = preset.maxSpeed;
    this.accel = preset.accel;
    this.clearTime = preset.clearTime;
  }

  reset(startDistance = 0) {
    this.nextDue = startDistance + this.clearTime * this.startSpeed; // first wave ~2.6 s in (default)
    this.lastPattern = null;
    this.waveCount = 0;
    this.prefilled = false;
  }

  /** Spawn everything that is already within view of the player. */
  prefill(distance) {
    this.pump(distance);
    this.prefilled = true;
  }

  /** Called every running frame with the current distance travelled. */
  update(distance) {
    this.pump(distance);
  }

  pump(distance) {
    let guard = 0;
    while (this.nextDue - distance <= CFG.viewAhead && guard++ < 64) {
      const difficulty = Math.min(1, Math.max(0, distance / 900));
      const dueSpeed = speedAtDistance(this.nextDue, this.startSpeed, this.maxSpeed, this.accel);
      const pattern = this.choosePattern(this.nextDue, difficulty);
      const extra = this.spawnPattern(pattern, this.nextDue - distance, this.nextDue, difficulty);
      this.waveCount++;

      // gap until the next wave, in metres (never closer than 6.5 m)
      const gapTime = (1.5 - 0.55 * difficulty) * this.rng.range(0.9, 1.14);
      const gap = (Math.max(6.5, dueSpeed * gapTime) + extra) * this.gapScale;
      this.nextDue += gap;
    }
  }

  choosePattern(distance, difficulty) {
    const weights = [
      ["single", 26],
      ["double", distance < 55 ? 0 : 12 + 16 * difficulty],
      ["cluster", distance < 130 ? 0 : 9 + 9 * difficulty],
      ["wall", distance < 95 ? 0 : 5 + 7 * difficulty],
      ["ptero", distance < 170 ? 0 : 10 + 10 * difficulty],
      ["mixed", distance < 260 ? 0 : 7 + 11 * difficulty],
      ["slalom", distance < 140 ? 0 : 7 + 12 * difficulty],
    ];
    // don't play the same pattern three waves in a row
    let pattern = this.rng.weighted(weights);
    if (pattern === this.lastPattern && this.rng.chance(0.55)) {
      pattern = this.rng.weighted(weights.filter(([name]) => name !== pattern));
    }
    this.lastPattern = pattern;
    return pattern;
  }

  /**
   * @param {string} pattern
   * @param {number} lead  distance from the player to the due point (>= 0, z = -lead)
   * @param {number} dueDistance  distance at which this wave arrives (for difficulty)
   * @returns {number} extra length (metres) that the next wave must wait for
   */
  spawnPattern(pattern, lead, dueDistance, difficulty) {
    const rng = this.rng;
    const o = this.obstacles;
    const zAt = (dz) => -(lead + dz);

    const randomSize = (largeChance) => (rng.chance(largeChance) ? "large" : "small");
    const shuffle = (arr) => {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const lanes = [0, 1, 2];

    if (pattern === "single") {
      const lane = rng.pick(lanes);
      const size = randomSize(0.18 + 0.32 * difficulty);
      const count = size === "small" && rng.chance(0.3) ? rng.int(1, 2) : 1;
      o.addCactus(lane, size, count, rng.int(0, 5), zAt(0));
      return 0;
    }

    if (pattern === "double") {
      const free = rng.int(0, 2);
      const size = randomSize(0.12 + 0.3 * difficulty);
      for (const lane of lanes) {
        if (lane === free) continue;
        const count = size === "small" && rng.chance(0.28) ? 2 : 1;
        o.addCactus(lane, size, count, rng.int(0, 5), zAt(0));
      }
      return 0;
    }

    if (pattern === "cluster") {
      const lanesUsed = shuffle(lanes);
      const twoLanes = difficulty > 0.45 && rng.chance(0.55);
      const count = twoLanes ? 1 : 0;
      const used = twoLanes ? 2 : 1;
      for (let i = 0; i < used; i++) {
        const lane = lanesUsed[i];
        const size = randomSize(i === 0 ? 0.3 + 0.3 * difficulty : 0.15);
        const n = size === "large" ? (rng.chance(0.45) ? 2 : 1) : 2 + count + rng.int(0, 1);
        o.addCactus(lane, size, Math.min(3, n), rng.int(0, 5), zAt(0));
      }
      return 0;
    }

    if (pattern === "wall") {
      // three roads of small cacti, all at the same z: jump!
      const wide = difficulty > 0.5 && rng.chance(0.4) ? 2 : 1;
      for (const lane of lanes) o.addCactus(lane, "small", wide, rng.int(0, 5), zAt(0));
      return 0;
    }

    if (pattern === "ptero") {
      const lanesUsed = shuffle(lanes);
      const two = difficulty > 0.35 && rng.chance(0.5);
      const count = two ? 2 : 1;
      const levels = shuffle(["low", "mid"]);
      for (let i = 0; i < count; i++) {
        let level;
        if (rng.chance(0.14)) level = "high"; // harmless fly-over
        else level = levels[i % 2];
        o.addPtero(lanesUsed[i], level, zAt(0));
      }
      return 0;
    }

    if (pattern === "mixed") {
      const [a, b] = shuffle(lanes); // lane c is free
      const size = randomSize(0.2 + 0.3 * difficulty);
      o.addCactus(a, size, size === "small" && rng.chance(0.3) ? 2 : 1, rng.int(0, 5), zAt(0));
      const pteroLevel = rng.chance(0.35 + 0.25 * difficulty) ? "mid" : "low";
      o.addPtero(b, pteroLevel, zAt(0));
      return 0;
    }

    // ---- slalom: blockers in different lanes, staggered in depth ----
    const order = shuffle(lanes); // order[0] is blocked at dz 0, order[1] at dz step, ...
    const step = rng.range(4.4, 5.6) + (difficulty > 0.5 ? 1.4 : 0.6) * rng.next();
    const depths = difficulty > 0.5 && rng.chance(0.55) ? 3 : 2;
    for (let i = 0; i < depths; i++) {
      // allow jumping the first one instead of weaving some of the time
      const size = randomSize(0.18 + 0.27 * difficulty);
      o.addCactus(order[i], size, 1, rng.int(0, 5), zAt(i * step));
    }
    return (depths - 1) * step;
  }
}
