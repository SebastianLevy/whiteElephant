/**
 * Layout regressions that jsdom can't measure (it has no layout engine). These pin the CSS that
 * fixed real overflow, clipping and contrast bugs found at 320–1920px; each was verified in Chromium.
 * A tiny rule parser reads the source CSS: `decl(file, selector, prop, media?)`.
 */
import { describe, expect, it } from 'vitest';

// Node APIs without @types/node in the app tsconfig (tests run in Node under Vitest). Vite's `?raw`
// can't be used: Vitest turns CSS imports into module proxies.
const { readFileSync } = (await import('node:' + 'fs')) as { readFileSync(path: string, enc: 'utf8'): string };
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();

interface Rule {
  media: string | null;
  selector: string;
  body: string;
}

function parse(css: string): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const walk = (text: string, media: string | null) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      // Find the matching close brace.
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') depth--;
        j++;
      }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head.slice(6).trim());
      else if (!head.startsWith('@')) for (const sel of head.split(',')) out.push({ media, selector: sel.trim().replace(/\s+/g, ' '), body });
      i = j;
    }
  };
  walk(src, null);
  return out;
}

const cache = new Map<string, Rule[]>();
function rulesOf(file: string): Rule[] {
  let r = cache.get(file);
  if (!r) {
    r = parse(readFileSync(`${cwd}/src/${file}`, 'utf8'));
    cache.set(file, r);
  }
  return r;
}

/** Every value of `prop` declared for exactly `selector` (optionally only inside a media query matching `media`). */
function decl(file: string, selector: string, prop: string, media?: RegExp): string[] {
  return rulesOf(file)
    .filter((r) => r.selector === selector && (media ? r.media !== null && media.test(r.media) : true))
    .flatMap((r) =>
      r.body
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d.startsWith(`${prop}:`))
        .map((d) => d.slice(prop.length + 1).trim()),
    );
}

const BOUNDED = 'minmax(0, 1fr)';

describe('phone reflow: long names never widen the page (F1, F2)', () => {
  it('PlayerBoard: one bounded column, and the narrow-phone gift cell stretches (start-aligned, it sized to its nowrap label)', () => {
    expect(decl('components/game/PlayerBoard.module.css', '.board', 'grid-template-columns')).toContain(BOUNDED);
    expect(decl('components/game/PlayerBoard.module.css', '.row .gift', 'justify-self', /max-width: 26rem/)).toEqual(['stretch']);
    const starts = rulesOf('components/game/PlayerBoard.module.css').filter(
      (r) => /\.gift$/.test(r.selector) && /justify-self:\s*start/.test(r.body),
    );
    expect(starts).toEqual([]);
  });

  it('Play: the body grid is bounded and the screen clips sideways overflow without breaking sticky', () => {
    expect(decl('components/play/PlayScreen.module.css', '.body', 'grid-template-columns')).toContain(BOUNDED);
    expect(decl('components/play/PlayScreen.module.css', '.screen', 'overflow-x')).toEqual(['clip']);
    expect(decl('components/play/NamePrompt.module.css', '.form', 'grid-template-columns')).toContain(BOUNDED);
  });

  it('Setup and the Order reveal use bounded grid columns', () => {
    for (const sel of ['.content', '.section']) {
      expect(decl('components/setup/SetupScreen.module.css', sel, 'grid-template-columns')).toContain(BOUNDED);
    }
    expect(decl('components/setup/PlayerList.module.css', '.list', 'grid-template-columns')).toContain(BOUNDED);
    for (const sel of ['.content', '.stage', '.list']) {
      expect(decl('components/reveal/OrderReveal.module.css', sel, 'grid-template-columns')).toContain(BOUNDED);
    }
  });
});

describe('wide PlayerBoard keeps the player name visible (F10)', () => {
  it('the name track has a floor, so a long chip truncates instead', () => {
    expect(decl('components/game/PlayerBoard.module.css', '.row', 'grid-template-columns')[0]).toBe(
      '1.5rem auto minmax(min(6rem, 30%), 1fr) minmax(0, auto)',
    );
  });
});

describe('Settings sheet opens at the top (F3)', () => {
  it('the dialog clips instead of scrolling, and the body contains absolutely positioned content', () => {
    expect(decl('components/common/Sheet.module.css', '.dialog', 'overflow')).toEqual(['clip']);
    expect(decl('components/common/Sheet.module.css', '.body', 'position')).toEqual(['relative']);
  });
});

describe('ActionBar and StartBar labels (F7, F31, F34, F38)', () => {
  it('labels never wrap mid-label; narrow phones drop icons instead', () => {
    expect(decl('components/play/ActionBar.module.css', '.primary > span', 'white-space')).toEqual(['nowrap']);
    expect(decl('components/setup/StartBar.module.css', '.buttons > button > span', 'white-space')).toEqual(['nowrap']);
    expect(decl('components/play/ActionBar.module.css', '.bar[data-layout="bar"] .primary svg', 'display', /max-width: 25rem/)).toEqual([
      'none',
    ]);
  });

  it('Keep {gift}: the gift line wraps to two lines before it truncates', () => {
    expect(decl('components/play/ActionBar.module.css', '.keepGift', '-webkit-line-clamp')).toEqual(['2']);
    expect(decl('components/play/ActionBar.module.css', '.bar[data-layout="bar"] .keep svg', 'display', /max-width: 30rem/)).toEqual(['none']);
  });

  it('presenter idle fades the controls, not the bar band (no empty pine slab)', () => {
    expect(decl('components/play/ActionBar.module.css', '.bar[data-idle]:not(:focus-within)', 'opacity')).toEqual([]);
    expect(decl('components/play/ActionBar.module.css', '.bar[data-idle]:not(:focus-within) .inner', 'opacity')).toEqual(['0']);
    expect(decl('components/play/PlayScreen.module.css', '.screen[data-presenter] .top', 'background-color')).toEqual(['var(--bg)']);
  });

  it('short screens: the banner stops being sticky', () => {
    expect(decl('components/play/PlayScreen.module.css', '.top', 'position', /max-height: 30rem/)).toEqual(['static']);
  });
});

describe('focus is never hidden under sticky chrome (F16)', () => {
  it('html scroll-padding clears the banner and the bottom bar', () => {
    expect(decl('styles/base.css', 'html', 'scroll-padding-block-start')[0]).toContain('var(--banner-h');
    expect(decl('styles/base.css', 'html', 'scroll-padding-block-end')[0]).toContain('var(--toast-offset');
  });
});

describe('TV and Presenter palettes (F11, F12, F13)', () => {
  it('TV blocks set their own avatar fills (dark TV: dark fills; projector: light fills)', () => {
    expect(decl('styles/tokens.css', ':root[data-display="tv"]', '--avatar-1')).toEqual(['#2A3B34']);
    expect(decl('styles/tokens.css', ':root[data-display="tv"][data-tv-screen="light"]', '--avatar-1')).toEqual(['#DCE8E2']);
  });

  it('"UP NOW" uses --gold-ink, which the projector palette darkens', () => {
    expect(decl('components/game/PlayerBoard.module.css', '.board[data-size="tv"] .upNow', 'color')).toEqual(['var(--gold-ink)']);
    expect(decl('styles/tokens.css', ':root[data-display="tv"][data-tv-screen="light"]', '--gold-ink')).toEqual(['#7A5A1E']);
  });

  it('Presenter on a phone or small window keeps phone-sized type', () => {
    expect(decl('styles/tokens.css', ':root[data-presenter][data-display="tv"]', 'font-size', /max-width/)).toEqual(['100%']);
  });
});

describe('TV board and grid fit their boxes (F14, F32, F33)', () => {
  it('gift names wrap to two lines; the FROZEN pill and notches wrap inside the gift box', () => {
    expect(decl('components/game/PlayerBoard.module.css', '.tvGiftName', '-webkit-line-clamp')).toEqual(['2']);
    expect(decl('components/game/PlayerBoard.module.css', '.tvGiftMeta', 'flex-wrap')).toEqual(['wrap']);
    expect(decl('components/game/PlayerBoard.module.css', '.tvGift', 'overflow')).toEqual(['hidden']);
  });

  it('a GiftCard pill wraps below the icon instead of overlapping it; the TV grid leaves room for the seal', () => {
    expect(decl('components/common/GiftCard.module.css', '.top', 'flex-wrap')).toEqual(['wrap']);
    expect(decl('components/game/GiftGrid.module.css', '.grid[data-size="tv"] .cards', 'padding')[0]).toContain('var(--seal)');
  });
});

describe('touch targets and recap wrapping (F35, F37)', () => {
  it('rename button is 48px; segmented radios reach into the track padding', () => {
    expect(decl('components/setup/PlayerList.module.css', '.nameButton', 'min-height')).toEqual(['var(--tap)']);
    expect(decl('components/common/Segmented.module.css', '.input', 'inset')).toEqual(['-.1875rem']);
  });

  it('a recap gift name shares the line with its icon', () => {
    expect(decl('components/recap/HoldingsList.module.css', '.giftName', 'flex')).toEqual(['1 1 10rem']);
  });
});
