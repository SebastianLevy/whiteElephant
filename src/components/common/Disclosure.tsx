import type { DisclosureProps } from '../contracts';
import { Icon } from './Icon';
import styles from './Disclosure.module.css';

/**
 * Collapsible section on native <details>/<summary>: keyboard and screen-reader support come free,
 * and the open state survives re-renders. The summary row is at least 48px tall.
 */
export function Disclosure({ summary, defaultOpen = false, children }: DisclosureProps) {
  return (
    <details className={styles.disclosure} open={defaultOpen}>
      <summary className={styles.summary}>
        <span className={styles.summaryText}>{summary}</span>
        <span className={styles.chevron}>
          <Icon name="chevron" size={20} />
        </span>
      </summary>
      <div className={styles.content}>{children}</div>
    </details>
  );
}
