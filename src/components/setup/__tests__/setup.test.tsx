import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RULES, seededShuffle, type GameEvent, type GameState } from '../../../engine';
import { LOAD_NOTICE_TEXT } from '../../../lib/copy';
import { greeting } from '../../../lib/season';
import { createGameStore, type GameStore } from '../../../store/gameStore';
import { GAME_KEY } from '../../../store/persistence';
import { setPrefs } from '../../../store/prefs';
import { setup4, turnStart } from '../../../test/fixtures';
import { memoryStorage } from '../../../test/memoryStorage';
import { renderWithStore } from '../../../test/renderWithStore';
import { LandingScreen } from '../../landing/LandingScreen';
import { OrderReveal } from '../../reveal/OrderReveal';
import { finalRoundHelp } from '../../game/HouseRulesPanel';
import { SetupScreen } from '../SetupScreen';

// A fixed seed makes Shuffle (and "Fill the rest randomly") deterministic.
vi.mock('../../../store/gameStore', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../store/gameStore')>();
  return { ...mod, newSeed: vi.fn(() => 42) };
});

const three: GameEvent[] = [
  { type: 'ADD_PLAYER', name: 'Ann' },
  { type: 'ADD_PLAYER', name: 'Ben' },
  { type: 'ADD_PLAYER', name: 'Cal' },
];

function names(state: GameState): string[] {
  return state.order.map((id) => state.players[id]?.name ?? '?');
}

function rows(): HTMLElement[] {
  return within(screen.getByRole('list', { name: 'Players in turn order' })).getAllByRole('listitem');
}

/** Visible text only (the live region repeats some messages for screen readers). */
const VISIBLE = { ignore: 'script, style, [data-testid="live-region"]' };

function letsGo(): HTMLElement {
  return screen.getByRole('button', { name: "Let's go" });
}

function renderSetup(events: readonly GameEvent[] = []) {
  const user = userEvent.setup();
  const view = renderWithStore(<SetupScreen />, { events });
  return { user, ...view };
}

beforeEach(() => {
  window.history.replaceState(null, '', '#/setup');
});

describe('SetupScreen: players', () => {
  it('pasting "Ann, Ben\\nCal" adds 3 rows and counts 3 players · 3 gifts', async () => {
    const { user, store } = renderSetup();
    await user.click(screen.getByLabelText('Paste names, one per line or separated by commas.'));
    await user.paste('Ann, Ben\nCal');
    await user.click(screen.getByRole('button', { name: 'Add these' }));

    expect(rows()).toHaveLength(3);
    expect(screen.getByText('3 players · 3 gifts')).toBeInTheDocument();
    expect(names(store.getSnapshot().state)).toEqual(['Ann', 'Ben', 'Cal']);
    expect(screen.getByLabelText('Paste names, one per line or separated by commas.')).toHaveValue('');
  });

  it('Enter in the single field adds one name and keeps focus there', async () => {
    const { user, store } = renderSetup();
    const input = screen.getByLabelText('Add a player');
    await user.type(input, 'Maya{Enter}');
    await user.type(input, 'Sam{Enter}');
    expect(names(store.getSnapshot().state)).toEqual(['Maya', 'Sam']);
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it('skips duplicates and lists them with a suggestion', async () => {
    const { user, store } = renderSetup(three);
    await user.click(screen.getByLabelText('Paste names, one per line or separated by commas.'));
    await user.paste('ben\nDee');
    await user.click(screen.getByRole('button', { name: 'Add these' }));

    expect(screen.getByText("Already added: ben. Try 'ben 2'.", VISIBLE)).toBeInTheDocument();
    expect(names(store.getSnapshot().state)).toEqual(['Ann', 'Ben', 'Cal', 'Dee']);

    await user.click(screen.getByRole('button', { name: 'Add ben 2' }));
    expect(names(store.getSnapshot().state)).toEqual(['Ann', 'Ben', 'Cal', 'Dee', 'ben 2']);
    expect(screen.queryByText(/Already added/)).not.toBeInTheDocument();
  });

  it('a duplicate typed in the single field stays there to be tweaked', async () => {
    const { user } = renderSetup(three);
    const input = screen.getByLabelText('Add a player');
    await user.type(input, 'Cal{Enter}');
    expect(screen.getByText("Already added: Cal. Try 'Cal 2'.", VISIBLE)).toBeInTheDocument();
    expect(input).toHaveValue('Cal');
  });

  it('toggling a gift off gives 3 players · 2 gifts, and Let\'s go is aria-disabled with the reason', async () => {
    const { user, store } = renderSetup(three);
    expect(letsGo()).not.toHaveAttribute('aria-disabled');

    const ben = rows()[1]!;
    const toggle = within(ben).getByRole('button', { name: 'Ben brought a gift' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);

    expect(within(rows()[1]!).getByRole('button', { name: 'Ben brought a gift' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('3 players · 2 gifts')).toBeInTheDocument();
    expect(screen.getByText('Add 1 more gift or remove a player.')).toBeInTheDocument();
    expect(letsGo()).toHaveAttribute('aria-disabled', 'true');
    expect(letsGo()).toHaveAccessibleDescription('Add 1 more gift');

    // Tapping it explains instead of starting.
    await user.click(letsGo());
    expect(store.getSnapshot().state.phase).toBe('setup');
    expect(screen.getByTestId('live-region')).toHaveTextContent('Add 1 more gift.');

    // "Add a spare gift" fixes it.
    await user.click(screen.getByRole('button', { name: 'Add a spare gift' }));
    expect(screen.getByText('3 players · 3 gifts')).toBeInTheDocument();
    expect(letsGo()).not.toHaveAttribute('aria-disabled');
  });

  it("Let's go is disabled with 1 player", () => {
    renderSetup([{ type: 'ADD_PLAYER', name: 'Ann' }]);
    expect(letsGo()).toHaveAttribute('aria-disabled', 'true');
    expect(letsGo()).toHaveAccessibleDescription('Add at least 2 players');
    expect(screen.queryByRole('button', { name: 'Show the order' })).not.toBeInTheDocument();
  });

  it('removes a player instantly with an Undo toast', async () => {
    const { user, store } = renderSetup(three);
    await user.click(within(rows()[0]!).getByRole('button', { name: 'Options for Ann' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove' }));

    expect(names(store.getSnapshot().state)).toEqual(['Ben', 'Cal']);
    expect(screen.getByText('2 players · 2 gifts')).toBeInTheDocument();
    expect(screen.getByText('Removed Ann')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(names(store.getSnapshot().state)).toEqual(['Ann', 'Ben', 'Cal']);
    expect(screen.getByText('3 players · 3 gifts')).toBeInTheDocument();
  });

  it('renames inline on Enter, and moves a player down from the menu', async () => {
    const { user, store } = renderSetup(three);
    await user.click(screen.getByRole('button', { name: 'Rename Ann' }));
    const field = screen.getByRole('textbox', { name: 'Rename Ann' });
    await user.clear(field);
    await user.type(field, 'Annie{Enter}');
    expect(names(store.getSnapshot().state)).toEqual(['Annie', 'Ben', 'Cal']);
    expect(screen.getByRole('button', { name: 'Rename Annie' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Options for Annie' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move down' }));
    expect(names(store.getSnapshot().state)).toEqual(['Ben', 'Annie', 'Cal']);
  });

  it('marks a player off-limits from the menu', async () => {
    const { user, store } = renderSetup(three);
    await user.click(screen.getByRole('button', { name: 'Options for Cal' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: "Don't steal from Cal" }));
    expect(store.getSnapshot().state.players.p3?.offLimits).toBe(true);
    expect(within(rows()[2]!).getByText('Off-limits')).toBeInTheDocument();
  });

  it('saves a wrapping description, which marks the bringer', async () => {
    const { user, store } = renderSetup(three);
    await user.click(screen.getByRole('button', { name: 'Options for Ben' }));
    await user.click(screen.getByRole('menuitem', { name: 'Wrapping description…' }));
    await user.type(screen.getByLabelText("How is Ben's gift wrapped?"), 'Big gold bag{Enter}');
    const gift = store.getSnapshot().state.gifts.g2;
    expect(gift?.wrapping).toBe('Big gold bag');
    expect(gift?.bringerId).toBe('p2');
    expect(within(rows()[1]!).getByText('Big gold bag')).toBeInTheDocument();
  });
});

describe('SetupScreen: order', () => {
  it('Shuffle uses a fresh seed and says who goes first', async () => {
    const { user, store } = renderSetup(three);
    await user.click(screen.getByRole('button', { name: 'Shuffle' }));

    const expected = seededShuffle(['p1', 'p2', 'p3'], 42);
    const state = store.getSnapshot().state;
    expect(state.order).toEqual(expected);
    const first = state.players[expected[0]!]?.name;
    expect(screen.getByText(`Shuffled. ${first} goes first.`, VISIBLE)).toBeInTheDocument();
    expect(rows().map((r) => within(r).getByRole('button', { name: /^Rename / }).textContent)).toEqual(names(state));
  });

  it('NumberDraw: tapping Cal, Ann, Ben gives the order Cal, Ann, Ben in one SET_ORDER', async () => {
    const { user, store } = renderSetup(three);
    await user.click(screen.getByRole('button', { name: 'We drew numbers' }));
    const panel = screen.getByRole('region', { name: 'Who has #1?' });
    const eventsBefore = store.getSnapshot().doc.events.length;

    await user.click(within(panel).getByRole('button', { name: 'Cal' }));
    expect(screen.getByRole('heading', { name: 'Who has #2?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ann' }));
    // Nothing dispatched mid-draw.
    expect(store.getSnapshot().doc.events.length).toBe(eventsBefore);
    await user.click(screen.getByRole('button', { name: 'Ben' }));

    expect(names(store.getSnapshot().state)).toEqual(['Cal', 'Ann', 'Ben']);
    expect(store.getSnapshot().doc.events.length).toBe(eventsBefore + 1);
    expect(store.getSnapshot().doc.events.at(-1)?.type).toBe('SET_ORDER');
    expect(screen.getByText('Order set. Cal goes first.', VISIBLE)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Who has/ })).not.toBeInTheDocument();
  });

  it('NumberDraw: Undo last, Fill the rest randomly, and Cancel', async () => {
    const { user, store } = renderSetup(setup4);
    const before = names(store.getSnapshot().state);

    await user.click(screen.getByRole('button', { name: 'We drew numbers' }));
    await user.click(screen.getByRole('button', { name: 'Dee' }));
    await user.click(screen.getByRole('button', { name: 'Undo last' }));
    expect(screen.getByRole('heading', { name: 'Who has #1?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(names(store.getSnapshot().state)).toEqual(before);
    expect(screen.getByRole('button', { name: 'We drew numbers' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'We drew numbers' }));
    await user.click(screen.getByRole('button', { name: 'Dee' }));
    await user.click(screen.getByRole('button', { name: 'Fill the rest randomly' }));
    const order = names(store.getSnapshot().state);
    expect(order[0]).toBe('Dee');
    expect([...order].sort()).toEqual(['Ann', 'Ben', 'Cal', 'Dee']);
  });
});

describe('SetupScreen: house rules', () => {
  async function openRules(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByText(/Freezes after/));
  }

  it('shows the rules summary from describeRules', () => {
    renderSetup(three);
    expect(screen.getByText('Freezes after 3 steals · Each gift once per turn · Final swap for Ann')).toBeInTheDocument();
  });

  it('choosing Speed round sets the freeze stepper to 2', async () => {
    const { user, store } = renderSetup(three);
    await openRules(user);
    const stepper = screen.getByRole('spinbutton', { name: 'Freeze after' });
    expect(stepper).toHaveAttribute('aria-valuenow', '3');

    await user.click(screen.getByRole('radio', { name: 'Speed round' }));
    expect(screen.getByRole('spinbutton', { name: 'Freeze after' })).toHaveAttribute('aria-valuenow', '2');
    expect(screen.getByRole('radio', { name: 'Speed round' })).toBeChecked();
    const rules = store.getSnapshot().state.rules;
    expect(rules).toMatchObject({ stealLimit: 2, maxStealsPerTurn: 1, finalRound: 'off' });
    expect(screen.getByText('Opened by 1 person, stolen 2 times: the 3rd holder keeps it.')).toBeInTheDocument();
  });

  it('the stealBack control is disabled while once-per-turn is on', async () => {
    const { user, store } = renderSetup(three);
    await openRules(user);
    const group = screen.getByRole('radiogroup', { name: 'No stealing back' });
    for (const radio of within(group).getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(screen.getByText('Already covered by "once per turn"')).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Each gift can be stolen only once per turn' }));
    expect(store.getSnapshot().state.rules.oncePerGiftPerTurn).toBe(false);
    for (const radio of within(group).getAllByRole('radio')) expect(radio).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'Custom' })).toBeChecked();

    await user.click(within(group).getByRole('radio', { name: 'Allowed' }));
    expect(store.getSnapshot().state.rules.stealBack).toBe('off');
  });

  it('warns when a chain could go on forever', async () => {
    const { user } = renderSetup(three);
    await openRules(user);
    await user.click(screen.getByRole('radio', { name: 'Chaos' }));
    expect(screen.queryByText('Without these limits a chain can go on forever.')).not.toBeInTheDocument();
    // Chaos keeps "no stealing back this turn", so chains still end; allowing steal-backs removes that.
    await user.click(screen.getByRole('radio', { name: 'Allowed' }));
    expect(screen.getByText('Without these limits a chain can go on forever.')).toBeInTheDocument();
  });

  it('price chips and the theme field commit without touching the preset', async () => {
    const { user, store } = renderSetup(three);
    await openRules(user);
    await user.click(screen.getByRole('radio', { name: '$30' }));
    expect(store.getSnapshot().state.rules.priceLimit).toBe('$30');

    await user.click(screen.getByRole('radio', { name: 'Other' }));
    const custom = screen.getByLabelText('Custom price limit');
    expect(custom).toHaveFocus();
    await user.type(custom, '$25{Enter}');
    expect(store.getSnapshot().state.rules.priceLimit).toBe('$25');

    const theme = screen.getByLabelText('Gift theme (optional)');
    await user.type(theme, '  Something cozy ');
    expect(store.getSnapshot().state.rules.theme).toBe('');
    await user.tab();
    expect(store.getSnapshot().state.rules.theme).toBe('Something cozy');
    expect(screen.getByRole('radio', { name: 'Classic' })).toBeChecked();
  });
});

describe('SetupScreen: start', () => {
  it("Let's go starts the game and routes to play", async () => {
    const { user, store } = renderSetup(three);
    await user.click(letsGo());
    expect(store.getSnapshot().state.phase).toBe('playing');
    expect(window.location.hash).toBe('#/play');
  });

  it('Show the order goes to the reveal', async () => {
    const { user } = renderSetup(three);
    await user.click(screen.getByRole('button', { name: 'Show the order' }));
    expect(window.location.hash).toBe('#/reveal');
  });

  it('commits the title on blur', async () => {
    const { user, store } = renderSetup(three);
    const title = screen.getByLabelText('Name this exchange');
    await user.type(title, 'Office Swap');
    expect(store.getSnapshot().state.title).toBe('');
    await act(async () => {
      title.blur();
    });
    expect(store.getSnapshot().state.title).toBe('Office Swap');
  });
});

// ---------------------------------------------------------------------------------------------
// Landing (§5.2)
// ---------------------------------------------------------------------------------------------

describe('LandingScreen', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '#/');
  });

  function renderLanding(events: readonly GameEvent[] = [], store?: GameStore) {
    const user = userEvent.setup();
    const view = renderWithStore(<LandingScreen />, { events, ...(store ? { store } : {}) });
    return { user, ...view };
  }

  it('starts a new exchange with the prefilled title', async () => {
    const { user, store } = renderLanding();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(greeting(new Date()));
    expect(screen.queryByRole('button', { name: /^Resume/ })).not.toBeInTheDocument();
    const title = screen.getByLabelText('Name it');
    expect(title).toHaveValue(`Holiday Swap ${new Date().getFullYear()}`);

    await user.clear(title);
    await user.type(title, 'Office Swap{Enter}');
    expect(store.getSnapshot().state.title).toBe('Office Swap');
    expect(window.location.hash).toBe('#/setup');
  });

  it('resumes a game in progress with a turn and wrapped count', async () => {
    const { user } = renderLanding(turnStart);
    const resume = screen.getByRole('button', { name: /Resume Office Swap/ });
    expect(resume).toHaveTextContent('Turn 1 of 4 · 4 still wrapped');
    await user.click(resume);
    expect(window.location.hash).toBe('#/play');
  });

  it('resumes setup with the player count', () => {
    renderLanding(setup4);
    expect(screen.getByRole('button', { name: /Resume Office Swap/ })).toHaveTextContent('Setting up · 4 players');
  });

  it('confirms before replacing a game in progress, archives it, and restores it from Past games', async () => {
    const { user, store } = renderLanding(turnStart);
    const oldId = store.getSnapshot().doc.id;

    await user.click(screen.getByRole('button', { name: 'Start' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Start a new exchange?' });
    expect(dialog).toHaveTextContent('"Office Swap" will be saved under Past games.');
    expect(store.getSnapshot().doc.id).toBe(oldId);
    await user.click(within(dialog).getByRole('button', { name: 'Start fresh' }));

    const snap = store.getSnapshot();
    expect(snap.doc.id).not.toBe(oldId);
    expect(snap.state.phase).toBe('setup');
    expect(snap.state.order).toEqual([]);
    expect(snap.state.title).toBe(`Holiday Swap ${new Date().getFullYear()}`);
    expect(window.location.hash).toBe('#/setup');

    // Back on Landing, the old game is under Past games.
    window.history.replaceState(null, '', '#/');
    const past = screen.getByRole('region', { name: 'Past games' });
    expect(within(past).getByText('Office Swap')).toBeInTheDocument();
    await user.click(within(past).getByRole('button', { name: 'Restore Office Swap' }));
    await user.click(within(screen.getByRole('alertdialog', { name: 'Restore Office Swap?' })).getByRole('button', { name: 'Restore' }));
    expect(store.getSnapshot().doc.id).toBe(oldId);
    expect(store.getSnapshot().state.phase).toBe('playing');
    expect(window.location.hash).toBe('#/play');
  });

  it("Use last year's crew carries names and rules, with this year's title", async () => {
    const year = new Date().getFullYear();
    setPrefs({
      lastCrew: {
        title: `Family Swap ${year - 1}`,
        rules: { ...DEFAULT_RULES, stealLimit: 2 },
        names: ['Ann', 'Ben', 'Cal'],
      },
    });
    const { user, store } = renderLanding();
    const card = screen.getByRole('button', { name: /Use last year's crew/ });
    expect(card).toHaveTextContent('3 people · Ann, Ben, Cal · Dirty Santa rules');
    await user.click(card);

    const state = store.getSnapshot().state;
    expect(names(state)).toEqual(['Ann', 'Ben', 'Cal']);
    expect(state.rules.stealLimit).toBe(2);
    expect(state.title).toBe(`Family Swap ${year}`);
    expect(window.location.hash).toBe('#/setup');
  });

  it('imports a backup file', async () => {
    const source = createGameStore({ storage: memoryStorage(), channel: null, lock: null });
    for (const e of turnStart) source.dispatch(e);
    const { user, store } = renderLanding();

    const file = new File([source.exportJson()], 'swap.json', { type: 'application/json' });
    await user.upload(screen.getByTestId('import-file'), file);
    await vi.waitFor(() => expect(store.getSnapshot().state.phase).toBe('playing'));
    expect(store.getSnapshot().state.title).toBe('Office Swap');
    expect(window.location.hash).toBe('#/play');
    expect(screen.getByText('Backup imported.')).toBeInTheDocument();
  });

  it('shows a load notice after a corrupt save', () => {
    const store = createGameStore({ storage: memoryStorage({ [GAME_KEY]: '{not json' }), channel: null, lock: null });
    renderLanding([], store);
    expect(screen.getByText(LOAD_NOTICE_TEXT.corrupt)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------------------------
// Order reveal (§5.4)
// ---------------------------------------------------------------------------------------------

describe('OrderReveal', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '#/reveal');
  });

  it('flips names in from last to first, and a tap skips to the end', () => {
    vi.useFakeTimers();
    try {
      renderWithStore(<OrderReveal />, { events: setup4 });
      const first = screen.getByText('First up:').parentElement!;
      const items = screen.getAllByRole('listitem', { hidden: true });
      expect(items.map((li) => li.textContent)).toEqual(['2BBen', '3CCal', '4DDee']);
      expect(items.every((li) => li.getAttribute('aria-hidden') === 'true')).toBe(true);

      act(() => {
        vi.advanceTimersByTime(350);
      });
      // Dee (last) arrives first.
      expect(items[2]).not.toHaveAttribute('aria-hidden');
      expect(items[0]).toHaveAttribute('aria-hidden', 'true');
      expect(first).toHaveAttribute('aria-hidden', 'true');

      act(() => {
        screen.getByText('Ben').click();
      });
      expect(first).not.toHaveAttribute('aria-hidden');
      expect(items.every((li) => !li.hasAttribute('aria-hidden'))).toBe(true);
      expect(screen.getByTestId('live-region')).toHaveTextContent('First up: Ann.');
      expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows everything at once under reduced motion', () => {
    setPrefs({ motion: 'reduce' });
    renderWithStore(<OrderReveal />, { events: setup4 });
    expect(screen.getByText('First up:').parentElement).not.toHaveAttribute('aria-hidden');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it("Let's go starts from the reveal; once started it offers Back to the game", async () => {
    const user = userEvent.setup();
    const { store, unmount } = renderWithStore(<OrderReveal />, { events: setup4 });
    await user.click(screen.getByRole('button', { name: "Let's go" }));
    expect(store.getSnapshot().state.phase).toBe('playing');
    expect(window.location.hash).toBe('#/play');
    unmount();

    renderWithStore(<OrderReveal />, { store });
    await user.click(screen.getByRole('button', { name: 'Back to the game' }));
    expect(window.location.hash).toBe('#/play');
  });
});

// ---------- QA fixes ----------

describe('SetupScreen: a half-finished number draw holds back "Let\'s go" (F4)', () => {
  it('is aria-disabled with "Finish the number draw (2 of 4 placed)", and a tap starts nothing', async () => {
    const { user, store } = renderSetup(setup4);
    await user.click(screen.getByRole('button', { name: 'We drew numbers' }));
    // Nothing placed yet: nothing to lose.
    expect(letsGo()).not.toHaveAttribute('aria-disabled');
    await user.click(screen.getByRole('button', { name: 'Dee' }));
    await user.click(screen.getByRole('button', { name: 'Cal' }));
    expect(letsGo()).toHaveAttribute('aria-disabled', 'true');
    expect(letsGo()).toHaveAccessibleDescription('Finish the number draw (2 of 4 placed)');

    await user.click(letsGo());
    expect(store.getSnapshot().state.phase).toBe('setup');
    expect(screen.getByRole('heading', { name: 'Who has #3?' })).toHaveFocus();

    // Finishing the draw frees it, with the drawn order.
    await user.click(screen.getByRole('button', { name: 'Fill the rest randomly' }));
    expect(letsGo()).not.toHaveAttribute('aria-disabled');
    expect(names(store.getSnapshot().state).slice(0, 2)).toEqual(['Dee', 'Cal']);
  });

  it('Undo last back to zero, or Cancel, frees it again', async () => {
    const { user } = renderSetup(setup4);
    await user.click(screen.getByRole('button', { name: 'We drew numbers' }));
    await user.click(screen.getByRole('button', { name: 'Dee' }));
    expect(letsGo()).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Undo last' }));
    expect(letsGo()).not.toHaveAttribute('aria-disabled');
    await user.click(screen.getByRole('button', { name: 'Dee' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(letsGo()).not.toHaveAttribute('aria-disabled');
  });
});

describe('NumberDraw: a quick double tap places one person (F29)', () => {
  it('ignores the second click of a double click (it would land on the chip that slid into place)', async () => {
    const { user } = renderSetup(setup4);
    await user.click(screen.getByRole('button', { name: 'We drew numbers' }));
    const ann = screen.getByRole('button', { name: 'Ann' });
    fireEvent.click(ann, { detail: 1 });
    // The chip under the finger is now Ben's.
    fireEvent.click(screen.getByRole('button', { name: 'Ben' }), { detail: 2 });
    expect(screen.getByRole('heading', { name: 'Who has #2?' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Numbers so far' })).getAllByRole('listitem')).toHaveLength(1);
  });

  it('ignores a touch tap right after a placement', async () => {
    const { user } = renderSetup(setup4);
    await user.click(screen.getByRole('button', { name: 'We drew numbers' }));
    const touch = (el: HTMLElement) => {
      const e = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
      Object.defineProperty(e, 'pointerType', { value: 'touch' });
      fireEvent(el, e);
    };
    touch(screen.getByRole('button', { name: 'Ann' }));
    touch(screen.getByRole('button', { name: 'Ben' }));
    expect(screen.getByRole('heading', { name: 'Who has #2?' })).toBeInTheDocument();
  });
});

describe('PlayerList: removal is announced, toggles have their own names (F39)', () => {
  it('announces "Removed Ben" with where Undo is', async () => {
    const { user } = renderSetup(three);
    const heard: string[] = [];
    const { subscribeAnnouncements } = await import('../../../hooks/useAnnounce');
    const off = subscribeAnnouncements((m) => heard.push(m));
    await user.click(screen.getByRole('button', { name: 'Options for Ben' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove' }));
    off();
    expect(heard).toContain('Removed Ben. Undo is in the notification.');
  });

  it('each gift toggle is named after its player', () => {
    renderSetup(three);
    expect(rows().map((r) => within(r).getByRole('button', { name: /brought a gift$/ }).getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/ brought a gift$/),
      expect.stringMatching(/ brought a gift$/),
      expect.stringMatching(/ brought a gift$/),
    ]);
    expect(screen.queryAllByRole('button', { name: 'Brought a gift' })).toHaveLength(0);
  });
});

describe('HouseRulesPanel: final-round help is worded by turns (F23)', () => {
  it('says "after everyone\'s had a turn", and what is excluded', () => {
    expect(finalRoundHelp('singleSwap', 'Ann')).toBe("After everyone's had a turn, Ann gets one swap (not frozen gifts or off-limits players).");
    expect(finalRoundHelp('singleSwap', 'Ann', false)).toBe("After everyone's had a turn, Ann gets one swap (not off-limits players).");
    expect(finalRoundHelp('chain', 'Ann')).toMatch(/^After everyone's had a turn, Ann swaps, then whoever lost a gift swaps/);
    expect(finalRoundHelp('off', 'Ann')).toBe("The game ends after the last person's turn.");
    for (const r of ['singleSwap', 'chain', 'off'] as const) {
      expect(finalRoundHelp(r, 'Ann')).not.toMatch(/every gift is open|last gift is opened|with anyone/);
    }
  });
});

describe('LandingScreen: a Past game with an impossible date (F19)', () => {
  it('lists it as "Date unknown" instead of crashing the page', async () => {
    const storage = memoryStorage();
    const old = createGameStore({ storage, channel: null, lock: null, now: () => 1e17 });
    for (const e of turnStart) old.dispatch(e);
    old.newGame();
    old.dispose();
    const store = createGameStore({ storage, channel: null, lock: null });
    renderWithStore(<LandingScreen />, { store });
    const past = screen.getByRole('region', { name: 'Past games' });
    expect(within(past).getByText('Date unknown')).toBeInTheDocument();
  });
});
