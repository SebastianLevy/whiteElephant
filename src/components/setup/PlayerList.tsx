import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  NAME_MAX,
  normalizeName,
  normalizeText,
  removableGiftOf,
  WRAPPING_MAX,
  type Gift,
  type Player,
  type PlayerId,
} from '../../engine';
import { useAnnounce } from '../../hooks/useAnnounce';
import { useFlip } from '../../hooks/useFlip';
import { ordinal } from '../../lib/copy';
import { useGame } from '../../store/gameStore';
import { Avatar } from '../common/Avatar';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { Icon } from '../common/Icon';
import { Menu } from '../common/Menu';
import { Sheet } from '../common/Sheet';
import { useGameDispatch, useUndoToast, type GameDispatch } from './useGameDispatch';
import styles from './PlayerList.module.css';

/**
 * The players in turn order (§5.3). Each row: order number, avatar, name (tap to rename inline), a
 * 48px "{name} brought a gift" toggle and a "⋯" menu (rename, move, wrapping, off-limits, remove).
 * There is no × button: Remove is instant with an Undo toast. Rows FLIP to their new place on a
 * shuffle or move.
 */
export function PlayerList() {
  const { state } = useGame();
  const dispatch = useGameDispatch();
  const undoToast = useUndoToast();
  const announce = useAnnounce();
  const listRef = useRef<HTMLOListElement>(null);
  const [editingId, setEditingId] = useState<PlayerId | null>(null);
  const [wrappingId, setWrappingId] = useState<PlayerId | null>(null);
  const pendingFocus = useRef<PlayerId | 'none' | null>(null);

  useFlip(listRef, [state.order], true);

  // After a removal, move focus to the neighbouring row so keyboard users don't land on <body>.
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    if (target === 'none') return;
    listRef.current?.querySelector<HTMLElement>(`[data-row-id="${target}"] [data-name-button]`)?.focus();
  });

  const players = state.order.flatMap((id) => {
    const p = state.players[id];
    return p ? [p] : [];
  });

  if (players.length === 0) {
    return (
      <EmptyState title="No players yet">
        <p>Add names one at a time, or paste the whole list from the group chat.</p>
      </EmptyState>
    );
  }

  const move = (index: number, delta: -1 | 1) => {
    const order = [...state.order];
    const other = index + delta;
    const a = order[index];
    const b = order[other];
    if (a === undefined || b === undefined) return;
    order[index] = b;
    order[other] = a;
    const r = dispatch({ type: 'SET_ORDER', order });
    if (r.ok) announce(`${state.players[a]?.name ?? ''} is now ${ordinal(other + 1)}.`);
  };

  const remove = (player: Player, index: number) => {
    const gift = removableGiftOf(state, player.id);
    // Set before dispatching: the store update may re-render before dispatch() returns.
    pendingFocus.current = state.order[index + 1] ?? state.order[index - 1] ?? 'none';
    const r = dispatch({ type: 'REMOVE_PLAYER', playerId: player.id, ...(gift ? { removeGift: true } : {}) });
    if (!r.ok) {
      pendingFocus.current = null;
      return;
    }
    undoToast(`Removed ${player.name}`);
    // Toasts aren't announced (one live region, §5.9): say it, and where Undo is.
    announce(`Removed ${player.name}. Undo is in the notification.`);
  };

  const wrappingPlayer = wrappingId ? state.players[wrappingId] : undefined;

  return (
    <>
      <ol ref={listRef} className={styles.list} role="list" aria-label="Players in turn order">
        {players.map((p, i) => (
          <PlayerRow
            key={p.id}
            player={p}
            position={i + 1}
            gift={removableGiftOf(state, p.id)}
            isFirst={i === 0}
            isLast={i === players.length - 1}
            editing={editingId === p.id}
            dispatch={dispatch}
            onStartEdit={() => setEditingId(p.id)}
            onEndEdit={() => setEditingId((cur) => (cur === p.id ? null : cur))}
            onMove={(delta) => move(i, delta)}
            onWrapping={() => setWrappingId(p.id)}
            onRemove={() => remove(p, i)}
          />
        ))}
      </ol>
      <WrappingSheet
        player={wrappingPlayer}
        gift={wrappingPlayer ? removableGiftOf(state, wrappingPlayer.id) : null}
        dispatch={dispatch}
        onClose={() => setWrappingId(null)}
      />
    </>
  );
}

interface PlayerRowProps {
  player: Player;
  position: number;
  gift: Gift | null;
  isFirst: boolean;
  isLast: boolean;
  editing: boolean;
  dispatch: GameDispatch;
  onStartEdit: () => void;
  onEndEdit: () => void;
  onMove: (delta: -1 | 1) => void;
  onWrapping: () => void;
  onRemove: () => void;
}

function PlayerRow({
  player,
  position,
  gift,
  isFirst,
  isLast,
  editing,
  dispatch,
  onStartEdit,
  onEndEdit,
  onMove,
  onWrapping,
  onRemove,
}: PlayerRowProps) {
  const nameButtonRef = useRef<HTMLButtonElement>(null);
  const refocusName = useRef(false);

  useEffect(() => {
    if (!editing && refocusName.current) {
      refocusName.current = false;
      nameButtonRef.current?.focus();
    }
  }, [editing]);

  const toggleGift = () => {
    if (gift) dispatch({ type: 'REMOVE_GIFT', giftId: gift.id });
    else dispatch({ type: 'ADD_GIFT', addedWithId: player.id });
  };

  const meta: string[] = [];
  if (gift?.wrapping) meta.push(gift.wrapping);

  return (
    <li className={styles.row} data-flip-id={player.id} data-row-id={player.id}>
      <span className={`${styles.position} tnum`} aria-hidden="true">
        {position}
      </span>
      <Avatar name={player.name} />
      <div className={styles.main}>
        {editing ? (
          <RenameField
            player={player}
            dispatch={dispatch}
            onDone={(viaKeyboard) => {
              refocusName.current = viaKeyboard;
              onEndEdit();
            }}
          />
        ) : (
          <button
            ref={nameButtonRef}
            type="button"
            className={styles.nameButton}
            aria-label={`Rename ${player.name}`}
            data-name-button=""
            onClick={onStartEdit}
          >
            <span className={`${styles.name} truncate`}>{player.name}</span>
          </button>
        )}
        {meta.length > 0 || player.offLimits ? (
          <span className={styles.meta}>
            {player.offLimits ? (
              <span className={styles.offLimits}>
                <Icon name="shield" size={16} />
                Off-limits
              </span>
            ) : null}
            {meta.length > 0 ? <span className={`${styles.wrapping} truncate`}>{meta.join(' · ')}</span> : null}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className={styles.giftToggle}
        aria-pressed={gift !== null}
        // Each row's toggle has its own name, so voice control and element lists can tell them apart.
        aria-label={`${player.name} brought a gift`}
        title={gift ? `${player.name} brought a gift` : `No gift from ${player.name}`}
        onClick={toggleGift}
      >
        <Icon name="gift" size={22} />
      </button>
      <Menu
        label={`Options for ${player.name}`}
        icon="more"
        items={[
          { label: 'Rename', onSelect: onStartEdit },
          { label: 'Move up', onSelect: () => onMove(-1), disabled: isFirst },
          { label: 'Move down', onSelect: () => onMove(1), disabled: isLast },
          { label: 'Wrapping description…', onSelect: onWrapping },
          {
            label: `Don't steal from ${player.name}`,
            checked: player.offLimits,
            onSelect: () => dispatch({ type: 'SET_OFF_LIMITS', playerId: player.id, offLimits: !player.offLimits }),
          },
          { label: 'Remove', danger: true, onSelect: onRemove },
        ]}
      />
    </li>
  );
}

function RenameField({
  player,
  dispatch,
  onDone,
}: {
  player: Player;
  dispatch: GameDispatch;
  onDone: (viaKeyboard: boolean) => void;
}) {
  const [value, setValue] = useState(player.name);
  const finished = useRef(false);

  const finish = (commit: boolean, viaKeyboard: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const name = normalizeName(value);
    if (commit && name !== '' && name !== player.name) {
      dispatch({ type: 'RENAME_PLAYER', playerId: player.id, name });
    }
    onDone(viaKeyboard);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true, true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(false, true);
    }
  };

  return (
    <input
      className={styles.renameInput}
      type="text"
      value={value}
      maxLength={NAME_MAX}
      aria-label={`Rename ${player.name}`}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="words"
      spellCheck={false}
      enterKeyHint="done"
      // Not inside a Sheet, so React's autoFocus is reliable here.
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => finish(true, false)}
    />
  );
}

function WrappingSheet({
  player,
  gift,
  dispatch,
  onClose,
}: {
  player: Player | undefined;
  gift: Gift | null;
  dispatch: GameDispatch;
  onClose: () => void;
}) {
  return (
    <Sheet open={player !== undefined} onClose={onClose} title={player ? `${player.name}'s wrapping` : 'Wrapping'}>
      {player ? <WrappingForm player={player} gift={gift} dispatch={dispatch} onClose={onClose} /> : null}
    </Sheet>
  );
}

function WrappingForm({
  player,
  gift,
  dispatch,
  onClose,
}: {
  player: Player;
  gift: Gift | null;
  dispatch: GameDispatch;
  onClose: () => void;
}) {
  const inputId = useId();
  const hintId = useId();
  const [value, setValue] = useState(gift?.wrapping ?? '');

  const save = (raw: string) => {
    const wrapping = normalizeText(raw, WRAPPING_MAX);
    if (gift) {
      const bringerId = wrapping !== '' ? player.id : null;
      if (wrapping !== gift.wrapping || bringerId !== gift.bringerId) {
        const r = dispatch({ type: 'EDIT_GIFT', giftId: gift.id, wrapping, bringerId });
        if (!r.ok) return;
      }
    } else if (wrapping !== '') {
      const r = dispatch({ type: 'ADD_GIFT', addedWithId: player.id, wrapping });
      if (!r.ok) return;
    }
    onClose();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save(value);
  };

  return (
    <form className={styles.wrappingForm} onSubmit={onSubmit}>
      <label htmlFor={inputId} className={styles.wrappingLabel}>
        {`How is ${player.name}'s gift wrapped?`}
      </label>
      <input
        id={inputId}
        type="text"
        value={value}
        maxLength={WRAPPING_MAX}
        placeholder="Big gold bag"
        autoComplete="off"
        enterKeyHint="done"
        aria-describedby={hintId}
        data-autofocus=""
        onChange={(e) => setValue(e.target.value)}
      />
      <p id={hintId} className={styles.wrappingHint}>
        {gift
          ? 'It helps people pick from the pile, and marks the gift as theirs. It never shows on the TV.'
          : `${player.name} isn't marked as bringing a gift. Saving a description adds their gift to the pile.`}
      </p>
      <div className={styles.wrappingActions}>
        {gift?.wrapping ? (
          <Button variant="ghost" onClick={() => save('')}>
            Clear
          </Button>
        ) : null}
        <Button type="submit" variant="primary">
          Save
        </Button>
      </div>
    </form>
  );
}
