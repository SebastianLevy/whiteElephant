import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../../engine/types';
import { setup4, turnStart } from '../../test/fixtures';
import { memoryStorage } from '../../test/memoryStorage';
import { createGameStore, type GameStore, type GameStoreOptions } from '../gameStore';
import { createMemoryLockHub, createWebLock } from '../lock';
import { reloadPrefs } from '../prefs';
import { GAME_KEY } from '../persistence';
import { createMemoryChannelHub, createSyncChannel, isSyncMessage, type SyncChannel, type SyncMessage } from '../sync';
import { counterIds, tickingClock } from './docs';

/** Wraps a hub channel so tests can see what a store posts. */
function spyChannel(inner: SyncChannel): SyncChannel & { sent: SyncMessage[] } {
  const sent: SyncMessage[] = [];
  return {
    sent,
    post: (m) => {
      sent.push(structuredClone(m));
      inner.post(m);
    },
    subscribe: (cb) => inner.subscribe(cb),
    close: () => inner.close(),
  };
}

function world() {
  const channels = createMemoryChannelHub();
  const locks = createMemoryLockHub();
  const storage = memoryStorage();
  const clock = tickingClock();
  let n = 0;
  const open = (opts: GameStoreOptions = {}) => {
    const tab = `tab${++n}`;
    const channel = spyChannel(channels.create(tab));
    const store = createGameStore({
      storage,
      channel,
      lock: locks.create(),
      now: clock,
      newId: counterIds(`${tab}-doc`),
      ...opts,
    });
    return { store, channel };
  };
  return { open, storage, channels, locks };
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

describe('memory channel hub', () => {
  it('delivers clones to other channels only, and stops after close', () => {
    const hub = createMemoryChannelHub();
    const a = hub.create('a');
    const b = hub.create('b');
    const gotA = vi.fn();
    const gotB = vi.fn();
    a.subscribe(gotA);
    const off = b.subscribe(gotB);
    const msg: SyncMessage = { kind: 'hello', from: 'a' };
    a.post(msg);
    expect(gotA).not.toHaveBeenCalled();
    expect(gotB).toHaveBeenCalledWith(msg);
    expect(gotB.mock.calls[0]?.[0]).not.toBe(msg);
    off();
    a.post(msg);
    expect(gotB).toHaveBeenCalledTimes(1);
    b.subscribe(gotB);
    b.close();
    a.post(msg);
    expect(gotB).toHaveBeenCalledTimes(1);
  });

  it('isSyncMessage rejects junk', () => {
    expect(isSyncMessage({ kind: 'hello', from: 'x' })).toBe(true);
    expect(isSyncMessage({ kind: 'doc', from: 'x', doc: {} })).toBe(true);
    expect(isSyncMessage({ kind: 'doc', from: 'x' })).toBe(false);
    expect(isSyncMessage({ kind: 'ui', from: 'x' })).toBe(false);
    expect(isSyncMessage('hello')).toBe(false);
  });

  it('createSyncChannel uses BroadcastChannel when present', () => {
    const ch = createSyncChannel('tab');
    if (typeof BroadcastChannel === 'undefined') {
      expect(ch).toBeNull();
    } else {
      expect(ch).not.toBeNull();
      expect(() => ch?.post({ kind: 'hello', from: 'tab' })).not.toThrow();
      ch?.close();
      expect(() => ch?.post({ kind: 'hello', from: 'tab' })).not.toThrow();
    }
  });
});

describe('memory lock hub', () => {
  it('grants, denies, queues, steals and promotes', () => {
    const hub = createMemoryLockHub();
    const a = hub.create();
    const b = hub.create();
    const c = hub.create();
    const log: string[] = [];
    const cb = (name: string) => [() => log.push(`${name}+`), () => log.push(`${name}-`)] as const;

    a.request({ steal: false, wait: false }, ...cb('a'));
    b.request({ steal: false, wait: false }, ...cb('b'));
    expect(log).toEqual(['a+', 'b-']);

    b.request({ steal: false, wait: true }, ...cb('b'));
    c.request({ steal: true, wait: false }, ...cb('c'));
    expect(log).toEqual(['a+', 'b-', 'c+', 'a-']);

    c.release();
    expect(log).toEqual(['a+', 'b-', 'c+', 'a-', 'b+']);
    b.release();
    a.request({ steal: false, wait: false }, ...cb('a'));
    expect(log.at(-1)).toBe('a+');
  });

  it('createWebLock returns null without navigator.locks', () => {
    if (!('locks' in navigator)) expect(createWebLock()).toBeNull();
  });
});

describe('sync and control between windows', () => {
  it('the second store becomes a follower and adopts the controller doc', () => {
    const w = world();
    const a = w.open();
    dispatchAll(a.store, setup4);
    const b = w.open();
    expect(a.store.getSnapshot().role).toBe('controller');
    expect(b.store.getSnapshot().role).toBe('follower');
    expect(b.store.getSnapshot().doc).toEqual(a.store.getSnapshot().doc);

    a.store.dispatch({ type: 'START_GAME' });
    const snap = b.store.getSnapshot();
    expect(snap.doc).toEqual(a.store.getSnapshot().doc);
    expect(snap.state).toEqual(a.store.getSnapshot().state);
    expect(snap.change).toMatchObject({ kind: 'sync', forward: true });
  });

  it('a hello gets a doc reply from the controller', () => {
    const w = world();
    const a = w.open();
    dispatchAll(a.store, setup4);
    a.channel.sent.length = 0;
    const b = w.open();
    expect(b.channel.sent).toEqual([{ kind: 'hello', from: expect.any(String) }]);
    expect(a.channel.sent).toEqual([{ kind: 'doc', from: expect.any(String), doc: a.store.getSnapshot().doc }]);
  });

  it('a follower never posts a doc', () => {
    const w = world();
    const a = w.open();
    const b = w.open();
    const tv = w.open({ wantsControl: false });
    dispatchAll(a.store, turnStart);
    a.store.undo();
    b.store.dispatch({ type: 'ADD_PLAYER', name: 'Zed' });
    b.store.newGame();
    for (const sent of [b.channel.sent, tv.channel.sent]) {
      expect(sent.every((m) => m.kind === 'hello')).toBe(true);
    }
    expect(tv.store.getSnapshot().role).toBe('follower');
    expect(tv.store.getSnapshot().doc).toEqual(a.store.getSnapshot().doc);
  });

  it('an undo propagates as a rev bump, not forward', () => {
    const w = world();
    const a = w.open();
    const tv = w.open({ wantsControl: false });
    dispatchAll(a.store, [...turnStart, { type: 'OPEN', giftId: 'g1' }]);
    const rev = tv.store.getSnapshot().doc.rev;
    a.store.undo();
    const snap = tv.store.getSnapshot();
    expect(snap.doc.rev).toBe(rev + 1);
    expect(snap.doc.cursor).toBe(a.store.getSnapshot().doc.cursor);
    expect(snap.state.moves.some((m) => m.kind === 'open')).toBe(false);
    expect(snap.change).toMatchObject({ kind: 'sync', forward: false });
    a.store.redo();
    expect(tv.store.getSnapshot().change).toMatchObject({ kind: 'sync', forward: true });
  });

  it('takeControl flips the roles', () => {
    const w = world();
    const a = w.open();
    const b = w.open();
    dispatchAll(a.store, setup4);
    b.store.takeControl();
    expect(b.store.getSnapshot().role).toBe('controller');
    expect(a.store.getSnapshot().role).toBe('follower');
    expect(a.store.dispatch({ type: 'ADD_PLAYER', name: 'Eve' }).ok).toBe(false);
    expect(b.store.dispatch({ type: 'ADD_PLAYER', name: 'Eve' }).ok).toBe(true);
    expect(a.store.getSnapshot().state.order).toHaveLength(5);
  });

  it('a follower never offers undo or redo, and regains them on takeover', () => {
    const w = world();
    const a = w.open();
    const b = w.open();
    dispatchAll(a.store, setup4);
    a.store.undo();
    expect(a.store.getSnapshot()).toMatchObject({ canUndo: true, canRedo: true });
    expect(b.store.getSnapshot()).toMatchObject({ role: 'follower', canUndo: false, canRedo: false });
    expect(b.store.getSnapshot().undoLabel).toBe(a.store.getSnapshot().undoLabel);
    b.store.takeControl();
    expect(b.store.getSnapshot()).toMatchObject({ role: 'controller', canUndo: true, canRedo: true });
    expect(a.store.getSnapshot()).toMatchObject({ role: 'follower', canUndo: false, canRedo: false });
  });

  it('promotes a follower when the controller is disposed', () => {
    const w = world();
    const a = w.open();
    const b = w.open();
    dispatchAll(a.store, setup4);
    a.store.dispose();
    expect(b.store.getSnapshot().role).toBe('controller');
    expect(b.store.getSnapshot().doc).toEqual(a.store.getSnapshot().doc);
    expect(b.store.dispatch({ type: 'START_GAME' }).ok).toBe(true);
  });

  it('a promoted follower catches up from storage if it missed broadcasts', () => {
    const channels = createMemoryChannelHub();
    const locks = createMemoryLockHub();
    const storage = memoryStorage();
    const a = createGameStore({ storage, channel: channels.create('a'), lock: locks.create() });
    const b = createGameStore({ storage, channel: null, lock: locks.create() }); // deaf follower
    dispatchAll(a, setup4);
    expect(b.getSnapshot().state.order).toHaveLength(0);
    a.dispose();
    expect(b.getSnapshot().role).toBe('controller');
    expect(b.getSnapshot().doc).toEqual(a.getSnapshot().doc);
  });

  it('a promoted follower keeps its newer doc when the controller could not save, and re-saves and re-broadcasts it', () => {
    const channels = createMemoryChannelHub();
    const locks = createMemoryLockHub();
    let full = false;
    const inner = memoryStorage();
    const storage: Storage = {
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
    const clock = tickingClock();
    const mk = (tab: string, wantsControl = true) =>
      createGameStore({ storage, channel: channels.create(tab), lock: locks.create(), now: clock, newId: counterIds(tab), wantsControl });
    const a = mk('a');
    const b = mk('b');
    const tv = mk('tv', false);
    dispatchAll(a, turnStart);
    full = true; // the device fills up: A keeps broadcasting, but its saves fail
    dispatchAll(a, [{ type: 'OPEN', giftId: 'g1' }, { type: 'OPEN', giftId: 'g2' }, { type: 'OPEN', giftId: 'g3' }]);
    expect(a.getSnapshot().storageWarning).not.toBeNull();
    const latest = a.getSnapshot().doc;
    expect(b.getSnapshot().doc).toEqual(latest);
    full = false;
    a.dispose();
    expect(b.getSnapshot().role).toBe('controller');
    expect(b.getSnapshot().doc).toEqual(latest); // no rollback to the older save
    expect(JSON.parse(storage.getItem(GAME_KEY) ?? '').doc).toEqual(latest); // and it is saved now
    expect(tv.getSnapshot().doc).toEqual(latest);
  });

  it('a promoted follower reports a storage warning when it still cannot save', () => {
    const channels = createMemoryChannelHub();
    const locks = createMemoryLockHub();
    let full = false;
    const inner = memoryStorage();
    const storage: Storage = {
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
    const a = createGameStore({ storage, channel: channels.create('a'), lock: locks.create() });
    const b = createGameStore({ storage, channel: channels.create('b'), lock: locks.create() });
    dispatchAll(a, setup4);
    full = true;
    dispatchAll(a, [{ type: 'START_GAME' }]);
    a.dispose();
    expect(b.getSnapshot().role).toBe('controller');
    expect(b.getSnapshot().state.phase).toBe('playing');
    expect(b.getSnapshot().storageWarning).toBe("Couldn't save on this device. Download a backup from Settings.");
  });

  it('the TV route never takes control', () => {
    const w = world();
    const tv = w.open({ wantsControl: false });
    expect(tv.store.getSnapshot().role).toBe('follower');
    tv.store.takeControl();
    expect(tv.store.getSnapshot().role).toBe('follower');
  });

  it('without a lock API, a new game in A survives a stale broadcast from B', () => {
    const channels = createMemoryChannelHub();
    const storage = memoryStorage();
    const clock = tickingClock();
    const mk = (tab: string) =>
      createGameStore({ storage, channel: channels.create(tab), lock: null, now: clock, newId: counterIds(tab) });
    const a = mk('a');
    const b = mk('b');
    expect(a.getSnapshot().role).toBe('controller');
    expect(b.getSnapshot().role).toBe('controller');

    dispatchAll(a, setup4);
    expect(b.getSnapshot().doc).toEqual(a.getSnapshot().doc); // same id, higher rev → adopted

    const old = a.getSnapshot().doc;
    b.dispose(); // B misses what happens next
    a.newGame(); // A starts over: new id, newer createdAt
    const fresh = a.getSnapshot().doc;
    // B never saw the reset and re-broadcasts the old game with a higher rev.
    const late = channels.create('late');
    late.post({ kind: 'doc', from: 'late', doc: { ...old, rev: old.rev + 10 } });
    expect(a.getSnapshot().doc).toEqual(fresh);

    // A newer game from elsewhere does win.
    late.post({ kind: 'doc', from: 'late', doc: { ...fresh, id: 'newer', createdAt: fresh.createdAt + 1_000 } });
    expect(a.getSnapshot().doc.id).toBe('newer');
  });

  it('without a lock API, a window opened at the same moment adopts the other game', () => {
    const channels = createMemoryChannelHub();
    const clock = tickingClock();
    // Separate storages: both start before either has saved anything.
    const a = createGameStore({ storage: memoryStorage(), channel: channels.create('a'), lock: null, now: clock, newId: counterIds('a') });
    const b = createGameStore({ storage: memoryStorage(), channel: channels.create('b'), lock: null, now: clock, newId: counterIds('b') });
    expect(b.getSnapshot().doc.createdAt).toBeGreaterThan(a.getSnapshot().doc.createdAt);
    dispatchAll(a, setup4);
    expect(b.getSnapshot().doc).toEqual(a.getSnapshot().doc);
  });

  it('ignores malformed or unreplayable docs', () => {
    const w = world();
    const a = w.open();
    const tv = w.open({ wantsControl: false });
    dispatchAll(a.store, setup4);
    const before = tv.store.getSnapshot();
    const late = w.channels.create('late');
    late.post({ kind: 'doc', from: 'late', doc: { nope: true } as never });
    late.post({
      kind: 'doc',
      from: 'late',
      doc: { ...before.doc, rev: 999, events: [{ type: 'BOGUS', at: 1 }] as never, cursor: 1 },
    });
    expect(tv.store.getSnapshot()).toBe(before);
  });
});
