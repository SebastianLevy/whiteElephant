// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mulberry32, seededInt, seededShuffle } from '../rng';

describe('mulberry32', () => {
  it('is deterministic per seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 50 }, () => a());
    const ys = Array.from({ length: 50 }, () => b());
    expect(xs).toEqual(ys);
  });

  it('gives different sequences for different seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(Array.from({ length: 5 }, () => a())).not.toEqual(Array.from({ length: 5 }, () => b()));
  });

  it('outputs lie in [0, 1)', () => {
    for (const seed of [0, 1, 7, 0xffffffff, -5, 123456789]) {
      const next = mulberry32(seed);
      for (let i = 0; i < 2000; i++) {
        const x = next();
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(1);
      }
    }
  });

  it('tolerates non-finite seeds deterministically', () => {
    expect(mulberry32(Number.NaN)()).toBe(mulberry32(0)());
  });
});

describe('seededShuffle', () => {
  const items = Array.from({ length: 20 }, (_, i) => `p${i + 1}`);

  it('is deterministic per seed', () => {
    expect(seededShuffle(items, 99)).toEqual(seededShuffle(items, 99));
  });

  it('returns a permutation and never mutates the input', () => {
    const copy = [...items];
    const out = seededShuffle(items, 5);
    expect(items).toEqual(copy);
    expect(out).not.toBe(items);
    expect([...out].sort()).toEqual([...items].sort());
  });

  it('differs across seeds', () => {
    const results = new Set([1, 2, 3, 4, 5].map((seed) => seededShuffle(items, seed).join(',')));
    expect(results.size).toBeGreaterThan(1);
  });

  it('handles empty and single-item lists', () => {
    expect(seededShuffle([], 3)).toEqual([]);
    expect(seededShuffle(['a'], 3)).toEqual(['a']);
  });

  it('reaches every position for the first item across seeds', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 200; seed++) seen.add(seededShuffle(['a', 'b', 'c', 'd'], seed).indexOf('a'));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('seededInt', () => {
  it('is deterministic and inclusive of both bounds', () => {
    expect(seededInt(10, 1, 6)).toBe(seededInt(10, 1, 6));
    const seen = new Set<number>();
    for (let seed = 0; seed < 500; seed++) {
      const n = seededInt(seed, 1, 6);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
      seen.add(n);
    }
    expect(seen.size).toBe(6);
  });

  it('returns the bound when the range is a single value', () => {
    expect(seededInt(3, 4, 4)).toBe(4);
  });
});
