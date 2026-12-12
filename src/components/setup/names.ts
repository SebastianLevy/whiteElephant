import { NAME_MAX, normalizeName, type GameState } from '../../engine';

/** Splits pasted text into normalized names: one per line, or separated by commas or semicolons (§5.3). */
export function splitNames(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map(normalizeName)
    .filter((n) => n !== '');
}

/** True if the name clashes (case-insensitively) with a player who is in the game or left early (E4). */
export function isNameTaken(state: GameState, name: string): boolean {
  const key = normalizeName(name).toLocaleLowerCase();
  return Object.values(state.players).some((p) => (p.active || p.leftEarly) && p.name.toLocaleLowerCase() === key);
}

/** "Sam" → "Sam 2" (or "Sam 3", … whichever is free), kept within the 40-character name limit. */
export function suggestName(state: GameState, name: string): string {
  const base = normalizeName(name);
  for (let n = 2; n < 1000; n++) {
    const suffix = ` ${n}`;
    const candidate = `${base.slice(0, NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    if (!isNameTaken(state, candidate)) return candidate;
  }
  return base;
}

/** "Sam" / "Sam and Ann" / "Sam, Ann and Lee". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "Holiday Swap 2026": the suggested title for a new exchange. */
export function defaultTitle(date: Date = new Date()): string {
  return `Holiday Swap ${date.getFullYear()}`;
}
