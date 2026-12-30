import * as THREE from "three";

/**
 * Day / night palette blending.
 *
 * Every lit material in the scene registers a day colour and a night colour
 * here. The day cycle then only has to move one number (mix: 0 = day,
 * 1 = night) and every material follows with a smooth two-tone fade - the 3D
 * cousin of Chrome's inverted night sprites.
 *
 * Accessibility: `setAccessibility({ contrast, colorblind })` re-derives every
 * registered colour from its original pair. High contrast pushes colours away
 * from mid-grey; the colour-blind friendly mode shifts greens / yellows toward
 * blue and reds / oranges toward amber, so the palette no longer relies on
 * red-green separation.
 */

/** Return an accessibility-adjusted copy of a THREE.Color. */
export function transformAccessibleColor(color, mode) {
  const out = color.clone();
  if (!mode || (!mode.contrast && !mode.colorblind)) return out;
  const hsl = { h: 0, s: 0, l: 0 };
  out.getHSL(hsl);
  let { h, s, l } = hsl;
  if (mode.colorblind && s > 0.12) {
    const deg = h * 360;
    if (deg >= 45 && deg <= 185) {
      // greens / yellows -> blue
      h = 212 / 360;
      s = Math.min(1, s * 0.9 + 0.22);
    } else if (deg >= 330 || deg < 45) {
      // reds / oranges -> amber
      h = 30 / 360;
      s = Math.min(1, s * 1.15 + 0.15);
    }
  }
  if (mode.contrast) {
    l = Math.max(0, Math.min(1, 0.5 + (l - 0.5) * 1.45));
    s = Math.min(1, s * 1.1);
  }
  out.setHSL(((h % 1) + 1) % 1, s, l);
  return out;
}

export class Palette {
  constructor() {
    this.entries = [];
    this.mix = 0;
    this.mode = { contrast: false, colorblind: false };
  }

  refreshEntry(entry) {
    entry.day.copy(transformAccessibleColor(entry.baseDay, this.mode));
    entry.night.copy(transformAccessibleColor(entry.baseNight, this.mode));
  }

  /** Register a material's day/night colours (mutates and returns material). */
  register(material, dayHex, nightHex) {
    const entry = {
      material,
      baseDay: new THREE.Color(dayHex),
      baseNight: new THREE.Color(nightHex),
      day: new THREE.Color(),
      night: new THREE.Color(),
    };
    this.refreshEntry(entry);
    material.color.copy(entry.day);
    this.entries.push(entry);
    this.applyEntry(entry);
    return material;
  }

  /** Create a registered MeshLambertMaterial. */
  lambert(dayHex, nightHex, options = {}) {
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff, ...options });
    return this.register(material, dayHex, nightHex);
  }

  /** Create a registered MeshBasicMaterial. */
  basic(dayHex, nightHex, options = {}) {
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff, ...options });
    return this.register(material, dayHex, nightHex);
  }

  /** Switch the accessibility palette transform and refresh all materials. */
  setAccessibility(mode = {}) {
    this.mode = { contrast: !!mode.contrast, colorblind: !!mode.colorblind };
    for (const entry of this.entries) {
      this.refreshEntry(entry);
      this.applyEntry(entry);
    }
  }

  applyEntry(entry) {
    entry.material.color.lerpColors(entry.day, entry.night, this.mix);
  }

  setMix(mix) {
    if (Math.abs(mix - this.mix) < 1e-5) return;
    this.mix = mix;
    for (const entry of this.entries) this.applyEntry(entry);
  }
}

/** Blend two THREE.Color instances and return target. */
export function mixColor(target, day, night, t) {
  return target.lerpColors(day, night, t);
}
