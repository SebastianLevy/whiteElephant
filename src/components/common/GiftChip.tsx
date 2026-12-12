import { giftDisplayName } from '../../engine/selectors';
import type { GiftChipProps } from '../contracts';
import { Icon } from './Icon';
import { StealMeter } from './StealMeter';
import styles from './GiftChip.module.css';

/**
 * A gift in a player row (§5.5 PlayerBoard): ribbon-edged pill with emoji or icon, the gift name,
 * a compact StealMeter, and the frozen treatment (frost, lock, "Frozen"). `compact` drops the meter.
 * Renders a <button> iff onClick is set (then ≥ 48px tall). Carries data-flip-id={gift.id} for FLIP.
 */
export function GiftChip({ gift, limit, frozen, compact = false, badge, onClick }: GiftChipProps) {
  const wrapped = gift.status === 'wrapped';
  const name = giftDisplayName(gift);
  const content = (
    <>
      <span className={styles.art} aria-hidden="true">
        {frozen ? (
          <Icon name="lock" size={18} />
        ) : gift.emoji && !wrapped ? (
          <span className={styles.emoji}>{gift.emoji}</span>
        ) : (
          <Icon name={wrapped ? 'gift' : 'gift-open'} size={18} />
        )}
      </span>
      <span className={`${styles.name} gift-name truncate`}>{name}</span>
      {frozen ? <span className={styles.frozen}>Frozen</span> : null}
      {!compact && !wrapped ? (
        <span className={styles.meter}>
          <StealMeter count={gift.stealCount} limit={limit} frozen={frozen} compact />
        </span>
      ) : null}
      {badge ? <span className={styles.badge}>{badge}</span> : null}
    </>
  );

  const shared = {
    className: styles.chip,
    'data-flip-id': gift.id,
    'data-frozen': frozen || undefined,
    'data-compact': compact || undefined,
    'data-wrapped': wrapped || undefined,
    'data-went-home': gift.wentHome || undefined,
    title: name,
  };

  if (onClick) {
    return (
      <button type="button" {...shared} onClick={onClick}>
        {content}
      </button>
    );
  }
  return <span {...shared}>{content}</span>;
}
