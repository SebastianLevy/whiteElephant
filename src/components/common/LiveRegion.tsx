import { useEffect, useState } from 'react';
import { subscribeAnnouncements } from '../../hooks/useAnnounce';

/**
 * The single polite live region (§5.9). Mounted once by App; receives messages via
 * subscribeAnnouncements(). Each message replaces the previous one. A repeat of the same text gets
 * a trailing no-break space toggled on, so screen readers still hear it as a change.
 */
export function LiveRegion() {
  const [text, setText] = useState('');

  useEffect(
    () =>
      subscribeAnnouncements((msg) => {
        setText((prev) => {
          if (prev === msg) return `${msg} `;
          if (prev === `${msg} `) return msg;
          return msg;
        });
      }),
    [],
  );

  return (
    <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="live-region">
      {text}
    </div>
  );
}
