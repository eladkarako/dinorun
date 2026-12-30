import * as THREE from "three";
import { mergeColoredBoxes } from "./boxUtil.js";

/**
 * Voxel pterodactyl. Flies towards the player (+z) with two chunky flapping
 * wings, a long beak and a swept-back head crest.
 * Origin is the centre of the body.
 */
export const PTERO_SPEC = { halfWidth: 0.27, halfHeight: 0.21, halfDepth: 0.43, centerZ: 0.07 };

export function createPteroFactory(palette) {
  const bodyMaterial = palette.lambert("#585858", "#ededed", { vertexColors: true });
  const eyeMaterial = palette.lambert("#f7f7f7", "#1a1d26");

  const bodyGeometry = mergeColoredBoxes([
    // torso
    [0.36, 0.28, 0.58, 0, 0, 0, 0, 0, 0, 1],
    // chest
    [0.3, 0.16, 0.22, 0, -0.09, 0.12, 0, 0, 0, 0.85],
    // neck + head
    [0.22, 0.2, 0.2, 0, 0.08, 0.3, 0, 0, 0, 1],
    [0.25, 0.21, 0.22, 0, 0.12, 0.42, 0, 0, 0, 1],
    // beak
    [0.13, 0.11, 0.36, 0, 0.09, 0.66, 0, 0, 0, 0.82],
    [0.09, 0.08, 0.14, 0, 0.115, 0.84, 0, 0, 0, 0.62],
    // crest sweeping up and back
    [0.08, 0.34, 0.12, 0, 0.3, 0.3, -0.85, 0, 0, 1],
    // tail
    [0.14, 0.12, 0.32, 0, 0.0, -0.42, 0, 0, 0, 0.88],
    [0.09, 0.08, 0.18, 0, 0.01, -0.62, 0, 0, 0, 0.8],
    // little feet tucked under
    [0.1, 0.1, 0.2, -0.11, -0.17, -0.12, 0.4, 0, 0, 0.7],
    [0.1, 0.1, 0.2, 0.11, -0.17, -0.12, 0.4, 0, 0, 0.7],
  ]);

  const eyeGeometry = mergeColoredBoxes([
    [0.03, 0.07, 0.07, -0.135, 0.15, 0.42],
    [0.03, 0.07, 0.07, 0.135, 0.15, 0.42],
  ]);

  const wingGeometryFor = (side) => {
    const s = side; // -1 left, +1 right
    const boxes = [
      [0.5, 0.075, 0.46, s * 0.25, 0, 0.0, 0, 0, 0, 1],
      [0.4, 0.065, 0.36, s * 0.66, 0.0, -0.06, 0, 0, 0, 0.92],
      [0.3, 0.055, 0.24, s * 0.95, 0.0, -0.14, 0, 0, 0, 0.84],
      // leading edge ridge
      [0.46, 0.06, 0.09, s * 0.25, 0.05, 0.19, 0, 0, 0, 1.02],
    ];
    return mergeColoredBoxes(boxes);
  };
  const wingGeometryL = wingGeometryFor(-1);
  const wingGeometryR = wingGeometryFor(1);

  const factory = {
    create() {
      const group = new THREE.Group();
      group.name = "ptero";

      const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
      body.castShadow = true;
      group.add(body);

      const eyes = new THREE.Mesh(eyeGeometry, eyeMaterial);
      group.add(eyes);

      const wingL = new THREE.Mesh(wingGeometryL, bodyMaterial);
      wingL.castShadow = true;
      wingL.position.set(-0.15, 0.07, 0.05);
      group.add(wingL);

      const wingR = new THREE.Mesh(wingGeometryR, bodyMaterial);
      wingR.castShadow = true;
      wingR.position.set(0.15, 0.07, 0.05);
      group.add(wingR);

      return { group, body, wingL, wingR };
    },
  };
  return factory;
}
