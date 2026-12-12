import { useCallback } from 'react';
import { canStart } from '../../engine';
import { useAnnounce } from '../../hooks/useAnnounce';
import { navigate } from '../../hooks/useHashRoute';
import { plural } from '../../lib/copy';
import { useGame } from '../../store/gameStore';
import { useGameDispatch } from './useGameDispatch';

export interface StartGame {
  ok: boolean;
  /** Visible reason when the game can't start: "Add at least 2 players" / "Add 1 more gift". */
  reason: string | null;
  /** Starts and goes to #/play; when it can't start, announces the reason instead. */
  start: () => void;
}

/** "Let's go" for StartBar and OrderReveal (§5.3). */
export function useStartGame(): StartGame {
  const { state } = useGame();
  const dispatch = useGameDispatch();
  const announce = useAnnounce();
  const can = canStart(state);
  let reason: string | null = null;
  if (!can.ok) {
    if (can.reason === 'NOT_ENOUGH_GIFTS') reason = `Add ${plural(can.missingGifts ?? 1, 'more gift', 'more gifts')}`;
    else if (can.reason === 'NOT_ENOUGH_PLAYERS') reason = 'Add at least 2 players';
  }
  const ok = can.ok;

  const start = useCallback(() => {
    if (!ok) {
      if (reason) announce(`${reason}.`);
      return;
    }
    const r = dispatch({ type: 'START_GAME' });
    if (r.ok) navigate('play');
  }, [ok, reason, announce, dispatch]);

  return { ok, reason, start };
}
