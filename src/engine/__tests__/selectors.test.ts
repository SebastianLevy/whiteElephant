// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { EngineException } from '../errors';
import { initialState } from '../reducer';
import {
  canAddPlayer,
  canDefer,
  canRemovePlayer,
  canStart,
  chainLength,
  getGift,
  getPlayer,
  giftDisplayName,
  giftJourney,
  hasStarted,
  heldGift,
  holdings,
  hottestGiftId,
  lastMove,
  openedGifts,
  playerName,
  progress,
  stillToOpen,
  turnLabel,
  unnamedGifts,
  upNext,
} from '../selectors';
import type { GameEvent, Rules } from '../types';
import { play, setupGame } from './helpers';

const open = (giftId: string, label?: string): GameEvent => (label ? { type: 'OPEN', giftId, label } : { type: 'OPEN', giftId });
const steal = (giftId: string): GameEvent => ({ type: 'STEAL', giftId });
const FOUR = ['Ann', 'Ben', 'Cal', 'Dee'];
const FIVE = [...FOUR, 'Eve'];

describe('lookups', () => {
  const s = play([...setupGame(['Ann', 'Ben']), open('g2', 'Socks')]);

  it('getPlayer / getGift throw EngineException when missing', () => {
    expect(getPlayer(s, 'p1').name).toBe('Ann');
    expect(getGift(s, 'g2').label).toBe('Socks');
    expect(() => getPlayer(s, 'p9')).toThrow(EngineException);
    expect(() => getGift(s, 'g9')).toThrow(EngineException);
    expect(() => getPlayer(s, 'toString')).toThrow(EngineException);
  });

  it('playerName is empty for unknown ids', () => {
    expect(playerName(s, 'p2')).toBe('Ben');
    expect(playerName(s, 'nope')).toBe('');
    expect(playerName(s, null)).toBe('');
    expect(playerName(s, undefined)).toBe('');
  });

  it('giftDisplayName uses label, then Mystery gift #openIndex, then Gift #number', () => {
    const t = play([open('g1')], s);
    expect(giftDisplayName(getGift(t, 'g2'))).toBe('Socks');
    expect(giftDisplayName(getGift(t, 'g1'))).toBe('Mystery gift #2');
    const fresh = play([{ type: 'ADD_PLAYER', name: 'Ann' }, { type: 'ADD_PLAYER', name: 'Ben' }]);
    expect(giftDisplayName(getGift(fresh, 'g2'))).toBe('Gift #2');
  });

  it('heldGift, lastMove, chainLength, hasStarted', () => {
    expect(heldGift(s, 'p1')?.id).toBe('g2');
    expect(heldGift(s, 'p2')).toBeNull();
    expect(lastMove(s)?.kind).toBe('open');
    expect(lastMove(initialState())).toBeNull();
    expect(chainLength(s)).toBe(0);
    expect(chainLength(play([steal('g2')], s))).toBe(1);
    expect(hasStarted(s)).toBe(true);
    expect(hasStarted(initialState())).toBe(false);
  });
});

describe('holdings', () => {
  it('reports actor, turnOwner, holding and waiting statuses mid-chain', () => {
    const s = play([...setupGame(FOUR), open('g1'), open('g2'), steal('g1')]);
    // Turn 3: Cal took g1 from Ann; Ann is the actor.
    expect(holdings(s).map((r) => [r.player.id, r.gift?.id ?? null, r.position, r.status])).toEqual([
      ['p1', null, 1, 'actor'],
      ['p2', 'g2', 2, 'holding'],
      ['p3', 'g1', 3, 'turnOwner'],
      ['p4', null, 4, 'waiting'],
    ]);
  });

  it('lists players who went home with a gift last, as left', () => {
    const s = play([...setupGame(FOUR), open('g1'), open('g2'), { type: 'REMOVE_PLAYER', playerId: 'p1' }]);
    const rows = holdings(s);
    expect(rows.map((r) => [r.player.id, r.position, r.status])).toEqual([
      ['p2', 1, 'holding'],
      ['p3', 2, 'actor'],
      ['p4', 3, 'waiting'],
      ['p1', null, 'left'],
    ]);
    expect(rows.at(-1)?.gift?.id).toBe('g1');
  });

  it('omits players removed without a gift', () => {
    const s = play([...setupGame(FOUR), { type: 'REMOVE_PLAYER', playerId: 'p4' }]);
    expect(holdings(s).map((r) => r.player.id)).toEqual(['p1', 'p2', 'p3']);
  });

  it('is all holding in done, all waiting in setup', () => {
    const done = play([...setupGame(['Ann', 'Ben'], { finalRound: 'off' }), open('g1'), open('g2')]);
    expect(holdings(done).map((r) => r.status)).toEqual(['holding', 'holding']);
    const setup = play([{ type: 'ADD_PLAYER', name: 'Ann' }]);
    expect(holdings(setup).map((r) => r.status)).toEqual(['waiting']);
  });

  it('marks the final actor', () => {
    const fin = play([...setupGame(['Ann', 'Ben']), open('g1'), open('g2')]);
    expect(holdings(fin).map((r) => r.status)).toEqual(['actor', 'holding']);
  });
});

describe('progress / stillToOpen / opened lists', () => {
  it('counts opened and wrapped gifts', () => {
    const s = play([...setupGame(FOUR), { type: 'ADD_GIFT' }, open('g3'), open('g1')]);
    expect(progress(s)).toEqual({ opened: 2, total: 5, wrappedLeft: 3 });
    expect(stillToOpen(s)).toBe(2);
    expect(openedGifts(s).map((g) => g.id)).toEqual(['g3', 'g1']);
    expect(stillToOpen(initialState())).toBe(0);
  });

  it('unnamedGifts: opened, not gone home, unlabelled; newest first', () => {
    const s = play([...setupGame(FIVE), open('g1'), open('g2', 'Mug'), open('g3'), open('g4')]);
    expect(unnamedGifts(s).map((g) => g.id)).toEqual(['g4', 'g3', 'g1']);
    const gone = play([{ type: 'REMOVE_PLAYER', playerId: 'p3' }], s);
    expect(unnamedGifts(gone).map((g) => g.id)).toEqual(['g4', 'g1']);
  });
});

describe('hottestGiftId', () => {
  const chainSteals = (rules: Partial<Rules>) =>
    play([...setupGame(FIVE, rules), open('g1'), steal('g1'), open('g2'), steal('g2'), open('g3'), steal('g1')]);

  it('default limit 3 has threshold 2: max stealCount among unfrozen gifts', () => {
    const s = chainSteals({});
    expect(s.gifts.g1?.stealCount).toBe(2);
    expect(hottestGiftId(s)).toBe('g1');
  });

  it('limit 2 gives threshold 1 and skips frozen gifts', () => {
    const s = chainSteals({ stealLimit: 2 });
    // g1 is frozen (2/2); g2 has 1 steal.
    expect(hottestGiftId(s)).toBe('g2');
  });

  it('limit 1 gives null', () => {
    expect(hottestGiftId(play([...setupGame(FOUR, { stealLimit: 1 }), open('g1'), open('g2'), steal('g2')]))).toBeNull();
  });

  it('ties go to the lowest openIndex', () => {
    const s = play([...setupGame(FIVE, { stealLimit: 2 }), open('g3'), open('g1'), steal('g1'), open('g2'), steal('g3')]);
    expect(s.gifts.g1?.stealCount).toBe(1);
    expect(s.gifts.g3?.stealCount).toBe(1);
    expect(hottestGiftId(s)).toBe('g3');
  });

  it('unlimited uses threshold 2', () => {
    const s = play([...setupGame(FOUR, { stealLimit: null }), open('g1'), steal('g1')]);
    expect(hottestGiftId(s)).toBeNull();
    expect(hottestGiftId(play([open('g2'), steal('g1')], s))).toBe('g1');
  });
});

describe('upNext / turnLabel', () => {
  it('lists the next n players and the turn number', () => {
    const s = play(setupGame(FOUR));
    expect(upNext(s)).toEqual(['p2', 'p3']);
    expect(upNext(s, 3)).toEqual(['p2', 'p3', 'p4']);
    expect(turnLabel(s)).toEqual({ turn: 1, of: 4 });
    const last = play([open('g1'), open('g2'), open('g3')], s);
    expect(upNext(last)).toEqual([]);
    expect(turnLabel(last)).toEqual({ turn: 4, of: 4 });
    expect(turnLabel(initialState())).toBeNull();
    expect(upNext(initialState())).toEqual([]);
  });
});

describe('giftJourney', () => {
  it('collects moves that touch the gift as giftId or otherGiftId', () => {
    const s = play([...setupGame(['Ann', 'Ben', 'Cal']), open('g1'), steal('g1'), open('g2'), open('g3'), { type: 'FINAL_SWAP', giftId: 'g3' }]);
    expect(giftJourney(s, 'g1').map((m) => m.kind)).toEqual(['open', 'steal']);
    expect(giftJourney(s, 'g2').map((m) => m.kind)).toEqual(['open', 'finalSwap']);
    expect(giftJourney(s, 'g3').map((m) => m.kind)).toEqual(['open', 'finalSwap']);
  });
});

describe('canStart', () => {
  it('reports players, gifts and phase', () => {
    expect(canStart(initialState())).toEqual({ ok: false, reason: 'NOT_ENOUGH_PLAYERS' });
    const two = play([{ type: 'ADD_PLAYER', name: 'Ann' }, { type: 'ADD_PLAYER', name: 'Ben', bringsGift: false }]);
    expect(canStart(two)).toEqual({ ok: false, reason: 'NOT_ENOUGH_GIFTS', missingGifts: 1 });
    expect(canStart(play([{ type: 'ADD_GIFT' }], two))).toEqual({ ok: true });
    expect(canStart(play(setupGame(['Ann', 'Ben'])))).toEqual({ ok: false, reason: 'WRONG_PHASE' });
  });
});

describe('canRemovePlayer', () => {
  it('setup: remove, with canRemoveGift when they have a wrapped gift', () => {
    const s = play([{ type: 'ADD_PLAYER', name: 'Ann' }, { type: 'ADD_PLAYER', name: 'Ben', bringsGift: false }]);
    expect(canRemovePlayer(s, 'p1')).toEqual({ ok: true, mode: 'remove', canRemoveGift: true });
    expect(canRemovePlayer(s, 'p2')).toEqual({ ok: true, mode: 'remove', canRemoveGift: false });
    expect(canRemovePlayer(s, 'p9').ok).toBe(false);
  });

  it('playing: leaveWithGift for holders, remove for the rest; blocked mid-chain and below 2', () => {
    const s = play([...setupGame(FOUR), open('g1')]);
    expect(canRemovePlayer(s, 'p1')).toEqual({ ok: true, mode: 'leaveWithGift', canRemoveGift: false });
    expect(canRemovePlayer(s, 'p2')).toEqual({ ok: true, mode: 'remove', canRemoveGift: true });
    expect(canRemovePlayer(s, 'p4')).toEqual({ ok: true, mode: 'remove', canRemoveGift: true });
    const chain = play([steal('g1')], s);
    expect(canRemovePlayer(chain, 'p4')).toMatchObject({ ok: false, reason: 'Wait until this turn ends.' });
    const two = play(setupGame(['Ann', 'Ben']));
    expect(canRemovePlayer(two, 'p2')).toMatchObject({ ok: false, reason: 'A game needs at least 2 players.' });
  });

  it('final: anyone but the actor leaves with their gift; done: never', () => {
    const fin = play([...setupGame(['Ann', 'Ben', 'Cal']), open('g1'), open('g2'), open('g3')]);
    expect(canRemovePlayer(fin, 'p2')).toEqual({ ok: true, mode: 'leaveWithGift', canRemoveGift: false });
    expect(canRemovePlayer(fin, 'p1').ok).toBe(false);
    const done = play([{ type: 'FINAL_KEEP' }], fin);
    expect(canRemovePlayer(done, 'p2').ok).toBe(false);
  });
});

describe('canDefer', () => {
  it('needs playing, no steals and someone after the actor', () => {
    const s = play(setupGame(['Ann', 'Ben', 'Cal']));
    expect(canDefer(s)).toBe(true);
    expect(canDefer(play([open('g1'), steal('g1')], s))).toBe(false);
    expect(canDefer(play([open('g1'), open('g2')], s))).toBe(false);
    expect(canDefer(initialState())).toBe(false);
  });
});

describe('canAddPlayer', () => {
  it('setup is always fine; playing needs a gift or a spare; final and done never', () => {
    expect(canAddPlayer(initialState(), false)).toEqual({ ok: true });
    const s = play(setupGame(['Ann', 'Ben']));
    expect(canAddPlayer(s, true)).toEqual({ ok: true });
    expect(canAddPlayer(s, false)).toEqual({ ok: false, reason: 'Not enough gifts for another player. Add a gift first.' });
    expect(canAddPlayer(play([{ type: 'ADD_GIFT' }], s), false)).toEqual({ ok: true });
    const fin = play([open('g1'), open('g2')], s);
    expect(canAddPlayer(fin, true).ok).toBe(false);
  });
});
