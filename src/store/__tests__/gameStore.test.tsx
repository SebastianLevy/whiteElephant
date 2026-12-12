import { act, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { replay } from '../../engine/replay';
import type { GameEvent } from '../../engine/types';
import { finalRound, midChainFrozen, setup4, turnStart } from '../../test/fixtures';
import { memoryStorage } from '../../test/memoryStorage';
import { createGameStore, newSeed, StoreProvider, useGame, useStore, type GameStore, type GameStoreOptions } from '../gameStore';
import { createMemoryLockHub } from '../lock';
import { ARCHIVE_KEY, BACKUP_PREFIX, GAME_KEY, listArchive, save } from '../persistence';
import { getPrefs, reloadPrefs } from '../prefs';
import type { SyncChannel, SyncMessage } from '../sync';
import { counterIds, makeDoc, tickingClock } from './docs';

function recordingChannel(): SyncChannel & { sent: SyncMessage[] } {
  const sent: SyncMessage[] = [];
  return { sent, post: (m) => sent.push(structuredClone(m)), subscribe: () => () => {}, close: () => {} };
}

function makeStore(extra: GameStoreOptions = {}) {
  const storage = extra.storage === undefined ? memoryStorage() : extra.storage;
  const store = createGameStore({
    storage,
    channel: null,
    lock: null,
    now: tickingClock(),
    newId: counterIds('doc'),
    ...extra,
  });
  return { store, storage };
}

function dispatchAll(store: GameStore, events: readonly GameEvent[]): void {
  for (const e of events) {
    const r = store.dispatch(e);
    if (!r.ok) throw new Error(`${e.type} rejected: ${r.error.code}`);
  }
}

beforeEach(() => {
  reloadPrefs();
});

describe('createGameStore', () => {
  it('starts a fresh doc with the default state, and saves it', () => {
    const { store, storage } = makeStore();
    expect(JSON.parse(storage?.getItem(GAME_KEY) ?? '').doc).toEqual(store.getSnapshot().doc);
    const snap = store.getSnapshot();
    expect(snap.doc).toEqual({ id: 'doc-1', createdAt: 10_000, rev: 0, events: [], cursor: 0 });
    expect(snap.state.phase).toBe('setup');
    expect(snap.role).toBe('controller');
    expect(snap.change.kind).toBe('load');
    expect(snap.loadNotice).toBeNull();
    expect(snap.canUndo).toBe(false);
  });

  it('dispatch stamps at, persists and posts', () => {
    const channel = recordingChannel();
    const { store, storage } = makeStore({ channel });
    const r = store.dispatch({ type: 'ADD_PLAYER', name: 'Ann' });
    expect(r.ok).toBe(true);
    const snap = store.getSnapshot();
    expect(snap.doc.events).toEqual([{ type: 'ADD_PLAYER', name: 'Ann', at: expect.any(Number) }]);
    expect(snap.doc.events[0]?.at).toBeGreaterThan(snap.doc.createdAt);
    expect(snap.change.at).toBe(snap.doc.events[0]?.at);
    expect(snap.doc.rev).toBe(1);
    expect(snap.change).toMatchObject({ kind: 'apply', forward: true, clearedRedo: 0 });
    expect(JSON.parse(storage?.getItem(GAME_KEY) ?? '').doc).toEqual(snap.doc);
    expect(channel.sent).toEqual([{ kind: 'doc', from: expect.any(String), doc: snap.doc }]);
    expect(snap.undoLabel).toBe('Undo adding Ann');
  });

  it('drops undefined optional fields before logging', () => {
    const { store } = makeStore();
    store.dispatch({ type: 'ADD_PLAYER', name: 'Ann', wrapping: undefined });
    expect(Object.keys(store.getSnapshot().doc.events[0] ?? {})).toEqual(['type', 'name', 'at']);
  });

  it('an invalid dispatch is a no-op that returns the error', () => {
    const { store, storage } = makeStore();
    const before = store.getSnapshot();
    const saved = storage?.getItem(GAME_KEY);
    const cb = vi.fn();
    store.subscribe(cb);
    const r = store.dispatch({ type: 'START_GAME' });
    expect(r).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOT_ENOUGH_PLAYERS' }) });
    expect(store.getSnapshot()).toBe(before);
    expect(cb).not.toHaveBeenCalled();
    expect(storage?.getItem(GAME_KEY)).toBe(saved);
  });

  it('applies the same expectRev only once (double tap)', () => {
    const { store } = makeStore();
    dispatchAll(store, turnStart);
    const rev = store.getSnapshot().doc.rev;
    const first = store.dispatch({ type: 'OPEN', giftId: 'g1' }, { expectRev: rev });
    const second = store.dispatch({ type: 'OPEN', giftId: 'g2' }, { expectRev: rev });
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, error: expect.objectContaining({ code: 'STALE' }) });
    expect(store.getSnapshot().state.moves.filter((m) => m.kind === 'open')).toHaveLength(1);
  });

  it('keeps snapshot identity stable between changes', () => {
    const { store } = makeStore();
    const a = store.getSnapshot();
    expect(store.getSnapshot()).toBe(a);
    store.dispatch({ type: 'ADD_PLAYER', name: 'Ann' });
    const b = store.getSnapshot();
    expect(b).not.toBe(a);
    expect(store.getSnapshot()).toBe(b);
  });

  it('notifies subscribers and stops after unsubscribe', () => {
    const { store } = makeStore();
    const cb = vi.fn();
    const off = store.subscribe(cb);
    store.dispatch({ type: 'ADD_PLAYER', name: 'Ann' });
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    store.dispatch({ type: 'ADD_PLAYER', name: 'Ben' });
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('undo, redo and rewind set change.kind and forward and bump rev', () => {
    const { store } = makeStore();
    dispatchAll(store, [...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }, { type: 'STEAL', giftId: 'g1' }]);
    const rev = store.getSnapshot().doc.rev;
    expect(store.getSnapshot().undoLabel).toMatch(/^Undo: Ben took Socks from Ann/);

    expect(store.undo().ok).toBe(true);
    let snap = store.getSnapshot();
    expect(snap.change).toMatchObject({ kind: 'undo', forward: false });
    expect(snap.doc.rev).toBe(rev + 1);
    expect(snap.canRedo).toBe(true);
    expect(snap.state.moves.at(-1)?.kind).toBe('open');

    expect(store.redo().ok).toBe(true);
    snap = store.getSnapshot();
    expect(snap.change).toMatchObject({ kind: 'redo', forward: true });
    expect(snap.doc.rev).toBe(rev + 2);
    expect(snap.lastMove?.kind).toBe('steal');

    expect(store.rewindTo(0).ok).toBe(true);
    snap = store.getSnapshot();
    expect(snap.change).toMatchObject({ kind: 'rewind', forward: false });
    expect(snap.doc.rev).toBe(rev + 3);
    expect(snap.state.phase).toBe('setup');
    expect(snap.state.players).toEqual({});
  });

  it('undo stops at START_GAME and reports errors', () => {
    const { store } = makeStore();
    dispatchAll(store, turnStart);
    expect(store.getSnapshot().canUndo).toBe(false);
    expect(store.undo()).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOTHING_TO_UNDO' }) });
    expect(store.redo()).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOTHING_TO_REDO' }) });
  });

  it('reports clearedRedo when an APPLY drops the redo tail', () => {
    const { store } = makeStore();
    dispatchAll(store, [...turnStart, { type: 'OPEN', giftId: 'g1' }, { type: 'OPEN', giftId: 'g2' }]);
    store.undo();
    store.undo();
    store.dispatch({ type: 'OPEN', giftId: 'g3' });
    expect(store.getSnapshot().change).toMatchObject({ kind: 'apply', forward: true, clearedRedo: 2 });
  });

  it('loads a saved game on start (full replay)', () => {
    const storage = memoryStorage();
    const doc = makeDoc(midChainFrozen, { id: 'saved' });
    save(storage, doc);
    const { store } = makeStore({ storage });
    const snap = store.getSnapshot();
    expect(snap.doc).toEqual(doc);
    expect(snap.state).toEqual(replay(doc.events).state);
    expect(snap.change.kind).toBe('load');
  });

  it('starts fresh over a corrupt save, keeps a backup and overwrites the save', () => {
    const storage = memoryStorage({ [GAME_KEY]: '{broken' });
    const { store } = makeStore({ storage });
    expect(store.getSnapshot().loadNotice).toBe('corrupt');
    expect(JSON.parse(storage.getItem(GAME_KEY) ?? '').doc.id).toBe('doc-1');
    const backups = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k?.startsWith(BACKUP_PREFIX));
    expect(backups).toHaveLength(1);
  });

  it('newGame({carryCrew}) saves lastCrew, archives a started game and carries the crew', () => {
    const { store, storage } = makeStore();
    dispatchAll(store, [...turnStart, { type: 'OPEN', giftId: 'g1' }]);
    const oldId = store.getSnapshot().doc.id;
    store.newGame({ carryCrew: true });
    const snap = store.getSnapshot();
    expect(snap.change.kind).toBe('reset');
    expect(snap.doc.id).not.toBe(oldId);
    expect(snap.doc.rev).toBe(0);
    expect(snap.state.phase).toBe('setup');
    expect(snap.state.title).toBe('Office Swap');
    expect(snap.state.order.map((id) => snap.state.players[id]?.name)).toEqual(['Ann', 'Ben', 'Cal', 'Dee']);
    expect(snap.doc.cursor).toBe(snap.doc.events.length); // carried setup events, no redo tail
    expect(snap.canRedo).toBe(false);
    expect(getPrefs().lastCrew).toEqual({
      title: 'Office Swap',
      rules: expect.objectContaining({ stealLimit: 3 }),
      names: ['Ann', 'Ben', 'Cal', 'Dee'],
    });
    expect(listArchive(storage as Storage).map((e) => e.id)).toEqual([oldId]);
    expect(store.listArchive().map((e) => e.title)).toEqual(['Office Swap']);
  });

  it('newGame without carry starts empty and does not archive an unstarted game', () => {
    const { store, storage } = makeStore();
    dispatchAll(store, setup4);
    store.newGame();
    expect(store.getSnapshot().state.order).toEqual([]);
    expect(storage?.getItem(ARCHIVE_KEY)).toBeNull();
  });

  it('newGame from a setup that never started does not replace the saved crew', () => {
    const { store } = makeStore();
    dispatchAll(store, turnStart); // the real crew, remembered at start
    store.newGame();
    dispatchAll(store, [{ type: 'ADD_PLAYER', name: 'Test 1' }, { type: 'ADD_PLAYER', name: 'Test 2' }]);
    store.newGame(); // throwaway setup
    expect(getPrefs().lastCrew?.names).toEqual(['Ann', 'Ben', 'Cal', 'Dee']);
  });

  it('newGame({carryCrew}) from an empty game uses the saved lastCrew', () => {
    const { store } = makeStore();
    dispatchAll(store, turnStart);
    store.newGame(); // remembers the crew
    store.newGame({ carryCrew: true }); // current game is empty → prefs.lastCrew
    const s = store.getSnapshot().state;
    expect(s.order.map((id) => s.players[id]?.name)).toEqual(['Ann', 'Ben', 'Cal', 'Dee']);
  });

  it('remembers the crew when a game starts and when it finishes, without a newGame', () => {
    const { store } = makeStore();
    dispatchAll(store, [
      { type: 'ADD_PLAYER', name: 'Ann' },
      { type: 'ADD_PLAYER', name: 'Ben' },
      { type: 'ADD_PLAYER', name: 'Cal' },
    ]);
    expect(getPrefs().lastCrew).toBeNull(); // setup alone isn't a crew yet
    dispatchAll(store, [{ type: 'START_GAME' }]);
    expect(getPrefs().lastCrew?.names).toEqual(['Ann', 'Ben', 'Cal']);
    dispatchAll(store, [{ type: 'ADD_PLAYER', name: 'Dee' }]); // a late joiner
    // Play to done: every remaining gift opened, then keep.
    for (;;) {
      const st = store.getSnapshot().state;
      if (st.phase !== 'playing') break;
      const wrapped = st.giftOrder.find((id) => st.gifts[id]?.status === 'wrapped');
      if (!wrapped) throw new Error('no wrapped gift');
      dispatchAll(store, [{ type: 'OPEN', giftId: wrapped }]);
    }
    dispatchAll(store, [{ type: 'FINAL_KEEP' }]);
    expect(store.getSnapshot().state.phase).toBe('done');
    expect(getPrefs().lastCrew?.names).toEqual(['Ann', 'Ben', 'Cal', 'Dee']); // the finishing crew
  });

  it('export / import round trip; import archives the current game', () => {
    const a = makeStore();
    dispatchAll(a.store, [...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }]);
    const json = a.store.exportJson();
    expect(JSON.parse(json)).toEqual({
      app: 'white-elephant',
      schemaVersion: 1,
      exportedAt: expect.any(Number),
      doc: a.store.getSnapshot().doc,
    });

    const b = makeStore({ newId: counterIds('other') });
    dispatchAll(b.store, finalRound);
    const bId = b.store.getSnapshot().doc.id;
    expect(b.store.importJson(json)).toEqual({ ok: true, value: undefined });
    const snap = b.store.getSnapshot();
    expect(snap.change.kind).toBe('import');
    expect(snap.doc).toEqual(a.store.getSnapshot().doc);
    expect(snap.state).toEqual(a.store.getSnapshot().state);
    expect(b.store.listArchive().map((e) => e.id)).toEqual([bId]);
  });

  it('import rejects bad files without touching the game', () => {
    const { store } = makeStore();
    dispatchAll(store, setup4);
    const before = store.getSnapshot();
    const r = store.importJson('{"app":"nope"}');
    expect(r.ok).toBe(false);
    expect(store.getSnapshot()).toBe(before);
  });

  it('restoreArchive swaps the archived game in and archives the current one', () => {
    const { store } = makeStore();
    dispatchAll(store, [...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }]);
    const first = store.getSnapshot();
    store.newGame({ carryCrew: true });
    dispatchAll(store, [{ type: 'SET_TITLE', title: 'Round two' }, { type: 'START_GAME' }]);
    const second = store.getSnapshot().doc.id;

    expect(store.restoreArchive(first.doc.id).ok).toBe(true);
    const snap = store.getSnapshot();
    expect(snap.doc).toEqual(first.doc);
    expect(snap.state).toEqual(first.state);
    expect(store.listArchive().map((e) => e.id)).toEqual([second]);
    expect(store.restoreArchive('missing')).toEqual({ ok: false, error: expect.objectContaining({ code: 'INVALID_EVENT' }) });
  });

  it('sets storageWarning when saving fails, and clears it after a good save', () => {
    let full = false;
    const inner = memoryStorage();
    const storage: Storage = {
      ...inner,
      get length() {
        return inner.length;
      },
      getItem: (k) => inner.getItem(k),
      key: (i) => inner.key(i),
      removeItem: (k) => inner.removeItem(k),
      clear: () => inner.clear(),
      setItem: (k, v) => {
        if (full) throw new DOMException('full', 'QuotaExceededError');
        inner.setItem(k, v);
      },
    };
    const { store } = makeStore({ storage });
    full = true;
    store.dispatch({ type: 'ADD_PLAYER', name: 'Ann' });
    expect(store.getSnapshot().storageWarning).toBe("Couldn't save on this device. Download a backup from Settings.");
    expect(store.getSnapshot().state.order).toHaveLength(1); // the game goes on in memory
    full = false;
    store.dispatch({ type: 'ADD_PLAYER', name: 'Ben' });
    expect(store.getSnapshot().storageWarning).toBeNull();
  });

  it('tells the user once when a past game was removed to make room', () => {
    let room = Infinity;
    const inner = memoryStorage();
    const size = () => {
      let n = 0;
      for (let i = 0; i < inner.length; i++) {
        const k = inner.key(i) ?? '';
        n += k.length + (inner.getItem(k) ?? '').length;
      }
      return n;
    };
    const storage: Storage = {
      get length() {
        return inner.length;
      },
      getItem: (k) => inner.getItem(k),
      key: (i) => inner.key(i),
      removeItem: (k) => inner.removeItem(k),
      clear: () => inner.clear(),
      setItem: (k, v) => {
        const old = inner.getItem(k);
        const next = size() - (old === null ? 0 : k.length + old.length) + k.length + v.length;
        if (next > room) throw new DOMException('full', 'QuotaExceededError');
        inner.setItem(k, v);
      },
    };
    const { store } = makeStore({ storage });
    dispatchAll(store, [...turnStart, { type: 'SET_TITLE', title: 'Old party' }]);
    store.newGame({ carryCrew: true });
    dispatchAll(store, [{ type: 'SET_TITLE', title: 'New party' }, { type: 'START_GAME' }]);
    expect(store.listArchive().map((e) => e.title)).toEqual(['Old party']);
    room = size(); // exactly full: the next, longer save only fits once the archive entry goes
    store.dispatch({ type: 'OPEN', giftId: 'g1' });
    expect(store.listArchive()).toEqual([]);
    expect(store.getSnapshot().storageWarning).toMatch(/removed the oldest past game \("Old party"\)/);
    room = Infinity;
    store.dispatch({ type: 'OPEN', giftId: 'g2' });
    expect(store.getSnapshot().storageWarning).toBeNull();
  });

  it('works memory-only with storage: null', () => {
    const { store } = makeStore({ storage: null });
    dispatchAll(store, [...turnStart, { type: 'OPEN', giftId: 'g1' }]);
    store.newGame();
    expect(store.listArchive()).toHaveLength(1);
    expect(window.localStorage.getItem(GAME_KEY)).toBeNull();
  });

  it('a follower dispatch returns NOT_CONTROLLER', () => {
    const { store } = makeStore({ wantsControl: false });
    expect(store.getSnapshot().role).toBe('follower');
    for (const r of [store.dispatch({ type: 'ADD_PLAYER', name: 'Ann' }), store.undo(), store.redo(), store.rewindTo(0)]) {
      expect(r).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOT_CONTROLLER' }) });
    }
    expect(store.importJson('{}')).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOT_CONTROLLER' }) });
  });

  it('a follower never writes the save', () => {
    const storage = memoryStorage();
    const doc = makeDoc(setup4);
    save(storage, doc);
    const raw = storage.getItem(GAME_KEY);
    const hub = createMemoryLockHub();
    const holder = hub.create();
    holder.request({ steal: false, wait: false }, () => {}, () => {});
    const { store } = makeStore({ storage, lock: hub.create() });
    expect(store.getSnapshot().role).toBe('follower');
    store.newGame();
    expect(storage.getItem(GAME_KEY)).toBe(raw);
    expect(store.getSnapshot().doc).toEqual(doc);
  });

  it('dispose stops everything', () => {
    const { store } = makeStore();
    const cb = vi.fn();
    store.subscribe(cb);
    store.dispose();
    expect(store.dispatch({ type: 'ADD_PLAYER', name: 'Ann' }).ok).toBe(false);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('React bindings', () => {
  it('useGame follows the provided store', () => {
    const { store } = makeStore();
    const Probe = () => {
      const snap = useGame();
      return <p>players: {snap.state.order.length}</p>;
    };
    render(
      <StoreProvider store={store}>
        <Probe />
      </StoreProvider>,
    );
    expect(screen.getByText('players: 0')).toBeInTheDocument();
    act(() => {
      store.dispatch({ type: 'ADD_PLAYER', name: 'Ann' });
    });
    expect(screen.getByText('players: 1')).toBeInTheDocument();
  });

  it('useStore returns the context store', () => {
    const { store } = makeStore();
    const { result } = renderHook(() => useStore(), {
      wrapper: ({ children }) => <StoreProvider store={store}>{children}</StoreProvider>,
    });
    expect(result.current).toBe(store);
  });
});

describe('newSeed', () => {
  it('returns an unsigned 32-bit integer from getRandomValues', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const seed = newSeed();
    expect(spy).toHaveBeenCalled();
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThan(2 ** 32);
    spy.mockRestore();
  });
});
