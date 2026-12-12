import { useId, useMemo, useState, type MouseEvent } from 'react';
import { reasonText } from '../../engine/narrate';
import { actorId, findGift, giftDisplayName, isFrozen, playerName, stealOptions } from '../../engine/selectors';
import type { GameState, Gift, GiftId, StealOption } from '../../engine/types';
import { COPY, stealAriaLabel } from '../../lib/copy';
import { Icon } from '../common/Icon';
import { Sheet } from '../common/Sheet';
import { StealMeter } from '../common/StealMeter';
import styles from './StealSheet.module.css';

export interface StealSheetProps {
  open: boolean;
  onClose: () => void;
  state: GameState;
  /** Autofocus the filter only on fine pointers (§5.5). */
  finePointer: boolean;
  /** A legal row was tapped: dispatch STEAL (or FINAL_SWAP in the final round) and close. */
  onPick: (giftId: GiftId) => void;
}

/** The filter appears from this many candidates (§5.5). */
const FILTER_FROM = 6;
const FLASH_MS = 700;

/** Ring the tapped row once (.flash-ring), restarting the animation on a repeat tap. */
function flashRing(el: HTMLElement): void {
  el.classList.remove('flash-ring');
  void el.offsetWidth;
  el.classList.add('flash-ring');
  window.setTimeout(() => el.classList.remove('flash-ring'), FLASH_MS);
}

interface Notice {
  giftId: GiftId;
  text: string;
  /** Toggled on repeat taps so the status text changes and is spoken again. */
  repeat: boolean;
}

interface Row {
  option: StealOption;
  gift: Gift;
  name: string;
  holder: string;
}

function GiftArt({ gift }: { gift: Gift }) {
  return (
    <span className={styles.art} aria-hidden="true">
      {gift.emoji ? <span className={styles.emoji}>{gift.emoji}</span> : <Icon name="gift-open" size={22} />}
    </span>
  );
}

/**
 * "Steal for {actor}" / "Swap for {actor}" (§5.5, P0). Legal targets first, each a one-tap row
 * ("Steal Fondue set from Maya"); below "Can't be taken right now", everything else with its
 * reason. Those rows stay focusable (aria-disabled) and explain themselves when tapped.
 * A filter appears once there are 6 or more candidates.
 *
 * The explanation is shown inside the sheet, not as a toast: toasts and the app's live region sit
 * outside the modal <dialog>, so they'd be painted under the sheet and inert to screen readers, then
 * pop up later, out of context, once the sheet closed.
 */
export function StealSheet({ open, onClose, state, finePointer, onPick }: StealSheetProps) {
  const swap = state.phase === 'final';
  const actor = playerName(state, actorId(state)) || 'them';
  return (
    <Sheet open={open} onClose={onClose} title={`${swap ? 'Swap' : 'Steal'} for ${actor}`}>
      <StealList state={state} swap={swap} actor={actor} finePointer={finePointer} onPick={onPick} />
    </Sheet>
  );
}

function StealList({
  state,
  swap,
  actor,
  finePointer,
  onPick,
}: {
  state: GameState;
  swap: boolean;
  actor: string;
  finePointer: boolean;
  onPick: (giftId: GiftId) => void;
}) {
  const ownId = useId();
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const option of stealOptions(state)) {
      const gift = findGift(state, option.giftId);
      if (!gift) continue;
      out.push({ option, gift, name: giftDisplayName(gift), holder: playerName(state, option.holderId) });
    }
    return out;
  }, [state]);

  const q = query.trim().toLocaleLowerCase();
  const shown = q
    ? rows.filter((r) => {
        const hay = [r.gift.label, r.gift.openIndex !== null ? `Mystery gift #${r.gift.openIndex}` : '', r.holder]
          .join(' ')
          .toLocaleLowerCase();
        return hay.includes(q);
      })
    : rows;
  const legal = shown.filter((r) => r.option.legal);
  const blocked = shown.filter((r) => !r.option.legal);
  const verb = swap ? 'Swap' : 'Steal';

  const explain = (r: Row, e: MouseEvent<HTMLButtonElement>) => {
    const first = r.option.reasons[0];
    const text = first === 'frozen' ? COPY.frozenTap : first ? reasonText(state, first, r.option.holderId) : "That one can't be taken right now.";
    setNotice((prev) => ({ giftId: r.gift.id, text, repeat: prev?.giftId === r.gift.id ? !prev.repeat : false }));
    flashRing(e.currentTarget);
  };

  return (
    <div className={styles.list}>
      {/* The sheet's own status line: inside the dialog, so it is not inert while the sheet is open. */}
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="steal-status">
        {notice ? `${notice.text}${notice.repeat ? '\u00A0' : ''}` : ''}
      </p>
      {rows.length >= FILTER_FROM ? (
        <div className={styles.filter}>
          <span className={styles.filterIcon} aria-hidden="true">
            <Icon name="search" size={20} />
          </span>
          <input
            type="search"
            className={styles.filterInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a gift or a person"
            aria-label="Filter gifts"
            autoComplete="off"
            enterKeyHint="search"
            data-autofocus={finePointer || undefined}
          />
        </div>
      ) : null}

      {rows.length === 0 ? <p className={styles.note}>{COPY.nothingToSteal}</p> : null}
      {rows.length > 0 && shown.length === 0 ? <p className={styles.note}>No gifts match "{query.trim()}".</p> : null}

      {legal.length > 0 ? (
        <ul className={styles.rows} role="list" aria-label={swap ? 'Can be swapped for' : 'Can be stolen'}>
          {legal.map((r) => {
            const frozen = isFrozen(state, r.gift.id);
            const ownCaptionId = `${ownId}-${r.gift.id}`;
            const countId = `${ownId}-${r.gift.id}-count`;
            return (
              <li key={r.gift.id}>
                <button
                  type="button"
                  className={styles.row}
                  aria-label={`${verb} ${r.name} from ${r.holder}`}
                  // The label replaces the content, so the meter's count is carried as a description:
                  // which steal would freeze a gift matters when choosing.
                  aria-describedby={r.option.ownGift ? `${countId} ${ownCaptionId}` : countId}
                  onClick={() => onPick(r.gift.id)}
                >
                  <GiftArt gift={r.gift} />
                  <span className={styles.main}>
                    <span className={`${styles.name} gift-name`}>{r.name}</span>
                    <span className={styles.from}>from {r.holder}</span>
                    {r.option.ownGift ? (
                      <span id={ownCaptionId} className={styles.own}>
                        {actor} brought this one
                      </span>
                    ) : null}
                  </span>
                  <span className={styles.meter}>
                    <StealMeter count={r.gift.stealCount} limit={state.rules.stealLimit} frozen={frozen} compact />
                  </span>
                  <span id={countId} className="visually-hidden">
                    {stealAriaLabel(r.gift.stealCount, state.rules.stealLimit, frozen)}
                  </span>
                  <span className={styles.pill} aria-hidden="true">
                    {verb}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {blocked.length > 0 ? (
        <>
          <h3 className={styles.divider}>Can't be taken right now</h3>
          <ul className={styles.rows} role="list" aria-label="Can't be taken right now">
            {blocked.map((r) => {
              const first = r.option.reasons[0];
              const reason = first ? reasonText(state, first, r.option.holderId) : '';
              const frozen = isFrozen(state, r.gift.id);
              const countId = `${ownId}-${r.gift.id}-count`;
              const tapped = notice?.giftId === r.gift.id ? notice.text : null;
              return (
                <li key={r.gift.id}>
                  <button
                    type="button"
                    className={styles.row}
                    data-blocked=""
                    data-frozen={frozen || undefined}
                    aria-disabled="true"
                    aria-label={`${r.name}, unavailable: ${reason}`}
                    aria-describedby={countId}
                    onClick={(e) => explain(r, e)}
                  >
                    <GiftArt gift={r.gift} />
                    <span className={styles.main}>
                      <span className={`${styles.name} gift-name`}>{r.name}</span>
                      <span className={styles.from}>from {r.holder}</span>
                      <span className={styles.reason}>
                        {frozen ? <Icon name="lock" size={16} /> : null}
                        {reason}
                      </span>
                    </span>
                    <span className={styles.meter}>
                      <StealMeter count={r.gift.stealCount} limit={state.rules.stealLimit} frozen={frozen} compact />
                    </span>
                    <span id={countId} className="visually-hidden">
                      {stealAriaLabel(r.gift.stealCount, state.rules.stealLimit, frozen)}
                    </span>
                  </button>
                  {/* Tap feedback, right where the finger is (only when it adds to the visible reason). */}
                  {tapped && tapped !== reason ? (
                    <p className={styles.tapNote} aria-hidden="true">
                      {tapped}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </div>
  );
}
