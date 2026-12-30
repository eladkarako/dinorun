import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Helpers for building chunky voxel models out of merged boxes, so one model
 * costs one draw call instead of a dozen.
 */

/** Single box geometry placed (and optionally rotated) in model space. */
export function boxAt(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) {
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  }
  geometry.translate(x, y, z);
  return geometry;
}

/** Merge a list of box descriptors into one BufferGeometry. */
export function mergeBoxes(descriptors) {
  const parts = descriptors.map((d) => boxAt(d[0], d[1], d[2], d[3] || 0, d[4] || 0, d[5] || 0, d[6] || 0, d[7] || 0, d[8] || 0));
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged;
}

/**
 * Merge boxes into one geometry with per-box grayscale vertex colours.
 * Descriptor: [w, h, d, x, y, z, rx, ry, rz, shade] (shade defaults to 1).
 * Lets one material (tinted day/night by the Palette) colour a whole model.
 */
export function mergeColoredBoxes(descriptors) {
  const parts = descriptors.map((d) => {
    const geometry = boxAt(d[0], d[1], d[2], d[3] || 0, d[4] || 0, d[5] || 0, d[6] || 0, d[7] || 0, d[8] || 0);
    const shade = d[9] === undefined ? 1 : d[9];
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    colors.fill(shade);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geometry;
  });
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged;
}

/** Recursively enable shadow casting/receiving on a mesh hierarchy. */
export function setShadows(object, cast = true, receive = true) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}
