import { useMemo, type CSSProperties } from 'react';
import { giftDisplayName, holdings, isFrozen, stealOptions } from '../../engine/selectors';
import type { GameState, Gift, GiftId, HoldingRow } from '../../engine/types';
import { COPY } from '../../lib/copy';
import { Avatar } from '../common/Avatar';
import { FrozenBadge } from '../common/FrozenBadge';
import { GiftChip } from '../common/GiftChip';
import { Icon } from '../common/Icon';
import { StealMeter } from '../common/StealMeter';
import type { PlayerBoardProps, Size } from '../contracts';
import styles from './PlayerBoard.module.css';

interface RowContext {
  state: GameState;
  size: Size;
  turnNumber: number | null;
  onGiftClick?: ((id: GiftId) => void) | undefined;
  /** Legal steal/swap targets for the current actor, when dimming ineligible gifts. */
  legal: ReadonlySet<GiftId> | null;
}

/** TV gift cell: holder and gift get equal weight; frozen always shows the FROZEN pill (§5.6). */
function TvGift({ gift, frozen, limit, dimmed }: { gift: Gift; frozen: boolean; limit: number | null; dimmed: boolean }) {
  return (
    <span className={styles.tvGift} data-flip-id={gift.id} data-frozen={frozen || undefined} data-dimmed={dimmed || undefined}>
      <span className={`${styles.tvGiftName} gift-name`}>{giftDisplayName(gift)}</span>
      <span className={styles.tvGiftMeta}>
        {frozen ? <FrozenBadge size="tv" /> : null}
        <StealMeter count={gift.stealCount} limit={limit} frozen={frozen} compact />
      </span>
    </span>
  );
}

function GiftCell({ row, ctx }: { row: HoldingRow; ctx: RowContext }) {
  const { state, size, onGiftClick, legal } = ctx;
  const gift = row.gift;
  if (row.status === 'left') {
    return <span className={styles.left}>Went home with {gift ? giftDisplayName(gift) : 'a gift'}</span>;
  }
  if (!gift) {
    const text = row.status === 'actor' ? 'Picking now' : 'Waiting';
    return <span className={styles.waiting}>{text}</span>;
  }
  const frozen = isFrozen(state, gift.id);
  const limit = state.rules.stealLimit;
  if (size === 'tv') {
    return <TvGift gift={gift} frozen={frozen} limit={limit} dimmed={legal !== null && !legal.has(gift.id)} />;
  }
  const unnamed = gift.status === 'opened' && gift.label === '' && !gift.wentHome;
  return (
    <span className={styles.chipWrap} data-dimmed={(legal !== null && !legal.has(gift.id)) || undefined}>
      <GiftChip
        gift={gift}
        limit={limit}
        frozen={frozen}
        {...(unnamed ? { badge: COPY.nameIt } : {})}
        {...(onGiftClick ? { onClick: () => onGiftClick(gift.id) } : {})}
      />
    </span>
  );
}

function Row({ row, ctx }: { row: HoldingRow; ctx: RowContext }) {
  const { player, status, position } = row;
  const tv = ctx.size === 'tv';
  return (
    <li
      className={styles.row}
      data-status={status}
      data-player-id={player.id}
      aria-current={status === 'actor' ? 'true' : undefined}
    >
      <span className={`${styles.pos} tnum`} aria-hidden={position === null || undefined}>
        {position ?? ''}
      </span>
      <Avatar name={player.name} size={ctx.size} />
      <span className={styles.who}>
        <span className={`${styles.name} truncate`} title={player.name}>
          {player.name}
        </span>
        {status === 'actor' || status === 'turnOwner' || player.offLimits ? (
          <span className={styles.tags}>
            {status === 'actor' ? <span className={styles.upNow}>{tv ? 'UP NOW' : COPY.upNow}</span> : null}
            {status === 'turnOwner' && ctx.turnNumber !== null ? (
              <span className={styles.turnTag}>Turn {ctx.turnNumber}</span>
            ) : null}
            {player.offLimits ? (
              <span className={styles.offLimits}>
                <Icon name="shield" size={tv ? 18 : 14} />
                {COPY.offLimits}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className={styles.gift}>
        <GiftCell row={row} ctx={ctx} />
      </span>
    </li>
  );
}

/**
 * "By player" board (§5.5): turn order, each row with position, avatar, name and what they hold.
 * The actor row carries a bar, a fill, the "Up now" tag and aria-current. Players who left early
 * are listed last, greyed, with "Went home with {gift}".
 *
 * On TV (size="tv") it is the player-major board (§5.6): 2 columns up to 10 rows, else 3; "UP NOW";
 * the FROZEN pill; with `dimIneligible`, gifts that aren't legal targets for the actor fade.
 */
export function PlayerBoard({ state, size = 'md', onGiftClick, dimIneligible = false }: PlayerBoardProps) {
  const rows = useMemo(() => holdings(state), [state]);
  const legal = useMemo(() => {
    if (!dimIneligible || (state.phase !== 'playing' && state.phase !== 'final')) return null;
    return new Set(stealOptions(state).filter((o) => o.legal).map((o) => o.giftId));
  }, [state, dimIneligible]);

  const ctx: RowContext = {
    state,
    size,
    turnNumber: state.turn ? state.turn.index + 1 : null,
    onGiftClick: size === 'tv' ? undefined : onGiftClick,
    legal,
  };

  const cols = rows.length <= 10 ? 2 : 3;
  const tvStyle = size === 'tv' ? ({ '--tv-rows': Math.max(1, Math.ceil(rows.length / cols)) } as CSSProperties) : undefined;

  return (
    <ol
      className={styles.board}
      role="list"
      aria-label="Who has what"
      data-size={size}
      data-board="players"
      data-cols={size === 'tv' ? cols : undefined}
      style={tvStyle}
    >
      {rows.map((row) => (
        <Row key={row.player.id} row={row} ctx={ctx} />
      ))}
    </ol>
  );
}
