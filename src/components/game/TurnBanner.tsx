import { useId } from 'react';
import type { TurnBannerProps } from '../contracts';
import styles from './TurnBanner.module.css';

/** The 16px bow that sits on the ribbon edge. */
function Bow() {
  return (
    <svg className={styles.bow} viewBox="0 0 32 20" aria-hidden="true" focusable="false">
      <path className={styles.bowTail} d="M14.5 11 10 19l2.6-.7 1.4 1.4 2.4-8.2Z" />
      <path className={styles.bowTail} d="M17.5 11 22 19l-2.6-.7-1.4 1.4-2.4-8.2Z" />
      <path className={styles.bowLoop} d="M16 10C12 3.5 3.5 1.5 3 6s8 6.5 13 4Z" />
      <path className={styles.bowLoop} d="M16 10c4-6.5 12.5-8.5 13-4s-8 6.5-13 4Z" />
      <rect className={styles.bowKnot} x="13.6" y="7.6" width="4.8" height="4.8" rx="1.4" />
    </svg>
  );
}

/**
 * Who acts and what they can do (§5.5). Content comes straight from `bannerCopy(state)`:
 * overline (the drama: "Swiped! Ben took Socks."), the name line (never covered), hint and meta.
 * Dark pine surface with a ribbon bottom edge and bow. Deliberately not a live region: the single
 * LiveRegion announces moves.
 *
 * `animateKey`: a new value replays the overline slide-in (a forward steal or freeze).
 */
export function TurnBanner({ copy, size = 'md', right, animateKey = null }: TurnBannerProps) {
  const nameId = useId();
  const animate = animateKey !== null;
  return (
    <section
      className={styles.banner}
      data-surface="dark"
      data-tone={copy.tone}
      data-size={size}
      aria-labelledby={nameId}
      data-testid="turn-banner"
    >
      <div className={styles.inner}>
        <div className={styles.text}>
          <p
            key={animate ? `fx-${animateKey}` : 'static'}
            className={[styles.overline, animate ? 'anim-banner-slide' : ''].filter(Boolean).join(' ')}
            data-empty={copy.overline === '' || undefined}
          >
            {copy.overline}
          </p>
          <h2 id={nameId} className={`${styles.name} clamp-2`} data-long={copy.long || undefined}>
            {copy.name}
          </h2>
          {copy.hint ? <p className={styles.hint}>{copy.hint}</p> : null}
          {copy.meta ? <p className={`${styles.meta} tnum`}>{copy.meta}</p> : null}
        </div>
        {right ? <div className={styles.right}>{right}</div> : null}
      </div>
      <span className={styles.ribbon} aria-hidden="true">
        <Bow />
      </span>
    </section>
  );
}
