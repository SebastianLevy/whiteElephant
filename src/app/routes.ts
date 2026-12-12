/**
 * Route resolution by phase (SPEC §5.1 and the Gate 2 integration decisions). Pure functions, so App
 * can render the right screen in the same pass that decides on a redirect (no flash of a wrong screen).
 */
import type { GameState, Phase } from '../engine/types';
import type { Route } from '../hooks/useHashRoute';

/** Where a game in this phase lives when the current route isn't allowed. */
export function defaultRoute(phase: Phase): Route {
  switch (phase) {
    case 'setup':
      return 'setup';
    case 'playing':
    case 'final':
      return 'play';
    case 'done':
      return 'recap';
  }
}

const ALLOWED: Readonly<Record<Phase, readonly Route[]>> = {
  setup: ['landing', 'setup', 'reveal', 'tv'],
  playing: ['landing', 'play', 'reveal', 'tv'],
  final: ['landing', 'play', 'reveal', 'tv'],
  done: ['landing', 'recap', 'play', 'tv'],
};

export interface ResolveOptions {
  /**
   * True on first load (or a reload), before any in-app navigation. Landing is reachable in every
   * phase from inside the app, but a reload on `#/` mid-game resumes on the phase default (§8.4).
   */
  initial: boolean;
}

/** The route App shows for `route` in `state`: `route` itself when allowed, otherwise the phase default. */
export function resolveRoute(route: Route, state: GameState, { initial }: ResolveOptions): Route {
  const { phase } = state;
  if (!ALLOWED[phase].includes(route)) return defaultRoute(phase);
  if (route === 'landing' && initial && phase !== 'setup') return defaultRoute(phase);
  // Nothing to reveal until there are two players in the order.
  if (route === 'reveal' && state.order.length < 2) return defaultRoute(phase);
  return route;
}

/** Snow (§0, §5.1): Landing and Reveal, and the TV before and after the game. Never Setup, Play or Recap. */
export function snowEnabled(route: Route, phase: Phase): boolean {
  if (route === 'landing' || route === 'reveal') return true;
  if (route === 'tv') return phase === 'setup' || phase === 'done';
  return false;
}

/** App's own Undo/Redo keys stand down where a screen owns them (Play) or nothing is editable (TV). */
export function appUndoKeys(route: Route): boolean {
  return route !== 'play' && route !== 'tv';
}

/** The browser tab title: "Office Swap · White Elephant", or just "White Elephant". */
export function documentTitle(gameTitle: string, appName: string): string {
  return gameTitle ? `${gameTitle} · ${appName}` : appName;
}
