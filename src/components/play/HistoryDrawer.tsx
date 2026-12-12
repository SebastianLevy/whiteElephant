import type { GameState } from '../../engine/types';
import { Sheet } from '../common/Sheet';
import { MoveTimeline } from '../game/MoveTimeline';

export interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  state: GameState;
  /** Rewind to just after the move at `eventIndex` (store.rewindTo(eventIndex + 1)). Omit for read-only. */
  onRewind?: (eventIndex: number) => void;
}

/** The move history in a right-hand drawer (a bottom sheet on phones), with Rewind (§5.5, P1). */
export function HistoryDrawer({ open, onClose, state, onRewind }: HistoryDrawerProps) {
  return (
    <Sheet open={open} onClose={onClose} title="History" side="right">
      <MoveTimeline
        state={state}
        {...(onRewind
          ? {
              onRewind: (eventIndex: number) => {
                onRewind(eventIndex);
                onClose();
              },
            }
          : {})}
      />
    </Sheet>
  );
}
