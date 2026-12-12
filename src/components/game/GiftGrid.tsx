import { useMemo } from 'react';
import { hottestGiftId, isFrozen, openedGifts, playerName, stealOptions, wrappedGifts } from '../../engine/selectors';
import { COPY } from '../../lib/copy';
import { GiftCard } from '../common/GiftCard';
import { WrappedPile } from '../common/WrappedPile';
import type { GiftGridProps } from '../contracts';
import styles from './GiftGrid.module.css';

/**
 * "By gift" board (§5.5): opened gifts as GiftCards in opening order, then the wrapped pile
 * ("{k} under the tree"). The hot gift gets the "In demand" tag; unnamed gifts a "Name it" badge.
 * Wrapping descriptions show only with `showWrappedDescriptions` (never on TV).
 */
export function GiftGrid({ state, size = 'md', showWrappedDescriptions, onGiftClick, dimIneligible = false }: GiftGridProps) {
  const opened = useMemo(() => openedGifts(state), [state]);
  const wrapped = useMemo(() => wrappedGifts(state), [state]);
  const hot = useMemo(() => hottestGiftId(state), [state]);
  const legal = useMemo(() => {
    if (!dimIneligible || (state.phase !== 'playing' && state.phase !== 'final')) return null;
    return new Set(stealOptions(state).filter((o) => o.legal).map((o) => o.giftId));
  }, [state, dimIneligible]);
  const handleClick = size !== 'tv' ? onGiftClick : undefined;
  const limit = state.rules.stealLimit;

  return (
    <div className={styles.grid} data-size={size} data-board="grid">
      {opened.length > 0 ? (
        <ul className={styles.cards} role="list" aria-label="Opened gifts">
          {opened.map((g) => {
            const unnamed = g.label === '' && !g.wentHome && size !== 'tv';
            return (
              <li key={g.id} className={styles.cell}>
                <GiftCard
                  gift={g}
                  holderName={playerName(state, g.holderId)}
                  limit={limit}
                  frozen={isFrozen(state, g.id)}
                  hot={g.id === hot}
                  size={size}
                  dimmed={legal !== null && !legal.has(g.id)}
                  {...(unnamed ? { badge: COPY.nameIt } : {})}
                  {...(handleClick ? { onClick: () => handleClick(g.id) } : {})}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.empty}>No gifts opened yet.</p>
      )}
      <div className={styles.pile}>
        <WrappedPile
          count={wrapped.length}
          showDescriptions={showWrappedDescriptions && size !== 'tv'}
          {...(showWrappedDescriptions && size !== 'tv' && wrapped.length > 0 ? { gifts: wrapped } : {})}
        />
      </div>
    </div>
  );
}
