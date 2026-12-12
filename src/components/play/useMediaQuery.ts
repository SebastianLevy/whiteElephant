import { useCallback, useSyncExternalStore } from 'react';

function list(query: string): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null;
}

/** Non-hook read, for event handlers. */
export function matchesMedia(query: string): boolean {
  return list(query)?.matches ?? false;
}

/** Live `matchMedia(query).matches`. False where matchMedia is unavailable. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const mq = list(query);
      if (!mq) return () => {};
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', cb);
        return () => mq.removeEventListener('change', cb);
      }
      mq.addListener(cb);
      return () => mq.removeListener(cb);
    },
    [query],
  );
  const get = useCallback(() => matchesMedia(query), [query]);
  return useSyncExternalStore(subscribe, get, () => false);
}

export const WIDE_QUERY = '(min-width: 900px)';
export const XWIDE_QUERY = '(min-width: 1280px)';
export const FINE_POINTER_QUERY = '(pointer: fine)';
