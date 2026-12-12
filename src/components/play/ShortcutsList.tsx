import styles from './ShortcutsList.module.css';

const SHORTCUTS: readonly (readonly [string, string])[] = [
  ['O', 'Open a gift'],
  ['S', 'Steal, or swap in the final round'],
  ['N', 'Name the newest gift'],
  ['H', 'History'],
  ['P', 'Presenter mode'],
  ['Cmd/Ctrl + Z', 'Undo'],
  ['Shift + Cmd/Ctrl + Z', 'Redo'],
  ['T', 'Open the TV window'],
  ['?', 'Keyboard shortcuts'],
  ['Esc', 'Close'],
];

/** The keyboard shortcuts (§5.1 app keys + §5.5 Play keys). */
export function ShortcutsList() {
  return (
    <dl className={styles.list}>
      {SHORTCUTS.map(([key, what]) => (
        <div key={key} className={styles.item}>
          <dt>
            <kbd>{key}</kbd>
          </dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  );
}
