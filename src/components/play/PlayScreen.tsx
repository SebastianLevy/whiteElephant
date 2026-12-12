import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { bannerCopy, cantStealText, describeEvent } from '../../engine/narrate';
import {
  actorId,
  canDefer,
  canSteal,
  openChoices,
  playerName,
  unnamedGifts,
} from '../../engine/selectors';
import type { GameDoc, GameEvent, GiftId } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { navigate } from '../../hooks/useHashRoute';
import { isTypingTarget, useHotkeys } from '../../hooks/useHotkeys';
import { useMotionOK } from '../../hooks/useMotionOK';
import { useRootAttributes } from '../../hooks/useRootAttributes';
import { useWakeLock } from '../../hooks/useWakeLock';
import { COPY } from '../../lib/copy';
import { useGame, useStore } from '../../store/gameStore';
import { setPrefs, usePrefs } from '../../store/prefs';
import { Segmented } from '../common/Segmented';
import { Sheet } from '../common/Sheet';
import { useToast } from '../common/Toast';
import type { MenuItem, Size } from '../contracts';
import { GiftGrid } from '../game/GiftGrid';
import { MoveTimeline } from '../game/MoveTimeline';
import { PlayerBoard } from '../game/PlayerBoard';
import { RulesStrip } from '../game/RulesStrip';
import { TurnBanner } from '../game/TurnBanner';
import { ActionBar } from './ActionBar';
import { DecisionTimer } from './DecisionTimer';
import { GiftDetailSheet } from './GiftDetailSheet';
import { HistoryDrawer } from './HistoryDrawer';
import { JoinSheet } from './JoinSheet';
import { NamePrompt, type GiftNameEdit } from './NamePrompt';
import { ShortcutsList } from './ShortcutsList';
import { StealFx } from './StealFx';
import { StealSheet } from './StealSheet';
import { useGameDispatch } from './useGameDispatch';
import { FINE_POINTER_QUERY, useMediaQuery, WIDE_QUERY, XWIDE_QUERY } from './useMediaQuery';
import { useMoveFx } from './useMoveFx';
import { WrappedPicker } from './WrappedPicker';
import styles from './PlayScreen.module.css';

// ---------- Local UI state (§5.5) ----------

type SheetName = 'open' | 'steal' | 'detail' | 'history' | 'join' | 'leave' | 'help';

interface UiState {
  sheet: SheetName | null;
  detailGiftId?: GiftId;
  /** Gifts the host chose to name "Later". */
  nameDismissed: GiftId[];
  /** ≥ 1280px: the history column (open by default). */
  historyPanel: boolean;
}

type UiAction =
  | { type: 'show'; sheet: Exclude<SheetName, 'detail'> }
  | { type: 'detail'; giftId: GiftId }
  | { type: 'close' }
  | { type: 'dismissName'; giftId: GiftId }
  | { type: 'resetDismissed' }
  | { type: 'toggleHistoryPanel' };

const INITIAL_UI: UiState = { sheet: null, nameDismissed: [], historyPanel: true };

function uiReducer(s: UiState, a: UiAction): UiState {
  switch (a.type) {
    case 'show':
      return { ...s, sheet: a.sheet };
    case 'detail':
      return { ...s, sheet: 'detail', detailGiftId: a.giftId };
    case 'close':
      return s.sheet === null ? s : { sheet: null, nameDismissed: s.nameDismissed, historyPanel: s.historyPanel };
    case 'dismissName':
      return s.nameDismissed.includes(a.giftId) ? s : { ...s, nameDismissed: [...s.nameDismissed, a.giftId] };
    case 'resetDismissed':
      return s.nameDismissed.length === 0 ? s : { ...s, nameDismissed: [] };
    case 'toggleHistoryPanel':
      return { ...s, historyPanel: !s.historyPanel };
  }
}

const FOLLOW_GRACE_MS = 3000;
const PRESENTER_IDLE_MS = 4000;
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);

/**
 * Where "Rewind to here" on the move at `eventIndex` rewinds to: just after that move, keeping the
 * gift edits that directly follow it (naming a gift is its own EDIT_GIFT right after the OPEN). The
 * History row narrates with those names ("Bo opened Hat."), so rewinding must not strip them.
 * Never past the current cursor.
 */
export function rewindTarget(doc: Pick<GameDoc, 'events' | 'cursor'>, eventIndex: number): number {
  let target = eventIndex + 1;
  while (target < doc.cursor && doc.events[target]?.type === 'EDIT_GIFT') target++;
  return target;
}

/** A modal is up somewhere (a sheet, a dialog, App's Settings): Play's single-key shortcuts stand down. */
function modalOpen(): boolean {
  return typeof document !== 'undefined' && document.querySelector('dialog[open]') !== null;
}

/**
 * Route #/play (§5.5): the screen the host runs the party from. The banner always says who acts and
 * what they can do; Open is one tap; Steal opens the StealSheet; Undo names exactly what it undoes.
 * Takes no props: reads the store and prefs, owns its sheets and hotkeys (O S N H P Esc, Undo/Redo).
 */
export function PlayScreen() {
  const store = useStore();
  const snap = useGame();
  const prefs = usePrefs();
  const toast = useToast();
  const say = useAnnounce();
  const dispatch = useGameDispatch();
  const motionOK = useMotionOK();
  const wide = useMediaQuery(WIDE_QUERY);
  const xwide = useMediaQuery(XWIDE_QUERY);
  const fine = useMediaQuery(FINE_POINTER_QUERY);
  const [ui, send] = useReducer(uiReducer, INITIAL_UI);

  const { state, doc } = snap;
  const phase = state.phase;
  const live = phase === 'playing' || phase === 'final';
  const presenter = prefs.presenter;
  const size: Size = presenter ? 'tv' : 'md';

  useRootAttributes({ 'data-display': presenter ? 'tv' : null, 'data-presenter': presenter ? '' : null });
  useWakeLock(live);

  const { fx, bannerKey } = useMoveFx(snap);
  const copy = useMemo(() => bannerCopy(state), [state]);
  const actor = actorId(state);
  const steal = useMemo(() => canSteal(state), [state]);
  const stealBlocked = useMemo(
    () => (phase !== 'playing' || steal.ok ? null : (cantStealText(state) ?? COPY.nothingToSteal)),
    [state, phase, steal],
  );
  const unnamed = useMemo(() => unnamedGifts(state), [state]);
  const pending = unnamed.filter((g) => !ui.nameDismissed.includes(g.id));
  const nameTarget = phase === 'setup' ? null : (pending[0] ?? null);

  const boardRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const focusNameNext = useRef(false);
  /** NamePrompt closed (Save / Later) with focus inside it: where focus goes next (WCAG 2.4.3). */
  const refocusAfterName = useRef(false);
  /** "Why can't I?" toasts: they belong to this moment and go when the turn moves on. */
  const reasonToasts = useRef<number[]>([]);

  // ---------- Actions ----------

  const close = () => send({ type: 'close' });

  const explain = (text: string) => {
    reasonToasts.current.push(toast.show({ message: text }));
    say(text);
  };

  // A reason toast is stale once someone else is up or a move happened: don't leave it covering the board.
  const turnKey = `${actor ?? ''}:${state.moves.length}`;
  useEffect(() => {
    return () => {
      for (const id of reasonToasts.current) toast.dismiss(id);
      reasonToasts.current = [];
    };
  }, [turnKey, toast]);

  const openGift = () => {
    if (phase !== 'playing') return;
    const choices = openChoices(state);
    if (choices.showPicker) {
      send({ type: 'show', sheet: 'open' });
      return;
    }
    if (choices.defaultGiftId) dispatch({ type: 'OPEN', giftId: choices.defaultGiftId });
  };

  const startSteal = () => {
    if (!live) return;
    if (!steal.ok) {
      explain(stealBlocked ?? cantStealText(state) ?? COPY.nothingToSteal);
      return;
    }
    send({ type: 'show', sheet: 'steal' });
  };

  const take = (giftId: GiftId) => {
    const e: GameEvent = phase === 'final' ? { type: 'FINAL_SWAP', giftId } : { type: 'STEAL', giftId };
    dispatch(e);
    close();
  };

  const pickWrapped = (giftId: GiftId) => {
    dispatch({ type: 'OPEN', giftId });
    close();
  };

  const undo = () => {
    const r = store.undo();
    if (!r.ok && r.error.code !== 'NOTHING_TO_UNDO') explain(r.error.message);
  };
  const redo = () => {
    const r = store.redo();
    if (!r.ok && r.error.code !== 'NOTHING_TO_REDO') explain(r.error.message);
  };
  const rewind = (eventIndex: number) => {
    const r = store.rewindTo(rewindTarget(store.getSnapshot().doc, eventIndex));
    if (!r.ok) explain(r.error.message);
  };
  const redoNext = snap.canRedo ? doc.events[doc.cursor] : undefined;

  const showHistory = () => {
    if (xwide && !presenter) send({ type: 'toggleHistoryPanel' });
    else send({ type: 'show', sheet: 'history' });
  };

  const togglePresenter = () => setPrefs({ presenter: !presenter });

  const nameHasFocus = () => document.activeElement?.closest('[data-name-prompt]') != null;
  const saveName = (giftId: GiftId, edit: GiftNameEdit) => {
    refocusAfterName.current = nameHasFocus();
    dispatch({ type: 'EDIT_GIFT', giftId, ...edit });
  };
  const laterName = (giftId: GiftId) => {
    refocusAfterName.current = nameHasFocus();
    send({ type: 'dismissName', giftId });
  };

  const focusName = () => {
    if (nameTarget) {
      nameInputRef.current?.focus();
      return;
    }
    if (unnamed.length > 0) {
      focusNameNext.current = true;
      send({ type: 'resetDismissed' });
    }
  };

  useEffect(() => {
    if (focusNameNext.current && nameTarget) {
      focusNameNext.current = false;
      nameInputRef.current?.focus();
    }
    // The prompt that had focus is gone: carry on with the next unnamed gift, else the main action.
    if (refocusAfterName.current) {
      refocusAfterName.current = false;
      if (!nameHasFocus()) {
        if (nameTarget) nameInputRef.current?.focus();
        else document.querySelector<HTMLElement>('[data-primary-action]')?.focus();
      }
    }
  });

  // Keyboard focus must not hide under the sticky banner (WCAG 2.4.11): html's scroll-padding-top
  // reads --banner-h. 0 when the banner isn't sticky (short landscape screens).
  useLayoutEffect(() => {
    const el = topRef.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => {
      const sticky = getComputedStyle(el).position === 'sticky';
      root.style.setProperty('--banner-h', `${sticky ? Math.ceil(el.getBoundingClientRect().height) : 0}px`);
    };
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--banner-h');
    };
  }, []);

  // ---------- Overflow menu ----------

  const menuItems: MenuItem[] = [];
  if (phase === 'playing' && canDefer(state)) {
    menuItems.push({ label: 'Not here? Skip for now', onSelect: () => dispatch({ type: 'DEFER_TURN' }) });
  }
  if (phase === 'playing') {
    menuItems.push({ label: 'Someone just arrived', onSelect: () => send({ type: 'show', sheet: 'join' }) });
    menuItems.push({ label: 'A gift just arrived', onSelect: () => dispatch({ type: 'ADD_GIFT' }) });
  }
  if (live) menuItems.push({ label: "Someone's leaving…", onSelect: () => send({ type: 'show', sheet: 'leave' }) });
  if (phase === 'final') menuItems.push({ label: 'End game now', danger: true, onSelect: () => dispatch({ type: 'END_GAME' }) });
  // Redo lives here too: touch hosts have no Shift+Cmd+Z, and History's confirm promises "You can redo."
  if (redoNext) menuItems.push({ label: `Redo ${describeEvent(state, redoNext)}`, onSelect: () => redo() });
  menuItems.push({ label: 'History', onSelect: showHistory });
  menuItems.push({ label: 'Presenter mode', checked: presenter, onSelect: togglePresenter });
  if (fine) menuItems.push({ label: 'Keyboard shortcuts', onSelect: () => send({ type: 'show', sheet: 'help' }) });

  // ---------- Hotkeys (§5.5; Undo/Redo too, so Play works on its own) ----------

  const sheetOpen = ui.sheet !== null;
  useHotkeys(
    {
      o: (e) => {
        if (sheetOpen || modalOpen()) return;
        e.preventDefault();
        openGift();
      },
      s: (e) => {
        if (sheetOpen || modalOpen()) return;
        e.preventDefault();
        startSteal();
      },
      n: (e) => {
        if (sheetOpen || modalOpen()) return;
        e.preventDefault();
        focusName();
      },
      h: (e) => {
        if (sheetOpen || modalOpen()) return;
        e.preventDefault();
        showHistory();
      },
      p: (e) => {
        if (sheetOpen || modalOpen()) return;
        e.preventDefault();
        togglePresenter();
      },
      Escape: () => {
        if (sheetOpen) close();
      },
      'mod+z': (e) => {
        if (modalOpen()) return;
        e.preventDefault();
        undo();
      },
      'mod+shift+z': (e) => {
        if (modalOpen()) return;
        e.preventDefault();
        redo();
      },
      'ctrl+y': (e) => {
        if (modalOpen()) return;
        e.preventDefault();
        redo();
      },
    },
    phase !== 'setup',
  );

  // ---------- Board follows the actor (§5.5), unless the host scrolled in the last 3s ----------

  const lastUserScroll = useRef(0);
  useEffect(() => {
    const mark = () => {
      lastUserScroll.current = Date.now();
    };
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key) && !isTypingTarget(e.target)) mark();
    };
    window.addEventListener('wheel', mark, { passive: true });
    window.addEventListener('touchmove', mark, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', mark);
      window.removeEventListener('touchmove', mark);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Runs only when the actor changes; the motion preference is read at that moment.
  const smoothScroll = useRef(motionOK);
  useEffect(() => {
    smoothScroll.current = motionOK;
  }, [motionOK]);
  useEffect(() => {
    if (!actor || Date.now() - lastUserScroll.current < FOLLOW_GRACE_MS) return;
    const row = boardRef.current?.querySelector<HTMLElement>('[data-board="players"] [aria-current="true"]');
    row?.scrollIntoView({ block: 'nearest', behavior: smoothScroll.current ? 'smooth' : 'instant' });
  }, [actor]);

  // ---------- Presenter: the action bar fades after 4s idle on a mouse ----------

  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!presenter || !fine) return;
    let timer = window.setTimeout(() => setIdle(true), PRESENTER_IDLE_MS);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), PRESENTER_IDLE_MS);
    };
    window.addEventListener('mousemove', wake);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [presenter, fine]);
  const barIdle = presenter && fine && idle;

  // ---------- Pieces ----------

  const timer =
    prefs.decisionTimerSec !== null && live ? (
      <DecisionTimer
        seconds={prefs.decisionTimerSec}
        resetKey={`${actor ?? ''}:${state.moves.length}:${doc.cursor}`}
        size={size}
        sound={prefs.sound}
      />
    ) : null;

  const actionBar = (layout: 'bar' | 'toolbar') => (
    <ActionBar
      state={state}
      layout={layout}
      canUndo={snap.canUndo}
      undoLabel={snap.undoLabel}
      onUndo={undo}
      onOpen={openGift}
      onSteal={startSteal}
      onKeep={() => dispatch({ type: 'FINAL_KEEP' })}
      onRecap={() => navigate('recap')}
      onSetup={() => navigate('setup')}
      stealBlocked={stealBlocked}
      canSwap={phase === 'final' && steal.ok}
      menuItems={menuItems}
      idle={barIdle}
    />
  );

  const showDetail = (giftId: GiftId) => send({ type: 'detail', giftId });
  const players = <PlayerBoard state={state} size={size} onGiftClick={showDetail} />;
  const gifts = <GiftGrid state={state} size={size} showWrappedDescriptions={false} onGiftClick={showDetail} />;
  const firstName = playerName(state, state.order[0]) || undefined;
  const historyColumn = wide && xwide && ui.historyPanel && !presenter;

  return (
    <div className={styles.screen} data-layout={wide ? 'wide' : 'phone'} data-presenter={presenter || undefined}>
      {/* Every screen owns its h1 (App's header title is not a heading); the banner name is the h2. */}
      <h1 className="visually-hidden">{state.title || COPY.appName}</h1>
      <div className={styles.top} ref={topRef}>
        <TurnBanner copy={copy} size={size} right={timer} animateKey={bannerKey} />
        {wide ? actionBar('toolbar') : null}
      </div>

      <div className={styles.rules}>
        <RulesStrip rules={state.rules} size="md" {...(firstName ? { firstPlayerName: firstName } : {})} />
      </div>

      {nameTarget ? (
        <NamePrompt
          key={nameTarget.id}
          state={state}
          gift={nameTarget}
          moreCount={pending.length - 1}
          autoFocus={fine}
          inputRef={nameInputRef}
          onSave={(edit) => saveName(nameTarget.id, edit)}
          onLater={() => laterName(nameTarget.id)}
        />
      ) : null}

      <div className={styles.body} ref={boardRef} data-history={historyColumn || undefined}>
        {wide ? (
          <>
            <section className={styles.col} aria-label="Players">
              {players}
            </section>
            {presenter ? null : (
              <section className={styles.col} aria-label="Gifts">
                {gifts}
              </section>
            )}
            {historyColumn ? (
              <aside className={`${styles.col} ${styles.history}`} aria-label="History">
                <h2 className={styles.historyTitle}>History</h2>
                <MoveTimeline state={state} onRewind={rewind} />
              </aside>
            ) : null}
          </>
        ) : (
          <>
            <div className={styles.viewSwitch}>
              <Segmented
                label="Board view"
                value={prefs.boardView}
                onChange={(v) => setPrefs({ boardView: v })}
                options={[
                  { value: 'players', label: 'By player' },
                  { value: 'gifts', label: 'By gift' },
                ]}
              />
            </div>
            {prefs.boardView === 'gifts' ? gifts : players}
          </>
        )}
      </div>

      {!wide ? actionBar('bar') : null}

      <WrappedPicker open={ui.sheet === 'open'} onClose={close} state={state} onPick={pickWrapped} />
      <StealSheet open={ui.sheet === 'steal'} onClose={close} state={state} finePointer={fine} onPick={take} />
      <GiftDetailSheet
        giftId={ui.sheet === 'detail' ? (ui.detailGiftId ?? null) : null}
        onClose={close}
        state={state}
        dispatch={dispatch}
        onTake={take}
      />
      <HistoryDrawer open={ui.sheet === 'history'} onClose={close} state={state} onRewind={rewind} />
      <JoinSheet
        mode={ui.sheet === 'join' ? 'join' : ui.sheet === 'leave' ? 'leave' : null}
        onClose={close}
        state={state}
        dispatch={dispatch}
        finePointer={fine}
      />
      <Sheet open={ui.sheet === 'help'} onClose={close} title="Keyboard shortcuts">
        <ShortcutsList />
      </Sheet>

      <StealFx fx={fx} state={state} boardRef={boardRef} />
    </div>
  );
}
