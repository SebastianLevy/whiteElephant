// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { doneWithExtras, finalRound, midChainFrozen, setup4, turnStart } from '../../test/fixtures';
import { createDoc, docReducer } from '../doc';
import {
  STEAL_VERBS,
  bannerCopy,
  cantStealText,
  describeEvent,
  narrateMove,
  narrateNext,
  reasonText,
  stealCountText,
  stealVerb,
  undoLabel,
} from '../narrate';
import { initialState } from '../reducer';
import { RULE_PRESETS } from '../rules';
import type { GameDoc, GameEvent, GameState, IneligibleReason, MoveKind } from '../types';
import { play, setupGame, unwrap } from './helpers';

const open = (giftId: string, label?: string): GameEvent => (label ? { type: 'OPEN', giftId, label } : { type: 'OPEN', giftId });
const steal = (giftId: string): GameEvent => ({ type: 'STEAL', giftId });
const last = (s: GameState) => {
  const m = s.moves.at(-1);
  if (!m) throw new Error('no moves');
  return narrateMove(s, m);
};

function docFor(events: readonly GameEvent[]): { doc: GameDoc; state: GameState } {
  let doc = createDoc('d', 0);
  let state = initialState();
  for (const event of events) {
    const r = unwrap(docReducer(doc, { type: 'APPLY', event: { ...event, at: 0 } }, state));
    doc = r.doc;
    state = r.state;
  }
  return { doc, state };
}

describe('stealVerb', () => {
  it('cycles through the four verbs', () => {
    expect(STEAL_VERBS).toEqual(['Snatched!', 'Swiped!', 'Pilfered!', 'Yoink.']);
    expect([0, 1, 2, 3, 4, 7].map(stealVerb)).toEqual(['Snatched!', 'Swiped!', 'Pilfered!', 'Yoink.', 'Snatched!', 'Yoink.']);
  });
});

describe('narrateMove', () => {
  const outputs = new Map<MoveKind, string[]>();
  const say = (kind: MoveKind, s: GameState) => {
    const m = s.moves.at(-1);
    expect(m?.kind).toBe(kind);
    const text = last(s);
    outputs.set(kind, [...(outputs.get(kind) ?? []), text]);
    return text;
  };

  it('start / open / steal', () => {
    const s = play(turnStart);
    expect(say('start', s)).toBe('The game began. Ann went first.');
    const opened = play([open('g1', 'Socks')], s);
    expect(say('open', opened)).toBe('Ann opened Socks.');
    expect(say('open', play([open('g1')], s))).toBe('Ann opened Mystery gift #1.');
    expect(say('steal', play([steal('g1')], opened))).toBe('Ben took Socks from Ann (1/3).');
  });

  it('steal with a freeze and with no limit', () => {
    expect(say('steal', play(midChainFrozen))).toBe('Dee took Socks from Cal. Frozen solid.');
    const chaos = play([...setupGame(['Ann', 'Ben'], RULE_PRESETS.chaos.rules), open('g1', 'Mug'), steal('g1')]);
    expect(say('steal', chaos)).toBe('Ben took Mug from Ann (1×).');
  });

  it('a steal reads against the limit in force when it was made, not after a rule change', () => {
    const s = play([...setupGame(['Ann', 'Ben', 'Cal']), open('g1', 'Mug'), steal('g1')]);
    const m = s.moves.at(-1);
    expect(m).toMatchObject({ kind: 'steal', limitAt: 3 });
    const tightened = play([{ type: 'SET_RULES', rules: { stealLimit: 1 } }], s);
    const loosened = play([{ type: 'SET_RULES', rules: { stealLimit: null } }], s);
    for (const later of [tightened, loosened]) {
      const past = later.moves.find((x) => x.kind === 'steal');
      if (!past) throw new Error('no steal');
      expect(narrateMove(later, past)).toBe('Ben took Mug from Ann (1/3).');
      expect(stealCountText(later, past)).toBe('1/3');
    }
    // Moves recorded with no limit stay "×" after a limit is introduced.
    const chaos = play([...setupGame(['Ann', 'Ben', 'Cal'], { stealLimit: null }), open('g1', 'Mug'), steal('g1')]);
    const limited = play([{ type: 'SET_RULES', rules: { stealLimit: 5 } }], chaos);
    const past = limited.moves.find((x) => x.kind === 'steal');
    if (!past) throw new Error('no steal');
    expect(narrateMove(limited, past)).toBe('Ben took Mug from Ann (1×).');
    // Older records without limitAt fall back to the current rule.
    const { limitAt: _drop, ...legacy } = past;
    expect(stealCountText(limited, legacy)).toBe('1/5');
  });

  it('finalSwap / finalKeep / endGame / trade', () => {
    const fin = play(finalRound);
    expect(say('finalSwap', play([{ type: 'FINAL_SWAP', giftId: 'g4' }], fin))).toBe('Ann swapped Mug for Book with Cal.');
    const frozenSwap = play([...setupGame(['Ann', 'Ben'], { stealLimit: 1 }), open('g1', 'Mug'), open('g2', 'Hat'), { type: 'FINAL_SWAP', giftId: 'g2' }]);
    expect(say('finalSwap', frozenSwap)).toBe('Ann swapped Mug for Hat with Ben. Frozen solid.');
    expect(say('finalKeep', play([{ type: 'FINAL_KEEP' }], fin))).toBe('Ann kept Mug.');
    expect(say('endGame', play([{ type: 'END_GAME' }], fin))).toBe('The host wrapped it up.');
    const done = play(doneWithExtras);
    expect(say('trade', play([{ type: 'TRADE', giftA: 'g1', giftB: 'g2' }], done))).toBe('Ben and Cal traded gifts.');
  });

  it('defer / lateJoin / lateGift / leave / rules / reorder', () => {
    const s = play(turnStart);
    expect(say('defer', play([{ type: 'DEFER_TURN' }], s))).toBe('Ann will go later.');
    expect(say('lateJoin', play([{ type: 'ADD_PLAYER', name: 'Eve' }], s))).toBe('Welcome, Eve! Eve goes last.');
    expect(say('lateGift', play([{ type: 'ADD_GIFT' }], s))).toBe('Another gift joined the pile.');
    const opened = play([open('g1', 'Socks'), open('g2')], s);
    expect(say('leave', play([{ type: 'REMOVE_PLAYER', playerId: 'p1' }], opened))).toBe('Ann headed home with Socks.');
    expect(say('leave', play([{ type: 'REMOVE_PLAYER', playerId: 'p4' }], opened))).toBe('Dee left the game.');
    expect(say('rules', play([{ type: 'SET_RULES', rules: { stealLimit: 2 } }], s))).toBe('House rules changed: Freezes after 2 steals.');
    expect(say('rules', play([{ type: 'SET_RULES', rules: { finalRound: 'chain', maxTimesRobbed: 1 } }], s))).toBe(
      'House rules changed: Safe after losing 1 gift until the final swap · Final swap chain for Ann.',
    );
    expect(say('reorder', play([{ type: 'SET_ORDER', order: ['p3', 'p1', 'p2', 'p4'] }], s))).toBe('New order. Cal goes first.');
  });

  it('covered every move kind, with no emoji anywhere', () => {
    const kinds: MoveKind[] = ['start', 'open', 'steal', 'finalSwap', 'finalKeep', 'endGame', 'trade', 'defer', 'lateJoin', 'lateGift', 'leave', 'rules', 'reorder'];
    expect([...outputs.keys()].sort()).toEqual([...kinds].sort());
    for (const texts of outputs.values()) for (const t of texts) expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe('narrateNext', () => {
  it('describes who acts now', () => {
    expect(narrateNext(play(setup4))).toBe('');
    expect(narrateNext(play(turnStart))).toBe("Ann's up: open a gift or steal.");
    expect(narrateNext(play(midChainFrozen))).toBe('Cal, your move.');
    expect(narrateNext(play(finalRound))).toBe('Ann, swap or keep?');
    expect(narrateNext(play(doneWithExtras))).toBe("That's a wrap.");
  });
});

describe('reasonText', () => {
  it('has copy for every reason', () => {
    const s = play([...turnStart, open('g1'), steal('g1')]); // Ann is the victim
    const cases: [IneligibleReason, string][] = [
      ['frozen', "Frozen · can't be stolen"],
      ['offLimits', 'Ben is off-limits'],
      ['turnCap', 'Steal limit for this turn reached'],
      ['stealBack', 'Just taken from Ann'],
      ['stolenThisTurn', 'Already stolen this turn'],
      ['holderProtected', 'Ben is safe now'],
      ['alreadySwapped', 'Already swapped this round'],
    ];
    for (const [r, text] of cases) expect(reasonText(s, r, 'p2')).toBe(text);
    expect(reasonText(s, 'offLimits')).toBe('Off-limits');
  });
});

describe('cantStealText', () => {
  it('maps canSteal reasons to copy', () => {
    expect(cantStealText(play(turnStart))).toBe('Nothing to steal yet. Open one!');
    const capped = play([...setupGame(['Ann', 'Ben', 'Cal'], { maxStealsPerTurn: 1 }), open('g1'), steal('g1')]);
    expect(cantStealText(capped)).toBe("That's 1 steal this turn. Time to open one.");
    // Blocked only by steal-back / once-per-turn: nothing is frozen or off-limits, so say so neutrally.
    const blocked = play([...turnStart, open('g1'), steal('g1')]);
    expect(cantStealText(blocked)).toBe('Nothing can be stolen right now. Open one!');
    expect(cantStealText(play([...turnStart, open('g1')]))).toBeNull();
    expect(cantStealText(play(setup4))).toBeNull();
  });

  it('names the real reason when everything is blocked', () => {
    const s4 = play([
      ...setupGame(['Ann', 'Ben', 'Cal', 'Dee'], { stealLimit: 1 }),
      open('g1'), // Ann
      steal('g1'), // Ben takes g1 (now frozen); Ann's move
      open('g2'),
      steal('g2'), // Cal takes g2 (now frozen); Ann's move
      open('g3'), // Dee is up: g1, g2 frozen; g3 (Ann's) is not
    ]);
    expect(s4.turn?.actorId).toBe('p4');
    const mixed = play([{ type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true }], s4);
    expect(cantStealText(mixed)).toBe("Everything's frozen or off-limits. Open one!");
    const onlyFrozen = play([steal('g3')], s4); // g3 freezes too; Ann faces only frozen gifts
    expect(onlyFrozen.turn?.actorId).toBe('p1');
    expect(cantStealText(onlyFrozen)).toBe("Everything's frozen. Open one!");
  });

  it('in the final round with nothing to take, the actor keeps their gift', () => {
    const s = play([{ type: 'SET_OFF_LIMITS', playerId: 'p2', offLimits: true }, { type: 'SET_OFF_LIMITS', playerId: 'p3', offLimits: true }], play(finalRound));
    expect(cantStealText(s)).toBe("Nothing's up for grabs. Ann keeps Mug.");
  });
});

describe('bannerCopy', () => {
  it('setup', () => {
    expect(bannerCopy(play(setup4))).toEqual({
      tone: 'setup',
      overline: 'Getting ready',
      name: 'Office Swap',
      hint: '4 players · 4 gifts',
      meta: '',
      long: false,
    });
    expect(bannerCopy(play([{ type: 'ADD_PLAYER', name: 'Ann' }]))).toMatchObject({ name: 'White Elephant', hint: '1 player · 1 gift' });
  });

  it('turn', () => {
    expect(bannerCopy(play(turnStart))).toEqual({
      tone: 'turn',
      overline: 'Turn 1 of 4',
      name: "Ann's up",
      hint: 'Open a gift',
      meta: 'Next: Ben, then Cal',
      long: false,
    });
    const third = play([...turnStart, open('g1', 'Socks'), open('g2', 'Mug'), open('g3', 'Candle')]);
    expect(bannerCopy(third)).toMatchObject({ overline: 'Turn 4 of 4', hint: 'Open a gift or steal one of 3', meta: 'Last turn' });
    const second = play([...turnStart, open('g1'), open('g2')]);
    expect(bannerCopy(second).meta).toBe('Next: Dee');
  });

  it('victim, with the steal verb overline and the "not" hint', () => {
    const s = play([...turnStart, open('g1', 'Socks'), steal('g1')]);
    expect(bannerCopy(s)).toEqual({
      tone: 'victim',
      overline: 'Pilfered! Ben took Socks.',
      name: 'Ann, your move',
      hint: 'Open a gift · not Socks',
      meta: 'Turn 2 of 4 · Steal 1 this turn',
      long: false,
    });
  });

  it('victim after a freeze', () => {
    expect(bannerCopy(play(midChainFrozen))).toEqual({
      tone: 'victim',
      overline: 'Frozen solid. Dee keeps Socks.',
      name: 'Cal, your move',
      hint: 'Open a gift or steal one of 2 · not Socks',
      meta: 'Turn 4 of 4 · Steal 1 this turn',
      long: false,
    });
  });

  it('victim "not" hint lists two gifts then +n', () => {
    // Chaos, Eve's turn: Ann loses g1, g2 and g4 in one chain.
    const s = play([
      ...setupGame(['Ann', 'Ben', 'Cal', 'Dee', 'Eve'], RULE_PRESETS.chaos.rules),
      open('g1', 'Ace'),
      open('g2', 'Bell'),
      open('g3', 'Cap'),
      open('g4', 'Drum'),
      steal('g1'), // Eve ← Ann
      steal('g2'), // Ann ← Ben
      steal('g3'), // Ben ← Cal
      steal('g2'), // Cal ← Ann
      steal('g4'), // Ann ← Dee
      steal('g3'), // Dee ← Ben
      steal('g4'), // Ben ← Ann
    ]);
    expect(s.turn?.takenFrom.p1).toEqual(['g1', 'g2', 'g4']);
    expect(bannerCopy(s)).toMatchObject({
      tone: 'victim',
      name: 'Ann, your move',
      hint: 'Open a gift or steal one of 1 · not Ace, Bell +1',
      meta: 'Turn 5 of 5 · Steal 7 this turn',
    });
  });

  it('final', () => {
    expect(bannerCopy(play(finalRound))).toEqual({
      tone: 'final',
      overline: 'Final swap',
      name: 'Ann, final swap?',
      hint: 'Swap for one of 2, or keep Mug.',
      meta: '',
      long: false,
    });
    const chain = play([...setupGame(['Ann', 'Ben', 'Cal'], { finalRound: 'chain' }), open('g1', 'A'), open('g2', 'B'), open('g3', 'C'), { type: 'FINAL_SWAP', giftId: 'g2' }]);
    expect(bannerCopy(chain)).toMatchObject({ name: 'Ben, final swap?', hint: 'Swap for one of 1, or keep A.', meta: '1 swap so far' });
    const stuck = play([{ type: 'SET_OFF_LIMITS', playerId: 'p2', offLimits: true }, { type: 'SET_OFF_LIMITS', playerId: 'p3', offLimits: true }], play(finalRound));
    expect(bannerCopy(stuck).hint).toBe("Nothing's up for grabs. Ann keeps Mug.");
  });

  it('done', () => {
    expect(bannerCopy(play(doneWithExtras))).toEqual({
      tone: 'done',
      overline: 'Family Swap',
      name: "That's a wrap.",
      hint: 'See who went home with what',
      meta: '',
      long: false,
    });
  });

  it('flags long names', () => {
    const s = play(setupGame(['Bartholomew Fitzgerald', 'Ben']));
    expect(bannerCopy(s)).toMatchObject({ name: "Bartholomew Fitzgerald's up", long: true });
  });
});

describe('describeEvent', () => {
  it('has a phrase for every non-move event', () => {
    const s = play([...setup4, { type: 'REMOVE_PLAYER', playerId: 'p4' }]);
    const opened = play([...turnStart, open('g1', 'Socks')]);
    const cases: [GameState, GameEvent, string][] = [
      [s, { type: 'SET_TITLE', title: 'x' }, 'title change'],
      [s, { type: 'ADD_PLAYER', name: '  Eve ' }, 'adding Eve'],
      [s, { type: 'RENAME_PLAYER', playerId: 'p1', name: 'Anna' }, 'rename'],
      [s, { type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true }, 'off-limits change'],
      [s, { type: 'REMOVE_PLAYER', playerId: 'p4' }, 'removing Dee'],
      [s, { type: 'ADD_GIFT' }, 'adding a gift'],
      [s, { type: 'REMOVE_GIFT', giftId: 'g1' }, 'removing a gift'],
      [s, { type: 'SET_ORDER', order: [] }, 'order change'],
      [s, { type: 'SHUFFLE', seed: 1 }, 'shuffle'],
      [s, { type: 'SET_RULES', rules: {} }, 'rule change'],
      [opened, { type: 'EDIT_GIFT', giftId: 'g1', label: 'Socks' }, 'edit to Socks'],
    ];
    for (const [state, e, phrase] of cases) {
      expect(describeEvent(state, e)).toBe(phrase);
      expect(describeEvent(state, e)).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe('undoLabel', () => {
  it('is null when nothing can be undone (incl. right after START_GAME)', () => {
    const { doc, state } = docFor(turnStart);
    expect(undoLabel(state, doc)).toBeNull();
    expect(undoLabel(initialState(), createDoc('x', 0))).toBeNull();
  });

  it('names the move, without the trailing period', () => {
    const { doc, state } = docFor([...turnStart, open('g1', 'Socks'), steal('g1')]);
    expect(undoLabel(state, doc)).toBe('Undo: Ben took Socks from Ann (1/3)');
  });

  it('describes non-move events', () => {
    const edited = docFor([...turnStart, open('g1'), { type: 'EDIT_GIFT', giftId: 'g1', label: 'Fondue set' }]);
    expect(undoLabel(edited.state, edited.doc)).toBe('Undo edit to Fondue set');
    const setup = docFor(setup4);
    expect(undoLabel(setup.state, setup.doc)).toBe('Undo adding Dee');
  });
});

describe('no emoji in any narrate output', () => {
  it('holds across every fixture state', () => {
    const reasons: IneligibleReason[] = ['frozen', 'offLimits', 'turnCap', 'stealBack', 'stolenThisTurn', 'holderProtected', 'alreadySwapped'];
    for (const events of [setup4, turnStart, midChainFrozen, finalRound, doneWithExtras]) {
      const s = play(events);
      const texts = [
        ...Object.values(bannerCopy(s)).filter((v): v is string => typeof v === 'string'),
        narrateNext(s),
        cantStealText(s) ?? '',
        ...reasons.map((r) => reasonText(s, r, 'p2')),
        ...s.moves.map((m) => narrateMove(s, m)),
      ];
      for (const t of texts) expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});
