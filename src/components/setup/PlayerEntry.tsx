import { useId, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { useAnnounce } from '../../hooks/useAnnounce';
import { useGame, useStore } from '../../store/gameStore';
import { Button } from '../common/Button';
import { Disclosure } from '../common/Disclosure';
import { useToast } from '../common/Toast';
import { listNames, splitNames, suggestName } from './names';
import { useGameDispatch } from './useGameDispatch';
import styles from './PlayerEntry.module.css';

interface DuplicateNote {
  names: string[];
  suggestion: string;
}

interface AddOutcome {
  added: string[];
  duplicates: string[];
}

/**
 * Adding players fast (§5.3): a single-line field (Enter adds; a pasted list or "Ann, Ben" adds them
 * all), plus a paste box for a whole group-chat list. Duplicates are skipped and listed with a
 * suggestion ("Already added: Sam. Try 'Sam 2'.").
 */
export function PlayerEntry() {
  const store = useStore();
  const snap = useGame();
  const dispatch = useGameDispatch();
  const announce = useAnnounce();
  const toast = useToast();
  const inputId = useId();
  const pasteId = useId();
  const noteId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [single, setSingle] = useState('');
  const [pasted, setPasted] = useState('');
  const [note, setNote] = useState<DuplicateNote | null>(null);
  // Open the paste box by default only for an empty list (decided once, so it doesn't snap shut).
  const [pasteOpenInitially] = useState(() => snap.state.order.length === 0);

  /** One ADD_PLAYER per name. The first uses the render-time rev (double-tap safe); the rest follow on. */
  const addNames = (names: readonly string[]): AddOutcome | null => {
    const outcome: AddOutcome = { added: [], duplicates: [] };
    let expectRev: number | undefined | null = undefined;
    for (const name of names) {
      const r = dispatch({ type: 'ADD_PLAYER', name }, { expectRev, quiet: true });
      if (r.ok) {
        outcome.added.push(name);
      } else if (r.error.code === 'STALE') {
        return null; // a repeated tap: the first one already did the work
      } else if (r.error.code === 'DUPLICATE_NAME') {
        outcome.duplicates.push(name);
      } else if (r.error.code !== 'EMPTY_NAME') {
        toast.show({ message: r.error.message });
        break;
      }
      expectRev = null;
    }

    if (outcome.duplicates.length > 0) {
      const state = store.getSnapshot().state;
      const first = outcome.duplicates[0] ?? '';
      const next: DuplicateNote = { names: outcome.duplicates, suggestion: suggestName(state, first) };
      setNote(next);
      announce(duplicateText(next));
    } else {
      setNote(null);
    }
    if (outcome.added.length > 0) announce(`Added ${listNames(outcome.added)}.`);
    return outcome;
  };

  const submitSingle = (e: FormEvent) => {
    e.preventDefault();
    const names = splitNames(single);
    if (names.length === 0) {
      inputRef.current?.focus();
      return;
    }
    const outcome = addNames(names);
    if (!outcome) return;
    // Keep a lone duplicate in the field so it can be tweaked ("Sam" → "Sam B"); otherwise clear it.
    if (!(names.length === 1 && outcome.duplicates.length === 1)) setSingle('');
    inputRef.current?.focus();
  };

  const onSinglePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!/[\n,;]/.test(text)) return; // a single name: let it paste normally
    e.preventDefault();
    const names = splitNames(text);
    if (names.length > 0) addNames(names);
  };

  const submitPaste = () => {
    const names = splitNames(pasted);
    if (names.length === 0) return;
    if (addNames(names)) setPasted('');
  };

  const addSuggestion = () => {
    if (!note) return;
    const outcome = addNames([note.suggestion]);
    if (outcome && outcome.added.length > 0) {
      setSingle('');
      inputRef.current?.focus();
    }
  };

  return (
    <div className={styles.entry}>
      <form className={styles.singleForm} onSubmit={submitSingle}>
        <label htmlFor={inputId} className={styles.label}>
          Add a player
        </label>
        <div className={styles.singleRow}>
          <input
            ref={inputRef}
            id={inputId}
            className={styles.input}
            type="text"
            value={single}
            placeholder="Name, then Enter"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="enter"
            aria-describedby={note ? noteId : undefined}
            onChange={(e) => setSingle(e.target.value)}
            onPaste={onSinglePaste}
          />
          <Button type="submit" variant="primary" icon="plus">
            Add
          </Button>
        </div>
      </form>

      {note ? (
        <div className={styles.note} id={noteId}>
          <p className={styles.noteText}>{duplicateText(note)}</p>
          <Button variant="ghost" icon="plus" className={styles.noteAction} onClick={addSuggestion}>
            {`Add ${note.suggestion}`}
          </Button>
        </div>
      ) : null}

      <Disclosure summary={<span className={styles.pasteSummary}>Paste a list of names</span>} defaultOpen={pasteOpenInitially}>
        <div className={styles.paste}>
          <label htmlFor={pasteId} className={styles.pasteLabel}>
            Paste names, one per line or separated by commas.
          </label>
          <textarea
            id={pasteId}
            className={styles.textarea}
            value={pasted}
            rows={4}
            placeholder={'Maya\nSam, Priya; Ben'}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setPasted(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                submitPaste();
              }
            }}
          />
          <Button variant="secondary" icon="users" className={styles.pasteButton} onClick={submitPaste}>
            Add these
          </Button>
        </div>
      </Disclosure>
    </div>
  );
}

function duplicateText(note: DuplicateNote): string {
  return `Already added: ${note.names.join(', ')}. Try '${note.suggestion}'.`;
}
