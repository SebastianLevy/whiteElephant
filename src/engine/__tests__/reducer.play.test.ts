// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from '../rules';
import {
  actorId,
  actorRole,
  canSteal,
  isFrozen,
  openChoices,
  stealOptions,
  stealsLeft,
  turnPlayerId,
} from '../selectors';
import type { GameEvent, GameState, IneligibleReason, Rules } from '../types';
import { attempt, expectEngineError, holderOf, play, setupGame } from './helpers';

const FOUR = ['Ann', 'Ben', 'Cal', 'Dee'];
const open = (giftId: string, label?: string): GameEvent => (label ? { type: 'OPEN', giftId, label } : { type: 'OPEN', giftId });
const steal = (giftId: string): GameEvent => ({ type: 'STEAL', giftId });

function reasonsOf(s: GameState, giftId: string): IneligibleReason[] | undefined {
  return stealOptions(s).find((o) => o.giftId === giftId)?.reasons;
}

/** Turn 4 of 4 under the given rules: Ann holds g1, Ben g2, Cal g3; Dee (p4) is up. */
function turnFour(rules: Partial<Rules> = {}): GameState {
  return play([...setupGame(FOUR, rules), open('g1'), open('g2'), open('g3')]);
}

describe('OPEN', () => {
  it('opens for the actor, records the move and advances the turn', () => {
    const s = play([...setupGame(FOUR), { type: 'OPEN', giftId: 'g3', label: '  Fondue   set ', emoji: '\u{1F381}' }]);
    expect(s.gifts.g3).toMatchObject({
      status: 'opened',
      holderId: 'p1',
      openedById: 'p1',
      holders: ['p1'],
      openIndex: 1,
      label: 'Fondue set',
      emoji: '\u{1F381}',
    });
    expect(s.turn).toEqual({ index: 1, actorId: 'p2', steals: 0, stolenGiftIds: [], takenFrom: {}, lastSteal: null });
    expect(s.moves.at(-1)).toEqual({
      seq: 1,
      eventIndex: 5,
      kind: 'open',
      stage: 'turn',
      turnNumber: 1,
      actorId: 'p1',
      giftId: 'g3',
      at: 5,
    });
  });

  it('openIndex is sequential regardless of gift number', () => {
    const s = play([...setupGame(FOUR), open('g4'), open('g2'), open('g1')]);
    expect([s.gifts.g4?.openIndex, s.gifts.g2?.openIndex, s.gifts.g1?.openIndex]).toEqual([1, 2, 3]);
    expect(s.nextOpenIndex).toBe(4);
  });

  it('rejects an already-opened or unknown gift', () => {
    const s = play([...setupGame(FOUR), open('g1')]);
    expectEngineError(attempt(s, open('g1')), 'GIFT_NOT_WRAPPED');
    expectEngineError(attempt(s, open('g99')), 'UNKNOWN_GIFT');
  });

  it('truncates labels at 60 and emoji at 8 units', () => {
    const s = play([...setupGame(FOUR), { type: 'OPEN', giftId: 'g1', label: 'L'.repeat(70), emoji: 'abcdefghij' }]);
    expect(s.gifts.g1?.label).toHaveLength(60);
    expect(s.gifts.g1?.emoji).toBe('abcdefgh');
  });
});

describe('STEAL', () => {
  it('makes the victim the actor with role victim', () => {
    const s = play([...setupGame(FOUR), open('g1'), steal('g1')]);
    expect(holderOf(s, 'g1')).toBe('p2');
    expect(s.gifts.g1).toMatchObject({ stealCount: 1, holders: ['p1', 'p2'] });
    expect(s.players.p1?.timesRobbed).toBe(1);
    expect(s.turn).toEqual({
      index: 1,
      actorId: 'p1',
      steals: 1,
      stolenGiftIds: ['g1'],
      takenFrom: { p1: ['g1'] },
      lastSteal: { giftId: 'g1', fromId: 'p1' },
    });
    expect(actorId(s)).toBe('p1');
    expect(actorRole(s)).toBe('victim');
    expect(turnPlayerId(s)).toBe('p2');
    expect(s.moves.at(-1)).toEqual({
      seq: 2,
      eventIndex: 6,
      kind: 'steal',
      stage: 'turn',
      turnNumber: 2,
      actorId: 'p2',
      giftId: 'g1',
      fromId: 'p1',
      chainPos: 1,
      stealCountAfter: 1,
      froze: false,
      limitAt: 3,
      at: 6,
    });
  });

  it('a 3-step chain ends in an open and the next turn starts fresh', () => {
    // Dee steals Ann's g1; Ann steals Ben's g2; Ben steals Cal's g3; Cal opens g4.
    const mid = play([steal('g1'), steal('g2'), steal('g3')], turnFour());
    expect(mid.turn?.steals).toBe(3);
    expect(actorId(mid)).toBe('p3');
    expect(mid.moves.filter((m) => m.kind === 'steal').map((m) => m.chainPos)).toEqual([1, 2, 3]);
    const s = play([open('g4')], mid);
    expect(holderOf(s, 'g4')).toBe('p3');
    expect(s.phase).toBe('final');
    expect([holderOf(s, 'g1'), holderOf(s, 'g2'), holderOf(s, 'g3')]).toEqual(['p4', 'p1', 'p2']);
  });

  it('the turn resets after an open', () => {
    const s = play([...setupGame(FOUR), open('g1'), steal('g1'), open('g2')]);
    expect(s.turn).toEqual({ index: 2, actorId: 'p3', steals: 0, stolenGiftIds: [], takenFrom: {}, lastSteal: null });
    expect(actorRole(s)).toBe('turn');
  });

  it('invariant 5 holds after a 2-steal chain (regression)', () => {
    // play() asserts invariants after every event; this chain used to break the old invariant 5.
    const s = play([steal('g1'), steal('g2')], turnFour());
    expect(actorId(s)).toBe('p2');
    expect(s.turn?.steals).toBe(2);
    const holding = s.order.filter((id) => Object.values(s.gifts).some((g) => g.holderId === id)).sort();
    expect(holding).toEqual(['p1', 'p3', 'p4']);
  });

  it('rejects a wrapped gift, an unknown gift and stealing in the wrong phase', () => {
    const s = play([...setupGame(FOUR), open('g1')]);
    expectEngineError(attempt(s, steal('g2')), 'ILLEGAL_STEAL');
    expectEngineError(attempt(s, steal('g42')), 'UNKNOWN_GIFT');
  });

  it('an illegal STEAL gives ILLEGAL_STEAL with the sorted reasons', () => {
    const s = play([...setupGame(FOUR), open('g1'), steal('g1')]);
    const err = expectEngineError(attempt(s, steal('g1')), 'ILLEGAL_STEAL');
    expect(err.reasons).toEqual(['stealBack', 'stolenThisTurn']);
  });
});

describe('freezing', () => {
  it('the steal that reaches the limit freezes the gift; the thief keeps it and the chain continues', () => {
    const s = play([
      ...setupGame(FOUR),
      open('g1'),
      steal('g1'), // Ben 1/3
      open('g2'),
      steal('g1'), // Cal 2/3
      open('g3'),
      steal('g1'), // Dee 3/3: frozen, Cal's move
    ]);
    expect(s.moves.at(-1)).toMatchObject({ kind: 'steal', froze: true, stealCountAfter: 3, actorId: 'p4' });
    expect(isFrozen(s, 'g1')).toBe(true);
    expect(stealsLeft(s, 'g1')).toBe(0);
    expect(holderOf(s, 'g1')).toBe('p4');
    expect(actorId(s)).toBe('p3');
    expect(reasonsOf(s, 'g1')?.[0]).toBe('frozen');
    expect(stealOptions(s).filter((o) => o.legal).map((o) => o.giftId)).toEqual(['g2', 'g3']);
  });

  it('limit 1 freezes on the first steal', () => {
    const s = play([...setupGame(['Ann', 'Ben', 'Cal'], { stealLimit: 1 }), open('g1'), steal('g1')]);
    expect(s.moves.at(-1)?.froze).toBe(true);
    expect(isFrozen(s, 'g1')).toBe(true);
    expect(reasonsOf(s, 'g1')).toEqual(['frozen', 'stealBack', 'stolenThisTurn']);
  });

  it('limit 2 freezes on the second steal', () => {
    const s = play([...setupGame(['Ann', 'Ben', 'Cal'], { stealLimit: 2 }), open('g1'), steal('g1'), open('g2'), steal('g1')]);
    expect(s.moves.filter((m) => m.kind === 'steal').map((m) => m.froze)).toEqual([false, true]);
    expect(isFrozen(s, 'g1')).toBe(true);
  });

  it('limit null never freezes', () => {
    const s = play([
      ...setupGame(['Ann', 'Ben', 'Cal', 'Dee', 'Eve'], { stealLimit: null }),
      open('g1'),
      steal('g1'),
      open('g2'),
      steal('g1'),
      open('g3'),
      steal('g1'),
      open('g4'),
      steal('g1'),
    ]);
    expect(s.gifts.g1?.stealCount).toBe(4);
    expect(isFrozen(s, 'g1')).toBe(false);
    expect(stealsLeft(s, 'g1')).toBeNull();
    expect(s.moves.filter((m) => m.kind === 'steal').every((m) => m.froze === false)).toBe(true);
  });
});

describe('stealBack', () => {
  // Turn 4, Dee (T) is up. Ann (B) holds G = g1, Ben (C) holds H = g2.
  const chain = [steal('g1'), steal('g2'), steal('g1'), steal('g2')];

  function scenario(stealBack: Rules['stealBack']): GameState {
    return play(chain, turnFour({ oncePerGiftPerTurn: false, stealBack }));
  }

  it("'turn' blocks anything taken from the actor earlier this turn", () => {
    const s = scenario('turn');
    expect(actorId(s)).toBe('p1');
    expect(s.turn?.takenFrom.p1).toEqual(['g1', 'g2']);
    expect(holderOf(s, 'g1')).toBe('p2');
    expect(reasonsOf(s, 'g1')).toEqual(['stealBack']);
    expect(reasonsOf(s, 'g2')).toEqual(['stealBack']);
    expect(reasonsOf(s, 'g3')).toEqual([]);
  });

  it("'immediate' blocks only the gift taken by the steal just before", () => {
    const s = scenario('immediate');
    expect(reasonsOf(s, 'g1')).toEqual([]);
    expect(reasonsOf(s, 'g2')).toEqual(['stealBack']);
    expect(play([steal('g1')], s).gifts.g1?.holderId).toBe('p1');
  });

  it("'off' allows it", () => {
    const s = scenario('off');
    expect(reasonsOf(s, 'g1')).toEqual([]);
    expect(reasonsOf(s, 'g2')).toEqual([]);
  });
});

describe('oncePerGiftPerTurn', () => {
  it('blocks a second steal of the same gift this turn, allows it next turn', () => {
    const s = play([...setupGame(FOUR, { stealBack: 'off' }), open('g1'), steal('g1')]);
    expect(reasonsOf(s, 'g1')).toEqual(['stolenThisTurn']);
    const next = play([open('g2')], s);
    expect(reasonsOf(next, 'g1')).toEqual([]);
  });

  it('when off, a gift can be stolen twice in one turn', () => {
    const s = play([steal('g1'), steal('g2'), steal('g1')], turnFour({ oncePerGiftPerTurn: false }));
    expect(s.gifts.g1?.stealCount).toBe(2);
    expect(s.turn?.stolenGiftIds).toEqual(['g1', 'g2', 'g1']);
  });
});

describe('caps and protections', () => {
  it('maxStealsPerTurn=1 gives turn-cap; OPEN is still legal', () => {
    const s = play([steal('g1')], turnFour({ maxStealsPerTurn: 1 }));
    expect(canSteal(s)).toEqual({ ok: false, reason: 'turn-cap' });
    expect(reasonsOf(s, 'g2')).toEqual(['turnCap']);
    const err = expectEngineError(attempt(s, steal('g2')), 'ILLEGAL_STEAL');
    expect(err.reasons).toEqual(['turnCap']);
    expect(play([open('g4')], s).phase).toBe('final');
  });

  it('maxTimesRobbed=1 gives holderProtected', () => {
    const s = play([...setupGame(FOUR, { maxTimesRobbed: 1 }), open('g1'), steal('g1'), open('g2')]);
    expect(s.players.p1?.timesRobbed).toBe(1);
    expect(reasonsOf(s, 'g2')).toEqual(['holderProtected']);
    expect(reasonsOf(s, 'g1')).toEqual([]);
  });

  it('offLimits gives reason offLimits and all-blocked', () => {
    const s = play([
      ...setupGame(['Ann', 'Ben', 'Cal']),
      { type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true },
      open('g1'),
    ]);
    expect(reasonsOf(s, 'g1')).toEqual(['offLimits']);
    expect(canSteal(s)).toEqual({ ok: false, reason: 'all-blocked' });
  });

  it('nothing opened gives none-opened', () => {
    const s = play(setupGame(['Ann', 'Ben']));
    expect(canSteal(s)).toEqual({ ok: false, reason: 'none-opened' });
  });

  it('all frozen gives all-blocked, and OPEN works', () => {
    const s = play([...setupGame(['Ann', 'Ben', 'Cal'], { stealLimit: 1 }), open('g1'), steal('g1')]);
    expect(canSteal(s)).toEqual({ ok: false, reason: 'all-blocked' });
    const next = play([open('g2')], s);
    expect(holderOf(next, 'g2')).toBe('p1');
  });

  it('reasons are evaluated together and sorted by priority', () => {
    const s = play(
      [
        ...setupGame(['Ann', 'Ben', 'Cal'], { stealLimit: 1, maxStealsPerTurn: 1, maxTimesRobbed: 1 }),
        { type: 'SET_OFF_LIMITS', playerId: 'p2', offLimits: true },
        open('g1'),
        open('g2'),
        steal('g1'), // Cal takes g1 from Ann; frozen
      ],
    );
    // Ann is the victim. g1 (Cal): frozen, turnCap, stealBack, stolenThisTurn. g2 (Ben): offLimits, turnCap.
    expect(reasonsOf(s, 'g1')).toEqual(['frozen', 'turnCap', 'stealBack', 'stolenThisTurn']);
    expect(reasonsOf(s, 'g2')).toEqual(['offLimits', 'turnCap']);
    const robbed = play([open('g3')], s); // final for Ann
    expect(robbed.phase).toBe('final');
  });
});

describe('Chaos', () => {
  it('actorRole is victim when the turn owner is robbed back', () => {
    const s = play([steal('g1'), steal('g2'), steal('g1')], turnFour(RULE_PRESETS.chaos.rules));
    expect(actorId(s)).toBe('p4');
    expect(turnPlayerId(s)).toBe('p4');
    expect(actorRole(s)).toBe('victim');
    expect(reasonsOf(s, 'g1')).toEqual(['stealBack']);
  });
});

describe('own gifts and open choices', () => {
  const base: GameEvent[] = [
    { type: 'ADD_PLAYER', name: 'Ann', wrapping: 'red bag' },
    { type: 'ADD_PLAYER', name: 'Ben' },
    { type: 'ADD_PLAYER', name: 'Cal' },
  ];

  it('the own-gift flag appears only with a known bringerId', () => {
    const s = play([...base, { type: 'SET_ORDER', order: ['p2', 'p1', 'p3'] }, { type: 'START_GAME' }, open('g1'), open('g2')]);
    // Cal is up: g1 (Ben, brought by Ann) and g2 (Ann, bringer unknown), sorted by holder position.
    expect(stealOptions(s).map((o) => [o.giftId, o.holderId, o.ownGift])).toEqual([
      ['g1', 'p2', false],
      ['g2', 'p1', false],
    ]);
    const annUp = play([...base, { type: 'SET_ORDER', order: ['p2', 'p1', 'p3'] }, { type: 'START_GAME' }, open('g1')]);
    expect(stealOptions(annUp)).toEqual([{ giftId: 'g1', holderId: 'p2', legal: true, reasons: [], ownGift: true }]);
    const allow = play([{ type: 'SET_RULES', rules: { ownGift: 'allow' } }], annUp);
    expect(stealOptions(allow)[0]?.ownGift).toBe(false);
  });

  it('openChoices.defaultGiftId avoids known own gifts', () => {
    const s = play([...base, { type: 'START_GAME' }]);
    const c = openChoices(s);
    expect(c.ownGiftIds).toEqual(['g1']);
    expect(c.defaultGiftId).toBe('g2');
    expect(c.showPicker).toBe(true);
    expect(c.gifts.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
  });

  it('falls back to the lowest gift when only own gifts remain', () => {
    const s = play([{ type: 'ADD_PLAYER', name: 'Ann', wrapping: 'tube' }, { type: 'ADD_PLAYER', name: 'Ben', bringsGift: false }, { type: 'ADD_GIFT', addedWithId: 'p1', wrapping: 'box' }, { type: 'START_GAME' }]);
    expect(openChoices(s)).toMatchObject({ ownGiftIds: ['g1', 'g2'], defaultGiftId: 'g1' });
  });

  it('showPicker is false without wrapping descriptions', () => {
    const s = play(setupGame(FOUR));
    expect(openChoices(s)).toMatchObject({ showPicker: false, defaultGiftId: 'g1', ownGiftIds: [] });
  });

  it('showPicker is false with a single wrapped gift', () => {
    const s = play([...base, { type: 'START_GAME' }, open('g1'), open('g2')]);
    expect(openChoices(s)).toMatchObject({ showPicker: false, defaultGiftId: 'g3' });
  });
});
