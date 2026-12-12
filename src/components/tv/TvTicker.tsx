import { useMemo } from 'react';
import { narrateMove } from '../../engine/narrate';
import type { GameState } from '../../engine/types';
import styles from './TvTicker.module.css';

export interface TvTickerProps {
  state: GameState;
  /** How many recent moves to show (default 3). */
  count?: number;
}

/**
 * TV ticker (§5.6): the last few `narrateMove` lines, newest first. A new line rises in while the
 * older ones fade back to smaller, muted ink. Not a live region: the TV is for the room, not a screen reader.
 */
export function TvTicker({ state, count = 3 }: TvTickerProps) {
  const lines = useMemo(
    () =>
      state.moves
        .slice(-count)
        .reverse()
        .map((m) => ({ seq: m.seq, text: narrateMove(state, m) })),
    [state, count],
  );

  if (lines.length === 0) return <div className={styles.ticker} aria-hidden="true" />;

  return (
    <ol role="list" className={styles.ticker} aria-label="Latest moves">
      {lines.map((line, i) => (
        // Every line carries the rise-in class from birth, so only a newly arrived line animates
        // (adding the class to an existing line, e.g. after an undo, would replay it).
        <li key={line.seq} className={`${styles.line} anim-rise-in`} data-age={i}>
          {line.text}
        </li>
      ))}
    </ol>
  );
}
