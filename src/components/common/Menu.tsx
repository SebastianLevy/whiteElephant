import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { MenuProps } from '../contracts';
import { Icon } from './Icon';
import styles from './Menu.module.css';

const EDGE = 8; // px kept clear of the viewport edge

/** Top-layer popovers (Chrome 114+, Safari 17+, Firefox 125+). Elsewhere the menu stays a z-indexed fixed box. */
function supportsPopover(): boolean {
  return typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';
}
const GAP = 4; // px between trigger and menu

/**
 * Menu button (WAI-ARIA APG pattern). With `icon` the trigger is a 48px icon button named by
 * `label`; otherwise it shows `label` as text.
 * Keys: Enter / Space / ↓ open on the first item, ↑ on the last; inside, ↑ ↓ Home End move (wrapping),
 * a letter jumps to the next item starting with it, Esc closes and returns focus, Tab closes.
 * Disabled items stay focusable (aria-disabled) but do nothing. The menu flips above the trigger
 * when there's no room below (e.g. in the bottom ActionBar).
 */
export function Menu({ label, icon, items }: MenuProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [placement, setPlacement] = useState<'below' | 'above'>('below');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const openAt = (index: number) => {
    if (items.length === 0) return;
    setActive(index);
    setOpen(true);
  };

  // Place the menu (fixed, so scroll containers and sheets don't clip it) and keep it placed.
  // It is shown as a manual popover, i.e. in the top layer: a sticky ancestor's stacking context
  // (the ActionBar) would otherwise cap it under the toasts, which then painted over its items and
  // took their taps (a tap on "History" landed on a toast's Undo).
  useLayoutEffect(() => {
    if (!open) return;
    const popup = menuRef.current;
    if (popup && popup.hasAttribute('popover') && typeof popup.showPopover === 'function') {
      try {
        if (!popup.matches(':popover-open')) popup.showPopover();
      } catch {
        // Not connected yet or unsupported: the fixed-position fallback still works.
      }
    }
    const place = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      const t = trigger.getBoundingClientRect();
      const mw = menu.offsetWidth;
      const mh = menu.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const roomBelow = vh - t.bottom - GAP - EDGE;
      const roomAbove = t.top - GAP - EDGE;
      const above = mh > roomBelow && roomAbove > roomBelow;
      let top = above ? t.top - GAP - mh : t.bottom + GAP;
      top = Math.max(EDGE, Math.min(top, vh - mh - EDGE));
      // Right-align with the trigger when it sits on the right half, else left-align.
      let left = t.left + t.width / 2 > vw / 2 ? t.right - mw : t.left;
      left = Math.max(EDGE, Math.min(left, vw - mw - EDGE));
      menu.style.top = `${Math.round(top)}px`;
      menu.style.left = `${Math.round(left)}px`;
      setPlacement(above ? 'above' : 'below');
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  // Roving focus.
  useEffect(() => {
    if (open) itemRefs.current[active]?.focus({ preventScroll: true });
  }, [open, active]);

  // A press outside closes the menu without stealing focus back.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      openAt(0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      openAt(items.length - 1);
    }
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = items.length;
    if (n === 0) return;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((i) => (i + 1) % n);
        return;
      case 'ArrowUp':
        e.preventDefault();
        setActive((i) => (i - 1 + n) % n);
        return;
      case 'Home':
      case 'PageUp':
        e.preventDefault();
        setActive(0);
        return;
      case 'End':
      case 'PageDown':
        e.preventDefault();
        setActive(n - 1);
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation(); // don't also close an enclosing Sheet
        close(true);
        return;
      case 'Tab':
        setOpen(false);
        return;
      default:
        break;
    }
    if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ch = e.key.toLocaleLowerCase();
      for (let step = 1; step <= n; step++) {
        const i = (active + step) % n;
        if (items[i]?.label.trim().toLocaleLowerCase().startsWith(ch)) {
          e.preventDefault();
          setActive(i);
          return;
        }
      }
    }
  };

  const select = (index: number) => {
    const item = items[index];
    if (!item || item.disabled) return;
    // Return focus first, so a sheet opened by onSelect restores focus to the trigger.
    close(true);
    item.onSelect();
  };

  const triggerProps = {
    ref: triggerRef,
    type: 'button' as const,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: () => (open ? close(false) : openAt(0)),
    onKeyDown: onTriggerKeyDown,
  };

  return (
    <div className={styles.root}>
      {icon ? (
        <button {...triggerProps} className={styles.iconTrigger} aria-label={label} title={label}>
          <Icon name={icon} />
        </button>
      ) : (
        <button {...triggerProps} className={styles.textTrigger}>
          <span>{label}</span>
          <Icon name="chevron" size={18} />
        </button>
      )}
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          popover={supportsPopover() ? 'manual' : undefined}
          className={styles.menu}
          data-placement={placement}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, i) => {
            const isCheck = item.checked !== undefined;
            return (
              <button
                key={`${i}:${item.label}`}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role={isCheck ? 'menuitemcheckbox' : 'menuitem'}
                aria-checked={isCheck ? item.checked : undefined}
                aria-disabled={item.disabled || undefined}
                tabIndex={-1}
                className={styles.item}
                data-danger={item.danger || undefined}
                onClick={() => select(i)}
                onPointerMove={() => {
                  if (active !== i) setActive(i);
                }}
              >
                {isCheck ? (
                  <span className={styles.check} aria-hidden="true">
                    {item.checked ? <Icon name="check" size={18} /> : null}
                  </span>
                ) : null}
                <span className={styles.itemLabel}>{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
