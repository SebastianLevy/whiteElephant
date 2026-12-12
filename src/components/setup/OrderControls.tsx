import { useEffect, useRef, useState } from 'react';
import { playerName, type PlayerId } from '../../engine';
import { useAnnounce } from '../../hooks/useAnnounce';
import { newSeed, useGame, useStore } from '../../store/gameStore';
import { Button } from '../common/Button';
import { NumberDraw } from './NumberDraw';
import { useGameDispatch } from './useGameDispatch';
import styles from './OrderControls.module.css';

interface Caption {
  /** The order this caption describes; it hides as soon as the order changes another way. */
  orderKey: string;
  text: string;
}

/**
 * Order (§5.3): Shuffle (primary) or "We drew numbers" (opens NumberDraw, which ends in one
 * SET_ORDER). Fine adjustments live in each row's menu (Move up / Move down).
 */
export function OrderControls() {
  const store = useStore();
  const { state } = useGame();
  const dispatch = useGameDispatch();
  const announce = useAnnounce();
  const [drawing, setDrawing] = useState(false);
  const [caption, setCaption] = useState<Caption | null>(null);
  const drawButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  // Closing NumberDraw unmounts the focused element: hand focus back to the button that opened it.
  useEffect(() => {
    if (drawing || !returnFocus.current) return;
    returnFocus.current = false;
    drawButtonRef.current?.focus();
  }, [drawing]);

  const closeDraw = () => {
    returnFocus.current = true;
    setDrawing(false);
  };

  const count = state.order.length;
  const canOrder = count >= 2;

  const confirmOrder = (text: (first: string) => string) => {
    const next = store.getSnapshot().state;
    const msg = text(playerName(next, next.order[0]));
    setCaption({ orderKey: next.order.join(','), text: msg });
    announce(msg);
  };

  const shuffle = () => {
    const r = dispatch({ type: 'SHUFFLE', seed: newSeed() });
    if (r.ok) confirmOrder((first) => `Shuffled. ${first} goes first.`);
  };

  const completeDraw = (order: PlayerId[]) => {
    closeDraw();
    const r = dispatch({ type: 'SET_ORDER', order }, { expectRev: null });
    if (r.ok) confirmOrder((first) => `Order set. ${first} goes first.`);
  };

  if (drawing && canOrder) {
    const players = state.order.flatMap((id) => {
      const p = state.players[id];
      return p ? [p] : [];
    });
    return <NumberDraw players={players} onComplete={completeDraw} onCancel={closeDraw} />;
  }

  const shownCaption = caption && caption.orderKey === state.order.join(',') ? caption.text : null;

  return (
    <div className={styles.controls}>
      <div className={styles.buttons}>
        <Button variant="primary" icon="shuffle" onClick={shuffle} disabled={!canOrder}>
          Shuffle
        </Button>
        <Button ref={drawButtonRef} variant="secondary" onClick={() => setDrawing(true)} disabled={!canOrder}>
          We drew numbers
        </Button>
      </div>
      {shownCaption ? (
        <p className={styles.caption} data-tone="done">
          {shownCaption}
        </p>
      ) : (
        <p className={styles.caption}>
          {canOrder
            ? "Players go in the order listed. Fine-tune with Move up and Move down in a player's menu."
            : 'Add at least 2 players to set the order.'}
        </p>
      )}
    </div>
  );
}
