import { useId, useRef } from 'react';
import { navigate } from '../../hooks/useHashRoute';
import { useToastClearance } from '../../hooks/useToastClearance';
import { useAnnounce } from '../../hooks/useAnnounce';
import { useGame } from '../../store/gameStore';
import { Button } from '../common/Button';
import { drawBlockReason, useDrawProgress } from './drawProgress';
import { useStartGame } from './useStartGame';
import styles from './StartBar.module.css';

/**
 * Sticky bottom bar on Setup (§5.3): "Show the order" (2+ players) and "Let's go". When the game can't
 * start, Let's go stays focusable with aria-disabled, points at the visible reason, and a tap announces
 * it. Toasts sit above it (useToastClearance measures it; data-action-bar is the CSS fallback).
 *
 * A half-finished "We drew numbers" draw also holds it back ("Finish the number draw (2 of 4
 * placed)"): starting would silently drop the order the room just watched being drawn. A tap then
 * announces the reason and brings the draw back into view.
 */
export function StartBar() {
  const { state } = useGame();
  const { ok: canStart, reason: startReason, start: startGame } = useStartGame();
  const announce = useAnnounce();
  const draw = useDrawProgress();
  const drawReason = drawBlockReason(draw);
  const ok = canStart && drawReason === null;
  const reason = startReason ?? drawReason;
  const start = () => {
    if (canStart && draw && drawReason) {
      announce(`${drawReason}.`);
      draw.focus();
      return;
    }
    startGame();
  };
  const reasonId = useId();
  const canReveal = state.order.length >= 2;
  const barRef = useRef<HTMLDivElement>(null);
  useToastClearance(barRef);

  return (
    <div ref={barRef} className={styles.bar} data-action-bar="">
      <div className={styles.inner}>
        {reason ? (
          <p id={reasonId} className={styles.reason}>
            {reason}
          </p>
        ) : null}
        <div className={styles.buttons}>
          {canReveal ? (
            <Button variant="secondary" icon="eye" onClick={() => navigate('reveal')}>
              Show the order
            </Button>
          ) : null}
          <Button
            variant="primary"
            size="lg"
            icon="gift"
            className={styles.go}
            data-primary-action=""
            aria-disabled={ok ? undefined : true}
            aria-describedby={reason ? reasonId : undefined}
            onClick={start}
          >
            Let's go
          </Button>
        </div>
      </div>
    </div>
  );
}
