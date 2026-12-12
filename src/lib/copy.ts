/**
 * Cross-feature UI strings (§5.8). Owned by B; frozen after Wave 1.
 * Feature-specific copy stays colocated with its components; data-dependent game copy lives in
 * engine/narrate.ts. No emoji anywhere in this file.
 */

/** Fixed strings used by more than one feature. */
export const COPY = {
  appName: 'White Elephant',

  // Game moments (§5.8 fixed strings)
  frozenSolid: 'Frozen solid',
  frozenTap: "Ho-ho-hold on, that one's frozen.",
  nothingToSteal: 'Nothing to steal yet. Open one!',
  thatsAWrap: "That's a wrap.",
  nameIt: 'Name it',
  later: 'Later',
  upNow: 'Up now',
  offLimits: 'Off-limits',
  inDemand: 'In demand',
  wentHomeEarly: 'went home early',

  // Undo / redo
  undo: 'Undo',
  redo: 'Redo',
  undonePrefix: 'Undone. ',
  redoCleared: 'Redo history cleared',

  // House rules
  changesApplyFromNow: 'Changes apply from now on.',
  chainForever: 'Without these limits a chain can go on forever.',
  stealBackCovered: 'Already covered by "once per turn"',
  finalRoundLocked: "Can't change the final round once it's started",

  // Platform (store, sync, persistence)
  storageWarning: "Couldn't save on this device. Download a backup from Settings.",
  followerBanner: 'Open in another tab',
  takeOver: 'Take over',
  tvSyncExplainer:
    'The TV window syncs with this computer only. Using a phone? Mirror it to the TV (AirPlay or Chromecast) and turn on Presenter mode.',
  copiedSummary: 'Copied. Paste it in the group chat.',
  copyFailed: "Couldn't copy. Select the text and copy it by hand.",
  importFailed: "That file isn't a White Elephant backup we can read.",
} as const;

/** Storage notice after save() deleted the oldest Past game to make room (§4.2). */
export function archiveDroppedText(title: string): string {
  const which = title ? `"${title}"` : 'an untitled game';
  return `This device is almost full, so we removed the oldest past game (${which}) to save this one. Download backups from Settings to keep games.`;
}

export type LoadNoticeKind = 'tooNew' | 'corrupt' | 'truncated';

/** Landing notices after a problem loading the saved game (§5.2). */
export const LOAD_NOTICE_TEXT: Readonly<Record<LoadNoticeKind, string>> = {
  tooNew: 'This save was made by a newer version. We kept a copy and started fresh.',
  corrupt: "We couldn't read the last save, so we started fresh. A copy was kept.",
  truncated: 'We restored your game up to the last valid move.',
};

/** "1 player", "3 players". */
export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** 1 → "1st", 2 → "2nd", 3 → "3rd", 4 → "4th", 11 → "11th", 22 → "22nd". */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * Live example under the steal-limit stepper and in the expanded RulesStrip (§0, §2.2).
 * 3 → "Opened by 1 person, stolen 3 times: the 4th holder keeps it."
 */
export function stealLimitExample(limit: number | null): string {
  if (limit === null) return 'Gifts never freeze: they can be stolen any number of times.';
  return `Opened by 1 person, stolen ${plural(limit, 'time')}: the ${ordinal(limit + 1)} holder keeps it.`;
}

/**
 * StealMeter / holdings caption (§6.2): "Stolen 2× · 1 left", unlimited "Stolen 4×".
 * Edge cases: never stolen → "3 steals left" (unlimited: "Not stolen yet"); at or past the limit
 * (frozen) → "Stolen 3×", since "0 left" adds nothing next to the Frozen badge.
 */
export function stealCaption(count: number, limit: number | null): string {
  if (limit === null) return count === 0 ? 'Not stolen yet' : `Stolen ${count}×`;
  if (count >= limit) return `Stolen ${count}×`;
  const left = limit - count;
  if (count === 0) return `${plural(left, 'steal')} left`;
  return `Stolen ${count}× · ${left} left`;
}

/**
 * StealMeter accessible label (§5.9): "Stolen 2 of 3 times", unlimited "Stolen 4 times".
 * Never stolen and unlimited → "Not stolen yet"; past a lowered limit → "Stolen 4 times".
 * With `frozen`, ", frozen" is appended.
 */
export function stealAriaLabel(count: number, limit: number | null, frozen: boolean = false): string {
  let text: string;
  if (limit !== null && count <= limit) text = `Stolen ${count} of ${plural(limit, 'time')}`;
  else if (count === 0) text = 'Not stolen yet';
  else text = `Stolen ${plural(count, 'time')}`;
  return frozen ? `${text}, frozen` : text;
}
