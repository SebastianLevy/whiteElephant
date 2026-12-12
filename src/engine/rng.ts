/**
 * Seeded randomness. The engine never draws ambient randomness: every random choice
 * (shuffles) comes from a seed stored in an event, so replaying the log is deterministic.
 */

/** Deterministic PRNG (mulberry32). Returns a generator of floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle driven by mulberry32(seed). Never mutates `items`. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const next = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

/** Deterministic integer in [minIncl, maxIncl]. */
export function seededInt(seed: number, minIncl: number, maxIncl: number): number {
  const lo = Math.ceil(Math.min(minIncl, maxIncl));
  const hi = Math.floor(Math.max(minIncl, maxIncl));
  if (hi <= lo) return lo;
  return lo + Math.floor(mulberry32(seed)() * (hi - lo + 1));
}
