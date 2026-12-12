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
  limitAt?: number | null;  // steal / finalSwap: rules.stealLimit when the move was made (history must not rewrite itself)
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
