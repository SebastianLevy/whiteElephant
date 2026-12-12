import { useEffect, useState } from 'react';
import { playChime } from '../../lib/sound';
import { Icon } from '../common/Icon';
import type { Size } from '../contracts';
import styles from './DecisionTimer.module.css';

export interface DecisionTimerProps {
  /** Countdown length (prefs.decisionTimerSec). */
  seconds: number;
  /**
   * Restarts the countdown whenever it changes. §5.5: derive it from (actorId, moves.length, cursor),
   * e.g. `${actorId}:${moves.length}:${doc.cursor}`. The TV computes the same key for its own timer.
   */
  resetKey: string;
  size?: Size;
  /** Chime once at zero (pass prefs.sound). */
  sound?: boolean;
  /** Tap to pause. False renders plain text (the TV has no buttons). */
  interactive?: boolean;
}

function format(total: number): string {
  const s = Math.max(0, total);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Display-only decision timer (§5.5, P2): "0:42" in tabular figures, tap to pause; at zero it shows
 * "Time's up!" in banner gold with the clock icon (and a chime when sound is on). It never acts.
 */
export function DecisionTimer({ seconds, resetKey, size = 'md', sound = false, interactive = true }: DecisionTimerProps) {
  const fullKey = `${resetKey}|${seconds}`;
  const [key, setKey] = useState(fullKey);
  const [remaining, setRemaining] = useState(seconds);
  const [paused, setPaused] = useState(false);
  if (key !== fullKey) {
    setKey(fullKey);
    setRemaining(seconds);
    setPaused(false);
  }

  useEffect(() => {
    if (paused || remaining <= 0) return;
    const t = window.setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => window.clearTimeout(t);
  }, [paused, remaining]);

  const done = remaining <= 0;
  useEffect(() => {
    if (done && sound) playChime();
  }, [done, sound, key]);

  const body = done ? (
    <>
      <Icon name="clock" size={size === 'tv' ? 24 : 20} />
      <span>Time's up!</span>
    </>
  ) : (
    <>
      <Icon name="clock" size={size === 'tv' ? 24 : 20} />
      <span className="tnum">{format(remaining)}</span>
      {paused ? <span className={styles.paused}>Paused</span> : null}
    </>
  );

  const shared = {
    className: styles.timer,
    'data-size': size,
    'data-done': done || undefined,
    'data-paused': paused || undefined,
  };

  if (!interactive) {
    return (
      <span {...shared} role="timer" aria-label={done ? "Time's up" : `${format(remaining)} left`}>
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      {...shared}
      aria-pressed={paused}
      aria-label={done ? "Time's up. Restart the timer" : `Decision timer, ${format(remaining)} left. ${paused ? 'Resume' : 'Pause'}`}
      onClick={() => {
        if (done) {
          setRemaining(seconds);
          setPaused(false);
        } else {
          setPaused((p) => !p);
        }
      }}
    >
      {body}
    </button>
  );
}
