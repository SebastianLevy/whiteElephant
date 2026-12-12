import { useId, useState, type KeyboardEvent } from 'react';
import { normalizeText, playerName, TITLE_MAX, type Rules } from '../../engine';
import { navigate } from '../../hooks/useHashRoute';
import { useGame } from '../../store/gameStore';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { HouseRulesPanel } from '../game/HouseRulesPanel';
import { GiftTally } from './GiftTally';
import { DrawProgressProvider } from './drawProgress';
import { defaultTitle } from './names';
import { OrderControls } from './OrderControls';
import { PlayerEntry } from './PlayerEntry';
import { PlayerList } from './PlayerList';
import { StartBar } from './StartBar';
import { useGameDispatch } from './useGameDispatch';
import styles from './SetupScreen.module.css';

/**
 * Route #/setup (§5.3): one scrolling page (Players, Order, House rules) with a sticky StartBar.
 * No snow here. Reads the store and navigates itself; takes no props.
 */
export function SetupScreen() {
  const { state } = useGame();
  const dispatch = useGameDispatch();
  const playersId = useId();
  const orderId = useId();
  const rulesId = useId();

  if (state.phase !== 'setup') {
    return (
      <div className={styles.screen}>
        <div className={styles.content}>
          <EmptyState title="The game has already started">
            <Button variant="primary" onClick={() => navigate(state.phase === 'done' ? 'recap' : 'play')}>
              Back to the game
            </Button>
          </EmptyState>
        </div>
      </div>
    );
  }

  const setRules = (rules: Partial<Rules>) => dispatch({ type: 'SET_RULES', rules });

  return (
    <DrawProgressProvider>
      <div className={styles.screen}>
        <div className={styles.content}>
          <header className={styles.intro}>
            <p className={styles.overline}>Getting ready</p>
            <h1 className={styles.heading}>Set up the swap</h1>
            <TitleField
              value={state.title}
              onCommit={(title) => dispatch({ type: 'SET_TITLE', title })}
            />
          </header>

          <section className={styles.section} aria-labelledby={playersId}>
            <h2 id={playersId} className={styles.sectionTitle}>
              <span className={styles.step} aria-hidden="true">
                1
              </span>
              Players
            </h2>
            <PlayerEntry />
            <PlayerList />
            <GiftTally />
          </section>

          <section className={styles.section} aria-labelledby={orderId}>
            <h2 id={orderId} className={styles.sectionTitle}>
              <span className={styles.step} aria-hidden="true">
                2
              </span>
              Order
            </h2>
            <OrderControls />
          </section>

          <section className={styles.section} aria-labelledby={rulesId}>
            <h2 id={rulesId} className={styles.sectionTitle}>
              <span className={styles.step} aria-hidden="true">
                3
              </span>
              House rules
            </h2>
            <HouseRulesPanel
              rules={state.rules}
              phase={state.phase}
              firstPlayerName={playerName(state, state.order[0]) || undefined}
              onChange={setRules}
            />
          </section>
        </div>
        <StartBar />
      </div>
    </DrawProgressProvider>
  );
}

/** The exchange's name. Commits on blur or Enter (one SET_TITLE, never per keystroke). */
function TitleField({ value, onCommit }: { value: string; onCommit: (title: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
  }

  const commit = () => {
    const next = normalizeText(draft, TITLE_MAX);
    setDraft(next);
    if (next !== value) onCommit(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape' && draft !== value) {
      e.preventDefault();
      e.stopPropagation();
      setDraft(value);
    }
  };

  return (
    <div className={styles.titleField}>
      <label htmlFor={id} className={styles.titleLabel}>
        Name this exchange
      </label>
      <input
        id={id}
        type="text"
        className={styles.titleInput}
        value={draft}
        maxLength={TITLE_MAX}
        placeholder={defaultTitle()}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
