// @vitest-environment node
/**
 * Seeded fuzz (SPEC §8.2): 200 games across the presets and random rule mixes, 2–20 players,
 * random gift mixes, late joins, late gifts, leaves, off-limits, edits, rule changes and trades.
 * Every step picks among legal actions as reported by the selectors, so a rejection is a bug
 * (selectors and reducer disagree). Invariants are asserted after every event.
 */
import { describe, expect, it } from 'vitest';
import { canUndo, createDoc, docReducer } from '../doc';
import { initialState } from '../reducer';
import { replay } from '../replay';
import { mulberry32 } from '../rng';
import { DEFAULT_RULES, GAME_RULE_KEYS, PRESET_ORDER, RULE_PRESETS } from '../rules';
import {
  actorId,
  canAddPlayer,
  canDefer,
  canRemovePlayer,
  canStart,
  stealOptions,
  stillToOpen,
  unnamedGifts,
  wrappedGifts,
} from '../selectors';
import type { GameDoc, GameEvent, GameRules, GameState, Rules } from '../types';
import { assertInvariants } from './invariants';

const GAMES = 200;
const MAX_EVENTS = 2000;
const UNDO_CHECKS = 3;

type Rng = () => number;

const pick = <T,>(rng: Rng, xs: readonly T[]): T => {
  if (xs.length === 0) throw new Error('pick from empty list');
  return xs[Math.floor(rng() * xs.length)] as T;
};
const chance = (rng: Rng, p: number) => rng() < p;
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

function randomGameRules(rng: Rng): GameRules {
  return {
    stealLimit: chance(rng, 0.25) ? null : int(rng, 1, 5),
    stealBack: pick(rng, ['off', 'immediate', 'turn'] as const),
    oncePerGiftPerTurn: chance(rng, 0.5),
    maxStealsPerTurn: chance(rng, 0.6) ? null : int(rng, 1, 4),
    maxTimesRobbed: chance(rng, 0.7) ? null : int(rng, 1, 3),
    finalRound: pick(rng, ['off', 'singleSwap', 'chain'] as const),
    finalRespectsFreeze: chance(rng, 0.7),
  };
}

/** A partial game-rule change that differs from `current` (finalRound excluded in final). */
function randomRuleChange(rng: Rng, s: GameState): Partial<Rules> | null {
  const candidate = randomGameRules(rng);
  const keys = GAME_RULE_KEYS.filter((k) => !(s.phase === 'final' && k === 'finalRound') && candidate[k] !== s.rules[k]);
  if (keys.length === 0) return null;
  const chosen = keys.filter(() => chance(rng, 0.5));
  const use = chosen.length > 0 ? chosen : [pick(rng, keys)];
  return Object.fromEntries(use.map((k) => [k, candidate[k]])) as Partial<Rules>;
}

class FuzzGame {
  doc: GameDoc = createDoc('fuzz', 0);
  state: GameState = initialState();
  readonly rng: Rng;
  readonly seed: number;
  deferred = new Set<string>();
  joins = 0;
  lateGifts = 0;
  leaves = 0;
  trades = 0;
  undoChecks = 0;
  /** True while every steal of the current turn happened under stealBack:'turn' (invariant 10). */
  turnBackAllTurn = true;
  log: string[] = [];

  constructor(seed: number) {
    this.seed = seed;
    this.rng = mulberry32(Math.imul(seed, 2654435761) >>> 0);
  }

  fail(msg: string): never {
    throw new Error(`seed ${this.seed}: ${msg}\nlast events:\n${this.log.slice(-12).join('\n')}`);
  }

  apply(e: GameEvent): void {
    const r = docReducer(this.doc, { type: 'APPLY', event: { ...e, at: 1000 + this.doc.cursor } }, this.state);
    if (!r.ok) this.fail(`${JSON.stringify(e)} rejected: ${r.error.code} ${r.error.message}`);
    this.doc = r.value.doc;
    this.state = r.value.state;
    this.log.push(JSON.stringify(e));
    try {
      assertInvariants(this.state);
    } catch (err) {
      this.fail((err as Error).message);
    }
    this.checkChainBound();
    if (this.doc.events.length > MAX_EVENTS) this.fail(`exceeded ${MAX_EVENTS} events`);
  }

  /** Invariant 10: under stealBack 'turn', steals ≤ (players at turn start + late joins) × gifts. */
  checkChainBound(): void {
    const s = this.state;
    if (s.phase !== 'playing' || !s.turn) return;
    if (s.turn.steals === 0) {
      this.turnBackAllTurn = s.rules.stealBack === 'turn';
      return;
    }
    if (s.rules.stealBack !== 'turn') this.turnBackAllTurn = false;
    if (this.turnBackAllTurn && s.turn.steals > s.order.length * s.giftOrder.length) {
      this.fail(`invariant 10: ${s.turn.steals} steals > ${s.order.length} × ${s.giftOrder.length}`);
    }
  }

  setup(): void {
    const { rng } = this;
    this.apply({ type: 'SET_TITLE', title: `Fuzz ${this.seed}` });
    const variant = this.seed % (PRESET_ORDER.length + 1);
    const presetId = PRESET_ORDER[variant];
    const rules = presetId ? RULE_PRESETS[presetId].rules : randomGameRules(rng);
    const diff = Object.fromEntries(GAME_RULE_KEYS.filter((k) => rules[k] !== DEFAULT_RULES[k]).map((k) => [k, rules[k]]));
    if (Object.keys(diff).length > 0) this.apply({ type: 'SET_RULES', rules: diff });
    if (chance(rng, 0.3)) this.apply({ type: 'SET_RULES', rules: { priceLimit: '$20', theme: 'Cozy' } });

    const n = int(rng, 2, 20);
    for (let i = 1; i <= n; i++) {
      const bringsGift = chance(rng, 0.75);
      const wrapping = chance(rng, 0.3) ? `bag ${i}` : undefined;
      this.apply(wrapping ? { type: 'ADD_PLAYER', name: `P${i}`, bringsGift, wrapping } : { type: 'ADD_PLAYER', name: `P${i}`, bringsGift });
    }
    if (chance(rng, 0.3)) {
      const victim = pick(rng, this.state.order);
      const can = canRemovePlayer(this.state, victim);
      this.apply({ type: 'REMOVE_PLAYER', playerId: victim, removeGift: can.canRemoveGift && chance(rng, 0.5) });
    }
    if (chance(rng, 0.2)) this.apply({ type: 'SET_OFF_LIMITS', playerId: pick(rng, this.state.order), offLimits: true });
    while (this.state.order.length < 2) this.apply({ type: 'ADD_PLAYER', name: `Extra${this.state.nextPlayerNum}` });
    let extras = int(rng, 0, 2);
    while (!canStart(this.state).ok || extras-- > 0) {
      const addedWithId = chance(rng, 0.5) ? pick(rng, this.state.order) : null;
      this.apply(chance(rng, 0.3) ? { type: 'ADD_GIFT', addedWithId, wrapping: 'tin' } : { type: 'ADD_GIFT', addedWithId });
    }
    if (chance(rng, 0.5)) {
      this.apply({ type: 'SHUFFLE', seed: int(rng, 0, 2 ** 31) });
    } else if (chance(rng, 0.3)) {
      this.apply({ type: 'SET_ORDER', order: [...this.state.order].reverse() });
    }
    this.apply({ type: 'START_GAME' });
  }

  /** Cross-check: an illegal option must be rejected with exactly its reasons. */
  checkIllegalOption(): void {
    const illegal = stealOptions(this.state).filter((o) => !o.legal);
    if (illegal.length === 0) return;
    const o = pick(this.rng, illegal);
    const type = this.state.phase === 'final' ? 'FINAL_SWAP' : 'STEAL';
    const r = docReducer(this.doc, { type: 'APPLY', event: { type, giftId: o.giftId, at: 0 } }, this.state);
    if (r.ok) this.fail(`${type} ${o.giftId} succeeded despite reasons ${o.reasons.join(',')}`);
    expect(r.error.code).toBe(type === 'STEAL' ? 'ILLEGAL_STEAL' : 'ILLEGAL_SWAP');
    expect(r.error.reasons).toEqual(o.reasons);
  }

  /** Common rare actions shared by playing and final. */
  rareActions(): (() => void)[] {
    const { rng, state: s } = this;
    const out: (() => void)[] = [];
    if (chance(rng, 0.03)) {
      const change = randomRuleChange(rng, s);
      if (change) out.push(() => this.apply({ type: 'SET_RULES', rules: change }));
    }
    if (chance(rng, 0.03)) {
      const id = pick(rng, s.order);
      out.push(() => this.apply({ type: 'SET_OFF_LIMITS', playerId: id, offLimits: !s.players[id]?.offLimits }));
    }
    const unnamed = unnamedGifts(s);
    if (unnamed.length > 0 && chance(rng, 0.08)) {
      const g = pick(rng, unnamed);
      out.push(() => this.apply({ type: 'EDIT_GIFT', giftId: g.id, label: `Thing ${g.openIndex}` }));
    }
    if (this.leaves < 2 && chance(rng, 0.08)) {
      const leavers = s.order.filter((id) => canRemovePlayer(s, id).ok);
      if (leavers.length > 0) {
        const id = pick(rng, leavers);
        const can = canRemovePlayer(s, id);
        out.push(() => {
          this.leaves += 1;
          this.apply({ type: 'REMOVE_PLAYER', playerId: id, removeGift: can.canRemoveGift && chance(rng, 0.5) });
        });
      }
    }
    return out;
  }

  playingActions(): (() => void)[] {
    const { rng, state: s } = this;
    const turn = s.turn;
    if (!turn) this.fail('playing without turn');
    const actions: (() => void)[] = [];
    const wrapped = wrappedGifts(s);
    actions.push(() => {
      const g = pick(rng, wrapped);
      this.apply(chance(rng, 0.3) ? { type: 'OPEN', giftId: g.id, label: `Gift ${g.number}` } : { type: 'OPEN', giftId: g.id });
    });
    const legal = stealOptions(s).filter((o) => o.legal);
    if (legal.length > 0) actions.push(() => this.apply({ type: 'STEAL', giftId: pick(rng, legal).giftId }));
    const owner = s.order[turn.index];
    if (canDefer(s) && owner && !this.deferred.has(owner)) {
      actions.push(() => {
        this.deferred.add(owner);
        this.apply({ type: 'DEFER_TURN' });
      });
    }
    if (this.joins < 3 && chance(rng, 0.1)) {
      const bringsGift = chance(rng, 0.6) || !canAddPlayer(s, false).ok;
      actions.push(() => {
        this.joins += 1;
        this.apply({ type: 'ADD_PLAYER', name: `Late ${this.joins}`, bringsGift });
      });
    }
    if (this.lateGifts < 2 && chance(rng, 0.1)) {
      actions.push(() => {
        this.lateGifts += 1;
        this.apply({ type: 'ADD_GIFT' });
      });
    }
    if (!s.moves.some((m) => m.kind === 'open' || m.kind === 'steal') && chance(rng, 0.3)) {
      actions.push(() =>
        chance(rng, 0.5)
          ? this.apply({ type: 'SHUFFLE', seed: int(rng, 0, 2 ** 31) })
          : this.apply({ type: 'SET_ORDER', order: [...s.order].reverse() }),
      );
    }
    if (wrapped.length - 1 >= stillToOpen(s) && chance(rng, 0.03)) {
      actions.push(() => this.apply({ type: 'REMOVE_GIFT', giftId: pick(rng, wrapped).id }));
    }
    return [...actions, ...this.rareActions()];
  }

  finalActions(): (() => void)[] {
    const { rng, state: s } = this;
    const actions: (() => void)[] = [() => this.apply({ type: 'FINAL_KEEP' })];
    const legal = stealOptions(s).filter((o) => o.legal);
    if (legal.length > 0) actions.push(() => this.apply({ type: 'FINAL_SWAP', giftId: pick(rng, legal).giftId }));
    if (chance(rng, 0.05)) actions.push(() => this.apply({ type: 'END_GAME' }));
    return [...actions, ...this.rareActions()];
  }

  /** Trades in done; returns false when the game should stop. */
  doneStep(): boolean {
    const { rng, state: s } = this;
    if (this.trades >= 5 || chance(rng, 0.5)) return false;
    const tradeable = s.giftOrder
      .map((id) => s.gifts[id])
      .filter((g) => g && g.status === 'opened' && !g.wentHome && g.holderId !== null);
    if (tradeable.length < 2) return false;
    const a = pick(rng, tradeable);
    const b = pick(rng, tradeable.filter((g) => g !== a));
    if (!a || !b) return false;
    this.trades += 1;
    this.apply({ type: 'TRADE', giftA: a.id, giftB: b.id });
    return true;
  }

  /** Invariant 12: UNDO×k then REDO×k is the identity. */
  undoRedoCheck(): void {
    const before = { doc: this.doc, state: this.state };
    const k = int(this.rng, 1, 5);
    let doc = this.doc;
    let undone = 0;
    while (undone < k && canUndo(doc)) {
      const r = docReducer(doc, { type: 'UNDO' });
      if (!r.ok) this.fail(`undo failed: ${r.error.code}`);
      doc = r.value.doc;
      undone += 1;
    }
    let state = replay(doc.events, doc.cursor).state;
    for (let i = 0; i < undone; i++) {
      const r = docReducer(doc, { type: 'REDO' }, state);
      if (!r.ok) this.fail(`redo failed: ${r.error.code}`);
      doc = r.value.doc;
      state = r.value.state;
    }
    expect(doc.events).toEqual(before.doc.events);
    expect(doc.cursor).toBe(before.doc.cursor);
    expect(doc.rev).toBe(before.doc.rev + 2 * undone);
    expect(state).toStrictEqual(before.state);
    this.doc = doc;
    this.state = state;
    this.undoChecks += 1;
  }

  run(): void {
    this.setup();
    const checkpoints = new Set(Array.from({ length: UNDO_CHECKS }, () => int(this.rng, 1, 40)));
    let steps = 0;
    while (this.state.phase !== 'done') {
      steps += 1;
      if (checkpoints.has(steps)) this.undoRedoCheck();
      if (steps % 3 === 0) this.checkIllegalOption();
      const before = actorId(this.state);
      const actions = this.state.phase === 'playing' ? this.playingActions() : this.finalActions();
      pick(this.rng, actions)();
      if (before === null) this.fail('no actor while playing/final');
    }
    while (this.doneStep()) {
      /* trades */
    }
    while (this.undoChecks < UNDO_CHECKS) this.undoRedoCheck();
  }
}

describe('engine fuzz', () => {
  it.each(Array.from({ length: GAMES }, (_, i) => i + 1))(
    'game %i reaches done with invariants intact',
    (seed) => {
      const game = new FuzzGame(seed);
      game.run();
      const { doc, state } = game;
      expect(state.phase).toBe('done');
      expect(doc.events.length).toBeLessThanOrEqual(MAX_EVENTS);
      // Invariant 11: replay is deterministic and equals the incremental state; JSON round-trips.
      const replayed = replay(doc.events);
      expect(replayed.error).toBeUndefined();
      expect(replayed.applied).toBe(doc.events.length);
      expect(replayed.state).toStrictEqual(state);
      expect(replay(JSON.parse(JSON.stringify(doc.events))).state).toStrictEqual(state);
      expect(JSON.parse(JSON.stringify(state))).toStrictEqual(state);
    },
    30_000,
  );

  it('covers every move kind, with substantial games and long chains', () => {
    const kinds = new Set<string>();
    let events = 0;
    let maxChain = 0;
    for (let seed = 1; seed <= GAMES; seed++) {
      const game = new FuzzGame(seed);
      game.run();
      events += game.doc.events.length;
      for (const m of game.state.moves) {
        kinds.add(m.kind);
        maxChain = Math.max(maxChain, m.chainPos ?? 0);
      }
    }
    // Guard against the fuzz quietly degenerating into trivial games.
    expect(events / GAMES).toBeGreaterThan(20);
    expect(maxChain).toBeGreaterThanOrEqual(5);
    expect([...kinds].sort()).toEqual(
      ['defer', 'endGame', 'finalKeep', 'finalSwap', 'lateGift', 'lateJoin', 'leave', 'open', 'reorder', 'rules', 'start', 'steal', 'trade'].sort(),
    );
  }, 60_000);
});
