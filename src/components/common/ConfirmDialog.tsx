import { useId, useRef } from 'react';
import type { ConfirmDialogProps } from '../contracts';
import { Button } from './Button';
import { useModalDialog } from './useModalDialog';
import styles from './ConfirmDialog.module.css';

/**
 * Confirmation (alertdialog). Used only for Rewind, New game, Import / Restore and Remove / Leave
 * during play (§1). Focus starts on Cancel; Esc and the backdrop cancel. `extra` renders between
 * the body and the buttons (e.g. "Download backup first").
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) return null;
  return <ConfirmDialogInner {...props} />;
}

function ConfirmDialogInner({ title, body, confirmLabel, danger, onConfirm, onCancel, extra }: ConfirmDialogProps) {
  const titleId = useId();
  const bodyId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { dialogRef, dialogProps } = useModalDialog({ onClose: onCancel, initialFocus: cancelRef });
  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={body != null ? bodyId : undefined}
      {...dialogProps}
    >
      <div className={styles.panel}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {body != null ? (
          <div id={bodyId} className={styles.body}>
            {body}
          </div>
        ) : null}
        {extra != null ? <div className={styles.extra}>{extra}</div> : null}
        <div className={styles.actions}>
          <Button ref={cancelRef} variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
