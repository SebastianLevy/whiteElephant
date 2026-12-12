import { useId } from 'react';
import type { SegmentedProps } from '../contracts';
import styles from './Segmented.module.css';

/**
 * Segmented control built on native radio buttons (arrow keys move the choice).
 * `label` names the group for assistive tech; it isn't drawn, so place a visible heading nearby
 * when the context doesn't already make the choice clear.
 */
export function Segmented<T extends string>({ label, options, value, onChange, disabled = false }: SegmentedProps<T>) {
  const name = useId();
  return (
    <div className={styles.group} role="radiogroup" aria-label={label} aria-disabled={disabled || undefined}>
      {options.map((opt) => {
        const isDisabled = disabled || opt.disabled === true;
        const checked = opt.value === value;
        return (
          <label key={opt.value} className={styles.option} data-checked={checked || undefined} data-disabled={isDisabled || undefined}>
            <input
              className={styles.input}
              type="radio"
              name={name}
              value={opt.value}
              checked={checked}
              disabled={isDisabled}
              onChange={() => onChange(opt.value)}
            />
            <span className={styles.text}>{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}
