import { useId, useMemo, useState, type FormEvent } from 'react';
import { narrateMove } from '../../engine/narrate';
import { giftDisplayName, playerName } from '../../engine/selectors';
import type { Gift, GiftId } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { COPY } from '../../lib/copy';
import { useGame, useStore } from '../../store/gameStore';
import { Button } from '../common/Button';
import { Sheet } from '../common/Sheet';
import { useToast } from '../common/Toast';
import { tradeableGifts } from './recapFormat';
import styles from './TradeSheet.module.css';

export interface TradeSheetProps {
  open: boolean;
  onClose: () => void;
  /** Preselects the first gift (e.g. GiftDetailSheet's "Trade with…"). */
  initialGiftId?: GiftId;
}

/**
 * Post-game trade (§5.7, E15): pick two gifts with different holders; dispatches one TRADE.
 * Trades are logged but aren't steals. The result toast offers Undo while the trade is still the
 * latest change.
 */
export function TradeSheet({ open, onClose, initialGiftId }: TradeSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Post-game trade">
      <TradeForm onDone={onClose} {...(initialGiftId !== undefined ? { initialGiftId } : {})} />
    </Sheet>
  );
}

function TradeForm({ onDone, initialGiftId }: { onDone: () => void; initialGiftId?: GiftId }) {
  const snap = useGame();
  const store = useStore();
  const toast = useToast();
  const announce = useAnnounce();
  const { state } = snap;
  const gifts = useMemo(() => tradeableGifts(state), [state]);

  const firstId = useId();
  const secondId = useId();
  const hintId = useId();
  const errorId = useId();

  const [a, setA] = useState<GiftId>(() =>
    initialGiftId !== undefined && gifts.some((g) => g.id === initialGiftId) ? initialGiftId : (gifts[0]?.id ?? ''),
  );
  const [b, setB] = useState<GiftId>('');
  const [error, setError] = useState('');

  const giftA = gifts.find((g) => g.id === a);
  const giftB = b !== a ? gifts.find((g) => g.id === b) : undefined;
  const ready = giftA !== undefined && giftB !== undefined;

  if (gifts.length < 2) {
    return <p className={styles.intro}>It takes two opened gifts to make a trade.</p>;
  }

  const label = (g: Gift) => `${giftDisplayName(g)} · ${playerName(state, g.holderId)}`;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!giftA || !giftB) {
      announce('Pick a second gift.');
      return;
    }
    const result = store.dispatch({ type: 'TRADE', giftA: giftA.id, giftB: giftB.id }, { expectRev: snap.doc.rev });
    if (!result.ok) {
      if (result.error.code !== 'STALE') setError(result.error.message);
      return;
    }
    const after = store.getSnapshot();
    const move = after.lastMove;
    const message = move ? narrateMove(after.state, move) : 'Traded.';
    onDone();
    announce(message);
    if (move) {
      const eventIndex = move.eventIndex;
      toast.show({
        message,
        action: {
          label: COPY.undo,
          onClick: () => {
            if (store.getSnapshot().doc.cursor !== eventIndex + 1) return;
            if (store.undo().ok) announce(COPY.undonePrefix.trim());
          },
        },
      });
    } else {
      toast.show({ message });
    }
  };

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <p className={styles.intro}>Two people swap gifts. It goes in the history, and it doesn't count as a steal.</p>

      <div className={styles.field}>
        <label htmlFor={firstId} className={styles.label}>
          Trade
        </label>
        <select
          id={firstId}
          value={a}
          data-autofocus
          onChange={(e) => {
            const next = e.target.value;
            setA(next);
            if (next === b) setB('');
            setError('');
          }}
        >
          {gifts.map((g) => (
            <option key={g.id} value={g.id}>
              {label(g)}
            </option>
          ))}
        </select>
      </div>

      <div className={styles.field}>
        <label htmlFor={secondId} className={styles.label}>
          For
        </label>
        <select
          id={secondId}
          value={b}
          onChange={(e) => {
            setB(e.target.value);
            setError('');
          }}
        >
          <option value="">Choose a gift</option>
          {gifts
            .filter((g) => g.id !== a)
            .map((g) => (
              <option key={g.id} value={g.id}>
                {label(g)}
              </option>
            ))}
        </select>
      </div>

      {ready ? (
        <p className={styles.preview}>
          <strong>{playerName(state, giftA.holderId)}</strong> gets <span className="gift-name">{giftDisplayName(giftB)}</span>.{' '}
          <strong>{playerName(state, giftB.holderId)}</strong> gets <span className="gift-name">{giftDisplayName(giftA)}</span>.
        </p>
      ) : (
        <p id={hintId} className={styles.hint}>
          Pick a second gift.
        </p>
      )}

      {error ? (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.actions}>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          icon="shuffle"
          aria-disabled={!ready || undefined}
          aria-describedby={[!ready ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined}
        >
          Trade gifts
        </Button>
      </div>
    </form>
  );
}
