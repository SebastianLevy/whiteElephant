// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  GAME_RULE_KEYS,
  PRESET_ORDER,
  RULE_PRESETS,
  canChainForever,
  describeRuleChanges,
  describeRules,
  maxTimesRobbedHelp,
  detectPreset,
  normalizeRules,
  validateRules,
} from '../rules';
import type { Rules } from '../types';

const rules = (over: Partial<Rules> = {}): Rules => ({ ...DEFAULT_RULES, ...over });

describe('defaults', () => {
  it('match §2.2', () => {
    expect(DEFAULT_RULES).toEqual({
      stealLimit: 3,
      stealBack: 'turn',
      oncePerGiftPerTurn: true,
      maxStealsPerTurn: null,
      maxTimesRobbed: null,
      finalRound: 'singleSwap',
      finalRespectsFreeze: true,
      ownGift: 'warn',
      priceLimit: '',
      theme: '',
    });
  });

  it('presets are complete game-rule objects in the documented order', () => {
    expect(PRESET_ORDER).toEqual(['classic', 'yankee', 'dirtySanta', 'speed', 'chaos']);
    for (const id of PRESET_ORDER) expect(Object.keys(RULE_PRESETS[id].rules).sort()).toEqual([...GAME_RULE_KEYS].sort());
    expect(RULE_PRESETS.speed.rules).toMatchObject({ stealLimit: 2, maxStealsPerTurn: 1, finalRound: 'off' });
    expect(RULE_PRESETS.chaos.rules).toMatchObject({ stealLimit: null, oncePerGiftPerTurn: false, stealBack: 'turn' });
  });
});

describe('detectPreset', () => {
  it('detects every preset', () => {
    for (const id of PRESET_ORDER) expect(detectPreset(rules(RULE_PRESETS[id].rules))).toBe(id);
  });

  it('defaults are Classic', () => {
    expect(detectPreset(DEFAULT_RULES)).toBe('classic');
  });

  it('ignores price, theme and ownGift', () => {
    expect(detectPreset(rules({ ...RULE_PRESETS.speed.rules, priceLimit: '$20', theme: 'Cozy', ownGift: 'allow' }))).toBe(
      'speed',
    );
  });

  it('a modified game key gives custom', () => {
    expect(detectPreset(rules({ stealLimit: 4 }))).toBe('custom');
    expect(detectPreset(rules({ ...RULE_PRESETS.chaos.rules, finalRespectsFreeze: false }))).toBe('custom');
  });
});

describe('validateRules', () => {
  it.each([0, 21, 2.5, -1, Number.NaN, '3'])('rejects stealLimit %s', (v) => {
    expect(validateRules({ stealLimit: v as number })?.code).toBe('INVALID_RULES');
  });

  it('rejects out-of-range turn caps and robbed limits', () => {
    expect(validateRules({ maxStealsPerTurn: 0 })?.code).toBe('INVALID_RULES');
    expect(validateRules({ maxTimesRobbed: 21 })?.code).toBe('INVALID_RULES');
  });

  it('rejects bad enums and types', () => {
    expect(validateRules({ stealBack: 'never' as Rules['stealBack'] })?.code).toBe('INVALID_RULES');
    expect(validateRules({ finalRound: 'double' as Rules['finalRound'] })?.code).toBe('INVALID_RULES');
    expect(validateRules({ ownGift: 'block' as Rules['ownGift'] })?.code).toBe('INVALID_RULES');
    expect(validateRules({ oncePerGiftPerTurn: 'yes' as unknown as boolean })?.code).toBe('INVALID_RULES');
    expect(validateRules({ priceLimit: 20 as unknown as string })?.code).toBe('INVALID_RULES');
  });

  it('rejects unknown keys and non-objects', () => {
    expect(validateRules({ bogus: 1 } as Partial<Rules>)?.code).toBe('INVALID_RULES');
    expect(validateRules(null as unknown as Partial<Rules>)?.code).toBe('INVALID_RULES');
    expect(validateRules([] as unknown as Partial<Rules>)?.code).toBe('INVALID_RULES');
  });

  it('accepts bounds, null and full rules', () => {
    expect(validateRules({ stealLimit: 1 })).toBeNull();
    expect(validateRules({ stealLimit: 20, maxStealsPerTurn: null, maxTimesRobbed: 1 })).toBeNull();
    expect(validateRules(DEFAULT_RULES)).toBeNull();
    expect(validateRules({})).toBeNull();
  });
});

describe('normalizeRules', () => {
  it('trims and truncates strings and drops undefined', () => {
    const out = normalizeRules({ priceLimit: '  $20   or so, really quite a lot ', theme: `  ${'x'.repeat(70)} `, stealLimit: undefined });
    expect(out.priceLimit).toBe('$20 or so, really qu');
    expect(out.theme).toHaveLength(60);
    expect('stealLimit' in out).toBe(false);
  });

  it('passes other keys through', () => {
    expect(normalizeRules({ stealLimit: null, finalRound: 'chain' })).toEqual({ stealLimit: null, finalRound: 'chain' });
  });
});

describe('describeRules', () => {
  it('gives the default bullets', () => {
    expect(describeRules(DEFAULT_RULES, 'Maya')).toEqual([
      'Freezes after 3 steals',
      'Each gift once per turn',
      'Final swap for Maya',
    ]);
  });

  it('falls back to player 1', () => {
    expect(describeRules(DEFAULT_RULES).at(-1)).toBe('Final swap for player 1');
  });

  it('covers every variant in order', () => {
    expect(
      describeRules(
        rules({ stealLimit: null, oncePerGiftPerTurn: false, stealBack: 'immediate', maxStealsPerTurn: 1, maxTimesRobbed: 2, finalRound: 'chain' }),
        'Ann',
      ),
    ).toEqual([
      'Never freezes',
      'No instant steal-backs',
      'Max 1 steal per turn',
      'Safe after losing 2 gifts until the final swap',
      'Final swap chain for Ann',
    ]);
    expect(describeRules(rules({ stealLimit: 1, oncePerGiftPerTurn: false, stealBack: 'turn', maxStealsPerTurn: 2, maxTimesRobbed: 1, finalRound: 'off' }))).toEqual([
      'Freezes after 1 steal',
      'No stealing back this turn',
      'Max 2 steals per turn',
      'Safe after losing 1 gift',
      'No final swap',
    ]);
    expect(describeRules(rules({ oncePerGiftPerTurn: false, stealBack: 'off' }))[1]).toBe('Steal-backs allowed');
  });

  it('shows the non-default "thaw" rule whenever it can matter', () => {
    expect(describeRules(rules({ finalRespectsFreeze: false }), 'Ann')).toEqual([
      'Freezes after 3 steals',
      'Each gift once per turn',
      'Final swap for Ann',
      'Frozen gifts thaw for the final swap',
    ]);
    // No final round, or nothing ever freezes: the rule can't matter, so it stays hidden.
    expect(describeRules(rules({ finalRespectsFreeze: false, finalRound: 'off' }))).not.toContain(
      'Frozen gifts thaw for the final swap',
    );
    expect(describeRules(rules({ finalRespectsFreeze: false, stealLimit: null }))).not.toContain(
      'Frozen gifts thaw for the final swap',
    );
    // The default ("stay frozen") is implicit.
    expect(describeRules(DEFAULT_RULES).some((l) => l.startsWith('Frozen gifts'))).toBe(false);
  });

  it('qualifies the safe-after rule when there is a final round', () => {
    expect(describeRules(rules({ maxTimesRobbed: 1 }))).toContain('Safe after losing 1 gift until the final swap');
    expect(describeRules(rules({ maxTimesRobbed: 1, finalRound: 'off' }))).toContain('Safe after losing 1 gift');
  });
});

describe('maxTimesRobbedHelp', () => {
  it('says protection ends at the final swap', () => {
    expect(maxTimesRobbedHelp(null, 'singleSwap')).toBe('Anyone can be stolen from, any number of times.');
    expect(maxTimesRobbedHelp(2, 'chain')).toBe(
      "Someone who has lost 2 gifts to steals can't be stolen from again until the final swap.",
    );
    expect(maxTimesRobbedHelp(1, 'off')).toBe("Someone who has lost 1 gift to steals can't be stolen from again.");
  });
});

describe('describeRuleChanges', () => {
  it('describes only the changed lines, deduplicated', () => {
    expect(describeRuleChanges({ stealLimit: 2 }, DEFAULT_RULES, 'Ann')).toEqual(['Freezes after 2 steals']);
    expect(describeRuleChanges({ oncePerGiftPerTurn: false, stealBack: 'off' }, DEFAULT_RULES)).toEqual(['Steal-backs allowed']);
    expect(describeRuleChanges({ maxStealsPerTurn: null, finalRespectsFreeze: false }, DEFAULT_RULES)).toEqual([
      'No limit on steals per turn',
      'Frozen gifts thaw for the final swap',
    ]);
  });
});

describe('canChainForever', () => {
  const unlimited = rules({ stealBack: 'off', oncePerGiftPerTurn: false, stealLimit: null, maxStealsPerTurn: null });

  it('is true only when every limit is off', () => {
    expect(canChainForever(unlimited)).toBe(true);
    expect(canChainForever({ ...unlimited, stealBack: 'immediate' })).toBe(true);
    expect(canChainForever({ ...unlimited, stealBack: 'turn' })).toBe(false);
    expect(canChainForever({ ...unlimited, oncePerGiftPerTurn: true })).toBe(false);
    expect(canChainForever({ ...unlimited, stealLimit: 5 })).toBe(false);
    expect(canChainForever({ ...unlimited, maxStealsPerTurn: 3 })).toBe(false);
    expect(canChainForever(DEFAULT_RULES)).toBe(false);
    expect(canChainForever(rules(RULE_PRESETS.chaos.rules))).toBe(false);
    // A safe-after limit bounds a turn at players × N steals.
    expect(canChainForever({ ...unlimited, maxTimesRobbed: 1 })).toBe(false);
  });
});
