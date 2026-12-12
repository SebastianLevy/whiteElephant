import { engineError } from './errors';
import { normalizeText } from './guards';
import type { EngineError, GameRuleKey, GameRules, PresetId, Rules } from './types';

/** The seven keys that change how the game plays (§2.2). Presets, detectPreset and 'rules' moves use only these. */
export const GAME_RULE_KEYS: readonly GameRuleKey[] = [
  'stealLimit',
  'stealBack',
  'oncePerGiftPerTurn',
  'maxStealsPerTurn',
  'maxTimesRobbed',
  'finalRound',
  'finalRespectsFreeze',
];

/** Default game-rule values (§2.2). Shared base for DEFAULT_RULES and every preset. Treat as read-only. */
export const DEFAULT_GAME_RULES: GameRules = {
  stealLimit: 3,
  stealBack: 'turn',
  oncePerGiftPerTurn: true,
  maxStealsPerTurn: null,
  maxTimesRobbed: null,
  finalRound: 'singleSwap',
  finalRespectsFreeze: true,
};

/** A fresh game's rules (§2.2). Treat as read-only; copy before changing. */
export const DEFAULT_RULES: Rules = {
  ...DEFAULT_GAME_RULES,
  ownGift: 'warn',
  priceLimit: '',
  theme: '',
};

/** Rule presets (§2.2). Each `rules` is a complete GameRules object. Treat as read-only. */
export const RULE_PRESETS: Record<PresetId, { label: string; blurb: string; rules: GameRules }> = {
  classic: {
    label: 'Classic',
    blurb: 'Freeze after 3 steals, one final swap.',
    rules: { ...DEFAULT_GAME_RULES },
  },
  yankee: {
    label: 'Yankee Swap',
    blurb: 'Classic, but the final turn can chain.',
    rules: { ...DEFAULT_GAME_RULES, finalRound: 'chain' },
  },
  dirtySanta: {
    label: 'Dirty Santa',
    blurb: 'Gifts freeze after 2 steals.',
    rules: { ...DEFAULT_GAME_RULES, stealLimit: 2 },
  },
  speed: {
    label: 'Speed round',
    blurb: 'One steal per turn, no final swap.',
    rules: { ...DEFAULT_GAME_RULES, stealLimit: 2, maxStealsPerTurn: 1, finalRound: 'off' },
  },
  chaos: {
    label: 'Chaos',
    blurb: 'No freezing, steal anything, chain at the end.',
    // stealBack stays 'turn', so chains still end.
    rules: { ...DEFAULT_GAME_RULES, stealLimit: null, oncePerGiftPerTurn: false, finalRound: 'chain' },
  },
};

export const PRESET_ORDER: readonly PresetId[] = ['classic', 'yankee', 'dirtySanta', 'speed', 'chaos'];

/** Every key of `Rules`, game rules first. */
export const RULE_KEYS: readonly (keyof Rules)[] = [...GAME_RULE_KEYS, 'ownGift', 'priceLimit', 'theme'];

/** Bounds for the numeric rule steppers (§2.2). */
export const RULE_NUMBER_MIN = 1;
export const RULE_NUMBER_MAX = 20;
export const PRICE_LIMIT_MAX = 20;
export const THEME_MAX = 60;

/** Compares game-rule keys only; returns the matching preset id or 'custom'. */
export function detectPreset(r: Rules): PresetId | 'custom' {
  for (const id of PRESET_ORDER) {
    const preset = RULE_PRESETS[id].rules;
    if (GAME_RULE_KEYS.every((k) => preset[k] === r[k])) return id;
  }
  return 'custom';
}

const ENUMS = {
  stealBack: ['off', 'immediate', 'turn'],
  finalRound: ['off', 'singleSwap', 'chain'],
  ownGift: ['allow', 'warn'],
} as const;

const LABELS: Record<keyof Rules, string> = {
  stealLimit: 'Freeze limit',
  stealBack: 'Steal-back rule',
  oncePerGiftPerTurn: 'Once-per-turn rule',
  maxStealsPerTurn: 'Steals per turn',
  maxTimesRobbed: 'Safe-after limit',
  finalRound: 'Final round',
  finalRespectsFreeze: 'Final-round freeze rule',
  ownGift: 'Own-gift note',
  priceLimit: 'Price limit',
  theme: 'Gift theme',
};

function isRuleNumber(v: unknown): boolean {
  return v === null || (typeof v === 'number' && Number.isInteger(v) && v >= RULE_NUMBER_MIN && v <= RULE_NUMBER_MAX);
}

function isRuleKey(k: string): k is keyof Rules {
  return (RULE_KEYS as readonly string[]).includes(k);
}

/** Ints in range (1–20) or null, valid enums, booleans, strings, no unknown keys. Returns INVALID_RULES or null. */
export function validateRules(partial: Partial<Rules>): EngineError | null {
  const raw: unknown = partial;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return engineError('INVALID_RULES', 'House rules must be a set of settings.');
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isRuleKey(key)) return engineError('INVALID_RULES', `"${key}" isn't a house rule.`);
    if (value === undefined) continue;
    let ok = false;
    switch (key) {
      case 'stealLimit':
      case 'maxStealsPerTurn':
      case 'maxTimesRobbed':
        ok = isRuleNumber(value);
        if (!ok) {
          return engineError(
            'INVALID_RULES',
            `${LABELS[key]} must be a whole number from ${RULE_NUMBER_MIN} to ${RULE_NUMBER_MAX}, or no limit.`,
          );
        }
        break;
      case 'stealBack':
      case 'finalRound':
      case 'ownGift':
        ok = (ENUMS[key] as readonly unknown[]).includes(value);
        break;
      case 'oncePerGiftPerTurn':
      case 'finalRespectsFreeze':
        ok = typeof value === 'boolean';
        break;
      case 'priceLimit':
      case 'theme':
        ok = typeof value === 'string';
        break;
    }
    if (!ok) return engineError('INVALID_RULES', `${LABELS[key]} has an invalid value.`);
  }
  return null;
}

/** Drops undefined keys; trims/truncates string fields (priceLimit ≤ 20, theme ≤ 60). Assumes validateRules passed. */
export function normalizeRules(partial: Partial<Rules>): Partial<Rules> {
  const out: Partial<Rules> = {};
  for (const key of RULE_KEYS) {
    const value = partial[key];
    if (value === undefined) continue;
    if (key === 'priceLimit' && typeof value === 'string') out.priceLimit = normalizeText(value, PRICE_LIMIT_MAX);
    else if (key === 'theme' && typeof value === 'string') out.theme = normalizeText(value, THEME_MAX);
    else Object.assign(out, { [key]: value });
  }
  return out;
}

/**
 * True when nothing stops a steal chain from going on forever (§2.1). A safe-after limit
 * (`maxTimesRobbed`) also bounds chains: every regular-play steal raises the victim's
 * `timesRobbed`, which never goes down, so there can be at most players × N steals.
 */
export function canChainForever(r: Rules): boolean {
  return (
    r.stealBack !== 'turn' &&
    !r.oncePerGiftPerTurn &&
    r.stealLimit === null &&
    r.maxStealsPerTurn === null &&
    r.maxTimesRobbed === null
  );
}

/**
 * Help text for the safe-after (`maxTimesRobbed`) setting. Protection is regular play only (§2.4),
 * so the copy says so whenever there is a final round.
 */
export function maxTimesRobbedHelp(n: number | null, finalRound: Rules['finalRound']): string {
  if (n === null) return 'Anyone can be stolen from, any number of times.';
  const base = `Someone who has lost ${plural(n, 'gift')} to steals can't be stolen from again`;
  return finalRound === 'off' ? `${base}.` : `${base} until the final swap.`;
}

function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The bullet for one of the five describeRules lines; keys that share a line map to the same text. */
type RuleLine = 'freeze' | 'stealBack' | 'turnCap' | 'robbed' | 'final' | 'finalFreeze';

function lineFor(key: GameRuleKey): RuleLine {
  switch (key) {
    case 'stealLimit':
      return 'freeze';
    case 'stealBack':
    case 'oncePerGiftPerTurn':
      return 'stealBack';
    case 'maxStealsPerTurn':
      return 'turnCap';
    case 'maxTimesRobbed':
      return 'robbed';
    case 'finalRound':
      return 'final';
    case 'finalRespectsFreeze':
      return 'finalFreeze';
  }
}

function lineText(line: RuleLine, r: Rules, first: string, forChange: boolean): string | null {
  switch (line) {
    case 'freeze':
      return r.stealLimit === null ? 'Never freezes' : `Freezes after ${plural(r.stealLimit, 'steal')}`;
    case 'stealBack':
      if (r.oncePerGiftPerTurn) return 'Each gift once per turn';
      if (r.stealBack === 'turn') return 'No stealing back this turn';
      if (r.stealBack === 'immediate') return 'No instant steal-backs';
      return 'Steal-backs allowed';
    case 'turnCap':
      if (r.maxStealsPerTurn !== null) return `Max ${plural(r.maxStealsPerTurn, 'steal')} per turn`;
      return forChange ? 'No limit on steals per turn' : null;
    case 'robbed':
      if (r.maxTimesRobbed !== null) {
        // Protection doesn't apply in the final round (§2.4); say so, or a swap looks like a bug.
        const until = r.finalRound === 'off' ? '' : ' until the final swap';
        return `Safe after losing ${plural(r.maxTimesRobbed, 'gift')}${until}`;
      }
      return forChange ? 'Nobody is ever safe' : null;
    case 'final':
      if (r.finalRound === 'singleSwap') return `Final swap for ${first}`;
      if (r.finalRound === 'chain') return `Final swap chain for ${first}`;
      return 'No final swap';
    case 'finalFreeze':
      if (forChange) {
        return r.finalRespectsFreeze ? 'Frozen gifts stay frozen in the final swap' : 'Frozen gifts thaw for the final swap';
      }
      // The non-default "thaw" rule is shown whenever it can matter, so a FROZEN badge on a
      // swappable gift in the final doesn't look like a bug. The default stays implicit.
      return !r.finalRespectsFreeze && r.finalRound !== 'off' && r.stealLimit !== null
        ? 'Frozen gifts thaw for the final swap'
        : null;
  }
}

const LINE_ORDER: readonly RuleLine[] = ['freeze', 'stealBack', 'turnCap', 'robbed', 'final', 'finalFreeze'];

/** Game-rule bullets in §5.8 order. Defaults: ["Freezes after 3 steals", "Each gift once per turn", "Final swap for {first}"]. */
export function describeRules(r: Rules, firstPlayerName?: string): string[] {
  const first = firstPlayerName || 'player 1';
  const out: string[] = [];
  for (const line of LINE_ORDER) {
    const text = lineText(line, r, first, false);
    if (text !== null) out.push(text);
  }
  return out;
}

/**
 * Bullets for the game-rule keys in `changes`, in describeRules order, read against `r` with
 * `changes` applied. Used by the 'rules' move narration ("House rules changed: …").
 */
export function describeRuleChanges(changes: Partial<GameRules>, r: Rules, firstPlayerName?: string): string[] {
  const merged: Rules = { ...r, ...changes };
  const first = firstPlayerName || 'player 1';
  const lines = new Set<RuleLine>();
  for (const key of GAME_RULE_KEYS) if (changes[key] !== undefined) lines.add(lineFor(key));
  const out: string[] = [];
  for (const line of LINE_ORDER) {
    if (!lines.has(line)) continue;
    const text = lineText(line, merged, first, true);
    if (text !== null) out.push(text);
  }
  return out;
}
