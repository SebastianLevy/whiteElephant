import { hashString } from '../../lib/hash';
import type { AvatarProps } from '../contracts';
import styles from './Avatar.module.css';

/** Up to two initials: first letters of the first and last words ("Mary Ann Lee" → "ML"). */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return '?';
  const head = (w: string) => Array.from(w)[0] ?? '';
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return (head(first) + (last ? head(last) : '')).toLocaleUpperCase();
}

/**
 * Initials on a soft colour chosen from the name (§6.2: `--avatar-{hash % 6 + 1}`).
 * Decorative: the name is always shown next to it.
 */
export function Avatar({ name, size = 'md' }: AvatarProps) {
  const tone = (hashString(name.trim().toLocaleLowerCase()) % 6) + 1;
  return (
    <span className={styles.avatar} data-size={size} style={{ backgroundColor: `var(--avatar-${tone})` }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
