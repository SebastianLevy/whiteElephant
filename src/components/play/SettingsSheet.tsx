import { useId, useRef, useState, type ReactNode } from 'react';
import { describeRules } from '../../engine/rules';
import { playerName } from '../../engine/selectors';
import type { Rules } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { navigate } from '../../hooks/useHashRoute';
import { COPY, plural } from '../../lib/copy';
import { canBuzz } from '../../lib/haptics';
import { downloadJson } from '../../lib/share';
import { useGame, useStore } from '../../store/gameStore';
import { DECISION_TIMER_OPTIONS, setPrefs, usePrefs, type Prefs } from '../../store/prefs';
import { Button } from '../common/Button';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Disclosure } from '../common/Disclosure';
import { Segmented } from '../common/Segmented';
import { Sheet } from '../common/Sheet';
import { Toggle } from '../common/Toggle';
import { useToast } from '../common/Toast';
import type { SettingsSheetProps } from '../contracts';
import { HouseRulesPanel } from '../game/HouseRulesPanel';
import { ShortcutsList } from './ShortcutsList';
import { openTvWindow } from './tvWindow';
import { useGameDispatch } from './useGameDispatch';
import styles from './SettingsSheet.module.css';

type TimerChoice = 'off' | `${number}`;

function timerLabel(sec: number): string {
  return sec % 60 === 0 ? `${sec / 60} min` : `${sec}s`;
}

/** "Office Swap" → "office-swap"; '' → "game". */
function slug(title: string): string {
  return (
    title
      .toLocaleLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'game'
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h3 id={id} className={styles.sectionTitle}>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Choice<T extends string>({
  title,
  options,
  value,
  onChange,
  note,
}: {
  title: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  note?: string;
}) {
  return (
    <div className={styles.choice}>
      <p className={styles.choiceTitle} aria-hidden="true">
        {title}
      </p>
      <Segmented label={title} options={options} value={value} onChange={onChange} />
      {note ? <p className={styles.note}>{note}</p> : null}
    </div>
  );
}

/**
 * Settings (§5.5; mounted by App): look and feel, house rules, the TV window and Presenter mode,
 * backup download and import, a new game, and the keyboard shortcuts.
 */
export function SettingsSheet({ open, onClose }: SettingsSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Settings">
      {open ? <SettingsBody onClose={onClose} /> : null}
    </Sheet>
  );
}

function SettingsBody({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const snap = useGame();
  const prefs = usePrefs();
  const toast = useToast();
  const say = useAnnounce();
  const dispatch = useGameDispatch();
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<'newGame' | 'import' | null>(null);
  const [pendingImport, setPendingImport] = useState<string | null>(null);

  const { state, role, storageWarning } = snap;
  const follower = role === 'follower';
  const firstName = playerName(state, state.order[0]) || undefined;
  const started = state.phase !== 'setup';
  // Only a started game is archived (archiveDoc skips setup docs), so say what really happens.
  const importNote = started
    ? 'The current game is kept in Past games.'
    : state.order.length > 0
      ? `The ${plural(state.order.length, 'player')} you've added will be cleared.`
      : 'It replaces the current setup.';

  const set = (p: Partial<Prefs>) => setPrefs(p);
  const notify = (message: string) => {
    toast.show({ message });
    say(message);
  };

  const download = () => {
    const date = new Date().toISOString().slice(0, 10);
    downloadJson(`white-elephant-${slug(state.title)}-${date}.json`, store.exportJson());
  };

  const onRules = (partial: Partial<Rules>) => {
    dispatch({ type: 'SET_RULES', rules: partial });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setPendingImport(text);
      setConfirm('import');
    } catch {
      notify(COPY.importFailed);
    }
  };

  const doImport = () => {
    const json = pendingImport;
    setConfirm(null);
    setPendingImport(null);
    if (json === null) return;
    const r = store.importJson(json);
    if (!r.ok) {
      notify(r.error.code === 'NOT_CONTROLLER' ? r.error.message : COPY.importFailed);
      return;
    }
    notify('Backup restored.');
    onClose();
  };

  const timerValue: TimerChoice = prefs.decisionTimerSec === null ? 'off' : `${prefs.decisionTimerSec}`;

  return (
    <div className={styles.body}>
      {follower ? (
        <div className={styles.follower}>
          <p>{COPY.followerBanner}. Changes to the game are made there.</p>
          <Button variant="secondary" onClick={() => store.takeControl()}>
            {COPY.takeOver}
          </Button>
        </div>
      ) : null}

      <Section title="Look and feel">
        <Choice
          title="Theme"
          value={prefs.themeMode}
          onChange={(v) => set({ themeMode: v })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
        <Choice
          title="Motion"
          value={prefs.motion}
          onChange={(v) => set({ motion: v })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'reduce', label: 'Reduced' },
            { value: 'full', label: 'Full' },
          ]}
        />
        <div className={styles.toggles}>
          <Toggle
            label="Snow"
            description="On the welcome screen and the TV, before and after the game."
            checked={prefs.snow}
            onChange={(v) => set({ snow: v })}
          />
          <Toggle label="Sound" description="A soft chime when a gift freezes." checked={prefs.sound} onChange={(v) => set({ sound: v })} />
          {canBuzz() ? (
            <Toggle label="Haptics" description="A little buzz on every steal." checked={prefs.haptics} onChange={(v) => set({ haptics: v })} />
          ) : null}
        </div>
        <Choice<TimerChoice>
          title="Decision timer"
          value={timerValue}
          onChange={(v) => set({ decisionTimerSec: v === 'off' ? null : Number(v) })}
          options={[
            { value: 'off', label: 'Off' },
            ...DECISION_TIMER_OPTIONS.map((s) => ({ value: `${s}` as TimerChoice, label: timerLabel(s) })),
          ]}
          note="A countdown in the banner for each decision. It never acts on its own."
        />
      </Section>

      <Section title="House rules">
        {state.phase === 'done' ? (
          <>
            <ul className={styles.rulesList}>
              {describeRules(state.rules, firstName).map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <p className={styles.note}>The game is over, so the rules are settled.</p>
          </>
        ) : follower ? (
          <p className={styles.note}>{describeRules(state.rules, firstName).join(' · ')}</p>
        ) : (
          <HouseRulesPanel rules={state.rules} phase={state.phase} onChange={onRules} {...(firstName ? { firstPlayerName: firstName } : {})} />
        )}
      </Section>

      <Section title="TV">
        <Button variant="secondary" icon="tv" onClick={openTvWindow}>
          Open TV window
        </Button>
        <p className={styles.note}>{COPY.tvSyncExplainer}</p>
        <div className={styles.toggles}>
          <Toggle
            label="Presenter mode"
            description="The TV layout on this screen, with your controls. For a laptop mirrored to a TV."
            checked={prefs.presenter}
            onChange={(v) => set({ presenter: v })}
          />
        </div>
        <Choice
          title="TV screen"
          value={prefs.tvScreen}
          onChange={(v) => set({ tvScreen: v })}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light (projector)' },
          ]}
        />
      </Section>

      <Section title="Backup">
        {storageWarning ? <p className={styles.warning}>{storageWarning}</p> : null}
        <div className={styles.row}>
          <Button variant="secondary" icon="arrow-down" onClick={download}>
            Download backup (JSON)
          </Button>
          <Button
            variant="secondary"
            icon="arrow-up"
            aria-disabled={follower || undefined}
            onClick={() => {
              if (follower) {
                notify(`${COPY.followerBanner}. ${COPY.takeOver} to import.`);
                return;
              }
              fileRef.current?.click();
            }}
          >
            Import backup
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </Section>

      <Section title="New game">
        <p className={styles.note}>
          {started ? 'This game moves to Past games, so you can look back at it later.' : 'Start over with a clean slate.'}
        </p>
        <div className={styles.row}>
          <Button
            variant="danger"
            icon="plus"
            aria-disabled={follower || undefined}
            onClick={() => {
              if (follower) {
                notify(`${COPY.followerBanner}. ${COPY.takeOver} to start a new game.`);
                return;
              }
              setConfirm('newGame');
            }}
          >
            New game
          </Button>
        </div>
      </Section>

      <Disclosure summary="Keyboard shortcuts">
        <ShortcutsList />
      </Disclosure>

      <ConfirmDialog
        open={confirm === 'newGame'}
        danger
        title="Start a new game?"
        body={started ? 'This game moves to Past games.' : 'Everything entered so far is cleared.'}
        extra={
          started ? (
            <Button variant="secondary" icon="arrow-down" onClick={download}>
              Download backup first
            </Button>
          ) : undefined
        }
        confirmLabel="New game"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          store.newGame();
          onClose();
          navigate('landing');
        }}
      />
      <ConfirmDialog
        open={confirm === 'import'}
        danger
        title="Replace this game with the backup?"
        body={importNote}
        confirmLabel="Import"
        onCancel={() => {
          setConfirm(null);
          setPendingImport(null);
        }}
        onConfirm={doImport}
      />
    </div>
  );
}
