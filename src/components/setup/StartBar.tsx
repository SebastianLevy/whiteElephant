import { useId, useRef } from 'react';
import { navigate } from '../../hooks/useHashRoute';
import { useToastClearance } from '../../hooks/useToastClearance';
import { useGame } from '../../store/gameStore';
import { Button } from '../common/Button';
import { useStartGame } from './useStartGame';
import styles from './StartBar.module.css';

/**
 * Sticky bottom bar on Setup (§5.3): "Show the order" (2+ players) and "Let's go". When the game can't
 * start, Let's go stays focusable with aria-disabled, points at the visible reason, and a tap announces
 * it. Toasts sit above it (useToastClearance measures it; data-action-bar is the CSS fallback).
 */
export function StartBar() {
  const { state } = useGame();
  const { ok, reason, start } = useStartGame();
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
