import { giftDisplayName } from '../../engine/selectors';
import type { GiftCardProps } from '../contracts';
import { FrozenBadge } from './FrozenBadge';
import { Icon } from './Icon';
import { StealMeter } from './StealMeter';
import { WaxSeal } from './WaxSeal';
import { WrappedTile } from './WrappedTile';
import styles from './GiftCard.module.css';

/**
 * A gift on the board (§6.2). Opened: paper card with a 3px ribbon top edge, emoji (or a line gift),
 * the name in Fraunces, the holder and a StealMeter. Frozen: frost background, frost-line border,
 * the "Frozen" pill and a wax seal on the top-right corner. Wrapped gifts render as a WrappedTile.
 *
 * Renders a <button> iff onClick is set. Always carries data-flip-id={gift.id} for useFlip.
 * `dimmed` fades the paper and decoration to .55 while the text keeps full contrast (TV ineligible).
 */
export function GiftCard({ gift, holderName, limit, frozen, hot = false, size = 'md', dimmed = false, caption, badge, onClick }: GiftCardProps) {
  if (gift.status === 'wrapped') {
    return <WrappedTile gift={gift} size={size} onClick={onClick} {...(caption ? { caption } : {})} />;
  }

  const name = giftDisplayName(gift);
  const content = (
    <>
      <span className={styles.paper} aria-hidden="true" />
      {frozen ? (
        <span className={styles.seal}>
          <WaxSeal />
        </span>
      ) : null}
      <span className={styles.top}>
        <span className={styles.art} aria-hidden="true">
          {gift.emoji ? <span className={styles.emoji}>{gift.emoji}</span> : <Icon name="gift-open" size={size === 'tv' ? 32 : 26} />}
        </span>
        <span className={styles.tags}>
          {frozen ? <FrozenBadge size={size} /> : null}
          {hot && !frozen ? (
            <span className={styles.hot}>
              <span className={styles.ember} aria-hidden="true">
                <Icon name="ember" size={14} />
              </span>
              In demand
            </span>
          ) : null}
          {badge ? <span className={styles.badge}>{badge}</span> : null}
        </span>
      </span>
      <span className={`${styles.name} gift-name clamp-2`}>{name}</span>
      {holderName ? (
        <span className={styles.holder}>
          <span className="visually-hidden">Held by </span>
          <span className="truncate">{holderName}</span>
        </span>
      ) : null}
      {gift.wentHome ? <span className={styles.caption}>Went home</span> : null}
      <span className={styles.meter}>
        <StealMeter count={gift.stealCount} limit={limit} frozen={frozen} />
      </span>
      {caption ? <span className={styles.caption}>{caption}</span> : null}
    </>
  );

  const shared = {
    className: styles.card,
    'data-flip-id': gift.id,
    'data-size': size,
    'data-frozen': frozen || undefined,
    'data-hot': (hot && !frozen) || undefined,
    'data-dimmed': dimmed || undefined,
    'data-went-home': gift.wentHome || undefined,
  };

  if (onClick) {
    return (
      <button type="button" {...shared} onClick={onClick}>
        {content}
      </button>
    );
  }
  return <div {...shared}>{content}</div>;
}
