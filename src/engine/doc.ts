import { engineError } from './errors';
import { initialState, step } from './reducer';
import { replay } from './replay';
import { validateRules } from './rules';
import type { Crew, DocAction, EngineError, GameDoc, GameState, LoggedEvent, Result } from './types';

/** rev 0, events [], cursor 0. */
export function createDoc(id: string, now: number): GameDoc {
  return { id, createdAt: now, rev: 0, events: [], cursor: 0 };
}

/** cursor > 0 && events[cursor-1].type !== 'START_GAME' */
export function canUndo(doc: GameDoc): boolean {
  if (doc.cursor <= 0) return false;
  const prev = doc.events[doc.cursor - 1];
  return prev !== undefined && prev.type !== 'START_GAME';
}

/** cursor < events.length */
export function canRedo(doc: GameDoc): boolean {
  return doc.cursor < doc.events.length;
}

type DocResult = Result<{ doc: GameDoc; state: GameState; clearedRedo: number }>;

function failed(error: EngineError): DocResult {
  return { ok: false, error };
}

function stateAt(doc: GameDoc, cursor: number): Result<GameState> {
  const r = replay(doc.events, cursor);
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, value: r.state };
}

/**
 * Setup events that recreate a crew: SET_TITLE, SET_RULES (full rules), ADD_PLAYER per name, all at `now`.
 * Steps that would be rejected (an empty title, rules equal to the defaults, a duplicate name) are left out,
 * so the result always replays cleanly.
 */
function crewEvents(carry: Crew, now: number): { events: LoggedEvent[]; state: GameState } {
  const candidates: LoggedEvent[] = [{ type: 'SET_TITLE', title: carry.title, at: now }];
  if (validateRules(carry.rules) === null) candidates.push({ type: 'SET_RULES', rules: { ...carry.rules }, at: now });
  const names: unknown = carry.names;
  for (const name of Array.isArray(names) ? (names as string[]) : []) candidates.push({ type: 'ADD_PLAYER', name, at: now });
  const events: LoggedEvent[] = [];
  let state = initialState();
  for (const e of candidates) {
    const r = step(state, e, events.length);
    if (!r.ok) continue;
    events.push(e);
    state = r.value;
  }
  return { events, state };
}

/**
 * APPLY / UNDO / REDO / REWIND / RESET per §3.2. Every action bumps rev (RESET starts at 0).
 * `current` must equal replay(doc.events, doc.cursor).state when supplied; replays if omitted.
 */
export function docReducer(doc: GameDoc, action: DocAction, current?: GameState): DocResult {
  switch (action.type) {
    case 'APPLY': {
      let base = current;
      if (!base) {
        const r = stateAt(doc, doc.cursor);
        if (!r.ok) return failed(r.error);
        base = r.value;
      }
      const r = step(base, action.event, doc.cursor);
      if (!r.ok) return failed(r.error);
      const events = doc.events.slice(0, doc.cursor).concat(action.event);
      return {
        ok: true,
        value: {
          doc: { ...doc, events, cursor: doc.cursor + 1, rev: doc.rev + 1 },
          state: r.value,
          clearedRedo: doc.events.length - doc.cursor,
        },
      };
    }

    case 'UNDO': {
      if (!canUndo(doc)) return failed(engineError('NOTHING_TO_UNDO', 'Nothing to undo.'));
      const cursor = doc.cursor - 1;
      const r = stateAt(doc, cursor);
      if (!r.ok) return failed(r.error);
      return { ok: true, value: { doc: { ...doc, cursor, rev: doc.rev + 1 }, state: r.value, clearedRedo: 0 } };
    }

    case 'REDO': {
      if (!canRedo(doc)) return failed(engineError('NOTHING_TO_REDO', 'Nothing to redo.'));
      const next = doc.events[doc.cursor];
      let r: Result<GameState>;
      if (current && next) r = step(current, next, doc.cursor);
      else r = stateAt(doc, doc.cursor + 1);
      if (!r.ok) return failed(r.error);
      return {
        ok: true,
        value: { doc: { ...doc, cursor: doc.cursor + 1, rev: doc.rev + 1 }, state: r.value, clearedRedo: 0 },
      };
    }

    case 'REWIND': {
      if (typeof action.cursor !== 'number' || Number.isNaN(action.cursor)) {
        return failed(engineError('INVALID_EVENT', 'Pick a point in the history to rewind to.'));
      }
      const cursor = Math.min(Math.max(Math.trunc(action.cursor), 0), doc.events.length);
      const r = stateAt(doc, cursor);
      if (!r.ok) return failed(r.error);
      return { ok: true, value: { doc: { ...doc, cursor, rev: doc.rev + 1 }, state: r.value, clearedRedo: 0 } };
    }

    case 'RESET': {
      const fresh = createDoc(action.id, action.now);
      if (!action.carry) return { ok: true, value: { doc: fresh, state: initialState(), clearedRedo: 0 } };
      const { events, state } = crewEvents(action.carry, action.now);
      return { ok: true, value: { doc: { ...fresh, events, cursor: events.length }, state, clearedRedo: 0 } };
    }
  }
}
