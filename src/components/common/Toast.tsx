import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ToastApi, ToastOptions } from '../contracts';
import { Icon } from './Icon';
import styles from './Toast.module.css';

/*
 * Toasts (§6.4): a module-level queue rendered by the single <ToastHost/>, so useToast() works
 * anywhere without a provider. Bottom-center above the ActionBar, data-surface="inverse".
 * Undo toasts last 6s, others 4s. Timers pause while a toast is hovered or focused.
 *
 * At most 3 stay on screen (2 on phones and short screens), newest last.
 *
 * Toasts are not announced: the app has exactly one live region (§5.9). Callers that need a
 * message spoken also call useAnnounce().
 *
 * Placement: the host sits `--toast-offset` above the bottom safe area. A sticky bottom bar sets it
 * to its measured height (hooks/useToastClearance); as a fallback, base.css sets 5rem on phones
 * whenever an element with `data-action-bar` is on the page.
 */

const MAX_VISIBLE = 3;
/** On a phone (or a short screen) three stacked toasts cover the board; keep at most two. */
const MAX_VISIBLE_SMALL = 2;
const SMALL_SCREEN_QUERY = '(max-width: 30rem), (max-height: 40rem)';

function maxVisible(): number {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return MAX_VISIBLE;
  return window.matchMedia(SMALL_SCREEN_QUERY).matches ? MAX_VISIBLE_SMALL : MAX_VISIBLE;
}
const DURATION_WITH_ACTION = 6000;
const DURATION_PLAIN = 4000;

interface ToastItem {
  id: number;
  message: string;
  action?: { label: string; onClick: () => void };
  durationMs: number;
}

let items: readonly ToastItem[] = [];
let nextId = 1;
let hostCount = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getItems(): readonly ToastItem[] {
  return items;
}

function showToast(o: ToastOptions): number {
  const item: ToastItem = {
    id: nextId++,
    message: o.message,
    durationMs: o.durationMs ?? (o.action ? DURATION_WITH_ACTION : DURATION_PLAIN),
    ...(o.action ? { action: o.action } : {}),
  };
  // Newest last; only the most recent few stay on screen.
  items = [...items, item].slice(-maxVisible());
  emit();
  return item.id;
}

function dismissToast(id: number): void {
  const next = items.filter((t) => t.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

const api: ToastApi = { show: showToast, dismiss: dismissToast };

/** Stable API backed by a module-level queue; works anywhere in the tree. */
export function useToast(): ToastApi {
  return api;
}

/** Renders the toast queue (bottom-center, data-surface="inverse"). Mounted once by App; takes no children. */
export function ToastHost() {
  const list = useSyncExternalStore(subscribe, getItems, getItems);

  useEffect(() => {
    hostCount += 1;
    return () => {
      hostCount -= 1;
      // The last host went away (app teardown, or the end of a test): drop stale toasts.
      if (hostCount === 0 && items.length > 0) {
        items = [];
        emit();
      }
    };
  }, []);

  return (
    <section className={styles.host} aria-label="Notifications" data-surface="inverse">
      <ol className={styles.list} role="list">
        {list.map((t) => (
          <ToastView key={t.id} item={t} />
        ))}
      </ol>
    </section>
  );
}

/**
 * Where focus goes when a toast closes under it (WCAG 2.4.3): back where it came from, else the
 * screen's main action (`data-primary-action`), so a keyboard host never lands on <body>.
 */
function restoreFocus(from: HTMLElement | null): void {
  const target =
    from && from.isConnected && !from.closest('[inert]')
      ? from
      : document.querySelector<HTMLElement>('[data-primary-action]');
  target?.focus({ preventScroll: true });
}

function ToastView({ item }: { item: ToastItem }) {
  const paused = useRef({ hover: false, focus: false });
  const cameFrom = useRef<HTMLElement | null>(null);
  const remaining = useRef(item.durationMs);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const start = () => {
      startedAt.current = Date.now();
      timer.current = setTimeout(() => dismissToast(item.id), remaining.current);
    };
    start();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [item.id]);

  const pause = (kind: 'hover' | 'focus') => {
    const wasRunning = !paused.current.hover && !paused.current.focus;
    paused.current[kind] = true;
    if (wasRunning && timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
    }
  };
  const resume = (kind: 'hover' | 'focus') => {
    paused.current[kind] = false;
    if (!paused.current.hover && !paused.current.focus && !timer.current) {
      startedAt.current = Date.now();
      timer.current = setTimeout(() => dismissToast(item.id), Math.max(remaining.current, 1500));
    }
  };

  return (
    <li
      className={styles.toast}
      onPointerEnter={(e) => e.pointerType === 'mouse' && pause('hover')}
      onPointerLeave={(e) => e.pointerType === 'mouse' && resume('hover')}
      onFocus={(e) => {
        const prev = e.relatedTarget as HTMLElement | null;
        if (prev && !e.currentTarget.contains(prev)) cameFrom.current = prev;
        pause('focus');
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resume('focus');
      }}
    >
      <p className={styles.message}>{item.message}</p>
      {item.action ? (
        <button
          type="button"
          className={styles.action}
          onClick={(e) => {
            const hadFocus = e.currentTarget.contains(document.activeElement);
            dismissToast(item.id);
            item.action?.onClick();
            if (hadFocus) restoreFocus(cameFrom.current);
          }}
        >
          {item.action.label}
        </button>
      ) : null}
      <button
        type="button"
        className={styles.dismiss}
        aria-label="Dismiss"
        onClick={(e) => {
          const hadFocus = e.currentTarget.contains(document.activeElement);
          dismissToast(item.id);
          if (hadFocus) restoreFocus(cameFrom.current);
        }}
      >
        <Icon name="x" size={20} />
      </button>
    </li>
  );
}
