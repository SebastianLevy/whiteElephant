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

/** Positions relative to the container's content box, so page and container scrolling don't count as moves. */
function measure(container: HTMLElement): Map<string, Box> {
  const origin = container.getBoundingClientRect();
  const out = new Map<string, Box>();
  for (const el of container.querySelectorAll<HTMLElement>('[data-flip-id]')) {
    const id = el.dataset.flipId;
    if (!id) continue;
    const r = el.getBoundingClientRect();
    out.set(id, {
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
    const after = measure(container);
    if (!changed && before) {
      // An unrelated re-render mid-FLIP: keep the animated elements' layout targets, not their transformed rects.
      for (const [id, anim] of running.current) {
        const target = before.get(id);
        if (anim.playState === 'finished' || !target) running.current.delete(id);
        else after.set(id, target);
      }
    }

    if (changed && enabled && before && sameViewport) {
      for (const el of container.querySelectorAll<HTMLElement>('[data-flip-id]')) {
        const id = el.dataset.flipId;
        const from = id ? before.get(id) : undefined;
        const to = id ? after.get(id) : undefined;
        if (!id || !from || !to) continue;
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
          running.current.set(id, anim);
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
