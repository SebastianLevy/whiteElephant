import type { WrappedPileProps } from '../contracts';
import { WrappedTile } from './WrappedTile';
import styles from './WrappedPile.module.css';

function PileArt() {
  return (
    <svg className={styles.art} viewBox="0 0 96 64" aria-hidden="true" focusable="false">
      {/* back left */}
      <rect className={styles.boxAlt} x="6" y="26" width="34" height="34" rx="3" />
      <rect className={styles.ribbon} x="20.5" y="26" width="5" height="34" />
      {/* back right */}
      <rect className={styles.box} x="56" y="22" width="34" height="38" rx="3" />
      <rect className={styles.ribbon} x="56" y="37" width="34" height="5" />
      {/* front centre */}
      <rect className={styles.box} x="28" y="30" width="40" height="30" rx="3" />
      <rect className={styles.ribbon} x="45.5" y="30" width="5" height="30" />
      <rect className={styles.ribbon} x="28" y="41" width="40" height="5" />
      <path className={styles.bow} d="M48 30c-4-7-12-8.5-12-4.5S43 31 48 30Zm0 0c4-7 12-8.5 12-4.5S53 31 48 30Z" />
      <path className={styles.floor} d="M2 60.5h92" />
    </svg>
  );
}

/**
 * The wrapped gifts still in the pool. With only `count` it is a small illustrated pile captioned
 * "{k} under the tree". With `gifts` it lays them out as wrapped tiles; with `onPick` each tile is a
 * button (the WrappedPicker), and `selectedId` marks the chosen one. Descriptions show only when
 * `showDescriptions` (never on TV).
 */
export function WrappedPile({ count, gifts, showDescriptions, onPick, selectedId }: WrappedPileProps) {
  const line = count === 0 ? 'Nothing left under the tree' : `${count} under the tree`;

  if (!gifts || gifts.length === 0) {
    return (
      <div className={styles.pile} data-empty={count === 0 || undefined}>
        <PileArt />
        <p className={`${styles.count} tnum`}>{line}</p>
      </div>
    );
  }

  return (
    <div className={styles.picker}>
      <p className={`${styles.heading} tnum`}>{line}</p>
      <ul className={styles.grid} role="list">
        {gifts.map((g) => (
          <li key={g.id} className={styles.cell}>
            <WrappedTile
              gift={g}
              description={showDescriptions ? g.wrapping : ''}
              {...(onPick ? { onClick: () => onPick(g.id) } : {})}
              {...(selectedId !== undefined ? { selected: g.id === selectedId } : {})}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
