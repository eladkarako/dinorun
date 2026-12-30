import * as THREE from "three";
import { mergeColoredBoxes } from "./boxUtil.js";

/**
 * Voxel cacti - the classic saguaro silhouettes from the 2D game, now built
 * from boxes. Every size has a handful of cached variants (arms on the left,
 * right, both sides, at different heights).
 */
export const CACTUS_SPECS = {
  small: { height: 0.8, halfWidth: 0.3, halfDepth: 0.14, spacing: 0.5 },
  large: { height: 1.62, halfWidth: 0.36, halfDepth: 0.19, spacing: 0.68 },
};

function buildCactus(size, variant) {
  const large = size === "large";
  const H = CACTUS_SPECS[size].height;
  const tw = large ? 0.34 : 0.22; // trunk width/depth
  const capW = tw * 0.72;
  const armW = large ? 0.2 : 0.14;
  const armD = armW;
  const connH = large ? 0.18 : 0.13;
  const gap = large ? 0.17 : 0.13; // free space between trunk and arm
  const armX = tw / 2 + gap + armW / 2;
  const connW = gap + armW / 2 + 0.02;
  const connX = tw / 2 + connW / 2 - 0.02;
  const boxes = [];

  // trunk (with a slightly narrower cap for a stepped voxel top)
  const bodyH = H - (large ? 0.1 : 0.07);
  boxes.push([tw, bodyH, tw, 0, bodyH / 2, 0]);
  boxes.push([capW, H - bodyH, capW, 0, bodyH + (H - bodyH) / 2, 0]);

  // dark vertical ribs on the two visible faces
  const ribH = bodyH * 0.78;
  const ribW = large ? 0.035 : 0.028;
  for (const side of [-1, 1]) {
    boxes.push([ribW, ribH, 0.012, side * tw * 0.2, bodyH * 0.46, tw / 2 + 0.004, 0, 0, 0, 0.72]);
    boxes.push([0.012, ribH, ribW, tw / 2 + 0.004, bodyH * 0.46, side * tw * 0.2, 0, 0, 0, 0.72]);
  }

  // arm patterns: [leftArm, rightArm] where each entry is null or [baseY, armHeight]
  const lowY = large ? 0.62 : 0.33;
  const highY = large ? 0.86 : 0.45;
  const lowH = large ? 0.5 : 0.26;
  const highH = large ? 0.56 : 0.3;
  const patterns = [
    [[lowY, highH - 0.04], null],
    [null, [lowY + 0.02, lowH + 0.04]],
    [[lowY, lowH + 0.02], [highY - 0.06, highH]],
    [[highY - 0.08, highH + 0.02], [lowY + 0.03, lowH]],
    [[lowY + 0.05, lowH + 0.06], null],
    [[lowY, lowH], [lowY + 0.06, lowH + 0.05]],
  ];
  const pattern = patterns[variant % patterns.length];
  pattern.forEach((arm, index) => {
    if (!arm) return;
    const side = index === 0 ? -1 : 1;
    const [baseY, armH] = arm;
    const topY = baseY + armH;
    // keep arm tops under the trunk top
    const clampedH = Math.min(armH, H - 0.04 - baseY);
    const connY = baseY;
    boxes.push([connW, connH, armD, side * connX, connY, 0]);
    boxes.push([armW, clampedH, armD, side * armX, connY - connH / 2 + clampedH / 2, 0]);
  });

  return mergeColoredBoxes(boxes);
}

export class CactusKit {
  constructor(palette, dayColor = "#525252", nightColor = "#e9e9e9") {
    this.material = palette.lambert(dayColor, nightColor, { vertexColors: true });
    this.cache = new Map();
  }

  getGeometry(size, variant) {
    const key = `${size}:${variant}`;
    if (!this.cache.has(key)) this.cache.set(key, buildCactus(size, variant));
    return this.cache.get(key);
  }

  create(size, variant) {
    const mesh = new THREE.Mesh(this.getGeometry(size, variant % 6), this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    return mesh;
  }
}
