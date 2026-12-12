/**
 * One polite live region for the whole app (§5.9). Anything can call `announce(msg)` (or the hook);
 * the single mounted <LiveRegion/> subscribes and renders the text. Messages sent while no region is
 * mounted are dropped.
 */

const listeners = new Set<(msg: string) => void>();

/** Sends `msg` to every subscribed live region (the one mounted <LiveRegion/>). Blank messages are ignored. */
export function announce(msg: string): void {
  const text = msg.trim();
  if (!text) return;
  for (const listener of [...listeners]) listener(text);
}

/** Used by <LiveRegion/> (components/common) to receive announcements. Returns an unsubscribe. */
export function subscribeAnnouncements(listener: (msg: string) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Stable function that announces politely through <LiveRegion/>. */
export function useAnnounce(): (msg: string) => void {
  return announce;
}
