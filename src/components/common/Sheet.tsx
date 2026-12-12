import { useId } from 'react';
import type { SheetProps } from '../contracts';
import { IconButton } from './IconButton';
import { useModalDialog } from './useModalDialog';
import styles from './Sheet.module.css';

/**
 * Modal sheet on a native <dialog> (§5.9, §6.4). Bottom sheet on phones; from 900px it becomes a
 * centered dialog (max-width 32.5rem), or a right-hand drawer with side="right".
 * Focus is trapped, Esc closes it, and focus returns to the opener. Renders nothing while closed.
 *
 * Initial focus goes to the dialog (its title is read first). To focus a field instead, mark it
 * `data-autofocus` — React's `autoFocus` runs before showModal() and is lost.
 */
export function Sheet(props: SheetProps) {
  if (!props.open) return null;
  return <SheetDialog {...props} />;
}

function SheetDialog({ onClose, title, side = 'bottom', children }: SheetProps) {
  const titleId = useId();
  const { dialogRef, dialogProps } = useModalDialog({ onClose });
  return (
    <dialog ref={dialogRef} className={styles.dialog} data-side={side} aria-labelledby={titleId} {...dialogProps}>
      <div className={styles.panel}>
        <span className={styles.grabber} aria-hidden="true" />
        <header className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <IconButton icon="x" label="Close" onClick={onClose} className={styles.close} />
        </header>
        <div className={styles.body}>{children}</div>
      </div>
    </dialog>
  );
}
