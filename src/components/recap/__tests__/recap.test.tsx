import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AWARD_TITLES, computeAwards, recapText } from '../../../engine/stats';
import type { GameEvent } from '../../../engine/types';
import { COPY } from '../../../lib/copy';
import { createGameStore } from '../../../store/gameStore';
import { reloadPrefs } from '../../../store/prefs';
import { createMemoryChannelHub } from '../../../store/sync';
import { doneWithExtras, setup4 } from '../../../test/fixtures';
import { memoryStorage } from '../../../test/memoryStorage';
import { renderWithStore } from '../../../test/renderWithStore';
import { RecapScreen } from '../RecapScreen';
import { gameDate, shortDateLabel } from '../recapFormat';

/** Ann leaves holding Socks; Ben, Cal and Dee play on; Ben keeps in the final. */
const doneWithLeaver: readonly GameEvent[] = [
  ...setup4,
  { type: 'START_GAME' },
  { type: 'OPEN', giftId: 'g1', label: 'Socks' },
  { type: 'REMOVE_PLAYER', playerId: 'p1' },
  { type: 'OPEN', giftId: 'g2', label: 'Mug' },
  { type: 'OPEN', giftId: 'g3', label: 'Candle' },
  { type: 'OPEN', giftId: 'g4', label: 'Book' },
  { type: 'FINAL_KEEP' },
];

/** Ann's gift (g1, "red bag") has a known bringer; Ben opens it. */
const doneWithBringer: readonly GameEvent[] = [
  { type: 'SET_TITLE', title: 'Book Club' },
  { type: 'ADD_PLAYER', name: 'Ann', wrapping: 'red bag' },
  { type: 'ADD_PLAYER', name: 'Ben' },
  { type: 'START_GAME' },
  { type: 'OPEN', giftId: 'g2', label: 'Mug' },
  { type: 'OPEN', giftId: 'g1', label: 'Scarf' },
  { type: 'FINAL_KEEP' },
];

/** Four players, no steals, no final swap: four Steadfast winners is too many, so no awards at all. */
const doneNoAwards: readonly GameEvent[] = [
  ...setup4,
  { type: 'SET_RULES', rules: { finalRound: 'off' } },
  { type: 'START_GAME' },
  { type: 'OPEN', giftId: 'g1', label: 'Socks' },
  { type: 'OPEN', giftId: 'g2', label: 'Mug' },
  { type: 'OPEN', giftId: 'g3', label: 'Candle' },
  { type: 'OPEN', giftId: 'g4', label: 'Book' },
];

function holdingsList() {
  const section = screen.getByRole('region', { name: 'Who went home with what' });
  return within(section).getAllByRole('list')[0] as HTMLElement;
}

beforeEach(() => {
  reloadPrefs();
  history.replaceState(null, '', '#/recap');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RecapScreen', () => {
  it('opens with the wrap-up header, title and date', () => {
    renderWithStore(<RecapScreen />, { events: doneWithExtras });
    expect(screen.getByRole('heading', { level: 1, name: "That's a wrap." })).toBeInTheDocument();
    expect(screen.getByText('Family Swap')).toBeInTheDocument();
    expect(document.querySelector('time')).not.toBeNull();
  });

  it('lists who went home with what, with steal counts and the leftover gift', () => {
    renderWithStore(<RecapScreen />, { events: doneWithExtras });
    const rows = within(holdingsList()).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Ann');
    expect(rows[0]).toHaveTextContent('Candle');
    expect(rows[0]).toHaveTextContent('stolen 1×');
    expect(rows[1]).toHaveTextContent('Ben');
    expect(rows[1]).toHaveTextContent('Socks');
    expect(rows[1]).toHaveTextContent('stolen 1×');
    expect(rows[2]).toHaveTextContent('Cal');
    expect(rows[2]).toHaveTextContent('Mug');
    expect(rows[2]).not.toHaveTextContent('stolen');

    const leftovers = screen.getByRole('region', { name: 'Still under the tree' });
    expect(leftovers).toHaveTextContent('Gift #4 (big gold bag)');
  });

  it('marks players who went home early', () => {
    renderWithStore(<RecapScreen />, { events: doneWithLeaver });
    const rows = within(holdingsList()).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    const ann = rows.find((r) => r.textContent?.includes('Ann'));
    expect(ann).toHaveTextContent(COPY.wentHomeEarly);
    expect(ann).toHaveTextContent('Socks');
    expect(screen.queryByRole('region', { name: 'Still under the tree' })).toBeNull();
  });

  it('renders the awards that apply and omits the rest', () => {
    const { store } = renderWithStore(<RecapScreen />, { events: doneWithExtras });
    const awards = computeAwards(store.getSnapshot().state);
    expect(awards.length).toBeGreaterThan(0);
    const section = screen.getByRole('region', { name: 'Awards' });
    for (const a of awards) {
      expect(within(section).getByRole('heading', { name: a.title })).toBeInTheDocument();
      expect(section).toHaveTextContent(a.winners.join(', '));
      expect(section).toHaveTextContent(a.detail);
    }
    const shown = new Set(awards.map((a) => a.title));
    for (const title of Object.values(AWARD_TITLES)) {
      if (!shown.has(title)) expect(within(section).queryByText(title)).toBeNull();
    }
  });

  it('omits the awards section entirely when nobody qualifies', () => {
    const { store } = renderWithStore(<RecapScreen />, { events: doneNoAwards });
    expect(computeAwards(store.getSnapshot().state)).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Awards' })).toBeNull();
  });

  it('Copy summary writes recapText to the clipboard and confirms', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    const { store } = renderWithStore(<RecapScreen />, { events: doneWithExtras });
    const { state, doc } = store.getSnapshot();
    const expected = recapText(state, shortDateLabel(gameDate(state, doc)));

    await user.click(screen.getByRole('button', { name: 'Copy summary' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expected));
    expect(expected).toContain('Family Swap');
    // Shown as a toast and also spoken through the live region.
    expect((await screen.findAllByText(COPY.copiedSummary)).length).toBe(2);
  });

  it('hides Share without the Web Share API', () => {
    renderWithStore(<RecapScreen />, { events: doneWithExtras });
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Download game (JSON)' })).toBeInTheDocument();
  });

  it('Share hands the summary to the Web Share API where it exists', async () => {
    const share = vi.fn((_data: ShareData) => Promise.resolve());
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: share });
    try {
      const user = userEvent.setup();
      const { store } = renderWithStore(<RecapScreen />, { events: doneWithExtras });
      const { state, doc } = store.getSnapshot();
      await user.click(screen.getByRole('button', { name: 'Share' }));
      await waitFor(() =>
        expect(share).toHaveBeenCalledWith({ title: 'Family Swap', text: recapText(state, shortDateLabel(gameDate(state, doc))) }),
      );
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });

  it('hides "Who brought it?" when no bringer is known', () => {
    renderWithStore(<RecapScreen />, { events: doneWithExtras });
    expect(screen.queryByRole('switch', { name: 'Who brought it?' })).toBeNull();
    expect(screen.queryByText(/From:/)).toBeNull();
  });

  it('shows "From:" tags for known bringers once "Who brought it?" is on', async () => {
    const user = userEvent.setup();
    renderWithStore(<RecapScreen />, { events: doneWithBringer });
    const toggle = screen.getByRole('switch', { name: 'Who brought it?' });
    expect(screen.queryByText(/From:/)).toBeNull();

    await user.click(toggle);

    const tags = screen.getAllByText(/^From: /);
    expect(tags).toHaveLength(1);
    expect(tags[0]).toHaveTextContent('From: Ann');
    const ben = within(holdingsList())
      .getAllByRole('listitem')
      .find((r) => r.textContent?.includes('Ben'));
    expect(ben).toHaveTextContent('Scarf');
    expect(ben).toHaveTextContent('From: Ann');
  });

  it('a post-game trade swaps two gifts and can be undone', async () => {
    const user = userEvent.setup();
    const { store } = renderWithStore(<RecapScreen />, { events: doneWithExtras });

    await user.click(screen.getByRole('button', { name: 'Post-game trade' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post-game trade' });
    await user.selectOptions(within(dialog).getByLabelText('Trade'), 'g3'); // Candle · Ann
    await user.selectOptions(within(dialog).getByLabelText('For'), 'g2'); // Mug · Cal
    expect(dialog).toHaveTextContent('Ann gets Mug. Cal gets Candle.');
    await user.click(within(dialog).getByRole('button', { name: 'Trade gifts' }));

    expect(screen.queryByRole('dialog', { name: 'Post-game trade' })).toBeNull();
    const { state } = store.getSnapshot();
    expect(state.gifts.g2?.holderId).toBe('p1');
    expect(state.gifts.g3?.holderId).toBe('p3');
    expect(state.moves.at(-1)?.kind).toBe('trade');
    const rows = within(holdingsList()).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Mug');

    await user.click(await screen.findByRole('button', { name: COPY.undo }));
    expect(store.getSnapshot().state.gifts.g3?.holderId).toBe('p1');
  });

  it('the trade button explains itself until a second gift is picked', async () => {
    const user = userEvent.setup();
    const { store } = renderWithStore(<RecapScreen />, { events: doneWithExtras });
    await user.click(screen.getByRole('button', { name: 'Post-game trade' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post-game trade' });
    const submit = within(dialog).getByRole('button', { name: 'Trade gifts' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).toHaveAccessibleDescription('Pick a second gift.');
    const before = store.getSnapshot().doc.rev;
    await user.click(submit);
    expect(store.getSnapshot().doc.rev).toBe(before);
  });

  it('"Play again with this crew" confirms, then starts setup with the same names', async () => {
    const user = userEvent.setup();
    const { store } = renderWithStore(<RecapScreen />, { events: doneWithExtras });
    await user.click(screen.getByRole('button', { name: 'Play again with this crew' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Play again with this crew?' });
    await user.click(within(confirm).getByRole('button', { name: 'Start setup' }));

    const { state } = store.getSnapshot();
    expect(state.phase).toBe('setup');
    expect(state.order.map((id) => state.players[id]?.name)).toEqual(['Ann', 'Ben', 'Cal']);
    expect(location.hash).toBe('#/setup');
  });

  it('"Back to board" goes to play', async () => {
    const user = userEvent.setup();
    renderWithStore(<RecapScreen />, { events: doneWithExtras });
    await user.click(screen.getByRole('button', { name: 'Back to board' }));
    expect(location.hash).toBe('#/play');
  });

  it('shows the timeline of every move', async () => {
    const user = userEvent.setup();
    renderWithStore(<RecapScreen />, { events: doneWithExtras });
    await user.click(screen.getByText('Every move, in order'));
    expect(screen.getByText('Ann swapped Mug for Candle with Cal.')).toBeInTheDocument();
  });

  it('is calm before the game ends', () => {
    renderWithStore(<RecapScreen />, { events: setup4 });
    expect(screen.getByText('The recap is ready when the game ends.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy summary' })).toBeNull();
  });

  it('a follower window can copy but not trade or start a new game', () => {
    const hub = createMemoryChannelHub();
    const host = createGameStore({ storage: memoryStorage(), channel: hub.create('host'), lock: null });
    for (const e of doneWithExtras) expect(host.dispatch(e).ok).toBe(true);
    const follower = createGameStore({ storage: memoryStorage(), channel: hub.create('tv'), lock: null, wantsControl: false });
    expect(follower.getSnapshot().role).toBe('follower');
    expect(follower.getSnapshot().state.phase).toBe('done');

    renderWithStore(<RecapScreen />, { store: follower });
    expect(screen.getByRole('button', { name: 'Copy summary' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Post-game trade' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play again with this crew' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to board' })).toBeInTheDocument();
  });
});

// ---------- QA fixes ----------

describe('dates from a damaged save never crash a screen (F19)', () => {
  it('the formatters fall back on out-of-range times', async () => {
    const { formatDateSafe, isoDate, longDateLabel, backupFilename, UNKNOWN_DATE } = await import('../recapFormat');
    expect(shortDateLabel(1e17)).toBe(UNKNOWN_DATE);
    expect(longDateLabel(Number.NaN)).toBe(UNKNOWN_DATE);
    expect(formatDateSafe(new Intl.DateTimeFormat('en-US'), -9e15)).toBe(UNKNOWN_DATE);
    expect(isoDate(1e17)).toBeUndefined();
    expect(backupFilename('Office Swap', 1e17)).toBe('white-elephant-office-swap-undated.json');
    expect(shortDateLabel(Date.UTC(2026, 11, 18, 12), Date.UTC(2026, 0, 1))).toMatch(/18/);
  });

  it('RecapScreen renders a game stamped at 1e17 instead of throwing', () => {
    const store = createGameStore({ storage: memoryStorage(), channel: null, lock: null, now: () => 1e17 });
    renderWithStore(<RecapScreen />, { store, events: doneWithExtras });
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Date unknown')).toBeInTheDocument();
  });
});
