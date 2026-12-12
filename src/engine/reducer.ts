import { EngineException, engineError } from './errors';
import { isGameEvent, normalizeName, normalizeText } from './guards';
import { seededShuffle } from './rng';
import { DEFAULT_RULES, GAME_RULE_KEYS, RULE_KEYS, normalizeRules, validateRules } from './rules';
import {
  REMOVE_REASON_MID_CHAIN,
  REMOVE_REASON_MIN_PLAYERS,
  JOIN_REASON_NO_GIFT,
  canDefer,
  canStart,
  findGift,
  findPlayer,
  getGift,
  getPlayer,
  heldGift,
  removableGiftOf,
  stealOptionFor,
  stillToOpen,
  wrappedGifts,
} from './selectors';
import type {
  EngineError,
  ErrorCode,
  GameEvent,
  GameRules,
  GameState,
  Gift,
  GiftId,
  IneligibleReason,
  LoggedEvent,
  MoveKind,
  MoveRecord,
  MoveStage,
  Player,
  PlayerId,
  Result,
  Rules,
  TurnState,
} from './types';

/** Text limits (§2.5 E17, §3.3). */
export const TITLE_MAX = 60;
export const LABEL_MAX = 60;
export const WRAPPING_MAX = 60;
export const EMOJI_MAX = 8;

/** Phase 'setup', DEFAULT_RULES, title ''. */
export function initialState(): GameState {
  return {
    title: '',
    phase: 'setup',
    rules: { ...DEFAULT_RULES },
    players: {},
    order: [],
    gifts: {},
    giftOrder: [],
    turn: null,
    final: null,
    moves: [],
    nextPlayerNum: 1,
    nextGiftNum: 1,
    nextOpenIndex: 1,
  };
}

/** THE core: validates, then applies to a copy. Never throws on bad input. */
export function step(s: GameState, e: LoggedEvent, eventIndex: number): Result<GameState> {
  try {
    if (!isGameEvent(e)) return fail('INVALID_EVENT', "That action isn't recognized.");
    return { ok: true, value: reduce(s, e, eventIndex) };
  } catch (err) {
    if (err instanceof EngineException) return { ok: false, error: err.error };
    return fail('INVALID_EVENT', "That action couldn't be applied.");
  }
}

function fail(code: ErrorCode, message: string): { ok: false; error: EngineError } {
  return { ok: false, error: engineError(code, message) };
}

/** Like step(), but throws EngineException on rejection. */
export function applyEvent(s: GameState, e: LoggedEvent, eventIndex: number): GameState {
  const r = step(s, e, eventIndex);
  if (!r.ok) throw new EngineException(r.error);
  return r.value;
}

/** step(...) with at = 0; returns the rejection or null. */
export function validateEvent(s: GameState, e: GameEvent): EngineError | null {
  const last = s.moves.at(-1);
  const r = step(s, { ...e, at: 0 }, last ? last.eventIndex + 1 : 0);
  return r.ok ? null : r.error;
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function reject(code: ErrorCode, message: string, reasons?: IneligibleReason[]): never {
  throw new EngineException(engineError(code, message, reasons));
}

function requirePhase(s: GameState, phases: readonly GameState['phase'][], message: string): void {
  if (!phases.includes(s.phase)) reject('WRONG_PHASE', message);
}

function cloneTurn(t: TurnState): TurnState {
  const takenFrom: Record<PlayerId, GiftId[]> = {};
  for (const [id, gifts] of Object.entries(t.takenFrom)) takenFrom[id] = [...gifts];
  return {
    index: t.index,
    actorId: t.actorId,
    steals: t.steals,
    stolenGiftIds: [...t.stolenGiftIds],
    takenFrom,
    lastSteal: t.lastSteal ? { ...t.lastSteal } : null,
  };
}

/** Deep copy of everything except `moves`, which is shared (records are immutable once pushed). */
function cloneState(s: GameState): GameState {
  const players: Record<PlayerId, Player> = {};
  for (const [id, p] of Object.entries(s.players)) players[id] = { ...p };
  const gifts: Record<GiftId, Gift> = {};
  for (const [id, g] of Object.entries(s.gifts)) gifts[id] = { ...g, holders: [...g.holders] };
  return {
    title: s.title,
    phase: s.phase,
    rules: { ...s.rules },
    players,
    order: [...s.order],
    gifts,
    giftOrder: [...s.giftOrder],
    turn: s.turn ? cloneTurn(s.turn) : null,
    final: s.final ? { ...s.final, takenGiftIds: [...s.final.takenGiftIds] } : null,
    moves: s.moves,
    nextPlayerNum: s.nextPlayerNum,
    nextGiftNum: s.nextGiftNum,
    nextOpenIndex: s.nextOpenIndex,
  };
}

function freshTurn(d: GameState, index: number): TurnState {
  const actor = d.order[index];
  if (actor === undefined) throw new Error(`freshTurn: no player at order index ${index}`);
  return { index, actorId: actor, steals: 0, stolenGiftIds: [], takenFrom: {}, lastSteal: null };
}

function enterFinalOrDone(d: GameState): void {
  d.turn = null;
  const first = d.order[0];
  if (d.rules.finalRound !== 'off' && d.order.length >= 2 && first !== undefined) {
    d.phase = 'final';
    d.final = { actorId: first, takenGiftIds: [], swaps: 0 };
  } else {
    d.phase = 'done';
    d.final = null;
  }
}

function advance(d: GameState): void {
  const turn = d.turn;
  if (!turn) return;
  const next = turn.index + 1;
  if (next < d.order.length) d.turn = freshTurn(d, next);
  else enterFinalOrDone(d);
}

function finishFinal(d: GameState): void {
  d.phase = 'done';
  d.final = null;
  d.turn = null;
}

interface MoveContext {
  eventIndex: number;
  at: number;
  stage: MoveStage;
  turnNumber: number;
}

type MoveExtras = Pick<
  MoveRecord,
  'giftId' | 'otherGiftId' | 'fromId' | 'toId' | 'chainPos' | 'stealCountAfter' | 'froze' | 'limitAt' | 'changes'
>;

function pushMove(
  d: GameState,
  ctx: MoveContext,
  kind: MoveKind,
  actorId: PlayerId | null,
  extras: Partial<MoveExtras> = {},
): void {
  const isStart = kind === 'start';
  const m: MoveRecord = {
    seq: d.moves.length,
    eventIndex: ctx.eventIndex,
    kind,
    stage: isStart ? 'start' : ctx.stage,
    turnNumber: isStart ? 0 : ctx.turnNumber,
    actorId,
    at: ctx.at,
  };
  // Never assign undefined: only copy keys that carry a value.
  if (extras.giftId !== undefined) m.giftId = extras.giftId;
  if (extras.otherGiftId !== undefined) m.otherGiftId = extras.otherGiftId;
  if (extras.fromId !== undefined) m.fromId = extras.fromId;
  if (extras.toId !== undefined) m.toId = extras.toId;
  if (extras.chainPos !== undefined) m.chainPos = extras.chainPos;
  if (extras.stealCountAfter !== undefined) m.stealCountAfter = extras.stealCountAfter;
  if (extras.froze !== undefined) m.froze = extras.froze;
  if (extras.limitAt !== undefined) m.limitAt = extras.limitAt;
  if (extras.changes !== undefined) m.changes = extras.changes;
  d.moves = [...d.moves, m];
}

function stageOf(s: GameState): MoveStage {
  switch (s.phase) {
    case 'playing':
      return 'turn';
    case 'final':
      return 'final';
    case 'done':
      return 'after';
    case 'setup':
      return 'start';
  }
}

/** Case-insensitive clash with any player who is active or left early (E4). */
function assertUniqueName(s: GameState, name: string, exceptId?: PlayerId): void {
  const key = name.toLowerCase();
  for (const p of Object.values(s.players)) {
    if (p.id === exceptId || !(p.active || p.leftEarly)) continue;
    if (p.name.toLowerCase() !== key) continue;
    // Names of players who left stay reserved so history stays unambiguous; say why, though.
    if (!p.active) reject('DUPLICATE_NAME', `${p.name} left the game earlier. Use a different name (e.g. "${p.name} 2").`);
    reject('DUPLICATE_NAME', `${p.name} is already in the game.`);
  }
}

function requireName(raw: string): string {
  const name = normalizeName(raw);
  if (name === '') reject('EMPTY_NAME', 'Enter a name.');
  return name;
}

function requireActivePlayer(s: GameState, id: PlayerId): Player {
  const p = findPlayer(s, id);
  if (!p || !p.active) reject('UNKNOWN_PLAYER', "That player isn't in the game.");
  return p;
}

function requireGift(s: GameState, id: GiftId): Gift {
  const g = findGift(s, id);
  if (!g) reject('UNKNOWN_GIFT', "That gift isn't in the game.");
  return g;
}

function createGift(d: GameState, addedWithId: PlayerId | null, wrapping: string, bringerId: PlayerId | null): Gift {
  const number = d.nextGiftNum;
  const gift: Gift = {
    id: `g${number}`,
    number,
    wrapping,
    addedWithId,
    bringerId,
    status: 'wrapped',
    openIndex: null,
    label: '',
    emoji: '',
    holderId: null,
    openedById: null,
    stealCount: 0,
    holders: [],
    wentHome: false,
  };
  d.nextGiftNum = number + 1;
  d.gifts[gift.id] = gift;
  d.giftOrder.push(gift.id);
  return gift;
}

function deleteGift(d: GameState, id: GiftId): void {
  delete d.gifts[id];
  d.giftOrder = d.giftOrder.filter((g) => g !== id);
}

function isPermutation(next: readonly PlayerId[], current: readonly PlayerId[]): boolean {
  if (next.length !== current.length) return false;
  const want = new Set(current);
  const seen = new Set<PlayerId>();
  for (const id of next) {
    if (!want.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

function hasPlayedAMove(s: GameState): boolean {
  return s.moves.some((m) => m.kind === 'open' || m.kind === 'steal');
}

function reorderAllowed(s: GameState): void {
  requirePhase(s, ['setup', 'playing'], "The order can't change after the final round starts.");
  if (s.phase === 'playing' && hasPlayedAMove(s)) {
    reject('CANNOT_REORDER', 'The order is set once the first gift is opened. Use "Skip for now" instead.');
  }
}

function applyOrder(d: GameState, s: GameState, ctx: MoveContext, order: PlayerId[]): void {
  d.order = order;
  if (s.phase === 'playing') {
    d.turn = freshTurn(d, 0);
    pushMove(d, ctx, 'reorder', order[0] ?? null);
  }
}

/** Reduces a validated-shape event; throws EngineException on rejection. Never mutates `s`. */
function reduce(s: GameState, e: LoggedEvent, eventIndex: number): GameState {
  const ctx: MoveContext = {
    eventIndex,
    at: e.at,
    stage: stageOf(s),
    turnNumber: s.phase === 'playing' && s.turn ? s.turn.index + 1 : 0,
  };

  switch (e.type) {
    case 'SET_TITLE': {
      const title = normalizeText(e.title, TITLE_MAX);
      if (title === s.title) reject('INVALID_EDIT', 'The title is unchanged.');
      const d = cloneState(s);
      d.title = title;
      return d;
    }

    case 'ADD_PLAYER': {
      requirePhase(s, ['setup', 'playing'], 'New players can only join before the final round.');
      const name = requireName(e.name);
      assertUniqueName(s, name);
      const bringsGift = e.bringsGift !== false;
      if (s.phase === 'playing' && !bringsGift && wrappedGifts(s).length < stillToOpen(s) + 1) {
        reject('NOT_ENOUGH_GIFTS', JOIN_REASON_NO_GIFT);
      }
      const d = cloneState(s);
      const id = `p${d.nextPlayerNum}`;
      d.nextPlayerNum += 1;
      d.players[id] = {
        id,
        name,
        active: true,
        leftEarly: false,
        lateJoin: s.phase === 'playing',
        offLimits: false,
        timesRobbed: 0,
      };
      d.order.push(id);
      if (bringsGift) {
        const wrapping = normalizeText(e.wrapping ?? '', WRAPPING_MAX);
        createGift(d, id, wrapping, wrapping !== '' ? id : null);
      }
      if (s.phase === 'playing') pushMove(d, ctx, 'lateJoin', id);
      return d;
    }

    case 'RENAME_PLAYER': {
      const p = findPlayer(s, e.playerId);
      if (!p) reject('UNKNOWN_PLAYER', "That player isn't in the game.");
      const name = requireName(e.name);
      assertUniqueName(s, name, p.id);
      if (name === p.name) reject('INVALID_EDIT', 'The name is unchanged.');
      const d = cloneState(s);
      getPlayer(d, p.id).name = name;
      return d;
    }

    case 'SET_OFF_LIMITS': {
      requirePhase(s, ['setup', 'playing', 'final'], 'The game is over.');
      const p = requireActivePlayer(s, e.playerId);
      if (p.offLimits === e.offLimits) reject('INVALID_EDIT', 'Nothing changed.');
      const d = cloneState(s);
      getPlayer(d, p.id).offLimits = e.offLimits;
      return d;
    }

    case 'REMOVE_PLAYER':
      return removePlayer(s, e, ctx);

    case 'ADD_GIFT': {
      requirePhase(s, ['setup', 'playing'], 'Gifts can only be added before the final round.');
      const addedWithId = e.addedWithId ?? null;
      if (addedWithId !== null && !findPlayer(s, addedWithId)) {
        reject('UNKNOWN_PLAYER', "That player isn't in the game.");
      }
      const d = cloneState(s);
      const wrapping = normalizeText(e.wrapping ?? '', WRAPPING_MAX);
      const gift = createGift(d, addedWithId, wrapping, wrapping !== '' ? addedWithId : null);
      if (s.phase === 'playing') pushMove(d, ctx, 'lateGift', null, { giftId: gift.id });
      return d;
    }

    case 'REMOVE_GIFT': {
      requirePhase(s, ['setup', 'playing'], 'Gifts can only be removed before the final round.');
      const g = requireGift(s, e.giftId);
      if (g.status !== 'wrapped') reject('GIFT_NOT_WRAPPED', 'Only wrapped gifts can be removed.');
      if (s.phase === 'playing' && wrappedGifts(s).length - 1 < stillToOpen(s)) {
        reject('NOT_ENOUGH_GIFTS', 'Everyone still to go needs a gift to open.');
      }
      const d = cloneState(s);
      deleteGift(d, g.id);
      return d;
    }

    case 'SET_ORDER': {
      reorderAllowed(s);
      if (!isPermutation(e.order, s.order)) {
        reject('INVALID_ORDER', 'The new order must list every player exactly once.');
      }
      const d = cloneState(s);
      applyOrder(d, s, ctx, [...e.order]);
      return d;
    }

    case 'SHUFFLE': {
      reorderAllowed(s);
      const d = cloneState(s);
      applyOrder(d, s, ctx, seededShuffle(s.order, e.seed));
      return d;
    }

    case 'SET_RULES':
      return setRules(s, e.rules, ctx);

    case 'START_GAME': {
      requirePhase(s, ['setup'], 'The game has already started.');
      const can = canStart(s);
      if (!can.ok) {
        if (can.reason === 'NOT_ENOUGH_GIFTS') {
          const k = can.missingGifts ?? 1;
          reject('NOT_ENOUGH_GIFTS', `Add ${k} more gift${k === 1 ? '' : 's'} or remove a player.`);
        }
        reject('NOT_ENOUGH_PLAYERS', 'Add at least 2 players.');
      }
      const d = cloneState(s);
      d.phase = 'playing';
      d.turn = freshTurn(d, 0);
      pushMove(d, ctx, 'start', d.turn.actorId);
      return d;
    }

    case 'OPEN': {
      requirePhase(s, ['playing'], 'Gifts are opened during regular turns.');
      const g = requireGift(s, e.giftId);
      if (g.status !== 'wrapped') reject('GIFT_NOT_WRAPPED', 'That gift is already open.');
      const d = cloneState(s);
      const turn = d.turn;
      if (!turn) throw new Error('playing without a turn');
      const actor = turn.actorId;
      const gift = getGift(d, g.id);
      gift.status = 'opened';
      gift.holderId = actor;
      gift.openedById = actor;
      gift.holders = [actor];
      gift.openIndex = d.nextOpenIndex;
      d.nextOpenIndex += 1;
      gift.label = normalizeText(e.label ?? '', LABEL_MAX);
      gift.emoji = normalizeText(e.emoji ?? '', EMOJI_MAX);
      pushMove(d, ctx, 'open', actor, { giftId: gift.id });
      advance(d);
      return d;
    }

    case 'STEAL': {
      requirePhase(s, ['playing'], 'Steals happen during regular turns.');
      const g = requireGift(s, e.giftId);
      const option = stealOptionFor(s, g.id);
      if (!option) {
        reject(
          'ILLEGAL_STEAL',
          g.status === 'wrapped'
            ? "That gift is still wrapped. Open it instead."
            : g.wentHome
              ? 'That gift went home.'
              : "You can't steal your own gift.",
        );
      }
      if (!option.legal) reject('ILLEGAL_STEAL', "That gift can't be taken right now.", option.reasons);
      const d = cloneState(s);
      const turn = d.turn;
      if (!turn) throw new Error('playing without a turn');
      const thief = turn.actorId;
      const victim = option.holderId;
      const gift = getGift(d, g.id);
      gift.holderId = thief;
      gift.holders.push(thief);
      gift.stealCount += 1;
      getPlayer(d, victim).timesRobbed += 1;
      turn.steals += 1;
      turn.stolenGiftIds.push(gift.id);
      turn.takenFrom[victim] = [...(turn.takenFrom[victim] ?? []), gift.id];
      turn.lastSteal = { giftId: gift.id, fromId: victim };
      turn.actorId = victim;
      const limit = d.rules.stealLimit;
      pushMove(d, ctx, 'steal', thief, {
        giftId: gift.id,
        fromId: victim,
        chainPos: turn.steals,
        stealCountAfter: gift.stealCount,
        froze: limit !== null && gift.stealCount === limit,
        limitAt: limit,
      });
      return d;
    }

    case 'DEFER_TURN': {
      requirePhase(s, ['playing'], 'Only a regular turn can be skipped.');
      if (!canDefer(s)) {
        reject(
          'CANNOT_DEFER',
          s.turn && s.turn.steals > 0 ? 'Wait until this turn ends.' : "There's nobody left to go ahead of them.",
        );
      }
      const d = cloneState(s);
      const turn = d.turn;
      if (!turn) throw new Error('playing without a turn');
      const [deferred] = d.order.splice(turn.index, 1);
      if (deferred === undefined) throw new Error('defer: no current player');
      d.order.push(deferred);
      d.turn = freshTurn(d, turn.index);
      pushMove(d, ctx, 'defer', deferred);
      return d;
    }

    case 'FINAL_SWAP': {
      requirePhase(s, ['final'], 'Swaps happen in the final round.');
      const g = requireGift(s, e.giftId);
      const option = stealOptionFor(s, g.id);
      if (!option) {
        reject(
          'ILLEGAL_SWAP',
          g.status === 'wrapped'
            ? 'Wrapped gifts are not part of the final swap.'
            : g.wentHome
              ? 'That gift went home.'
              : "That's already theirs.",
        );
      }
      if (!option.legal) reject('ILLEGAL_SWAP', "That gift can't be swapped for right now.", option.reasons);
      const d = cloneState(s);
      const final = d.final;
      if (!final) throw new Error('final without final state');
      const actor = final.actorId;
      const holder = option.holderId;
      const own = heldGift(d, actor);
      if (!own) reject('ILLEGAL_SWAP', 'There is nothing to swap with.');
      const gift = getGift(d, g.id);
      gift.holderId = actor;
      gift.holders.push(actor);
      own.holderId = holder;
      own.holders.push(holder);
      gift.stealCount += 1;
      getPlayer(d, holder).timesRobbed += 1;
      final.takenGiftIds.push(gift.id);
      final.swaps += 1;
      const limit = d.rules.stealLimit;
      pushMove(d, ctx, 'finalSwap', actor, {
        giftId: gift.id,
        otherGiftId: own.id,
        fromId: holder,
        stealCountAfter: gift.stealCount,
        froze: limit !== null && gift.stealCount === limit,
        limitAt: limit,
      });
      if (d.rules.finalRound === 'chain') final.actorId = holder;
      else finishFinal(d);
      return d;
    }

    case 'FINAL_KEEP': {
      requirePhase(s, ['final'], 'Keeping happens in the final round.');
      const d = cloneState(s);
      const final = d.final;
      if (!final) throw new Error('final without final state');
      const kept = heldGift(d, final.actorId);
      pushMove(d, ctx, 'finalKeep', final.actorId, kept ? { giftId: kept.id } : {});
      finishFinal(d);
      return d;
    }

    case 'END_GAME': {
      requirePhase(s, ['final'], 'The game can be wrapped up during the final round.');
      const d = cloneState(s);
      pushMove(d, ctx, 'endGame', null);
      finishFinal(d);
      return d;
    }

    case 'EDIT_GIFT':
      return editGift(s, e);

    case 'TRADE':
      return trade(s, e, ctx);
  }
}

function removePlayer(s: GameState, e: Extract<LoggedEvent, { type: 'REMOVE_PLAYER' }>, ctx: MoveContext): GameState {
  requirePhase(s, ['setup', 'playing', 'final'], 'The game is over.');
  const p = requireActivePlayer(s, e.playerId);
  const index = s.order.indexOf(p.id);
  if (index < 0) reject('UNKNOWN_PLAYER', "That player isn't in the game.");
  const poolGift = removableGiftOf(s, p.id);
  if (e.removeGift && !poolGift) reject('CANNOT_REMOVE', `${p.name} has no wrapped gift in the pile.`);

  const d = cloneState(s);
  const player = getPlayer(d, p.id);
  player.active = false;
  d.order.splice(index, 1);
  const dropPoolGift = () => {
    if (e.removeGift && poolGift) deleteGift(d, poolGift.id);
  };

  if (s.phase === 'setup') {
    dropPoolGift();
    return d;
  }

  if (s.phase === 'final' && s.final?.actorId === p.id) {
    reject('CANNOT_REMOVE', `${p.name} is up for the final swap. Finish it first.`);
  }
  if (s.phase === 'playing' && s.turn && s.turn.steals !== 0) reject('CANNOT_REMOVE', REMOVE_REASON_MID_CHAIN);
  if (s.order.length - 1 < 2) reject('CANNOT_REMOVE', REMOVE_REASON_MIN_PLAYERS);
  player.leftEarly = true;

  if (s.phase === 'final') {
    if (e.removeGift) reject('CANNOT_REMOVE', `${p.name} is taking a gift home; the pile stays as it is.`);
    const gift = heldGift(d, p.id);
    if (gift) gift.wentHome = true;
    pushMove(d, ctx, 'leave', p.id, gift ? { giftId: gift.id } : {});
    return d;
  }

  // playing (E8)
  const turn = d.turn;
  if (!turn) throw new Error('playing without a turn');

  if (index < turn.index) {
    // (a) Holds a gift: it goes home with them.
    if (e.removeGift) reject('CANNOT_REMOVE', `${p.name} is taking a gift home; the pile stays as it is.`);
    const gift = heldGift(d, p.id);
    if (gift) gift.wentHome = true;
    turn.index -= 1;
    pushMove(d, ctx, 'leave', p.id, gift ? { giftId: gift.id } : {});
    return d;
  }

  // (b) Unplayed, or (c) the current actor. Either way they hold nothing.
  dropPoolGift();
  if (index === turn.index) {
    if (turn.index < d.order.length) d.turn = freshTurn(d, turn.index);
    else enterFinalOrDone(d);
  }
  pushMove(d, ctx, 'leave', p.id);
  return d;
}

function setRules(s: GameState, rules: Partial<Rules>, ctx: MoveContext): GameState {
  requirePhase(s, ['setup', 'playing', 'final'], "House rules can't change after the game.");
  const invalid = validateRules(rules);
  if (invalid) throw new EngineException(invalid);
  const next = normalizeRules(rules);
  if (s.phase === 'final' && next.finalRound !== undefined && next.finalRound !== s.rules.finalRound) {
    reject('INVALID_RULES', "Can't change the final round once it's started");
  }
  const changedKeys = RULE_KEYS.filter((k) => next[k] !== undefined && next[k] !== s.rules[k]);
  if (changedKeys.length === 0) reject('INVALID_RULES', 'Nothing changed.');
  const d = cloneState(s);
  d.rules = { ...d.rules, ...next };
  if (s.phase === 'playing' || s.phase === 'final') {
    const changes: Partial<GameRules> = {};
    for (const k of GAME_RULE_KEYS) {
      if (changedKeys.includes(k)) Object.assign(changes, { [k]: d.rules[k] });
    }
    if (Object.keys(changes).length > 0) pushMove(d, ctx, 'rules', null, { changes });
  }
  return d;
}

function editGift(s: GameState, e: Extract<LoggedEvent, { type: 'EDIT_GIFT' }>): GameState {
  const g = requireGift(s, e.giftId);
  if ((e.label !== undefined || e.emoji !== undefined) && g.status !== 'opened') {
    reject('INVALID_EDIT', 'A gift can be named once it has been opened.');
  }
  if (e.bringerId !== undefined && e.bringerId !== null && !findPlayer(s, e.bringerId)) {
    reject('UNKNOWN_PLAYER', "That player isn't in the game.");
  }
  const d = cloneState(s);
  const gift = getGift(d, g.id);
  let changed = false;
  if (e.label !== undefined) {
    const label = normalizeText(e.label, LABEL_MAX);
    changed ||= label !== gift.label;
    gift.label = label;
  }
  if (e.emoji !== undefined) {
    const emoji = normalizeText(e.emoji, EMOJI_MAX);
    changed ||= emoji !== gift.emoji;
    gift.emoji = emoji;
  }
  if (e.wrapping !== undefined) {
    const wrapping = normalizeText(e.wrapping, WRAPPING_MAX);
    changed ||= wrapping !== gift.wrapping;
    gift.wrapping = wrapping;
  }
  if (e.bringerId !== undefined) {
    changed ||= e.bringerId !== gift.bringerId;
    gift.bringerId = e.bringerId;
  }
  if (!changed) reject('INVALID_EDIT', 'Nothing changed.');
  return d;
}

function trade(s: GameState, e: Extract<LoggedEvent, { type: 'TRADE' }>, ctx: MoveContext): GameState {
  requirePhase(s, ['done'], 'Trades happen after the game.');
  const a = findGift(s, e.giftA);
  const b = findGift(s, e.giftB);
  if (!a || !b || a.id === b.id) reject('INVALID_TRADE', 'Pick two different gifts.');
  if (a.status !== 'opened' || b.status !== 'opened') reject('INVALID_TRADE', 'Only opened gifts can be traded.');
  if (a.wentHome || b.wentHome) reject('INVALID_TRADE', 'That gift already went home.');
  const holderA = a.holderId;
  const holderB = b.holderId;
  if (holderA === null || holderB === null || holderA === holderB) {
    reject('INVALID_TRADE', 'Both gifts need different holders.');
  }
  const d = cloneState(s);
  const ga = getGift(d, a.id);
  const gb = getGift(d, b.id);
  ga.holderId = holderB;
  ga.holders.push(holderB);
  gb.holderId = holderA;
  gb.holders.push(holderA);
  pushMove(d, ctx, 'trade', holderA, { giftId: a.id, otherGiftId: b.id, fromId: holderA, toId: holderB });
  return d;
}
