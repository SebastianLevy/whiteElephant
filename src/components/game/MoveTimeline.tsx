import { useId, useMemo, useState } from 'react';
import { narrateMove } from '../../engine/narrate';
import type { GameState, MoveKind, MoveRecord } from '../../engine/types';
import { Button } from '../common/Button';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Icon } from '../common/Icon';
import type { IconName, MoveTimelineProps } from '../contracts';
import styles from './MoveTimeline.module.css';

const KIND_ICON: Record<MoveKind, IconName> = {
  start: 'bow',
  open: 'gift-open',
  steal: 'steal',
  finalSwap: 'steal',
  finalKeep: 'check',
  endGame: 'check',
  trade: 'shuffle',
  defer: 'clock',
  lateJoin: 'user',
  lateGift: 'gift',
  leave: 'door',
  rules: 'settings',
  reorder: 'shuffle',
};

interface Group {
  /** Stage and turn ("turn-3", "final", "after"). */
  stage: string;
  /** Unique React key (a stage can recur, e.g. two "After the game" runs around an undo). */
  key: string;
  title: string;
  moves: MoveRecord[];
}

function groupOf(m: MoveRecord): { key: string; title: string } {
  switch (m.stage) {
    case 'start':
      return { key: 'turn-1', title: 'Turn 1' };
    case 'turn':
      return { key: `turn-${m.turnNumber}`, title: `Turn ${m.turnNumber}` };
    case 'final':
      return { key: 'final', title: 'Final turn' };
    case 'after':
      return { key: 'after', title: 'After the game' };
  }
}

/** Consecutive moves that share a stage and turn form one group. */
function groupMoves(moves: readonly MoveRecord[]): Group[] {
  const groups: Group[] = [];
  for (const m of moves) {
    const { key: stage, title } = groupOf(m);
    const last = groups.at(-1);
    if (last && last.stage === stage) last.moves.push(m);
    else groups.push({ stage, key: `${stage}:${m.seq}`, title, moves: [m] });
  }
  return groups;
}

function MoveIcon({ m }: { m: MoveRecord }) {
  return (
    <span className={styles.icon} data-kind={m.kind} data-froze={m.froze || undefined} aria-hidden="true">
      <Icon name={m.froze ? 'snowflake' : KIND_ICON[m.kind]} size={18} />
    </span>
  );
}

function Entry({
  state,
  m,
  expanded,
  canRewind,
  onToggle,
  onAskRewind,
}: {
  state: GameState;
  m: MoveRecord;
  expanded: boolean;
  canRewind: boolean;
  onToggle: () => void;
  onAskRewind: () => void;
}) {
  const panelId = useId();
  const text = narrateMove(state, m);
  if (!canRewind) {
    return (
      <div className={styles.entry} data-kind={m.kind}>
        <MoveIcon m={m} />
        <p className={styles.text}>{text}</p>
      </div>
    );
  }
  return (
    <div className={styles.entryWrap} data-expanded={expanded || undefined}>
      <button
        type="button"
        className={`${styles.entry} ${styles.entryButton}`}
        data-kind={m.kind}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <MoveIcon m={m} />
        <span className={styles.text}>{text}</span>
      </button>
      <div id={panelId} className={styles.rewindRow} hidden={!expanded}>
        <Button variant="secondary" icon="history" onClick={onAskRewind}>
          Rewind to here
        </Button>
      </div>
    </div>
  );
}

/**
 * The game's moves, grouped "Turn {n}", "Final turn", "After the game", in the order they happened,
 * each told by `narrateMove` (§5.5). With `onRewind`, tapping an entry offers "Rewind to here"
 * behind a confirm; `onRewind(eventIndex)` is called with the chosen move's event index
 * (the caller rewinds to `eventIndex + 1`). The newest move has no rewind: it is where we are.
 */
export function MoveTimeline({ state, onRewind }: MoveTimelineProps) {
  const groups = useMemo(() => groupMoves(state.moves), [state.moves]);
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<MoveRecord | null>(null);
  const lastSeq = state.moves.at(-1)?.seq ?? -1;

  if (state.moves.length === 0) {
    return <p className={styles.empty}>No moves yet. They'll show up here as the game goes.</p>;
  }

  return (
    <div className={styles.timeline}>
      {groups.map((g) => (
        <section key={g.key} className={styles.group} aria-label={g.title}>
          <h3 className={styles.groupTitle}>{g.title}</h3>
          <ol className={styles.list} role="list">
            {g.moves.map((m) => (
              <li key={m.seq} className={styles.item}>
                <Entry
                  state={state}
                  m={m}
                  expanded={expandedSeq === m.seq}
                  canRewind={onRewind !== undefined && m.seq !== lastSeq}
                  onToggle={() => setExpandedSeq((cur) => (cur === m.seq ? null : m.seq))}
                  onAskRewind={() => setConfirm(m)}
                />
              </li>
            ))}
          </ol>
        </section>
      ))}
      <ConfirmDialog
        open={confirm !== null}
        title="Rewind to after this move?"
        body="You can redo."
        confirmLabel="Rewind"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const target = confirm;
          setConfirm(null);
          setExpandedSeq(null);
          if (target && onRewind) onRewind(target.eventIndex);
        }}
      />
    </div>
  );
}
