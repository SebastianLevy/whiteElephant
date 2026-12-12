import { engineError } from '../engine/errors';
import { replay } from '../engine/replay';
import type { GameDoc, Result } from '../engine/types';
import { COPY } from '../lib/copy';

export const GAME_KEY = 'whiteElephant:game';
export const ARCHIVE_KEY = 'whiteElephant:archive';
export const BACKUP_PREFIX = 'whiteElephant:backup:';
export const SCHEMA_VERSION = 1;
export const MAX_ARCHIVE = 5;
export const MAX_BACKUPS = 3;
/** parseBackup rejects payloads larger than this (characters). */
export const MAX_BACKUP_SIZE = 2 * 1024 * 1024;
/** `app` tag of exported backups. */
export const EXPORT_APP = 'white-elephant';

export interface ArchiveEntry {
  /** The archived doc's id (one entry per game). */
  id: string;
  /** The game's title at archive time; '' when untitled. */
  title: string;
  createdAt: number;
  archivedAt: number;
  doc: GameDoc;
}

export type LoadNotice = 'tooNew' | 'corrupt' | 'truncated';

/**
 * `droppedArchive`: save() had to delete the oldest Past game to make room; its title ('' when
 * untitled). The store tells the user once.
 */
export type SaveResult = { ok: true; droppedArchive?: string } | { ok: false; message: string };

/** Upgrades a saved `{ schemaVersion: v, doc }` payload to version v + 1. */
export type Migration = (saved: { schemaVersion: number; doc: unknown }) => { schemaVersion: number; doc: unknown };

/** Keyed by the version migrated FROM. Empty in v1. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

// ---------- Shape checks ----------

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

const isNonNegInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;

/** Structural check for a GameDoc (does not look inside events; replay does that). */
export function isGameDocShape(x: unknown): x is GameDoc {
  if (!isRecord(x)) return false;
  return (
    typeof x.id === 'string' &&
    x.id.length > 0 &&
    typeof x.createdAt === 'number' &&
    Number.isFinite(x.createdAt) &&
    isNonNegInt(x.rev) &&
    Array.isArray(x.events) &&
    isNonNegInt(x.cursor) &&
    x.cursor <= x.events.length
  );
}

/** A fresh object with only the GameDoc keys (drops anything extra a file may carry). */
function cleanDoc(d: GameDoc): GameDoc {
  return { id: d.id, createdAt: d.createdAt, rev: d.rev, events: d.events, cursor: d.cursor };
}

function hasStarted(doc: GameDoc): boolean {
  return doc.events.some((e) => isRecord(e) && e.type === 'START_GAME');
}

/**
 * Runs `migrations` until the payload reaches SCHEMA_VERSION.
 * Returns null when a step is missing, throws, or doesn't move the version forward.
 */
function migrate(
  saved: { schemaVersion: number; doc: unknown },
  migrations: Readonly<Record<number, Migration>>,
): { schemaVersion: number; doc: unknown } | null {
  let cur = saved;
  while (cur.schemaVersion < SCHEMA_VERSION) {
    const step = migrations[cur.schemaVersion];
    if (!step) return null;
    let next: { schemaVersion: number; doc: unknown };
    try {
      next = step(cur);
    } catch {
      return null;
    }
    if (!isRecord(next) || typeof next.schemaVersion !== 'number' || next.schemaVersion <= cur.schemaVersion) return null;
    cur = next;
  }
  return cur;
}

// ---------- Backups of unreadable saves ----------

function backupKeys(storage: Storage): { key: string; ts: number }[] {
  const out: { key: string; ts: number }[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === null || !key.startsWith(BACKUP_PREFIX)) continue;
    const ts = Number(key.slice(BACKUP_PREFIX.length));
    out.push({ key, ts: Number.isFinite(ts) ? ts : 0 });
  }
  return out.sort((a, b) => a.ts - b.ts); // oldest first
}

/** Copies a raw save to BACKUP_PREFIX + timestamp, keeping the newest MAX_BACKUPS. Best-effort. */
function writeBackup(storage: Storage, raw: string): void {
  try {
    let ts = Date.now();
    while (storage.getItem(BACKUP_PREFIX + ts) !== null) ts++;
    // Make room first, so a full device doesn't lose the copy we are about to make.
    const existing = backupKeys(storage);
    for (const { key } of existing.slice(0, Math.max(0, existing.length - (MAX_BACKUPS - 1)))) {
      storage.removeItem(key);
    }
    storage.setItem(BACKUP_PREFIX + ts, raw);
  } catch {
    // Quota: nothing more we can do without destroying other data.
  }
}

// ---------- Game save / load ----------

function trySet(storage: Storage, key: string, value: string): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false; // most likely QuotaExceededError
  }
}

/**
 * Writes {schemaVersion, doc} to GAME_KEY. On failure (§4.2):
 * 1. reclaim backups of unreadable saves (`BACKUP_PREFIX`), oldest first, retrying after each;
 * 2. then drop the oldest archive entry and retry once. If that retry still fails, the entry is
 *    written back (its space is still free), so a full device doesn't drain Past games one per move.
 * A successful drop is reported as `droppedArchive` so the user can be told.
 */
export function save(storage: Storage, doc: GameDoc): SaveResult {
  const payload = JSON.stringify({ schemaVersion: SCHEMA_VERSION, doc });
  if (trySet(storage, GAME_KEY, payload)) return { ok: true };

  for (const { key } of backupKeys(storage)) {
    try {
      storage.removeItem(key);
    } catch {
      continue;
    }
    if (trySet(storage, GAME_KEY, payload)) return { ok: true };
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(ARCHIVE_KEY);
  } catch {
    raw = null;
  }
  const entries = listArchive(storage);
  const dropped = entries[entries.length - 1];
  if (raw !== null && dropped) {
    const rest = entries.slice(0, -1);
    let removed = false;
    try {
      if (rest.length === 0) storage.removeItem(ARCHIVE_KEY);
      else storage.setItem(ARCHIVE_KEY, JSON.stringify(rest));
      removed = true;
    } catch {
      removed = false;
    }
    if (removed) {
      if (trySet(storage, GAME_KEY, payload)) return { ok: true, droppedArchive: dropped.title };
      // Dropping didn't help: put Past games back exactly as they were.
      trySet(storage, ARCHIVE_KEY, raw);
    }
  }
  return { ok: false, message: COPY.storageWarning };
}

/**
 * §4.2: missing → null; unparseable / wrong shape → backup + 'corrupt'; newer schema → backup + 'tooNew';
 * older schema → migrations; then a full replay, truncating at the first bad event ('truncated', also backed up).
 */
export function load(
  storage: Storage,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
): { doc: GameDoc | null; notice: LoadNotice | null } {
  let raw: string | null;
  try {
    raw = storage.getItem(GAME_KEY);
  } catch {
    return { doc: null, notice: null };
  }
  if (raw === null) return { doc: null, notice: null };

  const corrupt = (): { doc: null; notice: LoadNotice } => {
    writeBackup(storage, raw);
    return { doc: null, notice: 'corrupt' };
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return corrupt();
  }
  if (!isRecord(parsed) || typeof parsed.schemaVersion !== 'number' || !Number.isInteger(parsed.schemaVersion)) {
    return corrupt();
  }
  if (parsed.schemaVersion > SCHEMA_VERSION) {
    writeBackup(storage, raw);
    return { doc: null, notice: 'tooNew' };
  }
  const current = migrate({ schemaVersion: parsed.schemaVersion, doc: parsed.doc }, migrations);
  if (!current || !isGameDocShape(current.doc)) return corrupt();

  const doc = cleanDoc(current.doc);
  let result: ReturnType<typeof replay>;
  try {
    result = replay(doc.events);
  } catch {
    return corrupt();
  }
  if (result.applied < doc.events.length || result.error) {
    writeBackup(storage, raw);
    const k = result.applied;
    return { doc: { ...doc, events: doc.events.slice(0, k), cursor: Math.min(doc.cursor, k) }, notice: 'truncated' };
  }
  return { doc, notice: null };
}

/** Validates an exported backup: size ≤ 2 MB, app, schemaVersion (with migrations), doc shape, full replay. */
export function parseBackup(json: string, migrations: Readonly<Record<number, Migration>> = MIGRATIONS): Result<GameDoc> {
  const fail = (message: string): Result<GameDoc> => ({ ok: false, error: engineError('INVALID_EVENT', message) });
  if (typeof json !== 'string' || json.length === 0) return fail(COPY.importFailed);
  if (json.length > MAX_BACKUP_SIZE) return fail('That file is too big to be a White Elephant backup.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return fail(COPY.importFailed);
  }
  if (!isRecord(parsed) || parsed.app !== EXPORT_APP) return fail(COPY.importFailed);
  const version = parsed.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) return fail(COPY.importFailed);
  if (version > SCHEMA_VERSION) return fail('This backup was made by a newer version of the app.');
  const current = migrate({ schemaVersion: version, doc: parsed.doc }, migrations);
  if (!current || !isGameDocShape(current.doc)) return fail(COPY.importFailed);
  const doc = cleanDoc(current.doc);
  let result: ReturnType<typeof replay>;
  try {
    result = replay(doc.events);
  } catch {
    return fail("This backup has a move we can't replay.");
  }
  if (result.error || result.applied < doc.events.length) return fail("This backup has a move we can't replay.");
  return { ok: true, value: doc };
}

// ---------- Archive ("Past games") ----------

function isArchiveEntry(x: unknown): x is ArchiveEntry {
  return (
    isRecord(x) &&
    typeof x.id === 'string' &&
    typeof x.title === 'string' &&
    typeof x.createdAt === 'number' &&
    typeof x.archivedAt === 'number' &&
    isGameDocShape(x.doc)
  );
}

/** Newest first. Returns [] when missing or unreadable; skips malformed entries. */
export function listArchive(storage: Storage): ArchiveEntry[] {
  try {
    const raw = storage.getItem(ARCHIVE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isArchiveEntry) : [];
  } catch {
    return [];
  }
}

/** Writes entries, dropping the oldest until they fit. */
function writeArchive(storage: Storage, entries: ArchiveEntry[]): SaveResult {
  let list = entries.slice(0, MAX_ARCHIVE);
  for (;;) {
    try {
      if (list.length === 0) storage.removeItem(ARCHIVE_KEY);
      else storage.setItem(ARCHIVE_KEY, JSON.stringify(list));
      return { ok: true };
    } catch {
      if (list.length <= 1) return { ok: false, message: COPY.storageWarning };
      list = list.slice(0, -1);
    }
  }
}

function titleOf(doc: GameDoc): string {
  try {
    return replay(doc.events, doc.cursor).state.title;
  } catch {
    return '';
  }
}

/**
 * Archives `doc` as the newest entry (only if its events include START_GAME). An existing entry for the
 * same game is replaced. Keeps at most MAX_ARCHIVE entries.
 */
export function archiveDoc(storage: Storage, doc: GameDoc, now: number = Date.now()): SaveResult {
  if (!hasStarted(doc)) return { ok: true };
  const entry: ArchiveEntry = { id: doc.id, title: titleOf(doc), createdAt: doc.createdAt, archivedAt: now, doc };
  return writeArchive(storage, [entry, ...listArchive(storage).filter((e) => e.id !== doc.id)]);
}

/** Removes the entry for `id`, if any (used after restoring it). */
export function removeFromArchive(storage: Storage, id: string): SaveResult {
  const entries = listArchive(storage);
  const rest = entries.filter((e) => e.id !== id);
  return rest.length === entries.length ? { ok: true } : writeArchive(storage, rest);
}
