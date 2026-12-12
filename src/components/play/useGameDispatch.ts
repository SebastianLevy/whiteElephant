import { useCallback } from 'react';
import type { EngineError, GameEvent, Result, GameState } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { useGame, useStore } from '../../store/gameStore';
import { useToast } from '../common/Toast';

export type GameDispatch = (e: GameEvent, opts?: { quiet?: boolean }) => Result<GameState>;

/**
 * Dispatch bound to the rev this component rendered with (§5.5: every dispatch passes
 * `expectRev: snap.doc.rev`), so a second tap on a screen that has already moved on is dropped.
 * STALE results are silent. Other rejections are toasted and announced unless `quiet`
 * (for forms that show the error inline).
 */
export function useGameDispatch(): GameDispatch {
  const store = useStore();
  const rev = useGame().doc.rev;
  const toast = useToast();
  const say = useAnnounce();
  return useCallback(
    (e, opts) => {
      const r = store.dispatch(e, { expectRev: rev });
      if (!r.ok && r.error.code !== 'STALE' && !opts?.quiet) reportError(r.error, toast.show, say);
      return r;
    },
    [store, rev, toast, say],
  );
}

export function reportError(
  error: EngineError,
  show: (o: { message: string }) => void,
  say: (msg: string) => void,
): void {
  show({ message: error.message });
  say(error.message);
}
