import { useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  detectPreset,
  normalizeText,
  progress,
  playerName,
  RULE_PRESETS,
  TITLE_MAX,
  turnLabel,
  type Crew,
  type GameEvent,
  type GameState,
  type Phase,
} from '../../engine';
import { navigate, type Route } from '../../hooks/useHashRoute';
import { COPY, LOAD_NOTICE_TEXT, plural } from '../../lib/copy';
import { greeting } from '../../lib/season';
import { useGame, useStore, type GameStore } from '../../store/gameStore';
import type { ArchiveEntry } from '../../store/persistence';
import { usePrefs } from '../../store/prefs';
import { Button } from '../common/Button';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Icon } from '../common/Icon';
import { useToast } from '../common/Toast';
import { formatDateSafe } from '../recap/recapFormat';
import { defaultTitle } from '../setup/names';
import { GiftArt } from './GiftArt';
import styles from './LandingScreen.module.css';

const FOLLOWER_TOAST = 'This game is open in another tab. Take over to make changes here.';

/** Where a game in this phase lives (§5.1 defaults). */
function routeFor(phase: Phase): Route {
  if (phase === 'setup') return 'setup';
  if (phase === 'done') return 'recap';
  return 'play';
}

/** "Turn 6 of 14 · 8 still wrapped" and friends. */
function resumeMeta(state: GameState): string {
  switch (state.phase) {
    case 'setup':
      return state.order.length === 0 ? 'Setting up · no players yet' : `Setting up · ${plural(state.order.length, 'player')}`;
    case 'playing': {
      const t = turnLabel(state);
      const wrapped = `${progress(state).wrappedLeft} still wrapped`;
      return t ? `Turn ${t.turn} of ${t.of} · ${wrapped}` : wrapped;
    }
    case 'final':
      return `Final swap · ${playerName(state, state.final?.actorId)} is up`;
    case 'done':
      return "Finished · see who went home with what";
  }
}

/** Last year's title with this year's date ("Holiday Swap 2025" → "Holiday Swap 2026"). */
function crewTitle(crew: Crew, year: number): string {
  const title = crew.title.replace(/\b(19|20)\d{2}\b/, String(year)).trim();
  return title || defaultTitle();
}

function crewPreview(crew: Crew): string {
  const shown = crew.names.slice(0, 3).join(', ');
  const more = crew.names.length - 3;
  const who = more > 0 ? `${shown} +${more}` : shown;
  const preset = detectPreset(crew.rules);
  const rules = preset === 'custom' ? 'custom rules' : `${RULE_PRESETS[preset].label} rules`;
  return `${plural(crew.names.length, 'person', 'people')} · ${who} · ${rules}`;
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(file);
  });
}

/** Dispatches follow-up setup events one by one; a rejected one (e.g. unchanged rules) is skipped. */
function dispatchAll(store: GameStore, events: readonly GameEvent[]): void {
  for (const e of events) store.dispatch(e);
}

type Pending =
  | { kind: 'new'; title: string }
  | { kind: 'crew'; crew: Crew }
  | { kind: 'import'; json: string }
  | { kind: 'restore'; entry: ArchiveEntry };

/**
 * Route #/ (§5.2): a seasonal greeting over a line-drawn gift, then Resume / Start a new exchange /
 * Use last year's crew / Import a backup, load notices, and Past games (restore behind a confirm).
 * Snow is App's job (enabled on this route).
 */
export function LandingScreen() {
  const store = useStore();
  const snap = useGame();
  const prefs = usePrefs();
  const toast = useToast();
  const { state, doc } = snap;
  const headingId = useId();
  const titleInputId = useId();
  const pastId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [newTitle, setNewTitle] = useState(() => defaultTitle());
  const [pending, setPending] = useState<Pending | null>(null);

  const [today] = useState(() => new Date());
  const hasGame = doc.cursor > 0;
  const started = state.phase !== 'setup';
  const inProgress = state.phase === 'playing' || state.phase === 'final';
  // Replacing this game loses something only if it's mid-game or has a player list.
  const replacingLosesWork = hasGame && state.phase !== 'done' && (started || state.order.length > 0);
  const gameTitle = state.title || COPY.appName;
  const crew = prefs.lastCrew && prefs.lastCrew.names.length > 0 ? prefs.lastCrew : null;

  const archive = useMemo(
    () => store.listArchive().filter((e) => e.id !== doc.id),
    // The archive only changes when the current doc is replaced (new game, import, restore).
    [store, doc.id],
  );
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }), []);

  const isFollower = (): boolean => {
    if (store.getSnapshot().role !== 'follower') return false;
    toast.show({ message: FOLLOWER_TOAST });
    return true;
  };

  // ---------- Actions ----------

  const startNew = (title: string) => {
    if (hasGame) store.newGame();
    const normalized = normalizeText(title, TITLE_MAX);
    if (normalized !== store.getSnapshot().state.title) store.dispatch({ type: 'SET_TITLE', title: normalized });
    navigate('setup');
  };

  const startWithCrew = (c: Crew) => {
    if (hasGame) store.newGame();
    dispatchAll(store, [
      { type: 'SET_TITLE', title: crewTitle(c, today.getFullYear()) },
      { type: 'SET_RULES', rules: { ...c.rules } },
      ...c.names.map((name): GameEvent => ({ type: 'ADD_PLAYER', name })),
    ]);
    navigate('setup');
  };

  const importBackup = (json: string) => {
    const r = store.importJson(json);
    if (!r.ok) {
      toast.show({ message: r.error.code === 'NOT_CONTROLLER' ? FOLLOWER_TOAST : COPY.importFailed });
      return;
    }
    toast.show({ message: 'Backup imported.' });
    navigate(routeFor(store.getSnapshot().state.phase));
  };

  const restore = (entry: ArchiveEntry) => {
    const r = store.restoreArchive(entry.id);
    if (!r.ok) {
      toast.show({ message: r.error.message });
      return;
    }
    navigate(routeFor(store.getSnapshot().state.phase));
  };

  const run = (p: Pending) => {
    switch (p.kind) {
      case 'new':
        return startNew(p.title);
      case 'crew':
        return startWithCrew(p.crew);
      case 'import':
        return importBackup(p.json);
      case 'restore':
        return restore(p.entry);
    }
  };

  /** New game, crew, import and restore replace the current game: confirm when that loses work. */
  const request = (p: Pending) => {
    if (isFollower()) return;
    const alwaysConfirm = p.kind === 'restore' || (p.kind === 'import' && hasGame);
    if (alwaysConfirm || replacingLosesWork) setPending(p);
    else run(p);
  };

  const onNewSubmit = (e: FormEvent) => {
    e.preventDefault();
    request({ kind: 'new', title: newTitle });
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = ''; // choosing the same file again still fires change
    if (!file) return;
    try {
      request({ kind: 'import', json: await readFileText(file) });
    } catch {
      toast.show({ message: COPY.importFailed });
    }
  };

  // ---------- Confirm copy ----------

  const replaceNote = !hasGame
    ? null
    : started
      ? `"${gameTitle}" will be saved under Past games.`
      : state.order.length > 0
        ? `The ${plural(state.order.length, 'player')} you've added will be cleared.`
        : null;

  const confirm = (() => {
    if (!pending) return null;
    switch (pending.kind) {
      case 'new':
        return { title: 'Start a new exchange?', confirmLabel: 'Start fresh', body: replaceNote };
      case 'crew':
        return { title: "Use last year's crew?", confirmLabel: 'Start with them', body: replaceNote };
      case 'import':
        return { title: 'Import this backup?', confirmLabel: 'Import', body: replaceNote ?? 'It replaces the current game.' };
      case 'restore':
        return {
          title: `Restore ${pending.entry.title || COPY.appName}?`,
          confirmLabel: 'Restore',
          body: replaceNote ?? 'Pick up right where it left off.',
        };
    }
  })();

  return (
    <div className={styles.screen}>
      <div className={styles.content}>
        <header className={styles.hero}>
          <GiftArt className={styles.art} />
          <h1 id={headingId} className={`${styles.greeting} font-display`}>
            {greeting(today)}
          </h1>
          <p className={styles.lede}>Run the white elephant from one phone: who has what, whose turn it is, and what's frozen.</p>
        </header>

        {snap.loadNotice ? (
          <p className={styles.notice} role="note">
            <Icon name="history" size={20} />
            {LOAD_NOTICE_TEXT[snap.loadNotice]}
          </p>
        ) : null}

        <div className={styles.cards}>
          {hasGame ? (
            <button type="button" className={styles.card} data-primary="" onClick={() => navigate(routeFor(state.phase))}>
              <span className={styles.cardIcon} aria-hidden="true">
                <Icon name={inProgress ? 'gift-open' : 'gift'} />
              </span>
              <span className={styles.cardText}>
                <span className={`${styles.cardTitle} gift-name`}>{`Resume ${gameTitle}`}</span>
                <span className={`${styles.cardMeta} tnum`}>{resumeMeta(state)}</span>
              </span>
              <span className={styles.cardChevron} aria-hidden="true">
                <Icon name="chevron" size={20} />
              </span>
            </button>
          ) : null}

          <form className={styles.card} data-form="" onSubmit={onNewSubmit} aria-labelledby={`${titleInputId}-h`}>
            <span className={styles.cardIcon} aria-hidden="true">
              <Icon name="plus" />
            </span>
            <div className={styles.cardText}>
              <h2 id={`${titleInputId}-h`} className={`${styles.cardTitle} gift-name`}>
                Start a new exchange
              </h2>
              <label htmlFor={titleInputId} className={styles.cardMeta}>
                Name it
              </label>
              <div className={styles.newRow}>
                <input
                  id={titleInputId}
                  type="text"
                  value={newTitle}
                  maxLength={TITLE_MAX}
                  autoComplete="off"
                  enterKeyHint="go"
                  onChange={(e) => setNewTitle(e.target.value)}
                />
                <Button type="submit" variant={hasGame ? 'secondary' : 'primary'}>
                  Start
                </Button>
              </div>
            </div>
          </form>

          {crew ? (
            <button type="button" className={styles.card} onClick={() => request({ kind: 'crew', crew })}>
              <span className={styles.cardIcon} aria-hidden="true">
                <Icon name="users" />
              </span>
              <span className={styles.cardText}>
                <span className={`${styles.cardTitle} gift-name`}>Use last year's crew</span>
                <span className={styles.cardMeta}>{crewPreview(crew)}</span>
              </span>
              <span className={styles.cardChevron} aria-hidden="true">
                <Icon name="chevron" size={20} />
              </span>
            </button>
          ) : null}

          <button type="button" className={styles.card} onClick={() => fileRef.current?.click()}>
            <span className={styles.cardIcon} aria-hidden="true">
              <Icon name="history" />
            </span>
            <span className={styles.cardText}>
              <span className={`${styles.cardTitle} gift-name`}>Import a backup</span>
              <span className={styles.cardMeta}>A game file downloaded from Settings or the recap</span>
            </span>
            <span className={styles.cardChevron} aria-hidden="true">
              <Icon name="chevron" size={20} />
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="import-file"
            onChange={onFile}
          />
        </div>

        {archive.length > 0 ? (
          <section className={styles.past} aria-labelledby={pastId}>
            <h2 id={pastId} className={styles.pastTitle}>
              Past games
            </h2>
            <ul className={styles.pastList} role="list">
              {archive.map((entry) => {
                const title = entry.title || COPY.appName;
                return (
                  <li key={entry.id} className={styles.pastRow}>
                    <span className={styles.pastText}>
                      <span className={`${styles.pastName} truncate`}>{title}</span>
                      <span className={styles.pastDate}>{formatDateSafe(dateFormat, entry.createdAt)}</span>
                    </span>
                    <Button
                      variant="ghost"
                      icon="undo"
                      aria-label={`Restore ${title}`}
                      onClick={() => request({ kind: 'restore', entry })}
                    >
                      Restore
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>

      <ConfirmDialog
        open={pending !== null && confirm !== null}
        title={confirm?.title ?? ''}
        body={confirm?.body ?? undefined}
        confirmLabel={confirm?.confirmLabel ?? 'OK'}
        danger={pending?.kind !== 'restore' && state.phase === 'setup' && state.order.length > 0}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const p = pending;
          setPending(null);
          if (p) run(p);
        }}
      />
    </div>
  );
}
