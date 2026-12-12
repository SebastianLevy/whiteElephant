import { useId } from 'react';
import type { ToggleProps } from '../contracts';
import styles from './Toggle.module.css';

/** On/off switch: a native checkbox with role="switch"; the whole row is the 48px target. */
export function Toggle({ label, checked, onChange, description, disabled = false }: ToggleProps) {
  const labelId = useId();
  const descId = useId();
  return (
    <label className={styles.toggle} data-disabled={disabled || undefined}>
      <span className={styles.text}>
        <span id={labelId} className={styles.label}>
          {label}
        </span>
        {description ? (
          <span id={descId} className={styles.description}>
            {description}
          </span>
        ) : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        className={styles.input}
        checked={checked}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={styles.track} aria-hidden="true">
        <span className={styles.thumb} />
      </span>
    </label>
  );
}
