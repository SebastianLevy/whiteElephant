import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import type { StepperProps } from '../contracts';
import { Icon } from './Icon';
import styles from './Stepper.module.css';

/** IconName has no minus; drawn here in the same hand as Icon's plus. */
function MinusIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      style={{ width: '1.25rem', height: '1.25rem' }}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 12h14" />
    </svg>
  );
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/**
 * Integer stepper: [−] value [+], with an optional "unlimited" checkbox (value null) labelled by
 * `unlimitedLabel`, e.g. "Never". The value is an ARIA spinbutton (arrow keys, PageUp/PageDown,
 * Home/End); the − and + buttons are for touch and pointer. Turning "unlimited" off restores the
 * last number.
 */
export function Stepper({ label, value, min, max, unlimitedLabel, onChange, disabled = false }: StepperProps) {
  const labelId = useId();
  // The number to come back to when "unlimited" is switched off.
  const lastNumber = useRef<number>(clamp(value ?? min, min, max));
  useEffect(() => {
    if (value !== null) lastNumber.current = clamp(value, min, max);
  }, [value, min, max]);

  const unlimited = value === null;
  const canUnlimit = unlimitedLabel !== undefined;
  const shown = unlimited ? (unlimitedLabel ?? '') : String(value);

  const set = (next: number | null) => {
    if (disabled) return;
    if (next === null) {
      if (canUnlimit && !unlimited) onChange(null);
      return;
    }
    const n = clamp(Math.round(next), min, max);
    if (n !== value) onChange(n);
  };
  // From "unlimited", either button returns to the last number.
  const step = (delta: number) => set(unlimited ? lastNumber.current : (value ?? min) + delta);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const current = unlimited ? lastNumber.current : (value ?? min);
    let next: number | undefined;
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        next = unlimited ? current : current + 1;
        break;
      case 'ArrowDown':
      case 'ArrowLeft':
        next = unlimited ? current : current - 1;
        break;
      case 'PageUp':
        next = current + 5;
        break;
      case 'PageDown':
        next = current - 5;
        break;
      case 'Home':
        next = min;
        break;
      case 'End':
        next = max;
        break;
      default:
        return;
    }
    e.preventDefault();
    set(next);
  };

  const atMin = !unlimited && value !== null && value <= min;
  const atMax = !unlimited && value !== null && value >= max;

  return (
    <div className={styles.stepper} role="group" aria-labelledby={labelId} data-disabled={disabled || undefined}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      <div className={styles.controls}>
        <div className={styles.dial} data-unlimited={unlimited || undefined}>
          <button
            type="button"
            className={styles.stepButton}
            aria-label={`Decrease: ${label}`}
            tabIndex={-1}
            disabled={disabled || atMin}
            onClick={() => step(-1)}
          >
            <MinusIcon />
          </button>
          <div
            className={`${styles.value} tnum`}
            role="spinbutton"
            tabIndex={disabled ? -1 : 0}
            aria-labelledby={labelId}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={unlimited ? undefined : (value ?? undefined)}
            aria-valuetext={shown}
            aria-disabled={disabled || undefined}
            onKeyDown={disabled ? undefined : onKeyDown}
          >
            {shown}
          </div>
          <button
            type="button"
            className={styles.stepButton}
            aria-label={`Increase: ${label}`}
            tabIndex={-1}
            disabled={disabled || atMax}
            onClick={() => step(1)}
          >
            <Icon name="plus" size={20} />
          </button>
        </div>
        {canUnlimit ? (
          <label className={styles.unlimited} data-checked={unlimited || undefined}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={unlimited}
              disabled={disabled}
              onChange={(e) => (e.target.checked ? set(null) : onChange(lastNumber.current))}
            />
            <span className={styles.box} aria-hidden="true">
              <Icon name="check" size={16} />
            </span>
            <span>{unlimitedLabel}</span>
          </label>
        ) : null}
      </div>
    </div>
  );
}
