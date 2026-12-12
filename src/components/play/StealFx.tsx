import { useLayoutEffect, useRef, type RefObject } from 'react';
import { narrateMove, narrateNext, stealVerb } from '../../engine/narrate';
import { findGift, giftDisplayName, playerName } from '../../engine/selectors';
import type { GameState, MoveRecord } from '../../engine/types';
import { useAnnounce } from '../../hooks/useAnnounce';
import { useFlip } from '../../hooks/useFlip';
import { COPY } from '../../lib/copy';
import { buzz } from '../../lib/haptics';
import { playChime } from '../../lib/sound';
import { useStore } from '../../store/gameStore';
import { usePrefs } from '../../store/prefs';
import { useToast } from '../common/Toast';
import type { MoveFx } from './useMoveFx';

export interface StealFxProps {
  /** The latest doc change from useMoveFx. */
  fx: MoveFx | null;
  /** State at that change (the snapshot the screen rendered). */
  state: GameState;
  /** Container of the boards: gifts inside it carry data-flip-id. */
  boardRef: RefObject<HTMLElement | null>;
}

/** Classes added for one animation and removed afterwards (global classes from motion.css / utilities.css). */
const FX_MS = 700;

function giftName(state: GameState, id: string | undefined): string {
  const g = findGift(state, id);
  return g ? giftDisplayName(g) : 'a gift';
}

/** Toast copy for the host's own move (§5.5 Toasts). */
function toastText(state: GameState, m: MoveRecord): string | null {
  const who = (id: string | null | undefined) => playerName(state, id) || 'Someone';
  switch (m.kind) {
    case 'steal':
    case 'finalSwap': {
      const text = `${stealVerb(m.seq)} ${who(m.actorId)} took ${giftName(state, m.giftId)} from ${who(m.fromId)}`;
      return m.froze ? `${text}. ${COPY.frozenSolid}.` : text;
    }
    case 'open':
      return `${who(m.actorId)} opened a gift`;
    case 'start':
      return null;
    default:
      return narrateMove(state, m);
  }
}

function flash(el: Element, cls: string): void {
  el.classList.remove(cls);
  // Restart the animation if it is already running.
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  window.setTimeout(() => el.classList.remove(cls), FX_MS);
}

const BOW_SVG =
  '<svg viewBox="0 0 32 20" width="100%" height="100%" aria-hidden="true" focusable="false">' +
  '<path fill="currentColor" d="M16 10C12 3.5 3.5 1.5 3 6s8 6.5 13 4Zm0 0c4-6.5 12.5-8.5 13-4s-8 6.5-13 4Z"/>' +
  '<path fill="currentColor" d="M14.5 11 10 19l2.6-.7 1.4 1.4 2.4-8.2Zm3 0L22 19l-2.6-.7-1.4 1.4-2.4-8.2Z"/></svg>';

/** The unwrap: a ribbon bow lifts off the freshly opened gift (≤ 600ms; a fade under reduced motion). */
function ribbonOff(el: HTMLElement): void {
  const bow = document.createElement('span');
  bow.setAttribute('aria-hidden', 'true');
  bow.className = 'anim-ribbon-off';
  Object.assign(bow.style, {
    position: 'absolute',
    top: '-0.55rem',
    left: '50%',
    width: '1.75rem',
    height: '1.1rem',
    marginLeft: '-0.875rem',
    color: 'var(--ribbon)',
    pointerEvents: 'none',
    zIndex: '2',
  });
  bow.innerHTML = BOW_SVG;
  el.appendChild(bow);
  window.setTimeout(() => bow.remove(), FX_MS);
}

/** Layer the move's animation over the already-rendered state (§6.3: state first, motion on top). */
function decorate(root: HTMLElement | null, m: MoveRecord): void {
  if (!root || !m.giftId) return;
  const targets = root.querySelectorAll<HTMLElement>(`[data-flip-id="${m.giftId}"]`);
  for (const el of targets) {
    const inGrid = el.closest('[data-board="grid"]') !== null;
    if (m.kind === 'open') {
      flash(el, 'anim-rise-in');
      ribbonOff(el);
      continue;
    }
    if (m.kind !== 'steal' && m.kind !== 'finalSwap' && m.kind !== 'trade') continue;
    if (inGrid) {
      // Grid cards stay put (the player board FLIPs): ring the card and fade the new holder in.
      flash(el, 'flash-ring');
      const holder = el.querySelector('.truncate');
      if (holder) flash(holder, 'anim-rise-in');
    }
    const count = m.stealCountAfter;
    if (count !== undefined) {
      const notch = el.querySelector(`[data-notch="${count}"]`);
      if (notch) flash(notch, 'anim-pop-notch');
    }
    if (m.froze) {
      flash(el, 'anim-frost-in');
      const seal = el.querySelector('[data-wax-seal]');
      if (seal) flash(seal, 'anim-stamp');
    }
  }
}

/**
 * Move effects for the Play screen (§5.5 Effects, P1). Fires only for a forward APPLY / REDO / sync
 * that produced a new move; never on undo, rewind, import or load (useMoveFx guarantees it).
 * - FLIP of the gift between player rows (flash ring under reduced motion), notch pop, seal stamp
 *   and frost on a freeze, rise-in on an open; buzz on a steal, a chime on a freeze (prefs permitting).
 * - Toasts for the host's own moves, with an Undo that acts only while that move is still the last
 *   event; "Redo history cleared" when a new move discarded redo steps.
 * - One live announcement per move: narrateMove + narrateNext; after undo, "Undone. " + narrateNext.
 */
export function StealFx({ fx, state, boardRef }: StealFxProps) {
  const store = useStore();
  const prefs = usePrefs();
  const toast = useToast();
  const say = useAnnounce();

  const move = fx?.move ?? null;
  const moving = move !== null && (move.kind === 'steal' || move.kind === 'finalSwap' || move.kind === 'trade');
  useFlip(boardRef, [fx?.n ?? 0], moving);

  // The effect runs once per change; it reads the latest values through a ref.
  const latest = useRef({ fx, state, prefs });
  useLayoutEffect(() => {
    latest.current = { fx, state, prefs };
  });
  const handled = useRef<number | null>(fx?.n ?? null);
  // The Undo toast of the latest move: it goes away once that move is undone some other way.
  const moveToast = useRef<number | null>(null);

  useLayoutEffect(() => {
    const { fx: cur, state: s, prefs: p } = latest.current;
    if (!cur || handled.current === cur.n) return;
    handled.current = cur.n;
    const { change, move: m } = cur;

    if (!change.forward && moveToast.current !== null) {
      toast.dismiss(moveToast.current);
      moveToast.current = null;
    }

    if (m) say(`${narrateMove(s, m)} ${narrateNext(s)}`.trim());
    else if (change.kind === 'undo') say(COPY.undonePrefix + narrateNext(s));
    else if (change.kind === 'rewind') say(`Rewound. ${narrateNext(s)}`.trim());

    if (m) {
      decorate(boardRef.current, m);
      if ((m.kind === 'steal' || m.kind === 'finalSwap') && p.haptics) buzz(30);
      if (m.froze && p.sound) playChime();
    }

    if (change.kind === 'apply') {
      const text = m ? toastText(s, m) : null;
      if (m && text) {
        const eventIndex = m.eventIndex;
        moveToast.current = toast.show({
          message: text,
          action: {
            label: COPY.undo,
            onClick: () => {
              const snap = store.getSnapshot();
              if (snap.canUndo && snap.doc.cursor === eventIndex + 1) store.undo();
            },
          },
        });
      }
      if (change.clearedRedo > 0) toast.show({ message: COPY.redoCleared });
    }
  }, [fx?.n, boardRef, say, store, toast]);

  return null;
}
