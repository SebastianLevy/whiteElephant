import { cleanup, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsSheet } from '../components/play/SettingsSheet';
import { LandingScreen } from '../components/landing/LandingScreen';
import { PlayScreen } from '../components/play/PlayScreen';
import { RecapScreen } from '../components/recap/RecapScreen';
import { OrderReveal } from '../components/reveal/OrderReveal';
import { SetupScreen } from '../components/setup/SetupScreen';
import { TvScreen } from '../components/tv/TvScreen';
import type { GameEvent, Phase } from '../engine/types';
import { doneWithExtras, finalRound, midChainFrozen, setup4, turnStart } from './fixtures';
import { renderWithStore } from './renderWithStore';

/*
 * Gate 2 integration smoke test: every screen from every track renders against the real store in
 * every phase without throwing or logging a React error, and keeps one h1 (App adds the <main>).
 */

const PHASES: ReadonlyArray<[string, readonly GameEvent[], Phase]> = [
  ['empty setup', [], 'setup'],
  ['setup with 4 players', setup4, 'setup'],
  ['turn start', turnStart, 'playing'],
  ['mid-chain, a gift frozen', midChainFrozen, 'playing'],
  ['final round', finalRound, 'final'],
  ['done with extras', doneWithExtras, 'done'],
];

const ALL: readonly Phase[] = ['setup', 'playing', 'final', 'done'];

/** Each screen, and the phases App lets it show in (§5.1, Gate 2 notes); elsewhere App redirects. */
const SCREENS: ReadonlyArray<[string, () => ReactElement, readonly Phase[]]> = [
  ['LandingScreen', () => <LandingScreen />, ALL],
  ['SetupScreen', () => <SetupScreen />, ['setup']],
  ['OrderReveal', () => <OrderReveal />, ALL],
  ['PlayScreen', () => <PlayScreen />, ['playing', 'final', 'done']],
  ['TvScreen', () => <TvScreen />, ALL],
  ['RecapScreen', () => <RecapScreen />, ['done']],
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const a of ['data-display', 'data-density', 'data-presenter']) document.documentElement.removeAttribute(a);
});

describe.each(PHASES)('%s', (_label, events, phase) => {
  it.each(SCREENS)('%s renders cleanly (one h1 where App shows it, never a <main>)', (name, make, phases) => {
    const error = vi.spyOn(console, 'error');
    const { store } = renderWithStore(make(), { events });
    expect(error).not.toHaveBeenCalled();
    expect(document.querySelector('main')).toBeNull();
    // App sends #/reveal back to setup until there are 2 players to reveal.
    const shown = phases.includes(phase) && !(name === 'OrderReveal' && store.getSnapshot().state.order.length < 2);
    if (shown) expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('SettingsSheet opens with the house rules for this phase', () => {
    const error = vi.spyOn(console, 'error');
    renderWithStore(<SettingsSheet open onClose={() => {}} />, { events });
    expect(error).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'House rules' })).toBeInTheDocument();
  });
});
