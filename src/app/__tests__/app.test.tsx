import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialState } from '../../engine/reducer';
import { DEFAULT_RULES } from '../../engine/rules';
import type { GameEvent } from '../../engine/types';
import { isApplePlatform } from '../../hooks/useHotkeys';
import { createGameStore, StoreProvider, type GameStore } from '../../store/gameStore';
import { reloadPrefs } from '../../store/prefs';
import { doneWithExtras, setup4, turnStart } from '../../test/fixtures';
import { memoryStorage } from '../../test/memoryStorage';
import { App } from '../App';
import { ErrorBoundary, rawSavedData } from '../ErrorBoundary';
import { appUndoKeys, defaultRoute, documentTitle, resolveRoute, snowEnabled } from '../routes';

// ---------- helpers ----------

function setHash(hash: string): void {
  window.history.replaceState(null, '', `${window.location.pathname}${hash}`);
}

function makeStore(events: readonly GameEvent[] = [], storage: Storage = memoryStorage()): GameStore {
  const store = createGameStore({ storage, channel: null, lock: null });
  for (const e of events) {
    const r = store.dispatch(e);
    if (!r.ok) throw new Error(`fixture event ${e.type} rejected: ${r.error.code}`);
  }
  return store;
}

function renderApp(store: GameStore) {
  return render(
    <StoreProvider store={store}>
      <App />
    </StoreProvider>,
  );
}

const banner = () => screen.getByTestId('turn-banner');
const bannerName = () => within(banner()).getByRole('heading').textContent ?? '';
const h1 = () => screen.getByRole('heading', { level: 1 });
const undoKeys = () => (isApplePlatform() ? '{Meta>}z{/Meta}' : '{Control>}z{/Control}');
const snowCanvas = () => document.querySelector('canvas[aria-hidden="true"]');

beforeEach(() => {
  setHash('#/');
  reloadPrefs();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const a of ['data-display', 'data-density', 'data-presenter', 'data-theme']) {
    document.documentElement.removeAttribute(a);
  }
});

// ---------- routes.ts (pure) ----------

describe('route resolution', () => {
  const at = (events: readonly GameEvent[]) => makeStore(events).getSnapshot().state;

  it('sends each phase to its default', () => {
    expect(defaultRoute('setup')).toBe('setup');
    expect(defaultRoute('playing')).toBe('play');
    expect(defaultRoute('final')).toBe('play');
    expect(defaultRoute('done')).toBe('recap');
  });

  it('allows only the routes of the §5.1 table', () => {
    const setup = at(setup4);
    const playing = at(turnStart);
    const done = at(doneWithExtras);
    expect(resolveRoute('play', setup, { initial: false })).toBe('setup');
    expect(resolveRoute('recap', setup, { initial: false })).toBe('setup');
    expect(resolveRoute('setup', playing, { initial: false })).toBe('play');
    expect(resolveRoute('recap', playing, { initial: false })).toBe('play');
    expect(resolveRoute('reveal', playing, { initial: false })).toBe('reveal');
    expect(resolveRoute('play', done, { initial: false })).toBe('play');
    expect(resolveRoute('setup', done, { initial: false })).toBe('recap');
    for (const s of [setup, playing, done]) expect(resolveRoute('tv', s, { initial: true })).toBe('tv');
  });

  it('lets Landing show mid-game only after in-app navigation', () => {
    const playing = at(turnStart);
    expect(resolveRoute('landing', playing, { initial: true })).toBe('play');
    expect(resolveRoute('landing', playing, { initial: false })).toBe('landing');
    expect(resolveRoute('landing', at(doneWithExtras), { initial: true })).toBe('recap');
    expect(resolveRoute('landing', initialState(), { initial: true })).toBe('landing');
  });

  it('sends Reveal back to Setup until two players are in the order', () => {
    const one = at([{ type: 'ADD_PLAYER', name: 'Ann' }]);
    expect(resolveRoute('reveal', one, { initial: false })).toBe('setup');
    expect(resolveRoute('reveal', at(setup4), { initial: false })).toBe('reveal');
  });

  it('snows on Landing, Reveal and the TV before and after the game only', () => {
    expect(snowEnabled('landing', 'playing')).toBe(true);
    expect(snowEnabled('reveal', 'setup')).toBe(true);
    expect(snowEnabled('setup', 'setup')).toBe(false);
    expect(snowEnabled('play', 'playing')).toBe(false);
    expect(snowEnabled('recap', 'done')).toBe(false);
    expect(snowEnabled('tv', 'setup')).toBe(true);
    expect(snowEnabled('tv', 'playing')).toBe(false);
    expect(snowEnabled('tv', 'final')).toBe(false);
    expect(snowEnabled('tv', 'done')).toBe(true);
  });

  it('leaves Undo keys to Play and TV on their routes', () => {
    expect(appUndoKeys('setup')).toBe(true);
    expect(appUndoKeys('landing')).toBe(true);
    expect(appUndoKeys('play')).toBe(false);
    expect(appUndoKeys('tv')).toBe(false);
  });

  it('titles the tab after the game', () => {
    expect(documentTitle('Office Swap', 'White Elephant')).toBe('Office Swap · White Elephant');
    expect(documentTitle('', 'White Elephant')).toBe('White Elephant');
  });
});

// ---------- §8.4 app ----------

describe('App: redirects', () => {
  it('setup at #/play redirects to #/setup without growing history.length', () => {
    setHash('#/play');
    const before = window.history.length;
    renderApp(makeStore(setup4));
    expect(window.location.hash).toBe('#/setup');
    expect(window.history.length).toBe(before);
    expect(h1()).toHaveTextContent('Set up the swap');
  });

  it('a reload with a saved game resumes on play', () => {
    const storage = memoryStorage();
    const first = makeStore([...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }], storage);
    first.dispose();

    // The reload lands on the start screen's hash; App sends it to the game.
    setHash('#/');
    renderApp(createGameStore({ storage, channel: null, lock: null }));
    expect(window.location.hash).toBe('#/play');
    expect(bannerName()).toBe("Ben's up");
  });

  it('a done game routes to recap', () => {
    setHash('#/');
    renderApp(makeStore(doneWithExtras));
    expect(window.location.hash).toBe('#/recap');
    expect(h1()).toHaveTextContent("That's a wrap.");
  });

  it('Reveal with fewer than 2 players goes back to Setup', () => {
    setHash('#/reveal');
    renderApp(makeStore([{ type: 'ADD_PLAYER', name: 'Ann' }]));
    expect(window.location.hash).toBe('#/setup');
  });

  it('Rewind past the start returns to Setup', () => {
    setHash('#/play');
    const store = makeStore(turnStart);
    renderApp(store);
    expect(bannerName()).toBe("Ann's up");
    act(() => {
      store.rewindTo(setup4.length);
    });
    expect(window.location.hash).toBe('#/setup');
    expect(h1()).toHaveTextContent('Set up the swap');
  });

  it('Landing is reachable mid-game from the header, and Resume goes back', async () => {
    const user = userEvent.setup();
    setHash('#/play');
    renderApp(makeStore(turnStart));
    await user.click(screen.getByRole('link', { name: 'Office Swap, start screen' }));
    expect(window.location.hash).toBe('#/');
    expect(screen.getByRole('button', { name: /Resume Office Swap/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Office Swap, start screen' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('button', { name: /Resume Office Swap/ }));
    expect(window.location.hash).toBe('#/play');
    expect(bannerName()).toBe("Ann's up");
  });
});

describe('App: shell', () => {
  it('renders one <main> and one h1 on every routed screen', () => {
    for (const [hash, events] of [
      ['#/', []],
      ['#/setup', setup4],
      ['#/reveal', setup4],
      ['#/play', turnStart],
      ['#/recap', doneWithExtras],
      ['#/tv', turnStart],
    ] as const) {
      setHash(hash);
      renderApp(makeStore(events));
      expect(document.querySelectorAll('main')).toHaveLength(1);
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(screen.getAllByRole('status')).toHaveLength(1); // the single live region
      cleanup();
    }
  });

  it('a fresh game uses the default house rules, shown on Play and on the TV', () => {
    const store = makeStore(turnStart);
    expect(makeStore().getSnapshot().state.rules).toEqual(DEFAULT_RULES);
    expect(store.getSnapshot().state.rules).toEqual(DEFAULT_RULES);
    for (const hash of ['#/play', '#/tv']) {
      setHash(hash);
      renderApp(store);
      expect(screen.getAllByText(/Freezes after 3 steals/).length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it('TV shows no header, settings or theme controls', () => {
    setHash('#/tv');
    renderApp(makeStore(turnStart));
    expect(screen.queryByRole('link', { name: /start screen/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Theme/ })).not.toBeInTheDocument();
    expect(h1()).toHaveTextContent('Office Swap on TV');
  });

  it('snows on Landing but not on Setup', async () => {
    const user = userEvent.setup();
    renderApp(makeStore(setup4));
    expect(snowCanvas()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /Resume Office Swap/ }));
    expect(window.location.hash).toBe('#/setup');
    expect(snowCanvas()).toBeNull();
  });

  it('the header theme menu switches between System, Light and Dark', async () => {
    const user = userEvent.setup();
    renderApp(makeStore());
    await user.click(screen.getByRole('button', { name: 'Theme: System' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(screen.getByRole('button', { name: 'Theme: Dark' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'System' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('Settings opens from the header; New game there lands on the start screen', async () => {
    const user = userEvent.setup();
    setHash('#/play');
    const store = makeStore(turnStart);
    renderApp(store);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const sheet = screen.getByRole('dialog', { name: 'Settings' });
    await user.click(within(sheet).getByRole('button', { name: 'New game' }));
    await user.click(within(screen.getByRole('alertdialog', { name: 'Start a new game?' })).getByRole('button', { name: 'New game' }));
    expect(window.location.hash).toBe('#/');
    expect(store.getSnapshot().state.phase).toBe('setup');
    expect(store.listArchive()).toHaveLength(1);
  });

  it('Cmd/Ctrl+Z undoes in Setup (App owns the key off Play)', async () => {
    const user = userEvent.setup();
    setHash('#/setup');
    const store = makeStore(setup4);
    renderApp(store);
    await user.keyboard(undoKeys());
    expect(store.getSnapshot().state.order).toHaveLength(3);
  });

  it('Cmd/Ctrl+Z on Play undoes exactly one move', async () => {
    const user = userEvent.setup();
    setHash('#/play');
    const store = makeStore([
      ...turnStart,
      { type: 'OPEN', giftId: 'g1' },
      { type: 'OPEN', giftId: 'g2' },
    ]);
    renderApp(store);
    expect(bannerName()).toBe("Cal's up");
    await user.keyboard(undoKeys());
    expect(bannerName()).toBe("Ben's up");
  });

  it('? opens the keyboard shortcuts', async () => {
    const user = userEvent.setup();
    setHash('#/setup');
    renderApp(makeStore(setup4));
    await user.keyboard('?');
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
  });

  it('T opens the TV window', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    setHash('#/setup');
    renderApp(makeStore(setup4));
    await user.keyboard('t');
    expect(open).toHaveBeenCalledWith('#/tv', 'we-tv', 'popup');
  });

  it('shows the storage warning in the header', () => {
    const storage = memoryStorage();
    const store = makeStore(setup4, storage);
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    renderApp(store);
    act(() => {
      store.dispatch({ type: 'ADD_PLAYER', name: 'Eve' });
    });
    const warning = screen.getByText(/Couldn't save on this device/);
    // In the app header (above <main>), not inside a screen.
    expect(warning.closest('header')).not.toBeNull();
    expect(warning.closest('main')).toBeNull();
  });
});

// ---------- A whole party, start to finish ----------

describe('App: a full game', () => {
  it('setup → opens and steals with a freeze → final swap → recap → play again', async () => {
    const user = userEvent.setup();
    const store = makeStore();
    renderApp(store);

    // Landing: start a new exchange.
    const title = screen.getByLabelText('Name it');
    await user.clear(title);
    await user.type(title, 'Office Swap');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(window.location.hash).toBe('#/setup');

    // Setup: paste four names, then go.
    await user.click(screen.getByLabelText('Paste names, one per line or separated by commas.'));
    await user.paste('Ann, Ben\nCal; Dee');
    await user.click(screen.getByRole('button', { name: 'Add these' }));
    expect(screen.getByText('4 players · 4 gifts')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "Let's go" }));
    expect(window.location.hash).toBe('#/play');
    expect(bannerName()).toBe("Ann's up");

    const open = () => user.click(screen.getByRole('button', { name: 'Open a gift' }));
    const name = async (who: string, label: string) =>
      user.type(screen.getByRole('textbox', { name: `What did ${who} open?` }), `${label}{Enter}`);
    const steal = async (gift: string, from: string) => {
      await user.click(screen.getByRole('button', { name: 'Steal' }));
      await user.click(screen.getByRole('button', { name: `Steal ${gift} from ${from}` }));
    };

    // Turn 1: Ann opens Socks.
    await open();
    await name('Ann', 'Socks');
    expect(bannerName()).toBe("Ben's up");

    // Turn 2: Ben steals Socks (1/3); Ann opens Mug.
    await steal('Socks', 'Ann');
    expect(bannerName()).toBe('Ann, your move');
    await open();
    await name('Ann', 'Mug');

    // Turn 3: Cal steals Socks (2/3); Ben opens Candle.
    await steal('Socks', 'Ben');
    await open();
    await name('Ben', 'Candle');

    // Turn 4: Dee steals Socks (3/3): frozen. Cal opens Book, which ends regular play.
    await steal('Socks', 'Cal');
    expect(within(banner()).getByText('Frozen solid. Dee keeps Socks.')).toBeInTheDocument();
    expect(bannerName()).toBe('Cal, your move');
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    expect(screen.getByRole('button', { name: "Socks, unavailable: Frozen · can't be stolen" })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.keyboard('{Escape}');
    await open();
    await name('Cal', 'Book');

    // Final round: Ann swaps Mug for Candle.
    expect(bannerName()).toBe('Ann, final swap?');
    expect(screen.getByRole('button', { name: 'Keep Mug' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Swap' }));
    const swap = screen.getByRole('dialog', { name: 'Swap for Ann' });
    expect(within(swap).queryByRole('button', { name: /^Swap Socks/ })).not.toBeInTheDocument();
    await user.click(within(swap).getByRole('button', { name: 'Swap Candle from Ben' }));

    // Done: Play stays put (read-only board) until the host asks for the recap.
    const s = store.getSnapshot().state;
    expect(s.phase).toBe('done');
    expect(s.gifts.g3?.holderId).toBe('p1'); // Ann has Candle
    expect(s.gifts.g2?.holderId).toBe('p2'); // Ben has Mug
    expect(s.gifts.g1?.holderId).toBe('p4'); // Dee kept the frozen Socks
    expect(window.location.hash).toBe('#/play');
    await user.click(screen.getByRole('button', { name: 'See the recap' }));
    expect(window.location.hash).toBe('#/recap');
    expect(h1()).toHaveTextContent("That's a wrap.");
    expect(screen.getAllByText('Candle').length).toBeGreaterThan(0);

    // Undo from the recap (App's key) reopens the final round on Play.
    await user.keyboard(undoKeys());
    expect(store.getSnapshot().state.phase).toBe('final');
    expect(window.location.hash).toBe('#/play');
    await user.click(screen.getByRole('button', { name: 'Keep Mug' }));
    expect(store.getSnapshot().state.phase).toBe('done');
    await user.click(screen.getByRole('button', { name: 'See the recap' }));

    // Play again with this crew: same names, back in setup.
    await user.click(screen.getByRole('button', { name: 'Play again with this crew' }));
    await user.click(screen.getByRole('button', { name: 'Start setup' }));
    expect(window.location.hash).toBe('#/setup');
    expect(store.getSnapshot().state.order).toHaveLength(4);
    expect(store.listArchive()).toHaveLength(1);
  });
});

// ---------- QA fixes ----------

describe('ErrorBoundary (F19)', () => {
  function Boom(): never {
    throw new RangeError('Invalid time value');
  }

  it('shows a way out instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download backup' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start fresh (clear the current game)' })).toBeInTheDocument();
    expect(screen.getByText('Invalid time value')).toBeInTheDocument();
  });

  it('collects every saved key raw, for the backup', () => {
    const storage = memoryStorage({ 'whiteElephant:game': '{bad', 'whiteElephant:archive': '[]', other: 'x' });
    expect(rawSavedData(storage)).toEqual({ 'whiteElephant:game': '{bad', 'whiteElephant:archive': '[]' });
  });

  it('main.tsx wraps <App/> in it', async () => {
    const { readFileSync } = (await import('node:' + 'fs')) as { readFileSync(path: string, enc: 'utf8'): string };
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const main = readFileSync(`${cwd}/src/main.tsx`, 'utf8');
    expect(main).toMatch(/<ErrorBoundary>\s*<App \/>\s*<\/ErrorBoundary>/);
  });
});

describe('load notice off Landing (F41)', () => {
  it('a truncated save that opens straight on Play says so', () => {
    const storage = memoryStorage();
    const first = makeStore([...turnStart, { type: 'OPEN', giftId: 'g1' }, { type: 'OPEN', giftId: 'g2' }], storage);
    first.dispose();
    const saved = JSON.parse(storage.getItem('whiteElephant:game') ?? '{}');
    const at = saved.doc.events.at(-1).at;
    saved.doc.events.splice(saved.doc.events.length - 1, 0, { type: 'STEAL', giftId: 'g99', at });
    saved.doc.cursor = saved.doc.events.length;
    storage.setItem('whiteElephant:game', JSON.stringify(saved));

    setHash('#/');
    const store = createGameStore({ storage, channel: null, lock: null });
    expect(store.getSnapshot().loadNotice).toBe('truncated');
    renderApp(store);
    expect(window.location.hash).toBe('#/play');
    const toasts = screen.getByRole('region', { name: 'Notifications' });
    expect(within(toasts).getByText('We restored your game up to the last valid move.')).toBeInTheDocument();
  });
});
