import { useId } from 'react';
import type { WaxSealProps } from '../contracts';
import styles from './WaxSeal.module.css';

/** 12-bump wax rim (40×40 box): quadratic bumps between r=16.2 and a control radius of 20.2. */
const RIM =
  'M20 3.8Q25.23 0.49 28.1 5.97Q34.28 5.72 34.03 11.9Q39.51 14.77 36.2 20Q39.51 25.23 34.03 28.1Q34.28 34.28 28.1 34.03Q25.23 39.51 20 36.2Q14.77 39.51 11.9 34.03Q5.72 34.28 5.97 28.1Q0.49 25.23 3.8 20Q0.49 14.77 5.97 11.9Q5.72 5.72 11.9 5.97Q14.77 0.49 20 3.8Z';

/** Lock glyph, centred on (20, 20). */
const LOCK_BODY = 'M14.6 19.2h10.8a1.3 1.3 0 0 1 1.3 1.3v6.2a1.3 1.3 0 0 1-1.3 1.3H14.6a1.3 1.3 0 0 1-1.3-1.3v-6.2a1.3 1.3 0 0 1 1.3-1.3Z';
const LOCK_SHACKLE = 'M16.6 19.2v-2.4a3.4 3.4 0 0 1 6.8 0v2.4';

/**
 * The frozen seal (§6.2): wax with a radial gradient (--wax-hi → --wax), a 1.5px --wax-rim stroke and
 * an embossed lock in --wax-ink, tilted −8°. Size comes from --seal. Decorative: the "Frozen" text
 * carries the meaning. `stamp` plays the 320ms spring landing (a fade under reduced motion).
 * Colours are token-driven; the SVG paints them through inline style.
 */
export function WaxSeal({ stamp = false }: WaxSealProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const grad = `wax-grad-${id}`;
  const shine = `wax-shine-${id}`;
  return (
    <span className={[styles.seal, stamp ? 'anim-stamp' : ''].filter(Boolean).join(' ')} aria-hidden="true" data-wax-seal="">
      <svg viewBox="0 0 40 40" className={styles.svg} focusable="false">
        <defs>
          <radialGradient id={grad} cx="36%" cy="30%" r="75%">
            <stop offset="0%" style={{ stopColor: 'var(--wax-hi)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--wax)' }} />
          </radialGradient>
          <radialGradient id={shine} cx="30%" cy="24%" r="30%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform="rotate(-8 20 20)">
          <path d={RIM} style={{ fill: `url(#${grad})`, stroke: 'var(--wax-rim)' }} strokeWidth={1.5} strokeLinejoin="round" />
          <circle cx="20" cy="20" r="11.6" fill="none" style={{ stroke: 'var(--wax-ink)' }} strokeOpacity={0.35} strokeWidth={0.9} />
          <path d={RIM} style={{ fill: `url(#${shine})` }} />
          {/* Emboss: a soft dark offset under the light glyph. */}
          <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9}>
            <g transform="translate(.55 .7)" stroke="#000000" strokeOpacity={0.28}>
              <path d={LOCK_SHACKLE} />
              <path d={LOCK_BODY} />
            </g>
            <g style={{ stroke: 'var(--wax-ink)' }}>
              <path d={LOCK_SHACKLE} />
              <path d={LOCK_BODY} />
            </g>
          </g>
          <circle cx="20" cy="23.3" r="1.1" style={{ fill: 'var(--wax-ink)' }} />
        </g>
      </svg>
    </span>
  );
}
