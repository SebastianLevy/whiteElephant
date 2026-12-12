import { useId, useMemo, useState } from 'react';
import { NAME_MAX, normalizeName } from '../../engine/guards';
import { actorId, canAddPlayer, canRemovePlayer, findPlayer, giftDisplayName, heldGift } from '../../engine/selectors';
import type { GameState, PlayerId } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { Button } from '../common/Button';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Sheet } from '../common/Sheet';
import { Toggle } from '../common/Toggle';
import type { GameDispatch } from './useGameDispatch';
import styles from './JoinSheet.module.css';

export type JoinMode = 'join' | 'leave';

export interface JoinSheetProps {
  /** Which flow is open; null = closed. */
  mode: JoinMode | null;
  onClose: () => void;
  state: GameState;
  dispatch: GameDispatch;
  /** Autofocus the name field on fine pointers. */
  finePointer: boolean;
}

/** "Sam" → "Sam 2" (or the next free number), case-insensitive against everyone still on the list. */
function suggestName(name: string, state: GameState): string {
  const taken = new Set(
    Object.values(state.players)
      .filter((p) => p.active || p.leftEarly)
      .map((p) => p.name.toLocaleLowerCase()),
  );
  for (let n = 2; n < 100; n++) {
    const candidate = `${name} ${n}`;
    if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
  }
  return `${name} 2`;
}

/**
 * Changes to who's in the room during play (§5.5 overflow menu, §2.5 E5/E8/E9).
 * - "Someone just arrived": a name and "Brought a gift"; they go last.
 * - "Someone's leaving…": pick a player, then confirm. Someone holding a gift goes home with it.
 */
export function JoinSheet({ mode, onClose, state, dispatch, finePointer }: JoinSheetProps) {
  const title = mode === 'leave' ? "Who's leaving?" : 'Someone just arrived';
  return (
    <Sheet open={mode !== null} onClose={onClose} title={title}>
      {mode === 'join' ? <JoinForm state={state} dispatch={dispatch} onDone={onClose} finePointer={finePointer} /> : null}
      {mode === 'leave' ? <LeaveList state={state} dispatch={dispatch} onDone={onClose} /> : null}
    </Sheet>
  );
}

function JoinForm({
  state,
  dispatch,
  onDone,
  finePointer,
}: {
  state: GameState;
  dispatch: GameDispatch;
  onDone: () => void;
  finePointer: boolean;
}) {
  const nameId = useId();
  const errorId = useId();
  const say = useAnnounce();
  const [name, setName] = useState('');
  const [bringsGift, setBringsGift] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const allowed = canAddPlayer(state, bringsGift);
  const shownError = error ?? (allowed.ok ? null : (allowed.reason ?? null));
  const clean = normalizeName(name);

  const submit = () => {
    if (!allowed.ok) {
      const reason = allowed.reason ?? "They can't join right now.";
      setError(reason);
      say(reason);
      return;
    }
    if (clean === '') {
      setError('Enter a name.');
      say('Enter a name.');
      return;
    }
    const r = dispatch({ type: 'ADD_PLAYER', name: clean, bringsGift }, { quiet: true });
    if (r.ok) {
      onDone();
      return;
    }
    if (r.error.code === 'STALE') return;
    // A name held by someone who left stays reserved (E4); the engine's copy says so, so only the
    // still-playing case gets the shorter "Already in the game" wording with a suggestion.
    const leftEarlier = Object.values(state.players).some((p) => !p.active && p.name.toLowerCase() === clean.toLowerCase());
    const message =
      r.error.code === 'DUPLICATE_NAME' && !leftEarlier
        ? `Already in the game: ${clean}. Try '${suggestName(clean, state)}'.`
        : r.error.message;
    setError(message);
    say(message);
  };

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className={styles.field}>
        <label htmlFor={nameId}>Name</label>
        <input
          id={nameId}
          type="text"
          value={name}
          maxLength={NAME_MAX}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          aria-invalid={error !== null || undefined}
          aria-describedby={shownError ? errorId : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          data-autofocus={finePointer || undefined}
        />
      </div>
      <Toggle
        label="Brought a gift"
        description="Adds a wrapped gift to the pile."
        checked={bringsGift}
        onChange={(v) => {
          setBringsGift(v);
          setError(null);
        }}
      />
      {shownError ? (
        <p id={errorId} className={styles.error}>
          {shownError}
        </p>
      ) : null}
      <Button type="submit" variant="primary" size="lg" icon="plus" aria-disabled={!allowed.ok || undefined}>
        {clean ? `Add ${clean}` : 'Add them'}
      </Button>
      <p className={styles.note}>Late arrivals go last.</p>
    </form>
  );
}

function LeaveList({ state, dispatch, onDone }: { state: GameState; dispatch: GameDispatch; onDone: () => void }) {
  const say = useAnnounce();
  const [picked, setPicked] = useState<PlayerId | null>(null);
  const [removeGift, setRemoveGift] = useState(false);
  const actor = actorId(state);

  const rows = useMemo(
    () =>
      state.order.map((id) => {
        const player = findPlayer(state, id);
        const check = canRemovePlayer(state, id);
        const gift = heldGift(state, id);
        let detail: string;
        if (check.mode === 'leaveWithGift' && gift) detail = `Takes ${giftDisplayName(gift)} home`;
        else if (id === actor) detail = "Up now, hasn't opened yet";
        else detail = "Hasn't gone yet";
        return { id, name: player?.name ?? '', check, gift, detail };
      }),
    [state, actor],
  );
  const target = rows.find((r) => r.id === picked) ?? null;

  const confirm = () => {
    if (!target) return;
    const withGift = removeGift && target.check.canRemoveGift;
    const r = dispatch({ type: 'REMOVE_PLAYER', playerId: target.id, ...(withGift ? { removeGift: true } : {}) });
    setPicked(null);
    if (r.ok) onDone();
  };

  const goingHome = target?.check.mode === 'leaveWithGift' && target.gift !== null;

  return (
    <>
      <ul className={styles.people} role="list">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              className={styles.person}
              aria-disabled={!r.check.ok || undefined}
              onClick={() => {
                if (!r.check.ok) {
                  say(r.check.reason ?? "They can't leave right now.");
                  return;
                }
                setRemoveGift(false);
                setPicked(r.id);
              }}
            >
              <span className={`${styles.personName} truncate`}>{r.name}</span>
              <span className={styles.personDetail}>{r.check.ok ? r.detail : r.check.reason}</span>
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={target !== null}
        danger
        title={goingHome ? `${target?.name} is heading home?` : `Take ${target?.name ?? 'them'} out of the game?`}
        body={
          goingHome && target?.gift
            ? `${target.name} keeps ${giftDisplayName(target.gift)}. It leaves with them and can't be stolen. You can undo this.`
            : `${target?.name ?? 'They'} hasn't played yet, so they just leave the order. You can undo this.`
        }
        extra={
          target?.check.canRemoveGift ? (
            <Toggle label="Take their gift out of the pile too" checked={removeGift} onChange={setRemoveGift} />
          ) : undefined
        }
        confirmLabel={goingHome ? 'Head home' : 'Remove'}
        onCancel={() => setPicked(null)}
        onConfirm={confirm}
      />
    </>
  );
}
