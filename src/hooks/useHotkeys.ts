import { useEffect, useRef } from 'react';

/**
 * Key descriptor → handler. Descriptors: an `event.key` value, optionally prefixed with modifiers
 * joined by '+': 'o', '?', 'Escape', 'mod+z', 'mod+shift+z', 'ctrl+y'.
 * - `mod` = Meta on Apple platforms, Ctrl elsewhere. Letters match case-insensitively.
 * - A descriptor without modifiers matches only when no Ctrl/Meta/Alt is held.
 * - Shift must match for letter keys; it is ignored for symbol keys such as '?'.
 */
export type HotkeyMap = Readonly<Record<string, (e: KeyboardEvent) => void>>;

interface Binding {
  key: string; // lowercase
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** Parses 'mod+shift+z'. The key itself may be '+' (as in 'mod++'). */
export function parseHotkey(descriptor: string, apple: boolean = isApplePlatform()): Binding {
  const parts = descriptor.split('+');
  let key = parts.pop() ?? '';
  if (key === '' && descriptor.endsWith('+')) {
    key = '+';
    parts.pop();
  }
  const b: Binding = { key: key.toLowerCase(), ctrl: false, meta: false, alt: false, shift: false };
  for (const raw of parts) {
    const mod = raw.toLowerCase();
    if (mod === 'mod') {
      if (apple) b.meta = true;
      else b.ctrl = true;
    } else if (mod === 'ctrl' || mod === 'control') b.ctrl = true;
    else if (mod === 'meta' || mod === 'cmd') b.meta = true;
    else if (mod === 'alt' || mod === 'option') b.alt = true;
    else if (mod === 'shift') b.shift = true;
  }
  return b;
}

const isLetter = (k: string): boolean => /^[a-z]$/.test(k);
const isSymbol = (k: string): boolean => k.length === 1 && !/^[a-z0-9]$/i.test(k);

/** Does keyboard event `e` trigger `b`? */
export function matchesHotkey(e: KeyboardEvent, b: Binding): boolean {
  if (e.ctrlKey !== b.ctrl || e.metaKey !== b.meta || e.altKey !== b.alt) return false;
  const key = e.key.toLowerCase();
  let keyOk = key === b.key;
  // Non-Latin layouts: fall back to the physical key for letters (KeyZ for 'z').
  if (!keyOk && isLetter(b.key) && !/^[a-z]$/.test(key)) keyOk = e.code === `Key${b.key.toUpperCase()}`;
  if (!keyOk) return false;
  return isSymbol(b.key) || e.shiftKey === b.shift;
}

/** True when the key was typed into a text field, select or contenteditable. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type;
  return !['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'color', 'file', 'image'].includes(type);
}

/**
 * Window keydown listener. Ignores keys typed in inputs/textareas/selects/contenteditable, except Escape.
 * Also ignores events already handled (defaultPrevented, e.g. a Sheet closing itself on Esc), IME
 * composition, and auto-repeat of plain keys (holding O never opens twice). Handlers decide whether to
 * preventDefault. The latest `map` is always used, so it may be an inline object.
 */
export function useHotkeys(map: HotkeyMap, enabled: boolean = true): void {
  const mapRef = useRef(map);
  useEffect(() => {
    mapRef.current = map;
  });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const apple = isApplePlatform();
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.key === undefined) return;
      if (e.key !== 'Escape' && isTypingTarget(e.target)) return;
      for (const [descriptor, handler] of Object.entries(mapRef.current)) {
        const b = parseHotkey(descriptor, apple);
        if (!matchesHotkey(e, b)) continue;
        if (e.repeat && !b.ctrl && !b.meta && !b.alt) return;
        handler(e);
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
