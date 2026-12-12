import { useLayoutEffect, type RefObject } from 'react';

/**
 * Keeps toasts clear of a sticky bottom bar (§6.4: toasts sit above the ActionBar). While `active`,
 * the bar's measured height is written to `--toast-offset` on <html> and kept current with a
 * ResizeObserver, so a bar that grows (a wrapped reason line, a larger font) never hides a toast.
 * Without ResizeObserver it does nothing, and base.css's fixed phone offset for `[data-action-bar]`
 * still applies. The property is removed on unmount.
 */
export function useToastClearance(ref: RefObject<HTMLElement | null>, active: boolean = true): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const update = () => {
      root.style.setProperty('--toast-offset', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--toast-offset');
    };
  }, [ref, active]);
}
