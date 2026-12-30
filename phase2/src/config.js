/**
 * Dino Run 3D - gameplay tuning.
 *
 * World units are metres. The player runs "into the screen" (towards -z) while
 * the camera sits behind the dino on the +z side looking forward. The dino
 * stays at z = 0; the road, scenery and obstacles move towards +z.
 */
export const CFG = {
  // --- Track ------------------------------------------------------------
  lanes: 3,
  laneWidth: 2.4, // distance between road centres
  roadWidth: 2.0, // visual + logical width of one road
  roadLength: 300, // how far the drawn road strips reach (z from +30 to -270)
  viewAhead: 150, // obstacles are born 150 m ahead and emerge from the fog

  // --- Speed / score ------------------------------------------------------
  startSpeed: 9, // m/s
  maxSpeed: 22, // m/s
  accel: 0.075, // m/s^2
  clearTime: 2.6, // seconds of empty road before the first wave arrives
  scoreEvery: 100, // milestone flash + chime (like the 100 point achievement)
  nightEvery: 700, // night falls every 700 m, like Chrome's invertDistance
  nightDuration: 12, // seconds of night per cycle

  // --- Dino physics -------------------------------------------------------
  jumpVelocity: 12.4, // m/s  -> apex = v^2 / 2g = 2.26 m, air time = 0.73 s
  gravity: 34, // m/s^2
  fastFall: -15, // m/s  (Down in the air drops the dino quickly)
  laneSmoothRate: 19, // how snappy lane changes are (higher = snappier)
  duckFactor: 0.54, // model squash while ducking

  // --- Collision boxes (half extents unless noted) ------------------------
  dino: {
    halfWidth: 0.27,
    standHeight: 1.22,
    duckHeight: 0.58,
    halfDepth: 0.5,
    centerZ: -0.18, // the big head/snout is in front, the tail sticks out behind
  },

  // --- Rendering ------------------------------------------------------------
  fov: 55,
  fogNear: 55,
  fogFar: 178,

  // --- Camera views (over the shoulder) ------------------------------------
  // offset: camera position relative to the dino's lane position.
  // look: point the camera looks at (x is multiplied by the dino's x).
  views: [
    {
      id: "close",
      label: "CLOSE",
      short: "CAM 1/3 CLOSE",
      fov: 64,
      offset: { x: 0.72, y: 1.85, z: 3.35 },
      look: { x: 0.82, y: 0.95, z: -9, xOffset: 0.12 },
      followX: 0.92, // how strongly the camera tracks the dino's lane
      bob: 0.035,
      near: 0.2,
    },
    {
      id: "chase",
      label: "CHASE",
      short: "CAM 2/3 CHASE",
      fov: 54,
      offset: { x: 0.55, y: 4.3, z: 8.6 },
      look: { x: 0.62, y: 0.6, z: -11, xOffset: 0.0 },
      followX: 0.62,
      bob: 0.03,
      near: 0.3,
    },
    {
      id: "high",
      label: "HIGH",
      short: "CAM 3/3 HIGH",
      fov: 46,
      offset: { x: 0.0, y: 17.5, z: 16.5 },
      look: { x: 0.3, y: 0.0, z: -17, xOffset: 0.0 },
      followX: 0.32,
      bob: 0.02,
      near: 0.4,
    },
  ],
};

/** Speed after travelling `distance` metres of accelerating run. */
export function speedAtDistance(distance, startSpeed = CFG.startSpeed, maxSpeed = CFG.maxSpeed, accel = CFG.accel) {
  return Math.min(maxSpeed, Math.sqrt(startSpeed * startSpeed + 2 * accel * Math.max(0, distance)));
}

/** X coordinate of a lane centre (lane 0 = left, 1 = middle, 2 = right). */
export function laneX(lane) {
  return (lane - 1) * CFG.laneWidth;
}

/** Clamp a lane index to the 3 roads (0 = left, 1 = middle, 2 = right). */
export function clampLane(lane) {
  return Math.max(0, Math.min(CFG.lanes - 1, lane));
}
