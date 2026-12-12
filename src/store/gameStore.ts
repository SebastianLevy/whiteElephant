import { createContext, createElement, useContext, useSyncExternalStore, type Context, type JSX, type ReactNode } from 'react';
import { canRedo, canUndo, createDoc, docReducer } from '../engine/doc';
import { engineError } from '../engine/errors';
import { isGameEvent } from '../engine/guards';
import { undoLabel } from '../engine/narrate';
import { step } from '../engine/reducer';
import { replay } from '../engine/replay';
import { lastMove } from '../engine/selectors';
import type {
  Crew,
  DocAction,
  ErrorCode,
  GameDoc,
  GameEvent,
  GameState,
  LoggedEvent,
  MoveRecord,
  Result,
} from '../engine/types';
import { archiveDroppedText } from '../lib/copy';
import { newId as randomId } from '../lib/ids';
import { createWebLock, type ControlLock } from './lock';
import {
  archiveDoc,
  EXPORT_APP,
  isGameDocShape,
  listArchive as readArchive,
  load,
  parseBackup,
  removeFromArchive,
  save,
  SCHEMA_VERSION,
  type ArchiveEntry,
  type LoadNotice,
} from './persistence';
import { getPrefs, setPrefs } from './prefs';
import { createSyncChannel, type SyncChannel, type SyncMessage } from './sync';

export type ChangeKind = 'load' | 'apply' | 'undo' | 'redo' | 'rewind' | 'reset' | 'import' | 'sync';

export interface Snapshot {
  doc: GameDoc;
  state: GameState;
  /** False in a follower window (its undo()/redo() would return NOT_CONTROLLER). */
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  lastMove: MoveRecord | null;
  role: 'controller' | 'follower';
  storageWarning: string | null;
  /** Set by a problem loading the saved game; cleared by newGame / import / restore. */
  loadNotice: LoadNotice | null;
  /**
   * The last doc change. Its object identity changes only when the doc changes (a role or warning
   * update makes a new Snapshot but keeps the same `change`).
   */
  change: { kind: ChangeKind; forward: boolean; at: number; clearedRedo: number };
  // forward = exactly one event was appended past the previous cursor (APPLY, REDO, or a sync that did so)
}

export interface GameStore {
  /** SAME object reference until the next change (useSyncExternalStore-safe). */
  getSnapshot(): Snapshot;
  subscribe(cb: () => void): () => void;
  /** follower → NOT_CONTROLLER; expectRev !== doc.rev → STALE (silent, no warn); stamps at = now(). */
  dispatch(e: GameEvent, opts?: { expectRev?: number }): Result<GameState>;
  undo(): Result<void>;
  redo(): Result<void>;
  rewindTo(cursor: number): Result<void>;
  /** Archives current, saves prefs.lastCrew (if the game started), RESET. Controller only (no-op for a follower). */
  newGame(opts?: { carryCrew?: boolean }): void;
  /** {app:'white-elephant', schemaVersion:1, exportedAt, doc} */
  exportJson(): string;
  /** Validates, archives current, replaces doc. */
  importJson(json: string): Result<void>;
  listArchive(): ArchiveEntry[];
  /** Archives current first. */
  restoreArchive(id: string): Result<void>;
  /** Steal the control lock. */
  takeControl(): void;
  dispose(): void;
}

export interface GameStoreOptions {
  storage?: Storage | null; // default window.localStorage; null = memory only
  channel?: SyncChannel | null; // default createSyncChannel(tabId); tests pass null
  lock?: ControlLock | null; // default createWebLock(); null → always controller
  wantsControl?: boolean; // default true; TV route passes false
  now?: () => number;
  newId?: () => string;
}

const MSG_NOT_CONTROLLER = 'This game is being run from another window. Take over to make changes.';
const MSG_STALE = 'That was already handled.';
const MSG_BAD_EVENT = "That action doesn't look right.";

type Role = Snapshot['role'];
type Change = Snapshot['change'];

function fail<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: engineError(code, message) };
}

const OK_VOID: Result<void> = { ok: true, value: undefined };

/** A private, non-persistent Storage for `storage: null`. */
function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(String(k)) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => {
      data.delete(String(k));
    },
    setItem: (k, v) => {
      data.set(String(k), String(v));
    },
  };
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null; // storage disabled (privacy mode, sandboxed frame)
  }
}

/** JSON has no `undefined`; strip it so the logged event survives persistence and sync unchanged. */
function withoutUndefined(e: GameEvent): GameEvent {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e)) if (v !== undefined) out[k] = v;
  return out as GameEvent;
}

function sameEvent(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function crewOf(state: GameState): Crew {
  const names: string[] = [];
  for (const id of state.order) {
    const p = state.players[id];
    if (p) names.push(p.name);
  }
  return { title: state.title, rules: { ...state.rules }, names };
}

function stateAt(doc: GameDoc): GameState | null {
  try {
    const r = replay(doc.events, doc.cursor);
    return r.error ? null : r.state;
  } catch {
    return null;
  }
}

export function createGameStore(opts: GameStoreOptions = {}): GameStore {
  const now = opts.now ?? (() => Date.now());
  const makeId = opts.newId ?? randomId;
  const storage: Storage = (opts.storage === undefined ? defaultStorage() : opts.storage) ?? createMemoryStorage();
  const tabId = randomId();
  const wantsControl = opts.wantsControl ?? true;
  const lock: ControlLock | null = wantsControl ? (opts.lock === undefined ? createWebLock() : opts.lock) : null;
  const channel: SyncChannel | null = opts.channel === undefined ? createSyncChannel(tabId) : opts.channel;

  // ---------- Initial load ----------
  const loaded = load(storage);
  let doc: GameDoc = loaded.doc ?? createDoc(makeId(), now());
  let state: GameState = stateAt(doc) ?? replay([]).state;
  let loadNotice: LoadNotice | null = loaded.notice;
  let storageWarning: string | null = null;
  // Optimistic: a window that wants control acts as controller until the lock says otherwise.
  let role: Role = wantsControl ? 'controller' : 'follower';
  let change: Change = { kind: 'load', forward: false, at: now(), clearedRedo: 0 };
  let disposed = false;
  // A doc made up at startup because nothing was saved, and not touched since. It yields to any
  // game another window broadcasts (no-lock fallback: two windows opened at once on an empty device).
  let pristine = loaded.doc === null && loaded.notice === null;
  const listeners = new Set<() => void>();

  const build = (): Snapshot => ({
    doc,
    state,
    canUndo: role === 'controller' && canUndo(doc),
    canRedo: role === 'controller' && canRedo(doc),
    undoLabel: undoLabel(state, doc),
    lastMove: lastMove(state),
    role,
    storageWarning,
    loadNotice,
    change,
  });
  let snapshot: Snapshot = build();

  const emit = (): void => {
    for (const cb of [...listeners]) cb();
  };

  /** New snapshot for non-doc changes (role, warning, notice); keeps `change`. */
  const refresh = (): void => {
    snapshot = build();
    emit();
  };

  const persist = (): void => {
    const r = save(storage, doc);
    // A dropped Past game is told once: the next successful save clears the notice.
    storageWarning = !r.ok ? r.message : r.droppedArchive !== undefined ? archiveDroppedText(r.droppedArchive) : null;
  };

  /** Remembers the crew of a game that has started, for "Use last year's crew" (§4.3). */
  const rememberCrew = (s: GameState): void => {
    if (s.phase === 'setup') return;
    const crew = crewOf(s);
    if (crew.names.length > 0) setPrefs({ lastCrew: crew });
  };

  const post = (m: SyncMessage): void => {
    if (!disposed) channel?.post(m);
  };

  const commit = (nextDoc: GameDoc, nextState: GameState, nextChange: Change, broadcast: boolean = true): void => {
    const prevPhase = state.phase;
    doc = nextDoc;
    state = nextState;
    change = nextChange;
    pristine = false;
    if (role === 'controller') {
      persist();
      if (broadcast) post({ kind: 'doc', from: tabId, doc });
      // Live play that starts the game or finishes it: save the crew, so a game left as the current
      // game (the usual case after a party) still offers "Use last year's crew" next time.
      const live = nextChange.kind === 'apply' || nextChange.kind === 'redo';
      const started = prevPhase === 'setup' && nextState.phase !== 'setup';
      const finished = prevPhase !== 'done' && nextState.phase === 'done';
      if (live && (started || finished)) rememberCrew(nextState);
    }
    snapshot = build();
    emit();
  };

  /** Runs the doc reducer, converting an unexpected throw (an engine bug) into a rejected Result. */
  const run = (action: DocAction, current?: GameState) => {
    try {
      return docReducer(doc, action, current);
    } catch (err) {
      console.error('White Elephant: docReducer threw', err);
      return fail<{ doc: GameDoc; state: GameState; clearedRedo: number }>('INVALID_EVENT', MSG_BAD_EVENT);
    }
  };

  const guardControl = <T>(): Result<T> | null =>
    disposed || role !== 'controller' ? fail<T>('NOT_CONTROLLER', MSG_NOT_CONTROLLER) : null;

  // ---------- Sync ----------

  /** §4.4 adoption. Followers take every (new) doc; a controller only a newer one (no-lock fallback). */
  const adopt = (incoming: GameDoc): void => {
    const sameId = incoming.id === doc.id;
    if (role === 'controller') {
      const newer = sameId ? incoming.rev > doc.rev : pristine || incoming.createdAt > doc.createdAt;
      if (!newer) return;
    } else if (sameId && incoming.rev === doc.rev && incoming.cursor === doc.cursor && incoming.events.length === doc.events.length) {
      return; // nothing new (e.g. a reply to someone else's hello)
    }

    let forward = false;
    if (sameId && incoming.cursor === doc.cursor + 1 && incoming.events.length >= incoming.cursor) {
      forward = true;
      for (let i = 0; i < doc.cursor; i++) {
        if (!sameEvent(doc.events[i], incoming.events[i])) {
          forward = false;
          break;
        }
      }
    }

    let next: GameState | null = null;
    const appended = incoming.events[doc.cursor];
    if (forward && isGameEvent(appended)) {
      // One event past what we already have: apply it instead of replaying the whole log.
      const r = step(state, appended, doc.cursor);
      if (r.ok) next = r.value;
    }
    next ??= stateAt(incoming);
    if (!next) return; // unreadable doc from another window: ignore it

    commit(incoming, next, { kind: 'sync', forward, at: now(), clearedRedo: 0 }, false);
  };

  const onMessage = (m: SyncMessage): void => {
    if (disposed || m.from === tabId) return;
    if (m.kind === 'hello') {
      if (role === 'controller') post({ kind: 'doc', from: tabId, doc });
      return;
    }
    if (isGameDocShape(m.doc)) adopt(m.doc);
  };
  const unsubscribeChannel = channel?.subscribe(onMessage) ?? null;

  // ---------- Control lock ----------

  const onGranted = (): void => {
    if (disposed || role === 'controller') return;
    role = 'controller';
    // Catch up with whatever the previous controller saved last, in case a broadcast was missed.
    // Only adopt it when it is newer (the §4.4 rule): the previous controller broadcasts even when
    // its save failed, so this window can be ahead of storage and must not roll back.
    const saved = load(storage).doc;
    const same = saved !== null && saved.id === doc.id && saved.rev === doc.rev;
    const newer =
      saved !== null && (saved.id === doc.id ? saved.rev > doc.rev : pristine || saved.createdAt > doc.createdAt);
    const st = saved && newer ? stateAt(saved) : null;
    if (saved && st) {
      doc = saved;
      state = st;
      change = { kind: 'sync', forward: false, at: now(), clearedRedo: 0 };
      pristine = false;
    } else if (!same) {
      // Storage is behind (or unreadable): write ours, and surface storageWarning if it still fails.
      // A different, older saved game is kept in Past games rather than overwritten.
      if (saved && saved.id !== doc.id) archiveDoc(storage, saved, now());
      persist();
    }
    // Every window converges on the new controller's doc.
    post({ kind: 'doc', from: tabId, doc });
    refresh();
  };

  const onLost = (): void => {
    if (disposed) return;
    const wasController = role === 'controller';
    role = 'follower';
    if (wasController) refresh();
    post({ kind: 'hello', from: tabId });
    // Queue up, so this window takes over automatically when the controller closes.
    lock?.request({ steal: false, wait: true }, onGranted, onLost);
  };

  if (lock) lock.request({ steal: false, wait: false }, onGranted, onLost);
  if (role === 'controller' && (loadNotice !== null || loaded.doc === null)) {
    // Save the fresh doc so the next window opens this game, and replace an unreadable / truncated
    // save (load() kept the raw value as a backup).
    persist();
    snapshot = build();
  }
  if (!wantsControl) post({ kind: 'hello', from: tabId });

  // ---------- Public API ----------

  const resetTo = (carry: Crew | null): boolean => {
    const id = makeId();
    const at = now();
    const base: DocAction = { type: 'RESET', id, now: at };
    let r = run(carry ? { ...base, carry } : base);
    if (!r.ok) r = run(base);
    if (!r.ok) return false;
    loadNotice = null;
    commit(r.value.doc, r.value.state, { kind: 'reset', forward: false, at, clearedRedo: 0 });
    return true;
  };

  const store: GameStore = {
    getSnapshot: () => snapshot,

    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },

    dispatch(e, dispatchOpts) {
      const denied = guardControl<GameState>();
      if (denied) return denied;
      if (dispatchOpts?.expectRev !== undefined && dispatchOpts.expectRev !== doc.rev) {
        return fail('STALE', MSG_STALE);
      }
      const at = now();
      const event = { ...withoutUndefined(e), at } as LoggedEvent;
      if (!isGameEvent(event)) return fail('INVALID_EVENT', MSG_BAD_EVENT);
      const r = run({ type: 'APPLY', event }, state);
      if (!r.ok) return r;
      commit(r.value.doc, r.value.state, { kind: 'apply', forward: true, at, clearedRedo: r.value.clearedRedo });
      return { ok: true, value: r.value.state };
    },

    undo() {
      const denied = guardControl<void>();
      if (denied) return denied;
      const r = run({ type: 'UNDO' });
      if (!r.ok) return r;
      commit(r.value.doc, r.value.state, { kind: 'undo', forward: false, at: now(), clearedRedo: 0 });
      return OK_VOID;
    },

    redo() {
      const denied = guardControl<void>();
      if (denied) return denied;
      const r = run({ type: 'REDO' }, state);
      if (!r.ok) return r;
      commit(r.value.doc, r.value.state, { kind: 'redo', forward: true, at: now(), clearedRedo: 0 });
      return OK_VOID;
    },

    rewindTo(cursor) {
      const denied = guardControl<void>();
      if (denied) return denied;
      if (!Number.isInteger(cursor)) return fail('INVALID_EVENT', MSG_BAD_EVENT);
      const r = run({ type: 'REWIND', cursor });
      if (!r.ok) return r;
      commit(r.value.doc, r.value.state, { kind: 'rewind', forward: false, at: now(), clearedRedo: 0 });
      return OK_VOID;
    },

    newGame(newGameOpts) {
      if (guardControl<void>()) return;
      const crew = crewOf(state);
      // Only a game that started is "last year's crew": names typed into a throwaway setup
      // must not replace the real crew.
      rememberCrew(state);
      archiveDoc(storage, doc, now());
      const carry = newGameOpts?.carryCrew ? (crew.names.length > 0 ? crew : getPrefs().lastCrew) : null;
      resetTo(carry);
    },

    exportJson() {
      return JSON.stringify({ app: EXPORT_APP, schemaVersion: SCHEMA_VERSION, exportedAt: now(), doc });
    },

    importJson(json) {
      const denied = guardControl<void>();
      if (denied) return denied;
      const parsed = parseBackup(json);
      if (!parsed.ok) return parsed;
      const incoming = parsed.value;
      const next = stateAt(incoming);
      if (!next) return fail('INVALID_EVENT', "This backup has a move we can't replay.");
      archiveDoc(storage, doc, now());
      if (incoming.id !== doc.id) removeFromArchive(storage, incoming.id);
      loadNotice = null;
      commit(incoming, next, { kind: 'import', forward: false, at: now(), clearedRedo: 0 });
      return OK_VOID;
    },

    listArchive: () => readArchive(storage),

    restoreArchive(id) {
      const denied = guardControl<void>();
      if (denied) return denied;
      const entry = readArchive(storage).find((e) => e.id === id);
      if (!entry) return fail('INVALID_EVENT', "That game isn't in Past games anymore.");
      const full = (() => {
        try {
          return replay(entry.doc.events);
        } catch {
          return null;
        }
      })();
      const next = full && !full.error ? stateAt(entry.doc) : null;
      if (!next) return fail('INVALID_EVENT', "That saved game has a move we can't replay.");
      const previousId = doc.id;
      archiveDoc(storage, doc, now()); // replaces the entry when it is the same game
      if (entry.id !== previousId) removeFromArchive(storage, entry.id);
      loadNotice = null;
      commit(entry.doc, next, { kind: 'import', forward: false, at: now(), clearedRedo: 0 });
      return OK_VOID;
    },

    takeControl() {
      if (disposed || !wantsControl || role === 'controller' || !lock) return;
      lock.request({ steal: true, wait: false }, onGranted, onLost);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribeChannel?.();
      channel?.close();
      lock?.release();
      listeners.clear();
    },
  };
  return store;
}

// ---------- App singleton and React bindings ----------

let singleton: GameStore | null = null;

/** LAZY singleton; wantsControl = !location.hash.startsWith('#/tv'). */
export function getGameStore(): GameStore {
  singleton ??= createGameStore({
    wantsControl: typeof location === 'undefined' || !location.hash.startsWith('#/tv'),
  });
  return singleton;
}

export const StoreContext: Context<GameStore | null> = createContext<GameStore | null>(null);

export function StoreProvider(props: { store: GameStore; children: ReactNode }): JSX.Element {
  return createElement(StoreContext.Provider, { value: props.store }, props.children);
}

/** context ?? getGameStore() */
export function useStore(): GameStore {
  return useContext(StoreContext) ?? getGameStore();
}

/** useSyncExternalStore(store.subscribe, store.getSnapshot) */
export function useGame(): Snapshot {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/** crypto.getRandomValues(new Uint32Array(1))[0] */
export function newSeed(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] ?? 0;
}
