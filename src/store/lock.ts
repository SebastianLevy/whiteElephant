/**
 * Single-writer control (§4.4). One window holds the `we-control` lock and is the controller.
 *
 * `request(opts, onGranted, onLost)`:
 * - `steal: true`  → take the lock now; the previous holder's `onLost` fires.
 * - `wait: false`  → take it if free (`onGranted`), otherwise `onLost` fires right away (denied).
 * - `wait: true`   → queue; `onGranted` fires when the holder releases it (or its window closes).
 * `onLost` also fires when a held lock is stolen by another window.
 *
 * A lock object has at most one outstanding request: a new request replaces a queued one, and a
 * request while already holding the lock is ignored. `release()` drops the lock and cancels any
 * queued request; no callback fires after it.
 */
export interface ControlLock {
  request(opts: { steal: boolean; wait: boolean }, onGranted: () => void, onLost: () => void): void;
  release(): void;
}

export const LOCK_NAME = 'we-control';

/** navigator.locks under `name` (default 'we-control'); null if unsupported. */
export function createWebLock(name: string = LOCK_NAME): ControlLock | null {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks || typeof locks.request !== 'function') return null;

  let generation = 0; // bumps on every request/release so stale callbacks are ignored
  let holding: (() => void) | null = null; // resolves the promise that keeps the lock held
  let pending: AbortController | null = null; // the queued (wait: true) request, if any

  return {
    request({ steal, wait }, onGranted, onLost) {
      if (holding) return;
      pending?.abort();
      pending = null;
      const mine = ++generation;
      let granted = false;
      let options: LockOptions;
      if (steal) {
        options = { steal: true };
      } else if (wait) {
        pending = new AbortController();
        options = { signal: pending.signal };
      } else {
        options = { ifAvailable: true };
      }
      locks
        .request(name, options, (lock) => {
          if (mine !== generation) return undefined; // superseded or released: let it go at once
          if (!lock) {
            onLost(); // ifAvailable and someone else holds it
            return undefined;
          }
          pending = null;
          granted = true;
          return new Promise<void>((resolve) => {
            holding = resolve;
            onGranted();
          });
        })
        .catch(() => {
          // AbortError: our queued request was cancelled (ignore), or the held lock was stolen.
          if (granted && mine === generation) {
            holding = null;
            onLost();
          }
        });
    },
    release() {
      generation++;
      pending?.abort();
      pending = null;
      const resolve = holding;
      holding = null;
      resolve?.();
    },
  };
}

/** In-memory lock hub for tests: same semantics as above, with synchronous callbacks. */
export function createMemoryLockHub(): { create(): ControlLock } {
  interface Entry {
    onGranted: () => void;
    onLost: () => void;
  }
  let holder: Entry | null = null;
  const queue: Entry[] = [];

  const dequeue = (e: Entry): void => {
    const i = queue.indexOf(e);
    if (i >= 0) queue.splice(i, 1);
  };
  const promote = (): void => {
    while (!holder) {
      const next = queue.shift();
      if (!next) return;
      holder = next;
      next.onGranted();
    }
  };

  return {
    create() {
      let mine: Entry | null = null;
      return {
        request({ steal, wait }, onGranted, onLost) {
          if (mine && holder === mine) return;
          if (mine) dequeue(mine);
          const entry: Entry = { onGranted, onLost };
          mine = entry;
          if (!holder) {
            holder = entry;
            onGranted();
          } else if (steal) {
            const previous = holder;
            holder = entry;
            onGranted();
            previous.onLost();
          } else if (wait) {
            queue.push(entry);
          } else {
            mine = null;
            onLost();
          }
        },
        release() {
          const entry = mine;
          mine = null;
          if (!entry) return;
          if (holder === entry) {
            holder = null;
            promote();
          } else {
            dequeue(entry);
          }
        },
      };
    },
  };
}
