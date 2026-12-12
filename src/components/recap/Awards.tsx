import { useId, useMemo } from 'react';
import { computeAwards } from '../../engine/stats';
import type { AwardId, GameState } from '../../engine/types';
import type { IconName, Size } from '../contracts';
import { Icon } from '../common/Icon';
import styles from './Awards.module.css';

export interface AwardsProps {
  state: GameState;
  size?: Size;
}

const AWARD_ICONS: Record<AwardId, IconName> = {
  mostCoveted: 'ember',
  stickyFingers: 'steal',
  chainReaction: 'shuffle',
  frostmaker: 'lock',
  hotPotato: 'gift-open',
  steadfast: 'shield',
};

/** Awards (§5.7, P1): `computeAwards` in its fixed order. Renders nothing when no award qualifies. */
export function Awards({ state, size = 'md' }: AwardsProps) {
  const headingId = useId();
  const awards = useMemo(() => computeAwards(state), [state]);
  if (awards.length === 0) return null;

  return (
    <section className={styles.section} data-size={size} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading}>
        Awards
      </h2>
      <ul role="list" className={styles.list}>
        {awards.map((a) => (
          <li key={a.id} className={styles.award} data-award={a.id}>
            <span className={styles.badge} aria-hidden="true">
              <Icon name={AWARD_ICONS[a.id]} size={size === 'tv' ? 28 : 22} />
            </span>
            <div className={styles.text}>
              <h3 className={styles.title}>{a.title}</h3>
              <p className={styles.winners}>{a.winners.join(', ')}</p>
              <p className={styles.detail}>{a.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
