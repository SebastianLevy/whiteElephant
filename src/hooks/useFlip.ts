import { useLayoutEffect, useRef, type DependencyList, type RefObject } from 'react';
import { useMotionOK } from './useMotionOK';

export const FLIP_DURATION_MS = 520;
export const FLASH_RING_MS = 600;
const FLIP_EASING = 'cubic-bezier(.22,1,.36,1)'; // --ease-out
const MIN_DELTA_PX = 1;

interface Box {
  x: number;
  y: number;
}

function depsChanged(prev: DependencyList | null, next: DependencyList): boolean {
  if (!prev || prev.length !== next.length) return true;
  return next.some((d, i) => !Object.is(d, prev[i]));
}

/**
 * The cache key for a `data-flip-id` element: the id scoped by its nearest `data-board` ancestor.
 * The same gift can be on screen twice at once (the players column and the gift grid side by side),
 * and keying by id alone would diff each copy against the other's rect, so nothing would move.
 */
export function flipKey(el: HTMLElement): string | null {
  const id = el.dataset.flipId;
  if (!id) return null;
  const board = el.parentElement?.closest<HTMLElement>('[data-board]')?.dataset.board ?? '';
  return `${board}\u0000${id}`;
}

function flipElements(container: HTMLElement): { el: HTMLElement; key: string }[] {
  const out: { el: HTMLElement; key: string }[] = [];
  for (const el of container.querySelectorAll<HTMLElement>('[data-flip-id]')) {
    const key = flipKey(el);
    if (key !== null) out.push({ el, key });
  }
  return out;
}

/** Positions relative to the container's content box, so page and container scrolling don't count as moves. */
function measure(container: HTMLElement, els: readonly { el: HTMLElement; key: string }[]): Map<string, Box> {
  const origin = container.getBoundingClientRect();
  const out = new Map<string, Box>();
  for (const { el, key } of els) {
    const r = el.getBoundingClientRect();
    out.set(key, {
      x: r.left - origin.left + container.scrollLeft,
      y: r.top - origin.top + container.scrollTop,
    });
  }
  return out;
}

function flashRing(el: HTMLElement, timers: Map<HTMLElement, number>): void {
  const existing = timers.get(el);
  if (existing !== undefined) clearTimeout(existing);
  el.classList.remove('flash-ring');
  void el.offsetWidth; // restart the CSS animation
  el.classList.add('flash-ring');
  timers.set(
    el,
    window.setTimeout(() => {
      el.classList.remove('flash-ring');
      timers.delete(el);
    }, FLASH_RING_MS),
  );
}

/**
 * FLIP-animates children with `data-flip-id` inside `containerRef` when `deps` change.
 * Elements are matched by id within their nearest `data-board` ancestor (see flipKey).
 * Rects are cached after every commit and diffed against the next commit whose deps changed.
 * Transform only, 520ms, `el.animate` feature-detected; skipped if the viewport resized.
 * Under reduced motion adds `.flash-ring` (600ms) to moved elements instead.
 * With `enabled` false nothing animates, but rects are still cached.
 */
export function useFlip(containerRef: RefObject<HTMLElement | null>, deps: DependencyList, enabled: boolean): void {
  const motionOK = useMotionOK();
  const rects = useRef<Map<string, Box> | null>(null);
  const viewport = useRef<{ w: number; h: number } | null>(null);
  const prevDeps = useRef<DependencyList | null>(null);
  const running = useRef(new Map<string, Animation>());
  const ringTimers = useRef(new Map<HTMLElement, number>());

  // Runs after every commit: cheap for board-sized lists, and keeps the cache honest.
  useLayoutEffect(() => {
    const container = containerRef.current;
    const changed = depsChanged(prevDeps.current, deps);
    prevDeps.current = deps;
    if (!container) {
      rects.current = null;
      return;
    }

    if (changed) {
      // Finish earlier FLIPs so we measure real layout positions, not mid-animation ones.
      for (const a of running.current.values()) a.cancel();
      running.current.clear();
    }

    const vp = { w: window.innerWidth, h: window.innerHeight };
    const sameViewport = viewport.current !== null && viewport.current.w === vp.w && viewport.current.h === vp.h;
    const before = rects.current;
    const els = flipElements(container);
    const after = measure(container, els);
    if (!changed && before) {
      // An unrelated re-render mid-FLIP: keep the animated elements' layout targets, not their transformed rects.
      for (const [key, anim] of running.current) {
        const target = before.get(key);
        if (anim.playState === 'finished' || !target) running.current.delete(key);
        else after.set(key, target);
      }
    }

    if (changed && enabled && before && sameViewport) {
      for (const { el, key } of els) {
        const from = before.get(key);
        const to = after.get(key);
        if (!from || !to) continue;
        const dx = from.x - to.x;
        const dy = from.y - to.y;
        if (Math.abs(dx) < MIN_DELTA_PX && Math.abs(dy) < MIN_DELTA_PX) continue;
        if (!motionOK) {
          flashRing(el, ringTimers.current);
        } else if (typeof el.animate === 'function') {
          const anim = el.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
            { duration: FLIP_DURATION_MS, easing: FLIP_EASING },
          );
          running.current.set(key, anim);
        }
      }
    }

    rects.current = after;
    viewport.current = vp;
  });

  // Unmount: clear pending flash-ring timers.
  useLayoutEffect(() => {
    const timers = ringTimers.current;
    return () => {
      for (const [el, t] of timers) {
        clearTimeout(t);
        el.classList.remove('flash-ring');
      }
      timers.clear();
    };
  }, []);
}
