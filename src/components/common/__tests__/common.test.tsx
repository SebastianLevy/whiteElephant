import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Gift } from '../../../engine/types';
import { announce } from '../../../hooks/useAnnounce';
import type { IconName } from '../../contracts';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { ConfirmDialog } from '../ConfirmDialog';
import { Disclosure } from '../Disclosure';
import { EmptyState } from '../EmptyState';
import { FrozenBadge } from '../FrozenBadge';
import { GiftCard } from '../GiftCard';
import { GiftChip } from '../GiftChip';
import { Icon } from '../Icon';
import { IconButton } from '../IconButton';
import { LiveRegion } from '../LiveRegion';
import { Menu } from '../Menu';
import { Segmented } from '../Segmented';
import { Sheet } from '../Sheet';
import { Snowfall } from '../Snowfall';
import { Sparkle } from '../Sparkle';
import { StealMeter } from '../StealMeter';
import { Stepper } from '../Stepper';
import { ToastHost, useToast } from '../Toast';
import { Toggle } from '../Toggle';
import { WaxSeal } from '../WaxSeal';
import { WrappedPile } from '../WrappedPile';

function gift(over: Partial<Gift> = {}): Gift {
  return {
    id: 'g1',
    number: 1,
    wrapping: '',
    addedWithId: 'p1',
    bringerId: null,
    status: 'opened',
    openIndex: 1,
    label: 'Fondue set',
    emoji: '',
    holderId: 'p1',
    openedById: 'p1',
    stealCount: 0,
    holders: ['p1'],
    wentHome: false,
    ...over,
  };
}

function wrapped(n: number, over: Partial<Gift> = {}): Gift {
  return gift({
    id: `g${n}`,
    number: n,
    status: 'wrapped',
    openIndex: null,
    label: '',
    holderId: null,
    openedById: null,
    holders: [],
    ...over,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------------------------
describe('StealMeter', () => {
  it('labels the notches "Stolen 2 of 3 times" and shows the short caption', () => {
    render(<StealMeter count={2} limit={3} frozen={false} />);
    expect(screen.getByRole('img', { name: 'Stolen 2 of 3 times' })).toBeInTheDocument();
    expect(screen.getByText('Stolen 2× · 1 left')).toBeInTheDocument();
  });

  it('uses "Stolen N times" when unlimited', () => {
    render(<StealMeter count={4} limit={null} frozen={false} />);
    expect(screen.getByRole('img', { name: 'Stolen 4 times' })).toBeInTheDocument();
    expect(screen.getByText('Stolen 4×')).toBeInTheDocument();
  });

  it('draws one notch per allowed steal, berry on the last one before freezing', () => {
    const { container } = render(<StealMeter count={2} limit={3} frozen={false} compact />);
    const notches = container.querySelectorAll('[data-notch]');
    expect(notches).toHaveLength(3);
    expect([...notches].map((n) => n.getAttribute('data-state'))).toEqual(['filled', 'last', 'empty']);
    expect(screen.queryByText(/Stolen 2×/)).not.toBeInTheDocument(); // compact: no caption
  });

  it('switches to ×N text past five notches', () => {
    render(<StealMeter count={7} limit={null} frozen={false} />);
    expect(screen.getByText('×7')).toBeInTheDocument();
  });

  it('mentions frozen in the label', () => {
    render(<StealMeter count={3} limit={3} frozen />);
    expect(screen.getByRole('img', { name: 'Stolen 3 of 3 times, frozen' })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------------------------
describe('GiftCard', () => {
  it('shows the "Frozen" text, the seal and frozen styling when frozen', () => {
    const { container } = render(
      <GiftCard gift={gift({ stealCount: 3 })} holderName="Maya" limit={3} frozen />,
    );
    expect(screen.getByText('Frozen')).toBeInTheDocument();
    expect(container.querySelector('[data-wax-seal]')).not.toBeNull();
    expect(container.querySelector('[data-flip-id="g1"]')).toHaveAttribute('data-frozen');
    expect(screen.getByText('Fondue set')).toBeInTheDocument();
    expect(screen.getByText('Maya')).toBeInTheDocument();
  });

  it('is a plain element without onClick, and a button with it', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<GiftCard gift={gift()} limit={3} frozen={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Frozen')).not.toBeInTheDocument();

    rerender(<GiftCard gift={gift()} limit={3} frozen={false} hot badge="Name it" onClick={onClick} />);
    const button = screen.getByRole('button', { name: /Fondue set/ });
    expect(button).toHaveAttribute('data-flip-id', 'g1');
    expect(within(button).getByText('In demand')).toBeInTheDocument();
    expect(within(button).getByText('Name it')).toBeInTheDocument();
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('names unnamed gifts "Mystery gift #n" and shows the TV pill as "FROZEN"', () => {
    render(<GiftCard gift={gift({ label: '', openIndex: 4, stealCount: 2 })} limit={2} frozen size="tv" />);
    expect(screen.getByText('Mystery gift #4')).toBeInTheDocument();
    expect(screen.getByText('FROZEN')).toBeInTheDocument();
  });

  it('renders a wrapped gift as "Gift #n"', () => {
    render(<GiftCard gift={wrapped(3)} limit={3} frozen={false} />);
    expect(screen.getByText('Gift #3')).toBeInTheDocument();
  });
});

describe('GiftChip', () => {
  it('shows name, compact meter and frozen text', () => {
    render(<GiftChip gift={gift({ stealCount: 3 })} limit={3} frozen />);
    expect(screen.getByText('Fondue set')).toBeInTheDocument();
    expect(screen.getByText('Frozen')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Stolen 3 of 3 times, frozen' })).toBeInTheDocument();
  });

  it('is a button only with onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<GiftChip gift={gift()} limit={3} frozen={false} badge="Name it" onClick={onClick} />);
    await user.click(screen.getByRole('button', { name: /Fondue set/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('FrozenBadge and WaxSeal', () => {
  it('render the frozen text and a decorative seal', () => {
    const { container } = render(
      <>
        <FrozenBadge />
        <WaxSeal stamp />
      </>,
    );
    expect(screen.getByText('Frozen')).toBeInTheDocument();
    const seal = container.querySelector('[data-wax-seal]');
    expect(seal).toHaveAttribute('aria-hidden', 'true');
    expect(seal).toHaveClass('anim-stamp');
  });
});

// ---------------------------------------------------------------------------------------------
function SheetHarness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open sheet
      </button>
      <Sheet
        open={open}
        title="Steal for Ann"
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
      >
        <input aria-label="Filter" />
        <button type="button">Last action</button>
      </Sheet>
    </>
  );
}

describe('Sheet', () => {
  it('is a labelled modal dialog that traps focus and closes on Esc, restoring focus', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SheetHarness onClose={onClose} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const opener = screen.getByRole('button', { name: 'Open sheet' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Steal for Ann' });
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.contains(document.activeElement)).toBe(true);

    const close = within(dialog).getByRole('button', { name: 'Close' });
    const filter = within(dialog).getByRole('textbox', { name: 'Filter' });
    const last = within(dialog).getByRole('button', { name: 'Last action' });

    // Forward from the last tabbable wraps to the first; backward from the first wraps to the last.
    last.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(filter).toHaveFocus();
    close.focus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    // Focus never leaves the dialog.
    for (let i = 0; i < 5; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('closes with the Close button', async () => {
    const user = userEvent.setup();
    render(<SheetHarness />);
    await user.click(screen.getByRole('button', { name: 'Open sheet' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps Esc from reaching window listeners (App hotkeys)', async () => {
    const user = userEvent.setup();
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    render(<SheetHarness />);
    await user.click(screen.getByRole('button', { name: 'Open sheet' }));
    await user.keyboard('{Escape}');
    window.removeEventListener('keydown', onWindowKey);
    expect(onWindowKey.mock.calls.filter(([e]) => (e as KeyboardEvent).key === 'Escape')).toHaveLength(0);
  });
});

describe('ConfirmDialog', () => {
  it('is an alertdialog that focuses Cancel and wires both buttons', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Rewind to after this move?"
        body="You can redo."
        confirmLabel="Rewind"
        danger
        onConfirm={onConfirm}
        onCancel={onCancel}
        extra={<button type="button">Download backup first</button>}
      />,
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Rewind to after this move?' });
    expect(dialog).toHaveAccessibleDescription('You can redo.');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Download backup first' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Rewind' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when closed', () => {
    render(<ConfirmDialog open={false} title="New game?" confirmLabel="Start fresh" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------------------------
function StepperHarness({ initial, onChange }: { initial: number | null; onChange?: (v: number | null) => void }) {
  const [value, setValue] = useState<number | null>(initial);
  return (
    <Stepper
      label="Freeze after"
      value={value}
      min={1}
      max={20}
      unlimitedLabel="Never"
      onChange={(v) => {
        onChange?.(v);
        setValue(v);
      }}
    />
  );
}

describe('Stepper', () => {
  it('toggles unlimited (null) and restores the last number', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StepperHarness initial={3} onChange={onChange} />);
    const spin = screen.getByRole('spinbutton', { name: 'Freeze after' });
    expect(spin).toHaveAttribute('aria-valuenow', '3');

    const never = screen.getByRole('checkbox', { name: 'Never' });
    expect(never).not.toBeChecked();
    await user.click(never);
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(never).toBeChecked();
    expect(spin).toHaveAttribute('aria-valuetext', 'Never');
    expect(spin).not.toHaveAttribute('aria-valuenow');
    expect(spin).toHaveTextContent('Never');

    await user.click(never);
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(spin).toHaveAttribute('aria-valuenow', '3');
  });

  it('steps with the buttons and keys, clamped to min and max', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StepperHarness initial={2} onChange={onChange} />);
    const spin = screen.getByRole('spinbutton', { name: 'Freeze after' });

    await user.click(screen.getByRole('button', { name: 'Increase: Freeze after' }));
    expect(spin).toHaveAttribute('aria-valuenow', '3');
    await user.click(screen.getByRole('button', { name: 'Decrease: Freeze after' }));
    await user.click(screen.getByRole('button', { name: 'Decrease: Freeze after' }));
    expect(spin).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByRole('button', { name: 'Decrease: Freeze after' })).toBeDisabled();

    spin.focus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(spin).toHaveAttribute('aria-valuenow', '3');
    await user.keyboard('{End}');
    expect(spin).toHaveAttribute('aria-valuenow', '20');
    await user.keyboard('{ArrowUp}');
    expect(spin).toHaveAttribute('aria-valuenow', '20');
    await user.keyboard('{Home}');
    expect(spin).toHaveAttribute('aria-valuenow', '1');
  });

  it('starts unlimited and leaves it with +', async () => {
    const user = userEvent.setup();
    render(<StepperHarness initial={null} />);
    expect(screen.getByRole('checkbox', { name: 'Never' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Increase: Freeze after' }));
    expect(screen.getByRole('spinbutton', { name: 'Freeze after' })).toHaveAttribute('aria-valuenow', '1');
  });

  it('has no unlimited option without unlimitedLabel', () => {
    render(<Stepper label="Max steals" value={2} min={1} max={20} onChange={() => {}} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------------------------
describe('Menu', () => {
  function setup() {
    const rename = vi.fn();
    const moveUp = vi.fn();
    const remove = vi.fn();
    const offLimits = vi.fn();
    render(
      <>
        <Menu
          label="More for Ann"
          icon="more"
          items={[
            { label: 'Rename', onSelect: rename },
            { label: 'Move up', onSelect: moveUp, disabled: true },
            { label: "Don't steal from Ann", onSelect: offLimits, checked: false },
            { label: 'Remove', onSelect: remove, danger: true },
          ]}
        />
        <button type="button">Elsewhere</button>
      </>,
    );
    return { rename, moveUp, remove, offLimits, trigger: screen.getByRole('button', { name: 'More for Ann' }) };
  }

  it('opens from the keyboard and moves with arrows, Home/End and wrapping', async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    trigger.focus();
    await user.keyboard('{ArrowDown}');
    const menu = screen.getByRole('menu', { name: 'More for Ann' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', menu.id);
    const items = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(items[1]).toHaveFocus(); // disabled items stay focusable
    expect(items[1]).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{ArrowDown}');
    expect(items[2]).toHaveFocus();
    expect(items[2]).toHaveAttribute('role', 'menuitemcheckbox');
    expect(items[2]).toHaveAttribute('aria-checked', 'false');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(items[0]).toHaveFocus(); // wraps
    await user.keyboard('{ArrowUp}');
    expect(items[3]).toHaveFocus(); // wraps back
    await user.keyboard('{Home}');
    expect(items[0]).toHaveFocus();
    await user.keyboard('{End}');
    expect(items[3]).toHaveFocus();
    await user.keyboard('r');
    expect(items[0]).toHaveFocus(); // typeahead: next item starting with "r"
  });

  it('closes on Esc and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('activates with Enter, ignores disabled items, and opens on the last item with ArrowUp', async () => {
    const user = userEvent.setup();
    const { trigger, rename, moveUp, remove } = setup();
    trigger.focus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(rename).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(moveUp).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveFocus();
    await user.keyboard(' ');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('opens on click and closes on an outside press', async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it("closes itself, not the enclosing Sheet, on Esc", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Sheet open title="Settings" onClose={onClose}>
        <Menu label="Options" items={[{ label: 'One', onSelect: () => {} }]} />
      </Sheet>,
    );
    const trigger = screen.getByRole('button', { name: 'Options' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------
describe('Toast', () => {
  function Shower({ withAction }: { withAction?: () => void }) {
    const toast = useToast();
    return (
      <button
        type="button"
        onClick={() =>
          toast.show(withAction ? { message: 'Removed Sam', action: { label: 'Undo', onClick: withAction } } : { message: 'Copied.' })
        }
      >
        Show
      </button>
    );
  }

  it('shows a message on the inverse surface and dismisses after 4s', () => {
    vi.useFakeTimers();
    render(
      <>
        <Shower />
        <ToastHost />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('Copied.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Notifications' })).toHaveAttribute('data-surface', 'inverse');
    act(() => {
      vi.advanceTimersByTime(3900);
    });
    expect(screen.getByText('Copied.')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByText('Copied.')).not.toBeInTheDocument();
  });

  it('keeps action toasts for 6s and runs the action once', () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    render(
      <>
        <Shower withAction={undo} />
        <ToastHost />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Removed Sam')).not.toBeInTheDocument();
  });

  it('dismiss(id) removes that toast early and is a no-op once it has gone', () => {
    function Dismisser() {
      const toast = useToast();
      const id = useRef<number | null>(null);
      return (
        <>
          <button type="button" onClick={() => (id.current = toast.show({ message: 'Ann opened a gift' }))}>
            Show
          </button>
          <button type="button" onClick={() => id.current !== null && toast.dismiss(id.current)}>
            Clear it
          </button>
        </>
      );
    }
    render(
      <>
        <Dismisser />
        <ToastHost />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('Ann opened a gift')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear it' }));
    expect(screen.queryByText('Ann opened a gift')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear it' }));
    expect(screen.queryByText('Ann opened a gift')).not.toBeInTheDocument();
  });

  it('drops leftover toasts when the host unmounts', () => {
    const { unmount } = render(
      <>
        <Shower />
        <ToastHost />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    unmount();
    render(<ToastHost />);
    expect(screen.queryByText('Copied.')).not.toBeInTheDocument();
  });
});

describe('LiveRegion', () => {
  it('is one polite status region that renders announcements', () => {
    render(<LiveRegion />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    act(() => announce('Ann opened Mystery gift #1.'));
    expect(region).toHaveTextContent('Ann opened Mystery gift #1.');
    act(() => announce('Ann opened Mystery gift #1.'));
    expect(region.textContent).not.toBe('Ann opened Mystery gift #1.'); // a repeat still changes the DOM
    expect(region).toHaveTextContent('Ann opened Mystery gift #1.');
  });
});

// ---------------------------------------------------------------------------------------------
describe('form controls', () => {
  it('Segmented is a radiogroup that reports changes and respects disabled options', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Segmented
        label="Theme"
        value="system"
        onChange={onChange}
        options={[
          { value: 'system', label: 'System' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark', disabled: true },
        ]}
      />,
    );
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Light' }));
    expect(onChange).toHaveBeenCalledWith('light');
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeDisabled();
  });

  it('Toggle is a switch with a description', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Toggle label="Sound" description="One chime when a gift freezes." checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Sound' });
    expect(sw).toHaveAccessibleDescription('One chime when a gift freezes.');
    await user.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('Disclosure shows its summary and toggles its content', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Disclosure summary="Freezes after 3 steals · Each gift once per turn">
        <p>Rules body</p>
      </Disclosure>,
    );
    const details = container.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('Freezes after 3 steals · Each gift once per turn'));
    expect(details).toHaveAttribute('open');
  });
});

describe('buttons and icons', () => {
  it('Button defaults to type=button and keeps aria-disabled buttons focusable and clickable', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <>
        <p id="why">Add at least 2 players</p>
        <Button variant="primary" size="lg" icon="gift" aria-disabled="true" aria-describedby="why" onClick={onClick}>
          {"Let's go"}
        </Button>
      </>,
    );
    const button = screen.getByRole('button', { name: "Let's go" });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAccessibleDescription('Add at least 2 players');
    await user.tab();
    expect(button).toHaveFocus();
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('IconButton is named by its label', () => {
    render(<IconButton icon="settings" label="Settings" />);
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
  });

  it('Icon is decorative by default and meaningful with a title', () => {
    const { container } = render(
      <>
        <Icon name="shield" />
        <Icon name="lock" title="Locked" />
      </>,
    );
    expect(container.querySelector('[data-icon="shield"]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('img', { name: 'Locked' })).toBeInTheDocument();
  });

  it('every IconName draws something', () => {
    const names: IconName[] = [
      'gift', 'gift-open', 'steal', 'snowflake', 'lock', 'user', 'users', 'shuffle', 'undo', 'redo', 'sparkle', 'eye',
      'eye-off', 'tv', 'sun', 'moon', 'monitor', 'plus', 'trash', 'arrow-up', 'arrow-down', 'history', 'check', 'x',
      'chevron', 'more', 'clock', 'ember', 'bow', 'search', 'pencil', 'shield', 'door', 'expand', 'settings',
    ];
    const { container } = render(
      <>
        {names.map((n) => (
          <Icon key={n} name={n} />
        ))}
      </>,
    );
    for (const n of names) {
      expect(container.querySelector(`[data-icon="${n}"]`)?.childElementCount ?? 0).toBeGreaterThan(0);
    }
  });
});

describe('Avatar, WrappedPile, EmptyState', () => {
  it('Avatar shows initials and is hidden from assistive tech', () => {
    const { container } = render(<Avatar name="Mary Ann Lee" />);
    const el = container.firstElementChild;
    expect(el).toHaveTextContent('ML');
    expect(el).toHaveAttribute('aria-hidden', 'true');
  });

  it('WrappedPile summarises the count', () => {
    render(<WrappedPile count={6} showDescriptions={false} />);
    expect(screen.getByText('6 under the tree')).toBeInTheDocument();
  });

  it('WrappedPile picks a gift and hides descriptions unless asked', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    const gifts = [wrapped(2, { wrapping: 'big gold bag' }), wrapped(5)];
    const { rerender } = render(<WrappedPile count={2} gifts={gifts} showDescriptions={false} onPick={onPick} selectedId="g5" />);
    expect(screen.queryByText('big gold bag')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Gift #5/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Gift #2/ }));
    expect(onPick).toHaveBeenCalledWith('g2');

    rerender(<WrappedPile count={2} gifts={gifts} showDescriptions onPick={onPick} />);
    expect(screen.getByText('big gold bag')).toBeInTheDocument();
  });

  it('EmptyState renders its title and children', () => {
    render(
      <EmptyState title="No moves yet">
        <p>Open the first gift.</p>
      </EmptyState>,
    );
    expect(screen.getByText('No moves yet')).toBeInTheDocument();
    expect(screen.getByText('Open the first gift.')).toBeInTheDocument();
  });
});

describe('canvas effects', () => {
  it('Snowfall renders an inert, hidden canvas only when enabled', () => {
    const { container, rerender } = render(<Snowfall enabled={false} />);
    expect(container.querySelector('canvas')).toBeNull();
    rerender(<Snowfall enabled />);
    const canvas = container.querySelector('canvas');
    expect(canvas).toHaveAttribute('aria-hidden', 'true');
  });

  it('Sparkle does nothing without canvas support', () => {
    const { container } = render(<Sparkle play />);
    expect(container.querySelector('canvas')).toBeNull();
  });
});

describe('Sheet initial focus', () => {
  it('focuses a data-autofocus child when present', () => {
    render(
      <Sheet open title="Steal for Ann" onClose={() => {}}>
        <input aria-label="Filter gifts" data-autofocus />
      </Sheet>,
    );
    expect(screen.getByRole('textbox', { name: 'Filter gifts' })).toHaveFocus();
  });

  it('otherwise focuses the dialog itself', () => {
    render(
      <Sheet open title="History" onClose={() => {}}>
        <button type="button">Rewind</button>
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: 'History' })).toHaveFocus();
  });
});

// ---------- QA fixes ----------

describe('Menu in the top layer (F9)', () => {
  it('opens as a manual popover where supported, so toasts can never paint over it', async () => {
    const proto = HTMLElement.prototype as HTMLElement & { showPopover?: () => void };
    const had = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
    const show = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, writable: true, value: show });
    try {
      const user = userEvent.setup();
      render(<Menu label="More actions" icon="more" items={[{ label: 'History', onSelect: () => {} }]} />);
      await user.click(screen.getByRole('button', { name: 'More actions' }));
      // jsdom hides [popover] elements, so query the DOM directly.
      const menu = document.querySelector('[role="menu"]');
      expect(menu).toHaveAttribute('popover', 'manual');
      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.instances[0]).toBe(menu);
    } finally {
      if (had) Object.defineProperty(HTMLElement.prototype, 'showPopover', had);
      else Reflect.deleteProperty(proto, 'showPopover');
    }
  });

  it('without popover support it stays a plain fixed menu (no popover attribute, still visible)', async () => {
    const user = userEvent.setup();
    render(<Menu label="More actions" icon="more" items={[{ label: 'History', onSelect: () => {} }]} />);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menu', { name: 'More actions' })).not.toHaveAttribute('popover');
  });
});

describe('Toast: fewer on small screens, focus handed back (F8, F36)', () => {
  it('keeps at most 2 on a phone-sized screen (3 elsewhere)', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...original(q), matches: q.includes('max-width: 30rem') })) as typeof window.matchMedia;
    try {
      function Many() {
        const toast = useToast();
        return (
          <button type="button" onClick={() => ['One', 'Two', 'Three'].forEach((m) => toast.show({ message: m }))}>
            Many
          </button>
        );
      }
      render(
        <>
          <Many />
          <ToastHost />
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Many' }));
      const shown = within(screen.getByRole('region', { name: 'Notifications' })).getAllByRole('listitem').map((li) => li.textContent);
      expect(shown).toHaveLength(2);
      expect(shown[0]).toContain('Two');
      expect(shown[1]).toContain('Three');
    } finally {
      window.matchMedia = original;
    }
  });

  it('Dismiss with focus on it returns focus to where it came from', async () => {
    const user = userEvent.setup();
    function Opener() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast.show({ message: 'Copied.' })}>
          Copy
        </button>
      );
    }
    render(
      <>
        <Opener />
        <ToastHost />
      </>,
    );
    const copy = screen.getByRole('button', { name: 'Copy' });
    await user.click(copy);
    await user.tab(); // into the toast
    expect(screen.getByRole('button', { name: 'Dismiss' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByText('Copied.')).not.toBeInTheDocument();
    expect(copy).toHaveFocus();
  });
});

describe('StealMeter compact: "1 left" in words (F15)', () => {
  it('a compact meter shows "1 left" when one more steal freezes the gift, and nothing otherwise', () => {
    const { rerender, container } = render(<StealMeter count={2} limit={3} frozen={false} compact />);
    expect(container).toHaveTextContent('1 left');
    expect(screen.getByRole('img', { name: 'Stolen 2 of 3 times' })).toBeInTheDocument();
    rerender(<StealMeter count={1} limit={3} frozen={false} compact />);
    expect(container).not.toHaveTextContent('left');
    rerender(<StealMeter count={3} limit={3} frozen compact />);
    expect(container).not.toHaveTextContent('left');
  });
});

describe('Sheet opens scrolled to the top (F3)', () => {
  it('resets the dialog scroll after showModal and focus', () => {
    const spy = vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
      // A browser can scroll the dialog while it opens (focus during the slide-in).
      Object.defineProperty(this, 'scrollTop', { configurable: true, writable: true, value: 424 });
    });
    try {
      render(
        <Sheet open onClose={() => {}} title="Settings">
          <p>Body</p>
        </Sheet>,
      );
      expect(screen.getByRole('dialog', { name: 'Settings' }).scrollTop).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });
});
