import { findGift, giftDisplayName, holdings, isFrozen, leftoverGifts, playerName } from './selectors';
import type { Award, AwardId, GameState, GiftId, PlayerId } from './types';

/** An award names at most this many tied winners; a bigger tie isn't much of an award, so it's omitted. */
export const MAX_AWARD_WINNERS = 3;
/** computeAwards returns at most this many awards. */
export const MAX_AWARDS = 4;

export const AWARD_TITLES: Record<AwardId, string> = {
  mostCoveted: 'Most Coveted',
  stickyFingers: 'Sticky Fingers',
  chainReaction: 'Chain Reaction',
  frostmaker: 'Frostmaker',
  hotPotato: 'Hot Potato',
  steadfast: 'Steadfast',
};

/** Minimum score for each ranked award. */
export const AWARD_THRESHOLDS = {
  mostCoveted: 2, // stolen at least twice (steals and final swaps)
  stickyFingers: 2, // took at least two gifts
  chainReaction: 3, // a single turn with at least three steals
  frostmaker: 1, // froze at least one gift
  hotPotato: 3, // held at least three different gifts (trades excluded)
} as const;

function times(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
}

function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Keys with the highest score ≥ min, in first-seen order; null if none qualify or the tie is too big. */
function leaders<K>(scores: Map<K, number>, min: number): { keys: K[]; score: number } | null {
  let best = -Infinity;
  for (const v of scores.values()) if (v > best) best = v;
  if (best < min) return null;
  const keys = [...scores].filter(([, v]) => v === best).map(([k]) => k);
  if (keys.length === 0 || keys.length > MAX_AWARD_WINNERS) return null;
  return { keys, score: best };
}

function bump<K>(m: Map<K, number>, k: K, by = 1): void {
  m.set(k, (m.get(k) ?? 0) + by);
}

/** Fixed priority, non-empty only, max 4. */
export function computeAwards(s: GameState): Award[] {
  const awards: Award[] = [];
  const names = (ids: PlayerId[]) => ids.map((id) => playerName(s, id) || 'Someone');
  const gifts = (ids: GiftId[]) =>
    ids.map((id) => {
      const g = findGift(s, id);
      return g ? giftDisplayName(g) : 'A gift';
    });

  // Most Coveted: the gift taken most often (steals + final swaps = stealCount).
  const coveted = new Map<GiftId, number>();
  for (const id of s.giftOrder) {
    const g = s.gifts[id];
    if (g && g.status === 'opened') coveted.set(id, g.stealCount);
  }
  const mc = leaders(coveted, AWARD_THRESHOLDS.mostCoveted);
  if (mc) awards.push({ id: 'mostCoveted', title: AWARD_TITLES.mostCoveted, winners: gifts(mc.keys), detail: `Stolen ${times(mc.score)}` });

  // Sticky Fingers: the player who took the most gifts (steals + final swaps).
  const takers = new Map<PlayerId, number>();
  for (const m of s.moves) if ((m.kind === 'steal' || m.kind === 'finalSwap') && m.actorId) bump(takers, m.actorId);
  const sf = leaders(takers, AWARD_THRESHOLDS.stickyFingers);
  if (sf) {
    awards.push({ id: 'stickyFingers', title: AWARD_TITLES.stickyFingers, winners: names(sf.keys), detail: `Took ${plural(sf.score, 'gift')}` });
  }

  // Chain Reaction: whoever's turn set off the longest steal chain.
  const chains = new Map<PlayerId, number>();
  let owner: PlayerId | null = null;
  for (const m of s.moves) {
    if (m.kind !== 'steal') continue;
    if (m.chainPos === 1) owner = m.actorId;
    if (owner !== null) chains.set(owner, Math.max(chains.get(owner) ?? 0, m.chainPos ?? 0));
  }
  const cr = leaders(chains, AWARD_THRESHOLDS.chainReaction);
  if (cr) {
    awards.push({ id: 'chainReaction', title: AWARD_TITLES.chainReaction, winners: names(cr.keys), detail: `Set off a ${cr.score}-steal chain` });
  }

  // Frostmaker: the player whose takes froze the most gifts.
  const freezes = new Map<PlayerId, number>();
  for (const m of s.moves) if ((m.kind === 'steal' || m.kind === 'finalSwap') && m.froze && m.actorId) bump(freezes, m.actorId);
  const fm = leaders(freezes, AWARD_THRESHOLDS.frostmaker);
  if (fm) {
    awards.push({ id: 'frostmaker', title: AWARD_TITLES.frostmaker, winners: names(fm.keys), detail: `Froze ${plural(fm.score, 'gift')}` });
  }

  // Hot Potato and Steadfast need each player's holdings history (trades excluded).
  const held = new Map<PlayerId, Set<GiftId>>();
  const hold = (p: PlayerId | null | undefined, g: GiftId | undefined) => {
    if (!p || !g) return;
    const set = held.get(p) ?? new Set<GiftId>();
    set.add(g);
    held.set(p, set);
  };
  for (const m of s.moves) {
    if (m.kind === 'open' || m.kind === 'steal') hold(m.actorId, m.giftId);
    else if (m.kind === 'finalSwap') {
      hold(m.actorId, m.giftId);
      hold(m.fromId, m.otherGiftId);
    }
  }
  const potato = new Map<PlayerId, number>();
  for (const [p, set] of held) potato.set(p, set.size);
  const hp = leaders(potato, AWARD_THRESHOLDS.hotPotato);
  if (hp) {
    awards.push({ id: 'hotPotato', title: AWARD_TITLES.hotPotato, winners: names(hp.keys), detail: `Held ${hp.score} different gifts` });
  }

  // Steadfast: held exactly one gift all game and was never robbed. Shown only for 1–3 such players.
  const steady: PlayerId[] = [];
  for (const id of s.order) {
    const p = s.players[id];
    if (p && p.timesRobbed === 0 && held.get(id)?.size === 1) steady.push(id);
  }
  if (steady.length >= 1 && steady.length <= MAX_AWARD_WINNERS) {
    awards.push({
      id: 'steadfast',
      title: AWARD_TITLES.steadfast,
      winners: names(steady),
      detail: steady.length === 1 ? 'Kept one gift all game' : 'Each kept one gift all game',
    });
  }

  return awards.slice(0, MAX_AWARDS);
}

/**
 * Plain-text recap for the group chat (no emoji). Example:
 *
 *   Office Swap · Dec 18
 *
 *   Who went home with what
 *   Ann: Candle
 *   Ben: Socks (stolen 3×, frozen)
 *   Eve went home early with Lamp
 *
 *   Still under the tree: Gift #5 (big gold bag)
 *
 *   Awards
 *   Most Coveted: Socks · Stolen 3 times
 */
export function recapText(s: GameState, dateLabel: string): string {
  const title = s.title || 'White Elephant';
  const sections: string[][] = [[dateLabel ? `${title} · ${dateLabel}` : title]];

  const lines: string[] = ['Who went home with what'];
  for (const row of holdings(s)) {
    const name = row.player.name;
    const g = row.gift;
    if (!g) {
      lines.push(`${name}: nothing yet`);
      continue;
    }
    const notes: string[] = [];
    if (g.stealCount > 0) notes.push(`stolen ${g.stealCount}×`);
    if (isFrozen(s, g.id)) notes.push('frozen');
    const suffix = notes.length > 0 ? ` (${notes.join(', ')})` : '';
    lines.push(row.status === 'left' ? `${name} went home early with ${giftDisplayName(g)}${suffix}` : `${name}: ${giftDisplayName(g)}${suffix}`);
  }
  sections.push(lines);

  const leftovers = leftoverGifts(s);
  if (leftovers.length > 0) {
    sections.push(leftovers.map((g) => `Still under the tree: ${giftDisplayName(g)}${g.wrapping ? ` (${g.wrapping})` : ''}`));
  }

  const awards = computeAwards(s);
  if (awards.length > 0) {
    sections.push(['Awards', ...awards.map((a) => `${a.title}: ${a.winners.join(', ')} · ${a.detail}`)]);
  }

  return sections.map((lines) => lines.join('\n')).join('\n\n');
}
