/**
 * Project-wide guards (lead):
 * - every source module can be imported without throwing (no eager module-scope work; SPEC B5);
 * - engine sources never touch ambient time, randomness or browser globals (SPEC §3, §10).
 */
import { describe, expect, it } from 'vitest';

const modules = import.meta.glob([
  '../engine/*.ts',
  '../store/*.ts',
  '../hooks/*.ts',
  '../lib/*.ts',
  '../components/**/*.{ts,tsx}',
  '../app/*.{ts,tsx}',
  '!**/__tests__/**',
  '!**/*.test.{ts,tsx}',
]);

const engineSources = import.meta.glob<string>('../engine/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('source modules', () => {
  it('finds the expected modules', () => {
    expect(Object.keys(modules).length).toBeGreaterThan(40);
  });

  it.each(Object.keys(modules))('%s imports without throwing', async (path) => {
    const load = modules[path];
    expect(load).toBeTypeOf('function');
    await expect(load?.()).resolves.toBeTypeOf('object');
  });
});

describe('engine purity', () => {
  const forbidden = /\b(?:Math\.random|Date|crypto|window|document|navigator)\b/;

  it.each(Object.entries(engineSources))('%s uses no ambient time, randomness or browser globals', (_path, source) => {
    const hits = source
      .split('\n')
      .map((line, i) => ({ line: i + 1, text: line.trim() }))
      .filter(({ text }) => forbidden.test(text));
    expect(hits).toEqual([]);
  });
});
