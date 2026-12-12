import { useId, useMemo, useState, type Ref } from 'react';
import { LABEL_MAX } from '../../engine/reducer';
import { giftDisplayName, playerName } from '../../engine/selectors';
import type { GameState, Gift, PlayerId } from '../../engine/types';
import { COPY } from '../../lib/copy';
import { suggestEmoji } from '../../lib/emoji';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import styles from './NamePrompt.module.css';

export interface GiftNameEdit {
  label?: string;
  emoji?: string;
  bringerId?: PlayerId | null;
}

export interface NamePromptProps {
  state: GameState;
  /** The gift to name: the first of `unnamedGifts(state)` not dismissed. Key the prompt by its id. */
  gift: Gift;
  /** Other unnamed gifts still waiting ("+{n} more unnamed"). */
  moreCount: number;
  /** Focus the field on mount: only on fine pointers (§5.5), so phones don't pop the keyboard. */
  autoFocus: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** One EDIT_GIFT with the fields that changed. */
  onSave: (edit: GiftNameEdit) => void;
  onLater: () => void;
}

const EMOJI_CHIPS = 6;

/**
 * Non-modal "What did Maya open?" prompt under the banner (§5.5, P0). Opening never waits for it:
 * the ActionBar stays live, and "Later" parks the gift (it keeps its "Name it" badge on the board).
 */
export function NamePrompt({ state, gift, moreCount, autoFocus, inputRef, onSave, onLater }: NamePromptProps) {
  const labelId = useId();
  const inputId = useId();
  const whoId = useId();
  const [label, setLabel] = useState('');
  const [emoji, setEmoji] = useState(gift.emoji);
  const [bringerId, setBringerId] = useState<PlayerId | null>(gift.bringerId);
  const [showWho, setShowWho] = useState(false);

  const opener = playerName(state, gift.openedById) || 'they';
  const suggestions = useMemo(() => suggestEmoji(label).slice(0, EMOJI_CHIPS), [label]);
  const people = useMemo(
    () => Object.values(state.players).filter((p) => p.active || p.leftEarly),
    [state.players],
  );

  const save = () => {
    const edit: GiftNameEdit = {};
    const trimmed = label.trim();
    if (trimmed !== '' && trimmed !== gift.label) edit.label = trimmed;
    if (emoji !== gift.emoji) edit.emoji = emoji;
    if (bringerId !== gift.bringerId) edit.bringerId = bringerId;
    if (Object.keys(edit).length === 0) {
      document.getElementById(inputId)?.focus();
      return;
    }
    onSave(edit);
  };

  return (
    <section className={styles.prompt} aria-labelledby={labelId} data-name-prompt="">
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className={styles.head}>
          <label id={labelId} htmlFor={inputId} className={styles.question}>
            What did {opener} open?
          </label>
          <span className={`${styles.which} gift-name`}>{giftDisplayName(gift)}</span>
        </div>
        <div className={styles.row}>
          <input
            ref={inputRef}
            id={inputId}
            className={styles.input}
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            placeholder="Fondue set"
            maxLength={LABEL_MAX}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="done"
            // Fine pointers only (§5.5); the prompt is not in a dialog, so React's autoFocus works.
            autoFocus={autoFocus}
          />
          <Button type="submit" variant="primary">
            Save
          </Button>
          <Button variant="ghost" onClick={onLater}>
            {COPY.later}
          </Button>
        </div>

        <div className={styles.extras}>
          <div className={styles.emojiRow} role="group" aria-label="Add an emoji">
            {suggestions.map((e) => (
              <button
                key={e}
                type="button"
                className={styles.emoji}
                aria-pressed={emoji === e}
                aria-label={`Emoji ${e}`}
                onClick={() => setEmoji((cur) => (cur === e ? '' : e))}
              >
                {e}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.whoToggle}
            aria-expanded={showWho}
            aria-controls={whoId}
            onClick={() => setShowWho((v) => !v)}
          >
            Who brought it?
            {bringerId ? <span className={styles.whoPicked}>{playerName(state, bringerId)}</span> : null}
            <Icon name="chevron" size={18} />
          </button>
        </div>

        <div id={whoId} className={styles.whoRow} role="group" aria-label="Who brought it?" hidden={!showWho}>
          {people.map((p) => (
            <button
              key={p.id}
              type="button"
              className={styles.person}
              aria-pressed={bringerId === p.id}
              onClick={() => setBringerId((cur) => (cur === p.id ? null : p.id))}
            >
              {p.name}
            </button>
          ))}
        </div>

        {moreCount > 0 ? <p className={styles.more}>+{moreCount} more unnamed</p> : null}
      </form>
    </section>
  );
}
