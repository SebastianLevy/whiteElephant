import type { LoggedEvent } from './types';

/** Max length of a player name after normalizing (E4). */
export const NAME_MAX = 40;

type Rec = Record<string, unknown>;

function isRecord(x: unknown): x is Rec {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

const isString = (v: unknown): v is string => typeof v === 'string';
const optString = (v: unknown) => v === undefined || typeof v === 'string';
const optBool = (v: unknown) => v === undefined || typeof v === 'boolean';
const optIdOrNull = (v: unknown) => v === undefined || v === null || typeof v === 'string';

/** Per-type field checks. Every key the reducer reads is checked; unknown extra keys are ignored. */
const SHAPES: Record<LoggedEvent['type'], (x: Rec) => boolean> = {
  SET_TITLE: (x) => isString(x.title),
  ADD_PLAYER: (x) => isString(x.name) && optBool(x.bringsGift) && optString(x.wrapping),
  RENAME_PLAYER: (x) => isString(x.playerId) && isString(x.name),
  SET_OFF_LIMITS: (x) => isString(x.playerId) && typeof x.offLimits === 'boolean',
  REMOVE_PLAYER: (x) => isString(x.playerId) && optBool(x.removeGift),
  ADD_GIFT: (x) => optIdOrNull(x.addedWithId) && optString(x.wrapping),
  REMOVE_GIFT: (x) => isString(x.giftId),
  SET_ORDER: (x) => Array.isArray(x.order) && x.order.every(isString),
  SHUFFLE: (x) => typeof x.seed === 'number' && Number.isFinite(x.seed),
  SET_RULES: (x) => isRecord(x.rules),
  START_GAME: () => true,
  OPEN: (x) => isString(x.giftId) && optString(x.label) && optString(x.emoji),
  STEAL: (x) => isString(x.giftId),
  DEFER_TURN: () => true,
  FINAL_SWAP: (x) => isString(x.giftId),
  FINAL_KEEP: () => true,
  END_GAME: () => true,
  EDIT_GIFT: (x) =>
    isString(x.giftId) && optString(x.label) && optString(x.emoji) && optString(x.wrapping) && optIdOrNull(x.bringerId),
  TRADE: (x) => isString(x.giftA) && isString(x.giftB),
};

/** Full runtime shape check per event type, including a numeric `at`. */
export function isGameEvent(x: unknown): x is LoggedEvent {
  if (!isRecord(x)) return false;
  if (typeof x.at !== 'number' || !Number.isFinite(x.at)) return false;
  const type = x.type;
  if (typeof type !== 'string' || !Object.hasOwn(SHAPES, type)) return false;
  const check = SHAPES[type as LoggedEvent['type']];
  return check(x);
}

/** Cuts to at most `max` UTF-16 units without splitting a surrogate pair. */
export function truncateUnits(raw: string, max: number): string {
  if (raw.length <= max) return raw;
  let cut = Math.max(0, max);
  const last = raw.charCodeAt(cut - 1);
  if (cut > 0 && last >= 0xd800 && last <= 0xdbff) cut -= 1;
  return raw.slice(0, cut);
}

/** Trim, collapse internal whitespace, truncate to `max`. */
export function normalizeText(raw: string, max: number): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  return truncateUnits(collapsed, max).trimEnd();
}

/** Trim, collapse internal whitespace, truncate to 40. */
export function normalizeName(raw: string): string {
  return normalizeText(raw, NAME_MAX);
}
