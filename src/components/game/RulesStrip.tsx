import { useId, useState } from 'react';
import { describeRules } from '../../engine/rules';
import type { Rules } from '../../engine/types';
import { stealLimitExample } from '../../lib/copy';
import { Icon } from '../common/Icon';
import type { RulesStripProps } from '../contracts';
import styles from './RulesStrip.module.css';

function extras(rules: Rules): string[] {
  const out: string[] = [];
  if (rules.priceLimit) out.push(`Price limit ${rules.priceLimit}`);
  if (rules.theme) out.push(`Theme: ${rules.theme}`);
  return out;
}

/**
 * The active house rules, always on screen (§1 principle 2, §5.5): `describeRules` plus price and theme
 * as one line. On Play it is a chip that expands to the full list and the steal-limit example.
 * On TV (size="tv") it is plain text: the TV renders no buttons.
 */
export function RulesStrip({ rules, firstPlayerName, size = 'md' }: RulesStripProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const bullets = describeRules(rules, firstPlayerName);
  const more = extras(rules);
  const line = [...bullets, ...more].join(' · ');

  if (size === 'tv') {
    return (
      <p className={styles.tv}>
        <span className={styles.tvLabel}>House rules</span>
        <span className={styles.tvLine}>{line}</span>
      </p>
    );
  }

  return (
    <div className={styles.strip} data-open={open || undefined}>
      <button
        type="button"
        className={styles.chip}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={styles.label}>House rules</span>
        <span className={`${styles.line} truncate`}>{line}</span>
        <span className={styles.chevron} aria-hidden="true">
          <Icon name="chevron" size={18} />
        </span>
      </button>
      <div id={panelId} className={styles.panel} hidden={!open}>
        <ul className={styles.list}>
          {bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
          {more.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
        <p className={styles.example}>{stealLimitExample(rules.stealLimit)}</p>
      </div>
    </div>
  );
}
