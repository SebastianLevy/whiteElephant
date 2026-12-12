/**
 * Event-list fixtures for UI tests (SPEC §8.1). Feed them to renderWithStore({ events }).
 * Ids are deterministic: players p1.. and gifts g1.. in creation order. Default rules throughout
 * (freeze after 3 steals, once per gift per turn, single final swap).
 */
import type { GameEvent } from '../engine/types';

/** Setup: "Office Swap", Ann (p1), Ben (p2), Cal (p3), Dee (p4); each brought one anonymous gift (g1–g4). */
export const setup4: readonly GameEvent[] = [
  { type: 'SET_TITLE', title: 'Office Swap' },
  { type: 'ADD_PLAYER', name: 'Ann' },
  { type: 'ADD_PLAYER', name: 'Ben' },
  { type: 'ADD_PLAYER', name: 'Cal' },
  { type: 'ADD_PLAYER', name: 'Dee' },
];

/** Playing, turn 1 of 4: "Ann's up", next Ben then Cal. Nothing opened yet. */
export const turnStart: readonly GameEvent[] = [...setup4, { type: 'START_GAME' }];

/**
 * Playing, turn 4 of 4, mid-chain. Socks (g1) has been stolen three times and is now frozen with Dee.
 * Cal (the victim) must act: Mug (g2, Ann) and Candle (g3, Ben) are legal; Socks is frozen; g4 is still wrapped.
 */
export const midChainFrozen: readonly GameEvent[] = [
  ...turnStart,
  { type: 'OPEN', giftId: 'g1', label: 'Socks' }, // turn 1: Ann opens Socks
  { type: 'STEAL', giftId: 'g1' }, // turn 2: Ben takes Socks from Ann (1/3)
  { type: 'OPEN', giftId: 'g2', label: 'Mug' }, // Ann opens Mug
  { type: 'STEAL', giftId: 'g1' }, // turn 3: Cal takes Socks from Ben (2/3)
  { type: 'OPEN', giftId: 'g3', label: 'Candle' }, // Ben opens Candle
  { type: 'STEAL', giftId: 'g1' }, // turn 4: Dee takes Socks from Cal (3/3, frozen); Cal's move
];

/**
 * Final round: Ann holds Mug and may swap or keep. Ben holds Candle, Cal holds Book (g4),
 * Dee holds Socks (frozen, so not swappable by default).
 */
export const finalRound: readonly GameEvent[] = [
  ...midChainFrozen,
  { type: 'OPEN', giftId: 'g4', label: 'Book' }, // Cal opens Book; regular play ends
];

/**
 * Done: "Family Swap" with Ann (p1), Ben (p2), Cal (p3) and an extra gift g4 ("big gold bag") left wrapped.
 * Final holdings: Ann has Candle (g3, swapped from Cal), Ben has Socks (g1), Cal has Mug (g2).
 * No known bringers.
 */
export const doneWithExtras: readonly GameEvent[] = [
  { type: 'SET_TITLE', title: 'Family Swap' },
  { type: 'ADD_PLAYER', name: 'Ann' },
  { type: 'ADD_PLAYER', name: 'Ben' },
  { type: 'ADD_PLAYER', name: 'Cal' },
  { type: 'ADD_GIFT', wrapping: 'big gold bag' },
  { type: 'START_GAME' },
  { type: 'OPEN', giftId: 'g1', label: 'Socks' }, // turn 1: Ann opens Socks
  { type: 'STEAL', giftId: 'g1' }, // turn 2: Ben takes Socks from Ann
  { type: 'OPEN', giftId: 'g2', label: 'Mug' }, // Ann opens Mug
  { type: 'OPEN', giftId: 'g3', label: 'Candle' }, // turn 3: Cal opens Candle; final round for Ann
  { type: 'FINAL_SWAP', giftId: 'g3' }, // Ann swaps Mug for Candle with Cal; done
];
