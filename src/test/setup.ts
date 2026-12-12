/**
 * Global test setup (SPEC §8.4). Runs for every test file, including engine tests that use the
 * node environment, so every DOM stub is guarded by `typeof window !== 'undefined'`.
 */
import '@testing-library/jest-dom/vitest';
import { beforeEach, vi } from 'vitest';

function define(target: object, key: PropertyKey, value: unknown): void {
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
}

function installClipboard(): void {
  define(navigator, 'clipboard', {
    writeText: vi.fn((_text: string) => Promise.resolve()),
    readText: vi.fn(() => Promise.resolve('')),
  });
}

function installWakeLock(): void {
  define(navigator, 'wakeLock', {
    request: vi.fn((type: string = 'screen') =>
      Promise.resolve({
        type,
        released: false,
        onrelease: null,
        release: vi.fn(() => Promise.resolve()),
        addEventListener() {},
        removeEventListener() {},
      }),
    ),
  });
}

if (typeof window !== 'undefined') {
  // matchMedia: nothing matches (no reduced motion, no dark scheme, pointer not fine).
  define(window, 'matchMedia', (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList,
  );

  // <dialog>: jsdom has no showModal/close; toggle the `open` attribute and fire `close`.
  if (typeof HTMLDialogElement !== 'undefined') {
    const proto = HTMLDialogElement.prototype;
    if (typeof proto.showModal !== 'function') {
      define(proto, 'showModal', function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      });
    }
    if (typeof proto.show !== 'function') {
      define(proto, 'show', function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      });
    }
    if (typeof proto.close !== 'function') {
      define(proto, 'close', function (this: HTMLDialogElement, returnValue?: string) {
        if (!this.hasAttribute('open')) return;
        this.removeAttribute('open');
        if (returnValue !== undefined) this.returnValue = returnValue;
        this.dispatchEvent(new Event('close'));
      });
    }
  }

  // Web Animations: resolve immediately.
  define(Element.prototype, 'animate', function () {
    return {
      finished: Promise.resolve(),
      cancel() {},
      finish() {},
      play() {},
      pause() {},
      onfinish: null,
      oncancel: null,
      addEventListener() {},
      removeEventListener() {},
    } as unknown as Animation;
  });

  // Canvas: report no 2D support (Snowfall/Sparkle feature-detect and render nothing).
  define(HTMLCanvasElement.prototype, 'getContext', () => null);

  // Scrolling is not implemented in jsdom.
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    define(Element.prototype, 'scrollIntoView', () => {});
  }
  define(window, 'scrollTo', () => {});

  installClipboard();
  installWakeLock();
}

beforeEach(() => {
  if (typeof window === 'undefined') return;
  window.localStorage.clear();
  installClipboard();
  installWakeLock();
});
