// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { doneWithExtras, finalRound } from '../../test/fixtures';
import { initialState } from '../reducer';
import { RULE_PRESETS } from '../rules';
import { computeAwards, recapText } from '../stats';
import type { Award, GameEvent, GameState } from '../types';
import { play, setupGame } from './helpers';

const open = (giftId: string, label?: string): GameEvent => (label ? { type: 'OPEN', giftId, label } : { type: 'OPEN', giftId });
const steal = (giftId: string): GameEvent => ({ type: 'STEAL', giftId });
const ids = (awards: Award[]) => awards.map((a) => a.id);
const award = (awards: Award[], id: Award['id']) => awards.find((a) => a.id === id);

function allOpened(names: string[]): GameState {
  return play([...setupGame(names, { finalRound: 'off' }), ...names.map((_, i) => open(`g${i + 1}`, `Gift ${String.fromCharCode(65 + i)}`))]);
}

/** Chaos, Eve's turn: a 7-steal chain (see narrate.test). */
const chaosChain = play([
  ...setupGame(['Ann', 'Ben', 'Cal', 'Dee', 'Eve'], RULE_PRESETS.chaos.rules),
  open('g1', 'Ace'),
  open('g2', 'Bell'),
  open('g3', 'Cap'),
  open('g4', 'Drum'),
  steal('g1'),
  steal('g2'),
  steal('g3'),
  steal('g2'),
  steal('g4'),
  steal('g3'),
  steal('g4'),
]);

describe('computeAwards', () => {
  it('returns nothing before anything happens', () => {
    expect(computeAwards(initialState())).toEqual([]);
  });

  it('Most Coveted, Frostmaker and Steadfast from the frozen-socks game', () => {
    const awards = computeAwards(play(finalRound));
    expect(awards).toEqual([
      { id: 'mostCoveted', title: 'Most Coveted', winners: ['Socks'], detail: 'Stolen 3 times' },
      { id: 'frostmaker', title: 'Frostmaker', winners: ['Dee'], detail: 'Froze 1 gift' },
      { id: 'steadfast', title: 'Steadfast', winners: ['Dee'], detail: 'Kept one gift all game' },
    ]);
  });

  it('Hot Potato counts different gifts held, including final swaps but not trades', () => {
    const done = play(doneWithExtras);
    expect(computeAwards(done)).toEqual([
      { id: 'hotPotato', title: 'Hot Potato', winners: ['Ann'], detail: 'Held 3 different gifts' },
      { id: 'steadfast', title: 'Steadfast', winners: ['Ben'], detail: 'Kept one gift all game' },
    ]);
    // Trades don't make Ben (or anyone) a hot potato, and don't break Steadfast.
    const traded = play([{ type: 'TRADE', giftA: 'g1', giftB: 'g2' }, { type: 'TRADE', giftA: 'g1', giftB: 'g3' }], done);
    expect(computeAwards(traded)).toEqual(computeAwards(done));
  });

  it('Sticky Fingers and Chain Reaction, with ties, capped at 4 awards in priority order', () => {
    const awards = computeAwards(chaosChain);
    expect(ids(awards)).toEqual(['mostCoveted', 'stickyFingers', 'chainReaction', 'hotPotato']);
    expect(award(awards, 'mostCoveted')).toMatchObject({ winners: ['Bell', 'Cap', 'Drum'], detail: 'Stolen twice' });
    expect(award(awards, 'stickyFingers')).toMatchObject({ winners: ['Ann', 'Ben'], detail: 'Took 2 gifts' });
    expect(award(awards, 'chainReaction')).toMatchObject({ winners: ['Eve'], detail: 'Set off a 7-steal chain' });
    expect(award(awards, 'hotPotato')).toMatchObject({ winners: ['Ann', 'Ben'], detail: 'Held 3 different gifts' });
  });

  it('Chain Reaction needs a 3-steal chain', () => {
    const base = play([...setupGame(['Ann', 'Ben', 'Cal', 'Dee']), open('g1'), open('g2'), open('g3'), steal('g1'), steal('g2')]);
    expect(award(computeAwards(base), 'chainReaction')).toBeUndefined();
    expect(award(computeAwards(play([steal('g3')], base)), 'chainReaction')).toMatchObject({
      winners: ['Dee'],
      detail: 'Set off a 3-steal chain',
    });
  });

  it('Most Coveted needs 2 steals and omits ties of more than 3', () => {
    const s = allOpened(['Ann', 'Ben', 'Cal', 'Dee', 'Eve']);
    const withCounts = (counts: number[]): GameState => {
      const gifts = { ...s.gifts };
      counts.forEach((c, i) => {
        const g = gifts[`g${i + 1}`];
        if (g) gifts[g.id] = { ...g, stealCount: c };
      });
      return { ...s, gifts };
    };
    expect(award(computeAwards(withCounts([1, 1, 0, 0, 0])), 'mostCoveted')).toBeUndefined();
    expect(award(computeAwards(withCounts([2, 2, 2, 0, 0])), 'mostCoveted')?.winners).toEqual(['Gift A', 'Gift B', 'Gift C']);
    expect(award(computeAwards(withCounts([2, 2, 2, 2, 0])), 'mostCoveted')).toBeUndefined();
    expect(award(computeAwards(withCounts([2, 2, 2, 2, 3])), 'mostCoveted')).toMatchObject({ winners: ['Gift E'], detail: 'Stolen 3 times' });
  });

  it('Steadfast shows only for 1–3 players', () => {
    expect(award(computeAwards(allOpened(['Ann', 'Ben', 'Cal'])), 'steadfast')).toMatchObject({
      winners: ['Ann', 'Ben', 'Cal'],
      detail: 'Each kept one gift all game',
    });
    expect(award(computeAwards(allOpened(['Ann', 'Ben', 'Cal', 'Dee'])), 'steadfast')).toBeUndefined();
    // A robbed player is never steadfast.
    const robbed = play([...setupGame(['Ann', 'Ben', 'Cal', 'Dee'], { finalRound: 'off' }), open('g1'), steal('g1'), open('g2'), open('g3'), open('g4')]);
    expect(award(computeAwards(robbed), 'steadfast')?.winners).toEqual(['Ben', 'Cal', 'Dee']);
  });

  it('never emits emoji', () => {
    for (const s of [play(finalRound), play(doneWithExtras), chaosChain]) {
      for (const a of computeAwards(s)) expect(JSON.stringify(a)).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe('recapText', () => {
  it('is exact for the done-with-extras fixture', () => {
    expect(recapText(play(doneWithExtras), 'Dec 18')).toBe(
      [
        'Family Swap · Dec 18',
        '',
        'Who went home with what',
        'Ann: Candle (stolen 1×)',
        'Ben: Socks (stolen 1×)',
        'Cal: Mug',
        '',
        'Still under the tree: Gift #4 (big gold bag)',
        '',
        'Awards',
        'Hot Potato: Ann · Held 3 different gifts',
        'Steadfast: Ben · Kept one gift all game',
      ].join('\n'),
    );
  });

  it('includes left-early, frozen and leftover lines', () => {
    const s = play([
      { type: 'SET_TITLE', title: 'Office Swap' },
      ...setupGame(['Ann', 'Ben', 'Cal', 'Dee'], { finalRound: 'off', stealLimit: 1 }).filter((e) => e.type !== 'START_GAME'),
      { type: 'ADD_GIFT' },
      { type: 'START_GAME' },
      open('g1', 'Socks'),
      steal('g1'),
      open('g2', 'Mug'),
      { type: 'REMOVE_PLAYER', playerId: 'p1' },
      open('g3', 'Candle'),
      open('g4'),
    ]);
    expect(s.phase).toBe('done');
    expect(recapText(s, '')).toBe(
      [
        'Office Swap',
        '',
        'Who went home with what',
        'Ben: Socks (stolen 1×, frozen)',
        'Cal: Candle',
        'Dee: Mystery gift #4',
        'Ann went home early with Mug',
        '',
        'Still under the tree: Gift #5',
        '',
        'Awards',
        'Frostmaker: Ben · Froze 1 gift',
        'Steadfast: Ben, Cal, Dee · Each kept one gift all game',
      ].join('\n'),
    );
  });

  it('has no emoji', () => {
    expect(recapText(play(doneWithExtras), 'Dec 18')).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
