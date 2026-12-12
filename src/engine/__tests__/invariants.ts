/**
 * SPEC §3.4 invariants. assertInvariants(s) runs after every event in play() and in the fuzz test.
 * Throws a descriptive Error on the first violation. (Invariants 10–12 need history, so the fuzz test checks them.)
 */
import { actorRole, wrappedGifts } from '../selectors';
import type { GameState, PlayerId } from '../types';

function check(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(`Invariant violated: ${message}`);
}

export function assertInvariants(s: GameState): void {
  const gifts = s.giftOrder.map((id) => {
    const g = s.gifts[id];
    check(g, `giftOrder lists missing gift ${id}`);
    check(g.id === id, `gift key ${id} holds id ${g.id}`);
    return g;
  });
  check(gifts.length === Object.keys(s.gifts).length, 'giftOrder and gifts disagree');
  const players = Object.values(s.players);

  // 1. wrapped ⇔ holderId === null ⇔ openIndex === null; journey consistency.
  for (const g of gifts) {
    const wrapped = g.status === 'wrapped';
    check(wrapped === (g.holderId === null), `${g.id}: wrapped/holder mismatch`);
    check(wrapped === (g.openIndex === null), `${g.id}: wrapped/openIndex mismatch`);
    if (!wrapped) {
      check(g.holders.length >= 1, `${g.id}: opened with no holders`);
      check(g.holders.at(-1) === g.holderId, `${g.id}: holders.at(-1) !== holderId`);
      check(g.holders[0] === g.openedById, `${g.id}: holders[0] !== openedById`);
    } else {
      check(g.holders.length === 0 && g.stealCount === 0 && !g.wentHome, `${g.id}: wrapped gift has history`);
    }
  }

  // 2. Each player holds at most one gift; holder activity matches wentHome.
  const holdCount = new Map<PlayerId, number>();
  for (const g of gifts) {
    if (g.holderId === null) continue;
    holdCount.set(g.holderId, (holdCount.get(g.holderId) ?? 0) + 1);
    const holder = s.players[g.holderId];
    check(holder, `${g.id}: unknown holder ${g.holderId}`);
    if (g.wentHome) check(!holder.active && holder.leftEarly, `${g.id}: went home but holder is active`);
    else check(holder.active, `${g.id}: held by inactive ${holder.id}`);
  }
  for (const [id, n] of holdCount) check(n <= 1, `${id} holds ${n} gifts`);
  const holds = (id: PlayerId) => (holdCount.get(id) ?? 0) === 1;

  // 3. order is exactly the active players, no duplicates.
  check(new Set(s.order).size === s.order.length, 'order has duplicates');
  const active = players.filter((p) => p.active).map((p) => p.id);
  check(active.length === s.order.length && active.every((id) => s.order.includes(id)), 'order !== active players');

  // 4. turn ⇔ playing, final ⇔ final.
  check((s.turn !== null) === (s.phase === 'playing'), 'turn is set iff playing');
  check((s.final !== null) === (s.phase === 'final'), 'final is set iff final');

  // 5. Playing.
  if (s.phase === 'playing' && s.turn) {
    const t = s.turn;
    const played = s.order.slice(0, t.index + 1);
    check(t.index >= 0 && t.index < s.order.length, `turn.index ${t.index} out of range`);
    check(played.includes(t.actorId), '5a: actor not in order[0..index]');
    const expected = new Set(played.filter((id) => id !== t.actorId));
    const holding = new Set(s.order.filter(holds));
    check(
      expected.size === holding.size && [...expected].every((id) => holding.has(id)),
      `5b: holders {${[...holding].join(',')}} !== order[0..index] − actor {${[...expected].join(',')}}`,
    );
    const stillToOpen = s.order.length - t.index;
    check(wrappedGifts(s).length >= stillToOpen && stillToOpen >= 1, '5c: wrapped ≥ stillToOpen ≥ 1');
    if (t.steals === 0) check(t.actorId === s.order[t.index], '5d: no steals but actor is not the turn owner');
    check((actorRole(s) === 'victim') === t.steals > 0, '5d: role victim iff steals > 0');
    check(t.stolenGiftIds.length === t.steals, 'stolenGiftIds.length === steals');
  }

  // 6. Final: every active player holds exactly one gift; actor active.
  if (s.phase === 'final' && s.final) {
    for (const id of s.order) check(holds(id), `6: ${id} holds nothing in final`);
    check(s.players[s.final.actorId]?.active, '6: final actor inactive');
    check(new Set(s.final.takenGiftIds).size === s.final.takenGiftIds.length, 'final.takenGiftIds repeats');
  }

  // 7. Done: every active player holds exactly one gift.
  if (s.phase === 'done') for (const id of s.order) check(holds(id), `7: ${id} holds nothing in done`);

  // 8. Σ stealCount === Σ timesRobbed === steal + finalSwap moves.
  const totalSteals = gifts.reduce((n, g) => n + g.stealCount, 0);
  const totalRobbed = players.reduce((n, p) => n + p.timesRobbed, 0);
  const takeMoves = s.moves.filter((m) => m.kind === 'steal' || m.kind === 'finalSwap').length;
  check(totalSteals === totalRobbed && totalRobbed === takeMoves, `8: ${totalSteals}/${totalRobbed}/${takeMoves}`);

  // 9. No rules moves and finalRespectsFreeze ⇒ stealCount ≤ stealLimit.
  const limit = s.rules.stealLimit;
  if (limit !== null && s.rules.finalRespectsFreeze && !s.moves.some((m) => m.kind === 'rules')) {
    for (const g of gifts) check(g.stealCount <= limit, `9: ${g.id} stolen ${g.stealCount} > ${limit}`);
  }

  // 13. seq === index; eventIndex strictly increasing.
  s.moves.forEach((m, i) => {
    check(m.seq === i, `13: moves[${i}].seq === ${m.seq}`);
    const prev = s.moves[i - 1];
    if (prev) check(m.eventIndex > prev.eventIndex, `13: eventIndex not increasing at ${i}`);
  });

  // 14. openIndex values are exactly 1..nextOpenIndex−1.
  const indexes = gifts
    .filter((g) => g.openIndex !== null)
    .map((g) => g.openIndex ?? 0)
    .sort((a, b) => a - b);
  check(indexes.length === s.nextOpenIndex - 1, '14: openIndex count');
  indexes.forEach((v, i) => check(v === i + 1, `14: openIndex ${v} at ${i}`));

  // 11 (partial). Plain JSON: a round trip deep-equals (no undefined, no NaN).
  check(jsonEqual(s), '11: JSON round trip changes the state');
}

/** Structural JSON-safety check (no undefined values, non-finite numbers or non-plain objects). */
function jsonEqual(x: unknown): boolean {
  if (x === null || typeof x === 'string' || typeof x === 'boolean') return true;
  if (typeof x === 'number') return Number.isFinite(x);
  if (Array.isArray(x)) return x.every(jsonEqual);
  if (typeof x === 'object') {
    if (Object.getPrototypeOf(x) !== Object.prototype) return false;
    return Object.values(x as Record<string, unknown>).every((v) => v !== undefined && jsonEqual(v));
  }
  return false;
}
