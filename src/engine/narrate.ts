import { canUndo } from './doc';
import { describeRuleChanges } from './rules';
import { normalizeName } from './guards';
import {
  actorId,
  actorRole,
  canSteal,
  findGift,
  findPlayer,
  giftDisplayName,
  heldGift,
  lastMove,
  playerName,
  stealOptions,
  turnLabel,
  upNext,
  wrappedGifts,
} from './selectors';
import type {
  BannerCopy,
  GameDoc,
  GameEvent,
  GameState,
  GiftId,
  IneligibleReason,
  MoveRecord,
  PlayerId,
} from './types';

export const STEAL_VERBS: readonly string[] = ['Snatched!', 'Swiped!', 'Pilfered!', 'Yoink.'];

/** Names longer than this step the banner font down (BannerCopy.long). */
export const LONG_NAME = 18;

/** STEAL_VERBS[seq % 4] */
export function stealVerb(seq: number): string {
  const n = STEAL_VERBS.length;
  const i = ((Math.trunc(seq) % n) + n) % n;
  return STEAL_VERBS[i] ?? 'Swiped!';
}

function count(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Display name for a gift id; 'a gift' if it no longer exists. */
function giftName(s: GameState, id: GiftId | undefined): string {
  const g = findGift(s, id);
  return g ? giftDisplayName(g) : 'a gift';
}

/** Player name, with a neutral fallback so copy never has a hole in it. */
function who(s: GameState, id: PlayerId | null | undefined): string {
  return playerName(s, id) || 'Someone';
}

/**
 * "1/3", or "4×" past the limit / with no limit, for a steal or final swap. Reads the freeze limit
 * in force when the move was made (`limitAt`), so a later rule change doesn't rewrite history.
 */
export function stealCountText(s: GameState, m: MoveRecord): string {
  const c = m.stealCountAfter ?? 0;
  const limit = m.limitAt !== undefined ? m.limitAt : s.rules.stealLimit;
  return limit === null || c > limit ? `${c}×` : `${c}/${limit}`;
}

/** Past tense, no next-actor suffix (§5.8). */
export function narrateMove(s: GameState, m: MoveRecord): string {
  const a = who(s, m.actorId);
  switch (m.kind) {
    case 'start':
      return `The game began. ${a} went first.`;
    case 'open':
      return `${a} opened ${giftName(s, m.giftId)}.`;
    case 'steal': {
      const base = `${a} took ${giftName(s, m.giftId)} from ${who(s, m.fromId)}`;
      if (m.froze) return `${base}. Frozen solid.`;
      return `${base} (${stealCountText(s, m)}).`;
    }
    case 'finalSwap': {
      const text = `${a} swapped ${giftName(s, m.otherGiftId)} for ${giftName(s, m.giftId)} with ${who(s, m.fromId)}.`;
      return m.froze ? `${text} Frozen solid.` : text;
    }
    case 'finalKeep':
      return `${a} kept ${giftName(s, m.giftId)}.`;
    case 'endGame':
      return 'The host wrapped it up.';
    case 'trade':
      return `${who(s, m.fromId)} and ${who(s, m.toId)} traded gifts.`;
    case 'defer':
      return `${a} will go later.`;
    case 'lateJoin':
      return `Welcome, ${a}! ${a} goes last.`;
    case 'lateGift':
      return 'Another gift joined the pile.';
    case 'leave':
      return m.giftId !== undefined ? `${a} headed home with ${giftName(s, m.giftId)}.` : `${a} left the game.`;
    case 'rules': {
      const bullets = describeRuleChanges(m.changes ?? {}, s.rules, playerName(s, s.order[0]));
      return bullets.length > 0 ? `House rules changed: ${bullets.join(' · ')}.` : 'House rules changed.';
    }
    case 'reorder':
      return `New order. ${a} goes first.`;
  }
}

/** Present tense: who acts now (§5.8). */
export function narrateNext(s: GameState): string {
  const a = who(s, actorId(s));
  switch (actorRole(s)) {
    case 'turn':
      return `${a}'s up: open a gift or steal.`;
    case 'victim':
      return `${a}, your move.`;
    case 'final':
      return `${a}, swap or keep?`;
    case 'none':
      return s.phase === 'done' ? "That's a wrap." : '';
  }
}

export function reasonText(s: GameState, r: IneligibleReason, holderId?: PlayerId): string {
  const holder = playerName(s, holderId);
  switch (r) {
    case 'frozen':
      return "Frozen · can't be stolen";
    case 'offLimits':
      return holder ? `${holder} is off-limits` : 'Off-limits';
    case 'turnCap':
      return 'Steal limit for this turn reached';
    case 'stealBack': {
      const actor = playerName(s, actorId(s));
      return actor ? `Just taken from ${actor}` : 'Just taken';
    }
    case 'stolenThisTurn':
      return 'Already stolen this turn';
    case 'holderProtected':
      return holder ? `${holder} is safe now` : 'Safe now';
    case 'alreadySwapped':
      return 'Already swapped this round';
  }
}

/** "Nothing's up for grabs. {A} keeps {gift}." (final round with no legal targets). */
function finalKeepsText(s: GameState): string {
  const actor = actorId(s);
  const held = actor ? heldGift(s, actor) : null;
  return `Nothing's up for grabs. ${who(s, actor)} keeps ${held ? giftDisplayName(held) : 'their gift'}.`;
}

/** Copy for canSteal's reason; null when stealing is possible. */
export function cantStealText(s: GameState): string | null {
  const c = canSteal(s);
  if (c.ok || !c.reason) return null;
  if (s.phase === 'final') return finalKeepsText(s);
  switch (c.reason) {
    case 'none-opened':
      return 'Nothing to steal yet. Open one!';
    case 'turn-cap':
      return `That's ${count(s.turn?.steals ?? 0, 'steal')} this turn. Time to open one.`;
    case 'all-blocked':
      return allBlockedText(s);
  }
}

/**
 * Copy for 'all-blocked', named after what actually blocks the candidates (§2.3): only claim
 * "frozen" / "off-limits" when those are the reasons, so guests don't argue about frozen gifts
 * that aren't frozen.
 */
function allBlockedText(s: GameState): string {
  const options = stealOptions(s);
  if (options.length > 0 && options.every((o) => o.reasons.includes('frozen'))) {
    return "Everything's frozen. Open one!";
  }
  if (options.length > 0 && options.every((o) => o.reasons.includes('frozen') || o.reasons.includes('offLimits'))) {
    return "Everything's frozen or off-limits. Open one!";
  }
  return 'Nothing can be stolen right now. Open one!';
}

function banner(tone: BannerCopy['tone'], overline: string, name: string, hint: string, meta: string): BannerCopy {
  return { tone, overline, name, hint, meta, long: name.length > LONG_NAME };
}

function openOrStealHint(legalCount: number): string {
  return legalCount > 0 ? `Open a gift or steal one of ${legalCount}` : 'Open a gift';
}

/** The most recent steal of the current turn (the banner's drama line). */
function lastStealThisTurn(s: GameState): MoveRecord | null {
  for (let i = s.moves.length - 1; i >= 0; i--) {
    const m = s.moves[i];
    if (!m) continue;
    if (m.kind === 'steal') return m;
    if (m.kind === 'open' || m.kind === 'start') return null;
  }
  return null;
}

export function bannerCopy(s: GameState): BannerCopy {
  const title = s.title || 'White Elephant';
  switch (s.phase) {
    case 'setup': {
      const gifts = wrappedGifts(s).length;
      return banner('setup', 'Getting ready', title, `${count(s.order.length, 'player')} · ${count(gifts, 'gift')}`, '');
    }
    case 'done':
      return banner('done', title, "That's a wrap.", 'See who went home with what', '');
    case 'final': {
      const actor = actorId(s);
      const a = who(s, actor);
      const legal = stealOptions(s).filter((o) => o.legal).length;
      const held = actor ? heldGift(s, actor) : null;
      const heldName = held ? giftDisplayName(held) : 'their gift';
      const hint = legal > 0 ? `Swap for one of ${legal}, or keep ${heldName}.` : finalKeepsText(s);
      const swaps = s.final?.swaps ?? 0;
      return banner('final', 'Final swap', `${a}, final swap?`, hint, swaps > 0 ? `${count(swaps, 'swap')} so far` : '');
    }
    case 'playing': {
      const turn = s.turn;
      const label = turnLabel(s);
      const a = who(s, turn?.actorId);
      const options = stealOptions(s);
      const legal = options.filter((o) => o.legal).length;
      const turnText = label ? `Turn ${label.turn} of ${label.of}` : '';
      if (!turn || turn.steals === 0) {
        const next = upNext(s, 2).map((id) => who(s, id));
        const meta =
          next.length >= 2 ? `Next: ${next[0]}, then ${next[1]}` : next.length === 1 ? `Next: ${next[0]}` : 'Last turn';
        return banner('turn', turnText, `${a}'s up`, openOrStealHint(legal), meta);
      }
      // Victim mid-chain.
      const steal = lastStealThisTurn(s);
      let overline = '';
      if (steal) {
        const thief = who(s, steal.actorId);
        const gift = giftName(s, steal.giftId);
        overline = steal.froze ? `Frozen solid. ${thief} keeps ${gift}.` : `${stealVerb(steal.seq)} ${thief} took ${gift}.`;
      }
      const legalIds = new Set(options.filter((o) => o.legal).map((o) => o.giftId));
      const blocked = (turn.takenFrom[turn.actorId] ?? []).filter((id) => !legalIds.has(id)).map((id) => giftName(s, id));
      let hint = openOrStealHint(legal);
      if (blocked.length > 0) {
        const shown = blocked.slice(0, 2).join(', ');
        const more = blocked.length > 2 ? ` +${blocked.length - 2}` : '';
        hint += ` · not ${shown}${more}`;
      }
      return banner('victim', overline, `${a}, your move`, hint, `${turnText} · Steal ${turn.steals} this turn`);
    }
  }
}

/** Short noun phrase for undoing non-move events ("rename", "edit to Socks"). */
export function describeEvent(s: GameState, e: GameEvent): string {
  switch (e.type) {
    case 'SET_TITLE':
      return 'title change';
    case 'ADD_PLAYER': {
      const name = normalizeName(e.name);
      return name ? `adding ${name}` : 'adding a player';
    }
    case 'RENAME_PLAYER':
      return 'rename';
    case 'SET_OFF_LIMITS':
      return 'off-limits change';
    case 'REMOVE_PLAYER': {
      const name = findPlayer(s, e.playerId)?.name;
      return name ? `removing ${name}` : 'removing a player';
    }
    case 'ADD_GIFT':
      return 'adding a gift';
    case 'REMOVE_GIFT':
      return 'removing a gift';
    case 'SET_ORDER':
      return 'order change';
    case 'SHUFFLE':
      return 'shuffle';
    case 'SET_RULES':
      return 'rule change';
    case 'EDIT_GIFT': {
      const g = findGift(s, e.giftId);
      return g ? `edit to ${giftDisplayName(g)}` : 'gift edit';
    }
    case 'START_GAME':
      return 'start';
    case 'OPEN':
      return 'opening a gift';
    case 'STEAL':
      return 'steal';
    case 'DEFER_TURN':
      return 'skip';
    case 'FINAL_SWAP':
      return 'final swap';
    case 'FINAL_KEEP':
      return 'keep';
    case 'END_GAME':
      return 'ending the game';
    case 'TRADE':
      return 'trade';
  }
}

/** null iff !canUndo(doc). `s` is the state at doc.cursor. */
export function undoLabel(s: GameState, doc: GameDoc): string | null {
  if (!canUndo(doc)) return null;
  const m = lastMove(s);
  if (m && m.eventIndex === doc.cursor - 1) return `Undo: ${narrateMove(s, m).replace(/\.$/, '')}`;
  const e = doc.events[doc.cursor - 1];
  return e ? `Undo ${describeEvent(s, e)}` : null;
}
