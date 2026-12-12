import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { LiveRegion } from '../components/common/LiveRegion';
import { Sheet } from '../components/common/Sheet';
import { Snowfall } from '../components/common/Snowfall';
import { ToastHost, useToast } from '../components/common/Toast';
import { LandingScreen } from '../components/landing/LandingScreen';
import { PlayScreen } from '../components/play/PlayScreen';
import { SettingsSheet } from '../components/play/SettingsSheet';
import { ShortcutsList } from '../components/play/ShortcutsList';
import { openTvWindow } from '../components/play/tvWindow';
import { RecapScreen } from '../components/recap/RecapScreen';
import { OrderReveal } from '../components/reveal/OrderReveal';
import { SetupScreen } from '../components/setup/SetupScreen';
import { TvScreen } from '../components/tv/TvScreen';
import { useAnnounce } from '../hooks/useAnnounce';
import { useHashRoute, type Route } from '../hooks/useHashRoute';
import { useHotkeys } from '../hooks/useHotkeys';
import { COPY, LOAD_NOTICE_TEXT } from '../lib/copy';
import { useGame, useStore } from '../store/gameStore';
import { usePrefs } from '../store/prefs';
import { Header } from './Header';
import { subscribePwaEvents } from './pwaEvents';
import { appUndoKeys, documentTitle, resolveRoute, snowEnabled } from './routes';
import styles from './App.module.css';

const SCREENS: Readonly<Record<Route, () => ReactElement>> = {
  landing: () => <LandingScreen />,
  setup: () => <SetupScreen />,
  reveal: () => <OrderReveal />,
  play: () => <PlayScreen />,
  tv: () => <TvScreen />,
  recap: () => <RecapScreen />,
};

/** The load notice toast stays long enough to read mid-party (it has a Dismiss button). */
const LOAD_NOTICE_MS = 15000;

/** A modal sheet or dialog is up: single-key shortcuts and App's undo stand down. */
function modalOpen(): boolean {
  return document.querySelector('dialog[open]') !== null;
}

/** "Undo: Ann opened Socks" → "Undone: Ann opened Socks." */
function undoneMessage(label: string | null): string {
  const what = label?.replace(/^Undo:?\s*/, '').trim();
  return what ? `Undone: ${what}.` : COPY.undonePrefix.trim();
}

/**
 * App shell (§5.1). Resolves the hash route against the game phase (redirects replace history),
 * renders the single <main> around the routed screen, and mounts the global pieces: Header (not on
 * TV), SettingsSheet, ToastHost, LiveRegion and per-route Snowfall. Owns the app hotkeys:
 * Cmd/Ctrl+Z and redo (off Play and TV, which own theirs), T for the TV window, ? for shortcuts.
 */
export function App() {
  const store = useStore();
  const snap = useGame();
  usePrefs(); // applies data-theme / data-motion / data-tv-screen and follows other windows
  const toast = useToast();
  const say = useAnnounce();
  const [route, navigate] = useHashRoute();
  const { state } = snap;

  // First load (or a reload) until the route first changes; after that Landing is reachable in every
  // phase. Tracked during render (React's "previous value" pattern), so the first paint is already right.
  const [initial, setInitial] = useState(true);
  const [lastRoute, setLastRoute] = useState(route);
  if (route !== lastRoute) {
    setLastRoute(route);
    if (initial) setInitial(false);
  }
  const shown = resolveRoute(route, state, { initial: initial && route === lastRoute });
  const tv = shown === 'tv';

  useLayoutEffect(() => {
    if (shown !== route) navigate(shown, { replace: true });
  }, [shown, route, navigate]);

  // A new screen starts at the top. Focus that was on the old screen moves to the new one's <main>.
  const mainRef = useRef<HTMLElement>(null);
  const lastShown = useRef(shown);
  useEffect(() => {
    if (lastShown.current === shown) return;
    lastShown.current = shown;
    window.scrollTo(0, 0);
    const active = document.activeElement;
    if (!active || active === document.body) mainRef.current?.focus({ preventScroll: true });
  }, [shown]);

  const gameTitle = state.title;
  useEffect(() => {
    document.title = documentTitle(gameTitle, COPY.appName);
  }, [gameTitle]);

  // PWA: a new version waits for the host's go-ahead; the first offline-ready install says so once.
  useEffect(
    () =>
      subscribePwaEvents((e) => {
        if (e.kind === 'offlineReady') toast.show({ message: 'Ready to work offline.' });
        else toast.show({ message: 'A new version is ready.', action: { label: 'Reload', onClick: e.reload }, durationMs: 20000 });
      }),
    [toast],
  );

  // A load problem is explained on Landing, but a started game skips Landing on load (a truncated
  // save opens straight on #/play), exactly when moves were dropped. Say so once, wherever we land.
  const loadNotice = snap.loadNotice;
  const noticeShown = useRef<string | null>(null);
  useEffect(() => {
    if (!loadNotice || tv || noticeShown.current === loadNotice) return;
    noticeShown.current = loadNotice;
    if (shown === 'landing') return; // Landing shows it in the page
    const text = LOAD_NOTICE_TEXT[loadNotice];
    toast.show({ message: text, durationMs: LOAD_NOTICE_MS });
    say(text);
  }, [loadNotice, shown, tv, toast, say]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // Nothing from the host's chrome stays open on the TV.
  const settingsVisible = settingsOpen && !tv;
  const helpVisible = helpOpen && !tv;

  const report = (message: string) => {
    toast.show({ message });
    say(message);
  };

  const undo = () => {
    const label = store.getSnapshot().undoLabel;
    const r = store.undo();
    if (r.ok) say(undoneMessage(label));
    else if (r.error.code !== 'NOTHING_TO_UNDO') report(r.error.message);
  };
  const redo = () => {
    const r = store.redo();
    if (!r.ok && r.error.code !== 'NOTHING_TO_REDO') report(r.error.message);
  };

  const undoKeys = appUndoKeys(shown);
  useHotkeys(
    {
      'mod+z': (e) => {
        if (!undoKeys || modalOpen()) return;
        e.preventDefault();
        undo();
      },
      'mod+shift+z': (e) => {
        if (!undoKeys || modalOpen()) return;
        e.preventDefault();
        redo();
      },
      'ctrl+y': (e) => {
        if (!undoKeys || modalOpen()) return;
        e.preventDefault();
        redo();
      },
      t: (e) => {
        if (modalOpen()) return;
        e.preventDefault();
        openTvWindow();
      },
      '?': (e) => {
        if (modalOpen()) return;
        e.preventDefault();
        setHelpOpen(true);
      },
    },
    !tv,
  );

  const screen = SCREENS[shown]();

  if (tv) {
    return (
      <div className={styles.app}>
        <Snowfall enabled={snowEnabled(shown, state.phase)} />
        <main ref={mainRef} id="main" tabIndex={-1} className={styles.main}>
          {screen}
        </main>
        <ToastHost />
        <LiveRegion />
      </div>
    );
  }

  return (
    <div className={styles.app}>
      <Snowfall enabled={snowEnabled(shown, state.phase)} />
      <Header atHome={shown === 'landing'} onOpenSettings={() => setSettingsOpen(true)} />
      <main ref={mainRef} id="main" tabIndex={-1} className={styles.main}>
        {screen}
      </main>
      <SettingsSheet open={settingsVisible} onClose={() => setSettingsOpen(false)} />
      <Sheet open={helpVisible} onClose={() => setHelpOpen(false)} title="Keyboard shortcuts">
        <ShortcutsList />
      </Sheet>
      <ToastHost />
      <LiveRegion />
    </div>
  );
}
