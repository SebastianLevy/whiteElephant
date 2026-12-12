import { useSyncExternalStore } from 'react';
import { DEFAULT_RULES } from '../engine/rules';
import type { Crew, Rules } from '../engine/types';

export interface Prefs {
  themeMode: 'system' | 'light' | 'dark';
  motion: 'system' | 'reduce' | 'full';
  snow: boolean; // true
  sound: boolean; // false
  haptics: boolean; // true
  boardView: 'players' | 'gifts'; // 'players'
  decisionTimerSec: number | null; // null; options 30 / 60 / 120
  presenter: boolean; // false
  tvScreen: 'dark' | 'light'; // 'dark'
  lastCrew: Crew | null; // null
}

/** Also read by the pre-paint script in index.html (themeMode / motion only). Keep in sync. */
export const PREFS_KEY = 'whiteElephant:prefs';

/** Treat as read-only; copy before changing. */
export const DEFAULT_PREFS: Prefs = {
  themeMode: 'system',
  motion: 'system',
  snow: true,
  sound: false,
  haptics: true,
  boardView: 'players',
  decisionTimerSec: null,
  presenter: false,
  tvScreen: 'dark',
  lastCrew: null,
};

export const DECISION_TIMER_OPTIONS: readonly number[] = [30, 60, 120];

// ---------- Sanitizing (prefs come from storage and other windows: never trust their shape) ----------

type Raw = Record<string, unknown>;

const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

const NULLABLE_NUMBER_RULES: ReadonlySet<string> = new Set(['stealLimit', 'maxStealsPerTurn', 'maxTimesRobbed']);

/**
 * Shape check only (known keys, right primitive types; missing keys take defaults). Value ranges and
 * enums are validated by the engine when the crew is carried into a new game.
 */
function sanitizeRules(x: unknown): Rules | null {
  if (!isRecord(x)) return null;
  const out: Raw = { ...DEFAULT_RULES };
  for (const key of Object.keys(DEFAULT_RULES) as (keyof Rules)[]) {
    if (!(key in x)) continue;
    const v = x[key];
    const ok = NULLABLE_NUMBER_RULES.has(key)
      ? v === null || typeof v === 'number'
      : typeof v === typeof DEFAULT_RULES[key];
    if (!ok) return null;
    out[key] = v;
  }
  return out as unknown as Rules;
}

function sanitizeCrew(x: unknown): Crew | null {
  if (!isRecord(x)) return null;
  const { title, names, rules } = x;
  if (typeof title !== 'string' || !Array.isArray(names) || !names.every((n) => typeof n === 'string')) return null;
  const clean = sanitizeRules(rules);
  if (!clean) return null;
  return { title, rules: clean, names: [...(names as string[])] };
}

function sanitizeTimer(v: unknown, fallback: number | null): number | null {
  if (v === null) return null;
  return typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 3600 ? v : fallback;
}

/** Merges `patch` over `base`, keeping only well-formed values. */
function sanitize(patch: unknown, base: Prefs): Prefs {
  if (!isRecord(patch)) return base;
  const has = (k: keyof Prefs): boolean => k in patch;
  return {
    themeMode: has('themeMode') ? oneOf(patch.themeMode, ['system', 'light', 'dark'], base.themeMode) : base.themeMode,
    motion: has('motion') ? oneOf(patch.motion, ['system', 'reduce', 'full'], base.motion) : base.motion,
    snow: bool(patch.snow, base.snow),
    sound: bool(patch.sound, base.sound),
    haptics: bool(patch.haptics, base.haptics),
    boardView: has('boardView') ? oneOf(patch.boardView, ['players', 'gifts'], base.boardView) : base.boardView,
    decisionTimerSec: has('decisionTimerSec') ? sanitizeTimer(patch.decisionTimerSec, base.decisionTimerSec) : base.decisionTimerSec,
    presenter: bool(patch.presenter, base.presenter),
    tvScreen: has('tvScreen') ? oneOf(patch.tvScreen, ['dark', 'light'], base.tvScreen) : base.tvScreen,
    lastCrew: has('lastCrew') ? (patch.lastCrew === null ? null : (sanitizeCrew(patch.lastCrew) ?? base.lastCrew)) : base.lastCrew,
  };
}

function samePrefs(a: Prefs, b: Prefs): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------- Storage and <html> attributes ----------

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // storage disabled (privacy mode, sandboxed frame)
  }
}

function readRaw(): string | null {
  try {
    return storage()?.getItem(PREFS_KEY) ?? null;
  } catch {
    return null;
  }
}

function parse(raw: string | null): Prefs {
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    return sanitize(JSON.parse(raw), DEFAULT_PREFS);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writeStored(p: Prefs): void {
  try {
    storage()?.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Quota or disabled storage: prefs still apply for this session.
  }
}

function setAttr(el: HTMLElement, name: string, value: string | null): void {
  if (value === null) el.removeAttribute(name);
  else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** data-theme / data-motion only when forced (tokens follow the system otherwise); data-tv-screen always. */
function applyToDocument(p: Prefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  setAttr(root, 'data-theme', p.themeMode === 'system' ? null : p.themeMode);
  setAttr(root, 'data-motion', p.motion === 'system' ? null : p.motion);
  setAttr(root, 'data-tv-screen', p.tvScreen);
}

// ---------- Module state (lazy: nothing runs at import time) ----------

let current: Prefs | null = null;
/** The stored string `current` corresponds to; a different value in storage means someone else changed it. */
let seenRaw: string | null = null;
const listeners = new Set<() => void>();
let storageListening = false;

function emit(): void {
  for (const cb of [...listeners]) cb();
}

function onStorage(e: StorageEvent): void {
  // e.key === null means another window cleared storage.
  if (e.key !== null && e.key !== PREFS_KEY) return;
  const before = current;
  const next = getPrefs();
  if (before && samePrefs(before, next)) return;
  emit();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (!storageListening && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
    storageListening = true;
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && storageListening && typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
      storageListening = false;
    }
  };
}

/**
 * Current prefs (stable reference until the next change). Re-reads when the stored value changed underneath
 * (another window, or storage cleared), and applies the result to <html>.
 */
export function getPrefs(): Prefs {
  const raw = readRaw();
  if (!current || raw !== seenRaw) {
    const next = parse(raw);
    current = current && samePrefs(current, next) ? current : next;
    seenRaw = raw;
    applyToDocument(current);
  }
  return current;
}

/** Merges, persists to PREFS_KEY, applies data-theme / data-motion / data-tv-screen on <html>, notifies. */
export function setPrefs(p: Partial<Prefs>): void {
  const base = getPrefs();
  const next = sanitize(p, base);
  if (samePrefs(base, next)) return;
  current = next;
  writeStored(next);
  seenRaw = readRaw(); // what is really stored (unchanged if the write failed)
  applyToDocument(next);
  emit();
}

/** Re-reads prefs from storage, applies and notifies (e.g. after storage was cleared in tests). */
export function reloadPrefs(): void {
  current = null;
  getPrefs();
  emit();
}

/** Subscribes to prefs (including other windows via the `storage` event). */
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}
