import { useId, useMemo, useState } from 'react';
import { reasonText } from '../../engine/narrate';
import { actorId, findGift, giftDisplayName, isFrozen, playerName, stealOptions } from '../../engine/selectors';
import type { GameState, Gift, GiftId, StealOption } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { COPY } from '../../lib/copy';
import { Icon } from '../common/Icon';
import { Sheet } from '../common/Sheet';
import { StealMeter } from '../common/StealMeter';
import { useToast } from '../common/Toast';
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
  const toast = useToast();
  const say = useAnnounce();
  const ownId = useId();
  const [query, setQuery] = useState('');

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

  const explain = (r: Row) => {
    const first = r.option.reasons[0];
    const text = first === 'frozen' ? COPY.frozenTap : first ? reasonText(state, first, r.option.holderId) : "That one can't be taken right now.";
    toast.show({ message: text });
    say(text);
  };

  return (
    <div className={styles.list}>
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
            return (
              <li key={r.gift.id}>
                <button
                  type="button"
                  className={styles.row}
                  aria-label={`${verb} ${r.name} from ${r.holder}`}
                  aria-describedby={r.option.ownGift ? ownCaptionId : undefined}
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
              return (
                <li key={r.gift.id}>
                  <button
                    type="button"
                    className={styles.row}
                    data-blocked=""
                    data-frozen={frozen || undefined}
                    aria-disabled="true"
                    aria-label={`${r.name}, unavailable: ${reason}`}
                    onClick={() => explain(r)}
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
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </div>
  );
}
