import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ToastApi, ToastOptions } from '../contracts';
import { Icon } from './Icon';
import styles from './Toast.module.css';

/*
 * Toasts (§6.4): a module-level queue rendered by the single <ToastHost/>, so useToast() works
 * anywhere without a provider. Bottom-center above the ActionBar, data-surface="inverse".
 * Undo toasts last 6s, others 4s. Timers pause while a toast is hovered or focused.
 *
 * Toasts are not announced: the app has exactly one live region (§5.9). Callers that need a
 * message spoken also call useAnnounce().
 *
 * Placement: the host sits `--toast-offset` above the bottom safe area. A sticky bottom bar sets it
 * to its measured height (hooks/useToastClearance); as a fallback, base.css sets 5rem on phones
 * whenever an element with `data-action-bar` is on the page.
 */

const MAX_VISIBLE = 3;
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
  items = [...items, item].slice(-MAX_VISIBLE);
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

function ToastView({ item }: { item: ToastItem }) {
  const paused = useRef({ hover: false, focus: false });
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
      onFocus={() => pause('focus')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resume('focus');
      }}
    >
      <p className={styles.message}>{item.message}</p>
      {item.action ? (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            dismissToast(item.id);
            item.action?.onClick();
          }}
        >
          {item.action.label}
        </button>
      ) : null}
      <button type="button" className={styles.dismiss} aria-label="Dismiss" onClick={() => dismissToast(item.id)}>
        <Icon name="x" size={20} />
      </button>
    </li>
  );
}
