import { useId, type ReactNode } from 'react';
import type { IconName, IconProps } from '../contracts';
import styles from './Icon.module.css';

/**
 * Line icon set (§6.2): 24×24 viewBox, 1.75 stroke, round caps and joins, currentColor.
 * One hand: soft corners, slightly generous counters, no fills except tiny dots.
 */
const PATHS: Record<IconName, ReactNode> = {
  gift: (
    <>
      <rect x="3.5" y="8" width="17" height="4" rx="1" />
      <path d="M5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12" />
      <path d="M12 8v13" />
      <path d="M12 8C10.6 5.2 7.2 4.4 7.2 6.4 7.2 7.6 9.3 8 12 8Z" />
      <path d="M12 8c1.4-2.8 4.8-3.6 4.8-1.6C16.8 7.6 14.7 8 12 8Z" />
    </>
  ),
  'gift-open': (
    <>
      <path d="M5 13v6.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V13" />
      <path d="M4 13h16" />
      <path d="M12 13v8" />
      <path d="M3.9 9.6 18.6 5.4a1 1 0 0 1 1.2.7l.5 1.8a1 1 0 0 1-.7 1.2L4.9 13.3" />
      <path d="M11.4 7.6C9.6 5.4 6.4 5.4 7 7.2c.3 1 2.1 1.1 4.4.4Z" />
      <path d="M11.4 7.6c.3-2.8 3.2-4.6 3.6-2.7.2 1-1.3 2-3.6 2.7Z" />
    </>
  ),
  steal: (
    <>
      <path d="M4 10.5C6 6 13.5 4.8 18.5 8.6" />
      <path d="M19 4.5v4.5h-4.5" />
      <path d="M20 13.5c-2 4.5-9.5 5.7-14.5 1.9" />
      <path d="M5 19.5V15h4.5" />
    </>
  ),
  snowflake: (
    <>
      {[0, 60, 120].map((deg) => (
        <g key={deg} transform={`rotate(${deg} 12 12)`}>
          <path d="M12 2.5v19" />
          <path d="m9.6 4.4 2.4 2.4 2.4-2.4" />
          <path d="m9.6 19.6 2.4-2.4 2.4 2.4" />
        </g>
      ))}
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10.5" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
      <path d="M12 14.5v2.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c1-3.8 4-5.5 7.5-5.5s6.5 1.7 7.5 5.5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5" />
      <path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6" />
      <path d="M17.6 15.3c2.1.6 3.4 2.2 3.9 4.7" />
    </>
  ),
  shuffle: (
    <>
      <path d="M3 7h3c3.6 0 4.9 10 8.5 10H21" />
      <path d="M3 17h3c1.5 0 2.6-1.6 3.5-3.8" />
      <path d="M14.4 10.8C15.3 8.6 16.4 7 18 7h3" />
      <path d="m18 4 3 3-3 3" />
      <path d="m18 14 3 3-3 3" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  redo: (
    <>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </>
  ),
  sparkle: (
    <>
      <path d="M11 4c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5C8.1 10.9 10.4 8.6 11 4Z" />
      <path d="M19 2.5v4M17 4.5h4" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M10.6 5.6c.5-.1.9-.1 1.4-.1 6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4" />
      <path d="M6.4 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5c1.9 0 3.5-.6 4.9-1.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m3 3 18 18" />
    </>
  ),
  tv: (
    <>
      <rect x="2.5" y="7" width="19" height="13" rx="2" />
      <path d="m8 3 4 4 4-4" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.6A8 8 0 1 1 9.4 4a6.3 6.3 0 0 0 10.6 10.6Z" />,
  monitor: (
    <>
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9.5 7V4.5h5V7" />
      <path d="m6 7 1 12.6A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.4L18 7" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  'arrow-up': <path d="M12 19V5M6 11l6-6 6 6" />,
  'arrow-down': <path d="M12 5v14M6 13l6 6 6-6" />,
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M3.5 3.5V8H8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  check: <path d="m4.5 12.5 5 5 10-10" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r=".9" fill="currentColor" />
      <circle cx="12" cy="12" r=".9" fill="currentColor" />
      <circle cx="18.5" cy="12" r=".9" fill="currentColor" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  ember: (
    <>
      <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.6 2.6-5.6 3.8-8.8.4 2 1.6 3.2 2.7 3.6C12.7 7 13 4.8 12.6 3c3.4 1.9 5.9 5.8 5.9 10.2 0 4.6-2.7 7.8-6.5 7.8Z" />
      <path d="M12 21c-1.5 0-2.6-1.1-2.6-2.7 0-1.7 1.4-2.6 2.1-4.3 1.6 1 3.1 2.6 3.1 4.3S13.5 21 12 21Z" />
    </>
  ),
  bow: (
    <>
      <path d="M12 11C9.6 6.6 4 5.4 4 8.6 4 11.4 8.4 12 12 11Z" />
      <path d="M12 11c2.4-4.4 8-5.6 8-2.4 0 2.8-4.4 3.4-8 2.4Z" />
      <path d="m11 12-3.5 8 2-1 1 1.6M13 12l3.5 8-2-1-1 1.6" />
      <circle cx="12" cy="11" r="1.4" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m20 20-4.8-4.8" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5Z" />
      <path d="m13.5 7 3 3" />
    </>
  ),
  shield: <path d="M12 3 4.8 5.8a.5.5 0 0 0-.3.5v5.2c0 4.4 3.1 7.9 7.5 9.5 4.4-1.6 7.5-5.1 7.5-9.5V6.3a.5.5 0 0 0-.3-.5Z" />,
  door: (
    <>
      <path d="M5.5 21V4.5A1.5 1.5 0 0 1 7 3h8a1.5 1.5 0 0 1 1.5 1.5V21" />
      <path d="M3 21h18" />
      <circle cx="13.5" cy="12.5" r=".9" fill="currentColor" />
    </>
  ),
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  settings: (
    <>
      <path d="M4 7h9M17.5 7H20M4 17h2.5M11 17h9" />
      <circle cx="15.2" cy="7" r="2.2" />
      <circle cx="8.8" cy="17" r="2.2" />
    </>
  ),
};

/**
 * Inline SVG icon. Decorative by default (aria-hidden). With `title` it becomes meaningful:
 * role="img" with a <title> naming it.
 */
export function Icon({ name, title, size = 24 }: IconProps) {
  const titleId = useId();
  const dim = `${size / 16}rem`;
  const a11y = title
    ? { role: 'img' as const, 'aria-labelledby': titleId }
    : { 'aria-hidden': true as const, focusable: 'false' as const };
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={{ width: dim, height: dim }}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      data-icon={name}
      {...a11y}
    >
      {title ? <title id={titleId}>{title}</title> : null}
      {PATHS[name]}
    </svg>
  );
}
