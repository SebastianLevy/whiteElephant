/**
 * Vibration feedback. Callers decide whether haptics are wanted (prefs.haptics);
 * these helpers only feature-detect and never throw.
 */

/** true iff navigator.vibrate exists. Settings hides the Haptics toggle otherwise. */
export function canBuzz(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/** A short buzz (default 30ms). No-op when unsupported or blocked. */
export function buzz(ms: number = 30): void {
  if (!canBuzz()) return;
  try {
    navigator.vibrate(Math.max(0, Math.round(ms)));
  } catch {
    // Some browsers throw without a user gesture; haptics are best-effort.
  }
}
