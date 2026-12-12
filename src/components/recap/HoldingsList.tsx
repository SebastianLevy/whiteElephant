import { useId, useMemo, useState } from 'react';
import { giftDisplayName, holdings, isFrozen, leftoverGifts, playerName } from '../../engine/selectors';
import type { GameState, Gift } from '../../engine/types';
import { COPY, stealAriaLabel } from '../../lib/copy';
import { Avatar } from '../common/Avatar';
import { FrozenBadge } from '../common/FrozenBadge';
import { Icon } from '../common/Icon';
import { Toggle } from '../common/Toggle';
import styles from './HoldingsList.module.css';

export interface HoldingsListProps {
  state: GameState;
}

/**
 * "Who went home with what" (§5.7): one row per player from `holdings`, then the leftover wrapped
 * gifts ("Still under the tree"). The "Who brought it?" toggle appears only when at least one gift
 * has a known bringer, and then tags only those gifts.
 */
export function HoldingsList({ state }: HoldingsListProps) {
  const headingId = useId();
  const rows = useMemo(() => holdings(state), [state]);
  const leftovers = useMemo(() => leftoverGifts(state), [state]);
  const anyKnownBringer = useMemo(() => Object.values(state.gifts).some((g) => g.bringerId !== null), [state]);
  const [showBringers, setShowBringers] = useState(false);
  const tagBringers = anyKnownBringer && showBringers;

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          Who went home with what
        </h2>
        {anyKnownBringer ? (
          <div className={styles.toggle}>
            <Toggle label="Who brought it?" checked={showBringers} onChange={setShowBringers} />
          </div>
        ) : null}
      </div>

      <ul role="list" className={styles.list}>
        {rows.map((row) => (
          <li key={row.player.id} className={styles.row} data-status={row.status}>
            <Avatar name={row.player.name} />
            <div className={styles.body}>
              <p className={styles.who}>
                <span className={styles.name}>{row.player.name}</span>
                {row.status === 'left' ? <span className={styles.leftNote}>{COPY.wentHomeEarly}</span> : null}
              </p>
              {row.gift ? (
                <GiftLine state={state} gift={row.gift} showBringer={tagBringers} />
              ) : (
                <p className={styles.nothing}>Nothing yet</p>
              )}
            </div>
          </li>
        ))}
      </ul>

      {leftovers.length > 0 ? <Leftovers gifts={leftovers} /> : null}
    </section>
  );
}

function GiftLine({ state, gift, showBringer }: { state: GameState; gift: Gift; showBringer: boolean }) {
  const frozen = isFrozen(state, gift.id);
  const bringer = showBringer && gift.bringerId !== null ? playerName(state, gift.bringerId) : '';
  return (
    <p className={styles.gift}>
      <span className={styles.art} aria-hidden="true">
        {gift.emoji ? <span className={styles.emoji}>{gift.emoji}</span> : <Icon name="gift-open" size={20} />}
      </span>
      <span className={`${styles.giftName} gift-name`}>{giftDisplayName(gift)}</span>
      {gift.stealCount > 0 ? (
        <span className={`${styles.stolen} tnum`}>
          <span aria-hidden="true">stolen {gift.stealCount}×</span>
          <span className="visually-hidden">{`, ${stealAriaLabel(gift.stealCount, state.rules.stealLimit)}`}</span>
        </span>
      ) : null}
      {frozen ? <FrozenBadge /> : null}
      {bringer ? <span className={styles.tag}>From: {bringer}</span> : null}
    </p>
  );
}

function Leftovers({ gifts }: { gifts: Gift[] }) {
  const headingId = useId();
  return (
    <section className={styles.leftovers} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.subheading}>
        Still under the tree
      </h3>
      <ul role="list" className={styles.leftoverList}>
        {gifts.map((g) => (
          <li key={g.id} className={styles.leftover}>
            <span className={styles.wrappedArt} aria-hidden="true">
              <Icon name="gift" size={20} />
            </span>
            <span>
              {giftDisplayName(g)}
              {g.wrapping ? <span className={styles.wrapping}> ({g.wrapping})</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
