import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react';

const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Tabbable descendants in DOM order (skips hidden subtrees and closed <details> content). */
export function tabbables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => {
    if (el.tabIndex < 0) return false;
    if (el.closest('[hidden],[inert]')) return false;
    const details = el.parentElement?.closest('details');
    if (details && !details.open && !(el.tagName === 'SUMMARY' && el.parentElement === details)) return false;
    return true;
  });
}

interface ModalDialogOptions {
  onClose: () => void;
  /** Element to focus first when nothing inside requested autofocus. Defaults to the dialog. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Close when the backdrop is clicked. */
  closeOnBackdrop?: boolean;
}

/**
 * Shared behaviour for Sheet and ConfirmDialog (§5.9): showModal on mount, focus moves in, Tab is
 * trapped, Esc closes through our own keydown handler, and focus returns to where it was on unmount.
 * The caller renders the <dialog> only while open.
 */
export function useModalDialog({ onClose, initialFocus, closeOnBackdrop = true }: ModalDialogOptions) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute('open', '');
      }
    }
    // React's autoFocus fires while the dialog is still hidden, so it can't work here. A child marked
    // data-autofocus (e.g. a filter field on fine pointers) wins; then `initialFocus`; then the
    // dialog itself, so screen readers start from its title.
    const marked = dialog.querySelector<HTMLElement>('[data-autofocus]:not([data-autofocus="false"])');
    const target = marked ?? initialFocus?.current ?? dialog;
    target.focus({ preventScroll: true });
    // The dialog itself never scrolls (its panel does). Undo anything showModal() or focus did,
    // so a sheet can't open with its title pushed off the top of the screen.
    dialog.scrollTop = 0;
    return () => {
      if (dialog.open) {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute('open');
        }
      }
      if (restoreTo && restoreTo.isConnected) restoreTo.focus({ preventScroll: true });
    };
    // Mount-only on purpose: the dialog lives exactly as long as the component is rendered open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (e.key === 'Escape') {
      // A nested popup (e.g. an open Menu) handles its own Escape first.
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (e.key !== 'Tab') return;
    // The innermost dialog owns Tab; an outer dialog must not re-handle it.
    e.stopPropagation();
    const items = tabbables(dialog);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      e.preventDefault();
      dialog.focus({ preventScroll: true });
      return;
    }
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialog || !dialog.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }, []);

  /** Native cancel (Esc in some browsers, Android back): route through onClose instead. */
  const onCancel = useCallback((e: { preventDefault(): void }) => {
    e.preventDefault();
    onCloseRef.current();
  }, []);

  /**
   * Clicks on the <dialog> element itself (not its panel) are backdrop clicks. The press must also
   * start there, so a text selection dragged out of the panel doesn't close it.
   */
  const pressedBackdrop = useRef(false);
  const onPointerDown = useCallback((e: PointerEvent<HTMLDialogElement>) => {
    pressedBackdrop.current = e.target === e.currentTarget;
  }, []);
  const onClick = useCallback(
    (e: MouseEvent<HTMLDialogElement>) => {
      const fromBackdrop = pressedBackdrop.current;
      pressedBackdrop.current = false;
      if (closeOnBackdrop && fromBackdrop && e.target === e.currentTarget) onCloseRef.current();
    },
    [closeOnBackdrop],
  );

  return {
    dialogRef,
    dialogProps: { onKeyDown, onCancel, onClick, onPointerDown, 'aria-modal': true as const, tabIndex: -1 },
  };
}
