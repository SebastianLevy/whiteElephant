// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from '../rules';
import { actorId, actorRole, canSteal, isFrozen, stealOptions } from '../selectors';
import type { GameEvent, GameState, IneligibleReason, Rules } from '../types';
import { attempt, expectEngineError, holderOf, play, setupGame } from './helpers';

const open = (giftId: string): GameEvent => ({ type: 'OPEN', giftId });
const steal = (giftId: string): GameEvent => ({ type: 'STEAL', giftId });
const swap = (giftId: string): GameEvent => ({ type: 'FINAL_SWAP', giftId });

function reasonsOf(s: GameState, giftId: string): IneligibleReason[] | undefined {
  return stealOptions(s).find((o) => o.giftId === giftId)?.reasons;
}

/** Everyone opens their own-numbered gift in order; the final round (if any) starts for Ann. */
function allOpened(names: string[], rules: Partial<Rules> = {}): GameState {
  return play([...setupGame(names, rules), ...names.map((_, i) => open(`g${i + 1}`))]);
}

describe('entering the final round', () => {
  it('starts for order[0] after the last open', () => {
    const s = allOpened(['Ann', 'Ben', 'Cal']);
    expect(s.phase).toBe('final');
    expect(s.turn).toBeNull();
    expect(s.final).toEqual({ actorId: 'p1', takenGiftIds: [], swaps: 0 });
    expect(actorRole(s)).toBe('final');
  });

  it("'off' goes straight to done", () => {
    const s = allOpened(['Ann', 'Ben', 'Cal'], { finalRound: 'off' });
    expect(s.phase).toBe('done');
    expect(s.final).toBeNull();
    expect(actorId(s)).toBeNull();
  });

  it('defer at index 0 gives the final turn to the new order[0]', () => {
    const s = play([...setupGame(['Ann', 'Ben', 'Cal']), { type: 'DEFER_TURN' }, open('g1'), open('g2'), open('g3')]);
    expect(s.order).toEqual(['p2', 'p3', 'p1']);
    expect(s.final?.actorId).toBe('p2');
  });
});

describe('singleSwap', () => {
  it('swaps holders, pushes both journeys, counts the take on G only, and ends the game', () => {
    const s = play([swap('g3')], allOpened(['Ann', 'Ben', 'Cal']));
    expect(s.gifts.g3).toMatchObject({ holderId: 'p1', holders: ['p3', 'p1'], stealCount: 1 });
    expect(s.gifts.g1).toMatchObject({ holderId: 'p3', holders: ['p1', 'p3'], stealCount: 0 });
    expect(s.players.p3?.timesRobbed).toBe(1);
    expect(s.players.p1?.timesRobbed).toBe(0);
    expect(s.phase).toBe('done');
    expect(s.final).toBeNull();
    expect(s.moves.at(-1)).toEqual({
      seq: 4,
      eventIndex: 7,
      kind: 'finalSwap',
      stage: 'final',
      turnNumber: 0,
      actorId: 'p1',
      giftId: 'g3',
      otherGiftId: 'g1',
      fromId: 'p3',
      stealCountAfter: 1,
      froze: false,
      limitAt: 3,
      at: 7,
    });
  });

  it('FINAL_KEEP ends the game with a keep move', () => {
    const s = play([{ type: 'FINAL_KEEP' }], allOpened(['Ann', 'Ben']));
    expect(s.phase).toBe('done');
    expect(s.moves.at(-1)).toMatchObject({ kind: 'finalKeep', actorId: 'p1', giftId: 'g1', stage: 'final' });
  });

  it('END_GAME ends the game with no actor', () => {
    const s = play([{ type: 'END_GAME' }], allOpened(['Ann', 'Ben']));
    expect(s.phase).toBe('done');
    expect(s.moves.at(-1)).toMatchObject({ kind: 'endGame', actorId: null, stage: 'final' });
  });

  it('rejects wrapped leftovers, the actor’s own gift, unknown gifts and regular-play events', () => {
    const s = play([...setupGame(['Ann', 'Ben']), { type: 'ADD_GIFT' }, open('g1'), open('g2')]);
    expect(s.phase).toBe('final');
    expectEngineError(attempt(s, swap('g3')), 'ILLEGAL_SWAP');
    expectEngineError(attempt(s, swap('g1')), 'ILLEGAL_SWAP');
    expectEngineError(attempt(s, swap('g9')), 'UNKNOWN_GIFT');
    expectEngineError(attempt(s, open('g3')), 'WRONG_PHASE');
    expectEngineError(attempt(s, steal('g2')), 'WRONG_PHASE');
    expectEngineError(attempt(s, { type: 'DEFER_TURN' }), 'WRONG_PHASE');
    expectEngineError(attempt(s, { type: 'TRADE', giftA: 'g1', giftB: 'g2' }), 'WRONG_PHASE');
  });

  it('END_GAME and FINAL_KEEP are rejected outside the final round', () => {
    const s = play(setupGame(['Ann', 'Ben']));
    expectEngineError(attempt(s, { type: 'END_GAME' }), 'WRONG_PHASE');
    expectEngineError(attempt(s, { type: 'FINAL_KEEP' }), 'WRONG_PHASE');
    const done = play([{ type: 'FINAL_KEEP' }], allOpened(['Ann', 'Ben']));
    expectEngineError(attempt(done, { type: 'END_GAME' }), 'WRONG_PHASE');
  });
});

describe('frozen gifts in the final round', () => {
  // limit 1: Ann opens g1; Ben opens g2; Cal takes g1 (frozen); Ann takes g2 (frozen); Ben opens g3.
  const frozenEvents = (rules: Partial<Rules> = {}): GameEvent[] => [
    ...setupGame(['Ann', 'Ben', 'Cal'], { stealLimit: 1, ...rules }),
    open('g1'),
    open('g2'),
    steal('g1'),
    steal('g2'),
    open('g3'),
  ];

  it('are excluded by default', () => {
    const s = play(frozenEvents());
    expect(s.phase).toBe('final');
    expect(holderOf(s, 'g2')).toBe('p1');
    expect(reasonsOf(s, 'g1')).toEqual(['frozen']);
    expect(reasonsOf(s, 'g3')).toEqual([]);
    const err = expectEngineError(attempt(s, swap('g1')), 'ILLEGAL_SWAP');
    expect(err.reasons).toEqual(['frozen']);
  });

  it('are included with finalRespectsFreeze:false', () => {
    const s = play(frozenEvents({ finalRespectsFreeze: false }));
    expect(reasonsOf(s, 'g1')).toEqual([]);
    const after = play([swap('g1')], s);
    expect(holderOf(after, 'g1')).toBe('p1');
    expect(after.gifts.g1?.stealCount).toBe(2);
  });

  it('the actor can give a frozen gift away, and it stays frozen', () => {
    const s = play(frozenEvents());
    expect(isFrozen(s, 'g2')).toBe(true);
    const after = play([swap('g3')], s);
    expect(holderOf(after, 'g2')).toBe('p2');
    expect(isFrozen(after, 'g2')).toBe(true);
    expect(after.gifts.g2?.stealCount).toBe(1);
  });

  it('maxTimesRobbed, oncePerGiftPerTurn, stealBack and turnCap do not apply', () => {
    const s = play([
      ...setupGame(['Ann', 'Ben', 'Cal'], { maxTimesRobbed: 1, maxStealsPerTurn: 1 }),
      open('g1'),
      steal('g1'), // Ann robbed once
      open('g2'),
      open('g3'),
    ]);
    expect(s.phase).toBe('final');
    expect(stealOptions(s).every((o) => o.legal)).toBe(true);
  });
});

describe('chain', () => {
  it('the displaced player acts; alreadySwapped applies; the chain ends on keep within N swaps', () => {
    let s = allOpened(['Ann', 'Ben', 'Cal', 'Dee'], { finalRound: 'chain' });
    s = play([swap('g4')], s);
    expect(s.phase).toBe('final');
    expect(s.final).toEqual({ actorId: 'p4', takenGiftIds: ['g4'], swaps: 1 });
    expect(reasonsOf(s, 'g4')).toEqual(['alreadySwapped']);
    s = play([swap('g2')], s);
    expect(actorId(s)).toBe('p2');
    s = play([swap('g3')], s);
    expect(actorId(s)).toBe('p3');
    expect(canSteal(s)).toEqual({ ok: false, reason: 'all-blocked' });
    expect(stealOptions(s).map((o) => o.reasons)).toEqual([['alreadySwapped'], ['alreadySwapped'], ['alreadySwapped']]);
    s = play([{ type: 'FINAL_KEEP' }], s);
    expect(s.phase).toBe('done');
    expect(s.moves.filter((m) => m.kind === 'finalSwap')).toHaveLength(3);
    expect([holderOf(s, 'g1'), holderOf(s, 'g2'), holderOf(s, 'g3'), holderOf(s, 'g4')]).toEqual(['p3', 'p4', 'p2', 'p1']);
  });

  it('a gift frozen by a final swap has reasons [frozen, alreadySwapped]', () => {
    const s = play([swap('g3')], allOpened(['Ann', 'Ben', 'Cal'], { finalRound: 'chain', stealLimit: 1 }));
    expect(s.moves.at(-1)).toMatchObject({ kind: 'finalSwap', froze: true, stealCountAfter: 1 });
    expect(actorId(s)).toBe('p3');
    expect(reasonsOf(s, 'g3')).toEqual(['frozen', 'alreadySwapped']);
  });

  it('with no legal targets FINAL_KEEP still works', () => {
    const s = play(
      [{ type: 'SET_OFF_LIMITS', playerId: 'p2', offLimits: true }],
      allOpened(['Ann', 'Ben'], RULE_PRESETS.yankee.rules),
    );
    expect(canSteal(s)).toEqual({ ok: false, reason: 'all-blocked' });
    expect(play([{ type: 'FINAL_KEEP' }], s).phase).toBe('done');
  });
});

describe('rules during the final round', () => {
  it('changing finalRound is rejected', () => {
    const s = allOpened(['Ann', 'Ben', 'Cal']);
    const err = expectEngineError(attempt(s, { type: 'SET_RULES', rules: { finalRound: 'chain' } }), 'INVALID_RULES');
    expect(err.message).toBe("Can't change the final round once it's started");
  });

  it('finalRespectsFreeze can change and logs a rules move', () => {
    const s = play([{ type: 'SET_RULES', rules: { finalRespectsFreeze: false, finalRound: 'singleSwap' } }], allOpened(['Ann', 'Ben', 'Cal']));
    expect(s.rules.finalRespectsFreeze).toBe(false);
    expect(s.moves.at(-1)).toMatchObject({ kind: 'rules', stage: 'final', actorId: null, changes: { finalRespectsFreeze: false } });
  });

  it('SET_RULES is rejected once done', () => {
    const s = play([{ type: 'FINAL_KEEP' }], allOpened(['Ann', 'Ben']));
    expectEngineError(attempt(s, { type: 'SET_RULES', rules: { stealLimit: 5 } }), 'WRONG_PHASE');
  });
});
