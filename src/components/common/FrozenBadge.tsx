import type { FrozenBadgeProps } from '../contracts';
import { Icon } from './Icon';
import styles from './FrozenBadge.module.css';

/** The "Frozen" text pill (on TV, "FROZEN") in --frost-ink on --frost (§6.2). */
export function FrozenBadge({ size = 'md' }: FrozenBadgeProps) {
  return (
    <span className={styles.badge} data-size={size}>
      <Icon name="snowflake" size={size === 'tv' ? 18 : 14} />
      <span>{size === 'tv' ? 'FROZEN' : 'Frozen'}</span>
    </span>
  );
}
