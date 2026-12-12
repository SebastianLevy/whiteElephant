import { Component, type ErrorInfo, type ReactNode } from 'react';
import styles from './ErrorBoundary.module.css';

/** Every key the app keeps in localStorage starts with this. */
const KEY_PREFIX = 'whiteElephant:';
const GAME_KEY = `${KEY_PREFIX}game`;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** All of the app's saved data, raw (no parsing: the data may be what broke the app). */
export function rawSavedData(store: Storage | null = storage()): Record<string, string> {
  const out: Record<string, string> = {};
  if (!store) return out;
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key === null || !key.startsWith(KEY_PREFIX)) continue;
    const value = store.getItem(key);
    if (value !== null) out[key] = value;
  }
  return out;
}

function downloadRawBackup(): void {
  const json = JSON.stringify({ app: 'white-elephant', kind: 'raw-backup', exportedAt: Date.now(), data: rawSavedData() }, null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'white-elephant-raw-backup.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function restart(): void {
  window.location.hash = '#/';
  window.location.reload();
}

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Top-level error boundary (wraps <App/> in main.tsx). A render exception, e.g. from a damaged or
 * hand-edited save, used to unmount everything and leave a blank page on every launch, with no
 * way to reach Settings. This fallback is plain on purpose (no store, no app components): it offers
 * a raw backup of everything saved, then a way out that doesn't need the app to work.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('White Elephant crashed while rendering', error, info.componentStack);
  }

  private clearGame = () => {
    if (!window.confirm('Clear the current game? Past games stay.')) return;
    storage()?.removeItem(GAME_KEY);
    restart();
  };

  private clearAll = () => {
    if (!window.confirm('Clear every game and setting saved on this device?')) return;
    const store = storage();
    if (store) for (const key of Object.keys(rawSavedData(store))) store.removeItem(key);
    restart();
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className={styles.screen} data-error-boundary="">
        <div className={styles.card} role="alert">
          <h1 className={styles.title}>Something went wrong</h1>
          <p>
            The app hit a problem showing this screen, possibly because of damaged saved data. Download a backup
            first, then try again or start fresh.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={downloadRawBackup}>
              Download backup
            </button>
            <button type="button" className={styles.button} onClick={restart}>
              Try again
            </button>
            <button type="button" className={styles.button} onClick={this.clearGame}>
              Start fresh (clear the current game)
            </button>
            <button type="button" className={styles.danger} onClick={this.clearAll}>
              Clear all saved data
            </button>
          </div>
          <p className={styles.detail}>{error.message}</p>
        </div>
      </main>
    );
  }
}
