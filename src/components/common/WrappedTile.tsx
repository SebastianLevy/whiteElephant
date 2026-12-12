import type { Gift } from '../../engine/types';
import type { Size } from '../contracts';
import { Icon } from './Icon';
import { wrapPattern } from './wrapping';
import styles from './WrappedTile.module.css';

export interface WrappedTileProps {
  gift: Gift;
  /** Wrapping description to print on the label plate ('' = none). Never passed on TV. */
  description?: string;
  size?: Size;
  /** Renders a <button> when set. */
  onClick?: () => void;
  /** Picker selection; exposed as aria-pressed when the tile is a button. */
  selected?: boolean;
  /** Extra line on the label plate (e.g. "Ann brought this one"). */
  caption?: string;
}

/**
 * A still-wrapped gift: kraft paper with its pattern (≤ 8% ink), two ribbon bands, an SVG bow
 * (dropped below 7.5rem wide) and a solid label plate with "Gift #n" (§6.2).
 */
export function WrappedTile({ gift, description = '', size = 'md', onClick, selected, caption }: WrappedTileProps) {
  const body = (
    <>
      <span className={styles.paper} data-pattern={wrapPattern(gift.id)} aria-hidden="true" />
      <span className={styles.bandV} aria-hidden="true" />
      <span className={styles.bandH} aria-hidden="true" />
      <svg className={styles.bow} viewBox="0 0 48 28" aria-hidden="true" focusable="false">
        <path className={styles.tail} d="M22 15 15 27l4-1 2 2 4-12Z" />
        <path className={styles.tail} d="M26 15l7 12-4-1-2 2-4-12Z" />
        <path className={styles.loop} d="M24 14C18 4 6 1 5 7.5S16 17 24 14Z" />
        <path className={styles.loop} d="M24 14c6-10 18-13 19-6.5S32 17 24 14Z" />
        <path className={styles.fold} d="M24 14C19 8 11 5.5 9.5 8M24 14c5-6 13-8.5 14.5-6" />
        <rect className={styles.knot} x="20.5" y="10.5" width="7" height="7" rx="2" />
      </svg>
      <span className={styles.plate}>
        <span className={`${styles.number} gift-name`}>Gift #{gift.number}</span>
        {description ? <span className={styles.description}>{description}</span> : null}
        {caption ? <span className={styles.caption}>{caption}</span> : null}
      </span>
      {selected ? (
        <span className={styles.selectedMark} aria-hidden="true">
          <Icon name="check" size={18} />
        </span>
      ) : null}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={styles.tile}
        data-size={size}
        data-flip-id={gift.id}
        data-selected={selected || undefined}
        aria-pressed={selected === undefined ? undefined : selected}
        onClick={onClick}
      >
        {body}
      </button>
    );
  }
  return (
    <div className={styles.tile} data-size={size} data-flip-id={gift.id} data-selected={selected || undefined}>
      {body}
    </div>
  );
}
