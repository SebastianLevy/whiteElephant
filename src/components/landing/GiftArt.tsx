import styles from './GiftArt.module.css';

/**
 * The landing's line-drawn gift: box, lid, a ribbon band and two bow loops, drawn in the Icon hand
 * (round caps and joins) at illustration size. Decorative.
 */
export function GiftArt({ className }: { className?: string }) {
  return (
    <svg
      className={[styles.art, className].filter(Boolean).join(' ')}
      viewBox="0 0 120 112"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* Ribbon band first, so the box lines draw over it. */}
      <rect className={styles.band} x="54" y="44" width="12" height="62" rx="1.5" />
      <path className={styles.line} d="M22 60h76v42a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4z" />
      <path className={styles.line} d="M16 47a3 3 0 0 1 3-3h82a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H19a3 3 0 0 1-3-3z" />
      <path className={styles.ribbon} d="M60 44c-5-11-17-20-25-15-6 4-2 13 7 15 6 1.5 12 1 18 0z" />
      <path className={styles.ribbon} d="M60 44c5-11 17-20 25-15 6 4 2 13-7 15-6 1.5-12 1-18 0z" />
      <path className={styles.ribbon} d="M57 45l-7 12M63 45l7 12" />
    </svg>
  );
}
