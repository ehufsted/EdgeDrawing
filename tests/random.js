// Seeded pseudo-randomness for the harness's fixtures (mkRand in runner.js).
//
// The app itself uses none: it is deterministic by design, which is what lets
// the harness use "output is byte-identical" as an acceptance criterion. The
// fixtures are seeded so a test draws the same shapes every run; changing this
// function, or how many times a test draws from it, changes those shapes.
//
// mulberry32: fast, small state, good enough distribution. (Copied from
// PaintByNumbers' src/shim.)

/**
 * @param {number} seed  any integer; the same seed always gives the same stream
 * @returns {() => number} successive values in [0, 1)
 */
export function mulberry32(seed) {
  let a = (seed >>> 0) + 0x6d2b79f5;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
