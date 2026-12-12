import { hashString } from '../../lib/hash';
import type { GiftId } from '../../engine/types';

export type WrapPattern = 'dots' | 'pinstripe' | 'check' | 'plain';
const PATTERNS: readonly WrapPattern[] = ['dots', 'pinstripe', 'check', 'plain'];

/** Wrapping paper for a gift: `hashString(giftId) % 4` → dots / pinstripe / check / plain (§6.2). */
export function wrapPattern(giftId: GiftId): WrapPattern {
  return PATTERNS[hashString(giftId) % PATTERNS.length] ?? 'plain';
}
