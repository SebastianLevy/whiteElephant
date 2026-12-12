/** Shared builders for store tests. */
import type { GameDoc, GameEvent, LoggedEvent } from '../../engine/types';

export function stamp(events: readonly GameEvent[], from = 0): LoggedEvent[] {
  return events.map((e, i) => ({ ...e, at: 1_000 + from + i }) as LoggedEvent);
}

export function makeDoc(events: readonly GameEvent[], overrides: Partial<GameDoc> = {}): GameDoc {
  const logged = stamp(events);
  return { id: 'doc-a', createdAt: 1_000, rev: logged.length, events: logged, cursor: logged.length, ...overrides };
}

/** Deterministic ids: 'id-1', 'id-2', … */
export function counterIds(prefix = 'id'): () => string {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

/** A clock that ticks 1ms per call, starting at `start`. */
export function tickingClock(start = 10_000): () => number {
  let t = start;
  return () => t++;
}
