import { CFG } from "./config.js";

/**
 * Tiny autopilot used by the automated test (?bot=1 or game.botEnabled = true)
 * to prove that the procedural waves can be survived at every speed.
 * It looks at the obstacles ahead and picks the same inputs a player would:
 * jump cacti / low pteros, duck under mid pteros, switch to a free road when
 * a ptero is coming.
 */
// z-range of the dino's collision box
const PLAYER_FRONT_Z = CFG.dino.centerZ - CFG.dino.halfDepth; // -0.68
const PLAYER_BACK_Z = CFG.dino.centerZ + CFG.dino.halfDepth; // +0.32

function classify(o) {
  if (o.kind === "cactus") return "jump";
  if (o.yMin < 0.6) return "jump"; // low ptero
  if (o.yMin < 1.25) return "duck"; // mid ptero
  return "none"; // high ptero passes harmlessly overhead
}

/**
 * Times (seconds) relative to the player's z-interval.
 * tIn  > 0: obstacle's front reaches the dino's box after tIn seconds (negative = already overlapping in z)
 * tOut > 0: obstacle still overlaps / reaches the dino's box; negative = already behind
 */
function timing(o, speed) {
  const tIn = (PLAYER_FRONT_Z - o.halfDepth - o.z) / speed;
  const tOut = (PLAYER_BACK_Z + o.halfDepth - o.z) / speed;
  return { tIn, tOut };
}

export function updateBot(game, dt) {
  if (game.state === "title") {
    game.handleJumpOrStart(true);
    return;
  }
  if (game.state === "crashed") {
    if (game.crashTime > 0.8) game.handleJumpOrStart(true);
    return;
  }
  if (game.state !== "running") return;

  const player = game.player;
  const speed = game.speed;
  const lane = player.lane;

  // ---- gather timing data for all relevant obstacles ----
  const byLane = [[], [], []];
  for (const o of game.obstacles.list) {
    const action = classify(o);
    if (action === "none") continue;
    const { tIn, tOut } = timing(o, speed);
    if (tOut < -0.15 || tIn > 3.2) continue;
    byLane[o.lane].push({ o, tIn, tOut, action });
  }
  for (const list of byLane) list.sort((a, b) => a.tIn - b.tIn);

  // Earliest moment (>= now) at which a road becomes dangerous inside `window` seconds.
  const busyUntil = (laneIndex, window = 1.25) => {
    let hit = null;
    for (const item of byLane[laneIndex]) {
      if (item.tOut < 0) continue;
      if (item.tIn > window) break;
      if (!hit) hit = item;
    }
    return hit;
  };

  const current = byLane[lane];
  const nearest = current.find((item) => item.tOut > -0.1);

  // ---- lane changes: dodge into a road that stays clear for a while ----
  const needsDuckSoon =
    nearest && nearest.action === "duck" && nearest.tIn < 0.95 && nearest.tIn > -0.05;
  const needsDodge = needsDuckSoon || (nearest && nearest.tIn < 0.5 && nearest.action === "jump" && nearest.tOut > 0.25);
  if (needsDodge) {
    const candidates = [lane - 1, lane + 1].filter((l) => l >= 0 && l < CFG.lanes);
    let best = null;
    for (const l of candidates) {
      const threat = busyUntil(l, 1.7);
      const score = threat ? threat.tIn : 9;
      if (score > 1.7 && (best === null || score > best.score)) best = { lane: l, score };
    }
    if (best) {
      player.changeLane(best.lane - lane);
      return;
    }
  }

  // ---- vertical actions for the lane we are actually in ----
  // (if we are mid lane-change, also consider the destination's obstacles)
  let duck = false;
  let wantJump = false;
  for (const item of byLane[lane]) {
    if (item.tOut < -0.08) continue;
    if (item.tIn > 0.6) break;
    if (item.action === "duck") {
      if (item.tIn < 0.42 && item.tOut > -0.08) duck = true;
    } else if (item.action === "jump") {
      if (item.tIn < 0.34 && item.tOut > -0.05) wantJump = true;
    }
  }

  if (duck) {
    player.setDuck(true);
    if (!player.grounded) return;
  } else {
    player.setDuck(false);
  }

  if (wantJump && !duck && player.grounded) {
    if (player.jump()) game.audio.play("jump", 0.3);
  }
}
