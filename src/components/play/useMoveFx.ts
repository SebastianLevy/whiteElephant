import { useState } from 'react';
import type { MoveRecord } from '../../engine/types';
import type { Snapshot } from '../../store/gameStore';

type Change = Snapshot['change'];

/** One doc change, as seen by the Play screen. `n` increases by one per change. */
export interface MoveFx {
  n: number;
  change: Change;
  /**
   * The move this change just appended, or null. Set only for a forward APPLY / REDO / sync that
   * produced a new move (§5.5 Effects trigger). Never set for undo, rewind, import, reset or load.
   */
  move: MoveRecord | null;
}

interface Tracked {
  change: Change;
  movesLength: number;
  fx: MoveFx | null;
  bannerKey: number | null;
}

const FX_KINDS: ReadonlySet<Change['kind']> = new Set(['apply', 'redo', 'sync']);

function advance(prev: Tracked, snap: Snapshot): Tracked {
  const { change, state } = snap;
  const moves = state.moves;
  const fresh = change.forward && FX_KINDS.has(change.kind) && moves.length > prev.movesLength ? (moves.at(-1) ?? null) : null;
  const n = (prev.fx?.n ?? 0) + 1;
  const dramatic = fresh !== null && (fresh.kind === 'steal' || fresh.kind === 'finalSwap');
  return {
    change,
    movesLength: moves.length,
    fx: { n, change, move: fresh },
    bannerKey: dramatic ? n : prev.bannerKey,
  };
}

/**
 * Watches the store snapshot and reports each new doc change once (the state at mount is the
 * baseline, so nothing fires for what was already on screen). Derived during render with the
 * "adjust state while rendering" pattern, so effects and the banner see it in the same commit.
 *
 * - `fx`: the latest change (`fx.move` is the move to celebrate, if any).
 * - `bannerKey`: changes only on a forward steal or swap; feeds TurnBanner's `animateKey`.
 */
export function useMoveFx(snap: Snapshot): { fx: MoveFx | null; bannerKey: number | null } {
  const [tracked, setTracked] = useState<Tracked>(() => ({
    change: snap.change,
    movesLength: snap.state.moves.length,
    fx: null,
    bannerKey: null,
  }));
  if (tracked.change !== snap.change) {
    const next = advance(tracked, snap);
    setTracked(next);
    return { fx: next.fx, bannerKey: next.bannerKey };
  }
  return { fx: tracked.fx, bannerKey: tracked.bannerKey };
}
