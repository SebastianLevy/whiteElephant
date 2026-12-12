import { afterEach, describe, expect, it, vi } from 'vitest';
import { COPY, LOAD_NOTICE_TEXT, ordinal, plural, stealAriaLabel, stealCaption, stealLimitExample } from '../copy';
import { CURATED, suggestEmoji } from '../emoji';
import { buzz, canBuzz } from '../haptics';
import { hashString } from '../hash';
import { newId } from '../ids';
import { greeting } from '../season';
import { copyText, downloadJson, shareOrCopy } from '../share';
import { playChime } from '../sound';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('suggestEmoji', () => {
  it('puts keyword matches first', () => {
    expect(suggestEmoji('cozy socks')[0]).toBe('🧦');
    expect(suggestEmoji('Fondue set')[0]).toBe('🧀');
    expect(suggestEmoji('Wine glasses')[0]).toBe('🍷');
    expect(suggestEmoji('Noise-cancelling headphones')[0]).toBe('🎧');
  });

  it('distinguishes playing cards from a gift card', () => {
    expect(suggestEmoji('deck of cards')[0]).toBe('🃏');
    expect(suggestEmoji('gift card')[0]).toBe('💳');
  });

  it('returns the curated list for unknown or empty labels', () => {
    expect(suggestEmoji('thingamajig')).toEqual([...CURATED]);
    expect(suggestEmoji('')).toEqual([...CURATED]);
  });

  it('returns at most 8 unique suggestions', () => {
    const out = suggestEmoji('socks candle coffee book chocolate wine teddy puzzle dice camera');
    expect(out).toHaveLength(8);
    expect(new Set(out).size).toBe(8);
    const socks = suggestEmoji('socks socks');
    expect(socks[0]).toBe('🧦');
    expect(socks).toHaveLength(8); // 🧦 is curated too: it is not repeated
    expect(new Set(socks).size).toBe(8);
  });
});

describe('greeting', () => {
  it('has seasonal specials', () => {
    expect(greeting(new Date(2026, 11, 24))).toBe('Merry Christmas Eve.');
    expect(greeting(new Date(2026, 11, 25))).toBe('Merry Christmas.');
    expect(greeting(new Date(2026, 11, 31))).toBe('One last swap this year.');
  });

  it('falls back to the default', () => {
    expect(greeting(new Date(2026, 11, 11))).toBe("Gather 'round the tree.");
    expect(greeting(new Date(2026, 6, 24))).toBe("Gather 'round the tree.");
  });
});

describe('hashString', () => {
  it('is stable FNV-1a', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(0xe40c292c);
    expect(hashString('foobar')).toBe(0xbf9cf968);
    expect(hashString('g1')).toBe(hashString('g1'));
    expect(hashString('g1')).not.toBe(hashString('g2'));
  });

  it('is an unsigned 32-bit integer', () => {
    for (const s of ['g1', 'Maya', 'a much longer string with spaces']) {
      const h = hashString(s);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(2 ** 32);
    }
  });
});

describe('newId', () => {
  it('returns 16 hex characters', () => {
    expect(newId()).toMatch(/^[0-9a-f]{16}$/);
  });

  it('is effectively unique', () => {
    const ids = new Set(Array.from({ length: 200 }, () => newId()));
    expect(ids.size).toBe(200);
  });

  it('uses getRandomValues (works over LAN http)', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    newId();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('copy', () => {
  it('has no emoji', () => {
    const all = [
      ...Object.values(COPY),
      ...Object.values(LOAD_NOTICE_TEXT),
      stealLimitExample(3),
      stealLimitExample(null),
      stealCaption(2, 3),
      stealAriaLabel(2, 3),
    ].join('\n');
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('formats plurals and ordinals', () => {
    expect(plural(1, 'player')).toBe('1 player');
    expect(plural(3, 'player')).toBe('3 players');
    expect(plural(2, 'gift', 'gifts')).toBe('2 gifts');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st',
    ]);
  });

  it('explains the steal limit with a live example', () => {
    expect(stealLimitExample(3)).toBe('Opened by 1 person, stolen 3 times: the 4th holder keeps it.');
    expect(stealLimitExample(1)).toBe('Opened by 1 person, stolen 1 time: the 2nd holder keeps it.');
    expect(stealLimitExample(null)).toMatch(/never freeze/);
  });

  it('captions the steal meter', () => {
    expect(stealCaption(2, 3)).toBe('Stolen 2× · 1 left');
    expect(stealCaption(3, 3)).toBe('Stolen 3×');
    expect(stealCaption(0, 3)).toBe('3 steals left');
    expect(stealCaption(0, 1)).toBe('1 steal left');
    expect(stealCaption(4, null)).toBe('Stolen 4×');
    expect(stealCaption(0, null)).toBe('Not stolen yet');
    expect(stealAriaLabel(2, 3)).toBe('Stolen 2 of 3 times');
    expect(stealAriaLabel(4, null)).toBe('Stolen 4 times');
    expect(stealAriaLabel(1, null)).toBe('Stolen 1 time');
    expect(stealAriaLabel(0, null)).toBe('Not stolen yet');
    expect(stealAriaLabel(4, 2)).toBe('Stolen 4 times');
    expect(stealAriaLabel(3, 3, true)).toBe('Stolen 3 of 3 times, frozen');
  });
});

describe('share', () => {
  it('copyText uses the clipboard API', async () => {
    await expect(copyText('hello')).resolves.toBe(true);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('hello');
  });

  it('copyText falls back to execCommand when the clipboard rejects', async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('denied'));
    const exec = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });
    await expect(copyText('hello')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
    Reflect.deleteProperty(document, 'execCommand');
  });

  it('shareOrCopy copies when navigator.share is missing', async () => {
    await expect(shareOrCopy({ title: 'Recap', text: 'All done' })).resolves.toBe('copied');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('All done');
  });

  it('shareOrCopy shares when it can, and reports a dismissed sheet as failed', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    try {
      await expect(shareOrCopy({ title: 'Recap', text: 'All done' })).resolves.toBe('shared');
      expect(share).toHaveBeenCalledWith({ title: 'Recap', text: 'All done' });

      share.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'));
      await expect(shareOrCopy({ text: 'All done' })).resolves.toBe('failed');
      expect(navigator.clipboard.writeText).not.toHaveBeenCalled();

      share.mockRejectedValueOnce(new Error('not allowed'));
      await expect(shareOrCopy({ text: 'All done' })).resolves.toBe('copied');
    } finally {
      Reflect.deleteProperty(navigator, 'share');
    }
  });

  it('downloadJson clicks a temporary download link', () => {
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this);
    });
    downloadJson('white-elephant.json', '{"a":1}');
    expect(clicks).toHaveLength(1);
    expect(clicks[0]?.download).toBe('white-elephant.json');
    expect(clicks[0]?.href).toMatch(/^(blob:|data:application\/json)/);
    expect(document.querySelector('a[download]')).toBeNull();
  });
});

describe('haptics', () => {
  it('reports support and buzzes safely', () => {
    const had = 'vibrate' in navigator;
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    expect(canBuzz()).toBe(true);
    buzz();
    expect(vibrate).toHaveBeenCalledWith(30);
    buzz(12);
    expect(vibrate).toHaveBeenLastCalledWith(12);
    Reflect.deleteProperty(navigator, 'vibrate');
    if (!had) {
      expect(canBuzz()).toBe(false);
      expect(() => buzz()).not.toThrow();
    }
  });
});

describe('sound', () => {
  it('never throws without Web Audio', () => {
    expect(() => playChime()).not.toThrow();
  });
});
