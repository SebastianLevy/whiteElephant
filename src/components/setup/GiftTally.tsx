import { useMemo } from 'react';
import { canStart, wrappedGifts, type Gift, type GameState } from '../../engine';
import { plural } from '../../lib/copy';
import { useGame } from '../../store/gameStore';
import { Button } from '../common/Button';
import { useGameDispatch } from './useGameDispatch';
import styles from './GiftTally.module.css';

/** Wrapped gifts in the pile that no active player is marked as bringing (spares, or a removed player's). */
function extraGifts(state: GameState): Gift[] {
  return wrappedGifts(state).filter((g) => g.addedWithId === null || !state.players[g.addedWithId]?.active);
}

/**
 * Live count for the Players section (§5.3): "12 players · 11 gifts". When gifts < players it says
 * how many are missing, with an inline "Add a spare gift". Otherwise offers "Add an extra gift", and
 * a way to take spares back out.
 */
export function GiftTally() {
  const { state } = useGame();
  const dispatch = useGameDispatch();
  const players = state.order.length;
  const gifts = useMemo(() => wrappedGifts(state).length, [state]);
  const extras = useMemo(() => extraGifts(state), [state]);
  const missing = canStart(state).missingGifts ?? Math.max(0, players - gifts);

  const addGift = () => dispatch({ type: 'ADD_GIFT' });
  const removeExtra = () => {
    const last = extras[extras.length - 1];
    if (last) dispatch({ type: 'REMOVE_GIFT', giftId: last.id });
  };

  // Nothing to count yet: the empty list already says what to do.
  if (players === 0 && gifts === 0) return null;

  return (
    <div className={styles.tally}>
      <p className={`${styles.count} tnum`}>{`${plural(players, 'player')} · ${plural(gifts, 'gift')}`}</p>
      {players > 0 && missing > 0 ? (
        <div className={styles.warning}>
          <p className={styles.warningText}>{`Add ${plural(missing, 'more gift', 'more gifts')} or remove a player.`}</p>
          <Button variant="secondary" icon="plus" onClick={addGift}>
            Add a spare gift
          </Button>
        </div>
      ) : (
        <div className={styles.links}>
          <button type="button" className={styles.link} onClick={addGift}>
            Add an extra gift
          </button>
          {extras.length > 0 ? (
            <>
              <span className={styles.extraCount}>
                {`${plural(extras.length, 'spare gift')} in the pile`}
              </span>
              <button type="button" className={styles.link} onClick={removeExtra}>
                Remove a spare
              </button>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
