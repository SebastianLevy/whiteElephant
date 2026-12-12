import type { IconButtonProps } from '../contracts';
import { Icon } from './Icon';
import styles from './IconButton.module.css';

/** A 48px round icon-only button. `label` is its accessible name and tooltip. */
export function IconButton({ icon, label, className, type = 'button', title, ref, ...rest }: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      className={[styles.iconButton, className].filter(Boolean).join(' ')}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}
