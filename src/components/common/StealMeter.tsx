import { stealAriaLabel, stealCaption } from '../../lib/copy';
import type { StealMeterProps } from '../contracts';
import styles from './StealMeter.module.css';

const MAX_NOTCHES = 5;

/**
 * Steal notches (§6.2, §5.9). Up to 5 notches are drawn: one per allowed steal when the limit is ≤ 5,
 * otherwise one per steal so far; past 5 it switches to "×N". Filled notches are ink; the most recent
 * steal is berry when only one steal is left before freezing; empty notches are outlined.
 * The notches are role="img" with a full sentence label; the visible caption repeats it in short form.
 * Compact meters drop the caption, except "1 left" when one more steal freezes the gift, so that
 * state is never shown by colour alone (§5.9).
 */
export function StealMeter({ count, limit, frozen, compact = false }: StealMeterProps) {
  const label = stealAriaLabel(count, limit, frozen);
  const bounded = limit !== null && limit <= MAX_NOTCHES;
  const slots = bounded ? limit : count;
  const filled = Math.min(count, slots);
  const oneLeft = limit !== null && !frozen && count > 0 && count === limit - 1;

  return (
    <span className={styles.meter} data-compact={compact || undefined} data-frozen={frozen || undefined}>
      <span className={styles.notches} role="img" aria-label={label}>
        {slots > MAX_NOTCHES ? (
          <span className={`${styles.times} tnum`} aria-hidden="true">
            ×{count}
          </span>
        ) : slots === 0 ? (
          <span className={styles.notch} data-state="empty" aria-hidden="true" />
        ) : (
          Array.from({ length: slots }, (_, i) => {
            const state = i < filled ? (oneLeft && i === filled - 1 ? 'last' : 'filled') : 'empty';
            return <span key={i} className={styles.notch} data-state={state} data-notch={i + 1} aria-hidden="true" />;
          })
        )}
      </span>
      {compact ? (
        oneLeft ? (
          <span className={`${styles.caption} ${styles.oneLeft} tnum`} aria-hidden="true" data-one-left="">
            1 left
          </span>
        ) : null
      ) : (
        <span className={`${styles.caption} tnum`} aria-hidden="true">
          {stealCaption(count, limit)}
        </span>
      )}
    </span>
  );
}
