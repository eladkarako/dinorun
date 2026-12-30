/**
 * Small seedable PRNG (mulberry32). Seeded runs make the obstacle generator
 * testable and reproducible (`?seed=123`); normal play uses a time seed.
 */
export function createRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** float in [min, max) */
    range: (min, max) => min + (max - min) * next(),
    /** integer in [min, max] (inclusive) */
    int: (min, max) => Math.floor(min + (max - min + 1) * next()),
    pick: (array) => array[Math.floor(next() * array.length)],
    chance: (probability) => next() < probability,
    /** entries: [[value, weight], ...] */
    weighted(entries) {
      let total = 0;
      for (const entry of entries) total += entry[1];
      let roll = next() * total;
      for (const entry of entries) {
        roll -= entry[1];
        if (roll <= 0) return entry[0];
      }
      return entries[entries.length - 1][0];
    },
  };
}
