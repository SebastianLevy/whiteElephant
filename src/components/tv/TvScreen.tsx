import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from 'react';
import { bannerCopy } from '../../engine/narrate';
import { actorId, holdings, playerName, progress } from '../../engine/selectors';
import type { GameState } from '../../engine/types';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useRootAttributes } from '../../hooks/useRootAttributes';
import { useWakeLock } from '../../hooks/useWakeLock';
import { COPY, plural } from '../../lib/copy';
import { useGame } from '../../store/gameStore';
import { usePrefs } from '../../store/prefs';
import { Avatar } from '../common/Avatar';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import { Sparkle } from '../common/Sparkle';
import { GiftGrid } from '../game/GiftGrid';
import { PlayerBoard } from '../game/PlayerBoard';
import { RulesStrip } from '../game/RulesStrip';
import { TurnBanner } from '../game/TurnBanner';
import { Awards } from '../recap/Awards';
import { TvTicker } from './TvTicker';
import styles from './TvScreen.module.css';

type Density = 'roomy' | 'cozy' | 'compact';
const DENSITIES: readonly Density[] = ['roomy', 'cozy', 'compact'];

/**
 * §5.6: roomy (≤ 12 rows), cozy (≤ 18), compact (more). Returns an index into DENSITIES.
 * Width counts too: 3 board columns at 150% leave each holder and gift a sliver ("H…", "Bar…"), so
 * 3 columns are at least cozy, and the done screen's awards column takes them one step further.
 * (The overflow check below only sees vertical overflow; ellipsis never overflows.)
 */
export function densityIndex(rows: number, cols: number = columnsFor(rows), done: boolean = false): number {
  let i = rows <= 12 ? 0 : rows <= 18 ? 1 : 2;
  if (cols >= 3) i = Math.max(i, 1);
  if (done && cols >= 3) i += 1;
  return Math.min(i, DENSITIES.length - 1);
}

/** §5.6: 2 columns up to 10 players, else 3. */
function columnsFor(rows: number): number {
  return rows <= 10 ? 2 : 3;
}

const IDLE_MS = 3000;

// ---------- Fullscreen ----------

function fullscreenSupported(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.fullscreenEnabled === true &&
    typeof document.documentElement.requestFullscreen === 'function'
  );
}

function subscribeFullscreen(cb: () => void): () => void {
  document.addEventListener('fullscreenchange', cb);
  return () => document.removeEventListener('fullscreenchange', cb);
}

const isFullscreen = (): boolean => typeof document !== 'undefined' && document.fullscreenElement != null;

function toggleFullscreen(): void {
  if (!fullscreenSupported()) return;
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

function exitFullscreen(): void {
  if (typeof document !== 'undefined' && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}

// ---------- Media queries ----------

const TOUCH_QUERY = '(hover: none) and (pointer: coarse)';

function subscribeTouch(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(TOUCH_QUERY);
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', cb);
    return () => mq.removeEventListener('change', cb);
  }
  return () => {};
}

const isTouch = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(TOUCH_QUERY).matches;

/** Leaves the TV view. A popup closes itself; a tab reloads on the start screen so it can take control again. */
function exitTv(): void {
  exitFullscreen();
  if (window.opener && !window.opener.closed) {
    window.close();
    return;
  }
  // The TV store is a follower for life; reloading lets App create a controller store.
  window.location.hash = '#/';
  window.location.reload();
}

/** True for a while after the mouse moves; false after IDLE_MS of stillness (hides cursor and chrome). */
function useMouseAwake(): boolean {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let timer = window.setTimeout(() => setAwake(false), IDLE_MS);
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      setAwake(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setAwake(false), IDLE_MS);
    };
    window.addEventListener('pointermove', onMove);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);
  return awake;
}

function useViewportKey(): string {
  const [key, setKey] = useState(() => (typeof window === 'undefined' ? '' : `${window.innerWidth}x${window.innerHeight}`));
  useEffect(() => {
    const onResize = () => setKey(`${window.innerWidth}x${window.innerHeight}`);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return key;
}

// ---------- Screen ----------

/**
 * Route #/tv (§5.6): a read-only, room-legible view under a follower store. Player-major board,
 * never scrolls: density steps by player count (and one step further if the board still overflows).
 * Keys: F fullscreen, G board view, Esc leave fullscreen. The only controls are Fullscreen (shown
 * on mouse move) and, on touch screens, Exit TV.
 */
export function TvScreen() {
  const snap = useGame();
  usePrefs(); // applies data-tv-screen (dark / projector light) and follows changes from the host window
  const { state } = snap;
  const [view, setView] = useState<'players' | 'gifts'>('players');

  const rows = useMemo(() => (state.phase === 'setup' ? state.order.length : holdings(state).length), [state]);
  const cols = columnsFor(rows);

  // Density: by row count, tightened one step at a time while the middle still overflows.
  const viewport = useViewportKey();
  const fitKey = `${rows}|${state.phase}|${view}|${viewport}`;
  const [fit, setFit] = useState({ key: fitKey, extra: 0 });
  const extra = fit.key === fitKey ? fit.extra : 0;
  const done = state.phase === 'done';
  const index = Math.min(DENSITIES.length - 1, densityIndex(rows, cols, done) + extra);
  const density = DENSITIES[index] ?? 'compact';
  const middleRef = useRef<HTMLDivElement>(null);

  useRootAttributes({ 'data-display': 'tv', 'data-density': density });
  // Declared after useRootAttributes so it measures with the current density already applied.
  useLayoutEffect(() => {
    const el = middleRef.current;
    if (!el || index >= DENSITIES.length - 1) return;
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
      setFit({ key: fitKey, extra: extra + 1 });
    }
    // Bounded: `extra` only grows until the tightest density, and resets when fitKey changes.
  }, [fitKey, extra, index, state]);
  useWakeLock(true);

  const fsSupported = fullscreenSupported();
  const fullscreen = useSyncExternalStore(subscribeFullscreen, isFullscreen, () => false);
  const touch = useSyncExternalStore(subscribeTouch, isTouch, () => false);
  const awake = useMouseAwake();

  const toggleView = useCallback(() => setView((v) => (v === 'players' ? 'gifts' : 'players')), []);
  useHotkeys({ f: toggleFullscreen, g: toggleView, Escape: exitFullscreen });

  return (
    <div className={styles.tv} data-awake={awake || undefined} data-touch={touch || undefined} data-phase={state.phase}>
      <h1 className="visually-hidden">{state.title || COPY.appName} on TV</h1>
      {state.phase === 'setup' ? (
        <SetupView state={state} cols={cols} middleRef={middleRef} />
      ) : (
        <GameView state={state} view={view} middleRef={middleRef} />
      )}

      <Sparkle play={state.phase === 'done'} />

      <div className={styles.chrome}>
        {touch ? (
          <Button variant="secondary" icon="x" onClick={exitTv}>
            Exit TV
          </Button>
        ) : fsSupported ? (
          <Button variant="secondary" icon="expand" onClick={toggleFullscreen}>
            {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

interface ViewProps {
  state: GameState;
  cols: number;
  middleRef: RefObject<HTMLDivElement | null>;
}

function SetupView({ state, cols, middleRef }: ViewProps) {
  const copy = useMemo(() => bannerCopy(state), [state]);
  const players = useMemo(() => state.order.flatMap((id) => (state.players[id] ? [state.players[id]] : [])), [state]);
  return (
    <>
      <header className={styles.setupHero} data-surface="dark">
        <p className={styles.setupTitle}>{copy.name}</p>
        <p className={`${styles.ready} font-display`}>Getting ready…</p>
        <p className={styles.setupCounts}>{copy.hint}</p>
      </header>
      <div ref={middleRef} className={styles.middle}>
        {players.length > 0 ? (
          <ol
            role="list"
            className={styles.roster}
            style={{ '--tv-cols': cols, '--tv-rows': Math.ceil(players.length / cols) } as CSSProperties}
            aria-label="Turn order"
          >
            {players.map((p, i) => (
              <li key={p.id} className={styles.rosterRow}>
                <span className={`${styles.position} tnum`}>{i + 1}</span>
                <Avatar name={p.name} size="tv" />
                <span className={`${styles.rosterName} truncate`}>{p.name}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.empty}>Players will appear here as they're added.</p>
        )}
      </div>
      <footer className={styles.bottom}>
        <RulesStrip rules={state.rules} size="tv" {...firstName(state)} />
      </footer>
    </>
  );
}

function GameView({ state, view, middleRef }: Omit<ViewProps, 'cols'> & { view: 'players' | 'gifts' }) {
  const snap = useGame();
  const prefs = usePrefs();
  const copy = useMemo(() => bannerCopy(state), [state]);
  const counts = useMemo(() => progress(state), [state]);
  const stealPhase = state.phase === 'playing' || state.phase === 'final';
  const done = state.phase === 'done';

  // Replay the banner overline on a forward steal or swap (never on undo, rewind or load).
  const { change, lastMove } = snap;
  const dramatic =
    change.forward &&
    (change.kind === 'apply' || change.kind === 'redo' || change.kind === 'sync') &&
    lastMove !== null &&
    (lastMove.kind === 'steal' || lastMove.kind === 'finalSwap');
  const animateKey = dramatic ? lastMove.seq : null;

  const timerSec = prefs.decisionTimerSec;
  const timer =
    stealPhase && timerSec !== null ? (
      <TvTimer key={`${actorId(state) ?? ''}|${state.moves.length}|${snap.doc.cursor}`} seconds={timerSec} />
    ) : undefined;

  let progressText = '';
  if (state.phase === 'playing') progressText = `${counts.wrappedLeft} still wrapped`;
  else if (state.phase === 'final') progressText = counts.wrappedLeft > 0 ? `${plural(counts.wrappedLeft, 'spare gift')} still wrapped` : 'Every gift is open';
  else if (done && counts.wrappedLeft > 0) progressText = `Still under the tree: ${plural(counts.wrappedLeft, 'gift')}`;

  return (
    <>
      <header className={styles.top}>
        <TurnBanner copy={copy} size="tv" right={timer} animateKey={animateKey} />
        <div className={styles.strip}>
          {progressText ? <p className={`${styles.progress} tnum`}>{progressText}</p> : null}
          {done ? null : (
            <div className={styles.rules}>
              <RulesStrip rules={state.rules} size="tv" {...firstName(state)} />
            </div>
          )}
        </div>
      </header>

      <div ref={middleRef} className={styles.middle} data-done={done || undefined}>
        {/* PlayerBoard lays out its own TV columns (2 up to 10 players, else 3). */}
        <div className={styles.board}>
          {view === 'players' ? (
            <PlayerBoard state={state} size="tv" dimIneligible={stealPhase} />
          ) : (
            <GiftGrid state={state} size="tv" showWrappedDescriptions={false} dimIneligible={stealPhase} />
          )}
        </div>
        {done ? (
          <aside className={styles.awards}>
            <Awards state={state} size="tv" />
          </aside>
        ) : null}
      </div>

      <footer className={styles.bottom}>
        <TvTicker state={state} />
      </footer>
    </>
  );
}

function firstName(state: GameState): { firstPlayerName?: string } {
  const name = playerName(state, state.order[0]);
  return name ? { firstPlayerName: name } : {};
}

/**
 * Display-only decision timer (P2, §5.5): restarts whenever its key (actor, moves, cursor) changes,
 * counts down from prefs.decisionTimerSec, and shows "Time's up!" at zero. It takes no action and,
 * unlike the host's timer, never chimes (the host window does).
 */
function TvTimer({ seconds }: { seconds: number }) {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  const left = Math.max(0, seconds - Math.floor((now - start) / 1000));
  const expired = left === 0;

  useEffect(() => {
    if (expired) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [expired]);

  if (expired) {
    return (
      <span className={styles.timer} data-expired="">
        <Icon name="clock" size={28} />
        <span>Time's up!</span>
      </span>
    );
  }
  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');
  return (
    <span className={`${styles.timer} tnum`}>
      <Icon name="clock" size={28} />
      <span>
        {m}:{s}
      </span>
    </span>
  );
}
