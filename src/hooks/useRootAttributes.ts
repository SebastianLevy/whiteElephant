import { useLayoutEffect } from 'react';

/**
 * Sets attributes on `<html>` while the calling component is mounted, and puts back whatever was
 * there before on unmount or change. A value of `null`/`undefined` leaves the attribute untouched.
 *
 * Use it for route-scoped display modes, so they never leak into other screens:
 * - TvScreen: `useRootAttributes({ 'data-display': 'tv', 'data-density': density })`
 * - PlayScreen (Presenter): `useRootAttributes({ 'data-display': presenter ? 'tv' : null, 'data-presenter': presenter ? '' : null })`
 *
 * `data-theme`, `data-motion` and `data-tv-screen` are owned by prefs.ts; don't set them here.
 * Runs as a layout effect so the first paint already has the right palette and sizing.
 */
export function useRootAttributes(attrs: Readonly<Record<string, string | null | undefined>>): void {
  // A stable key, so callers can pass an object literal without re-running every render.
  const key = JSON.stringify(Object.entries(attrs).filter(([, v]) => v !== null && v !== undefined).sort());

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const entries = JSON.parse(key) as [string, string][];
    const previous = entries.map(([name]) => [name, root.getAttribute(name)] as const);
    for (const [name, value] of entries) root.setAttribute(name, value);
    return () => {
      for (const [name, value] of previous) {
        if (value === null) root.removeAttribute(name);
        else root.setAttribute(name, value);
      }
    };
  }, [key]);
}
