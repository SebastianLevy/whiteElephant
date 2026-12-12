import type { EmptyStateProps } from '../contracts';
import { Icon } from './Icon';
import styles from './EmptyState.module.css';

/** Quiet placeholder for an empty list: a line gift, a title and optional guidance or actions. */
export function EmptyState({ title, children }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <span className={styles.art} aria-hidden="true">
        <Icon name="gift" size={32} />
      </span>
      <p className={styles.title}>{title}</p>
      {children != null ? <div className={styles.body}>{children}</div> : null}
    </div>
  );
}
