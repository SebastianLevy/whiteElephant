import { useSyncExternalStore } from 'react';

export type Route = 'landing' | 'setup' | 'reveal' | 'play' | 'tv' | 'recap';

export type Navigate = (r: Route, opts?: { replace?: boolean }) => void;

export const ROUTES: readonly Route[] = ['landing', 'setup', 'reveal', 'play', 'tv', 'recap'];

/** `#/play` → 'play'. Empty, `#/`, `#/landing` and unknown hashes → 'landing'. Ignores trailing segments and queries. */
export function parseRoute(hash: string): Route {
  const segment = hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
  return (ROUTES as readonly string[]).includes(segment) ? (segment as Route) : 'landing';
}

/** The hash for a route: landing is `#/`, others `#/name`. */
export function routeHash(r: Route): string {
  return r === 'landing' ? '#/' : `#/${r}`;
}

// pushState / replaceState don't fire hashchange, so navigate() notifies subscribers itself.
const listeners = new Set<() => void>();

function emit(): void {
  for (const cb of [...listeners]) cb();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (listeners.size === 1 && typeof window !== 'undefined') {
    window.addEventListener('hashchange', emit);
    window.addEventListener('popstate', emit);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('hashchange', emit);
      window.removeEventListener('popstate', emit);
    }
  };
}

const getRoute = (): Route => (typeof location === 'undefined' ? 'landing' : parseRoute(location.hash));

/**
 * Navigates without a hook (e.g. from event handlers outside components). User navigation pushes a history
 * entry; `replace` (phase redirects) does not. Navigating to the current route is a no-op unless it changes the hash.
 */
export function navigate(r: Route, opts?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  const hash = routeHash(r);
  if (location.hash === hash) return;
  const url = `${location.pathname}${location.search}${hash}`;
  const replace = opts?.replace === true || parseRoute(location.hash) === r; // same route, tidier hash: no new entry
  if (replace) history.replaceState(history.state, '', url);
  else history.pushState(null, '', url);
  emit();
}

/**
 * Current route from `location.hash`, plus a stable navigate function.
 * Every caller of this hook re-renders on navigation, back/forward and manual hash edits.
 */
export function useHashRoute(): [Route, Navigate] {
  const route = useSyncExternalStore(subscribe, getRoute, () => 'landing' as Route);
  return [route, navigate];
}
