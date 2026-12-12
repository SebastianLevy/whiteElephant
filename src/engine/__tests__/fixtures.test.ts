// @vitest-environment node
/** Verifies the UI fixtures in src/test/fixtures.ts end in the states their comments promise. */
import { describe, expect, it } from 'vitest';
import { doneWithExtras, finalRound, midChainFrozen, setup4, turnStart } from '../../test/fixtures';
import { bannerCopy } from '../narrate';
import { actorId, isFrozen, leftoverGifts, stealOptions } from '../selectors';
import { holderOf, play } from './helpers';

describe('fixtures', () => {
  it('setup4: four players, four anonymous gifts', () => {
    const s = play(setup4);
    expect(s.phase).toBe('setup');
    expect(s.title).toBe('Office Swap');
    expect(s.order).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(s.giftOrder).toEqual(['g1', 'g2', 'g3', 'g4']);
    expect(Object.values(s.gifts).every((g) => g.bringerId === null)).toBe(true);
  });

  it("turnStart: Ann's up, next Ben then Cal", () => {
    const s = play(turnStart);
    expect(bannerCopy(s)).toMatchObject({ name: "Ann's up", meta: 'Next: Ben, then Cal' });
  });

  it('midChainFrozen: Cal is the victim; Socks is frozen with Dee', () => {
    const s = play(midChainFrozen);
    expect(actorId(s)).toBe('p3');
    expect(holderOf(s, 'g1')).toBe('p4');
    expect(isFrozen(s, 'g1')).toBe(true);
    expect(stealOptions(s).filter((o) => o.legal).map((o) => [o.giftId, o.holderId])).toEqual([
      ['g2', 'p1'],
      ['g3', 'p2'],
    ]);
    expect(s.gifts.g4?.status).toBe('wrapped');
  });

  it('finalRound: Ann holds Mug and may swap or keep', () => {
    const s = play(finalRound);
    expect(s.phase).toBe('final');
    expect(s.final?.actorId).toBe('p1');
    expect([holderOf(s, 'g2'), holderOf(s, 'g3'), holderOf(s, 'g4'), holderOf(s, 'g1')]).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(stealOptions(s).find((o) => o.giftId === 'g1')?.reasons).toEqual(['frozen']);
  });

  it('doneWithExtras: Ann has Candle, Ben Socks, Cal Mug; g4 left wrapped', () => {
    const s = play(doneWithExtras);
    expect(s.phase).toBe('done');
    expect([holderOf(s, 'g3'), holderOf(s, 'g1'), holderOf(s, 'g2')]).toEqual(['p1', 'p2', 'p3']);
    expect(leftoverGifts(s).map((g) => [g.id, g.wrapping])).toEqual([['g4', 'big gold bag']]);
    expect(Object.values(s.gifts).every((g) => g.bringerId === null)).toBe(true);
  });
});
