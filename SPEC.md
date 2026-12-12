# White Elephant Tracker: v1 Specification (FINAL)

Codename **"Under the Tree"**. This is the contract for every engineer on the project. It replaces the draft spec. Where the draft and this file disagree, this file wins. Anything not written here is out of scope (§9). The reasoning behind each change from the draft is in **Appendix A: Critique decisions**.

- **Stack (fixed):** Vite 8 + React 19 + TypeScript 7 (`tsc -b`), client-only, localStorage, Vitest 5 + jsdom, oxlint.
- **Project dir:** `/Users/sebastianlevymini/Developer/whiteElephant`. It is already scaffolded: commit `40da799`, with `vite.config.ts` test block, `src/test/setup.ts`, `globals: true`.
- **Today:** 2026-12-11. The target party is about a week away, so priorities matter. See the P0/P1/P2 tags (§7.3).

---

## 0. Decisions log

| Topic | Decision |
|---|---|
| Steal-limit counting | Count **steals**, not holders. A gift is frozen when `stealCount >= stealLimit`. With limit 3, the 3rd thief keeps it (4 holders in all). The UI shows a live example under the stepper: "Opened by 1 person, stolen 3 times: the 4th holder keeps it." |
| Steal-back | `stealBack: 'turn'` is the default. `oncePerGiftPerTurn: true` is also the default, and while it is on the stealBack control is **disabled**, because once-per-turn already covers it. |
| Per-turn steal cap | Default unlimited (`null`). |
| Final turn | Default `'singleSwap'`. Frozen gifts stay frozen by default. The final actor is `order[0]` **at the moment the final round starts**, which is the person who actually took turn 1. |
| Gifts are anonymous | Wrapped gifts sit in a pool. A gift is **not** attributed to a bringer unless the host says so (`bringerId` stays `null` by default). The own-gift warning, the wrapped picker and the recap "From:" tags only use known bringers. |
| Gift count | A player may or may not bring a gift (`bringsGift`, default true). Extra gifts can be added in setup **and during play**. START is blocked if gifts < players. |
| Opening a gift | **One tap. Never blocks.** "Open a gift" dispatches OPEN immediately. A non-modal NamePrompt under the banner asks "What did Maya open?" until the gift is named or dismissed. |
| Stealing | "Steal" opens a **StealSheet**: a fast, filterable list in which legal targets come first, each labelled "Gift · holder". It is the same sheet for final swaps. The board is never a picker. |
| Leaving early | `REMOVE_PLAYER` on someone holding a gift means they **went home with it**. The gift is marked `wentHome`, shown greyed, can't be taken and is listed on the recap. It is not allowed mid-chain. |
| Trades | `TRADE` is allowed **only in `done`** (post-game swaps). |
| Kids / off-limits | Per-player `offLimits` flag. Off-limits players can never be stolen or swapped from. |
| Double taps | The UI passes `expectRev` with each dispatch. The store silently drops stale dispatches. |
| Undo | Unlimited. Undo stops at START_GAME; only Rewind (with a confirm) can cross it. Every undo, redo and rewind bumps `rev`. The undo label always names the exact event being undone. |
| Multi-window | **Single writer.** A Web Lock (`we-control`) makes one window the controller. Other windows are followers, and the TV route is always a follower. There is no `readOnly` store and no `ui` sync message. |
| TV | Player-major board with no scrolling. It fits 20 players at 1920×1080 through density steps. A **Presenter** mode shows the TV layout with controls, for a single mirrored laptop. There is a projector light palette. |
| Theme default | Follows the system. The header icon opens a System / Light / Dark menu. |
| Emoji | None in UI chrome or copy. A gift may carry an optional emoji as user content. |
| Snow | Landing, Reveal, and TV during setup or done only. Never on Setup, Play or Recap. Off under reduced motion, saveData or `prefs.snow=false`. The Recap gets a one-time sparkle instead. |
| Sound / haptics / timer | Sound off by default (one chime on freeze). The haptics toggle is hidden when `navigator.vibrate` is missing. The decision timer is a **pref** (not a rule), off by default and display only. |
| Photos | Out of scope. |
| Routing / state libs | No libraries. Hash router using `replaceState` for redirects. Store built on `useSyncExternalStore`. |
| PWA | P2. Use `vite-plugin-pwa` (`registerType:'prompt'`) only if it installs and builds cleanly with Vite 8; otherwise drop it. |
| Names | Trimmed, whitespace collapsed, **truncated** to 40. Must be unique (case-insensitive) among players who are active or left early. The UI suggests "Sam 2". |
| Lint | `oxlint` (already scaffolded). |

---

## 1. Product summary and principles

**What it is.** One host runs an in-person white elephant / Yankee swap / Dirty Santa from a phone or laptop, and can optionally show a TV view. The app tracks who holds what, steal counts, frozen gifts, whose turn it is and who's up mid-chain. It enforces the house rules, makes mistakes harmless with unlimited undo, and ends with a shareable recap.

**Principles**
1. **Always show the next step.** One banner says who acts and what they can do, plus who's on deck ("Next: Ben, then Cal").
2. **Rules on screen.** The active house rules are always visible (RulesStrip on Play and TV).
3. **Legal moves only, with reasons.** Ineligible gifts are listed under "Can't be taken right now" with a reason. They are never silently hidden.
4. **Undo replaces confirmation.** There is no confirm for open, steal or swap. Confirm dialogs exist only for Rewind, New game, Import / Restore, and Remove / Leave during play.
5. **Event-sourced.** State = replay(events).
6. **Party-proof.** One thumb, 48px targets, offline, no account, no network, Wake Lock on, double-tap safe, never blocks the room on data entry.
7. **Subtly festive.** "Paper, Pine & Ribbon": stationery, not clip-art. One festive motif per component.
8. **Single host.** No cross-device sync. A second window on the same computer can act as a TV. Mirroring a phone or laptop uses Presenter mode.

---

## 2. Rules

### 2.1 Standard flow
1. **Setup.** The host enters players. Each player who brings a gift adds one anonymous wrapped gift to the pool (default on). The host may add extra gifts. The order is set by shuffle or by entering drawn numbers.
2. **Start.** Requires ≥ 2 players and gifts ≥ players. The turn index is 0, and the actor is `order[0]`.
3. **On a turn,** the actor (who holds nothing) either:
   - **OPENs** any wrapped gift. The actor now holds it and **the turn ends**; or
   - **STEALs** a legal opened gift. Its `stealCount` goes up by 1 and it may freeze. The **victim becomes the actor** with the same choice (the steal chain).
4. A turn ends only on an OPEN.
5. After the last player in order has opened: if `finalRound !== 'off'` and there are ≥ 2 players, the **final round** starts for `order[0]`. Otherwise the game is **done**.
6. **Done.** Everyone keeps what they hold. Post-game **TRADE**s are allowed and logged; they are not steals.

**Guarantees (tests must check these):**
- **Open is always legal in `playing`.** Invariant 5c holds: `wrappedCount ≥ order.length − turn.index ≥ 1`. Every event that could break it is rejected: late join without a gift, removing a gift, and so on.
- **Chains terminate under `stealBack:'turn'`.** Every steal adds a new `(victim, gift)` pair to `takenFrom`. A victim can only get a gift back by stealing it, because TRADE is post-game and leaving is not allowed mid-chain. So no pair repeats, and a chain has at most players × gifts steals.
- `canChainForever(r)` is `stealBack !== 'turn' && !oncePerGiftPerTurn && stealLimit === null && maxStealsPerTurn === null && maxTimesRobbed === null`. (A safe-after limit bounds a turn too: every regular-play steal raises the victim's `timesRobbed`, which never goes down, so there are at most players × N steals.) When it is true, the settings UI shows "Without these limits a chain can go on forever."

### 2.2 Rule settings (`Rules`)

| Key | Type | Default | Meaning | UI wording |
|---|---|---|---|---|
| `stealLimit` | `number \| null` (int 1–20) | `3` | Frozen iff `stealLimit !== null && stealCount >= stealLimit`. | "A gift freezes after it has been stolen **3** times". The stepper offers 1–20 or "Never". Live example underneath. |
| `stealBack` | `'off' \| 'immediate' \| 'turn'` | `'turn'` | `'turn'`: the actor can't take a gift taken from them earlier this turn. `'immediate'`: the actor can't take the gift taken from them by the steal just before. `'off'`: no restriction. | "No stealing back: this turn / right away only / allowed". Disabled with the note 'Already covered by "once per turn"' while `oncePerGiftPerTurn` is on. |
| `oncePerGiftPerTurn` | `boolean` | `true` | A gift can be stolen at most once per turn. | "Each gift can be stolen only once per turn" |
| `maxStealsPerTurn` | `number \| null` (1–20) | `null` | Once `turn.steals >= max`, no more steals this turn. | "End the chain after **N** steals" / "No limit" |
| `maxTimesRobbed` | `number \| null` (1–20) | `null` | A player who has lost this many gifts to steals can't be stolen from again (regular play only). | "A player is safe after losing **N** gifts" / "No limit" |
| `finalRound` | `'off' \| 'singleSwap' \| 'chain'` | `'singleSwap'` | §2.4. Can't be changed once the final round has started. | "First player's final turn: one swap / swap chain / none" |
| `finalRespectsFreeze` | `boolean` | `true` | In the final round, frozen gifts can't be taken. | "Frozen gifts stay frozen in the final turn" |
| `ownGift` | `'allow' \| 'warn'` | `'warn'` | Inline note when a known bringer would take their own gift. Never blocks. Not part of presets. | "Gently flag someone's own gift (when we know who brought it)" |
| `priceLimit` | `string` (≤ 20, truncated) | `''` | Display only. Presets "$20", "$30", "$50". | "Price limit" |
| `theme` | `string` (≤ 60, truncated) | `''` | Display only. | "Gift theme (optional)" |

The **game-rule keys** are `stealLimit`, `stealBack`, `oncePerGiftPerTurn`, `maxStealsPerTurn`, `maxTimesRobbed`, `finalRound` and `finalRespectsFreeze`. Presets, `detectPreset` and 'rules' moves use only these keys.

**Presets** (`RULE_PRESETS`, with real values written in Wave 0). Each one is a complete `GameRules` object:

| Id | Label | Blurb | Overrides from default game rules |
|---|---|---|---|
| `classic` | Classic | "Freeze after 3 steals, one final swap." | none |
| `yankee` | Yankee Swap | "Classic, but the final turn can chain." | `finalRound:'chain'` |
| `dirtySanta` | Dirty Santa | "Gifts freeze after 2 steals." | `stealLimit:2` |
| `speed` | Speed round | "One steal per turn, no final swap." | `stealLimit:2, maxStealsPerTurn:1, finalRound:'off'` |
| `chaos` | Chaos | "No freezing, steal anything, chain at the end." | `stealLimit:null, oncePerGiftPerTurn:false, finalRound:'chain'` (`stealBack:'turn'` stays, so chains still end) |

- `detectPreset(r)` compares game-rule keys only. It returns the matching id or `'custom'`.
- Choosing a preset dispatches `SET_RULES` with exactly the 7 game-rule keys, so price, theme and ownGift are untouched.

**Mid-game changes.**
- `SET_RULES` is allowed in `setup`, `playing` and `final`, and rejected in `done`.
- In `final`, a change to `finalRound` is rejected (`INVALID_RULES`, "Can't change the final round once it's started").
- Frozen state is derived, so lowering the limit can freeze gifts instantly and raising it can unfreeze them. The UI notes "Changes apply from now on."
- During play, a change to any game-rule key logs a `rules` move.
- `SET_RULES` that changes nothing is rejected (`INVALID_RULES`).

### 2.3 Steal legality: regular play

The actor is `A`. Gift `G` is held by `H`. `G` is a **candidate** iff:
- phase is `playing`;
- `G.status === 'opened'`;
- `!G.wentHome`;
- `H !== A`.

Non-candidates are not listed at all. A candidate is **legal** iff its reasons list is empty. All reasons are evaluated, and they are sorted by this priority:

| Pri | Reason | Condition | `reasonText` |
|---|---|---|---|
| 1 | `frozen` | `stealLimit !== null && G.stealCount >= stealLimit` | "Frozen · can't be stolen" |
| 2 | `offLimits` | `players[H].offLimits` | "{H} is off-limits" |
| 3 | `turnCap` | `maxStealsPerTurn !== null && turn.steals >= maxStealsPerTurn` | "Steal limit for this turn reached" |
| 4 | `stealBack` | `'turn'`: `(turn.takenFrom[A] ?? []).includes(G)`. `'immediate'`: `turn.lastSteal?.fromId === A && turn.lastSteal.giftId === G`. `'off'`: never. | "Just taken from {A}" |
| 5 | `stolenThisTurn` | `oncePerGiftPerTurn && turn.stolenGiftIds.includes(G)` | "Already stolen this turn" |
| 6 | `holderProtected` | `maxTimesRobbed !== null && players[H].timesRobbed >= maxTimesRobbed` | "{H} is safe now" |

- **Own-gift warning** (non-blocking): `ownGift` is true iff `rules.ownGift === 'warn' && G.bringerId === A`. Caption: "{A} brought this one".
- **`canSteal(s)`:**
  - `{ok:false, reason:'none-opened'}` when there are no candidates. Copy: "Nothing to steal yet. Open one!"
  - `'turn-cap'` when the cap has been reached. Copy: "That's {n} steals this turn. Time to open one."
  - `'all-blocked'` when there are candidates but none is legal. The copy names the real cause: every candidate `frozen` → "Everything's frozen. Open one!"; every candidate `frozen` or `offLimits` → "Everything's frozen or off-limits. Open one!"; otherwise (steal-back, once-per-turn, safe-after) → "Nothing can be stolen right now. Open one!"
- **Frozen mid-chain:** the steal that reaches the limit freezes the gift. The thief keeps it, and the chain continues with the victim.

### 2.4 Final round
- **Entry.** The OPEN that ends regular play, when `finalRound !== 'off' && order.length >= 2`, starts the final round. `final = { actorId: order[0], takenGiftIds: [], swaps: 0 }` and `phase='final'`.
- **Candidates.** Gifts with `status==='opened'`, `!wentHome` and holder `H !== actor`. Wrapped leftovers are never candidates. Reasons, in priority order:
  1. `frozen`: `finalRespectsFreeze && stealLimit !== null && G.stealCount >= stealLimit`.
  2. `offLimits`: `players[H].offLimits`.
  3. `alreadySwapped`: `final.takenGiftIds.includes(G)` ("Already swapped this round").

  `maxTimesRobbed`, `oncePerGiftPerTurn`, `stealBack` and `turnCap` don't apply.
- **FINAL_SWAP {giftId:G}.** The actor A holds P, and H holds G. The swap does all of the following:
  - `G.holderId=A`, then `G.holders.push(A)`;
  - `P.holderId=H`, then `P.holders.push(H)`;
  - `G.stealCount++`, and `P.stealCount` is unchanged;
  - `players[H].timesRobbed++`;
  - `final.takenGiftIds.push(G)` and `final.swaps++`;
  - it records the move with `giftId=G`, `otherGiftId=P`, `fromId=H`, `stealCountAfter=G.stealCount`, `froze = stealLimit!==null && G.stealCount===stealLimit` and `limitAt = stealLimit`.

  After the swap, `'singleSwap'` goes to `done`. `'chain'` sets `final.actorId = H`.
- **FINAL_KEEP** goes to `done`. **END_GAME** ("The host wrapped it up") also goes to `done`.
- **An actor holding a frozen gift** may still swap it away, and it stays frozen with its new holder. ("Frozen means it can't be *taken*, not that it can't be *given*.")
- **No legal targets.** The UI shows only "Keep {gift}" and the note "Nothing's up for grabs. {A} keeps {gift}." The game never ends on its own.
- **Termination.** Each swap adds a distinct gift to `takenGiftIds`.

### 2.5 Edge cases

| # | Case | Behavior |
|---|---|---|
| E1 | < 2 active players | START rejected: `NOT_ENOUGH_PLAYERS`. |
| E2 | Gifts < players | START rejected: `NOT_ENOUGH_GIFTS`. The UI shows "Add {k} more gift(s) or remove a player." Possible because of `bringsGift:false`. |
| E3 | Gifts > players | Allowed. The recap lists "Still under the tree: Gift #n (wrapping)". |
| E4 | Names | Normalized: trim, collapse internal whitespace, truncate to 40. Empty after normalizing gives `EMPTY_NAME`. A case-insensitive clash with any player where `active \|\| leftEarly` gives `DUPLICATE_NAME`: "{name} is already in the game." for an active player, and "{name} left the game earlier. Use a different name (e.g. "{name} 2")." for one who left. |
| E5 | Late arrival (`ADD_PLAYER` in `playing`) | Appended to the end of `order`, with `lateJoin=true` and a `lateJoin` move. With `bringsGift` (the default), a wrapped gift is added. Without one, the join is allowed only if `wrapped ≥ stillToOpen + 1`; otherwise `NOT_ENOUGH_GIFTS` ("Not enough gifts for another player. Add a gift first."). Rejected in `final` and `done` (`WRONG_PHASE`). |
| E6 | Late gift (`ADD_GIFT` in `playing`) | Allowed at any time in playing, mid-chain included. Logs a `lateGift` move. |
| E7 | Remove in setup | `active=false` and removed from `order`. With `removeGift:true`, the lowest-numbered wrapped gift with `addedWithId === player` is deleted. Without it, that gift stays in the pool. No confirm; the UI shows an undo toast. |
| E8 | Remove or leave in `playing` | Requires `turn.steals === 0` (otherwise `CANNOT_REMOVE`, "Wait until this turn ends.") and ≥ 2 active players remaining (otherwise `CANNOT_REMOVE`, "A game needs at least 2 players."). **(a) Holds a gift** (index < turn.index): the gift gets `wentHome=true` and stays with them, the player gets `active=false, leftEarly=true`, is removed from order, and `turn.index -= 1`. **(b) Unplayed** (index > turn.index): removed; `removeGift` is optional, as in E7. **(c) Current actor** (index === turn.index): removed. If `turn.index < order.length` then `turn=freshTurn(turn.index)`, otherwise `enterFinalOrDone()`. All three log a `leave` move. |
| E9 | Leave in `final` | Allowed for anyone except `final.actorId`. Their gift goes home, as in E8a, and a `leave` move is logged. |
| E10 | Remove in `done` | Rejected: `WRONG_PHASE`. |
| E11 | Not in the room (`DEFER_TURN`) | Allowed iff `turn.steals === 0 && turn.index < order.length − 1`. Moves `order[turn.index]` to the end. The actor becomes the new `order[turn.index]`. A defer at index 0 means the final turn goes to whoever actually goes first. |
| E12 | Order changes | `SET_ORDER` (must be a permutation, else `INVALID_ORDER`) and `SHUFFLE` are allowed in `setup`, and in `playing` only while no `open` or `steal` move exists. In playing, `turn = freshTurn(0)` and a `reorder` move is logged. Otherwise `CANNOT_REORDER`. |
| E13 | Own gift | Never blocked. Only known bringers count. |
| E14 | Mis-tap | Undo, or Rewind from history. |
| E15 | Post-game swap | `TRADE {giftA, giftB}`, in `done` only. Both gifts must be opened and not `wentHome`, with different holders. The holders swap and each new holder is pushed onto that gift's `holders`. There are no stealCount or timesRobbed changes. A `trade` move is logged. Otherwise `INVALID_TRADE` (or `WRONG_PHASE`). |
| E16 | Unnamed opened gift | Displayed as "Mystery gift #{openIndex}", numbered by the order gifts were opened. Wrapped gifts display as "Gift #{number}" and appear only in the picker or leftovers. |
| E17 | Edit a gift | `EDIT_GIFT` in any phase. Label and emoji only on opened gifts, otherwise `INVALID_EDIT`. Wrapping on any gift. `bringerId` must be null or any existing player id. If no field changes, `INVALID_EDIT`. Label and wrapping are truncated to 60. Emoji is truncated to 8 UTF-16 units. |
| E18 | Off-limits | `SET_OFF_LIMITS` is allowed in setup, playing and final. No move is logged. |
| E19 | Undo past start | The Undo button, Cmd+Z and `canUndo` all stop at START_GAME. Only Rewind (with a confirm) can return to setup. |

---

## 3. Engine (`src/engine/*`: pure TypeScript, no React, no DOM)

**Hard rules**
- No `Date`, `Math.random`, `crypto`, `window`, `document` or `navigator` anywhere in `src/engine` (excluding tests). There is a grep check.
- All randomness comes from seeds in events. Timestamps come from the store as `at`.
- State is plain JSON. **Never assign `undefined`**: omit optional keys instead. `JSON.parse(JSON.stringify(state))` must deep-equal `state`.
- **Never mutate the input.** Recommended approach: deep-clone everything except `moves`, then `moves = [...s.moves, record]`. MoveRecords are immutable once pushed.
- `tsconfig` has `erasableSyntaxOnly`. That means no `enum`, no parameter properties and no `namespace`.
- Engine test files start with `// @vitest-environment node`.

### 3.1 `src/engine/types.ts`: the contract, written verbatim in Wave 0

```ts
export type PlayerId = string; // "p1", "p2", … from state.nextPlayerNum (deterministic)
export type GiftId = string;   // "g1", "g2", … from state.nextGiftNum

export type Phase = 'setup' | 'playing' | 'final' | 'done';

export interface Rules {
  stealLimit: number | null;
  stealBack: 'off' | 'immediate' | 'turn';
  oncePerGiftPerTurn: boolean;
  maxStealsPerTurn: number | null;
  maxTimesRobbed: number | null;
  finalRound: 'off' | 'singleSwap' | 'chain';
  finalRespectsFreeze: boolean;
  ownGift: 'allow' | 'warn';
  priceLimit: string;
  theme: string;
}

export type GameRuleKey =
  | 'stealLimit' | 'stealBack' | 'oncePerGiftPerTurn' | 'maxStealsPerTurn'
  | 'maxTimesRobbed' | 'finalRound' | 'finalRespectsFreeze';
export type GameRules = Pick<Rules, GameRuleKey>;

export type PresetId = 'classic' | 'yankee' | 'dirtySanta' | 'speed' | 'chaos';

export interface Player {
  id: PlayerId;
  name: string;
  active: boolean;      // false after REMOVE_PLAYER (record kept so history resolves)
  leftEarly: boolean;   // removed during playing/final (incl. went home with a gift)
  lateJoin: boolean;    // added during playing
  offLimits: boolean;   // can never be stolen/swapped from
  timesRobbed: number;  // STEAL + FINAL_SWAP takes from this player (not TRADE)
}

export interface Gift {
  id: GiftId;
  number: number;               // 1-based creation number ("Gift #3"), wrapped display only
  wrapping: string;             // '' if not recorded ("big gold bag")
  addedWithId: PlayerId | null; // bookkeeping: whose arrival added it to the pool; NEVER shown as "brought by"
  bringerId: PlayerId | null;   // KNOWN bringer only; null = unknown
  status: 'wrapped' | 'opened';
  openIndex: number | null;     // 1-based opening order; null iff wrapped ("Mystery gift #4")
  label: string;                // '' until named
  emoji: string;                // '' = none (user content only)
  holderId: PlayerId | null;    // null iff wrapped
  openedById: PlayerId | null;
  stealCount: number;           // STEAL + FINAL_SWAP takes (not TRADE)
  holders: PlayerId[];          // journey: opener, then every new holder (incl. trades)
  wentHome: boolean;            // holder left early with it; never a candidate for steal/swap/trade
}

export interface TurnState {
  index: number;                          // index into order of the turn owner
  actorId: PlayerId;                      // who must act now (a victim during a chain)
  steals: number;                         // steals so far this turn
  stolenGiftIds: GiftId[];                // gifts stolen this turn
  takenFrom: Record<PlayerId, GiftId[]>;  // gifts taken from each player this turn
  lastSteal: { giftId: GiftId; fromId: PlayerId } | null;
}

export interface FinalState {
  actorId: PlayerId;
  takenGiftIds: GiftId[];
  swaps: number;
}

export type MoveKind =
  | 'start' | 'open' | 'steal' | 'finalSwap' | 'finalKeep' | 'endGame'
  | 'trade' | 'defer' | 'lateJoin' | 'lateGift' | 'leave' | 'rules' | 'reorder';

export type MoveStage = 'start' | 'turn' | 'final' | 'after';

export interface MoveRecord {
  seq: number;              // index in moves
  eventIndex: number;       // index of the producing event in doc.events
  kind: MoveKind;
  stage: MoveStage;         // 'start' for start; 'turn' in playing; 'final' in final; 'after' in done
  turnNumber: number;       // stage 'turn': turn.index+1 at time of move; otherwise 0
  actorId: PlayerId | null; // see §3.3 table
  giftId?: GiftId;
  otherGiftId?: GiftId;
  fromId?: PlayerId;
  toId?: PlayerId;
  chainPos?: number;        // steal: 1-based steal index within the turn
  stealCountAfter?: number; // steal / finalSwap
  froze?: boolean;          // steal / finalSwap: this move froze the gift
  limitAt?: number | null;  // steal / finalSwap: rules.stealLimit when the move was made; narration reads this, not the current rule
  changes?: Partial<GameRules>; // rules: the game-rule keys that changed, with new values
  at: number;               // epoch ms (from event)
}

export interface GameState {
  title: string;
  phase: Phase;
  rules: Rules;
  players: Record<PlayerId, Player>;
  order: PlayerId[];            // ACTIVE players only, in turn order
  gifts: Record<GiftId, Gift>;
  giftOrder: GiftId[];          // creation order (deleted gifts removed)
  turn: TurnState | null;       // non-null iff phase === 'playing'
  final: FinalState | null;     // non-null iff phase === 'final'
  moves: MoveRecord[];
  nextPlayerNum: number;        // starts 1
  nextGiftNum: number;          // starts 1
  nextOpenIndex: number;        // starts 1
}

// ---------- Events ----------
export type GameEvent =
  | { type: 'SET_TITLE'; title: string }
  | { type: 'ADD_PLAYER'; name: string; bringsGift?: boolean; wrapping?: string } // bringsGift default true
  | { type: 'RENAME_PLAYER'; playerId: PlayerId; name: string }
  | { type: 'SET_OFF_LIMITS'; playerId: PlayerId; offLimits: boolean }
  | { type: 'REMOVE_PLAYER'; playerId: PlayerId; removeGift?: boolean }
  | { type: 'ADD_GIFT'; addedWithId?: PlayerId | null; wrapping?: string } // setup | playing
  | { type: 'REMOVE_GIFT'; giftId: GiftId }                                 // wrapped only; setup | playing
  | { type: 'SET_ORDER'; order: PlayerId[] }
  | { type: 'SHUFFLE'; seed: number }
  | { type: 'SET_RULES'; rules: Partial<Rules> }
  | { type: 'START_GAME' }
  | { type: 'OPEN'; giftId: GiftId; label?: string; emoji?: string }
  | { type: 'STEAL'; giftId: GiftId }
  | { type: 'DEFER_TURN' }
  | { type: 'FINAL_SWAP'; giftId: GiftId }
  | { type: 'FINAL_KEEP' }
  | { type: 'END_GAME' }
  | { type: 'EDIT_GIFT'; giftId: GiftId; label?: string; emoji?: string; wrapping?: string; bringerId?: PlayerId | null }
  | { type: 'TRADE'; giftA: GiftId; giftB: GiftId };                       // done only

export type GameEventType = GameEvent['type'];
export type LoggedEvent = GameEvent & { at: number };

// ---------- Document ----------
export interface GameDoc {
  id: string;          // random (getRandomValues), generated by store
  createdAt: number;
  rev: number;         // +1 on EVERY doc change (APPLY, UNDO, REDO, REWIND); 0 on create/RESET
  events: LoggedEvent[];
  cursor: number;      // events applied (0..events.length); redo tail = events[cursor..]
}

export interface Crew { title: string; rules: Rules; names: string[] }

export type DocAction =
  | { type: 'APPLY'; event: LoggedEvent }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'REWIND'; cursor: number }
  | { type: 'RESET'; id: string; now: number; carry?: Crew };

// ---------- Errors ----------
export type ErrorCode =
  | 'WRONG_PHASE' | 'UNKNOWN_PLAYER' | 'UNKNOWN_GIFT' | 'EMPTY_NAME' | 'DUPLICATE_NAME'
  | 'NOT_ENOUGH_PLAYERS' | 'NOT_ENOUGH_GIFTS' | 'GIFT_NOT_WRAPPED' | 'GIFT_NOT_OPENED'
  | 'ILLEGAL_STEAL' | 'ILLEGAL_SWAP' | 'CANNOT_REMOVE' | 'CANNOT_REORDER' | 'INVALID_ORDER'
  | 'CANNOT_DEFER' | 'INVALID_TRADE' | 'INVALID_RULES' | 'INVALID_EDIT' | 'INVALID_EVENT'
  | 'NOTHING_TO_UNDO' | 'NOTHING_TO_REDO' | 'STALE' | 'NOT_CONTROLLER';

export type IneligibleReason =
  | 'frozen' | 'offLimits' | 'turnCap' | 'stealBack' | 'stolenThisTurn'
  | 'holderProtected' | 'alreadySwapped';

export interface EngineError { code: ErrorCode; message: string; reasons?: IneligibleReason[] }
export type Result<T> = { ok: true; value: T } | { ok: false; error: EngineError };

// ---------- Selector outputs ----------
export interface StealOption {
  giftId: GiftId;
  holderId: PlayerId;
  legal: boolean;
  reasons: IneligibleReason[]; // sorted by priority; empty iff legal
  ownGift: boolean;            // warning only
}

export type ActorRole = 'turn' | 'victim' | 'final' | 'none';
export type PlayerStatus = 'actor' | 'turnOwner' | 'holding' | 'waiting' | 'left';

export interface HoldingRow {
  player: Player;
  gift: Gift | null;
  position: number | null;  // 1-based order position; null for players who left
  status: PlayerStatus;
}

export type BannerTone = 'setup' | 'turn' | 'victim' | 'final' | 'done';
export interface BannerCopy {
  tone: BannerTone;
  overline: string;
  name: string;
  hint: string;
  meta: string;   // secondary line, e.g. "Next: Ben, then Cal" ('' if none)
  long: boolean;  // name.length > 18 → UI steps font size down
}

export type AwardId = 'mostCoveted' | 'stickyFingers' | 'chainReaction' | 'frostmaker' | 'hotPotato' | 'steadfast';
export interface Award { id: AwardId; title: string; winners: string[]; detail: string }
```

`src/engine/errors.ts` (Wave 0, verbatim):
```ts
import type { EngineError, ErrorCode, IneligibleReason } from './types';
export class EngineException extends Error {
  readonly error: EngineError;
  constructor(error: EngineError) { super(`${error.code}: ${error.message}`); this.name = 'EngineException'; this.error = error; }
}
export function engineError(code: ErrorCode, message: string, reasons?: IneligibleReason[]): EngineError {
  return reasons ? { code, message, reasons } : { code, message };
}
```

### 3.2 Module API (exact signatures)

```ts
// rules.ts  (DEFAULT_RULES, RULE_PRESETS, GAME_RULE_KEYS are real data in Wave 0)
export const GAME_RULE_KEYS: readonly GameRuleKey[];
export const DEFAULT_RULES: Rules;
export const RULE_PRESETS: Record<PresetId, { label: string; blurb: string; rules: GameRules }>;
export const PRESET_ORDER: readonly PresetId[]; // ['classic','yankee','dirtySanta','speed','chaos']
export function detectPreset(r: Rules): PresetId | 'custom';
export function validateRules(partial: Partial<Rules>): EngineError | null; // ints in range, enums, no unknown keys
export function normalizeRules(partial: Partial<Rules>): Partial<Rules>;   // trims/truncates strings
export function canChainForever(r: Rules): boolean;
export function describeRules(r: Rules, firstPlayerName?: string): string[]; // game rules only (§5.8)

// rng.ts
export function mulberry32(seed: number): () => number;
export function seededShuffle<T>(items: readonly T[], seed: number): T[];  // Fisher–Yates
export function seededInt(seed: number, minIncl: number, maxIncl: number): number;

// guards.ts
export function isGameEvent(x: unknown): x is LoggedEvent;  // full runtime shape check per type, incl. numeric `at`
export function normalizeName(raw: string): string;          // trim, collapse ws, truncate 40
export function normalizeText(raw: string, max: number): string;

// reducer.ts
export function initialState(): GameState;                   // setup, DEFAULT_RULES, title ''
export function step(s: GameState, e: LoggedEvent, eventIndex: number): Result<GameState>; // THE core; never throws on bad input
export function applyEvent(s: GameState, e: LoggedEvent, eventIndex: number): GameState;   // throws EngineException
export function validateEvent(s: GameState, e: GameEvent): EngineError | null;            // step(...) with at=0

// replay.ts
export function replay(events: readonly unknown[], upTo?: number): { state: GameState; applied: number; error?: EngineError };
// applies events[0..upTo ?? length); each must pass isGameEvent (else INVALID_EVENT); stops at first failure;
// any non-Engine throw is caught and reported as INVALID_EVENT.

// doc.ts
export function createDoc(id: string, now: number): GameDoc;   // rev 0, events [], cursor 0
export function docReducer(doc: GameDoc, action: DocAction, current?: GameState):
  Result<{ doc: GameDoc; state: GameState; clearedRedo: number }>;
//  APPLY: validate via step() on `current` (caller guarantees current = replay(doc.events, doc.cursor).state;
//         replays if omitted). events = events.slice(0,cursor).concat(e); cursor+1; rev+1;
//         clearedRedo = old events.length - old cursor.
//  UNDO:  requires canUndo(doc) else NOTHING_TO_UNDO; cursor-1; rev+1.
//  REDO:  cursor < events.length else NOTHING_TO_REDO; cursor+1; rev+1.
//  REWIND: cursor clamped to 0..events.length; rev+1 (even if unchanged).
//  RESET: createDoc(id, now); if carry → events = [SET_TITLE, SET_RULES(full rules), ADD_PLAYER×names] all at=now,
//         cursor = events.length, rev 0.
export function canUndo(doc: GameDoc): boolean; // cursor>0 && events[cursor-1].type !== 'START_GAME'
export function canRedo(doc: GameDoc): boolean;

// selectors.ts (pure)
export function getPlayer(s: GameState, id: PlayerId): Player;   // throws if missing (avoids `!`)
export function getGift(s: GameState, id: GiftId): Gift;
export function playerName(s: GameState, id: PlayerId | null | undefined): string; // '' if unknown
export function isFrozen(s: GameState, giftId: GiftId): boolean;
export function stealsLeft(s: GameState, giftId: GiftId): number | null;           // null = unlimited
export function giftDisplayName(g: Gift): string;  // label || (openIndex ? `Mystery gift #${openIndex}` : `Gift #${number}`)
export function heldGift(s: GameState, playerId: PlayerId): Gift | null;
export function actorId(s: GameState): PlayerId | null;            // turn.actorId | final.actorId | null
export function actorRole(s: GameState): ActorRole;                // playing: steals>0 ? 'victim' : 'turn'; final: 'final'
export function turnPlayerId(s: GameState): PlayerId | null;       // order[turn.index]
export function turnLabel(s: GameState): { turn: number; of: number } | null;  // {turn.index+1, order.length}
export function upNext(s: GameState, n?: number): PlayerId[];      // order.slice(turn.index+1, +n), n default 2
export function stillToOpen(s: GameState): number;                 // playing: order.length - turn.index; else 0
export function wrappedGifts(s: GameState): Gift[];                // by number
export function openedGifts(s: GameState): Gift[];                 // by openIndex (incl. wentHome)
export function unnamedGifts(s: GameState): Gift[];                // opened, !wentHome, label==='' ; openIndex desc
export function openChoices(s: GameState): { gifts: Gift[]; defaultGiftId: GiftId | null; ownGiftIds: GiftId[]; showPicker: boolean };
//   gifts = wrapped by number; ownGiftIds = bringerId === actor; default = lowest not own, else lowest;
//   showPicker = gifts.length > 1 && gifts.some(g => g.wrapping !== '')
export function stealOptions(s: GameState): StealOption[];   // playing §2.3 / final §2.4; sorted by holder order position; else []
export function canSteal(s: GameState): { ok: boolean; reason?: 'none-opened' | 'turn-cap' | 'all-blocked' };
export function holdings(s: GameState): HoldingRow[];         // order players, then leftEarly players holding wentHome gifts
export function progress(s: GameState): { opened: number; total: number; wrappedLeft: number };
export function hottestGiftId(s: GameState): GiftId | null;
//   threshold t = stealLimit===null ? 2 : min(2, stealLimit-1); t<1 → null; among unfrozen, !wentHome opened gifts
//   with stealCount ≥ t: max stealCount; tie → lowest openIndex
export function chainLength(s: GameState): number;            // turn?.steals ?? 0
export function lastMove(s: GameState): MoveRecord | null;
export function giftJourney(s: GameState, giftId: GiftId): MoveRecord[];  // moves with giftId or otherGiftId === id
export function canStart(s: GameState): { ok: boolean; reason?: ErrorCode; missingGifts?: number };
export function canRemovePlayer(s: GameState, id: PlayerId):
  { ok: boolean; mode: 'remove' | 'leaveWithGift'; canRemoveGift: boolean; reason?: string };
export function canDefer(s: GameState): boolean;
export function canAddPlayer(s: GameState, bringsGift: boolean): { ok: boolean; reason?: string };
export function leftoverGifts(s: GameState): Gift[];           // wrapped gifts when phase === 'done'
export function hasStarted(s: GameState): boolean;             // phase !== 'setup'

// narrate.ts (all data-dependent copy; tested; NO emoji)
export const STEAL_VERBS: readonly string[];                   // ['Snatched!','Swiped!','Pilfered!','Yoink.']
export function stealVerb(seq: number): string;                // STEAL_VERBS[seq % 4]
export function narrateMove(s: GameState, m: MoveRecord): string;   // past tense, NO next-actor suffix
export function narrateNext(s: GameState): string;                  // present: who acts now
export function reasonText(s: GameState, r: IneligibleReason, holderId?: PlayerId): string;
export function cantStealText(s: GameState): string | null;         // copy for canSteal reason
export function bannerCopy(s: GameState): BannerCopy;
export function describeEvent(s: GameState, e: GameEvent): string;  // short noun phrase for undo of non-move events
export function undoLabel(s: GameState, doc: GameDoc): string | null; // null iff !canUndo(doc)

// stats.ts
export function computeAwards(s: GameState): Award[];          // fixed priority, non-empty only, max 4
export function recapText(s: GameState, dateLabel: string): string;

// index.ts: barrel re-exporting everything above + types + errors
```

### 3.3 Reducer semantics

`step` first validates, then applies to a copy. Every rejection maps to an `ErrorCode`:

| Event | Phases | Validation (→ code) | Effect | Move (`actorId`, fields) |
|---|---|---|---|---|
| SET_TITLE | any | unchanged after normalizing (≤ 60) → INVALID_EDIT | `title` | none |
| ADD_PLAYER | setup, playing | normalize name → EMPTY_NAME / DUPLICATE_NAME; playing with no gift and `wrapped < stillToOpen+1` → NOT_ENOUGH_GIFTS; final/done → WRONG_PHASE | `p${nextPlayerNum++}`; append to `order`. If `bringsGift !== false`, create gift `g${nextGiftNum}` with `number=nextGiftNum++`, `addedWithId=p`, `wrapping=normalizeText(e.wrapping ?? '', 60)` and `bringerId = wrapping !== '' ? p : null`. Playing: `lateJoin=true` | playing: `lateJoin` (new player) |
| RENAME_PLAYER | any | UNKNOWN_PLAYER, EMPTY_NAME, DUPLICATE_NAME (excluding self); unchanged → INVALID_EDIT | name | none |
| SET_OFF_LIMITS | setup, playing, final | UNKNOWN_PLAYER; unchanged → INVALID_EDIT; done → WRONG_PHASE | flag | none |
| REMOVE_PLAYER | setup, playing, final | per E7–E10 → CANNOT_REMOVE / WRONG_PHASE; `removeGift` with no wrapped `addedWithId` gift → CANNOT_REMOVE | per E7–E9 | playing/final: `leave` (the player; `giftId` = the gift taken home, if any) |
| ADD_GIFT | setup, playing | `addedWithId` must exist if set → UNKNOWN_PLAYER | new wrapped gift (`bringerId` = addedWithId if wrapping is given, else null) | playing: `lateGift` (`actorId: null`, `giftId`) |
| REMOVE_GIFT | setup, playing | UNKNOWN_GIFT; not wrapped → GIFT_NOT_WRAPPED; playing and `wrapped−1 < stillToOpen` → NOT_ENOUGH_GIFTS | delete from `gifts` and `giftOrder` | none |
| SET_ORDER | setup, playing | E12 → INVALID_ORDER / CANNOT_REORDER | `order`; playing: `turn=freshTurn(0)` | playing: `reorder` (new order[0]) |
| SHUFFLE | setup, playing | E12 | `order = seededShuffle(order, seed)` | playing: `reorder` |
| SET_RULES | setup, playing, final | `validateRules` → INVALID_RULES; finalRound change in final → INVALID_RULES; no change → INVALID_RULES; done → WRONG_PHASE | merge `normalizeRules` | playing/final with game-key changes: `rules` (`actorId:null`, `changes`) |
| START_GAME | setup | `canStart` → its code | `phase='playing'`, `turn=freshTurn(0)` | `start` (order[0], stage 'start') |
| OPEN | playing | UNKNOWN_GIFT; not wrapped → GIFT_NOT_WRAPPED | opened; `holderId=openedById=actor`; `holders=[actor]`; `openIndex=nextOpenIndex++`; label normalized ≤ 60; emoji ≤ 8. Then `advance()` | `open` (actor, giftId) |
| STEAL | playing | UNKNOWN_GIFT; not a candidate → ILLEGAL_STEAL; reasons → ILLEGAL_STEAL + reasons | per §2.3 / below | `steal` (thief, giftId, fromId, chainPos, stealCountAfter, froze, limitAt) |
| DEFER_TURN | playing | !canDefer → CANNOT_DEFER | E11 | `defer` (deferred player) |
| FINAL_SWAP | final | UNKNOWN_GIFT; not a candidate or has reasons → ILLEGAL_SWAP (+reasons) | §2.4 | `finalSwap` (actor, giftId=G, otherGiftId=P, fromId=H, stealCountAfter, froze, limitAt) |
| FINAL_KEEP | final | — | done | `finalKeep` (actor, giftId held) |
| END_GAME | final | — | done | `endGame` (`actorId:null`) |
| EDIT_GIFT | any | E17 → UNKNOWN_GIFT / INVALID_EDIT / UNKNOWN_PLAYER | fields | none |
| TRADE | done | E15 → INVALID_TRADE / WRONG_PHASE | swap | `trade` (`actorId`=holder of A, giftId=A, otherGiftId=B, fromId=holder A, toId=holder B) |

**STEAL effect:**
- `gift.holderId = A`, `gift.holders.push(A)`, `gift.stealCount++`;
- `players[H].timesRobbed++`;
- `turn.steals++`, `turn.stolenGiftIds.push(G)`, `turn.takenFrom[H] = [...(turn.takenFrom[H] ?? []), G]`, `turn.lastSteal = {giftId:G, fromId:H}`;
- `turn.actorId = H`.

**Helpers:**
- `advance()`: `turn.index++`. If `turn.index < order.length`, then `turn = freshTurn(turn.index)`, else `enterFinalOrDone()`.
- `enterFinalOrDone()`: if `finalRound !== 'off' && order.length >= 2`, then `phase='final'`, `turn=null` and `final={actorId:order[0], takenGiftIds:[], swaps:0}`. Otherwise `phase='done'` and `turn=null`.
- `freshTurn(i)`: asserts that `order[i]` exists, then returns `{index:i, actorId:order[i], steals:0, stolenGiftIds:[], takenFrom:{}, lastSteal:null}`.

**Move fields:**
- `stage`: `'start'` for start, otherwise from the phase *before* the event (`playing`→`'turn'`, `final`→`'final'`, `done`→`'after'`).
- `turnNumber`: `turn.index+1` (before the event) for stage `'turn'`, otherwise 0.

### 3.4 Invariants

`src/engine/__tests__/invariants.ts` exports `assertInvariants(s)`. It runs after every event in `play()` helpers and in the fuzz test.

1. `wrapped` ⇔ `holderId===null` ⇔ `openIndex===null`. Opened gifts have `holders.length ≥ 1`, `holders.at(-1) === holderId` and `holders[0] === openedById`.
2. Each player holds at most one gift. If `!wentHome`, the holder is active. If `wentHome`, the holder is inactive and `leftEarly`.
3. `order` contains exactly the active players, with no duplicates.
4. `turn !== null` ⇔ `playing`, and `final !== null` ⇔ `final`.
5. While `playing`:
   - (a) `actorId` ∈ `order[0..turn.index]` (inclusive);
   - (b) the set of active players holding a gift equals `set(order[0..turn.index]) − {actorId}`;
   - (c) `wrappedGifts.length ≥ order.length − turn.index ≥ 1`;
   - (d) `turn.steals === 0` ⇒ `actorId === order[turn.index]`, and `actorRole` is `'victim'` iff `steals > 0`.
6. While `final`, every active player holds exactly one gift and `final.actorId` is active.
7. While `done` (if started), every active player holds exactly one gift.
8. `Σ gift.stealCount === Σ player.timesRobbed === count(moves of kind steal | finalSwap)`.
9. With no `rules` moves and `finalRespectsFreeze`, `stealCount ≤ stealLimit` for every gift.
10. Under `stealBack:'turn'`, `turn.steals ≤ (players at turn start + late joins this turn) × gifts`. Checked in fuzz.
11. Determinism: `replay(events)` twice gives deep-equal states. A JSON round-trip deep-equals.
12. Undo then redo is the identity.
13. `moves[i].seq === i`. `eventIndex` is strictly increasing.
14. Opened gifts' `openIndex` values are exactly `1..nextOpenIndex−1`, each used once.

---

## 4. Store, persistence, sync, platform

### 4.1 Game store: `src/store/gameStore.ts`
```ts
export type ChangeKind = 'load' | 'apply' | 'undo' | 'redo' | 'rewind' | 'reset' | 'import' | 'sync';
export interface Snapshot {
  doc: GameDoc;
  state: GameState;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  lastMove: MoveRecord | null;
  role: 'controller' | 'follower';
  storageWarning: string | null;
  loadNotice: 'tooNew' | 'corrupt' | 'truncated' | null;
  change: { kind: ChangeKind; forward: boolean; at: number; clearedRedo: number };
  // forward = exactly one event was appended past the previous cursor (APPLY, REDO, or a sync that did so)
}
export interface GameStore {
  getSnapshot(): Snapshot;           // SAME object reference until the next change (useSyncExternalStore-safe)
  subscribe(cb: () => void): () => void;
  dispatch(e: GameEvent, opts?: { expectRev?: number }): Result<GameState>;
  // follower → NOT_CONTROLLER; expectRev !== doc.rev → STALE (silent, no warn); stamps at=now()
  undo(): Result<void>;
  redo(): Result<void>;
  rewindTo(cursor: number): Result<void>;
  newGame(opts?: { carryCrew?: boolean }): void;   // archives current, saves prefs.lastCrew (only if it started), RESET
  exportJson(): string;                             // {app:'white-elephant', schemaVersion:1, exportedAt, doc}
  importJson(json: string): Result<void>;           // validates, archives current, replaces doc
  listArchive(): ArchiveEntry[];
  restoreArchive(id: string): Result<void>;         // archives current first
  takeControl(): void;                              // steal the lock
  dispose(): void;
}
export function createGameStore(opts: {
  storage?: Storage | null;      // default window.localStorage; null = memory only
  channel?: SyncChannel | null;  // default createSyncChannel(tabId); tests pass null
  lock?: ControlLock | null;     // default createWebLock(); null → always controller
  wantsControl?: boolean;        // default true; TV route passes false
  now?: () => number;
  newId?: () => string;
}): GameStore;
export function getGameStore(): GameStore;  // LAZY singleton; wantsControl = !location.hash.startsWith('#/tv')
export const StoreContext: React.Context<GameStore | null>;
export function StoreProvider(props: { store: GameStore; children: React.ReactNode }): JSX.Element;
export function useStore(): GameStore;      // context ?? getGameStore()
export function useGame(): Snapshot;        // useSyncExternalStore(store.subscribe, store.getSnapshot)
export function newSeed(): number;          // crypto.getRandomValues(new Uint32Array(1))[0]
```
- There is **no `useGameState(selector)`**. Components derive with `useMemo(() => selector(snap.state), [snap.state])`.
- The store caches `state` and APPLY reuses it (`docReducer(doc, action, state)`). Only undo, redo, rewind, load, import and sync run a full replay.
- `undoLabel` is computed by `narrate.undoLabel`. Toast undo actions capture the move's `eventIndex` and act only if `doc.cursor === eventIndex + 1`.
- Only the **controller** persists to localStorage and posts `doc` messages.

### 4.2 Persistence: `src/store/persistence.ts`
- `GAME_KEY = 'whiteElephant:game'` holds `{schemaVersion: 1, doc}`. `SCHEMA_VERSION = 1`.
- `ARCHIVE_KEY = 'whiteElephant:archive'` holds `ArchiveEntry[]`, newest first, with at most 5 entries. `ArchiveEntry = { id, title, createdAt, archivedAt, doc }`. Only docs whose events include START_GAME are archived.
- `BACKUP_PREFIX = 'whiteElephant:backup:'` holds raw unreadable saves. Keep at most 3, newest by timestamp.
- `save(storage, doc): { ok: true; droppedArchive?: string } | { ok: false; message: string }`. Called synchronously after every change on the controller. On failure: first remove `BACKUP_PREFIX` keys (oldest first, retrying after each); then drop the oldest archive entry and retry once. If that retry still fails, write the archive back as it was (never drain Past games one entry per move) and set `storageWarning` = "Couldn't save on this device. Download a backup from Settings." A save that succeeded only by dropping an entry returns `droppedArchive` (its title), and the store sets `storageWarning` to a one-time notice naming it, cleared by the next good save.
- `load(storage, migrations = MIGRATIONS): { doc: GameDoc | null; notice }`:
  - Missing: `null`, no notice.
  - Unparseable, wrong shape (`isGameDocShape`), or `schemaVersion > 1`: copy the raw value to `BACKUP_PREFIX+ts`, return null, and set the notice to `'corrupt'` or `'tooNew'`. The store starts a fresh doc, which then overwrites `GAME_KEY` (the raw value is safe in the backup).
  - `schemaVersion < 1`: apply `migrations[v]` in sequence. `MIGRATIONS` is empty in v1, and the mechanism is tested with injected migrations.
  - Replay **all** events (`upTo = events.length`). If replay stops at k, set `events = events.slice(0,k)`, `cursor = min(cursor,k)` and notice `'truncated'`.
- `parseBackup(json): Result<GameDoc>` checks size (≤ 2 MB), `app === 'white-elephant'`, schemaVersion, doc shape, and that a full replay succeeds (else `INVALID_EVENT`).
- `archiveDoc(storage, doc)` and `listArchive(storage)`.

### 4.3 Prefs: `src/store/prefs.ts`
```ts
export interface Prefs {
  themeMode: 'system' | 'light' | 'dark';
  motion: 'system' | 'reduce' | 'full';
  snow: boolean;              // true
  sound: boolean;             // false
  haptics: boolean;           // true
  boardView: 'players' | 'gifts';  // 'players'
  decisionTimerSec: number | null; // null; options 30 / 60 / 120
  presenter: boolean;         // false
  tvScreen: 'dark' | 'light'; // 'dark'
  lastCrew: Crew | null;      // null. The controller writes it when a game starts or reaches done (live APPLY/REDO), and newGame writes it only for a started game.
}
export const PREFS_KEY = 'whiteElephant:prefs';
export function getPrefs(): Prefs;
export function setPrefs(p: Partial<Prefs>): void;
export function usePrefs(): Prefs;
```
- Prefs apply `data-theme`, `data-motion` and `data-tv-screen` to `<html>`.
- Prefs listen to the window `storage` event, so a TV window picks up theme and timer changes.

### 4.4 Sync and control: `src/store/sync.ts`, `src/store/lock.ts`
```ts
export type SyncMessage = { kind: 'doc'; from: string; doc: GameDoc } | { kind: 'hello'; from: string };
export interface SyncChannel { post(m: SyncMessage): void; subscribe(cb: (m: SyncMessage) => void): () => void; close(): void }
export function createSyncChannel(tabId: string): SyncChannel | null;   // BroadcastChannel('white-elephant'); null if unsupported
export function createMemoryChannelHub(): { create(tabId: string): SyncChannel };  // tests

export interface ControlLock {
  request(opts: { steal: boolean; wait: boolean }, onGranted: () => void, onLost: () => void): void;
  release(): void;
}
export function createWebLock(name?: string): ControlLock | null;      // navigator.locks; null if unsupported
export function createMemoryLockHub(): { create(): ControlLock };         // tests
```

**Roles**
- With `wantsControl`, the store requests the lock without waiting.
  - If the lock is granted, the store is the **controller**.
  - If not, it is a **follower** and queues a waiting request, so it is promoted automatically when the controller tab closes. On promotion it adopts the saved doc only if it is newer by the adoption rule below (the old controller broadcasts even when its saves fail, so a follower can be ahead of storage); otherwise it saves its own doc (archiving a different, older saved game). Either way it then posts `doc`, so every window converges.
  - A follower shows the banner "Open in another tab · Take over". Take over calls `takeControl()`, which steals the lock; the old controller's `onLost` makes it a follower.
- With no lock API (`lock === null`), every window is a controller.
- The TV route (`wantsControl:false`) is always a follower.

**Messages**
- The controller posts `doc` after every change and answers `hello` with `doc`.
- Followers post `hello` on start and never post `doc`.

**Adoption**
- A follower adopts every incoming `doc`.
- A controller (only possible when there are several, i.e. no lock API) adopts iff `(incoming.id === cur.id && incoming.rev > cur.rev) || (incoming.id !== cur.id && incoming.createdAt > cur.createdAt)`.
- Adopting sets `change.kind='sync'`, and `forward` is true iff same id, `incoming.cursor === cur.cursor+1`, and the cursor prefix is unchanged.
- A follower also loads from localStorage on start.

**Copy in Settings:** "The TV window syncs with this computer only. Using a phone? Mirror it to the TV (AirPlay or Chromecast) and turn on Presenter mode."

### 4.5 Hooks: `src/hooks/*`
- `useHashRoute(): [Route, (r: Route, opts?: { replace?: boolean }) => void]`.
  - `Route = 'landing'|'setup'|'reveal'|'play'|'tv'|'recap'`.
  - Phase redirects and phase-driven navigation use `history.replaceState`. User navigation uses `pushState`.
- `useWakeLock(active)` re-requests on visibility. It is a no-op if unsupported.
- `useMotionOK(): boolean` combines prefs.motion with the media query.
- `useHotkeys(map, enabled = true)` ignores keys typed in inputs, except Escape.
- `useFlip(containerRef, deps, enabled)`:
  - caches rects by `data-flip-id` at the end of each layout effect, and diffs against the next commit;
  - uses `el.animate` (feature-detected), transform only, 520ms;
  - skips if the viewport changed size;
  - adds `.flash-ring` (600ms) under reduced motion.
- `useAnnounce(): (msg: string) => void`.

### 4.6 Lib: `src/lib/*`
- `emoji.ts`: `suggestEmoji(label): string[]` returns up to 8; it uses a ~60-keyword map and `CURATED = ['🎁','🧦','🕯️','☕','📖','🍫','🍷','🧸']`.
- `share.ts`: `copyText`, `shareOrCopy` (returns `'shared'|'copied'|'failed'`), `downloadJson(filename, json)`.
- `sound.ts`: `playChime()` plays sine partials at 880 and 1320 Hz with a 600ms decay at gain 0.08, only after a user gesture.
- `haptics.ts`: `canBuzz()` and `buzz(ms = 30)`.
- `hash.ts`: `hashString` (FNV-1a).
- `season.ts`: `greeting(date)`:
  - Dec 24: "Merry Christmas Eve."
  - Dec 25: "Merry Christmas."
  - Dec 31: "One last swap this year."
  - Otherwise: "Gather 'round the tree."
- `copy.ts`: cross-feature strings only (§5.8). Owned by B and frozen after Wave 1. Feature-specific copy stays colocated with its components.
- `ids.ts`: `newId()` returns 16 hex characters from `getRandomValues`. **Never** use `randomUUID`, because it is unavailable over LAN http.

---

## 5. Screens and components

### 5.1 App shell: `src/app/App.tsx` (lead, Wave 3)

**Route resolution by phase** (redirects use `replace`):

| Phase | Allowed routes | Default |
|---|---|---|
| setup | landing, setup, reveal | landing or setup |
| playing / final | play, reveal | play |
| done | recap, play (read-only "Back to board") | recap |
| any | tv | — |

**Global elements:** `<ToastHost/>`, `<LiveRegion/>`, `<Snowfall/>` (enabled per route) and `<Header/>`.
- The header shows the title, a theme menu button and a settings button that opens `SettingsSheet`.
- The header also shows a follower "Take over" banner when needed.

**App hotkeys** (none on TV except F and Esc):

| Key | Action |
|---|---|
| Cmd/Ctrl+Z | Undo |
| Shift+Cmd/Ctrl+Z, Ctrl+Y | Redo |
| T | Open TV window: `window.open('#/tv','we-tv','popup')` |
| ? | Shortcuts help |
| Esc | Close the topmost sheet |

PlayScreen owns its own hotkeys (§5.5).

**Gate 2 integration decisions (lead).** These bind Wave 3 and amend the table above.
- **Landing in every phase.** `landing` is an allowed route in every phase, but only by in-app navigation: the header title links to `#/`, and Settings "New game" goes there. On first load (or a reload), a `landing` route in `playing`, `final` or `done` redirects (replace) to the phase default, so a reload still resumes on play (§8.4). LandingScreen's Resume card handles every phase.
- **Reveal** redirects (replace) to `setup` while fewer than 2 players are in the order.
- **Landmarks.** App renders the single `<main>` around the routed screen. Screens never render `<main>`, and each screen owns exactly one `h1` (Play's is visually hidden, and the banner name is its `h2`). The header title is a link, not a heading. `src/test/screens.smoke.test.tsx` checks this.
- **TV route.** On `#/tv` App renders only `TvScreen`, `ToastHost` and `LiveRegion`: no Header, theme or settings buttons, follower banner or SettingsSheet, and no App hotkeys (TvScreen owns F, G and Esc).
- **Snow.** `<Snowfall enabled>` is true on `landing` and `reveal`, and on `tv` while the phase is `setup` or `done`. It is false everywhere else. Recap and TV-done render their own one-time Sparkle.
- **Undo and redo keys.** PlayScreen registers Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z and Ctrl+Y itself and calls `preventDefault`. App registers the same keys only while the route is not `play` or `tv`, and also calls `preventDefault`, so exactly one undo runs.
- **Storage warning.** The Header shows `snap.storageWarning` (Settings shows it too, in Backup).
- **Toasts.** `useToast().show()` returns an id, and `dismiss(id)` removes that toast early. StealFx dismisses a move's Undo toast on any non-forward change, such as an undo by button or key. Sticky bottom bars call `hooks/useToastClearance(ref)`, which writes their measured height to `--toast-offset`. The base.css `[data-action-bar]` rule remains the fallback.
- **Accepted deviations from Wave 2.** PlayScreen's sheet union adds `'leave'` and drops `'addGift'` ("A gift just arrived" adds the gift at once, with an Undo toast). GiftDetailSheet keeps its inline "Trade with…" list, and Recap uses `TradeSheet`. The TV renders its own display-only timer. Exit TV closes a popup, or reloads at `#/` in a tab. Landing's "Use last year's crew" reads `prefs.lastCrew` and replays it as setup events, instead of calling `newGame({carryCrew:true})`.

### 5.2 Landing: `components/landing/LandingScreen.tsx` (D)
- Fraunces greeting, a line-drawn gift, and these cards:
  - **"Resume {title}"**, with the meta line "Turn 6 of 14 · 8 still wrapped";
  - **"Start a new exchange"**, with the title prefilled "Holiday Swap {year}";
  - **"Use last year's crew"**, if `lastCrew` exists;
  - **"Import a backup"**.
- **Past games (P1):** archive list with title and date, and "Restore" behind a confirm.
- **Load notices:**
  - tooNew: "This save was made by a newer version. We kept a copy and started fresh."
  - corrupt: "We couldn't read the last save, so we started fresh. A copy was kept."
  - truncated: "We restored your game up to the last valid move."
- Snow is on.

### 5.3 Setup: `components/setup/*` (D)

One scrolling page with three sections and a sticky StartBar. No snow.

1. **Players** (`PlayerEntry`, `PlayerList`)
   - **Paste box.** "Paste names, one per line or separated by commas." The "Add these" button splits on `/[\n,;]+/`, then dispatches one ADD_PLAYER per name. Duplicates are skipped and listed: "Already added: Sam. Try 'Sam 2'."
   - **Single-line input.** Enter adds the name.
   - **Live count:** "12 players · 11 gifts". When gifts < players: "Add 1 more gift or remove a player." with an inline "Add a spare gift" button.
   - **Row layout** at 360px:
     - order number;
     - Avatar (24);
     - name: `min-width:0`, ellipsis, full name in the accessible label; tap to rename inline, committed on blur or Enter;
     - a 48px **gift toggle** button: `aria-pressed`, label "Brought a gift"; dispatches ADD_GIFT `{addedWithId}` or REMOVE_GIFT;
     - a 48px "⋯" `Menu` with Rename, Move up, Move down, Wrapping description…, "Don't steal from {name}" (toggle), and Remove.
   - **There is no × button.** Remove happens instantly, with a 6s toast: "Removed {name} · Undo".
   - **"Add an extra gift"** link.
2. **Order** (`OrderControls`)
   - **Shuffle** (primary) dispatches SHUFFLE `{seed:newSeed()}`. Caption: "Shuffled. {First} goes first."
   - **We drew numbers** (secondary) opens the `NumberDraw` panel:
     - the prompt reads "Who has #{k}?" with every unassigned name as a 48px chip;
     - tapping a chip fills slot k;
     - "Undo last" and "Fill the rest randomly" are available;
     - when all names are assigned, it dispatches **one** SET_ORDER;
     - "Cancel" discards the local state.
   - Fine adjustments use Move up / Move down in the row menu.
3. **House rules** (`components/game/HouseRulesPanel.tsx`, used again in SettingsSheet)
   - A `Disclosure`, collapsed, with the summary `describeRules(...).join(' · ')`.
   - The preset picker is a vertical list of radio cards (label and blurb, 48px minimum) plus "Custom" when nothing matches.
   - Controls per §2.2, including the stealLimit live example, the disabled stealBack and its note, and the `canChainForever` note.
   - Price chips ($20 / $30 / $50 / custom) and a theme field. Text commits on blur or Enter.
   - Mid-game: the note "Changes apply from now on." In final, finalRound is disabled.
- **StartBar** (sticky):
  - "Show the order" goes to `#/reveal`, with 2 or more players.
  - **"Let's go"** dispatches START_GAME and goes to `#/play`. When it can't start, it uses `aria-disabled` plus `aria-describedby` pointing at the visible reason ("Add at least 2 players" / "Add 1 more gift"). Tapping it then announces the reason.

### 5.4 Order reveal: `components/reveal/OrderReveal.tsx` (D, P1)
- Names flip in from last to first. "First up: {name}" lands last and largest.
- Each name takes `clamp(6000/n, 200, 350)` ms. Tapping skips to the end. Under reduced motion the list appears instantly.
- Buttons: "Let's go" (in setup) or "Back to the game". Snow is on.

### 5.5 Play: `components/play/*` (E)

**Local UI state.** PlayScreen owns `useReducer` UI state: `{ sheet: null|'open'|'steal'|'detail'|'history'|'join'|'addGift'|'help', detailGiftId?, nameDismissed: GiftId[] }`. It registers these hotkeys:

| Key | Action |
|---|---|
| `O` | Open a gift |
| `S` | StealSheet |
| `N` | Focus NamePrompt |
| `H` | History |
| `P` | Presenter toggle |
| `Esc` | Close |

**Layout**
- **Phone (< 900px):** TurnBanner (sticky), NamePrompt (when shown), RulesStrip (a collapsed chip inside the banner area), board, ActionBar (sticky, safe-area aware).
- **Wide (≥ 900px):** banner with the ActionBar as a toolbar underneath. Left: PlayerBoard. Centre: GiftGrid. Right: history panel, open by default at ≥ 1280px.
- **Board follows the actor:** on every actorId change, scroll the actor row into view (`block:'nearest'`, instant under reduced motion), unless the user scrolled in the last 3s.

**TurnBanner** (`components/game/TurnBanner.tsx`)
- Content comes from `bannerCopy(state)`. Rows: overline (`--fs-sm`), name (Fraunces, `--fs-display`; `--fs-xl` when `long`, 2-line clamp), hint, meta.
- Surface: `data-surface="dark"`, `--pine-deep` background and a 3px ribbon bottom edge with a 16px bow.
- **The name line is never covered.** The drama text lives in the overline (see bannerCopy). On a forward steal or freeze, the overline slides in (`bannerSlide`).
- There is **no Undo in the banner on phones.** On wide screens the toolbar holds Undo.
- The right slot holds the DecisionTimer (P2).
- The banner is **not** a live region.

**RulesStrip** (`components/game/RulesStrip.tsx`) shows `describeRules`, plus the price and theme, as one line. Expanding it shows the full list and the stealLimit example sentence.

**NamePrompt** (P0) is non-modal and does not block the ActionBar.
- **Target:** the first entry of `unnamedGifts(state)` that isn't in `nameDismissed`.
- **Content:**
  - the label "What did {holder} open?" (the opener's name, from `openedById`);
  - a text input (placeholder "Fondue set", maxLength 60), autofocused only on `(pointer:fine)`;
  - P2: `suggestEmoji` chips;
  - a collapsed "Who brought it?" row of player chips, which sets `bringerId`;
  - "Save" (Enter) dispatches a single EDIT_GIFT;
  - "Later" adds the gift to `nameDismissed`.
- When more unnamed gifts remain, it shows "+{n} more unnamed".

**PlayerBoard** (`components/game/PlayerBoard.tsx`, the phone default, "By player")
- Each row shows the position, Avatar, name, and either a `GiftChip` or a muted "waiting" chip.
- **Statuses:**
  - `actor`: a 4px `--pine` left bar (`--banner-gold` in dark/TV), a `--surface-2` fill, the text tag "Up now" and `aria-current="true"`.
  - `turnOwner` (mid-chain): the tag "Turn {n}".
  - `left`: greyed, with "Went home with {gift}".
- `offLimits` players get a shield icon and the text "Off-limits".
- Unnamed gifts show a "Name it" badge.

**GiftGrid** (`components/game/GiftGrid.tsx`, "By gift")
- Columns: 2 at 360px, 3 at ≥ 600px, and `repeat(auto-fill, minmax(10rem,1fr))` on wide screens.
- It shows opened gifts as `GiftCard`s, then one `WrappedPile`: "{k} under the tree".
- The hot gift gets an "In demand" ember tag.
- The segmented control "By player / By gift" persists in prefs.

**ActionBar**
- **Playing:**
  - `[Undo]`: small, `aria-label` = `undoLabel`.
  - `[Open a gift]`: primary, large. If `openChoices.showPicker` is true it opens the WrappedPicker sheet (tap a card to OPEN; "Any gift" opens the default). Otherwise it dispatches OPEN with the default gift **immediately**.
  - `[Steal]`: secondary. It opens the StealSheet. When `!canSteal.ok`, it uses `aria-disabled` and `aria-describedby` pointing at the reason, and a tap shows the reason as a toast.
  - `⋯` menu: "Not here? Skip for now" (only if `canDefer`), "Someone just arrived" (opens JoinSheet: name plus "Brought a gift"), "A gift just arrived" (ADD_GIFT), "Someone's leaving…" (opens a player picker, then a confirm), History, and Presenter mode.
- **Final:** `[Keep {gift}]` and `[Swap]` (the StealSheet in swap mode). The `⋯` menu adds "End game now".
- **Done:** `[See the recap]`.
- **Every dispatch** passes `expectRev: snap.doc.rev` as captured at render time.

**StealSheet** (P0)
- Title: "Steal for {actor}" (in final: "Swap for {actor}").
- A sticky filter field appears when there are ≥ 6 candidates. It matches gift label, "Mystery gift #n" and holder name. It is autofocused only on `(pointer:fine)`.
- **Legal section:** rows show emoji or icon, `giftDisplayName` (Fraunces), "from {holder}", a compact StealMeter, the own-gift caption if any, and a "Steal" (or "Swap") pill. Tapping a row dispatches STEAL or FINAL_SWAP and closes the sheet.
- **Divider:** "Can't be taken right now". Below it, illegal rows use `aria-disabled` and a full-opacity `reasonText` caption at `--fs-sm` or larger. Tapping one toasts the reason; for frozen gifts the toast is "Ho-ho-hold on, that one's frozen."
- Each row is a `<button>`, labelled "Steal Fondue set from Maya" or "Fondue set, unavailable: Already stolen this turn".

**GiftDetailSheet** (tap any gift)
- Edit label, emoji and wrapping. "Brought by" select: players plus "Not sure".
- Journey from `giftJourney`: "Opened by Sam · Taken by Priya (1/3) · …".
- If the gift is a legal option for the current actor: a primary "{actor} steals this" (or "swaps for this"). Otherwise the reason text.
- In `done`: "Trade with…".

**HistoryDrawer and MoveTimeline** (`components/game/MoveTimeline.tsx`, P1)
- Moves are grouped as "Turn {n}", "Final turn" and "After the game", and use `narrateMove` with icons.
- With an `onRewind` prop, tapping an entry offers "Rewind to here", behind the confirm "Rewind to after this move? You can redo." It calls `rewindTo` just after the move and any `EDIT_GIFT` events that directly follow it (never past the cursor), so a name typed for that gift survives.

**SettingsSheet** (E; mounted by App)
- Theme (Segmented), Motion, Snow, Sound, Haptics (only if `canBuzz()`) and Decision timer.
- House rules.
- "Open TV window", with the explanation copy (§4.4), and the Presenter toggle.
- "Download backup (JSON)" and "Import backup" (confirm).
- "New game" (confirm, offering "Download backup first").
- Shortcuts.

**Presenter mode** (P1)
- `prefs.presenter` sets `data-display="tv"` and `data-presenter` on `<html>`, so the TV sizing and palette apply.
- Uses PlayerBoard at `size="tv"`.
- On `(pointer:fine)` the ActionBar fades out after 4s idle and comes back on mouse move or any key. The hotkeys keep working.

**DecisionTimer** (P2)
- Restarts locally whenever `(actorId, moves.length, cursor)` changes.
- Shows "0:42" (tnum). Tap to pause.
- At 0: "Time's up!" in `--banner-gold` with the clock icon, plus a chime if sound is on. It takes no action.
- The TV computes its own timer from the same trigger.

**Effects** (`StealFx.tsx`, P1)
- **Trigger:** fires only when `snap.change.forward && (kind==='apply' || kind==='redo' || kind==='sync')` and `lastMove.seq` is new. **Never** on undo, rewind, import or load.
- **Steal:** FLIP of the chip in PlayerBoard. In GiftGrid, a holder-name cross-fade plus `.flash-ring`. A notch pop, and `buzz(30)`.
- **Freeze:** wax seal stamp (320ms spring) and frost wash (520ms), plus a chime if sound is on.
- **Open:** ribbon-off and rise-in, ≤ 600ms.
- **Toasts:**
  - after a steal or swap: "{verb} {thief} took {gift} from {victim}" with the action Undo (6s);
  - after an open: "{A} opened a gift" with Undo;
  - after an APPLY that cleared redo events: "Redo history cleared".
- **LiveRegion:** one announcement per forward move, `narrateMove(last) + ' ' + narrateNext(state)`, deduped by seq. After an undo: "Undone. " + `narrateNext`.

### 5.6 TV: `components/tv/*` (F, P1; route `#/tv`)
- **Store:** a follower store (`wantsControl:false`), loaded from localStorage and updated by sync.
- **Attributes:** `<html data-display="tv">`, plus `data-tv-screen` from prefs (dark, or the light projector palette).
- **The screen never scrolls.** `data-density` is `roomy` (≤ 12 rows), `cozy` (≤ 18) or `compact` (more). These set the root size to 150%, 130% or 115%.
- **Layout (landscape)**
  - **Top band:** TurnBanner `size="tv"`, plus a meta line ("Next: …"), the timer (P2), a progress line ("6 still wrapped") and the RulesStrip.
  - **Middle:** **PlayerBoard `size="tv"`**, in turn order, 2 columns (≤ 10 players) or 3. Holder name and gift name have equal weight.
    - The actor row has a 6px `--banner-gold` bar and the tag "UP NOW".
    - Frozen gifts always show a "FROZEN" text pill.
    - In steal-capable phases, gifts that aren't legal options for the current actor dim to 0.55 opacity, but their text stays at full contrast.
    - The `G` key toggles to GiftGrid `size="tv"`. Wrapped descriptions are **never** shown.
  - **Bottom:** `TvTicker`, the last 3 `narrateMove` lines, newest first, cross-fading.
- **By phase**
  - Setup: "Getting ready…", the ordered player list, and snow.
  - Done: holdings plus awards, snow, and one sparkle flourish.
- **Chrome:** `cursor:none` after 3s idle. A Fullscreen button appears on mouse move. On touch devices there is a floating "Exit TV" button. There are no other buttons.
- **Keys:** `F` toggles fullscreen, `G` switches the board view, `Esc` exits fullscreen.

### 5.7 Recap: `components/recap/*` (F)
- **Header:** "That's a wrap." in Fraunces, then the title and date. A one-time sparkle (P2, 30 particles, 1.5s). No snow.
- **HoldingsList ("Who went home with what"):** rows from `holdings`, showing Avatar, name, then emoji or icon, gift name, "stolen N×" and the frozen badge. Left-early rows say "went home early".
  - **"Who brought it?" toggle:** shown only if any gift has a non-null `bringerId`. It shows "From: {name}" tags (Fraunces italic) for **known** bringers only.
  - **"Still under the tree":** lists leftover wrapped gifts.
- **Awards** (P1): `computeAwards`.
- **Timeline** (P1): `MoveTimeline` without `onRewind`.
- **ShareActions** (P0 Copy):
  - "Copy summary" → `recapText`, then the toast "Copied. Paste it in the group chat.";
  - "Share" when `navigator.share` exists;
  - "Download game (JSON)".
- **Other actions:**
  - "Post-game trade" opens the TradeSheet (two pickers), which dispatches TRADE.
  - "Play again with this crew" calls `newGame({carryCrew:true})` and goes to setup.
  - "Back to board".

### 5.8 Copy (`narrate.ts` exact formats; `copy.ts`)

**Tone.** Warm, playful, never mocking. Use "took" or "swiped". **No emoji** in any string. "Under the tree" appears only in WrappedPile, Recap and Landing.

**`describeRules(r, first)`** returns bullets in this order:
1. The freeze rule: "Freezes after {n} steal(s)", or "Never freezes".
2. The steal-back rule:
   - if `oncePerGiftPerTurn`: "Each gift once per turn";
   - else by `stealBack`: 'turn' → "No stealing back this turn"; 'immediate' → "No instant steal-backs"; 'off' → "Steal-backs allowed".
3. If `maxStealsPerTurn` is set: "Max {n} steal(s) per turn".
4. If `maxTimesRobbed` is set: "Safe after losing {n} gift(s)", plus " until the final swap" when `finalRound !== 'off'` (protection is regular play only, §2.4).
5. The final round:
   - 'singleSwap': "Final swap for {first ?? 'player 1'}";
   - 'chain': "Final swap chain for {first ?? 'player 1'}";
   - 'off': "No final swap".
6. If `!finalRespectsFreeze && finalRound !== 'off' && stealLimit !== null`: "Frozen gifts thaw for the final swap" (the default stays implicit).

Defaults give `["Freezes after 3 steals", "Each gift once per turn", "Final swap for Maya"]`.

**`bannerCopy`:**

| Tone | overline | name | hint | meta |
|---|---|---|---|---|
| setup | "Getting ready" | title or "White Elephant" | "{n} players · {g} gifts" | "" |
| turn | "Turn {t} of {N}" | "{A}'s up" | k>0: "Open a gift or steal one of {k}"; else "Open a gift" | "Next: {B}, then {C}" / "Next: {B}" / "Last turn" |
| victim | froze: "Frozen solid. {thief} keeps {gift}."; else "{stealVerb(seq)} {thief} took {gift}." | "{A}, your move" | as turn, plus " · not {g1}[, {g2}][ +n]" listing gifts in `takenFrom[A]` that aren't legal for A | "Turn {t} of {N} · Steal {s} this turn" |
| final | "Final swap" | "{A}, final swap?" | k>0: "Swap for one of {k}, or keep {gift}."; else "Nothing's up for grabs. {A} keeps {gift}." | swaps>0: "{n} swap(s) so far" |
| done | title or "White Elephant" | "That's a wrap." | "See who went home with what" | "" |

**`narrateMove`** (past tense, no "X's up" suffix):

| Kind | Text |
|---|---|
| start | "The game began. {A} went first." |
| open | "{A} opened {gift}." |
| steal | "{A} took {gift} from {H} ({c}/{L})." — with an unlimited limit: "({c}×)". If `froze`: "{A} took {gift} from {H}. Frozen solid." |
| finalSwap | "{A} swapped {P} for {G} with {H}." plus " Frozen solid." if froze |
| finalKeep | "{A} kept {gift}." |
| endGame | "The host wrapped it up." |
| trade | "{X} and {Y} traded gifts." |
| defer | "{A} will go later." |
| lateJoin | "Welcome, {A}! {A} goes last." |
| lateGift | "Another gift joined the pile." |
| leave | with a gift: "{A} headed home with {gift}."; otherwise "{A} left the game." |
| rules | "House rules changed: {bullets of the changed keys joined ' · '}." |
| reorder | "New order. {A} goes first." |

**`narrateNext`:**
- turn: "{A}'s up: open a gift or steal."
- victim: "{A}, your move."
- final: "{A}, swap or keep?"
- done: "That's a wrap."
- setup: "".

**`describeEvent`** (used in "Undo {x}"):

| Event | Phrase |
|---|---|
| SET_TITLE | "title change" |
| ADD_PLAYER (setup) | "adding {name}" |
| RENAME_PLAYER | "rename" |
| SET_OFF_LIMITS | "off-limits change" |
| REMOVE_PLAYER (setup) | "removing {name}" |
| ADD_GIFT (setup) | "adding a gift" |
| REMOVE_GIFT | "removing a gift" |
| SET_ORDER (setup) | "order change" |
| SHUFFLE (setup) | "shuffle" |
| SET_RULES (no move) | "rule change" |
| EDIT_GIFT | "edit to {gift}" |

**`undoLabel(s, doc)`:**
- `null` if `!canUndo`;
- if `lastMove?.eventIndex === cursor−1`: `"Undo: " + narrateMove(...)` without the trailing period;
- otherwise `"Undo " + describeEvent(...)`.

**Steal verbs:** `['Snatched!','Swiped!','Pilfered!','Yoink.']`.

**Fixed strings:** "Frozen solid", "Ho-ho-hold on, that one's frozen.", "Nothing to steal yet. Open one!", "That's a wrap.", "Name it", "Later".

### 5.9 Accessibility (P0)
- **Contrast:** AA, per the §6.2 pair table.
- **State never by colour alone:**
  - frozen = seal + lock + the text "Frozen";
  - steals = notches + the text "Stolen 2× · 1 left";
  - actor = bar + the text "Up now".
- **ARIA:**
  - StealMeter: `role="img"` with `aria-label` "Stolen 2 of 3 times" (unlimited: "Stolen 4 times").
  - Disabled-with-reason controls use `aria-disabled` and `aria-describedby`, and stay focusable.
  - One polite live region, mounted once.
- **Focus:**
  - `outline:3px solid var(--focus); outline-offset:3px`.
  - `--focus` is overridden per surface: `[data-surface="dark"]` uses `--banner-gold` and `[data-surface="inverse"]` (toasts) uses `--bg`.
  - Sheets use `<dialog>`, trap focus, restore focus on close, and close on Esc through their own keydown handler.
- **Sizes:**
  - 48px touch targets.
  - `rem` everywhere: component dimensions too, not only text.
  - Body text is 17px.
  - Any text that explains state or legality is ≥ `--fs-sm`. `--fs-xs` is used only for decorative overlines.

---

## 6. Visual design

### 6.1 Direction: "Paper, Pine & Ribbon"
- One festive motif per component. Festive colour covers ≤ 15% of any screen.
- No Santa, reindeer or candy canes.
- The ribbon and bow are the signature. The wax seal means **frozen only**. The snowflake appears only in the frozen treatment and the snow canvas.
- Wrapping patterns: dots, pinstripe, check or plain. No stars.
- Fraunces `WONK 1` only at `--fs-display` sizes. Gift names and the banner name use `"SOFT" 50, "WONK" 0`.

### 6.2 Tokens: `src/styles/tokens.css` (Wave 0, verbatim)

```css
:root {
  color-scheme: light dark;
  --bg:#FBF7F0; --surface:#FFFDF8; --surface-2:#F2EBDF;
  --ink:#2B2420; --ink-muted:#6A5D54; --line:#E2D7C6; --line-strong:#CBBBA4;
  --pine:#2E5E4E; --pine-deep:#1F4237; --on-pine:#FFFDF8;
  --berry:#A3363B; --on-berry:#FFFDF8; --ribbon:#B8434A; --ribbon-shade:#8E2F35;
  --gold:#C9973F; /* decoration only (2.59:1) — never an indicator */
  --gold-ink:#7A5A1E; --copper:#9A4F22;
  --frost:#EAF1F4; --frost-ink:#3D6178; --frost-line:#6C93AA;
  --wax:#8E2A31; --wax-hi:#B5434A; --wax-ink:#FFF4E6; --wax-rim:transparent;
  --banner-ink:#FFFDF8; --banner-gold:#E6BE6E;
  --focus:#2E5E4E;
  --actor-bar:var(--pine);
  --notch-fill:var(--ink); --notch-empty:var(--ink-muted); --notch-last:var(--berry);
  --avatar-1:#DCE8E2; --avatar-2:#F2DEDC; --avatar-3:#F1E6CE; --avatar-4:#DDE8EE; --avatar-5:#E7DDE8; --avatar-6:#EDE4D6;

  --font-display:"Fraunces Variable","Fraunces",ui-serif,Georgia,serif;
  --font-ui:"Inter Variable","Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --fs-xs:.75rem; --fs-sm:.875rem; --fs-md:1.0625rem; --fs-lg:1.25rem;
  --fs-xl:clamp(1.5rem,1.2rem + 1.5vw,2rem);
  --fs-display:clamp(2rem,1.4rem + 3vw,3.5rem);
  --lh-tight:1.1; --lh-body:1.5;

  --r-sm:.5rem; --r-md:.875rem; --r-lg:1.375rem; --r-pill:999px;
  --sp-1:.25rem; --sp-2:.5rem; --sp-3:.75rem; --sp-4:1rem; --sp-5:1.5rem; --sp-6:2rem; --sp-7:3rem;
  --tap:3rem;
  --avatar:1.5rem; --seal:2.5rem; --ribbon-w:.625rem; --notch-w:.5rem; --notch-h:.875rem;

  --shadow-1:0 1px 2px rgb(43 36 32/.06),0 2px 6px rgb(43 36 32/.05);
  --shadow-2:0 2px 4px rgb(43 36 32/.06),0 8px 24px rgb(43 36 32/.08);
  --shadow-lift:0 6px 12px rgb(43 36 32/.08),0 18px 40px rgb(43 36 32/.12);
  --scrim:rgb(17 26 23/.45);

  --ease-out:cubic-bezier(.22,1,.36,1);
  --ease-spring:cubic-bezier(.34,1.56,.64,1);
  --ease-in-out:cubic-bezier(.65,0,.35,1);
  --dur-1:120ms; --dur-2:200ms; --dur-3:320ms; --dur-4:520ms;

  --grain-opacity:.05; --border-w:1px;
}
/* Dark: written twice (system + explicit). Keep the two blocks identical. */
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg:#111A17; --surface:#18241F; --surface-2:#21302A;
  --ink:#F4EEE4; --ink-muted:#B9AE9F; --line:#2C3D36; --line-strong:#3F554B;
  --pine:#86C0A9; --pine-deep:#1E4A3D; --on-pine:#111A17;
  --berry:#EE8A80; --on-berry:#111A17; --ribbon:#D46A66; --ribbon-shade:#A84A4C;
  --gold:#E6BE6E; --gold-ink:#E6BE6E; --copper:#E59A6A;
  --frost:#22394A; --frost-ink:#A6CBE0; --frost-line:#6E9BB5;
  --wax:#B5434A; --wax-hi:#D0605F; --wax-rim:#FFF4E6;
  --focus:#E6BE6E; --actor-bar:var(--banner-gold);
  --avatar-1:#2A3B34; --avatar-2:#3A2C2D; --avatar-3:#3A3426; --avatar-4:#26343B; --avatar-5:#342B36; --avatar-6:#35302A;
  --shadow-1:0 1px 2px rgb(0 0 0/.4); --shadow-2:0 4px 16px rgb(0 0 0/.45); --shadow-lift:0 12px 36px rgb(0 0 0/.55);
  --grain-opacity:.035;
} }
:root[data-theme="dark"] { /* identical copy of the block above */ }

[data-surface="dark"] { --focus: var(--banner-gold); }
[data-surface="inverse"] { --focus: var(--bg); }

:root[data-display="tv"] {
  font-size:150%; --grain-opacity:0; --border-w:2px;
  --bg:#0C1210; --surface:#141E1A; --surface-2:#1C2A24;
  --ink:#FFF8EC; --ink-muted:#E8DFD0; --line:#5A7468; --line-strong:#5A7468;
  --pine:#86C0A9; --pine-deep:#1E4A3D; --on-pine:#0C1210; --berry:#EE8A80; --on-berry:#0C1210; --ribbon:#D46A66;
  --gold:#E6BE6E; --gold-ink:#E6BE6E; --copper:#E59A6A;
  --frost:#22394A; --frost-ink:#A6CBE0; --frost-line:#6E9BB5;
  --wax:#B5434A; --wax-hi:#D0605F; --wax-rim:#FFF4E6;
  --focus:#E6BE6E; --actor-bar:var(--banner-gold);
  --avatar:2rem;
}
:root[data-display="tv"][data-density="cozy"]    { font-size:130%; }
:root[data-display="tv"][data-density="compact"] { font-size:115%; }
/* Projector: light palette, heavier ink and borders */
:root[data-display="tv"][data-tv-screen="light"] {
  --bg:#FBF7F0; --surface:#FFFDF8; --surface-2:#F2EBDF;
  --ink:#1A1512; --ink-muted:#4F443C; --line:#8C7B66; --line-strong:#6A5D54;
  --pine:#2E5E4E; --pine-deep:#1F4237; --on-pine:#FFFDF8; --berry:#A3363B; --on-berry:#FFFDF8; --ribbon:#B8434A;
  --gold-ink:#7A5A1E; --copper:#9A4F22;
  --frost:#EAF1F4; --frost-ink:#3D6178; --frost-line:#6C93AA;
  --wax:#8E2A31; --wax-hi:#B5434A; --wax-rim:transparent;
  --focus:#2E5E4E; --actor-bar:var(--pine);
}
```

**Verified contrast pairs.** Components must use only these pairings for meaning-bearing foreground on background:

| Pair | Light | Dark | TV |
|---|---|---|---|
| ink / surface | 15.0 | — | — |
| ink-muted / surface | 6.25 | 7.34 | 12.9 |
| ink-muted / frost | 5.56 | 5.49 | — |
| frost-ink / frost | 5.78 | 6.99 | 6.99 |
| frost-line / surface (frozen border) | 3.23 | 5.35 | 5.7 |
| banner-ink / pine-deep | 10.9 | 9.83 | 9.83 |
| banner-gold / pine-deep (focus, timer expiry, overline) | 6.32 | 5.69 | 5.69 |
| pine / surface (actor bar, legal ring) | 7.31 | 7.72 | — |
| banner-gold / surface (dark actor bar) | — | 9.12 | — |
| berry / surface | 6.56 | — | — |
| on-berry / berry (SWIPED pill) | 6.56 | 7.25 | — |
| wax-rim / frost (dark seal edge) | — | 11.0 | 11.0 |
| bg / ink (toast) | 14.3 | — | — |
| line-strong / surface (TV card border) | — | — | 3.36 |

`--gold` is **never** an indicator. `--line` and `--line-strong` in light mode are decorative only.

**Typography**
- Self-hosted fonts:
  - `@fontsource-variable/fraunces/full.css`, which provides the SOFT, WONK and opsz axes;
  - `@fontsource-variable/fraunces/full-italic.css` (Wave 0 verifies the exact filenames in the installed package; if `full*` is missing, use `index.css` and `wght-italic.css` and drop the SOFT/WONK settings);
  - `@fontsource-variable/inter`.
- No Google CDN.
- Counters use `font-feature-settings:"tnum" 1`.

**Textures**
- **Paper grain:** a static `background-image` on `body` (an SVG feTurbulence data-URI, 160px tile), not fixed, with no blend mode. It is off on TV (`--grain-opacity:0`).
- **Wrapped gift:** `--surface-2` with the pattern from `hashString(giftId) % 4` (dots / pinstripe / check / plain) at ≤ 8% opacity. Two ribbon bands with an SVG bow (hidden under 7.5rem width). Text sits on a solid label plate.
- **Opened gift:** `--surface` with a 3px ribbon top edge.
- **Frozen gift:**
  - background `--frost`, border `max(1.5px, var(--border-w))` in `--frost-line`, plus the text pill "Frozen" (on TV, "FROZEN") in `--frost-ink`;
  - a **WaxSeal** of size `--seal`: a 12-bump path, radial gradient `--wax-hi` → `--wax`, a 1.5px `--wax-rim` stroke, an embossed lock in `--wax-ink`, rotated −8° at the top-right corner.
- **StealMeter:** notches of `--notch-w` × `--notch-h` (rem), at most 5 drawn; above that, "×N" text.
  - Filled notches are `--notch-fill`, and the last notch before freezing is `--notch-last`.
  - Empty notches are a 1.5px outline in `--notch-empty`.
  - Caption: "Stolen 2× · 1 left"; when unlimited, "Stolen N×".
- **Avatar:** `--avatar` circle in `--avatar-{hash%6+1}` with initials.
- **Gift tag:** kraft `--surface-2`, a notched corner, and "From: Name" in Fraunces italic.
- **Snowfall:**
  - a single canvas with `aria-hidden` and pointer-events none;
  - 24 flakes on phone, 40 on desktop;
  - paused when the page is hidden;
  - off under reduced motion, saveData or the snow pref;
  - feature-detects `getContext`;
  - shown only on routes per §0.
- **Hover lift:** only inside `@media (hover:hover)`, done with pseudo-element opacity.

**Icons** (`components/common/Icon.tsx`)
- Inline SVG, 24×24 viewBox, stroke 1.75, round caps and joins, `currentColor`.
- Decorative icons are `aria-hidden`. Meaningful icons get `role="img"` and a `<title>`.
- `IconName` is declared in `contracts.ts`.
- Drawing guide: gift = box, lid and two bow loops; steal = two opposed curved arrows; snowflake = three crossing lines with V tips; shield = rounded shield.

### 6.3 Motion
- Transitions are soft: 200–320ms with `--ease-out`. `--ease-spring` is used only for the seal and the notch pop. Only `transform` and `opacity` are animated. State renders first and animation is layered on top.

| Interaction | Motion |
|---|---|
| Press | scale .98, 120ms |
| Unwrap | ≤ 600ms |
| Steal | FLIP 520ms |
| Freeze | seal 320ms spring + frost 520ms |
| Banner overline | slide 12px + fade, 320ms |
| Game end | sparkle 1.5s |

- **Reduced motion** (from the OS **or** `prefs.motion`, via `[data-motion="reduce"]`):
  - every transition becomes an opacity fade of ≤ 120ms;
  - FLIP becomes `.flash-ring`: one 3px `--focus` outline that fades in, holds and fades out over 600ms, **with no repeat**;
  - snow and sparkle are off.
- `motion.css` keyframes: `stamp`, `frostIn`, `popNotch`, `riseIn`, `ribbonOff`, `flashRing`, `bannerSlide`.

### 6.4 Layout
- `100dvh`, and `env(safe-area-inset-*)` on the banner and ActionBar.
- Breakpoints: 600px (3-column grid), 900px (split view, sheets become centered dialogs with `max-width:32.5rem`), 1280px (history open).
- Toasts sit bottom-center above the ActionBar with `data-surface="inverse"`. Undo toasts last 6s; others last 4s.

---

## 7. Project structure, ownership and plan

### 7.1 Files

```
whiteElephant/
  SPEC.md  README.md  package.json  vite.config.ts  tsconfig*.json  index.html  .oxlintrc.json
  public/  favicon.svg  icon-192.png  icon-512.png (bow on pine; PWA P2)
  src/
    main.tsx                       # fonts, styles, <App/>  (Wave 0 rewrite; delete App.css, index.css, assets/)
    test/  setup.ts  memoryStorage.ts  renderWithStore.tsx  fixtures.ts
    app/   App.tsx  Header.tsx  routes.ts                                   (Lead, W3)
    engine/ types.ts errors.ts (W0 verbatim)  rules.ts (W0 data, A finishes) rng.ts guards.ts reducer.ts
            replay.ts doc.ts selectors.ts narrate.ts stats.ts index.ts
            __tests__/ rules rng guards reducer.setup reducer.play reducer.final edgecases selectors
                       doc narrate stats fuzz (.test.ts) + invariants.ts helpers.ts          (A)
    store/ gameStore.ts persistence.ts prefs.ts sync.ts lock.ts  __tests__/            (B)
    hooks/ useHashRoute useWakeLock useMotionOK useHotkeys useFlip useAnnounce (.ts)   (B)
    lib/   emoji share sound haptics hash season copy ids (.ts) __tests__/             (B)
    styles/ tokens.css (W0 verbatim)  base.css motion.css utilities.css               (C)
    components/
      contracts.ts                                                                    (Lead, W0)
      common/  Button IconButton Icon Sheet Toast(ToastHost+useToast) LiveRegion Disclosure
               Segmented Stepper Toggle Menu ConfirmDialog Avatar WaxSeal StealMeter FrozenBadge
               Snowfall Sparkle GiftCard GiftChip WrappedPile EmptyState (.tsx + .module.css)
               __tests__/common.test.tsx                                              (C)
      game/    TurnBanner RulesStrip PlayerBoard GiftGrid MoveTimeline                (E)
               HouseRulesPanel                                                        (D)
      landing/ setup/ reveal/  (+ __tests__/setup.test.tsx)                           (D)
      play/    PlayScreen ActionBar NamePrompt StealSheet WrappedPicker GiftDetailSheet
               HistoryDrawer SettingsSheet JoinSheet DecisionTimer StealFx (+ __tests__/play.test.tsx)  (E)
      tv/      TvScreen TvTicker (+ __tests__/tv.test.tsx)                            (F)
      recap/   RecapScreen HoldingsList Awards ShareActions TradeSheet (+ __tests__/recap.test.tsx) (F)
```
- Component CSS is colocated CSS Modules that use tokens only. Global CSS lives only in `src/styles/`.
- Files are disjoint per owner. Never edit another owner's file; ask the lead.

### 7.2 Shared contracts: `src/components/contracts.ts` (Wave 0)

Wave 0 also creates **stub files** for every `game/*` component. Each stub has the exact props and returns `null`, so D, E and F compile against each other.

```ts
export type IconName = 'gift'|'gift-open'|'steal'|'snowflake'|'lock'|'user'|'users'|'shuffle'|'undo'|'redo'
  |'sparkle'|'eye'|'eye-off'|'tv'|'sun'|'moon'|'monitor'|'plus'|'trash'|'arrow-up'|'arrow-down'|'history'
  |'check'|'x'|'chevron'|'more'|'clock'|'ember'|'bow'|'search'|'pencil'|'shield'|'door'|'expand'|'settings';
export type Size = 'md' | 'tv';

// common (C)
ButtonProps   = { variant: 'primary'|'secondary'|'steal'|'ghost'|'danger'; size?: 'md'|'lg'; icon?: IconName } & ButtonHTMLAttributes<HTMLButtonElement>
IconButtonProps = { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>
IconProps     = { name: IconName; title?: string; size?: number }
SheetProps    = { open: boolean; onClose: () => void; title: string; side?: 'bottom'|'right'; children: ReactNode }
useToast(): { show(o: { message: string; action?: { label: string; onClick: () => void }; durationMs?: number }): void }
DisclosureProps = { summary: ReactNode; defaultOpen?: boolean; children: ReactNode }
SegmentedProps<T extends string> = { label: string; options: { value: T; label: string; disabled?: boolean }[]; value: T; onChange(v: T): void; disabled?: boolean }
StepperProps  = { label: string; value: number | null; min: number; max: number; unlimitedLabel?: string; onChange(v: number | null): void; disabled?: boolean }
ToggleProps   = { label: string; checked: boolean; onChange(v: boolean): void; description?: string; disabled?: boolean }
MenuProps     = { label: string; icon?: IconName; items: { label: string; onSelect: () => void; disabled?: boolean; danger?: boolean; checked?: boolean }[] }
ConfirmDialogProps = { open: boolean; title: string; body?: ReactNode; confirmLabel: string; danger?: boolean; onConfirm(): void; onCancel(): void; extra?: ReactNode }
AvatarProps   = { name: string; size?: Size }
WaxSealProps  = { stamp?: boolean }
StealMeterProps = { count: number; limit: number | null; frozen: boolean; compact?: boolean }
SnowfallProps = { enabled: boolean }
SparkleProps  = { play: boolean }
GiftCardProps = { gift: Gift; holderName?: string; limit: number | null; frozen: boolean; hot?: boolean; size?: Size;
                  dimmed?: boolean; caption?: string; badge?: string; onClick?: () => void }   // <button> iff onClick; data-flip-id
GiftChipProps = { gift: Gift; limit: number | null; frozen: boolean; compact?: boolean; badge?: string; onClick?: () => void }
WrappedPileProps = { count: number; gifts?: Gift[]; showDescriptions: boolean; onPick?: (id: GiftId) => void; selectedId?: GiftId }
EmptyStateProps = { title: string; children?: ReactNode }

// game (D/E)
TurnBannerProps   = { copy: BannerCopy; size?: Size; right?: ReactNode; animateKey?: number | null }
RulesStripProps   = { rules: Rules; firstPlayerName?: string; size?: Size }
PlayerBoardProps  = { state: GameState; size?: Size; onGiftClick?: (id: GiftId) => void; dimIneligible?: boolean }
GiftGridProps     = { state: GameState; size?: Size; showWrappedDescriptions: boolean; onGiftClick?: (id: GiftId) => void; dimIneligible?: boolean }
MoveTimelineProps = { state: GameState; onRewind?: (eventIndex: number) => void }
HouseRulesPanelProps = { rules: Rules; phase: Phase; firstPlayerName?: string; onChange: (partial: Partial<Rules>) => void }
SettingsSheetProps   = { open: boolean; onClose: () => void }
```

### 7.3 Priorities and the cut line

| Tier | Contents | Rule |
|---|---|---|
| **P0** | The whole engine with the fuzz test (every event, including leave, late join or gift, and off-limits); store, persistence, archive writes, expectRev; prefs (theme, motion); setup (paste, shuffle, NumberDraw, HouseRulesPanel, StartBar); Play (banner, PlayerBoard, GiftGrid, Open, NamePrompt, StealSheet, final, Undo, overflow actions, SettingsSheet core and backup); Recap (holdings, Copy summary); app routing; tokens and base styles; a11y and reduced motion | Must be green before Wave 3 ends |
| **P1** | TV window, sync and lock, Presenter, projector palette; History and Rewind; Awards; the Past games list; Reveal; StealFx (FLIP, seal stamp); GiftDetailSheet steal button; TradeSheet; hotkeys beyond Undo | Build after P0 in each track |
| **P2** | Snow, sparkle, sound, haptics, decision timer, emoji suggestions, PWA, seasonal greeting, header theme menu (Settings has theme as P0) | **Cut first if anything slips; never trade P0 polish for P2** |

### 7.4 Waves

| Wave | Owner | Work | Done when |
|---|---|---|---|
| **0** (lead, serial) | Lead | Install deps. Tsconfig: add `strict`, `noUncheckedIndexedAccess`. Scripts: add `typecheck: "tsc -b"`. Delete template App, CSS and assets. Write `index.html` (title "White Elephant", theme-color), `main.tsx`, `types.ts`, `errors.ts`, `tokens.css` verbatim, `rules.ts` data constants, stubs that throw `TODO` for every other engine and store **function** (no module-scope calls), `contracts.ts`, null-returning `game/*` stubs, and `test/setup.ts` stubs (§8.4). Verify the font filenames. | `npm run typecheck` and `npm test` pass |
| **1** (parallel) | **A** Engine | `src/engine/*` except types and errors | All engine tests and the fuzz test green |
| 1 | **B** Platform | `store/*`, `hooks/*`, `lib/*` | lib tests green; store tests green once A lands (B reruns at the end) |
| 1 | **C** Design system | `styles/{base,motion,utilities}.css`, `components/common/*` | `common.test.tsx` green |
| **2** (parallel, real engine and store) | **D** Setup | `landing/*`, `setup/*`, `reveal/*`, `game/HouseRulesPanel` | `setup.test.tsx` green |
| 2 | **E** Play | `play/*`, `game/{TurnBanner,RulesStrip,PlayerBoard,GiftGrid,MoveTimeline}` | `play.test.tsx` green |
| 2 | **F** TV + Recap | `tv/*`, `recap/*` | tv and recap tests green |
| **3** (lead, serial) | Lead | `app/*`, PWA (P2), README, integration, `app.test.tsx` | §10 checklist |

**Dependencies.**
- Runtime: `react`, `react-dom`, `@fontsource-variable/fraunces`, `@fontsource-variable/inter`.
- Dev: what is already installed, plus `vite-plugin-pwa` (P2, optional).
- Nothing else without a lead decision.

**Scripts:** `dev`, `build` (`tsc -b && vite build`), `preview`, `test` (`vitest run`), `test:watch`, `typecheck` (`tsc -b`), `lint` (`oxlint`).

---

## 8. Test plan

### 8.1 Helpers: `src/engine/__tests__/helpers.ts`
- `play(events: GameEvent[], start?: GameState): GameState` stamps `at=i`, applies each event and calls `assertInvariants` after each one.
- `setupGame(names: string[], rules?: Partial<Rules>): GameEvent[]`.
- `expectEngineError(fn | Result, code)`.
- `fixtures.ts` (in `src/test`) holds event lists for the UI tests: `setup4`, `turnStart`, `midChainFrozen`, `finalRound`, `doneWithExtras`.

### 8.2 Engine unit tests (node environment)

**rng.** Deterministic per seed; the result is a permutation; different seeds differ; outputs lie in [0, 1).

**rules**
- defaults match §2.2;
- every preset is detected;
- changing price or theme keeps the preset;
- a modified game key gives `custom`;
- `validateRules` rejects 0, 21, 2.5, bad enums and unknown keys;
- `describeRules` gives the default bullets and "Never freezes";
- `canChainForever` truth table.

**guards.** `isGameEvent` rejects `{type:'ADD_PLAYER', name: 5}`, unknown types and a missing `at`. `normalizeName` truncates at 40.

**reducer.setup**
- sequential ids;
- `bringsGift:false` creates no gift;
- a wrapping description sets `bringerId`; without one it stays null;
- duplicate names (including against leftEarly players) and empty names are rejected;
- a setup-removed name can be re-added;
- REMOVE with and without `removeGift`;
- ADD_GIFT and REMOVE_GIFT;
- SHUFFLE is deterministic;
- SET_ORDER of a non-permutation gives INVALID_ORDER;
- START rejects 1 player; rejects gifts < players (`missingGifts`); accepts gifts > players.

**reducer.play**
- open advances the turn;
- a steal makes the victim the actor, with role `victim`;
- a 3-step chain ends in an open;
- the turn resets;
- **Invariant 5 after a 2-steal chain** (regression);
- freeze at the limit: `froze` is true, the reason is `frozen`, and the chain continues;
- limits 1, 2 and null;
- **stealBack**, with `oncePerGiftPerTurn:false`, 4 players and one gift each:
  1. T steals G from B;
  2. B steals H from C;
  3. C steals G from T;
  4. T steals H from B;
  5. now B is the actor: G has reason `stealBack` under 'turn' and is legal under 'immediate'.

  'off' allows it;
- **oncePerGiftPerTurn**: blocked this turn, allowed next turn;
- `maxStealsPerTurn=1` gives `turn-cap` (OPEN still legal);
- `maxTimesRobbed=1` gives `holderProtected`;
- `offLimits` gives reason `offLimits`;
- all frozen gives `all-blocked`, and OPEN works;
- an illegal STEAL gives ILLEGAL_STEAL with reasons;
- a STEAL of a wrapped gift is rejected;
- an OPEN of an opened gift is rejected;
- `openIndex` is sequential;
- **actorRole under Chaos when the turn owner is robbed back** is `'victim'`;
- the own-gift flag appears only with a known `bringerId`;
- `openChoices.defaultGiftId` avoids known own gifts, and `showPicker` is false without wrapping descriptions.

**reducer.final**
- entry with actor `order[0]`; 'off' goes to done;
- singleSwap: holders are swapped and **both `holders` arrays pushed**, G's stealCount goes up and P's doesn't, and the phase becomes done;
- FINAL_KEEP and END_GAME;
- frozen gifts are excluded by default and included with `finalRespectsFreeze:false`;
- the actor can give away a frozen gift, and it stays frozen;
- chain: the displaced player acts, `alreadySwapped` applies, the chain ends on keep, and there are ≤ N swaps;
- a gift frozen by a final swap has reasons `[frozen, alreadySwapped]`;
- no legal targets: FINAL_KEEP still works;
- changing finalRound in final is rejected, while `finalRespectsFreeze` can change;
- defer at index 0 gives the final turn to the new `order[0]`.

**edgecases**
- late join with a gift; a giftless join rejected when `wrapped < stillToOpen+1` and accepted after ADD_GIFT;
- join in final rejected;
- remove an unplayed player;
- remove the current actor with 0 steals advances; removing the last player enters final;
- **leave with a gift**: `wentHome`, the turn index adjusted, not a candidate, invariants hold;
- leave mid-chain rejected;
- leave leaving fewer than 2 rejected;
- leave in final (non-actor);
- DEFER: works, rejected mid-chain, rejected for the last player;
- SET_ORDER in play: allowed before the first open, rejected after;
- SET_RULES mid-game freezes or unfreezes and logs a `rules` move;
- TRADE: rejected in playing and final, works in done, leaves stealCount unchanged, rejected for wrapped or wentHome gifts;
- EDIT_GIFT: label on a wrapped gift rejected, truncated at 60, a no-op rejected;
- gifts > players: `leftoverGifts` equals the extras.

**selectors.** `holdings` (statuses, including `turnOwner` and `left`), `progress`, `hottestGiftId` (limit 2 gives threshold 1, limit 1 gives null, ties), `upNext`, `turnLabel`, `giftJourney`, `canStart`, `canRemovePlayer` modes, `canDefer`, `canAddPlayer`, `unnamedGifts`.

**doc**
- APPLY appends and bumps rev;
- APPLY after UNDO truncates and reports `clearedRedo`;
- **UNDO, REDO and REWIND each bump rev**;
- bounds give errors;
- REWIND is clamped;
- `canUndo` is false right after START_GAME, while REWIND can cross it;
- RESET with carry replays to setup with the same names;
- undo across a freeze restores the state exactly;
- APPLY with a supplied `current` equals APPLY without it.

**narrate**
- a snapshot for every move kind and every `bannerCopy` tone, including the victim "not {gift}" hint and the frozen overline;
- `reasonText` for every reason;
- `describeEvent` for every non-move event;
- `undoLabel` after EDIT_GIFT is "Undo edit to …";
- no `\p{Extended_Pictographic}` in any output (fixture labels without emoji).

**stats.** Each award's winner, ties (max 3), thresholds, the Steadfast 1–3 rule, max 4 awards, empty awards omitted, and `recapText` exact for a fixture (left-early and leftover lines included).

**fuzz**
- 200 seeded games across 5 presets plus random game-rule mixes, 2–20 players, and a random `bringsGift` mix with extras so that gifts ≥ players.
- Each step picks uniformly among legal actions: OPEN (random wrapped gift), legal STEALs or SWAPs, FINAL_KEEP, DEFER (≤ 1 per player), late join (≤ 3 per game), ADD_GIFT (≤ 2), leave (≤ 2, only when steals===0), TRADE in done (≤ 5), and occasionally SET_RULES.
- Assert invariants after every event. The game reaches done within 2,000 events. Invariant 10 holds.
- At the end, `replay(events)` deep-equals the incremental state.
- At 3 random points: UNDO×k then REDO×k is the identity.
- Per-test timeout: 30s.

### 8.3 Store and lib tests (B)
- **persistence:**
  - round trip;
  - corrupt JSON gives `corrupt` and a backup key (max 3 kept);
  - `schemaVersion:99` gives `tooNew` and a backup;
  - an injected migration 0→1 is applied;
  - an invalid event gives `truncated` with the cursor clamped;
  - an invalid redo tail is truncated too;
  - quota: an archive entry is dropped and the save retried, then `storageWarning`;
  - `parseBackup` rejects bad shapes.
- **gameStore:**
  - dispatch persists and posts;
  - an invalid dispatch is a no-op that returns the error;
  - **the same `expectRev` dispatched twice applies once**;
  - `getSnapshot` identity is stable between changes and changes on change;
  - undo, redo and rewind set `change.kind` and `forward`;
  - `newGame({carryCrew})` saves lastCrew and archives a started game;
  - export/import round trip; import archives the current game;
  - restoreArchive;
  - a follower dispatch returns NOT_CONTROLLER.
- **sync and lock** (memory hubs):
  - the second store becomes a follower;
  - a follower adopts controller docs;
  - a `hello` gets a reply;
  - a follower never posts a doc;
  - `takeControl` flips the roles;
  - the follower is promoted when the controller is disposed;
  - **no lock: a new game in A survives a stale broadcast from B** (createdAt rule);
  - an undo propagates (rev bump).
- **lib:** `suggestEmoji('cozy socks')[0] === '🧦'`, unknown labels return the curated list, `greeting` for Dec 24, 25 and 11, `hashString` is stable.

### 8.4 Component tests (jsdom)

**`src/test/setup.ts`** must provide, each guarded by `typeof window !== 'undefined'`:
- `@testing-library/jest-dom/vitest`;
- `matchMedia`;
- `HTMLDialogElement.prototype.showModal` and `close` (toggling `open`);
- `Element.prototype.animate`, returning `{finished: Promise.resolve(), cancel(){}}`;
- `HTMLCanvasElement.prototype.getContext`, returning `null`;
- `navigator.clipboard.writeText` as a mock;
- `navigator.wakeLock`;
- `localStorage.clear()` before each test.

`renderWithStore(ui, {events?})` builds a `createGameStore({storage: memoryStorage(), channel: null, lock: null})` inside `StoreProvider`, `ToastHost` and `LiveRegion`.

- **common:**
  - StealMeter aria-label;
  - a frozen GiftCard shows the "Frozen" text;
  - Sheet traps focus and closes on Esc;
  - the Stepper unlimited toggle;
  - Menu keyboard navigation.
- **setup:**
  - paste "Ann, Ben\nCal" gives 3 rows and "3 players · 3 gifts";
  - a duplicate shows the warning;
  - toggling a gift off gives "3 players · 2 gifts" and Let's go is `aria-disabled` with the reason;
  - Start is disabled with 1 player;
  - Shuffle with a mocked seed;
  - **NumberDraw: tapping C, A, B gives the order C, A, B**;
  - choosing Speed sets the stepper to 2;
  - the stealBack control is disabled while once-per-turn is on;
  - Start routes to play.
- **play:**
  - the banner shows "Ann's up" and "Next: Ben…";
  - **one tap on "Open a gift" opens immediately**: Ben's up, and the NamePrompt shows "What did Ann open?";
  - typing "Socks" and pressing Enter shows "Socks" on the board;
  - "Later" leaves "Mystery gift #1";
  - **a double click on Open opens only once**;
  - the StealSheet lists legal gifts first, the filter narrows the list, tapping steals, and the victim banner is "Ann, your move" with the hint containing "not Socks";
  - **after a STEAL the banner still contains the actor's name**;
  - Steal is `aria-disabled` with the reason when nothing is opened;
  - Undo restores the banner, and **undoing a steal shows no steal overlay or toast**;
  - Cmd+Z undoes;
  - final: Keep and Swap, and a swap ends the game;
  - the LiveRegion gets one message per move;
  - leaving with a gift shows "Went home with".
- **tv:**
  - no buttons other than Fullscreen and Exit;
  - wrapped descriptions are absent;
  - the ticker shows the last move;
  - the view updates when the store adopts a new doc;
  - the actor row has "UP NOW".
- **recap:**
  - holdings rows;
  - awards render and empty ones are omitted;
  - Copy summary calls `clipboard.writeText` with `recapText`;
  - "Who brought it?" is hidden with no known bringers and shows "From:" with one.
- **app** (lead):
  - setup at `#/play` redirects to `#/setup` **without growing `history.length`**;
  - a reload with a saved game resumes on play;
  - a done game routes to recap.

### 8.5 Manual script (lead, before handoff)
1. Paste 10 names and start in under 60s, one-handed.
2. Open 3 gifts without naming any, then name them afterwards from the prompt.
3. Run a 3-steal chain. The second victim's banner says "not {gift}".
4. Freeze a gift, then tap it in the StealSheet: "Ho-ho-hold on…".
5. Mis-tap a steal and recover with one tap. Double-tap Open: only one opens.
6. Reload mid-chain: the state is identical.
7. Leave the phone idle for 5 minutes: the screen doesn't sleep.
8. TV window on a laptop: it stays in sync, 20 players fit at 1920×1080 with no scroll, and it is readable at 3m.
9. Presenter mode on a mirrored laptop.
10. Someone leaves with a gift; a late arrival comes without one.
11. Final swap, then copy the recap.
12. VoiceOver pass.
13. Reduced motion: nothing moves.
14. Run a deuteranopia simulator over Play and TV.
15. Dark mode and the projector palette.

---

## 9. Out of scope (v1)
- Backend, accounts, cloud or cross-device sync, guest phones, remote play.
- Photos and the camera.
- Dice or left-right games, and spinners.
- The "reserve last wrapped gift" variant, and steal-back across turns.
- A blocking own-gift rule (it deadlocks).
- Mid-game trades.
- Swapping a gift for a leftover wrapped gift after the game (instead, the recap lists "Still under the tree").
- Late arrivals during the final round or after the game (the UI hides "Someone just arrived" in those phases).
- Random placement for late joins; reordering after the first open (use Skip for now).
- Secret Santa features.
- PNG share cards, animated replay, i18n.
- Drag-and-drop, custom avatars.
- Analytics and any runtime network request.
- Penalties when the timer runs out.
- Playwright / E2E automation.

## 10. Definition of done (lead verifies)
- `npm run typecheck`, `npm test`, `npm run build` and `npm run lint` all pass with zero errors.
- Grep checks:
  - no `Math.random`, `Date`, `crypto`, `window`, `document` or `navigator` in `src/engine/*.ts`;
  - no hex colours in `src/components/**/*.css` (the WaxSeal SVG is the only exception);
  - no `randomUUID`;
  - no emoji in copy outside `lib/emoji.ts`.
- Every component with a dark surface sets `data-surface="dark"` (focus check).
- A fresh game uses the §2.2 defaults, and the RulesStrip is visible on Play and TV.
- Every Play action takes ≤ 2 taps (Open takes 1). The only confirms are Rewind, New game, Import/Restore, and Remove/Leave during play.
- The app works offline from `npm run preview` (and as a PWA, if shipped).
- The README covers:
  - run and test;
  - LAN testing needs `localhost` or https (Wake Lock, clipboard and share need a secure context);
  - the TV window works on the same computer only.

---

## Appendix A: Critique decisions

Legend: **Accepted**, **Modified** (accepted with a different mechanism), **Rejected**.

### Blockers

| # | Source | Critique | Decision |
|---|---|---|---|
| B1 | host | Leaving early has no workable path ("use Trade" can't work) | **Accepted.** REMOVE_PLAYER on a holder means the gift goes home (`wentHome`), and the player becomes `leftEarly`. Not allowed mid-chain or below 2 players. In final it is allowed for non-actors. Invariants 2 and 5 updated. Covered by tests and fuzz. (E8, E9) |
| B2 | host | Gifts are pinned to bringers, so attribution is made up | **Accepted.** `bringerId` is null unless known (a wrapping description, or set via NamePrompt or GiftDetail). `addedWithId` is bookkeeping only. The picker shows only when wrapping descriptions exist. Mystery gifts are numbered by `openIndex`. |
| B3 | rules + eng | Invariant 5 is false mid-chain | **Accepted.** Rewritten as the set formulation, plus wrapped ≥ stillToOpen and the role clause, with a regression test. |
| B4 | rules | UNDO/REDO/REWIND don't bump rev | **Accepted.** Every doc action bumps rev (RESET starts a new doc at rev 0, ordered by createdAt). Tested. |
| B5 | eng | The eager singleton stub crashes on import | **Accepted.** `getGameStore()` is lazy. Rules constants are real in Wave 0. Stubs are functions only. |
| B6 | design | The focus ring is invisible on the banner and toasts | **Accepted.** `--focus` is overridden on `data-surface="dark"` and `"inverse"`. Added to the §10 check. |
| B7 | design | The StealFx overlay hides who acts next | **Accepted.** Drama goes in the banner overline. The name line is never covered. Covered by a test. |

### Majors

| # | Source | Critique | Decision |
|---|---|---|---|
| M1 | host | Gift count is fixed to the player count | **Accepted.** `bringsGift` per player (with a row toggle); ADD_GIFT and REMOVE_GIFT in setup and play; giftless late join only when the wrapped count allows. |
| M2 | host | Laptop-on-HDMI can't control the game | **Accepted.** Presenter mode (TV styling with controls, auto-hiding bar). Copy explains the same-computer limit and mirroring. |
| M3 | host | Arrow entry for drawn numbers is too slow | **Accepted.** NumberDraw tap-in-sequence ("Who has #k?") with Undo last and Fill randomly, then one SET_ORDER. Covered by a test. |
| M4 | host | Naming on OPEN blocks the game | **Accepted.** OPEN takes one tap. A non-modal NamePrompt, "Name it" badges and an `unnamedGifts` selector. |
| M5 | host | No kid protection | **Modified.** Per-player `offLimits` via SET_OFF_LIMITS (reason `offLimits`, applies in regular and final). Mis-taps are covered by explicit undo labels. "Kids only steal from kids" is rejected (out of scope). |
| M6 | host | Double taps play a move for the next player | **Modified.** `expectRev` is checked in the **store** (STALE, silent), not carried in engine events. Covered by a test. |
| M7 | host | Steal mode doesn't scale | **Accepted.** StealSheet: legal first, "Gift · holder", a filter, illegal gifts below a divider with reasons. The TV dims gifts that aren't legal options. |
| M8 | host + eng | Scope has no cut line | **Accepted.** P0/P1/P2 table (§7.3) and a cut rule. Random late-join placement and reordering after moves are cut. |
| M9 | rules + eng | TRADE mid-game breaks termination | **Accepted.** TRADE only in `done`. |
| M10 | rules | E7 can't handle a leaver with a gift | **Accepted.** See B1. If the leaver was `order[0]`, the final round goes to whoever is `order[0]` when it begins. |
| M11 | rules | actorRole is wrong when the turn owner is robbed back | **Accepted.** `victim` iff `steals > 0`. Chaos test. |
| M12 | rules + eng | Bringer attribution is made up | **Modified.** See B2: nullable `bringerId` instead of a `bringerKnown` flag. No `OPEN {broughtBy}` attribution swap (too clever); the NamePrompt "Who brought it?" chips use EDIT_GIFT. |
| M13 | rules | NOT_ENOUGH_GIFTS can never happen | **Accepted.** Via `bringsGift:false` and REMOVE_GIFT. |
| M14 | rules | StealFx fires on undo and sync | **Accepted.** `snapshot.change.forward`. Covered by a test. |
| M15 | rules + eng | Undo target is ambiguous / undoLabel undefined for non-move events | **Accepted.** `describeEvent` and `undoLabel`. Toast undo acts only if the cursor matches. Editing events stay undoable (honest event sourcing) but are always labelled. |
| M16 | rules | finalRound change during final is undefined | **Accepted.** Rejected with INVALID_RULES. |
| M17 | rules + eng | Sync last-writer-wins can bring back an abandoned game, and same-rev forks | **Modified.** Single writer through a Web Lock (followers adopt only from the controller), plus the createdAt rule as a fallback when locks are unsupported. Storage-event fallback and the `readOnly` mode are removed. |
| M18 | eng | `useGameState` selectors break `useSyncExternalStore` | **Accepted.** Removed. Snapshot identity is stable. Components use `useMemo`. |
| M19 | eng | UI tracks can't test without the engine | **Modified.** Re-waved: the engine, platform and design system come first (Wave 1), then UI tracks run against the real engine (Wave 2). Fixtures are event lists, not hand-written state. |
| M20 | eng | Cross-track components have no contracts | **Accepted.** `contracts.ts` plus null stubs for `game/*` in Wave 0. Ownership is assigned. `IconName` and StoreContext are defined. |
| M21 | eng | Steal-mode mechanics are undefined in the By-player view | **Modified.** Steal mode is the StealSheet for every view, so GiftChip and GiftCard have no pick mode. |
| M22 | eng | Hotkey and UI-state ownership is unclear | **Accepted.** PlayScreen owns O/S/N/H/P/Esc and its sheet state. App owns Undo/Redo/T/?. |
| M23 | eng | Text inputs flood the log | **Accepted (contract).** Commit on blur or Enter. The engine rejects no-op edits. The coalescing backstop is rejected (it adds doc complexity). |
| M24 | eng | Fuzz is too slow | **Accepted.** `docReducer` takes an optional `current` state, the store caches state, moves are structurally shared, and the fuzz runs 200 games with a 2,000-event cap and a 30s timeout. |
| M25 | eng | Untrusted JSON crashes replay | **Accepted.** `isGameEvent`, INVALID_EVENT, replay catches throws, `parseBackup`. |
| M26 | eng | The readOnly store doesn't fit | **Accepted.** Removed. The TV is a follower and renders no controls. |
| M27 | eng | jsdom stubs are missing | **Accepted.** §8.4 setup list. Tests pass `channel: null`. Sheets handle Esc themselves. |
| M28 | design | Frozen nearly disappears in dark and TV | **Accepted.** New frost and seal tokens (verified in §6.2), a rim, and an always-visible "FROZEN" pill. |
| M29 | design | The StealMeter heat ramp carries no information | **Accepted.** Ink-filled notches, berry for the last notch before freezing, outlined empty notches, rem sizing. |
| M30 | design | TV mode scales only text | **Accepted.** rem dimensions, no scrolling, density steps, a manual 20-player check. |
| M31 | design | The TV is organized by gift | **Accepted.** Player-major PlayerBoard on TV with an UP NOW bar. G toggles the view. |
| M32 | design | Gold actor border and berry-on-pine fail | **Accepted.** `--actor-bar` (pine or banner-gold), "Up now" and "Turn n" text tags. The victim state is carried by the overline text. Deuteranopia check added to the manual script. |
| M33 | design | The actor can be off-screen on phones | **Accepted.** Auto-scroll with a 3s grace period. RulesStrip collapsed into a chip. |
| M34 | design | The victim banner doesn't name the blocked gift | **Accepted.** "· not {gift}" hint plus the count. The row tag is "Picking now" → shown as the `actor` "Up now" tag. No second person. |
| M35 | design | State text is too small | **Accepted.** ≥ `--fs-sm` for state and legality text, captions at full opacity. |
| M36 | design | The disabled Steal reason is invisible to assistive tech | **Accepted.** `aria-disabled` plus `aria-describedby`; a tap announces the reason. |
| M37 | design | The timer's colour fails on the banner | **Accepted.** `--banner-ink` and `--banner-gold`. Contrast pair table added. |
| M38 | design | Dashed outlines carry two meanings | **Accepted (mostly moot).** No board picking. Legal rows get a solid "Steal" pill. Dashed is only for waiting or empty. |
| M39 | design | Setup rows overflow at 360px; 6-option Segmented | **Accepted.** No × button, arrows moved into the menu, ellipsis names, presets as radio cards. |
| M40 | design | Long names collide in the banner; Undo appears twice | **Accepted.** `long` flag, 2-line clamp. No banner Undo on phones. The chain count moves to meta. |

### Minors (summary)
- **Accepted:**
  - `upNext` on-deck line;
  - archive the last 5 games with Past games (P1);
  - `replaceState` redirects;
  - no confirm when removing in setup;
  - hide haptics without `vibrate`;
  - Fraunces full axes;
  - steal-limit live example;
  - undo stops at START_GAME and a "Redo history cleared" toast;
  - `narrateMove` without the next-actor suffix;
  - FINAL_SWAP holder pushes, `froze` and reason priority;
  - rewritten stealBack test and disabled control;
  - `canChainForever`;
  - remove min-2 and name uniqueness including leftEarly players;
  - final-actor statement;
  - `hottestGiftId` threshold;
  - award definitions (final swaps count as steals; Hot Potato excludes trades; Steadfast = one holding and never robbed, shown only for 1–3 players);
  - `detectPreset` keys and `ownGift` excluded;
  - `rules` and `reorder` move kinds with `stage`;
  - EngineException (no parameter properties, because of `erasableSyntaxOnly`), and omitting undefined keys;
  - full-log replay on load;
  - victim overline wording, names truncated at 40, no label edits on wrapped gifts;
  - fuzz caps;
  - deleting the `ui` message and moving the timer into prefs;
  - tooNew treated like corrupt, with no fallback key;
  - the `step()` core and new error codes;
  - toolchain (oxlint, `tsc -b`, jest-dom/vitest);
  - secure-context notes, `getRandomValues` ids, PWA prompt;
  - `useFlip` specifics (grid uses a cross-fade);
  - copy colocated;
  - dark banner `--pine-deep:#1E4A3D` and TV borders `--line-strong`;
  - projector palette;
  - kitsch trims (no stars pattern, no snow on Setup or Play, sparkle *or* snow, WONK only at display sizes, "Re-gifted, forcibly." removed);
  - a single live announcement;
  - Reduce motion pref with a non-repeating flash-ring;
  - static grain with hover only under `(hover:hover)`;
  - theme menu (P2).
- **Rejected:**
  - late arrival during final or done, and EXCHANGE_LEFTOVER: out of scope, with recap and UI copy instead;
  - "kids only steal from kids";
  - EDIT_GIFT as an in-place, non-undoable correction (labels are honest instead);
  - docReducer coalescing;
  - rejecting a bringer of two gifts (people bring two).
