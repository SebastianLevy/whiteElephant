import { useEffect, useId, useMemo, useState } from 'react';
import { useHashRoute } from '../../hooks/useHashRoute';
import { COPY } from '../../lib/copy';
import { useGame, useStore } from '../../store/gameStore';
import { Button } from '../common/Button';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Disclosure } from '../common/Disclosure';
import { EmptyState } from '../common/EmptyState';
import { Icon } from '../common/Icon';
import { Sparkle } from '../common/Sparkle';
import { MoveTimeline } from '../game/MoveTimeline';
import { Awards } from './Awards';
import { HoldingsList } from './HoldingsList';
import { gameDate, longDateLabel, shortDateLabel, tradeableGifts } from './recapFormat';
import { ShareActions } from './ShareActions';
import { TradeSheet } from './TradeSheet';
import styles from './RecapScreen.module.css';

/** Docs whose recap already sparkled in this page session: the flourish plays once, not on every visit. */
const sparkled = new Set<string>();

/**
 * Route #/recap (§5.7). "That's a wrap.", who went home with what, awards, the move timeline, and the
 * sharing actions. A controller window also offers post-game trades and "Play again with this crew".
 * No snow here; a one-time sparkle instead.
 */
export function RecapScreen() {
  const snap = useGame();
  const store = useStore();
  const [, navigate] = useHashRoute();
  const headingId = useId();
  const { state, doc } = snap;

  const playedAt = gameDate(state, doc);
  const title = state.title || COPY.appName;
  const controller = snap.role === 'controller';
  const canTrade = useMemo(() => tradeableGifts(state).length >= 2, [state]);

  // Decided once per mount (pure, so StrictMode's double call agrees); remembered in an effect.
  const [sparkle] = useState(() => state.phase === 'done' && !sparkled.has(doc.id));
  useEffect(() => {
    if (sparkle) sparkled.add(doc.id);
  }, [sparkle, doc.id]);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [confirmAgain, setConfirmAgain] = useState(false);

  if (state.phase !== 'done') {
    return (
      <div className={styles.recap}>
        <EmptyState title="The recap is ready when the game ends.">
          <Button variant="secondary" onClick={() => navigate('play')}>
            Back to board
          </Button>
        </EmptyState>
      </div>
    );
  }

  const playAgain = () => {
    setConfirmAgain(false);
    store.newGame({ carryCrew: true });
    navigate('setup');
  };

  return (
    <section className={styles.recap} aria-labelledby={headingId}>
      <Sparkle play={sparkle} />

      <header className={styles.hero}>
        <span className={styles.bow} aria-hidden="true">
          <Icon name="bow" size={32} />
        </span>
        <h1 id={headingId} className={`${styles.title} font-display`}>
          {COPY.thatsAWrap}
        </h1>
        <p className={styles.meta}>
          <span className="gift-name">{title}</span>
          <span aria-hidden="true"> · </span>
          <span className="visually-hidden">, </span>
          <time dateTime={new Date(playedAt).toISOString()}>{longDateLabel(playedAt)}</time>
        </p>
        <ShareActions state={state} dateLabel={shortDateLabel(playedAt)} playedAt={playedAt} />
      </header>

      <div className={styles.columns}>
        <div className={styles.main}>
          <HoldingsList state={state} />
        </div>
        <div className={styles.side}>
          <Awards state={state} />
          <section className={styles.timeline} aria-label="How it went">
            <Disclosure summary="Every move, in order">
              <MoveTimeline state={state} />
            </Disclosure>
          </section>
        </div>
      </div>

      <footer className={styles.more}>
        {controller && canTrade ? (
          <Button variant="secondary" icon="shuffle" onClick={() => setTradeOpen(true)}>
            Post-game trade
          </Button>
        ) : null}
        {controller ? (
          <Button variant="secondary" icon="users" onClick={() => setConfirmAgain(true)}>
            Play again with this crew
          </Button>
        ) : null}
        <Button variant="ghost" icon="history" onClick={() => navigate('play')}>
          Back to board
        </Button>
      </footer>

      <TradeSheet open={tradeOpen} onClose={() => setTradeOpen(false)} />
      <ConfirmDialog
        open={confirmAgain}
        title="Play again with this crew?"
        body="Same names and house rules, ready for a new order. This game stays under Past games on the start screen."
        confirmLabel="Start setup"
        onConfirm={playAgain}
        onCancel={() => setConfirmAgain(false)}
      />
    </section>
  );
}
