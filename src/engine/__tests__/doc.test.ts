// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, createDoc, docReducer } from '../doc';
import { initialState } from '../reducer';
import { replay } from '../replay';
import { DEFAULT_RULES } from '../rules';
import type { DocAction, GameDoc, GameEvent, GameState, LoggedEvent } from '../types';
import { expectEngineError, setupGame, unwrap } from './helpers';

const stamp = (e: GameEvent, at = 100): LoggedEvent => ({ ...e, at });

/** Applies events through docReducer, threading the cached state. */
function build(events: readonly GameEvent[], doc = createDoc('d1', 1)): { doc: GameDoc; state: GameState } {
  let state = replay(doc.events, doc.cursor).state;
  for (const e of events) {
    const r = unwrap(docReducer(doc, { type: 'APPLY', event: stamp(e) }, state));
    doc = r.doc;
    state = r.state;
  }
  return { doc, state };
}

const act = (doc: GameDoc, action: DocAction, current?: GameState) => unwrap(docReducer(doc, action, current));

const game: GameEvent[] = [...setupGame(['Ann', 'Ben', 'Cal']), { type: 'OPEN', giftId: 'g1' }, { type: 'STEAL', giftId: 'g1' }];

describe('createDoc', () => {
  it('starts empty at rev 0', () => {
    expect(createDoc('abc', 42)).toEqual({ id: 'abc', createdAt: 42, rev: 0, events: [], cursor: 0 });
  });
});

describe('APPLY', () => {
  it('appends and bumps rev', () => {
    const { doc, state } = build(game);
    expect(doc.events).toHaveLength(game.length);
    expect(doc.cursor).toBe(game.length);
    expect(doc.rev).toBe(game.length);
    expect(state).toStrictEqual(replay(doc.events).state);
  });

  it('rejects invalid events without changing anything', () => {
    const { doc, state } = build(game);
    const r = docReducer(doc, { type: 'APPLY', event: stamp({ type: 'OPEN', giftId: 'g1' }) }, state);
    expectEngineError(r, 'GIFT_NOT_WRAPPED');
    expectEngineError(docReducer(doc, { type: 'APPLY', event: { type: 'BOGUS', at: 1 } as unknown as LoggedEvent }), 'INVALID_EVENT');
  });

  it('after UNDO truncates the redo tail and reports clearedRedo', () => {
    const { doc } = build(game);
    const undone = act(act(doc, { type: 'UNDO' }).doc, { type: 'UNDO' });
    expect(undone.doc.cursor).toBe(game.length - 2);
    const r = act(undone.doc, { type: 'APPLY', event: stamp({ type: 'OPEN', giftId: 'g2' }) }, undone.state);
    expect(r.clearedRedo).toBe(2);
    expect(r.doc.events).toHaveLength(game.length - 1);
    expect(r.doc.cursor).toBe(game.length - 1);
    expect(r.doc.events.at(-1)?.type).toBe('OPEN');
    expect(act(r.doc, { type: 'APPLY', event: stamp({ type: 'OPEN', giftId: 'g3' }) }).clearedRedo).toBe(0);
  });

  it('with a supplied current equals APPLY without it', () => {
    const { doc, state } = build(game);
    const e = stamp({ type: 'OPEN', giftId: 'g2' });
    expect(act(doc, { type: 'APPLY', event: e }, state)).toStrictEqual(act(doc, { type: 'APPLY', event: e }));
  });
});

describe('UNDO / REDO / REWIND', () => {
  it('each bumps rev', () => {
    const { doc } = build(game);
    const u = act(doc, { type: 'UNDO' });
    expect(u.doc.rev).toBe(doc.rev + 1);
    const r = act(u.doc, { type: 'REDO' });
    expect(r.doc.rev).toBe(doc.rev + 2);
    const w = act(r.doc, { type: 'REWIND', cursor: r.doc.cursor });
    expect(w.doc.rev).toBe(doc.rev + 3);
    expect(w.doc.cursor).toBe(r.doc.cursor);
  });

  it('undo then redo is the identity on state and events', () => {
    const { doc, state } = build(game);
    const u = act(doc, { type: 'UNDO' });
    expect(u.state).toStrictEqual(replay(doc.events, doc.cursor - 1).state);
    const r = act(u.doc, { type: 'REDO' }, u.state);
    expect(r.state).toStrictEqual(state);
    expect(r.doc.events).toEqual(doc.events);
    expect(act(u.doc, { type: 'REDO' }).state).toStrictEqual(state);
  });

  it('bounds give errors', () => {
    expectEngineError(docReducer(createDoc('x', 0), { type: 'UNDO' }), 'NOTHING_TO_UNDO');
    expectEngineError(docReducer(build(game).doc, { type: 'REDO' }), 'NOTHING_TO_REDO');
  });

  it('REWIND is clamped', () => {
    const { doc } = build(game);
    expect(act(doc, { type: 'REWIND', cursor: -5 }).doc.cursor).toBe(0);
    expect(act(doc, { type: 'REWIND', cursor: 999 }).doc.cursor).toBe(doc.events.length);
    const mid = act(doc, { type: 'REWIND', cursor: 2 });
    expect(mid.doc.cursor).toBe(2);
    expect(mid.state.order).toEqual(['p1', 'p2']);
    expectEngineError(docReducer(doc, { type: 'REWIND', cursor: Number.NaN }), 'INVALID_EVENT');
  });

  it('canUndo is false right after START_GAME, while REWIND can cross it', () => {
    const { doc } = build(setupGame(['Ann', 'Ben']));
    expect(doc.events.at(-1)?.type).toBe('START_GAME');
    expect(canUndo(doc)).toBe(false);
    expectEngineError(docReducer(doc, { type: 'UNDO' }), 'NOTHING_TO_UNDO');
    const back = act(doc, { type: 'REWIND', cursor: doc.cursor - 1 });
    expect(back.state.phase).toBe('setup');
    expect(canUndo(back.doc)).toBe(true);
    expect(canRedo(back.doc)).toBe(true);
    expect(canUndo(createDoc('x', 0))).toBe(false);
  });

  it('undo across a freeze restores the state exactly', () => {
    const events: GameEvent[] = [
      ...setupGame(['Ann', 'Ben', 'Cal'], { stealLimit: 1 }),
      { type: 'OPEN', giftId: 'g1' },
    ];
    const before = build(events);
    const frozen = act(before.doc, { type: 'APPLY', event: stamp({ type: 'STEAL', giftId: 'g1' }) }, before.state);
    expect(frozen.state.moves.at(-1)?.froze).toBe(true);
    const undone = act(frozen.doc, { type: 'UNDO' });
    expect(undone.state).toStrictEqual(before.state);
  });
});

describe('RESET', () => {
  it('without carry gives a fresh doc', () => {
    const { doc } = build(game);
    const r = act(doc, { type: 'RESET', id: 'new', now: 500 });
    expect(r.doc).toEqual({ id: 'new', createdAt: 500, rev: 0, events: [], cursor: 0 });
    expect(r.state).toStrictEqual(initialState());
  });

  it('with carry replays to setup with the same names, title and rules', () => {
    const rules = { ...DEFAULT_RULES, stealLimit: 2, priceLimit: '$30' };
    const r = act(createDoc('a', 1), { type: 'RESET', id: 'b', now: 77, carry: { title: 'Family Swap', rules, names: ['Ann', 'Ben', 'Cal'] } });
    expect(r.doc.rev).toBe(0);
    expect(r.doc.cursor).toBe(r.doc.events.length);
    expect(r.doc.events.map((e) => e.type)).toEqual(['SET_TITLE', 'SET_RULES', 'ADD_PLAYER', 'ADD_PLAYER', 'ADD_PLAYER']);
    expect(r.doc.events.every((e) => e.at === 77)).toBe(true);
    expect(r.state.phase).toBe('setup');
    expect(r.state.title).toBe('Family Swap');
    expect(r.state.rules).toEqual(rules);
    expect(r.state.order.map((id) => r.state.players[id]?.name)).toEqual(['Ann', 'Ben', 'Cal']);
    expect(replay(r.doc.events).state).toStrictEqual(r.state);
  });

  it('with carry skips steps that would be rejected (blank title, default rules, duplicates)', () => {
    const r = act(createDoc('a', 1), {
      type: 'RESET',
      id: 'b',
      now: 5,
      carry: { title: '', rules: { ...DEFAULT_RULES }, names: ['Ann', 'ann', ' ', 'Ben'] },
    });
    expect(r.doc.events.map((e) => e.type)).toEqual(['ADD_PLAYER', 'ADD_PLAYER']);
    expect(replay(r.doc.events).error).toBeUndefined();
  });
});

describe('replay', () => {
  it('stops at the first invalid event and reports how many applied', () => {
    const { doc } = build(game);
    const events: unknown[] = [...doc.events.slice(0, 3), { type: 'OPEN', giftId: 5, at: 1 }, ...doc.events.slice(3)];
    const r = replay(events);
    expect(r.applied).toBe(3);
    expect(r.error?.code).toBe('INVALID_EVENT');
    expect(r.state).toStrictEqual(replay(doc.events, 3).state);
  });

  it('reports engine rejections with their own code', () => {
    const r = replay([stamp({ type: 'START_GAME' })]);
    expect(r).toMatchObject({ applied: 0, error: { code: 'NOT_ENOUGH_PLAYERS' } });
  });

  it('handles garbage input', () => {
    expect(replay('nope' as unknown as unknown[]).error?.code).toBe('INVALID_EVENT');
    expect(replay([null]).error?.code).toBe('INVALID_EVENT');
    expect(replay([], 10)).toEqual({ state: initialState(), applied: 0 });
  });

  it('is deterministic and JSON-stable', () => {
    const { doc } = build(game);
    const a = replay(doc.events).state;
    const b = replay(JSON.parse(JSON.stringify(doc.events))).state;
    expect(a).toStrictEqual(b);
    expect(JSON.parse(JSON.stringify(a))).toStrictEqual(a);
  });
});
