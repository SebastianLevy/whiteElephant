import { EngineException, engineError } from './errors';
import type {
  ActorRole,
  ErrorCode,
  Gift,
  GiftId,
  GameState,
  HoldingRow,
  IneligibleReason,
  MoveRecord,
  Player,
  PlayerId,
  PlayerStatus,
  StealOption,
} from './types';

/** Throws if missing (avoids `!`). */
export function getPlayer(s: GameState, id: PlayerId): Player {
  const p = Object.hasOwn(s.players, id) ? s.players[id] : undefined;
  if (!p) throw new EngineException(engineError('UNKNOWN_PLAYER', `No player with id "${id}".`));
  return p;
}

/** Throws if missing (avoids `!`). */
export function getGift(s: GameState, id: GiftId): Gift {
  const g = Object.hasOwn(s.gifts, id) ? s.gifts[id] : undefined;
  if (!g) throw new EngineException(engineError('UNKNOWN_GIFT', `No gift with id "${id}".`));
  return g;
}

/** The player or undefined; never throws. */
export function findPlayer(s: GameState, id: PlayerId | null | undefined): Player | undefined {
  if (id === null || id === undefined || !Object.hasOwn(s.players, id)) return undefined;
  return s.players[id];
}

/** The gift or undefined; never throws. */
export function findGift(s: GameState, id: GiftId | null | undefined): Gift | undefined {
  if (id === null || id === undefined || !Object.hasOwn(s.gifts, id)) return undefined;
  return s.gifts[id];
}

/** '' if unknown. */
export function playerName(s: GameState, id: PlayerId | null | undefined): string {
  return findPlayer(s, id)?.name ?? '';
}

function frozenAt(count: number, limit: number | null): boolean {
  return limit !== null && count >= limit;
}

export function isFrozen(s: GameState, giftId: GiftId): boolean {
  const g = findGift(s, giftId);
  return !!g && g.status === 'opened' && frozenAt(g.stealCount, s.rules.stealLimit);
}

/** null = unlimited. */
export function stealsLeft(s: GameState, giftId: GiftId): number | null {
  const limit = s.rules.stealLimit;
  if (limit === null) return null;
  const g = findGift(s, giftId);
  return Math.max(0, limit - (g?.stealCount ?? 0));
}

/** label || (openIndex ? `Mystery gift #${openIndex}` : `Gift #${number}`) */
export function giftDisplayName(g: Gift): string {
  if (g.label) return g.label;
  return g.openIndex !== null ? `Mystery gift #${g.openIndex}` : `Gift #${g.number}`;
}

/** All gifts in creation order. */
function allGifts(s: GameState): Gift[] {
  const out: Gift[] = [];
  for (const id of s.giftOrder) {
    const g = s.gifts[id];
    if (g) out.push(g);
  }
  return out;
}

export function heldGift(s: GameState, playerId: PlayerId): Gift | null {
  for (const id of s.giftOrder) {
    const g = s.gifts[id];
    if (g && g.holderId === playerId) return g;
  }
  return null;
}

/** turn.actorId | final.actorId | null */
export function actorId(s: GameState): PlayerId | null {
  if (s.phase === 'playing' && s.turn) return s.turn.actorId;
  if (s.phase === 'final' && s.final) return s.final.actorId;
  return null;
}

/** playing: steals > 0 ? 'victim' : 'turn'; final: 'final'; else 'none'. */
export function actorRole(s: GameState): ActorRole {
  if (s.phase === 'playing' && s.turn) return s.turn.steals > 0 ? 'victim' : 'turn';
  if (s.phase === 'final' && s.final) return 'final';
  return 'none';
}

/** order[turn.index] */
export function turnPlayerId(s: GameState): PlayerId | null {
  if (s.phase !== 'playing' || !s.turn) return null;
  return s.order[s.turn.index] ?? null;
}

/** { turn: turn.index + 1, of: order.length } */
export function turnLabel(s: GameState): { turn: number; of: number } | null {
  if (s.phase !== 'playing' || !s.turn) return null;
  return { turn: s.turn.index + 1, of: s.order.length };
}

/** order.slice(turn.index + 1, turn.index + 1 + n); n defaults to 2. */
export function upNext(s: GameState, n = 2): PlayerId[] {
  if (s.phase !== 'playing' || !s.turn) return [];
  const from = s.turn.index + 1;
  return s.order.slice(from, from + Math.max(0, n));
}

/** playing: order.length - turn.index; else 0. */
export function stillToOpen(s: GameState): number {
  if (s.phase !== 'playing' || !s.turn) return 0;
  return s.order.length - s.turn.index;
}

/** Wrapped gifts by number. */
export function wrappedGifts(s: GameState): Gift[] {
  return allGifts(s)
    .filter((g) => g.status === 'wrapped')
    .sort((a, b) => a.number - b.number);
}

/** Opened gifts by openIndex (incl. wentHome). */
export function openedGifts(s: GameState): Gift[] {
  return allGifts(s)
    .filter((g) => g.status === 'opened')
    .sort((a, b) => (a.openIndex ?? 0) - (b.openIndex ?? 0));
}

/** Opened, !wentHome, label === ''; openIndex descending. */
export function unnamedGifts(s: GameState): Gift[] {
  return openedGifts(s)
    .filter((g) => !g.wentHome && g.label === '')
    .reverse();
}

/**
 * gifts = wrapped by number; ownGiftIds = bringerId === actor; default = lowest not own, else lowest;
 * showPicker = gifts.length > 1 && gifts.some(g => g.wrapping !== '').
 */
export function openChoices(s: GameState): {
  gifts: Gift[];
  defaultGiftId: GiftId | null;
  ownGiftIds: GiftId[];
  showPicker: boolean;
} {
  const gifts = wrappedGifts(s);
  const actor = actorId(s);
  const ownGiftIds = actor === null ? [] : gifts.filter((g) => g.bringerId === actor).map((g) => g.id);
  const notOwn = gifts.find((g) => !ownGiftIds.includes(g.id));
  const defaultGiftId = (notOwn ?? gifts[0])?.id ?? null;
  const showPicker = gifts.length > 1 && gifts.some((g) => g.wrapping !== '');
  return { gifts, defaultGiftId, ownGiftIds, showPicker };
}

/** Reasons a candidate can't be taken right now, in priority order (§2.3 regular play, §2.4 final). */
function reasonsFor(s: GameState, g: Gift, actor: PlayerId, holder: Player): IneligibleReason[] {
  const r = s.rules;
  const reasons: IneligibleReason[] = [];
  if (s.phase === 'final' && s.final) {
    if (r.finalRespectsFreeze && frozenAt(g.stealCount, r.stealLimit)) reasons.push('frozen');
    if (holder.offLimits) reasons.push('offLimits');
    if (s.final.takenGiftIds.includes(g.id)) reasons.push('alreadySwapped');
    return reasons;
  }
  const t = s.turn;
  if (!t) return reasons;
  if (frozenAt(g.stealCount, r.stealLimit)) reasons.push('frozen');
  if (holder.offLimits) reasons.push('offLimits');
  if (r.maxStealsPerTurn !== null && t.steals >= r.maxStealsPerTurn) reasons.push('turnCap');
  const stolenBack =
    r.stealBack === 'turn'
      ? (t.takenFrom[actor] ?? []).includes(g.id)
      : r.stealBack === 'immediate'
        ? t.lastSteal?.fromId === actor && t.lastSteal.giftId === g.id
        : false;
  if (stolenBack) reasons.push('stealBack');
  if (r.oncePerGiftPerTurn && t.stolenGiftIds.includes(g.id)) reasons.push('stolenThisTurn');
  if (r.maxTimesRobbed !== null && holder.timesRobbed >= r.maxTimesRobbed) reasons.push('holderProtected');
  return reasons;
}

/** playing §2.3 / final §2.4; sorted by holder order position; else []. */
export function stealOptions(s: GameState): StealOption[] {
  const actor = actorId(s);
  if (actor === null) return [];
  const position = new Map(s.order.map((id, i) => [id, i] as const));
  const options: { option: StealOption; pos: number }[] = [];
  for (const g of allGifts(s)) {
    if (g.status !== 'opened' || g.wentHome || g.holderId === null || g.holderId === actor) continue;
    const holder = findPlayer(s, g.holderId);
    if (!holder) continue;
    const reasons = reasonsFor(s, g, actor, holder);
    options.push({
      option: {
        giftId: g.id,
        holderId: g.holderId,
        legal: reasons.length === 0,
        reasons,
        ownGift: s.rules.ownGift === 'warn' && g.bringerId === actor,
      },
      pos: position.get(g.holderId) ?? Number.MAX_SAFE_INTEGER,
    });
  }
  return options.sort((a, b) => a.pos - b.pos).map((o) => o.option);
}

/** The option for one gift, or undefined when it isn't a candidate at all. */
export function stealOptionFor(s: GameState, giftId: GiftId): StealOption | undefined {
  return stealOptions(s).find((o) => o.giftId === giftId);
}

export function canSteal(s: GameState): { ok: boolean; reason?: 'none-opened' | 'turn-cap' | 'all-blocked' } {
  if (actorId(s) === null) return { ok: false };
  const options = stealOptions(s);
  if (options.length === 0) return { ok: false, reason: 'none-opened' };
  const cap = s.rules.maxStealsPerTurn;
  if (s.phase === 'playing' && s.turn && cap !== null && s.turn.steals >= cap) return { ok: false, reason: 'turn-cap' };
  if (!options.some((o) => o.legal)) return { ok: false, reason: 'all-blocked' };
  return { ok: true };
}

/** Order players, then leftEarly players holding wentHome gifts. */
export function holdings(s: GameState): HoldingRow[] {
  const actor = actorId(s);
  const owner = s.phase === 'playing' && s.turn && s.turn.steals > 0 ? turnPlayerId(s) : null;
  const rows: HoldingRow[] = [];
  s.order.forEach((id, i) => {
    const player = findPlayer(s, id);
    if (!player) return;
    const gift = heldGift(s, id);
    let status: PlayerStatus;
    if (id === actor) status = 'actor';
    else if (id === owner) status = 'turnOwner';
    else status = gift ? 'holding' : 'waiting';
    rows.push({ player, gift, position: i + 1, status });
  });
  for (const player of Object.values(s.players)) {
    if (player.active || !player.leftEarly) continue;
    const gift = heldGift(s, player.id);
    if (gift && gift.wentHome) rows.push({ player, gift, position: null, status: 'left' });
  }
  return rows;
}

export function progress(s: GameState): { opened: number; total: number; wrappedLeft: number } {
  const gifts = allGifts(s);
  const opened = gifts.filter((g) => g.status === 'opened').length;
  return { opened, total: gifts.length, wrappedLeft: gifts.length - opened };
}

/**
 * t = stealLimit === null ? 2 : min(2, stealLimit - 1); t < 1 → null. Among unfrozen, !wentHome opened gifts
 * with stealCount ≥ t: max stealCount; tie → lowest openIndex.
 */
export function hottestGiftId(s: GameState): GiftId | null {
  const limit = s.rules.stealLimit;
  const t = limit === null ? 2 : Math.min(2, limit - 1);
  if (t < 1) return null;
  let best: Gift | null = null;
  for (const g of openedGifts(s)) {
    if (g.wentHome || frozenAt(g.stealCount, limit) || g.stealCount < t) continue;
    if (!best || g.stealCount > best.stealCount) best = g;
  }
  return best?.id ?? null;
}

/** turn?.steals ?? 0 */
export function chainLength(s: GameState): number {
  return s.turn?.steals ?? 0;
}

export function lastMove(s: GameState): MoveRecord | null {
  return s.moves.at(-1) ?? null;
}

/** Moves whose giftId or otherGiftId === giftId. */
export function giftJourney(s: GameState, giftId: GiftId): MoveRecord[] {
  return s.moves.filter((m) => m.giftId === giftId || m.otherGiftId === giftId);
}

export function canStart(s: GameState): { ok: boolean; reason?: ErrorCode; missingGifts?: number } {
  if (s.phase !== 'setup') return { ok: false, reason: 'WRONG_PHASE' };
  if (s.order.length < 2) return { ok: false, reason: 'NOT_ENOUGH_PLAYERS' };
  const wrapped = wrappedGifts(s).length;
  if (wrapped < s.order.length) {
    return { ok: false, reason: 'NOT_ENOUGH_GIFTS', missingGifts: s.order.length - wrapped };
  }
  return { ok: true };
}

/** The lowest-numbered wrapped gift that arrived with this player, if any (E7). */
export function removableGiftOf(s: GameState, playerId: PlayerId): Gift | null {
  return wrappedGifts(s).find((g) => g.addedWithId === playerId) ?? null;
}

export const REMOVE_REASON_MID_CHAIN = 'Wait until this turn ends.';
export const REMOVE_REASON_MIN_PLAYERS = 'A game needs at least 2 players.';

export function canRemovePlayer(
  s: GameState,
  id: PlayerId,
): { ok: boolean; mode: 'remove' | 'leaveWithGift'; canRemoveGift: boolean; reason?: string } {
  const player = findPlayer(s, id);
  const index = s.order.indexOf(id);
  if (!player || !player.active || index < 0) {
    return { ok: false, mode: 'remove', canRemoveGift: false, reason: "They're not in the game." };
  }
  const hasPoolGift = removableGiftOf(s, id) !== null;
  switch (s.phase) {
    case 'setup':
      return { ok: true, mode: 'remove', canRemoveGift: hasPoolGift };
    case 'done':
      return { ok: false, mode: 'leaveWithGift', canRemoveGift: false, reason: 'The game is over.' };
    case 'final': {
      if (s.final?.actorId === id) {
        return {
          ok: false,
          mode: 'leaveWithGift',
          canRemoveGift: false,
          reason: `${player.name} is up for the final swap. Finish it first.`,
        };
      }
      if (s.order.length - 1 < 2) {
        return { ok: false, mode: 'leaveWithGift', canRemoveGift: false, reason: REMOVE_REASON_MIN_PLAYERS };
      }
      return { ok: true, mode: 'leaveWithGift', canRemoveGift: false };
    }
    case 'playing': {
      const turn = s.turn;
      const mode = turn && index < turn.index ? 'leaveWithGift' : 'remove';
      const canRemoveGift = mode === 'remove' && hasPoolGift;
      if (!turn || turn.steals !== 0) return { ok: false, mode, canRemoveGift, reason: REMOVE_REASON_MID_CHAIN };
      if (s.order.length - 1 < 2) return { ok: false, mode, canRemoveGift, reason: REMOVE_REASON_MIN_PLAYERS };
      return { ok: true, mode, canRemoveGift };
    }
  }
}

export function canDefer(s: GameState): boolean {
  return s.phase === 'playing' && !!s.turn && s.turn.steals === 0 && s.turn.index < s.order.length - 1;
}

export const JOIN_REASON_NO_GIFT = 'Not enough gifts for another player. Add a gift first.';

export function canAddPlayer(s: GameState, bringsGift: boolean): { ok: boolean; reason?: string } {
  if (s.phase === 'setup') return { ok: true };
  if (s.phase !== 'playing') return { ok: false, reason: 'New players can only join before the final round.' };
  if (!bringsGift && wrappedGifts(s).length < stillToOpen(s) + 1) return { ok: false, reason: JOIN_REASON_NO_GIFT };
  return { ok: true };
}

/** Wrapped gifts when phase === 'done'. */
export function leftoverGifts(s: GameState): Gift[] {
  return s.phase === 'done' ? wrappedGifts(s) : [];
}

/** phase !== 'setup' */
export function hasStarted(s: GameState): boolean {
  return s.phase !== 'setup';
}
