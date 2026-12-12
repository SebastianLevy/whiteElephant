/** Engine test helpers (SPEC §8.1). */
import { expect } from 'vitest';
import { EngineException } from '../errors';
import { initialState, step } from '../reducer';
import { DEFAULT_RULES } from '../rules';
import type { EngineError, ErrorCode, GameEvent, GameState, Result, Rules } from '../types';
import { assertInvariants } from './invariants';

/** The event index the next event would get, given the moves already recorded in `s`. */
function nextEventIndex(s: GameState): number {
  const last = s.moves.at(-1);
  return last ? last.eventIndex + 1 : 0;
}

/**
 * Applies events in order, stamping at = eventIndex, and asserts the §3.4 invariants after each.
 * Throws (with the event) if any event is rejected.
 */
export function play(events: readonly GameEvent[], start: GameState = initialState()): GameState {
  let s = start;
  let index = nextEventIndex(start);
  for (const e of events) {
    const r = step(s, { ...e, at: index }, index);
    if (!r.ok) throw new Error(`Event ${index} ${JSON.stringify(e)} rejected: ${r.error.code} ${r.error.message}`);
    s = r.value;
    assertInvariants(s);
    index += 1;
  }
  return s;
}

/** Applies one event and returns the Result (for rejection tests). */
export function attempt(s: GameState, e: GameEvent): Result<GameState> {
  const index = nextEventIndex(s);
  return step(s, { ...e, at: index }, index);
}

/**
 * Setup events for a game with these players (p1, p2, … in this order, one anonymous gift each),
 * rule overrides if any, and START_GAME. Turn order is the entry order.
 */
export function setupGame(names: readonly string[], rules?: Partial<Rules>): GameEvent[] {
  const events: GameEvent[] = names.map((name) => ({ type: 'ADD_PLAYER', name }));
  if (rules) {
    const changed = Object.fromEntries(
      Object.entries(rules).filter(([k, v]) => v !== undefined && DEFAULT_RULES[k as keyof Rules] !== v),
    ) as Partial<Rules>;
    if (Object.keys(changed).length > 0) events.push({ type: 'SET_RULES', rules: changed });
  }
  events.push({ type: 'START_GAME' });
  return events;
}

/** Asserts a function throws EngineException, or a Result is a rejection, with `code`. Returns the error. */
export function expectEngineError(subject: (() => unknown) | Result<unknown>, code: ErrorCode): EngineError {
  if (typeof subject === 'function') {
    let caught: unknown;
    try {
      subject();
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(EngineException);
    const error = (caught as EngineException).error;
    expect(error.code).toBe(code);
    return error;
  }
  expect(subject.ok).toBe(false);
  if (subject.ok) throw new Error('unreachable');
  expect(subject.error.code).toBe(code);
  return subject.error;
}

/** Unwraps an ok Result or fails the test with the error. */
export function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`Expected ok, got ${r.error.code}: ${r.error.message}`);
  return r.value;
}

/** Who holds a gift (by id), for terse assertions. */
export function holderOf(s: GameState, giftId: string): string | null {
  return s.gifts[giftId]?.holderId ?? null;
}
