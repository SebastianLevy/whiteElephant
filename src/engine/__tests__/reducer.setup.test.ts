// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { initialState, applyEvent, step, validateEvent } from '../reducer';
import { canStart, wrappedGifts } from '../selectors';
import { DEFAULT_RULES } from '../rules';
import { seededShuffle } from '../rng';
import type { GameEvent } from '../types';
import { attempt, expectEngineError, play } from './helpers';

const add = (name: string, extra: Partial<Extract<GameEvent, { type: 'ADD_PLAYER' }>> = {}): GameEvent => ({
  type: 'ADD_PLAYER',
  name,
  ...extra,
});

describe('initialState', () => {
  it('is an empty setup with default rules', () => {
    const s = initialState();
    expect(s).toMatchObject({ title: '', phase: 'setup', order: [], turn: null, final: null, moves: [] });
    expect(s.rules).toEqual(DEFAULT_RULES);
    expect(s.rules).not.toBe(DEFAULT_RULES);
    expect([s.nextPlayerNum, s.nextGiftNum, s.nextOpenIndex]).toEqual([1, 1, 1]);
  });
});

describe('SET_TITLE', () => {
  it('normalizes and rejects no-op changes', () => {
    const s = play([{ type: 'SET_TITLE', title: '  Office   Swap ' }]);
    expect(s.title).toBe('Office Swap');
    expectEngineError(attempt(s, { type: 'SET_TITLE', title: 'Office Swap ' }), 'INVALID_EDIT');
    expect(play([{ type: 'SET_TITLE', title: 'x'.repeat(80) }]).title).toHaveLength(60);
  });
});

describe('ADD_PLAYER', () => {
  it('assigns sequential ids and one anonymous gift each', () => {
    const s = play([add('Ann'), add('Ben'), add('Cal')]);
    expect(s.order).toEqual(['p1', 'p2', 'p3']);
    expect(s.giftOrder).toEqual(['g1', 'g2', 'g3']);
    expect(s.gifts.g2).toMatchObject({ number: 2, addedWithId: 'p2', bringerId: null, status: 'wrapped', wrapping: '' });
    expect(s.players.p1).toEqual({
      id: 'p1',
      name: 'Ann',
      active: true,
      leftEarly: false,
      lateJoin: false,
      offLimits: false,
      timesRobbed: 0,
    });
    expect(s.moves).toEqual([]);
  });

  it('bringsGift:false creates no gift', () => {
    const s = play([add('Ann'), add('Ben', { bringsGift: false })]);
    expect(s.giftOrder).toEqual(['g1']);
    expect(s.nextGiftNum).toBe(2);
  });

  it('a wrapping description makes the bringer known', () => {
    const s = play([add('Ann', { wrapping: '  big  gold bag ' }), add('Ben')]);
    expect(s.gifts.g1).toMatchObject({ wrapping: 'big gold bag', bringerId: 'p1', addedWithId: 'p1' });
    expect(s.gifts.g2?.bringerId).toBeNull();
  });

  it('normalizes names and rejects empty ones', () => {
    expect(play([add('  Mary   Jane ')]).players.p1?.name).toBe('Mary Jane');
    expectEngineError(attempt(initialState(), add('   ')), 'EMPTY_NAME');
  });

  it('rejects case-insensitive duplicates', () => {
    const s = play([add('Ann')]);
    expectEngineError(attempt(s, add('ann')), 'DUPLICATE_NAME');
    expectEngineError(attempt(s, add('  ANN ')), 'DUPLICATE_NAME');
  });

  it('a name removed in setup can be re-added', () => {
    const s = play([add('Ann'), add('Ben'), { type: 'REMOVE_PLAYER', playerId: 'p1' }, add('Ann')]);
    expect(s.order).toEqual(['p2', 'p3']);
    expect(s.players.p3?.name).toBe('Ann');
  });

  it('rejects duplicates of players who left early', () => {
    const s = play([
      add('Ann'),
      add('Ben'),
      add('Cal'),
      { type: 'START_GAME' },
      { type: 'OPEN', giftId: 'g1' },
      { type: 'REMOVE_PLAYER', playerId: 'p1' },
    ]);
    expect(s.players.p1).toMatchObject({ active: false, leftEarly: true });
    const err = expectEngineError(attempt(s, add('Ann')), 'DUPLICATE_NAME');
    expect(err.message).toBe('Ann left the game earlier. Use a different name (e.g. "Ann 2").');
    expect(expectEngineError(attempt(s, add('Ben')), 'DUPLICATE_NAME').message).toBe('Ben is already in the game.');
  });

  it('explains the clash for a player removed before holding a gift', () => {
    const s = play([add('Ann'), add('Ben'), add('Cal'), { type: 'START_GAME' }, { type: 'REMOVE_PLAYER', playerId: 'p3' }]);
    expect(s.players.p3).toMatchObject({ active: false, leftEarly: true });
    const err = expectEngineError(attempt(s, add('cal')), 'DUPLICATE_NAME');
    expect(err.message).toBe('Cal left the game earlier. Use a different name (e.g. "Cal 2").');
  });
});

describe('RENAME_PLAYER', () => {
  it('renames, allows a case change of the same name, and rejects clashes and no-ops', () => {
    const s = play([add('Ann'), add('Ben')]);
    expect(play([{ type: 'RENAME_PLAYER', playerId: 'p1', name: 'Anna' }], s).players.p1?.name).toBe('Anna');
    expect(play([{ type: 'RENAME_PLAYER', playerId: 'p1', name: 'ANN' }], s).players.p1?.name).toBe('ANN');
    expectEngineError(attempt(s, { type: 'RENAME_PLAYER', playerId: 'p1', name: 'ben' }), 'DUPLICATE_NAME');
    expectEngineError(attempt(s, { type: 'RENAME_PLAYER', playerId: 'p1', name: 'Ann' }), 'INVALID_EDIT');
    expectEngineError(attempt(s, { type: 'RENAME_PLAYER', playerId: 'p1', name: ' ' }), 'EMPTY_NAME');
    expectEngineError(attempt(s, { type: 'RENAME_PLAYER', playerId: 'p9', name: 'Zed' }), 'UNKNOWN_PLAYER');
  });
});

describe('SET_OFF_LIMITS', () => {
  it('toggles and rejects no-ops and unknown players', () => {
    const s = play([add('Ann'), { type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true }]);
    expect(s.players.p1?.offLimits).toBe(true);
    expectEngineError(attempt(s, { type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true }), 'INVALID_EDIT');
    expectEngineError(attempt(s, { type: 'SET_OFF_LIMITS', playerId: 'p7', offLimits: true }), 'UNKNOWN_PLAYER');
  });
});

describe('REMOVE_PLAYER in setup', () => {
  const base = play([add('Ann'), add('Ben'), add('Cal')]);

  it('without removeGift leaves their gift in the pool', () => {
    const s = play([{ type: 'REMOVE_PLAYER', playerId: 'p2' }], base);
    expect(s.order).toEqual(['p1', 'p3']);
    expect(s.players.p2).toMatchObject({ active: false, leftEarly: false });
    expect(s.giftOrder).toEqual(['g1', 'g2', 'g3']);
    expect(s.moves).toEqual([]);
  });

  it('with removeGift deletes the lowest-numbered wrapped gift that came with them', () => {
    const s0 = play([{ type: 'ADD_GIFT', addedWithId: 'p2' }], base); // g4 also came with Ben
    const s = play([{ type: 'REMOVE_PLAYER', playerId: 'p2', removeGift: true }], s0);
    expect(s.giftOrder).toEqual(['g1', 'g3', 'g4']);
    expect(s.gifts.g2).toBeUndefined();
  });

  it('removeGift with no gift of theirs is rejected', () => {
    const s = play([add('Dee', { bringsGift: false })], base);
    expectEngineError(attempt(s, { type: 'REMOVE_PLAYER', playerId: 'p4', removeGift: true }), 'CANNOT_REMOVE');
  });

  it('rejects unknown or already-removed players', () => {
    const s = play([{ type: 'REMOVE_PLAYER', playerId: 'p1' }], base);
    expectEngineError(attempt(s, { type: 'REMOVE_PLAYER', playerId: 'p1' }), 'UNKNOWN_PLAYER');
    expectEngineError(attempt(s, { type: 'REMOVE_PLAYER', playerId: 'nope' }), 'UNKNOWN_PLAYER');
  });

  it('can remove everyone in setup', () => {
    const s = play([
      { type: 'REMOVE_PLAYER', playerId: 'p1' },
      { type: 'REMOVE_PLAYER', playerId: 'p2' },
      { type: 'REMOVE_PLAYER', playerId: 'p3' },
    ], base);
    expect(s.order).toEqual([]);
  });
});

describe('ADD_GIFT / REMOVE_GIFT in setup', () => {
  it('adds anonymous gifts; a wrapping description with addedWithId sets the bringer', () => {
    const s = play([add('Ann'), { type: 'ADD_GIFT' }, { type: 'ADD_GIFT', addedWithId: 'p1', wrapping: 'tube' }, { type: 'ADD_GIFT', wrapping: 'box' }]);
    expect(s.gifts.g2).toMatchObject({ addedWithId: null, bringerId: null, number: 2 });
    expect(s.gifts.g3).toMatchObject({ addedWithId: 'p1', bringerId: 'p1', wrapping: 'tube' });
    expect(s.gifts.g4).toMatchObject({ addedWithId: null, bringerId: null, wrapping: 'box' });
    expect(s.moves).toEqual([]);
  });

  it('rejects an unknown addedWithId', () => {
    expectEngineError(attempt(initialState(), { type: 'ADD_GIFT', addedWithId: 'p1' }), 'UNKNOWN_PLAYER');
  });

  it('removes wrapped gifts and keeps numbering', () => {
    const s = play([add('Ann'), add('Ben'), { type: 'REMOVE_GIFT', giftId: 'g1' }, { type: 'ADD_GIFT' }]);
    expect(s.giftOrder).toEqual(['g2', 'g3']);
    expect(s.gifts.g3?.number).toBe(3);
    expectEngineError(attempt(s, { type: 'REMOVE_GIFT', giftId: 'g1' }), 'UNKNOWN_GIFT');
  });
});

describe('SET_ORDER / SHUFFLE in setup', () => {
  const base = play([add('Ann'), add('Ben'), add('Cal'), add('Dee')]);

  it('SHUFFLE is deterministic and seeded', () => {
    const a = play([{ type: 'SHUFFLE', seed: 7 }], base);
    const b = play([{ type: 'SHUFFLE', seed: 7 }], base);
    expect(a.order).toEqual(b.order);
    expect(a.order).toEqual(seededShuffle(['p1', 'p2', 'p3', 'p4'], 7));
    expect([...a.order].sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(a.moves).toEqual([]);
  });

  it('SET_ORDER accepts a permutation', () => {
    expect(play([{ type: 'SET_ORDER', order: ['p3', 'p1', 'p2', 'p4'] }], base).order).toEqual(['p3', 'p1', 'p2', 'p4']);
  });

  it('SET_ORDER of a non-permutation gives INVALID_ORDER', () => {
    for (const order of [['p1', 'p2', 'p3'], ['p1', 'p1', 'p2', 'p3'], ['p1', 'p2', 'p3', 'p9'], ['p1', 'p2', 'p3', 'p4', 'p5']]) {
      expectEngineError(attempt(base, { type: 'SET_ORDER', order }), 'INVALID_ORDER');
    }
  });

  it('excludes removed players', () => {
    const s = play([{ type: 'REMOVE_PLAYER', playerId: 'p2' }], base);
    expectEngineError(attempt(s, { type: 'SET_ORDER', order: ['p1', 'p2', 'p3', 'p4'] }), 'INVALID_ORDER');
    expect(play([{ type: 'SET_ORDER', order: ['p4', 'p3', 'p1'] }], s).order).toEqual(['p4', 'p3', 'p1']);
  });
});

describe('SET_RULES in setup', () => {
  it('merges normalized rules without logging a move', () => {
    const s = play([{ type: 'SET_RULES', rules: { stealLimit: 2, priceLimit: '  $30 ' } }]);
    expect(s.rules).toMatchObject({ stealLimit: 2, priceLimit: '$30' });
    expect(s.moves).toEqual([]);
  });

  it('rejects invalid values and no-op changes', () => {
    expectEngineError(attempt(initialState(), { type: 'SET_RULES', rules: { stealLimit: 0 } }), 'INVALID_RULES');
    expectEngineError(attempt(initialState(), { type: 'SET_RULES', rules: { stealLimit: 3 } }), 'INVALID_RULES');
    expectEngineError(attempt(initialState(), { type: 'SET_RULES', rules: {} }), 'INVALID_RULES');
    expectEngineError(attempt(initialState(), { type: 'SET_RULES', rules: { ...DEFAULT_RULES } }), 'INVALID_RULES');
  });
});

describe('START_GAME', () => {
  it('rejects fewer than 2 players', () => {
    expectEngineError(attempt(play([add('Ann')]), { type: 'START_GAME' }), 'NOT_ENOUGH_PLAYERS');
    expectEngineError(attempt(initialState(), { type: 'START_GAME' }), 'NOT_ENOUGH_PLAYERS');
  });

  it('rejects gifts < players and reports missingGifts', () => {
    const s = play([add('Ann'), add('Ben', { bringsGift: false }), add('Cal', { bringsGift: false })]);
    expect(canStart(s)).toEqual({ ok: false, reason: 'NOT_ENOUGH_GIFTS', missingGifts: 2 });
    const err = expectEngineError(attempt(s, { type: 'START_GAME' }), 'NOT_ENOUGH_GIFTS');
    expect(err.message).toBe('Add 2 more gifts or remove a player.');
  });

  it('accepts gifts > players', () => {
    const s = play([add('Ann'), add('Ben'), { type: 'ADD_GIFT' }, { type: 'START_GAME' }]);
    expect(s.phase).toBe('playing');
    expect(wrappedGifts(s)).toHaveLength(3);
  });

  it('starts turn 1 for order[0] and logs a start move', () => {
    const s = play([add('Ann'), add('Ben'), { type: 'SET_ORDER', order: ['p2', 'p1'] }, { type: 'START_GAME' }]);
    expect(s.turn).toEqual({ index: 0, actorId: 'p2', steals: 0, stolenGiftIds: [], takenFrom: {}, lastSteal: null });
    expect(s.moves).toEqual([{ seq: 0, eventIndex: 3, kind: 'start', stage: 'start', turnNumber: 0, actorId: 'p2', at: 3 }]);
  });

  it('cannot start twice', () => {
    const s = play([add('Ann'), add('Ben'), { type: 'START_GAME' }]);
    expectEngineError(attempt(s, { type: 'START_GAME' }), 'WRONG_PHASE');
  });
});

describe('step / applyEvent / validateEvent', () => {
  it('never mutates the input state', () => {
    const s = play([add('Ann'), add('Ben')]);
    const snapshot = JSON.parse(JSON.stringify(s));
    play([{ type: 'START_GAME' }, { type: 'OPEN', giftId: 'g1' }, { type: 'STEAL', giftId: 'g1' }], s);
    expect(s).toStrictEqual(snapshot);
  });

  it('step never throws on malformed events', () => {
    const s = initialState();
    const bad = [null, {}, { type: 'ADD_PLAYER', at: 0 }, { type: 'ADD_PLAYER', name: 1, at: 0 }, { type: 'NOPE', at: 0 }];
    for (const e of bad) {
      const r = step(s, e as never, 0);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('INVALID_EVENT');
    }
  });

  it('applyEvent throws EngineException; validateEvent returns the error or null', () => {
    expectEngineError(() => applyEvent(initialState(), { type: 'START_GAME', at: 0 }, 0), 'NOT_ENOUGH_PLAYERS');
    expect(validateEvent(initialState(), { type: 'START_GAME' })?.code).toBe('NOT_ENOUGH_PLAYERS');
    expect(validateEvent(initialState(), add('Ann'))).toBeNull();
  });

  it('wrong-phase events are rejected in setup', () => {
    const s = play([add('Ann'), add('Ben')]);
    for (const e of [
      { type: 'OPEN', giftId: 'g1' },
      { type: 'STEAL', giftId: 'g1' },
      { type: 'DEFER_TURN' },
      { type: 'FINAL_SWAP', giftId: 'g1' },
      { type: 'FINAL_KEEP' },
      { type: 'END_GAME' },
      { type: 'TRADE', giftA: 'g1', giftB: 'g2' },
    ] as GameEvent[]) {
      expectEngineError(attempt(s, e), 'WRONG_PHASE');
    }
  });
});
