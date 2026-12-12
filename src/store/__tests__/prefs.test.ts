import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RULES } from '../../engine/rules';
import { DEFAULT_PREFS, getPrefs, PREFS_KEY, reloadPrefs, setPrefs, usePrefs } from '../prefs';

const root = document.documentElement;

beforeEach(() => {
  root.removeAttribute('data-theme');
  root.removeAttribute('data-motion');
  root.removeAttribute('data-tv-screen');
  reloadPrefs();
});

describe('prefs', () => {
  it('starts from the defaults', () => {
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    expect(root.dataset.tvScreen).toBe('dark');
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('keeps a stable reference until something changes', () => {
    const a = getPrefs();
    expect(getPrefs()).toBe(a);
    setPrefs({ snow: true }); // unchanged
    expect(getPrefs()).toBe(a);
    setPrefs({ snow: false });
    expect(getPrefs()).not.toBe(a);
  });

  it('persists, and applies theme / motion / tv-screen to <html>', () => {
    setPrefs({ themeMode: 'dark', motion: 'reduce', tvScreen: 'light' });
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')).toMatchObject({
      themeMode: 'dark',
      motion: 'reduce',
      tvScreen: 'light',
    });
    expect(root.dataset.theme).toBe('dark');
    expect(root.dataset.motion).toBe('reduce');
    expect(root.dataset.tvScreen).toBe('light');
    setPrefs({ themeMode: 'system', motion: 'system' });
    expect(root.hasAttribute('data-theme')).toBe(false);
    expect(root.hasAttribute('data-motion')).toBe(false);
  });

  it('reads saved prefs and ignores invalid values', () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ themeMode: 'light', motion: 'sideways', snow: 'yes', decisionTimerSec: 60, boardView: 'gifts', extra: 1 }),
    );
    reloadPrefs();
    expect(getPrefs()).toEqual({ ...DEFAULT_PREFS, themeMode: 'light', decisionTimerSec: 60, boardView: 'gifts' });
    localStorage.setItem(PREFS_KEY, '{garbage');
    reloadPrefs();
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
  });

  it('rejects invalid updates field by field', () => {
    setPrefs({ decisionTimerSec: -5 as number, themeMode: 'neon' as never, sound: true });
    expect(getPrefs()).toMatchObject({ decisionTimerSec: null, themeMode: 'system', sound: true });
  });

  it('stores and validates lastCrew', () => {
    const crew = { title: 'Office Swap', rules: { ...DEFAULT_RULES, stealLimit: 2 }, names: ['Ann', 'Ben'] };
    setPrefs({ lastCrew: crew });
    reloadPrefs();
    expect(getPrefs().lastCrew).toEqual(crew);
    setPrefs({ lastCrew: { title: 5, rules: {}, names: [] } as never });
    expect(getPrefs().lastCrew).toEqual(crew);
    setPrefs({ lastCrew: null });
    expect(getPrefs().lastCrew).toBeNull();
  });

  it('usePrefs re-renders on change and on storage events from other windows', () => {
    const { result } = renderHook(() => usePrefs());
    expect(result.current.sound).toBe(false);
    act(() => setPrefs({ sound: true }));
    expect(result.current.sound).toBe(true);

    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...getPrefs(), decisionTimerSec: 30, themeMode: 'dark' }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: PREFS_KEY }));
    });
    expect(result.current.decisionTimerSec).toBe(30);
    expect(root.dataset.theme).toBe('dark');
  });

  it('notices when storage is cleared or changed underneath it', () => {
    setPrefs({ boardView: 'gifts' });
    localStorage.clear();
    expect(getPrefs().boardView).toBe('players');
    localStorage.setItem(PREFS_KEY, JSON.stringify({ snow: false }));
    expect(getPrefs().snow).toBe(false);
  });

  it('survives storage that throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => setPrefs({ haptics: false })).not.toThrow();
    expect(getPrefs().haptics).toBe(false);
    spy.mockRestore();
  });
});
