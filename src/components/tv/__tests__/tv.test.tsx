import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { narrateMove } from '../../../engine/narrate';
import type { GameEvent } from '../../../engine/types';
import { createGameStore } from '../../../store/gameStore';
import { reloadPrefs, setPrefs } from '../../../store/prefs';
import { createMemoryChannelHub } from '../../../store/sync';
import { doneWithExtras, midChainFrozen, setup4, turnStart } from '../../../test/fixtures';
import { memoryStorage } from '../../../test/memoryStorage';
import { renderWithStore } from '../../../test/renderWithStore';
import { densityIndex, TvScreen } from '../TvScreen';

const ALLOWED_BUTTONS = /^(Fullscreen|Exit fullscreen|Exit TV)$/;

/** Every gift has a wrapping description, so the TV has something to (not) leak. */
const describedGifts: readonly GameEvent[] = [
  { type: 'SET_TITLE', title: 'Office Swap' },
  { type: 'ADD_PLAYER', name: 'Ann', wrapping: 'striped box' },
  { type: 'ADD_PLAYER', name: 'Ben', wrapping: 'big gold bag' },
  { type: 'ADD_PLAYER', name: 'Cal', wrapping: 'tiny tin' },
  { type: 'START_GAME' },
  { type: 'OPEN', giftId: 'g2', label: 'Socks' },
];

function names(n: number): GameEvent[] {
  return Array.from({ length: n }, (_, i) => ({ type: 'ADD_PLAYER', name: `Player ${i + 1}` }) as GameEvent);
}

const originalMatchMedia = window.matchMedia;

function stubFullscreen(): void {
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    value: vi.fn(() => Promise.resolve()),
  });
}

function stubTouch(): void {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('pointer: coarse'),
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
}

beforeEach(() => {
  reloadPrefs();
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  delete (document as { fullscreenEnabled?: boolean }).fullscreenEnabled;
  delete (document.documentElement as { requestFullscreen?: unknown }).requestFullscreen;
  vi.restoreAllMocks();
});

describe('TvScreen', () => {
  it('renders no buttons other than Fullscreen', () => {
    stubFullscreen();
    renderWithStore(<TvScreen />, { events: midChainFrozen });
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Fullscreen']);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('offers only Exit TV on touch screens', () => {
    stubFullscreen();
    stubTouch();
    renderWithStore(<TvScreen />, { events: turnStart });
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Exit TV']);
  });

  it('has no other buttons in any phase', () => {
    for (const events of [setup4, turnStart, midChainFrozen, doneWithExtras]) {
      const view = renderWithStore(<TvScreen />, { events });
      for (const b of screen.queryAllByRole('button')) expect(b.textContent).toMatch(ALLOWED_BUTTONS);
      view.unmount();
    }
  });

  it('marks the actor row "UP NOW"', () => {
    renderWithStore(<TvScreen />, { events: turnStart });
    const board = screen.getByRole('list', { name: 'Who has what' });
    const current = within(board)
      .getAllByRole('listitem')
      .filter((li) => li.getAttribute('aria-current') === 'true');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Ann');
    expect(within(current[0] as HTMLElement).getByText('UP NOW')).toBeInTheDocument();
    expect(screen.getByText("Ann's up")).toBeInTheDocument();
  });

  it('shows the last move first in the ticker', () => {
    const { store } = renderWithStore(<TvScreen />, { events: midChainFrozen });
    const { state } = store.getSnapshot();
    const ticker = screen.getByRole('list', { name: 'Latest moves' });
    const lines = within(ticker).getAllByRole('listitem');
    expect(lines).toHaveLength(3);
    const last = state.moves.at(-1);
    expect(last).toBeDefined();
    expect(lines[0]).toHaveTextContent(narrateMove(state, last!));
    expect(lines[0]).toHaveTextContent('Dee took Socks from Cal. Frozen solid.');
    expect(lines[1]).toHaveTextContent(narrateMove(state, state.moves.at(-2)!));
  });

  it('never shows wrapped gift descriptions, in either board view or in setup', () => {
    const { unmount } = renderWithStore(<TvScreen />, { events: describedGifts });
    const leaks = /striped box|big gold bag|tiny tin/;
    expect(document.body.textContent).not.toMatch(leaks);
    fireEvent.keyDown(window, { key: 'g' });
    expect(screen.getByRole('list', { name: 'Opened gifts' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(leaks);
    unmount();

    renderWithStore(<TvScreen />, { events: describedGifts.slice(0, 4) });
    expect(screen.getByText('Getting ready…')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(leaks);
  });

  it('G switches between the player board and the gift grid', () => {
    renderWithStore(<TvScreen />, { events: midChainFrozen });
    expect(screen.getByRole('list', { name: 'Who has what' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'g' });
    expect(screen.queryByRole('list', { name: 'Who has what' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Opened gifts' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'G', shiftKey: false });
    expect(screen.getByRole('list', { name: 'Who has what' })).toBeInTheDocument();
  });

  it('updates when the follower store adopts a new doc from the host window', () => {
    const hub = createMemoryChannelHub();
    const host = createGameStore({ storage: memoryStorage(), channel: hub.create('host'), lock: null });
    for (const e of turnStart) expect(host.dispatch(e).ok).toBe(true);
    const tv = createGameStore({ storage: memoryStorage(), channel: hub.create('tv'), lock: null, wantsControl: false });
    expect(tv.getSnapshot().role).toBe('follower');

    renderWithStore(<TvScreen />, { store: tv });
    expect(screen.getByText("Ann's up")).toBeInTheDocument();

    act(() => {
      expect(host.dispatch({ type: 'OPEN', giftId: 'g1', label: 'Fondue set' }).ok).toBe(true);
    });
    expect(screen.getByText("Ben's up")).toBeInTheDocument();
    expect(screen.getAllByText('Fondue set').length).toBeGreaterThan(0);
    const ticker = screen.getByRole('list', { name: 'Latest moves' });
    expect(within(ticker).getAllByRole('listitem')[0]).toHaveTextContent('Ann opened Fondue set.');

    act(() => {
      expect(host.undo().ok).toBe(true);
    });
    expect(screen.getByText("Ann's up")).toBeInTheDocument();
    tv.dispose();
    host.dispose();
  });

  it('sets the TV display and density on <html> while mounted, and clears them after', () => {
    const root = document.documentElement;
    const { unmount } = renderWithStore(<TvScreen />, { events: turnStart });
    expect(root).toHaveAttribute('data-display', 'tv');
    expect(root).toHaveAttribute('data-density', 'roomy');
    expect(root).toHaveAttribute('data-tv-screen', 'dark');
    unmount();
    expect(root).not.toHaveAttribute('data-display');
    expect(root).not.toHaveAttribute('data-density');
  });

  it('steps density down for bigger groups', () => {
    const root = document.documentElement;
    let view = renderWithStore(<TvScreen />, { events: names(13) });
    expect(root).toHaveAttribute('data-density', 'cozy');
    view.unmount();
    view = renderWithStore(<TvScreen />, { events: [...names(20), { type: 'START_GAME' }] });
    expect(root).toHaveAttribute('data-density', 'compact');
    expect(screen.getByRole('list', { name: 'Who has what' })).toHaveAttribute('data-cols', '3');
    view.unmount();
  });

  it('follows the projector palette pref', () => {
    setPrefs({ tvScreen: 'light' });
    renderWithStore(<TvScreen />, { events: turnStart });
    expect(document.documentElement).toHaveAttribute('data-tv-screen', 'light');
  });

  it('shows the turn order while getting ready', () => {
    renderWithStore(<TvScreen />, { events: setup4 });
    expect(screen.getByText('Getting ready…')).toBeInTheDocument();
    expect(screen.getByText('Office Swap')).toBeInTheDocument();
    const order = screen.getByRole('list', { name: 'Turn order' });
    expect(within(order).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      '1AAnn',
      '2BBen',
      '3CCal',
      '4DDee',
    ]);
  });

  it('shows holdings and awards when the game is done', () => {
    renderWithStore(<TvScreen />, { events: doneWithExtras });
    expect(screen.getByText("That's a wrap.")).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Who has what' })).toHaveTextContent('Candle');
    expect(screen.getByRole('region', { name: 'Awards' })).toBeInTheDocument();
    expect(screen.getByText('Still under the tree: 1 gift')).toBeInTheDocument();
  });

  it('shows how many gifts are still wrapped and the house rules', () => {
    renderWithStore(<TvScreen />, { events: turnStart });
    expect(screen.getByText('4 still wrapped')).toBeInTheDocument();
    expect(screen.getByText(/Freezes after 3 steals/)).toBeInTheDocument();
  });

  it('F asks for fullscreen', () => {
    stubFullscreen();
    renderWithStore(<TvScreen />, { events: turnStart });
    fireEvent.keyDown(window, { key: 'f' });
    expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('shows the decision timer when the host turned it on', () => {
    setPrefs({ decisionTimerSec: 60 });
    renderWithStore(<TvScreen />, { events: turnStart });
    expect(screen.getByText('1:00')).toBeInTheDocument();
  });
});

// ---------- QA fixes ----------

describe('TV density counts columns, not just rows (F14)', () => {
  it('3 columns are at least cozy, and the done screen\'s awards column tightens one more step', () => {
    expect(densityIndex(4)).toBe(0); // roomy
    expect(densityIndex(10)).toBe(0); // 2 columns
    expect(densityIndex(11)).toBe(1); // 3 columns: cozy, not "H…" at 150%
    expect(densityIndex(12)).toBe(1);
    expect(densityIndex(12, 3, true)).toBe(2); // done: awards take a column
    expect(densityIndex(10, 2, true)).toBe(0);
    expect(densityIndex(20)).toBe(2);
    expect(densityIndex(20, 3, true)).toBe(2); // never past compact
  });

  it('a 12-player TV board starts cozy', () => {
    renderWithStore(<TvScreen />, { events: [...names(12), { type: 'START_GAME' }] });
    expect(document.documentElement).toHaveAttribute('data-density', 'cozy');
  });
});
