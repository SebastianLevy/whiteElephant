/**
 * Recap formatting helpers (F): the game's date, its labels, and the backup filename.
 * Kept out of the component files so tests can build the exact `recapText(state, dateLabel)`.
 */
import type { GameDoc, GameState, Gift } from '../../engine/types';

/** When the game was played: the START_GAME move's time, else when the doc was created. */
export function gameDate(state: GameState, doc: GameDoc): number {
  const start = state.moves.find((m) => m.kind === 'start');
  return start ? start.at : doc.createdAt;
}

function sameYear(a: number, b: number): boolean {
  return new Date(a).getFullYear() === new Date(b).getFullYear();
}

/** Short label for the shared summary: "Dec 18" (or "Dec 18, 2025" for an earlier year). */
export function shortDateLabel(ms: number, now: number = Date.now()): string {
  const opts: Intl.DateTimeFormatOptions = sameYear(ms, now)
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' };
  return new Intl.DateTimeFormat(undefined, opts).format(ms);
}

/** Long label for the recap header: "Friday, December 18" (with the year when it isn't this year). */
export function longDateLabel(ms: number, now: number = Date.now()): string {
  const opts: Intl.DateTimeFormatOptions = sameYear(ms, now)
    ? { weekday: 'long', month: 'long', day: 'numeric' }
    : { month: 'long', day: 'numeric', year: 'numeric' };
  return new Intl.DateTimeFormat(undefined, opts).format(ms);
}

/** "white-elephant-office-swap-2026-12-18.json" (ASCII only, safe on every file system). */
export function backupFilename(title: string, ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const slug = title
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return `white-elephant-${slug ? `${slug}-` : ''}${date}.json`;
}

/** Gifts that can change hands after the game: opened, not taken home, held by an active player. In turn order. */
export function tradeableGifts(s: GameState): Gift[] {
  const position = new Map(s.order.map((id, i) => [id, i] as const));
  return s.giftOrder
    .map((id) => s.gifts[id])
    .filter((g): g is Gift => g !== undefined && g.status === 'opened' && !g.wentHome && g.holderId !== null && position.has(g.holderId))
    .sort((a, b) => (position.get(a.holderId ?? '') ?? 0) - (position.get(b.holderId ?? '') ?? 0));
}
