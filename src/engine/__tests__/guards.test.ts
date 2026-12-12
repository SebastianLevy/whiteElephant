// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isGameEvent, normalizeName, normalizeText, truncateUnits } from '../guards';

describe('isGameEvent', () => {
  it('accepts well-formed events of every type', () => {
    const ok: unknown[] = [
      { type: 'SET_TITLE', title: 'Swap', at: 1 },
      { type: 'ADD_PLAYER', name: 'Ann', at: 1 },
      { type: 'ADD_PLAYER', name: 'Ann', bringsGift: false, wrapping: 'red bag', at: 1 },
      { type: 'RENAME_PLAYER', playerId: 'p1', name: 'Anna', at: 1 },
      { type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true, at: 1 },
      { type: 'REMOVE_PLAYER', playerId: 'p1', removeGift: true, at: 1 },
      { type: 'ADD_GIFT', at: 1 },
      { type: 'ADD_GIFT', addedWithId: null, wrapping: 'box', at: 1 },
      { type: 'REMOVE_GIFT', giftId: 'g1', at: 1 },
      { type: 'SET_ORDER', order: ['p2', 'p1'], at: 1 },
      { type: 'SHUFFLE', seed: 12345, at: 1 },
      { type: 'SET_RULES', rules: { stealLimit: 2 }, at: 1 },
      { type: 'START_GAME', at: 0 },
      { type: 'OPEN', giftId: 'g1', label: 'Socks', emoji: '', at: 1 },
      { type: 'STEAL', giftId: 'g1', at: 1 },
      { type: 'DEFER_TURN', at: 1 },
      { type: 'FINAL_SWAP', giftId: 'g1', at: 1 },
      { type: 'FINAL_KEEP', at: 1 },
      { type: 'END_GAME', at: 1 },
      { type: 'EDIT_GIFT', giftId: 'g1', bringerId: null, at: 1 },
      { type: 'TRADE', giftA: 'g1', giftB: 'g2', at: 1 },
    ];
    for (const e of ok) expect(isGameEvent(e), JSON.stringify(e)).toBe(true);
  });

  it('rejects wrong field types', () => {
    expect(isGameEvent({ type: 'ADD_PLAYER', name: 5, at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'ADD_PLAYER', name: 'Ann', bringsGift: 'yes', at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'SET_ORDER', order: ['p1', 2], at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'SHUFFLE', seed: Number.NaN, at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'SET_RULES', rules: null, at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'SET_RULES', rules: [], at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'EDIT_GIFT', giftId: 'g1', bringerId: 3, at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'TRADE', giftA: 'g1', at: 1 })).toBe(false);
  });

  it('rejects unknown types and inherited names', () => {
    expect(isGameEvent({ type: 'EXPLODE', at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'toString', at: 1 })).toBe(false);
    expect(isGameEvent({ type: 'constructor', at: 1 })).toBe(false);
  });

  it('rejects a missing or non-numeric at', () => {
    expect(isGameEvent({ type: 'START_GAME' })).toBe(false);
    expect(isGameEvent({ type: 'START_GAME', at: '1' })).toBe(false);
    expect(isGameEvent({ type: 'START_GAME', at: Number.POSITIVE_INFINITY })).toBe(false);
  });

  it('rejects non-objects', () => {
    for (const x of [null, undefined, 1, 'START_GAME', [], [{ type: 'START_GAME', at: 1 }]]) expect(isGameEvent(x)).toBe(false);
  });
});

describe('normalizeName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeName('  Mary \t  Jane \n ')).toBe('Mary Jane');
  });

  it('truncates at 40', () => {
    const long = 'A'.repeat(50);
    expect(normalizeName(long)).toBe('A'.repeat(40));
    expect(normalizeName(`${'B'.repeat(39)} tail`)).toBe('B'.repeat(39));
  });

  it('returns empty for blank input', () => {
    expect(normalizeName('   \n ')).toBe('');
  });
});

describe('normalizeText / truncateUnits', () => {
  it('never splits a surrogate pair', () => {
    const s = `${'x'.repeat(7)}\u{1F381}`; // 7 + 2 units
    expect(truncateUnits(s, 8)).toBe('x'.repeat(7));
    expect(normalizeText('\u{1F9E6}\u{1F381}', 8)).toBe('\u{1F9E6}\u{1F381}');
  });

  it('truncates to max', () => {
    expect(normalizeText('abcdef', 3)).toBe('abc');
  });
});
