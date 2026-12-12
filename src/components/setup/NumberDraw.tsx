import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { seededShuffle, type Player, type PlayerId } from '../../engine';
import { useAnnounce } from '../../hooks/useAnnounce';
import { newSeed } from '../../store/gameStore';
import { Button } from '../common/Button';
import { useReportDrawProgress } from './drawProgress';
import styles from './NumberDraw.module.css';

export interface NumberDrawProps {
  /** Active players (any order). Players added or removed mid-draw are picked up live. */
  players: readonly Player[];
  /** Called once, when every player has a number, with the order #1, #2, … */
  onComplete: (order: PlayerId[]) => void;
  onCancel: () => void;
}

const byName = (a: Player, b: Player) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/**
 * A placed chip vanishes and the next one slides under the finger, so the second tap of a quick
 * double tap would place the wrong person. Touch taps this soon after a placement are dropped.
 */
export const DRAW_TAP_GUARD_MS = 350;

/**
 * "We drew numbers" (§5.3, M3): the host calls out "Who has #k?" and taps that person's name chip.
 * Undo last, Fill the rest randomly, or Cancel (discards everything). Nothing is dispatched until all
 * names are placed; then the parent dispatches one SET_ORDER.
 */
export function NumberDraw({ players, onComplete, onCancel }: NumberDrawProps) {
  const promptId = useId();
  const announce = useAnnounce();
  const [picked, setPicked] = useState<PlayerId[]>([]);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const chipRefs = useRef(new Map<PlayerId, HTMLButtonElement>());
  const focusChipAt = useRef<number | null>(null);
  const lastPickAt = useRef<number | null>(null);
  const reportProgress = useReportDrawProgress();

  const byId = new Map(players.map((p) => [p.id, p]));
  const assigned = picked.filter((id) => byId.has(id));
  const remaining = players.filter((p) => !assigned.includes(p.id)).sort(byName);
  const k = assigned.length + 1;

  // Start on the prompt so it's read first.
  useEffect(() => {
    promptRef.current?.focus({ preventScroll: true });
  }, []);

  // Tell the StartBar how far the draw got, so "Let's go" can't silently throw it away.
  const placedCount = assigned.length;
  const total = players.length;
  useEffect(() => {
    reportProgress({
      placed: placedCount,
      total,
      focus: () => {
        promptRef.current?.scrollIntoView({ block: 'center' });
        promptRef.current?.focus({ preventScroll: true });
      },
    });
  }, [reportProgress, placedCount, total]);
  useEffect(() => () => reportProgress(null), [reportProgress]);

  // After a tap the chip disappears: keep focus on the chip that took its place (-1: the prompt).
  useEffect(() => {
    const at = focusChipAt.current;
    if (at === null) return;
    focusChipAt.current = null;
    const next = at < 0 ? undefined : remaining[Math.min(at, remaining.length - 1)];
    if (next) chipRefs.current.get(next.id)?.focus({ preventScroll: true });
    else promptRef.current?.focus({ preventScroll: true });
  });

  const finishIfComplete = (next: PlayerId[]) => {
    if (next.length > 0 && players.every((p) => next.includes(p.id))) {
      onComplete(next);
      return true;
    }
    return false;
  };

  const pick = (p: Player, index: number, e: MouseEvent<HTMLButtonElement>) => {
    // The second click of a double click / double tap lands on the chip that moved into place.
    if (e.detail > 1) return;
    const pointerType = (e.nativeEvent as Partial<PointerEvent>).pointerType;
    const prev = lastPickAt.current;
    if (pointerType === 'touch' && prev !== null && e.timeStamp - prev < DRAW_TAP_GUARD_MS) return;
    lastPickAt.current = e.timeStamp;
    const next = [...assigned, p.id];
    if (finishIfComplete(next)) return;
    setPicked(next);
    focusChipAt.current = index;
    announce(`${p.name} has #${next.length}. Who has #${next.length + 1}?`);
  };

  const undoLast = () => {
    const last = assigned[assigned.length - 1];
    if (last === undefined) return;
    setPicked(assigned.slice(0, -1));
    // "Undo last" disables itself at zero; don't leave focus on a disabled button.
    if (assigned.length === 1) focusChipAt.current = -1;
    announce(`Took back #${assigned.length}. Who has #${assigned.length}?`);
  };

  const fillRandomly = () => {
    const rest = seededShuffle(
      remaining.map((p) => p.id),
      newSeed(),
    );
    finishIfComplete([...assigned, ...rest]);
  };

  return (
    <section className={styles.panel} aria-labelledby={promptId}>
      <p className={styles.overline}>
        <span className="tnum">{`${assigned.length} of ${players.length}`}</span> numbers placed
      </p>
      <h3 ref={promptRef} id={promptId} className={styles.prompt} tabIndex={-1}>
        {`Who has #${k}?`}
      </h3>
      <div className={styles.chips} role="group" aria-labelledby={promptId}>
        {remaining.map((p, i) => (
          <button
            key={p.id}
            ref={(el) => {
              if (el) chipRefs.current.set(p.id, el);
              else chipRefs.current.delete(p.id);
            }}
            type="button"
            className={styles.chip}
            onClick={(e) => pick(p, i, e)}
          >
            {p.name}
          </button>
        ))}
      </div>

      {assigned.length > 0 ? (
        <ol className={styles.drawn} role="list" aria-label="Numbers so far">
          {assigned.map((id, i) => (
            <li key={id} className={styles.drawnItem}>
              <span className={`${styles.drawnNumber} tnum`}>{`#${i + 1}`}</span>
              <span className="truncate">{byId.get(id)?.name}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <div className={styles.actions}>
        <Button variant="ghost" icon="undo" onClick={undoLast} disabled={assigned.length === 0}>
          Undo last
        </Button>
        <Button variant="ghost" icon="shuffle" onClick={fillRandomly} disabled={remaining.length === 0}>
          Fill the rest randomly
        </Button>
        <Button variant="ghost" icon="x" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
