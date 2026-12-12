import { actorId, openChoices, playerName } from '../../engine/selectors';
import type { GameState, GiftId } from '../../engine/types';
import { Button } from '../common/Button';
import { Sheet } from '../common/Sheet';
import { WrappedTile } from '../common/WrappedTile';
import styles from './WrappedPicker.module.css';

export interface WrappedPickerProps {
  open: boolean;
  onClose: () => void;
  state: GameState;
  /** OPEN this gift and close. */
  onPick: (giftId: GiftId) => void;
}

/**
 * Shown by "Open a gift" only when some wrapped gifts have descriptions (openChoices.showPicker):
 * tap a tile to open it, or "Any gift" for the default (§5.5). Known own gifts carry a gentle note.
 */
export function WrappedPicker({ open, onClose, state, onPick }: WrappedPickerProps) {
  const actor = playerName(state, actorId(state)) || 'them';
  const { gifts, defaultGiftId, ownGiftIds } = openChoices(state);
  const warnOwn = state.rules.ownGift === 'warn';
  return (
    <Sheet open={open} onClose={onClose} title={`Open a gift for ${actor}`}>
      <div className={styles.picker}>
        <Button
          variant="primary"
          size="lg"
          icon="gift"
          className={styles.any}
          onClick={() => {
            if (defaultGiftId) onPick(defaultGiftId);
          }}
        >
          Any gift
        </Button>
        <p className={styles.hint}>Or pick the one {actor} chose:</p>
        <ul className={styles.grid} role="list">
          {gifts.map((g) => (
            <li key={g.id}>
              <WrappedTile
                gift={g}
                description={g.wrapping}
                onClick={() => onPick(g.id)}
                {...(warnOwn && ownGiftIds.includes(g.id) ? { caption: `${actor} brought this one` } : {})}
              />
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
