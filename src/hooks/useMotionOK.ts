import { useSyncExternalStore } from 'react';
import { usePrefs } from '../store/prefs';

const QUERY = '(prefers-reduced-motion: reduce)';

function mediaQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null;
}

function subscribe(cb: () => void): () => void {
  const mq = mediaQuery();
  if (!mq) return () => {};
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', cb);
    return () => mq.removeEventListener('change', cb);
  }
  mq.addListener(cb); // Safari < 14
  return () => mq.removeListener(cb);
}

const systemReduces = (): boolean => mediaQuery()?.matches ?? false;

/** Non-hook check for event handlers and effects outside React state (same rules as useMotionOK). */
export function motionOK(motion: 'system' | 'reduce' | 'full'): boolean {
  if (motion === 'reduce') return false;
  if (motion === 'full') return true;
  return !systemReduces();
}

/** false if prefs.motion === 'reduce', or 'system' and (prefers-reduced-motion: reduce) matches. */
export function useMotionOK(): boolean {
  const { motion } = usePrefs();
  const reduce = useSyncExternalStore(subscribe, systemReduces, () => false);
  if (motion === 'reduce') return false;
  if (motion === 'full') return true;
  return !reduce;
}
