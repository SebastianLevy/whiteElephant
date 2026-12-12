import { useEffect } from 'react';

/** Holds a screen Wake Lock while `active`; re-requests on visibility. No-op if unsupported. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || typeof document === 'undefined') return;
    const api = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
    if (!api || typeof api.request !== 'function') return;

    let sentinel: WakeLockSentinel | null = null;
    let requesting = false;
    let cancelled = false;

    const acquire = async (): Promise<void> => {
      if (cancelled || requesting || document.visibilityState !== 'visible') return;
      if (sentinel && !sentinel.released) return;
      requesting = true;
      try {
        const s = await api.request('screen');
        if (cancelled) {
          void s.release().catch(() => {});
        } else {
          sentinel = s;
        }
      } catch {
        // Denied (battery saver, insecure context, not visible): the screen may sleep; nothing else to do.
      } finally {
        requesting = false;
      }
    };

    // The browser releases the lock whenever the page is hidden; take it again when it comes back.
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      const s = sentinel;
      sentinel = null;
      if (s && !s.released) void s.release().catch(() => {});
    };
  }, [active]);
}
