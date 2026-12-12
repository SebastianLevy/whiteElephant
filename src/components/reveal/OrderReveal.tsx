import { useEffect, useId, useRef, useState } from 'react';
import { playerName, type GameState } from '../../engine';
import { useAnnounce } from '../../hooks/useAnnounce';
import { navigate } from '../../hooks/useHashRoute';
import { useMotionOK } from '../../hooks/useMotionOK';
import { COPY } from '../../lib/copy';
import { useGame } from '../../store/gameStore';
import { Avatar } from '../common/Avatar';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { useStartGame } from '../setup/useStartGame';
import styles from './OrderReveal.module.css';

/** Time per name (§5.4): clamp(6000 / n, 200, 350) ms, so 20 players still finish in about 6s. */
function revealStepMs(n: number): number {
  return Math.min(350, Math.max(200, 6000 / Math.max(1, n)));
}

/**
 * Route #/reveal (§5.4, P1): names flip in from last to first, then "First up: {name}" lands last and
 * largest. Tapping anywhere (or Skip) jumps to the end; under reduced motion the list appears at once.
 * "Let's go" in setup, "Back to the game" once started. Snow is App's job (enabled on this route).
 */
export function OrderReveal() {
  const { state } = useGame();
  // A different order (or player list) replays the reveal from the start.
  return <RevealStage key={state.order.join(',')} state={state} />;
}

function RevealStage({ state }: { state: GameState }) {
  const motionOK = useMotionOK();
  const announce = useAnnounce();
  const headingId = useId();
  const reasonId = useId();
  const { ok, reason, start } = useStartGame();
  const n = state.order.length;
  const [count, setCount] = useState(0);
  const shown = motionOK ? count : n;
  const done = shown >= n;
  const announced = useRef(false);
  const first = playerName(state, state.order[0]);

  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(() => setCount((c) => c + 1), revealStepMs(n));
    return () => window.clearTimeout(t);
  }, [count, done, n]);

  useEffect(() => {
    if (!done || announced.current || n === 0) return;
    announced.current = true;
    announce(`First up: ${first}.`);
  }, [done, first, n, announce]);

  const skip = () => {
    if (!done) setCount(n);
  };

  if (n === 0) {
    return (
      <div className={styles.screen}>
        <div className={styles.content}>
          <EmptyState title="No players yet">
            <Button variant="primary" onClick={() => navigate('setup')}>
              Back to setup
            </Button>
          </EmptyState>
        </div>
      </div>
    );
  }

  /** Position i (0-based) is revealed once the last `shown` positions are. */
  const isShown = (i: number) => i >= n - shown;
  const rest = state.order.slice(1);

  return (
    <div className={styles.screen}>
      <div className={styles.content}>
        <header className={styles.header}>
          <p className={styles.overline}>{state.title || COPY.appName}</p>
          <h1 id={headingId} className={styles.heading}>
            The order
          </h1>
        </header>

        {/* Tap anywhere on the stage to skip; the Skip button is the keyboard route. */}
        <div className={styles.stage} onClick={skip} aria-busy={!done || undefined}>
          <p className={styles.first} data-shown={isShown(0) || undefined} aria-hidden={!isShown(0) || undefined}>
            <span className={styles.firstLabel}>First up:</span>{' '}
            <span className={`${styles.firstName} font-display`}>{first}</span>
          </p>

          {rest.length > 0 ? (
            <ol className={styles.list} role="list" aria-labelledby={headingId} start={2} data-columns={rest.length > 9 || undefined}>
              {rest.map((id, j) => {
                const i = j + 1;
                const visible = isShown(i);
                return (
                  <li
                    key={id}
                    className={styles.item}
                    data-shown={visible || undefined}
                    aria-hidden={!visible || undefined}
                  >
                    <span className={`${styles.number} tnum`}>{i + 1}</span>
                    <Avatar name={playerName(state, id)} />
                    <span className={`${styles.name} truncate`}>{playerName(state, id)}</span>
                  </li>
                );
              })}
            </ol>
          ) : null}
        </div>

        <div className={styles.actions}>
          {!done ? (
            <Button variant="ghost" onClick={skip}>
              Skip
            </Button>
          ) : null}
          {state.phase === 'setup' ? (
            <>
              <Button variant="ghost" onClick={() => navigate('setup')}>
                Back to setup
              </Button>
              <Button
                variant="primary"
                size="lg"
                icon="gift"
                aria-disabled={ok ? undefined : true}
                aria-describedby={reason ? reasonId : undefined}
                onClick={start}
              >
                Let's go
              </Button>
            </>
          ) : (
            <Button variant="primary" size="lg" onClick={() => navigate(state.phase === 'done' ? 'recap' : 'play')}>
              Back to the game
            </Button>
          )}
        </div>
        {reason && state.phase === 'setup' ? (
          <p id={reasonId} className={styles.reason}>
            {reason}
          </p>
        ) : null}
      </div>
    </div>
  );
}
