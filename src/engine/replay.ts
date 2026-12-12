import { engineError } from './errors';
import { isGameEvent } from './guards';
import { initialState, step } from './reducer';
import type { EngineError, GameState } from './types';

/**
 * Applies events[0..upTo ?? length). Each must pass isGameEvent (else INVALID_EVENT).
 * Stops at the first failure; any non-Engine throw is caught and reported as INVALID_EVENT.
 */
export function replay(
  events: readonly unknown[],
  upTo?: number,
): { state: GameState; applied: number; error?: EngineError } {
  let state = initialState();
  if (!Array.isArray(events)) {
    return { state, applied: 0, error: engineError('INVALID_EVENT', 'The game log is unreadable.') };
  }
  const limit = upTo === undefined || Number.isNaN(upTo) ? events.length : Math.trunc(upTo);
  const end = Math.min(Math.max(limit, 0), events.length);
  for (let i = 0; i < end; i++) {
    const e: unknown = events[i];
    if (!isGameEvent(e)) {
      return { state, applied: i, error: engineError('INVALID_EVENT', `Move ${i + 1} in the game log is unreadable.`) };
    }
    let r: ReturnType<typeof step>;
    try {
      r = step(state, e, i);
    } catch {
      r = { ok: false, error: engineError('INVALID_EVENT', `Move ${i + 1} in the game log couldn't be applied.`) };
    }
    if (!r.ok) return { state, applied: i, error: r.error };
    state = r.value;
  }
  return { state, applied: end };
}
