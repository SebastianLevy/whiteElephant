import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { replay } from '../../../engine/replay';
import type { GameDoc, GameEvent } from '../../../engine/types';
import { subscribeAnnouncements } from '../../../hooks/useAnnounce';
import { isApplePlatform } from '../../../hooks/useHotkeys';
import { setPrefs } from '../../../store/prefs';
import { finalRound, midChainFrozen, setup4 as setup4Events, turnStart } from '../../../test/fixtures';
import { renderWithStore } from '../../../test/renderWithStore';
import { MoveTimeline } from '../../game/MoveTimeline';
import { PlayerBoard } from '../../game/PlayerBoard';
import { PlayScreen, rewindTarget } from '../PlayScreen';
import { SettingsSheet } from '../SettingsSheet';

// ---------- helpers ----------

function renderPlay(events: readonly GameEvent[]) {
  return renderWithStore(<PlayScreen />, { events });
}

function banner() {
  return screen.getByTestId('turn-banner');
}

function bannerName(): string {
  return within(banner()).getByRole('heading').textContent ?? '';
}

function board() {
  return screen.getByRole('list', { name: 'Who has what' });
}

function toasts() {
  return screen.getByRole('region', { name: 'Notifications' });
}

const undoKeys = () => (isApplePlatform() ? '{Meta>}z{/Meta}' : '{Control>}z{/Control}');

/** 8 players, 7 gifts opened (Socks…Tea by Ann…Gus); Hal is up; Ann is off-limits. */
const bigTable: readonly GameEvent[] = [
  ...['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal'].map((name): GameEvent => ({ type: 'ADD_PLAYER', name })),
  { type: 'START_GAME' },
  ...['Socks', 'Mug', 'Candle', 'Book', 'Scarf', 'Puzzle', 'Tea'].map(
    (label, i): GameEvent => ({ type: 'OPEN', giftId: `g${i + 1}`, label }),
  ),
  { type: 'SET_OFF_LIMITS', playerId: 'p1', offLimits: true },
];

let messages: string[] = [];
let unsubscribe: () => void = () => {};
beforeEach(() => {
  messages = [];
  unsubscribe = subscribeAnnouncements((m) => messages.push(m));
});
afterEach(() => unsubscribe());

// ---------- §8.4 play ----------

describe('PlayScreen: banner and opening', () => {
  it('names who is up and who is on deck', () => {
    renderPlay(turnStart);
    expect(bannerName()).toBe("Ann's up");
    expect(within(banner()).getByText('Next: Ben, then Cal')).toBeInTheDocument();
    expect(within(banner()).getByText('Turn 1 of 4')).toBeInTheDocument();
  });

  it('opens a gift with one tap and asks what it was, without blocking', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    expect(bannerName()).toBe("Ben's up");
    expect(screen.getByRole('textbox', { name: 'What did Ann open?' })).toBeInTheDocument();
    // The ActionBar is still live while the prompt is up.
    expect(screen.getByRole('button', { name: 'Open a gift' })).not.toHaveAttribute('aria-disabled');
  });

  it('names the gift from the prompt: "Socks" + Enter shows on the board', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    await user.type(screen.getByRole('textbox', { name: 'What did Ann open?' }), 'Socks{Enter}');
    expect(within(board()).getByText('Socks')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'What did Ann open?' })).not.toBeInTheDocument();
    expect(store.getSnapshot().state.gifts.g1?.label).toBe('Socks');
    // A single EDIT_GIFT on top of the OPEN.
    expect(store.getSnapshot().doc.events.at(-1)?.type).toBe('EDIT_GIFT');
  });

  it('"Later" leaves the gift as "Mystery gift #1" with a Name it badge', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    await user.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByRole('textbox', { name: 'What did Ann open?' })).not.toBeInTheDocument();
    expect(within(board()).getByText('Mystery gift #1')).toBeInTheDocument();
    expect(within(board()).getByText('Name it')).toBeInTheDocument();
  });

  it('a double click on Open opens only once', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay(turnStart);
    await user.dblClick(screen.getByRole('button', { name: 'Open a gift' }));
    const s = store.getSnapshot().state;
    expect(s.moves.filter((m) => m.kind === 'open')).toHaveLength(1);
    expect(bannerName()).toBe("Ben's up");
  });

  it('a stale dispatch from an old render is dropped silently', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay(turnStart);
    const open = screen.getByRole('button', { name: 'Open a gift' });
    // Someone else moves the game on before React re-renders this button's handler.
    act(() => {
      store.dispatch({ type: 'OPEN', giftId: 'g2' });
    });
    await user.click(open);
    expect(store.getSnapshot().state.moves.filter((m) => m.kind === 'open')).toHaveLength(2);
    expect(within(toasts()).queryByText(/already handled/i)).not.toBeInTheDocument();
  });

  it('shows the WrappedPicker when wrapping descriptions exist, with a gentle own-gift note', async () => {
    const user = userEvent.setup();
    renderPlay([
      { type: 'ADD_PLAYER', name: 'Ann', wrapping: 'Gold bag' },
      { type: 'ADD_PLAYER', name: 'Ben', wrapping: 'Striped box' },
      { type: 'START_GAME' },
    ]);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    const dialog = screen.getByRole('dialog', { name: 'Open a gift for Ann' });
    expect(within(dialog).getByText('Ann brought this one')).toBeInTheDocument();
    expect(within(dialog).getByText('Striped box')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Any gift' }));
    expect(bannerName()).toBe("Ben's up");
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('PlayScreen: stealing', () => {
  it('Steal is aria-disabled with the reason when nothing is opened, and a tap explains', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    const steal = screen.getByRole('button', { name: 'Steal' });
    expect(steal).toHaveAttribute('aria-disabled', 'true');
    expect(steal).toHaveAccessibleDescription('Nothing to steal yet. Open one!');
    await user.click(steal);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(toasts()).getByText('Nothing to steal yet. Open one!')).toBeInTheDocument();
    expect(messages).toContain('Nothing to steal yet. Open one!');
  });

  it('lists legal gifts first, filters, steals on tap, and the victim banner says "not {gift}"', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay(bigTable);
    expect(bannerName()).toBe("Hal's up");
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    const dialog = screen.getByRole('dialog', { name: 'Steal for Hal' });

    const rows = within(dialog)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? '')
      .filter((n) => n.startsWith('Steal ') || n.includes('unavailable'));
    expect(rows).toHaveLength(7);
    expect(rows.slice(0, 6).every((n) => n.startsWith('Steal '))).toBe(true);
    expect(rows[6]).toBe('Socks, unavailable: Ann is off-limits');
    expect(within(dialog).getByText("Can't be taken right now")).toBeInTheDocument();
    expect(within(dialog).getByText('Ann is off-limits')).toBeInTheDocument();

    const filter = within(dialog).getByRole('searchbox', { name: 'Filter gifts' });
    await user.type(filter, 'mug');
    expect(within(dialog).getByRole('button', { name: 'Steal Mug from Ben' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Steal Candle from Cal' })).not.toBeInTheDocument();
    await user.clear(filter);
    await user.type(filter, 'cal');
    expect(within(dialog).getByRole('button', { name: 'Steal Candle from Cal' })).toBeInTheDocument();
    await user.clear(filter);

    await user.click(within(dialog).getByRole('button', { name: 'Steal Mug from Ben' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getSnapshot().state.gifts.g2?.holderId).toBe('p8');
    expect(bannerName()).toBe('Ben, your move');
    expect(within(banner()).getByText(/not Mug/)).toBeInTheDocument();
  });

  it('after a steal the banner still names who acts; the drama is in the overline', async () => {
    const user = userEvent.setup();
    renderPlay([...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }]);
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    await user.click(screen.getByRole('button', { name: 'Steal Socks from Ann' }));
    expect(bannerName()).toBe('Ann, your move');
    expect(within(banner()).getByText(/Ben took Socks\.$/)).toBeInTheDocument();
    expect(within(banner()).getByText(/not Socks/)).toBeInTheDocument();
    expect(within(toasts()).getByText(/Ben took Socks from Ann/)).toBeInTheDocument();
  });

  it('a tap on a frozen gift says "Ho-ho-hold on"', async () => {
    const user = userEvent.setup();
    renderPlay(midChainFrozen);
    expect(bannerName()).toBe('Cal, your move');
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    const frozen = screen.getByRole('button', { name: "Socks, unavailable: Frozen · can't be stolen" });
    expect(frozen).toHaveAttribute('aria-disabled', 'true');
    await user.click(frozen);
    // Said inside the sheet (a toast would be painted under the modal and be inert), not as a toast.
    const dialog = screen.getByRole('dialog', { name: 'Steal for Cal' });
    expect(within(dialog).getByRole('status')).toHaveTextContent("Ho-ho-hold on, that one's frozen.");
    expect(within(dialog).getByText("Ho-ho-hold on, that one's frozen.", { ignore: '[role="status"]' })).toBeInTheDocument();
    expect(within(toasts()).queryByText("Ho-ho-hold on, that one's frozen.")).not.toBeInTheDocument();
  });

  it('GiftDetailSheet offers "{actor} steals this" for a legal target', async () => {
    const user = userEvent.setup();
    renderPlay([...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }]);
    await user.click(within(board()).getByRole('button', { name: /Socks/ }));
    const dialog = screen.getByRole('dialog', { name: 'Socks' });
    expect(within(dialog).getByText('Opened by Ann')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ben steals this' }));
    expect(bannerName()).toBe('Ann, your move');
  });
});

describe('PlayScreen: undo', () => {
  const afterSteal: readonly GameEvent[] = [
    ...turnStart,
    { type: 'OPEN', giftId: 'g1', label: 'Socks' },
    { type: 'STEAL', giftId: 'g1' },
  ];

  it('Undo names the exact move, restores the banner, and undoing a steal shows no steal effect or toast', async () => {
    const user = userEvent.setup();
    renderPlay(afterSteal);
    expect(bannerName()).toBe('Ann, your move');
    const undo = screen.getByRole('button', { name: 'Undo: Ben took Socks from Ann (1/3)' });
    await user.click(undo);
    expect(bannerName()).toBe("Ben's up");
    expect(within(toasts()).queryByText(/took/)).not.toBeInTheDocument();
    expect(within(banner()).queryByText(/took/)).not.toBeInTheDocument();
    expect(messages).toEqual(["Undone. Ben's up: open a gift or steal."]);
  });

  it('Cmd/Ctrl+Z undoes', async () => {
    const user = userEvent.setup();
    renderPlay([...turnStart, { type: 'OPEN', giftId: 'g1' }]);
    expect(bannerName()).toBe("Ben's up");
    await user.keyboard(undoKeys());
    expect(bannerName()).toBe("Ann's up");
  });

  it("Undo by other means also clears that move's Undo toast", async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    expect(within(toasts()).getByText('Ann opened a gift')).toBeInTheDocument();
    await user.keyboard(undoKeys());
    expect(bannerName()).toBe("Ann's up");
    expect(within(toasts()).queryByText('Ann opened a gift')).not.toBeInTheDocument();
  });

  it('Undo stops at the start of the game', () => {
    renderPlay(turnStart);
    const undo = screen.getByRole('button', { name: 'Nothing to undo' });
    expect(undo).toHaveAttribute('aria-disabled', 'true');
  });

  it('the toast Undo takes back the move it announced', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    const toast = within(toasts()).getByText('Ann opened a gift').closest('li');
    expect(toast).not.toBeNull();
    await user.click(within(toast as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect(bannerName()).toBe("Ann's up");
  });

  it('rewinds from History behind a confirm', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay([
      ...turnStart,
      { type: 'OPEN', giftId: 'g1', label: 'Socks' },
      { type: 'OPEN', giftId: 'g2', label: 'Mug' },
    ]);
    expect(bannerName()).toBe("Cal's up");
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'History' }));
    const drawer = screen.getByRole('dialog', { name: 'History' });
    expect(within(drawer).getByRole('heading', { name: 'Turn 1' })).toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Ann opened Socks.' }));
    await user.click(within(drawer).getByRole('button', { name: 'Rewind to here' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Rewind to after this move?' });
    expect(within(confirm).getByText('You can redo.')).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Rewind' }));
    expect(bannerName()).toBe("Ben's up");
    expect(store.getSnapshot().canRedo).toBe(true);
  });
});

describe('PlayScreen: final round', () => {
  it('offers Keep and Swap; a swap ends the game', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay(finalRound);
    expect(bannerName()).toBe('Ann, final swap?');
    expect(screen.getByRole('button', { name: 'Keep Mug' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Swap' }));
    const dialog = screen.getByRole('dialog', { name: 'Swap for Ann' });
    expect(within(dialog).getByRole('button', { name: "Socks, unavailable: Frozen · can't be stolen" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Swap Candle from Ben' }));
    expect(store.getSnapshot().state.phase).toBe('done');
    expect(bannerName()).toBe("That's a wrap.");
    expect(screen.getByRole('button', { name: 'See the recap' })).toBeInTheDocument();
  });

  it('Keep ends the game too', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay(finalRound);
    await user.click(screen.getByRole('button', { name: 'Keep Mug' }));
    expect(store.getSnapshot().state.phase).toBe('done');
  });
});

describe('PlayScreen: announcements', () => {
  it('the LiveRegion gets one message per move', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    expect(messages).toEqual(["Ann opened Mystery gift #1. Ben's up: open a gift or steal."]);
    await user.click(screen.getByRole('button', { name: 'Later' }));
    expect(messages).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    await user.click(screen.getByRole('button', { name: 'Steal Mystery gift #1 from Ann' }));
    expect(messages).toEqual([
      "Ann opened Mystery gift #1. Ben's up: open a gift or steal.",
      'Ben took Mystery gift #1 from Ann (1/3). Ann, your move.',
    ]);
    expect(screen.getByTestId('live-region')).toHaveTextContent('Ben took Mystery gift #1 from Ann (1/3). Ann, your move.');
  });

  it('nothing is announced for what was already on screen', () => {
    renderPlay(midChainFrozen);
    expect(messages).toEqual([]);
  });
});

describe('PlayScreen: overflow actions', () => {
  it('someone leaving with a gift goes home with it', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay([...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }]);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: "Someone's leaving…" }));
    const sheet = screen.getByRole('dialog', { name: "Who's leaving?" });
    await user.click(within(sheet).getByRole('button', { name: /Ann/ }));
    const confirm = screen.getByRole('alertdialog', { name: 'Ann is heading home?' });
    await user.click(within(confirm).getByRole('button', { name: 'Head home' }));
    expect(within(board()).getByText('Went home with Socks')).toBeInTheDocument();
    expect(store.getSnapshot().state.gifts.g1?.wentHome).toBe(true);
  });

  it('re-adding the name of someone who left explains why it is taken (F28)', async () => {
    const user = userEvent.setup();
    renderPlay([...turnStart, { type: 'REMOVE_PLAYER', playerId: 'p4' }]);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Someone just arrived' }));
    const sheet = screen.getByRole('dialog', { name: 'Someone just arrived' });
    await user.type(within(sheet).getByLabelText('Name'), 'Dee');
    await user.click(within(sheet).getByRole('button', { name: 'Add Dee' }));
    expect(within(sheet).getByText('Dee left the game earlier. Use a different name (e.g. "Dee 2").')).toBeInTheDocument();
  });

  it('a late arrival joins at the end; a duplicate name suggests another', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Someone just arrived' }));
    const sheet = screen.getByRole('dialog', { name: 'Someone just arrived' });
    const name = within(sheet).getByLabelText('Name');
    await user.type(name, 'Ann');
    await user.click(within(sheet).getByRole('button', { name: 'Add Ann' }));
    expect(within(sheet).getByText("Already in the game: Ann. Try 'Ann 2'.")).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Zoe{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(board()).getByText('Zoe')).toBeInTheDocument();
    expect(within(toasts()).getByText('Welcome, Zoe! Zoe goes last.')).toBeInTheDocument();
  });

  it('"A gift just arrived" adds a wrapped gift in two taps', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'A gift just arrived' }));
    expect(store.getSnapshot().state.giftOrder).toHaveLength(5);
  });

  it('"Not here? Skip for now" defers the turn', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Not here? Skip for now' }));
    expect(bannerName()).toBe("Ben's up");
  });

  it('Presenter mode puts the TV palette on <html> while Play is mounted', async () => {
    const user = userEvent.setup();
    const view = renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Presenter mode' }));
    expect(document.documentElement).toHaveAttribute('data-display', 'tv');
    expect(document.documentElement).toHaveAttribute('data-presenter');
    expect(screen.getByText('UP NOW')).toBeInTheDocument();
    view.unmount();
    expect(document.documentElement).not.toHaveAttribute('data-display');
    expect(document.documentElement).not.toHaveAttribute('data-presenter');
    setPrefs({ presenter: false });
  });

  it('shows the decision timer when the pref is on', () => {
    setPrefs({ decisionTimerSec: 60 });
    renderPlay(turnStart);
    expect(within(banner()).getByRole('button', { name: /Decision timer, 1:00 left/ })).toBeInTheDocument();
    setPrefs({ decisionTimerSec: null });
  });
});

// ---------- game/* components ----------

describe('PlayerBoard', () => {
  it('marks the actor and the turn owner mid-chain', () => {
    const { state } = replay(midChainFrozen.map((e, i) => ({ ...e, at: i })));
    render(<PlayerBoard state={state} />);
    const actorRow = screen.getAllByRole('listitem').find((li) => li.getAttribute('aria-current') === 'true');
    expect(actorRow).toHaveTextContent('Cal');
    expect(actorRow).toHaveTextContent('Up now');
    expect(screen.getByText('Turn 4')).toBeInTheDocument();
  });

  it('on TV: "UP NOW", the FROZEN pill, and no buttons', () => {
    const { state } = replay(finalRound.map((e, i) => ({ ...e, at: i })));
    render(<PlayerBoard state={state} size="tv" dimIneligible onGiftClick={() => {}} />);
    expect(screen.getByText('UP NOW')).toBeInTheDocument();
    expect(screen.getByText('FROZEN')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('MoveTimeline', () => {
  it('groups moves by turn and reads them back', () => {
    const { state } = replay(finalRound.map((e, i) => ({ ...e, at: i })));
    render(<MoveTimeline state={state} />);
    expect(screen.getByRole('heading', { name: 'Turn 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Turn 4' })).toBeInTheDocument();
    expect(screen.getByText('Ann opened Socks.')).toBeInTheDocument();
    expect(screen.getByText('Dee took Socks from Cal. Frozen solid.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('SettingsSheet', () => {
  it('changes the theme and starts a new game behind a confirm', async () => {
    const user = userEvent.setup();
    const { store } = renderWithStore(<SettingsSheet open onClose={() => {}} />, { events: finalRound });
    const sheet = screen.getByRole('dialog', { name: 'Settings' });
    await user.click(within(within(sheet).getByRole('radiogroup', { name: 'Theme' })).getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    setPrefs({ themeMode: 'system' });

    await user.click(within(sheet).getByRole('button', { name: 'New game' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Start a new game?' });
    expect(within(confirm).getByRole('button', { name: 'Download backup first' })).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'New game' }));
    expect(store.getSnapshot().state.phase).toBe('setup');
    expect(store.getSnapshot().state.order).toHaveLength(0);
  });
});

// ---------- QA fixes ----------

function toastItems(): string[] {
  return within(toasts())
    .queryAllByRole('listitem')
    .map((li) => li.querySelector('p')?.textContent ?? '');
}

describe('PlayScreen: one move toast at a time (F5, F8)', () => {
  it('a new move replaces the previous Undo toast, so no stale Undo is left on screen', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    await user.click(screen.getByRole('button', { name: 'Later' }));
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    expect(toastItems()).toEqual(['Ben opened a gift']);
    expect(within(toasts()).getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
  });

  it("naming the gift takes the open's Undo toast away (its Undo could no longer act)", async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    expect(toastItems()).toEqual(['Ann opened a gift']);
    await user.type(screen.getByRole('textbox', { name: 'What did Ann open?' }), 'Socks{Enter}');
    expect(toastItems()).toEqual([]);
  });

  it('any later event (here a sync from another window) takes the stale Undo toast away', () => {
    const { store } = renderPlay(turnStart);
    act(() => {
      store.dispatch({ type: 'OPEN', giftId: 'g1' });
    });
    expect(toastItems()).toEqual(['Ann opened a gift']);
    act(() => {
      store.dispatch({ type: 'EDIT_GIFT', giftId: 'g1', label: 'Socks' });
    });
    expect(toastItems()).toEqual([]);
  });

  it('a "why not" toast goes away once the turn moves on', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    expect(toastItems()).toContain('Nothing to steal yet. Open one!');
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    expect(toastItems()).not.toContain('Nothing to steal yet. Open one!');
  });
});

describe('PlayScreen: redo on touch (F6)', () => {
  it('after Undo, a toast offers Redo, and the ⋯ menu has Redo too', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay([...turnStart, { type: 'OPEN', giftId: 'g1', label: 'Socks' }]);
    await user.click(screen.getByRole('button', { name: 'Undo: Ann opened Socks' }));
    expect(bannerName()).toBe("Ann's up");
    expect(toastItems()).toEqual(['Undone.']);

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Redo opening a gift' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(within(toasts()).getByRole('button', { name: 'Redo' }));
    expect(bannerName()).toBe("Ben's up");
    expect(store.getSnapshot().canRedo).toBe(false);
  });

  it('the Redo toast after a rewind restores every rewound step', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay([
      ...turnStart,
      { type: 'OPEN', giftId: 'g1', label: 'Socks' },
      { type: 'OPEN', giftId: 'g2', label: 'Mug' },
      { type: 'OPEN', giftId: 'g3', label: 'Candle' },
    ]);
    const before = store.getSnapshot().doc.cursor;
    act(() => {
      store.rewindTo(before - 2);
    });
    expect(toastItems()).toEqual(['Rewound 2 steps.']);
    await user.click(within(toasts()).getByRole('button', { name: 'Redo' }));
    expect(store.getSnapshot().doc.cursor).toBe(before);
    expect(bannerName()).toBe("Dee's up");
  });
});

describe('PlayScreen: rewind keeps the name typed for that gift (F20)', () => {
  it('rewindTarget skips the EDIT_GIFT events right after the move, never past the cursor', () => {
    const at = 0;
    const events = [
      { type: 'OPEN', giftId: 'g1', at },
      { type: 'EDIT_GIFT', giftId: 'g1', label: 'Hat', at },
      { type: 'EDIT_GIFT', giftId: 'g1', emoji: '🎩', at },
      { type: 'STEAL', giftId: 'g1', at },
    ] as unknown as GameDoc['events'];
    expect(rewindTarget({ events, cursor: 4 }, 0)).toBe(3);
    expect(rewindTarget({ events, cursor: 2 }, 0)).toBe(2);
    expect(rewindTarget({ events, cursor: 4 }, 3)).toBe(4);
  });

  it('"Bo opened Hat." rewinds to Bo holding Hat, not "Mystery gift #2"', async () => {
    const user = userEvent.setup();
    const { store } = renderPlay([
      ...turnStart,
      { type: 'OPEN', giftId: 'g1' },
      { type: 'EDIT_GIFT', giftId: 'g1', label: 'Mug' },
      { type: 'OPEN', giftId: 'g2' },
      { type: 'EDIT_GIFT', giftId: 'g2', label: 'Hat' },
      { type: 'STEAL', giftId: 'g1' },
    ]);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'History' }));
    const drawer = screen.getByRole('dialog', { name: 'History' });
    await user.click(within(drawer).getByRole('button', { name: 'Ben opened Hat.' }));
    await user.click(within(drawer).getByRole('button', { name: 'Rewind to here' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Rewind' }));
    expect(store.getSnapshot().state.gifts.g2?.label).toBe('Hat');
    expect(bannerName()).toBe("Cal's up");
  });
});

describe('PlayScreen: focus after the NamePrompt closes (F36)', () => {
  it('Save moves focus to the next unnamed gift, then to the main action', async () => {
    const user = userEvent.setup();
    renderPlay([...turnStart, { type: 'OPEN', giftId: 'g1' }, { type: 'OPEN', giftId: 'g2' }]);
    // Newest first: Ben's gift, then Ann's.
    await user.type(screen.getByRole('textbox', { name: 'What did Ben open?' }), 'Mug{Enter}');
    expect(screen.getByRole('textbox', { name: 'What did Ann open?' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.getByRole('button', { name: 'Open a gift' })).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
  });

  it('the toast Undo hands focus back instead of dropping it on <body>', async () => {
    const user = userEvent.setup();
    renderPlay(turnStart);
    await user.click(screen.getByRole('button', { name: 'Open a gift' }));
    await user.click(screen.getByRole('button', { name: 'Later' }));
    within(toasts()).getByRole('button', { name: 'Undo' }).focus();
    await user.keyboard('{Enter}');
    expect(bannerName()).toBe("Ann's up");
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBeInstanceOf(HTMLButtonElement);
  });
});

describe('PlayScreen: final Keep label (F7)', () => {
  it('"Keep" and the gift name sit on separate lines; the button is still named "Keep {gift}"', () => {
    renderPlay(finalRound);
    const keep = screen.getByRole('button', { name: 'Keep Mug' });
    const label = keep.querySelector('span > span');
    const parts = Array.from(label?.children ?? []).map((el) => el.textContent);
    expect(parts).toEqual(['Keep', 'Mug']);
  });
});

describe('StealSheet: the steal count reaches screen readers (F15) and blocked taps explain in place (F21)', () => {
  it('each row describes its steal count; the label stays "Steal {gift} from {holder}"', async () => {
    const user = userEvent.setup();
    renderPlay(midChainFrozen);
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    const dialog = screen.getByRole('dialog', { name: 'Steal for Cal' });
    expect(within(dialog).getByRole('button', { name: 'Steal Mug from Ann' })).toHaveAccessibleDescription('Stolen 0 of 3 times');
    expect(within(dialog).getByRole('button', { name: "Socks, unavailable: Frozen · can't be stolen" })).toHaveAccessibleDescription(
      'Stolen 3 of 3 times, frozen',
    );
  });

  it('a blocked row shows no toast under the sheet', async () => {
    const user = userEvent.setup();
    renderPlay(midChainFrozen);
    await user.click(screen.getByRole('button', { name: 'Steal' }));
    await user.click(screen.getByRole('button', { name: "Socks, unavailable: Frozen · can't be stolen" }));
    expect(toastItems()).toEqual([]);
  });
});

describe('SettingsSheet: import copy (F42)', () => {
  it('in setup, the import confirm says the players will be cleared (setups are not archived)', async () => {
    const user = userEvent.setup();
    renderWithStore(<SettingsSheet open onClose={() => {}} />, { events: setup4Events });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    await user.upload(input as HTMLInputElement, new File(['{}'], 'backup.json', { type: 'application/json' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Replace this game with the backup?' });
    expect(within(confirm).getByText("The 4 players you've added will be cleared.")).toBeInTheDocument();
    expect(within(confirm).queryByText(/kept in Past games/)).not.toBeInTheDocument();
  });

  it('mid-game, it says the game is kept in Past games', async () => {
    const user = userEvent.setup();
    renderWithStore(<SettingsSheet open onClose={() => {}} />, { events: finalRound });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['{}'], 'backup.json', { type: 'application/json' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Replace this game with the backup?' });
    expect(within(confirm).getByText('The current game is kept in Past games.')).toBeInTheDocument();
  });
});
