import { useCallback } from 'react';
import type { GameEvent, GameState, Result } from '../../engine';
import { useGame, useStore } from '../../store/gameStore';
import { useToast } from '../common/Toast';

export interface DispatchOptions {
  /**
   * The doc revision this action was based on. Defaults to the revision captured at render time,
   * so a double tap that lands before the re-render is dropped as STALE (silently). Pass `null` for
   * follow-up events of one user action (e.g. the 2nd..nth name of a paste).
   */
  expectRev?: number | null;
  /** Don't toast a rejection (the caller explains it itself). */
  quiet?: boolean;
}

export type GameDispatch = (e: GameEvent, opts?: DispatchOptions) => Result<GameState>;

/**
 * Dispatch for the setup-side screens: passes `expectRev`, stays silent on STALE, and toasts any other
 * rejection's message (e.g. a follower window's "Take over to make changes") unless `quiet`.
 */
export function useGameDispatch(): GameDispatch {
  const store = useStore();
  const toast = useToast();
  const renderRev = useGame().doc.rev;
  return useCallback(
    (e, opts = {}) => {
      const expectRev = opts.expectRev === undefined ? renderRev : opts.expectRev;
      const result = store.dispatch(e, expectRev === null ? undefined : { expectRev });
      if (!result.ok && result.error.code !== 'STALE' && !opts.quiet) toast.show({ message: result.error.message });
      return result;
    },
    [store, toast, renderRev],
  );
}

/**
 * Shows "{message} · Undo" for 6s. The Undo acts only while the doc is exactly as this action left it
 * (same game, cursor right after the event), so it can never undo something else.
 */
export function useUndoToast(): (message: string) => void {
  const store = useStore();
  const toast = useToast();
  return useCallback(
    (message: string) => {
      const { doc } = store.getSnapshot();
      const id = doc.id;
      const cursor = doc.cursor;
      toast.show({
        message,
        action: {
          label: 'Undo',
          onClick: () => {
            const now = store.getSnapshot().doc;
            if (now.id === id && now.cursor === cursor) store.undo();
          },
        },
      });
    },
    [store, toast],
  );
}
