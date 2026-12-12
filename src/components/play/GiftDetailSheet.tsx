import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { reasonText } from '../../engine/narrate';
import { EMOJI_MAX, LABEL_MAX, WRAPPING_MAX } from '../../engine/reducer';
import {
  actorId,
  findGift,
  giftDisplayName,
  giftJourney,
  isFrozen,
  openedGifts,
  playerName,
  stealOptionFor,
} from '../../engine/selectors';
import type { GameEvent, GameState, Gift, GiftId, MoveRecord, PlayerId } from '../../engine/types';
import { COPY } from '../../lib/copy';
import { suggestEmoji } from '../../lib/emoji';
import { Button } from '../common/Button';
import { FrozenBadge } from '../common/FrozenBadge';
import { Sheet } from '../common/Sheet';
import { StealMeter } from '../common/StealMeter';
import type { GameDispatch } from './useGameDispatch';
import styles from './GiftDetailSheet.module.css';

export interface GiftDetailSheetProps {
  /** The gift to show; null = closed. */
  giftId: GiftId | null;
  onClose: () => void;
  state: GameState;
  dispatch: GameDispatch;
  /** The current actor steals (or swaps for) this gift: dispatch and close. */
  onTake: (giftId: GiftId) => void;
}

function stealCount(state: GameState, c: number | undefined): string {
  const n = c ?? 0;
  const limit = state.rules.stealLimit;
  return limit === null || n > limit ? `${n}×` : `${n}/${limit}`;
}

/** One step of the gift's journey: "Opened by Sam", "Taken by Priya (1/3)". */
function journeyStep(state: GameState, m: MoveRecord, giftId: GiftId): string | null {
  const name = (id: PlayerId | null | undefined) => playerName(state, id) || 'someone';
  const frozen = m.froze ? ', frozen' : '';
  switch (m.kind) {
    case 'open':
      return `Opened by ${name(m.actorId)}`;
    case 'steal':
      return `Taken by ${name(m.actorId)} (${stealCount(state, m.stealCountAfter)}${frozen})`;
    case 'finalSwap':
      return m.giftId === giftId
        ? `Swapped to ${name(m.actorId)} (${stealCount(state, m.stealCountAfter)}${frozen})`
        : `Swapped to ${name(m.fromId)}`;
    case 'trade':
      return m.giftId === giftId ? `Traded to ${name(m.toId)}` : `Traded to ${name(m.fromId)}`;
    case 'finalKeep':
      return `Kept by ${name(m.actorId)}`;
    case 'leave':
      return `Went home with ${name(m.actorId)}`;
    default:
      return null;
  }
}

/**
 * Everything about one gift (§5.5): its holder, steals and journey; edit the name, emoji, wrapping
 * and who brought it (each commits on blur, Enter or pick); a one-tap "{actor} steals this" when it
 * is a legal target, otherwise the reason; and "Trade with…" after the game.
 */
export function GiftDetailSheet({ giftId, onClose, state, dispatch, onTake }: GiftDetailSheetProps) {
  const gift = findGift(state, giftId);
  return (
    <Sheet open={gift !== undefined} onClose={onClose} title={gift ? giftDisplayName(gift) : 'Gift'}>
      {gift ? <Detail key={gift.id} gift={gift} state={state} dispatch={dispatch} onTake={onTake} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Detail({
  gift,
  state,
  dispatch,
  onTake,
  onClose,
}: {
  gift: Gift;
  state: GameState;
  dispatch: GameDispatch;
  onTake: (giftId: GiftId) => void;
  onClose: () => void;
}) {
  const ids = { label: useId(), emoji: useId(), wrapping: useId(), bringer: useId(), journey: useId() };
  const opened = gift.status === 'opened';
  const frozen = isFrozen(state, gift.id);
  const holder = playerName(state, gift.holderId);
  const actor = playerName(state, actorId(state));
  const option = stealOptionFor(state, gift.id);
  const swap = state.phase === 'final';

  const [label, setLabel] = useState(gift.label);
  const [emoji, setEmoji] = useState(gift.emoji);
  const [wrapping, setWrapping] = useState(gift.wrapping);
  const [trading, setTrading] = useState(false);

  const edit = (fields: Omit<Extract<GameEvent, { type: 'EDIT_GIFT' }>, 'type' | 'giftId'>) =>
    dispatch({ type: 'EDIT_GIFT', giftId: gift.id, ...fields });

  const commitLabel = () => {
    const next = label.trim();
    if (next !== gift.label) edit({ label: next });
  };
  const commitEmoji = (value: string = emoji) => {
    const next = value.trim();
    if (next !== gift.emoji) edit({ emoji: next });
  };
  const commitWrapping = () => {
    const next = wrapping.trim();
    if (next !== gift.wrapping) edit({ wrapping: next });
  };
  const onEnter = (commit: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    }
  };

  const people = useMemo(() => Object.values(state.players).filter((p) => p.active || p.leftEarly), [state.players]);
  const journey = useMemo(
    () =>
      giftJourney(state, gift.id)
        .map((m) => journeyStep(state, m, gift.id))
        .filter((t): t is string => t !== null),
    [state, gift.id],
  );
  const tradeTargets = useMemo(
    () =>
      state.phase === 'done' && opened && !gift.wentHome
        ? openedGifts(state).filter((g) => g.id !== gift.id && !g.wentHome && g.holderId !== gift.holderId)
        : [],
    [state, gift, opened],
  );
  const suggestions = useMemo(() => (opened ? suggestEmoji(label).slice(0, 6) : []), [label, opened]);

  const status = !opened
    ? `Still wrapped · Gift #${gift.number}`
    : gift.wentHome
      ? `Went home with ${holder}`
      : holder
        ? `Held by ${holder}`
        : '';

  return (
    <div className={styles.detail}>
      <div className={styles.status}>
        <p className={styles.holder}>{status}</p>
        {opened ? (
          <div className={styles.meterRow}>
            {frozen ? <FrozenBadge /> : null}
            <StealMeter count={gift.stealCount} limit={state.rules.stealLimit} frozen={frozen} />
          </div>
        ) : null}
      </div>

      {option && actor ? (
        option.legal ? (
          <Button
            variant="steal"
            size="lg"
            icon="steal"
            className={styles.take}
            onClick={() => onTake(gift.id)}
          >
            {swap ? `${actor} swaps for this` : `${actor} steals this`}
          </Button>
        ) : option.reasons[0] ? (
          <p className={styles.reason}>
            {option.reasons[0] === 'frozen' ? COPY.frozenTap : reasonText(state, option.reasons[0], option.holderId)}
          </p>
        ) : null
      ) : null}

      {tradeTargets.length > 0 ? (
        <div className={styles.trade}>
          <Button variant="secondary" icon="shuffle" aria-expanded={trading} onClick={() => setTrading((v) => !v)}>
            Trade with…
          </Button>
          {trading ? (
            <ul className={styles.tradeList} role="list" aria-label="Trade with">
              {tradeTargets.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    className={styles.tradeRow}
                    onClick={() => {
                      const r = dispatch({ type: 'TRADE', giftA: gift.id, giftB: g.id });
                      if (r.ok) onClose();
                    }}
                  >
                    <span className="gift-name">{giftDisplayName(g)}</span>
                    <span className={styles.tradeHolder}>{playerName(state, g.holderId)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {journey.length > 0 ? (
        <section className={styles.section} aria-labelledby={ids.journey}>
          <h3 id={ids.journey} className={styles.sectionTitle}>
            Journey
          </h3>
          <ol className={styles.journey} role="list">
            {journey.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className={styles.section} aria-label="Details">
        {opened ? (
          <>
            <div className={styles.field}>
              <label htmlFor={ids.label}>Name</label>
              <input
                id={ids.label}
                type="text"
                value={label}
                maxLength={LABEL_MAX}
                placeholder="Fondue set"
                autoComplete="off"
                enterKeyHint="done"
                onChange={(e) => setLabel(e.target.value)}
                onBlur={commitLabel}
                onKeyDown={onEnter(commitLabel)}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={ids.emoji}>Emoji</label>
              <div className={styles.emojiRow}>
                <input
                  id={ids.emoji}
                  className={styles.emojiInput}
                  type="text"
                  value={emoji}
                  maxLength={EMOJI_MAX}
                  autoComplete="off"
                  enterKeyHint="done"
                  onChange={(e) => setEmoji(e.target.value)}
                  onBlur={() => commitEmoji()}
                  onKeyDown={onEnter(() => commitEmoji())}
                />
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={styles.emojiChip}
                    aria-pressed={gift.emoji === s}
                    aria-label={`Emoji ${s}`}
                    onClick={() => {
                      const next = gift.emoji === s ? '' : s;
                      setEmoji(next);
                      commitEmoji(next);
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : null}
        <div className={styles.field}>
          <label htmlFor={ids.wrapping}>Wrapping</label>
          <input
            id={ids.wrapping}
            type="text"
            value={wrapping}
            maxLength={WRAPPING_MAX}
            placeholder="Big gold bag"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setWrapping(e.target.value)}
            onBlur={commitWrapping}
            onKeyDown={onEnter(commitWrapping)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor={ids.bringer}>Brought by</label>
          <select
            id={ids.bringer}
            value={gift.bringerId ?? ''}
            onChange={(e) => {
              const next = e.target.value === '' ? null : e.target.value;
              if (next !== gift.bringerId) edit({ bringerId: next });
            }}
          >
            <option value="">Not sure</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </section>
    </div>
  );
}
