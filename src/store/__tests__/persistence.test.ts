import { describe, expect, it } from 'vitest';
import { setup4, turnStart } from '../../test/fixtures';
import { memoryStorage } from '../../test/memoryStorage';
import {
  ARCHIVE_KEY,
  archiveDoc,
  BACKUP_PREFIX,
  GAME_KEY,
  isGameDocShape,
  listArchive,
  load,
  MAX_ARCHIVE,
  MAX_BACKUP_SIZE,
  parseBackup,
  removeFromArchive,
  save,
  type Migration,
} from '../persistence';
import { makeDoc } from './docs';

const backupKeys = (s: Storage): string[] =>
  Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => !!k && k.startsWith(BACKUP_PREFIX));

const exported = (doc: unknown, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ app: 'white-elephant', schemaVersion: 1, exportedAt: 5, doc, ...extra });

describe('save / load', () => {
  it('round-trips a doc', () => {
    const storage = memoryStorage();
    const doc = makeDoc(turnStart);
    expect(save(storage, doc)).toEqual({ ok: true });
    expect(JSON.parse(storage.getItem(GAME_KEY) ?? '')).toEqual({ schemaVersion: 1, doc });
    expect(load(storage)).toEqual({ doc, notice: null });
  });

  it('returns null without a notice when nothing is saved', () => {
    expect(load(memoryStorage())).toEqual({ doc: null, notice: null });
  });

  it('backs up corrupt JSON, keeping at most 3 backups', () => {
    const storage = memoryStorage();
    for (let i = 0; i < 5; i++) {
      storage.setItem(GAME_KEY, `{not json ${i}`);
      expect(load(storage)).toEqual({ doc: null, notice: 'corrupt' });
    }
    const keys = backupKeys(storage);
    expect(keys).toHaveLength(3);
    const values = keys.map((k) => storage.getItem(k)).sort();
    expect(values).toEqual(['{not json 2', '{not json 3', '{not json 4']);
  });

  it('treats a wrong shape as corrupt', () => {
    const storage = memoryStorage({ [GAME_KEY]: JSON.stringify({ schemaVersion: 1, doc: { id: 5 } }) });
    expect(load(storage)).toEqual({ doc: null, notice: 'corrupt' });
    expect(backupKeys(storage)).toHaveLength(1);
  });

  it('backs up a save from a newer version', () => {
    const raw = JSON.stringify({ schemaVersion: 99, doc: makeDoc(setup4) });
    const storage = memoryStorage({ [GAME_KEY]: raw });
    expect(load(storage)).toEqual({ doc: null, notice: 'tooNew' });
    const [key] = backupKeys(storage);
    expect(key && storage.getItem(key)).toBe(raw);
  });

  it('applies injected migrations in sequence', () => {
    const doc = makeDoc(setup4);
    const legacy = { gameId: doc.id, created: doc.createdAt, log: doc.events };
    const storage = memoryStorage({ [GAME_KEY]: JSON.stringify({ schemaVersion: 0, doc: legacy }) });
    const migrations: Record<number, Migration> = {
      0: ({ doc: d }) => {
        const old = d as typeof legacy;
        return {
          schemaVersion: 1,
          doc: { id: old.gameId, createdAt: old.created, rev: old.log.length, events: old.log, cursor: old.log.length },
        };
      },
    };
    expect(load(storage, migrations)).toEqual({ doc, notice: null });
    // Without the migration the save can't be read.
    expect(load(memoryStorage({ [GAME_KEY]: JSON.stringify({ schemaVersion: 0, doc: legacy }) })).notice).toBe('corrupt');
  });

  it('truncates at the first invalid event and clamps the cursor', () => {
    const doc = makeDoc(turnStart);
    const events = [...doc.events.slice(0, 3), { type: 'BOGUS', at: 3 }, ...doc.events.slice(3)];
    const storage = memoryStorage({
      [GAME_KEY]: JSON.stringify({ schemaVersion: 1, doc: { ...doc, events, cursor: events.length } }),
    });
    const r = load(storage);
    expect(r.notice).toBe('truncated');
    expect(r.doc?.events).toEqual(doc.events.slice(0, 3));
    expect(r.doc?.cursor).toBe(3);
    expect(backupKeys(storage)).toHaveLength(1);
  });

  it('truncates an invalid redo tail too (cursor before the bad event is kept)', () => {
    const doc = makeDoc(setup4); // 5 events
    const events = [...doc.events, { type: 'STEAL', giftId: 'g1', at: 9 }]; // rejected in setup
    const storage = memoryStorage({
      [GAME_KEY]: JSON.stringify({ schemaVersion: 1, doc: { ...doc, events, cursor: 3 } }),
    });
    const r = load(storage);
    expect(r.notice).toBe('truncated');
    expect(r.doc?.events).toHaveLength(5);
    expect(r.doc?.cursor).toBe(3);
  });

  it('drops the oldest archive entry and retries once when storage is full', () => {
    const storage = memoryStorage({}, { quota: 40_000 });
    const started = makeDoc(turnStart);
    for (let i = 0; i < 4; i++) archiveDoc(storage, { ...started, id: `old-${i}`, events: [...started.events] }, i);
    const before = listArchive(storage);
    expect(before.length).toBeGreaterThan(1);
    // A doc big enough to only fit once one archive entry is gone.
    const used = Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? '').reduce(
      (n, k) => n + k.length + (storage.getItem(k) ?? '').length,
      0,
    );
    const entrySize = JSON.stringify(before[before.length - 1]).length;
    const padding = 40_000 - used - GAME_KEY.length - 200 + Math.floor(entrySize / 2);
    const big = { ...makeDoc(setup4), id: 'x'.repeat(Math.max(1, padding)) };
    expect(save(storage, big)).toEqual({ ok: true, droppedArchive: before[before.length - 1]?.title });
    const after = listArchive(storage);
    expect(after).toHaveLength(before.length - 1);
    expect(after.map((e) => e.id)).toEqual(before.slice(0, -1).map((e) => e.id));
  });

  it('reclaims backups of unreadable saves before touching Past games', () => {
    const storage = memoryStorage({}, { quota: 40_000 });
    const started = makeDoc(turnStart);
    archiveDoc(storage, { ...started, id: 'old' }, 1);
    storage.setItem(`${BACKUP_PREFIX}1`, 'y'.repeat(5_000));
    storage.setItem(`${BACKUP_PREFIX}2`, 'y'.repeat(5_000));
    const used = Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? '').reduce(
      (n, k) => n + k.length + (storage.getItem(k) ?? '').length,
      0,
    );
    // Fits once one backup is gone.
    const padding = 40_000 - used - GAME_KEY.length - 200 + 2_500;
    const big = { ...makeDoc(setup4), id: 'x'.repeat(padding) };
    expect(save(storage, big)).toEqual({ ok: true });
    expect(backupKeys(storage)).toEqual([`${BACKUP_PREFIX}2`]); // oldest reclaimed first, only as needed
    expect(listArchive(storage).map((e) => e.id)).toEqual(['old']);
  });

  it('keeps Past games when dropping one would not make enough room', () => {
    const storage = memoryStorage({}, { quota: 40_000 });
    const started = makeDoc(turnStart);
    for (let i = 0; i < 3; i++) archiveDoc(storage, { ...started, id: `old-${i}` }, i);
    const rawArchive = storage.getItem(ARCHIVE_KEY);
    const huge = { ...makeDoc(setup4), id: 'x'.repeat(40_000) };
    for (let move = 0; move < 3; move++) {
      expect(save(storage, huge)).toEqual({ ok: false, message: "Couldn't save on this device. Download a backup from Settings." });
    }
    expect(storage.getItem(ARCHIVE_KEY)).toBe(rawArchive);
    expect(listArchive(storage)).toHaveLength(3);
  });

  it('reports a storage warning when even the retry fails', () => {
    const storage = memoryStorage({}, { quota: 100 });
    const r = save(storage, makeDoc(turnStart));
    expect(r).toEqual({ ok: false, message: "Couldn't save on this device. Download a backup from Settings." });
  });
});

describe('parseBackup', () => {
  const doc = makeDoc(turnStart);

  it('accepts a valid export', () => {
    expect(parseBackup(exported(doc))).toEqual({ ok: true, value: doc });
  });

  it.each([
    ['not JSON', '{oops'],
    ['empty', ''],
    ['an array', '[]'],
    ['the wrong app', JSON.stringify({ app: 'other', schemaVersion: 1, doc })],
    ['no schema version', JSON.stringify({ app: 'white-elephant', doc })],
    ['a newer schema', exported(doc, { schemaVersion: 2 })],
    ['a bad doc shape', exported({ ...doc, cursor: 99 })],
    ['a missing doc', exported(undefined)],
    ['an unreplayable event', exported({ ...doc, events: [...doc.events, { type: 'OPEN', giftId: 'g99', at: 1 }] })],
    ['a malformed event', exported({ ...doc, events: [{ type: 'ADD_PLAYER', name: 5, at: 1 }], cursor: 0 })],
  ])('rejects %s', (_label, json) => {
    const r = parseBackup(json);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('INVALID_EVENT');
      expect(r.error.message).not.toBe('');
    }
  });

  it('rejects files over 2 MB', () => {
    const json = exported({ ...doc, id: 'x'.repeat(MAX_BACKUP_SIZE) });
    const r = parseBackup(json);
    expect(r.ok).toBe(false);
  });

  it('drops unknown keys from the doc', () => {
    const r = parseBackup(exported({ ...doc, extra: 'nope' }));
    expect(r.ok && Object.keys(r.value).sort()).toEqual(['createdAt', 'cursor', 'events', 'id', 'rev']);
  });

  it('isGameDocShape checks the essentials', () => {
    expect(isGameDocShape(doc)).toBe(true);
    expect(isGameDocShape(null)).toBe(false);
    expect(isGameDocShape({ ...doc, id: '' })).toBe(false);
    expect(isGameDocShape({ ...doc, rev: -1 })).toBe(false);
    expect(isGameDocShape({ ...doc, events: 'x' })).toBe(false);
  });
});

describe('archive', () => {
  it('only archives started games', () => {
    const storage = memoryStorage();
    archiveDoc(storage, makeDoc(setup4));
    expect(listArchive(storage)).toEqual([]);
    archiveDoc(storage, makeDoc(turnStart), 77);
    expect(listArchive(storage)).toEqual([
      { id: 'doc-a', title: 'Office Swap', createdAt: 1_000, archivedAt: 77, doc: makeDoc(turnStart) },
    ]);
  });

  it('keeps the newest 5, newest first, one entry per game', () => {
    const storage = memoryStorage();
    for (let i = 0; i < 7; i++) archiveDoc(storage, makeDoc(turnStart, { id: `g${i}` }), i);
    expect(listArchive(storage).map((e) => e.id)).toEqual(['g6', 'g5', 'g4', 'g3', 'g2']);
    expect(listArchive(storage)).toHaveLength(MAX_ARCHIVE);
    archiveDoc(storage, makeDoc(turnStart, { id: 'g3' }), 99);
    expect(listArchive(storage).map((e) => e.id)).toEqual(['g3', 'g6', 'g5', 'g4', 'g2']);
    removeFromArchive(storage, 'g5');
    expect(listArchive(storage).map((e) => e.id)).toEqual(['g3', 'g6', 'g4', 'g2']);
  });

  it('ignores unreadable archives and malformed entries', () => {
    expect(listArchive(memoryStorage({ [ARCHIVE_KEY]: '{nope' }))).toEqual([]);
    const good = { id: 'a', title: '', createdAt: 1, archivedAt: 2, doc: makeDoc(turnStart) };
    const storage = memoryStorage({ [ARCHIVE_KEY]: JSON.stringify([good, { id: 'b' }, 5]) });
    expect(listArchive(storage)).toEqual([good]);
  });
});
