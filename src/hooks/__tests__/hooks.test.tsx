import { act, render, renderHook, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reloadPrefs, setPrefs } from '../../store/prefs';
import { announce, subscribeAnnouncements, useAnnounce } from '../useAnnounce';
import { useFlip } from '../useFlip';
import { navigate, parseRoute, routeHash, useHashRoute } from '../useHashRoute';
import { isTypingTarget, matchesHotkey, parseHotkey, useHotkeys } from '../useHotkeys';
import { useMotionOK } from '../useMotionOK';
import { useRootAttributes } from '../useRootAttributes';
import { useToastClearance } from '../useToastClearance';
import { useWakeLock } from '../useWakeLock';

beforeEach(() => {
  reloadPrefs();
  history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useAnnounce', () => {
  it('delivers trimmed messages to subscribers and returns a stable function', () => {
    const got = vi.fn();
    const off = subscribeAnnouncements(got);
    const { result, rerender } = renderHook(() => useAnnounce());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    first('  Ann opened a gift.  ');
    announce('   ');
    expect(got.mock.calls).toEqual([['Ann opened a gift.']]);
    off();
    announce('ignored');
    expect(got).toHaveBeenCalledTimes(1);
  });
});

describe('useHashRoute', () => {
  it('parses routes', () => {
    expect(parseRoute('')).toBe('landing');
    expect(parseRoute('#/')).toBe('landing');
    expect(parseRoute('#/play')).toBe('play');
    expect(parseRoute('#play')).toBe('play');
    expect(parseRoute('#/tv?x=1')).toBe('tv');
    expect(parseRoute('#/recap/extra')).toBe('recap');
    expect(parseRoute('#/nowhere')).toBe('landing');
    expect(routeHash('landing')).toBe('#/');
    expect(routeHash('setup')).toBe('#/setup');
  });

  it('pushes for user navigation, replaces for redirects, and keeps every caller in sync', () => {
    const a = renderHook(() => useHashRoute());
    const b = renderHook(() => useHashRoute());
    expect(a.result.current[0]).toBe('landing');
    const start = history.length;

    act(() => a.result.current[1]('setup'));
    expect(location.hash).toBe('#/setup');
    expect(a.result.current[0]).toBe('setup');
    expect(b.result.current[0]).toBe('setup');
    expect(history.length).toBe(start + 1);

    act(() => b.result.current[1]('play', { replace: true }));
    expect(location.hash).toBe('#/play');
    expect(a.result.current[0]).toBe('play');
    expect(history.length).toBe(start + 1);

    act(() => navigate('play')); // already there: no new entry
    expect(history.length).toBe(start + 1);
    expect(a.result.current[1]).toBe(b.result.current[1]);
  });

  it('follows hashchange (manual edits, back/forward)', () => {
    const { result } = renderHook(() => useHashRoute());
    act(() => {
      history.replaceState(null, '', '#/recap');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(result.current[0]).toBe('recap');
  });
});

function key(init: KeyboardEventInit & { key: string }, target: EventTarget = document.body): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

describe('useHotkeys', () => {
  it('parses and matches descriptors', () => {
    const mac = parseHotkey('mod+shift+z', true);
    expect(mac).toEqual({ key: 'z', ctrl: false, meta: true, alt: false, shift: true });
    expect(parseHotkey('mod+z', false)).toEqual({ key: 'z', ctrl: true, meta: false, alt: false, shift: false });
    expect(parseHotkey('mod++', false).key).toBe('+');

    const ev = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);
    expect(matchesHotkey(ev({ key: 'Z', metaKey: true, shiftKey: true }), mac)).toBe(true);
    expect(matchesHotkey(ev({ key: 'z', metaKey: true }), mac)).toBe(false);
    expect(matchesHotkey(ev({ key: 'O', shiftKey: true }), parseHotkey('o'))).toBe(false);
    expect(matchesHotkey(ev({ key: 'o', ctrlKey: true }), parseHotkey('o'))).toBe(false);
    expect(matchesHotkey(ev({ key: '?', shiftKey: true }), parseHotkey('?'))).toBe(true);
    expect(matchesHotkey(ev({ key: 'я', code: 'KeyZ', ctrlKey: true }), parseHotkey('mod+z', false))).toBe(true);
  });

  it('calls handlers, skips text fields except Escape, and respects enabled', () => {
    const o = vi.fn();
    const esc = vi.fn();
    const { rerender, unmount } = renderHook(({ on }) => useHotkeys({ o, Escape: esc }, on), {
      initialProps: { on: true },
    });
    key({ key: 'o' });
    expect(o).toHaveBeenCalledTimes(1);

    const input = document.createElement('input');
    document.body.appendChild(input);
    key({ key: 'o' }, input);
    expect(o).toHaveBeenCalledTimes(1);
    key({ key: 'Escape' }, input);
    expect(esc).toHaveBeenCalledTimes(1);

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    document.body.appendChild(checkbox);
    key({ key: 'o' }, checkbox);
    expect(o).toHaveBeenCalledTimes(2);

    key({ key: 'o', repeat: true });
    expect(o).toHaveBeenCalledTimes(2);

    rerender({ on: false });
    key({ key: 'o' });
    expect(o).toHaveBeenCalledTimes(2);
    unmount();
    input.remove();
    checkbox.remove();
  });

  it('ignores events already handled and always uses the latest map', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ fn }) => useHotkeys({ h: fn }), { initialProps: { fn: first } });
    rerender({ fn: second });
    key({ key: 'h' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    const el = document.createElement('div');
    document.body.appendChild(el);
    el.addEventListener('keydown', (e) => e.preventDefault());
    key({ key: 'h' }, el);
    expect(second).toHaveBeenCalledTimes(1);
    el.remove();
  });

  it('isTypingTarget', () => {
    const ta = document.createElement('textarea');
    expect(isTypingTarget(ta)).toBe(true);
    expect(isTypingTarget(document.body)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('useMotionOK', () => {
  it('combines prefs.motion with the media query', () => {
    const { result } = renderHook(() => useMotionOK());
    expect(result.current).toBe(true); // setup.ts: no media query matches
    act(() => setPrefs({ motion: 'reduce' }));
    expect(result.current).toBe(false);
    act(() => setPrefs({ motion: 'full' }));
    expect(result.current).toBe(true);
  });

  it('honours the OS setting under motion: system', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) =>
        ({
          matches: q.includes('reduce'),
          media: q,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    );
    const { result } = renderHook(() => useMotionOK());
    expect(result.current).toBe(false);
    act(() => setPrefs({ motion: 'full' }));
    expect(result.current).toBe(true);
  });
});

describe('useWakeLock', () => {
  it('requests while active, re-requests when visible again, and releases', async () => {
    const request = vi.mocked((navigator as Navigator & { wakeLock: WakeLock }).wakeLock.request);
    const { rerender } = renderHook(({ on }) => useWakeLock(on), { initialProps: { on: true } });
    await act(async () => {});
    expect(request).toHaveBeenCalledTimes(1);
    const sentinel = (await request.mock.results[0]?.value) as WakeLockSentinel & { released: boolean };

    sentinel.released = true; // the browser drops it when the page is hidden
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(request).toHaveBeenCalledTimes(2);

    const second = (await request.mock.results[1]?.value) as WakeLockSentinel;
    rerender({ on: false });
    expect(second.release).toHaveBeenCalled();
  });

  it('is a no-op when unsupported', () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    expect(() => renderHook(() => useWakeLock(true))).not.toThrow();
  });
});

describe('useFlip', () => {
  function Board({ enabled }: { enabled: boolean }) {
    const ref = useRef<HTMLUListElement>(null);
    const [items, setItems] = useState(['a', 'b']);
    useFlip(ref, [items], enabled);
    return (
      <>
        <button onClick={() => setItems((xs) => [...xs].reverse())}>swap</button>
        <ul ref={ref}>
          {items.map((id) => (
            <li key={id} data-flip-id={id}>
              {id}
            </li>
          ))}
        </ul>
      </>
    );
  }

  // jsdom has no layout: place items by their index in the list.
  function fakeLayout(): void {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const i = this.parentElement ? Array.from(this.parentElement.children).indexOf(this) : 0;
      const top = this.hasAttribute('data-flip-id') ? i * 50 : 0;
      return { x: 0, y: top, top, left: 0, right: 100, bottom: top + 40, width: 100, height: 40, toJSON() {} } as DOMRect;
    });
  }

  it('animates moved items with a transform', () => {
    fakeLayout();
    const animate = vi.spyOn(Element.prototype, 'animate');
    render(<Board enabled />);
    act(() => screen.getByText('swap').click());
    expect(animate).toHaveBeenCalledTimes(2);
    const [keyframes, options] = animate.mock.calls[0] ?? [];
    expect(keyframes).toEqual([{ transform: expect.stringMatching(/^translate\(/) }, { transform: 'translate(0, 0)' }]);
    expect(options).toMatchObject({ duration: 520 });
  });

  it('animates an item that also appears, unmoved, in another board inside the same container', () => {
    // Wide layouts render the players column and the gift grid side by side in one container,
    // so each gift has two elements with the same data-flip-id. Only the players copy moves.
    function TwoBoards() {
      const ref = useRef<HTMLDivElement>(null);
      const [items, setItems] = useState(['a', 'b']);
      useFlip(ref, [items], true);
      return (
        <>
          <button onClick={() => setItems((xs) => [...xs].reverse())}>swap</button>
          <div ref={ref}>
            <ul data-board="players">
              {items.map((id) => (
                <li key={id} data-flip-id={id}>
                  {id}
                </li>
              ))}
            </ul>
            <ul data-board="grid">
              {['a', 'b'].map((id) => (
                <li key={id} data-flip-id={id}>
                  {id}
                </li>
              ))}
            </ul>
          </div>
        </>
      );
    }
    fakeLayout();
    const animate = vi.spyOn(Element.prototype, 'animate');
    render(<TwoBoards />);
    act(() => screen.getByText('swap').click());
    expect(animate).toHaveBeenCalledTimes(2);
    for (const call of animate.mock.contexts) {
      expect((call as Element).closest('[data-board]')?.getAttribute('data-board')).toBe('players');
    }
  });

  it('does nothing when disabled', () => {
    fakeLayout();
    const animate = vi.spyOn(Element.prototype, 'animate');
    render(<Board enabled={false} />);
    act(() => screen.getByText('swap').click());
    expect(animate).not.toHaveBeenCalled();
  });

  it('uses a flash ring under reduced motion', () => {
    vi.useFakeTimers();
    fakeLayout();
    setPrefs({ motion: 'reduce' });
    const animate = vi.spyOn(Element.prototype, 'animate');
    render(<Board enabled />);
    act(() => screen.getByText('swap').click());
    expect(animate).not.toHaveBeenCalled();
    expect(document.querySelectorAll('.flash-ring')).toHaveLength(2);
    act(() => vi.advanceTimersByTime(600));
    expect(document.querySelectorAll('.flash-ring')).toHaveLength(0);
    vi.useRealTimers();
  });
});

describe('useRootAttributes', () => {
  it('sets attributes while mounted, skips null, and restores previous values', () => {
    const root = document.documentElement;
    root.setAttribute('data-density', 'roomy');
    const { rerender, unmount } = renderHook(
      ({ on }: { on: boolean }) =>
        useRootAttributes({ 'data-display': on ? 'tv' : null, 'data-presenter': on ? '' : undefined, 'data-density': 'cozy' }),
      { initialProps: { on: true } },
    );
    expect(root.getAttribute('data-display')).toBe('tv');
    expect(root.getAttribute('data-presenter')).toBe('');
    expect(root.getAttribute('data-density')).toBe('cozy');
    rerender({ on: false });
    expect(root.hasAttribute('data-display')).toBe(false);
    expect(root.hasAttribute('data-presenter')).toBe(false);
    expect(root.getAttribute('data-density')).toBe('cozy');
    unmount();
    expect(root.getAttribute('data-density')).toBe('roomy');
    root.removeAttribute('data-density');
  });
});

describe('useToastClearance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function Bar({ active }: { active: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useToastClearance(ref, active);
    return <div ref={ref}>bar</div>;
  }

  it("writes the bar's height to --toast-offset, follows resizes, and cleans up", () => {
    let notify: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe() {}
        disconnect() {
          disconnect();
        }
      },
    );
    let height = 80.4;
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ height }) as DOMRect,
    );
    const root = document.documentElement;
    const { rerender, unmount } = render(<Bar active />);
    expect(root.style.getPropertyValue('--toast-offset')).toBe('81px');
    height = 112;
    notify();
    expect(root.style.getPropertyValue('--toast-offset')).toBe('112px');
    rerender(<Bar active={false} />);
    expect(root.style.getPropertyValue('--toast-offset')).toBe('');
    expect(disconnect).toHaveBeenCalledTimes(1);
    unmount();
    rect.mockRestore();
  });

  it('does nothing without ResizeObserver (the CSS fallback applies)', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(<Bar active />);
    expect(document.documentElement.style.getPropertyValue('--toast-offset')).toBe('');
  });
});
