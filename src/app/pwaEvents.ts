/**
 * Service-worker news (PWA, P2), passed from main.tsx (which registers the worker in production
 * builds) to App (which shows it as a toast). Events that arrive before App subscribes are queued.
 */
export type PwaEvent = { kind: 'needRefresh'; reload: () => void } | { kind: 'offlineReady' };

type Listener = (e: PwaEvent) => void;

let pending: PwaEvent[] = [];
const listeners = new Set<Listener>();

export function emitPwaEvent(e: PwaEvent): void {
  if (listeners.size === 0) {
    pending.push(e);
    return;
  }
  for (const l of [...listeners]) l(e);
}

/** Subscribes, first replaying anything that arrived before. Returns an unsubscribe. */
export function subscribePwaEvents(l: Listener): () => void {
  listeners.add(l);
  const queued = pending;
  pending = [];
  for (const e of queued) l(e);
  return () => {
    listeners.delete(l);
  };
}
