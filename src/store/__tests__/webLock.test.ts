import { afterEach, describe, expect, it } from 'vitest';
import { createWebLock } from '../lock';

/** A small LockManager model: exclusive locks, ifAvailable, steal, AbortSignal for queued requests. */
function fakeLockManager() {
  interface Req {
    cb: (lock: Lock | null) => unknown;
    resolve: (v: unknown) => void;
    reject: (e: unknown) => void;
    stolen: boolean;
  }
  let holder: Req | null = null;
  const queue: Req[] = [];
  const abort = () => new DOMException('aborted', 'AbortError');

  const grant = (r: Req): void => {
    holder = r;
    Promise.resolve()
      .then(() => r.cb({ name: 'we-control', mode: 'exclusive' } as Lock))
      .then(
        (v) => {
          if (r.stolen) return;
          holder = null;
          r.resolve(v);
          next();
        },
        (e) => {
          if (r.stolen) return;
          holder = null;
          r.reject(e);
          next();
        },
      );
  };
  const next = (): void => {
    const r = queue.shift();
    if (r && !holder) grant(r);
  };

  const manager = {
    request(_name: string, options: LockOptions, cb: (lock: Lock | null) => unknown): Promise<unknown> {
      return new Promise((resolve, reject) => {
        const r: Req = { cb, resolve, reject, stolen: false };
        if (options.steal) {
          if (holder) {
            holder.stolen = true;
            holder.reject(abort());
          }
          grant(r);
        } else if (!holder) {
          grant(r);
        } else if (options.ifAvailable) {
          Promise.resolve().then(() => cb(null)).then(resolve, reject);
        } else {
          queue.push(r);
          options.signal?.addEventListener('abort', () => {
            const i = queue.indexOf(r);
            if (i >= 0) queue.splice(i, 1);
            reject(abort());
          });
        }
      });
    },
  };
  return manager;
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

afterEach(() => {
  Reflect.deleteProperty(navigator, 'locks');
});

describe('createWebLock', () => {
  it('grants, denies, queues, steals and hands over on release', async () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: fakeLockManager() });
    const a = createWebLock();
    const b = createWebLock();
    expect(a).not.toBeNull();
    const log: string[] = [];
    const cbs = (n: string) => [() => log.push(`${n}+`), () => log.push(`${n}-`)] as const;

    a?.request({ steal: false, wait: false }, ...cbs('a'));
    await flush();
    b?.request({ steal: false, wait: false }, ...cbs('b'));
    await flush();
    expect(log).toEqual(['a+', 'b-']);

    b?.request({ steal: false, wait: true }, ...cbs('b'));
    await flush();
    expect(log).toEqual(['a+', 'b-']);

    a?.release();
    await flush();
    expect(log).toEqual(['a+', 'b-', 'b+']);

    a?.request({ steal: true, wait: false }, ...cbs('a'));
    await flush();
    // The thief is granted and the old holder told, in either order (both are async).
    expect(log.slice(0, 3)).toEqual(['a+', 'b-', 'b+']);
    expect([...log.slice(3)].sort()).toEqual(['a+', 'b-']);
  });

  it('release cancels a queued request without callbacks', async () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: fakeLockManager() });
    const a = createWebLock();
    const b = createWebLock();
    const log: string[] = [];
    a?.request({ steal: false, wait: false }, () => log.push('a+'), () => log.push('a-'));
    await flush();
    b?.request({ steal: false, wait: true }, () => log.push('b+'), () => log.push('b-'));
    b?.release();
    a?.release();
    await flush();
    expect(log).toEqual(['a+']);
  });
});
