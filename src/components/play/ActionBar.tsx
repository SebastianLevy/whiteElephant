import { useCallback, useId, useRef, type MouseEvent, type ReactNode } from 'react';
import { actorId, giftDisplayName, heldGift } from '../../engine/selectors';
import type { GameState } from '../../engine/types';
import { useToastClearance } from '../../hooks/useToastClearance';
import { Button } from '../common/Button';
import { IconButton } from '../common/IconButton';
import { Menu } from '../common/Menu';
import type { MenuItem } from '../contracts';
import styles from './ActionBar.module.css';

export interface ActionBarProps {
  state: GameState;
  /** 'bar': sticky bottom bar on phones (data-action-bar). 'toolbar': under the banner on wide screens. */
  layout: 'bar' | 'toolbar';
  canUndo: boolean;
  /** Exact label of the event Undo would remove ("Undo: Ann opened Socks"). */
  undoLabel: string | null;
  onUndo: () => void;
  onOpen: () => void;
  /** Steal (playing) or Swap (final): opens the StealSheet. */
  onSteal: () => void;
  onKeep: () => void;
  onRecap: () => void;
  onSetup: () => void;
  /** Why Steal is unavailable (cantStealText), or null when stealing is possible. */
  stealBlocked: string | null;
  /** Final round: are there legal swap targets? Without any, only Keep shows (§2.4). */
  canSwap: boolean;
  menuItems: readonly MenuItem[];
  /** Presenter on a fine pointer: fade out while idle (CSS keeps it visible with focus inside). */
  idle?: boolean;
}

const DOUBLE_TAP_MS = 400;

/**
 * Double-tap guard on top of expectRev (§0 "Double taps"). The store drops a dispatch made from a
 * stale render, but a second tap 100ms later lands on the fresh render. So: ignore the second click
 * of a double click (`detail > 1`), and a repeat touch tap on the same control within 400ms.
 */
function useTapGuard() {
  const last = useRef<{ key: string; at: number } | null>(null);
  return useCallback(
    (key: string, fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
      if (e.detail > 1) return;
      const pointerType = (e.nativeEvent as Partial<PointerEvent>).pointerType;
      const prev = last.current;
      if (pointerType === 'touch' && prev && prev.key === key && e.timeStamp - prev.at < DOUBLE_TAP_MS) return;
      last.current = { key, at: e.timeStamp };
      fn();
    },
    [],
  );
}

/**
 * The host's controls (§5.5). Playing: Undo · Open a gift · Steal · More. Final: Undo · Keep {gift} ·
 * Swap · More. Done: Undo · See the recap · More. Steal stays focusable when unavailable and says why.
 */
export function ActionBar({
  state,
  layout,
  canUndo,
  undoLabel,
  onUndo,
  onOpen,
  onSteal,
  onKeep,
  onRecap,
  onSetup,
  stealBlocked,
  canSwap,
  menuItems,
  idle = false,
}: ActionBarProps) {
  const reasonId = useId();
  const guard = useTapGuard();
  const barRef = useRef<HTMLDivElement>(null);
  useToastClearance(barRef, layout === 'bar');
  const undoName = canUndo && undoLabel ? undoLabel : 'Nothing to undo';

  const undo =
    layout === 'bar' ? (
      <IconButton
        icon="undo"
        label={undoName}
        className={styles.undo}
        aria-disabled={!canUndo || undefined}
        onClick={guard('undo', () => {
          if (canUndo) onUndo();
        })}
      />
    ) : (
      <Button
        variant="ghost"
        icon="undo"
        className={styles.undo}
        aria-label={undoName}
        title={undoName}
        aria-disabled={!canUndo || undefined}
        onClick={guard('undo', () => {
          if (canUndo) onUndo();
        })}
      >
        Undo
      </Button>
    );

  const more = menuItems.length > 0 ? <Menu label="More actions" icon="more" items={[...menuItems]} /> : null;

  let main: ReactNode;
  switch (state.phase) {
    case 'playing':
      main = (
        <>
          <Button variant="primary" size="lg" icon="gift" className={styles.primary} data-primary-action="" onClick={guard('open', onOpen)}>
            Open a gift
          </Button>
          <Button
            variant="steal"
            size="lg"
            icon="steal"
            className={styles.secondary}
            aria-disabled={stealBlocked !== null || undefined}
            aria-describedby={stealBlocked !== null ? reasonId : undefined}
            onClick={guard('steal', onSteal)}
          >
            Steal
          </Button>
          {stealBlocked !== null ? (
            <span id={reasonId} className="visually-hidden">
              {stealBlocked}
            </span>
          ) : null}
        </>
      );
      break;
    case 'final': {
      const actor = actorId(state);
      const held = actor ? heldGift(state, actor) : null;
      main = (
        <>
          <Button
            variant="primary"
            size="lg"
            icon="check"
            className={`${styles.primary} ${styles.keep}`}
            title={held ? `Keep ${giftDisplayName(held)}` : undefined}
            data-primary-action=""
            onClick={guard('keep', onKeep)}
          >
            {/* Two lines, so the gift stays readable on a phone: "Keep" / "{gift}" (clamped to 2). */}
            <span className={styles.keepLabel}>
              <span className={styles.keepVerb}>Keep</span>{' '}
              <span className={`${styles.keepGift} gift-name`}>{held ? giftDisplayName(held) : 'it'}</span>
            </span>
          </Button>
          {canSwap ? (
            <Button variant="steal" size="lg" icon="steal" className={styles.secondary} onClick={guard('steal', onSteal)}>
              Swap
            </Button>
          ) : null}
        </>
      );
      break;
    }
    case 'done':
      main = (
        <Button variant="primary" size="lg" icon="sparkle" className={styles.primary} data-primary-action="" onClick={onRecap}>
          See the recap
        </Button>
      );
      break;
    case 'setup':
      main = (
        <Button variant="primary" size="lg" className={styles.primary} data-primary-action="" onClick={onSetup}>
          Back to setup
        </Button>
      );
      break;
  }

  return (
    <div
      ref={barRef}
      className={styles.bar}
      data-layout={layout}
      data-action-bar={layout === 'bar' ? '' : undefined}
      data-idle={idle || undefined}
      role="group"
      aria-label="Game actions"
    >
      <div className={styles.inner}>
        {undo}
        <div className={styles.main}>{main}</div>
        {more}
      </div>
    </div>
  );
}
