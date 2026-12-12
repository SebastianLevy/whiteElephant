// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { actorId, isFrozen, leftoverGifts, stealOptions, turnPlayerId, wrappedGifts } from '../selectors';
import type { GameEvent, GameState } from '../types';
import { attempt, expectEngineError, holderOf, play, setupGame } from './helpers';

const open = (giftId: string, label?: string): GameEvent => (label ? { type: 'OPEN', giftId, label } : { type: 'OPEN', giftId });
const steal = (giftId: string): GameEvent => ({ type: 'STEAL', giftId });
const remove = (playerId: string, removeGift?: boolean): GameEvent =>
  removeGift === undefined ? { type: 'REMOVE_PLAYER', playerId } : { type: 'REMOVE_PLAYER', playerId, removeGift };

const THREE = ['Ann', 'Ben', 'Cal'];
const FOUR = ['Ann', 'Ben', 'Cal', 'Dee'];

describe('E5 late arrival', () => {
  const s0 = play([...setupGame(THREE), open('g1')]); // Ben is up; g2, g3 wrapped

  it('joins at the end of the order with a gift and a lateJoin move', () => {
    const s = play([{ type: 'ADD_PLAYER', name: 'Dee' }], s0);
    expect(s.order).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(s.players.p4).toMatchObject({ lateJoin: true, active: true });
    expect(s.gifts.g4).toMatchObject({ status: 'wrapped', addedWithId: 'p4', bringerId: null });
    expect(s.moves.at(-1)).toMatchObject({ kind: 'lateJoin', actorId: 'p4', stage: 'turn', turnNumber: 2 });
    expect(actorId(s)).toBe('p2');
  });

  it('a giftless join is rejected when wrapped < stillToOpen + 1, and accepted after ADD_GIFT', () => {
    const err = expectEngineError(attempt(s0, { type: 'ADD_PLAYER', name: 'Dee', bringsGift: false }), 'NOT_ENOUGH_GIFTS');
    expect(err.message).toBe('Not enough gifts for another player. Add a gift first.');
    const s = play([{ type: 'ADD_GIFT' }, { type: 'ADD_PLAYER', name: 'Dee', bringsGift: false }], s0);
    expect(s.order).toHaveLength(4);
    expect(s.moves.map((m) => m.kind).slice(-2)).toEqual(['lateGift', 'lateJoin']);
  });

  it('can join mid-chain', () => {
    const s = play([steal('g1'), { type: 'ADD_PLAYER', name: 'Dee' }], s0);
    expect(actorId(s)).toBe('p1');
    expect(s.order.at(-1)).toBe('p4');
  });

  it('a late joiner takes a real turn', () => {
    const s = play([{ type: 'ADD_PLAYER', name: 'Dee' }, open('g2'), open('g3'), steal('g1')], s0);
    expect(holderOf(s, 'g1')).toBe('p4');
    expect(actorId(s)).toBe('p1');
  });

  it('is rejected in final and done', () => {
    const fin = play([open('g2'), open('g3')], s0);
    expect(fin.phase).toBe('final');
    expectEngineError(attempt(fin, { type: 'ADD_PLAYER', name: 'Dee' }), 'WRONG_PHASE');
    const done = play([{ type: 'FINAL_KEEP' }], fin);
    expectEngineError(attempt(done, { type: 'ADD_PLAYER', name: 'Dee' }), 'WRONG_PHASE');
    expectEngineError(attempt(done, { type: 'ADD_GIFT' }), 'WRONG_PHASE');
  });
});

describe('E6 late gifts and REMOVE_GIFT in play', () => {
  it('ADD_GIFT works mid-chain and logs lateGift', () => {
    const s = play([...setupGame(THREE), open('g1'), steal('g1'), { type: 'ADD_GIFT', wrapping: 'tin' }]);
    expect(s.moves.at(-1)).toEqual(expect.objectContaining({ kind: 'lateGift', actorId: null, giftId: 'g4' }));
    expect(s.gifts.g4?.bringerId).toBeNull();
  });

  it('REMOVE_GIFT keeps enough gifts for everyone still to go', () => {
    const s = play([...setupGame(THREE), { type: 'ADD_GIFT' }]);
    const after = play([{ type: 'REMOVE_GIFT', giftId: 'g4' }], s);
    expect(wrappedGifts(after)).toHaveLength(3);
    expect(after.moves.at(-1)?.kind).toBe('lateGift'); // REMOVE_GIFT itself logs no move
    expectEngineError(attempt(after, { type: 'REMOVE_GIFT', giftId: 'g1' }), 'NOT_ENOUGH_GIFTS');
    const opened = play([open('g1')], s);
    expectEngineError(attempt(opened, { type: 'REMOVE_GIFT', giftId: 'g1' }), 'GIFT_NOT_WRAPPED');
  });
});

describe('E8 remove or leave during play', () => {
  it('(b) removes an unplayed player, optionally with their wrapped gift', () => {
    const s0 = play([...setupGame(FOUR), open('g1')]);
    const s = play([remove('p4', true)], s0);
    expect(s.order).toEqual(['p1', 'p2', 'p3']);
    expect(s.players.p4).toMatchObject({ active: false, leftEarly: true });
    expect(s.gifts.g4).toBeUndefined();
    expect(s.moves.at(-1)).toEqual(expect.objectContaining({ kind: 'leave', actorId: 'p4' }));
    expect(s.moves.at(-1)?.giftId).toBeUndefined();
    expect(actorId(s)).toBe('p2');
    const kept = play([remove('p4')], s0);
    expect(kept.gifts.g4?.status).toBe('wrapped');
  });

  it('(c) removing the current actor advances to the next player', () => {
    const s = play([...setupGame(FOUR), open('g1'), remove('p2')]);
    expect(s.order).toEqual(['p1', 'p3', 'p4']);
    expect(s.turn).toMatchObject({ index: 1, actorId: 'p3', steals: 0 });
  });

  it('(c) removing the last player to go enters the final round', () => {
    const s = play([...setupGame(THREE), open('g1'), open('g2'), remove('p3', true)]);
    expect(s.phase).toBe('final');
    expect(s.final?.actorId).toBe('p1');
    expect(s.gifts.g3).toBeUndefined();
  });

  it('(a) leaving with a gift: wentHome, index adjusted, no longer a candidate', () => {
    const s = play([...setupGame(FOUR), open('g1'), open('g2'), remove('p1')]);
    expect(s.gifts.g1).toMatchObject({ wentHome: true, holderId: 'p1' });
    expect(s.players.p1).toMatchObject({ active: false, leftEarly: true });
    expect(s.order).toEqual(['p2', 'p3', 'p4']);
    expect(s.turn).toMatchObject({ index: 1, actorId: 'p3' });
    expect(s.moves.at(-1)).toEqual(expect.objectContaining({ kind: 'leave', actorId: 'p1', giftId: 'g1' }));
    expect(stealOptions(s).map((o) => o.giftId)).toEqual(['g2']);
    expectEngineError(attempt(s, steal('g1')), 'ILLEGAL_STEAL');
    // The rest of the game still works, and the final turn goes to the new order[0].
    const end = play([open('g3'), open('g4')], s);
    expect(end.final?.actorId).toBe('p2');
    expect(stealOptions(end).map((o) => o.giftId)).toEqual(['g3', 'g4']);
  });

  it('(a) a leaver cannot also take their pool gift out', () => {
    const s = play([...setupGame(THREE), { type: 'ADD_GIFT', addedWithId: 'p1' }, open('g1')]);
    expectEngineError(attempt(s, remove('p1', true)), 'CANNOT_REMOVE');
  });

  it('is rejected mid-chain', () => {
    const s = play([...setupGame(FOUR), open('g1'), steal('g1')]);
    for (const id of ['p1', 'p2', 'p3', 'p4']) {
      const err = expectEngineError(attempt(s, remove(id)), 'CANNOT_REMOVE');
      expect(err.message).toBe('Wait until this turn ends.');
    }
  });

  it('is rejected when fewer than 2 players would remain', () => {
    const s = play(setupGame(['Ann', 'Ben']));
    const err = expectEngineError(attempt(s, remove('p2')), 'CANNOT_REMOVE');
    expect(err.message).toBe('A game needs at least 2 players.');
  });
});

describe('E9 leave in final', () => {
  const fin = play([...setupGame(THREE), open('g1'), open('g2'), open('g3')]);

  it('a non-actor goes home with their gift', () => {
    const s = play([remove('p2')], fin);
    expect(s.phase).toBe('final');
    expect(s.gifts.g2).toMatchObject({ wentHome: true, holderId: 'p2' });
    expect(s.moves.at(-1)).toEqual(expect.objectContaining({ kind: 'leave', stage: 'final', giftId: 'g2' }));
    expect(stealOptions(s).map((o) => o.giftId)).toEqual(['g3']);
  });

  it('the final actor cannot leave, nor can the game drop below 2 players', () => {
    expectEngineError(attempt(fin, remove('p1')), 'CANNOT_REMOVE');
    const s = play([remove('p2')], fin);
    expectEngineError(attempt(s, remove('p3')), 'CANNOT_REMOVE');
  });
});

describe('E10 remove in done', () => {
  it('is rejected', () => {
    const done = play([...setupGame(['Ann', 'Ben'], { finalRound: 'off' }), open('g1'), open('g2')]);
    expect(done.phase).toBe('done');
    expectEngineError(attempt(done, remove('p1')), 'WRONG_PHASE');
    expectEngineError(attempt(done, { type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true }), 'WRONG_PHASE');
  });
});

describe('E11 DEFER_TURN', () => {
  it('moves the current player to the end', () => {
    const s = play([...setupGame(FOUR), open('g1'), { type: 'DEFER_TURN' }]);
    expect(s.order).toEqual(['p1', 'p3', 'p4', 'p2']);
    expect(s.turn).toMatchObject({ index: 1, actorId: 'p3' });
    expect(s.moves.at(-1)).toMatchObject({ kind: 'defer', actorId: 'p2', turnNumber: 2 });
  });

  it('is rejected mid-chain', () => {
    const s = play([...setupGame(FOUR), open('g1'), steal('g1')]);
    expectEngineError(attempt(s, { type: 'DEFER_TURN' }), 'CANNOT_DEFER');
  });

  it('is rejected for the last player', () => {
    const s = play([...setupGame(THREE), open('g1'), open('g2')]);
    expect(turnPlayerId(s)).toBe('p3');
    expectEngineError(attempt(s, { type: 'DEFER_TURN' }), 'CANNOT_DEFER');
  });
});

describe('E12 order changes in play', () => {
  it('SET_ORDER is allowed before the first open, resets the turn and logs reorder', () => {
    const s = play([...setupGame(THREE), { type: 'DEFER_TURN' }, { type: 'SET_ORDER', order: ['p3', 'p1', 'p2'] }]);
    expect(s.turn).toEqual({ index: 0, actorId: 'p3', steals: 0, stolenGiftIds: [], takenFrom: {}, lastSteal: null });
    expect(s.moves.at(-1)).toMatchObject({ kind: 'reorder', actorId: 'p3', stage: 'turn' });
  });

  it('SHUFFLE is allowed before the first open', () => {
    const s = play([...setupGame(FOUR), { type: 'SHUFFLE', seed: 3 }]);
    expect(s.moves.at(-1)?.kind).toBe('reorder');
    expect(s.turn?.actorId).toBe(s.order[0]);
  });

  it('both are rejected after the first open', () => {
    const s = play([...setupGame(THREE), open('g1')]);
    expectEngineError(attempt(s, { type: 'SET_ORDER', order: ['p3', 'p1', 'p2'] }), 'CANNOT_REORDER');
    expectEngineError(attempt(s, { type: 'SHUFFLE', seed: 1 }), 'CANNOT_REORDER');
  });
});

describe('SET_RULES mid-game', () => {
  // Ben and Cal have each stolen g1 (2/3). Ben is the victim.
  const s0 = play([...setupGame(FOUR), open('g1'), steal('g1'), open('g2'), steal('g1')]);

  it('lowering the limit freezes instantly and logs a rules move', () => {
    const s = play([{ type: 'SET_RULES', rules: { stealLimit: 2, theme: 'Cozy' } }], s0);
    expect(isFrozen(s, 'g1')).toBe(true);
    expect(s.rules.theme).toBe('Cozy');
    expect(s.moves.at(-1)).toEqual({
      seq: 5,
      eventIndex: 9,
      kind: 'rules',
      stage: 'turn',
      turnNumber: 3,
      actorId: null,
      changes: { stealLimit: 2 },
      at: 9,
    });
  });

  it('raising it again unfreezes', () => {
    const s = play([{ type: 'SET_RULES', rules: { stealLimit: 2 } }, { type: 'SET_RULES', rules: { stealLimit: 5 } }], s0);
    expect(isFrozen(s, 'g1')).toBe(false);
  });

  it('changing only display rules logs no move', () => {
    const s = play([{ type: 'SET_RULES', rules: { priceLimit: '$20' } }], s0);
    expect(s.moves).toBe(s0.moves);
  });
});

describe('E15 TRADE', () => {
  const done = play([
    ...setupGame(THREE, { finalRound: 'off' }),
    { type: 'ADD_GIFT' },
    open('g1'),
    steal('g1'),
    open('g2'),
    open('g3'),
  ]);

  it('is rejected in playing and final', () => {
    const playing = play([...setupGame(THREE), open('g1'), open('g2')]);
    expectEngineError(attempt(playing, { type: 'TRADE', giftA: 'g1', giftB: 'g2' }), 'WRONG_PHASE');
    const fin = play([open('g3')], playing);
    expectEngineError(attempt(fin, { type: 'TRADE', giftA: 'g1', giftB: 'g2' }), 'WRONG_PHASE');
  });

  it('swaps holders in done without touching steal counts', () => {
    expect(done.phase).toBe('done');
    const s = play([{ type: 'TRADE', giftA: 'g1', giftB: 'g3' }], done);
    expect(s.gifts.g1).toMatchObject({ holderId: 'p3', holders: ['p1', 'p2', 'p3'], stealCount: 1 });
    expect(s.gifts.g3).toMatchObject({ holderId: 'p2', holders: ['p3', 'p2'], stealCount: 0 });
    expect(Object.values(s.players).map((p) => p.timesRobbed)).toEqual([1, 0, 0]);
    expect(s.moves.at(-1)).toMatchObject({
      kind: 'trade',
      stage: 'after',
      turnNumber: 0,
      actorId: 'p2',
      giftId: 'g1',
      otherGiftId: 'g3',
      fromId: 'p2',
      toId: 'p3',
    });
  });

  it('is rejected for wrapped, unknown or identical gifts', () => {
    expectEngineError(attempt(done, { type: 'TRADE', giftA: 'g1', giftB: 'g4' }), 'INVALID_TRADE');
    expectEngineError(attempt(done, { type: 'TRADE', giftA: 'g1', giftB: 'g1' }), 'INVALID_TRADE');
    expectEngineError(attempt(done, { type: 'TRADE', giftA: 'g1', giftB: 'nope' }), 'INVALID_TRADE');
  });

  it('is rejected for gifts that went home', () => {
    const s = play([
      ...setupGame(FOUR, { finalRound: 'off' }),
      open('g1'),
      open('g2'),
      remove('p1'),
      open('g3'),
      open('g4'),
    ]);
    expect(s.phase).toBe('done');
    expectEngineError(attempt(s, { type: 'TRADE', giftA: 'g1', giftB: 'g2' }), 'INVALID_TRADE');
    expect(play([{ type: 'TRADE', giftA: 'g2', giftB: 'g3' }], s).phase).toBe('done');
  });
});

describe('E17 EDIT_GIFT', () => {
  const s0: GameState = play([...setupGame(THREE), open('g1')]);

  it('rejects a label or emoji on a wrapped gift, but allows wrapping and bringer', () => {
    expectEngineError(attempt(s0, { type: 'EDIT_GIFT', giftId: 'g2', label: 'Mug' }), 'INVALID_EDIT');
    expectEngineError(attempt(s0, { type: 'EDIT_GIFT', giftId: 'g2', emoji: 'x' }), 'INVALID_EDIT');
    const s = play([{ type: 'EDIT_GIFT', giftId: 'g2', wrapping: 'blue box', bringerId: 'p2' }], s0);
    expect(s.gifts.g2).toMatchObject({ wrapping: 'blue box', bringerId: 'p2' });
  });

  it('truncates labels and wrapping at 60, emoji at 8', () => {
    const s = play([{ type: 'EDIT_GIFT', giftId: 'g1', label: 'x'.repeat(61), emoji: '123456789', wrapping: 'w'.repeat(99) }], s0);
    expect(s.gifts.g1?.label).toHaveLength(60);
    expect(s.gifts.g1?.emoji).toBe('12345678');
    expect(s.gifts.g1?.wrapping).toHaveLength(60);
    expect(s.moves).toBe(s0.moves);
  });

  it('rejects a no-op edit', () => {
    const s = play([{ type: 'EDIT_GIFT', giftId: 'g1', label: 'Socks' }], s0);
    expectEngineError(attempt(s, { type: 'EDIT_GIFT', giftId: 'g1', label: ' Socks ' }), 'INVALID_EDIT');
    expectEngineError(attempt(s, { type: 'EDIT_GIFT', giftId: 'g1' }), 'INVALID_EDIT');
    expectEngineError(attempt(s, { type: 'EDIT_GIFT', giftId: 'g1', bringerId: null }), 'INVALID_EDIT');
  });

  it('validates the gift and bringer', () => {
    expectEngineError(attempt(s0, { type: 'EDIT_GIFT', giftId: 'g9', label: 'x' }), 'UNKNOWN_GIFT');
    expectEngineError(attempt(s0, { type: 'EDIT_GIFT', giftId: 'g1', bringerId: 'p9' }), 'UNKNOWN_PLAYER');
  });

  it('works in done', () => {
    const done = play([open('g2'), open('g3'), { type: 'FINAL_KEEP' }], s0);
    expect(play([{ type: 'EDIT_GIFT', giftId: 'g2', label: 'Mug' }], done).gifts.g2?.label).toBe('Mug');
  });
});

describe('E3 extra gifts', () => {
  it('leftoverGifts equals the extras once done', () => {
    const s = play([
      ...setupGame(THREE, { finalRound: 'off' }),
      { type: 'ADD_GIFT', wrapping: 'gold bag' },
      { type: 'ADD_GIFT' },
      open('g2'),
      open('g5'),
      open('g1'),
    ]);
    expect(s.phase).toBe('done');
    expect(leftoverGifts(s).map((g) => g.id)).toEqual(['g3', 'g4']);
  });

  it('leftoverGifts is empty before done', () => {
    expect(leftoverGifts(play([...setupGame(THREE), { type: 'ADD_GIFT' }]))).toEqual([]);
  });
});
