import type { ButtonProps } from '../contracts';
import { Icon } from './Icon';
import styles from './Button.module.css';

/**
 * The app's button. Always 48px tall or more; `type="button"` unless told otherwise.
 *
 * Disabled-with-reason (§5.9): pass `aria-disabled` + `aria-describedby` instead of `disabled`. The
 * button then looks disabled but stays focusable and still fires onClick, so the caller can explain why.
 */
export function Button({ variant, size = 'md', icon, className, children, type = 'button', ref, ...rest }: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={[styles.button, className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-size={size}
      {...rest}
    >
      {icon ? <Icon name={icon} size={size === 'lg' ? 24 : 20} /> : null}
      {children != null && children !== false ? <span className={styles.label}>{children}</span> : null}
    </button>
  );
}
