/**
 * Shared component contracts (SPEC §7.2). Owned by the lead; ask before changing.
 * Every cross-track component's props are declared here so tracks compile against each other.
 */
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import type { BannerCopy, GameState, Gift, GiftId, Phase, Rules } from '../engine/types';

export type IconName =
  | 'gift' | 'gift-open' | 'steal' | 'snowflake' | 'lock' | 'user' | 'users' | 'shuffle' | 'undo' | 'redo'
  | 'sparkle' | 'eye' | 'eye-off' | 'tv' | 'sun' | 'moon' | 'monitor' | 'plus' | 'trash' | 'arrow-up' | 'arrow-down' | 'history'
  | 'check' | 'x' | 'chevron' | 'more' | 'clock' | 'ember' | 'bow' | 'search' | 'pencil' | 'shield' | 'door' | 'expand' | 'settings';

export type Size = 'md' | 'tv';

// ---------- common (C) ----------

export type ButtonProps = {
  variant: 'primary' | 'secondary' | 'steal' | 'ghost' | 'danger';
  size?: 'md' | 'lg';
  icon?: IconName;
  ref?: Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export type IconButtonProps = {
  icon: IconName;
  /** Accessible name (aria-label) and tooltip. */
  label: string;
  ref?: Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export type IconProps = {
  name: IconName;
  /** When set the icon is meaningful: role="img" + <title>. Otherwise aria-hidden. */
  title?: string;
  /** Rendered size in px (default 24 → 1.5rem). */
  size?: number;
};

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: 'bottom' | 'right';
  children: ReactNode;
};

export type ToastAction = { label: string; onClick: () => void };
export type ToastOptions = { message: string; action?: ToastAction; durationMs?: number };
/**
 * Returned by useToast() (common/Toast.tsx). Backed by a module-level queue rendered by the single
 * <ToastHost/>, so it works anywhere in the tree (ToastHost takes no children).
 * Default duration: 6000ms with an action, 4000ms otherwise.
 * `show` returns the toast's id; `dismiss(id)` removes it early (a no-op once it has gone), e.g. so
 * an Undo toast disappears when its move is undone some other way.
 */
export type ToastApi = { show(o: ToastOptions): number; dismiss(id: number): void };

export type DisclosureProps = { summary: ReactNode; defaultOpen?: boolean; children: ReactNode };

export type SegmentedOption<T extends string> = { value: T; label: string; disabled?: boolean };
export type SegmentedProps<T extends string> = {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange(v: T): void;
  disabled?: boolean;
};

export type StepperProps = {
  label: string;
  value: number | null;
  min: number;
  max: number;
  /** When set, the stepper offers an "unlimited" state (value null) with this label, e.g. "Never". */
  unlimitedLabel?: string;
  onChange(v: number | null): void;
  disabled?: boolean;
};

export type ToggleProps = {
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
  description?: string;
  disabled?: boolean;
};

export type MenuItem = {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Renders as menuitemcheckbox when defined. */
  checked?: boolean;
};
export type MenuProps = { label: string; icon?: IconName; items: MenuItem[] };

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm(): void;
  onCancel(): void;
  extra?: ReactNode;
};

export type AvatarProps = { name: string; size?: Size };
export type WaxSealProps = { stamp?: boolean };
export type StealMeterProps = { count: number; limit: number | null; frozen: boolean; compact?: boolean };
/** Not specified in §7.2; the "Frozen" / "FROZEN" text pill. */
export type FrozenBadgeProps = { size?: Size };
export type SnowfallProps = { enabled: boolean };
export type SparkleProps = { play: boolean };

/** Renders a <button> iff onClick is set. Carries data-flip-id={gift.id}. */
export type GiftCardProps = {
  gift: Gift;
  holderName?: string;
  limit: number | null;
  frozen: boolean;
  hot?: boolean;
  size?: Size;
  dimmed?: boolean;
  caption?: string;
  badge?: string;
  onClick?: () => void;
};

export type GiftChipProps = {
  gift: Gift;
  limit: number | null;
  frozen: boolean;
  compact?: boolean;
  badge?: string;
  onClick?: () => void;
};

export type WrappedPileProps = {
  count: number;
  gifts?: Gift[];
  showDescriptions: boolean;
  onPick?: (id: GiftId) => void;
  selectedId?: GiftId;
};

export type EmptyStateProps = { title: string; children?: ReactNode };

// ---------- game (D/E) ----------

export type TurnBannerProps = {
  copy: BannerCopy;
  size?: Size;
  right?: ReactNode;
  /** Changing this value replays the overline slide-in (e.g. lastMove.seq on a forward steal); null = none. */
  animateKey?: number | null;
};

export type RulesStripProps = { rules: Rules; firstPlayerName?: string; size?: Size };

export type PlayerBoardProps = {
  state: GameState;
  size?: Size;
  onGiftClick?: (id: GiftId) => void;
  dimIneligible?: boolean;
};

export type GiftGridProps = {
  state: GameState;
  size?: Size;
  showWrappedDescriptions: boolean;
  onGiftClick?: (id: GiftId) => void;
  dimIneligible?: boolean;
};

export type MoveTimelineProps = { state: GameState; onRewind?: (eventIndex: number) => void };

export type HouseRulesPanelProps = {
  rules: Rules;
  phase: Phase;
  firstPlayerName?: string;
  onChange: (partial: Partial<Rules>) => void;
};

export type SettingsSheetProps = { open: boolean; onClose: () => void };
