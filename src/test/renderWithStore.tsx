import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { LiveRegion } from '../components/common/LiveRegion';
import { ToastHost } from '../components/common/Toast';
import type { GameEvent } from '../engine/types';
import { createGameStore, StoreProvider, type GameStore } from '../store/gameStore';
import { memoryStorage } from './memoryStorage';

export interface RenderWithStoreOptions extends Omit<RenderOptions, 'wrapper' | 'queries'> {
  /** Dispatched in order before rendering; any rejection fails the test. */
  events?: readonly GameEvent[];
  /** Use an existing store instead of creating one (e.g. to share it between renders). */
  store?: GameStore;
}

/**
 * Renders `ui` inside StoreProvider with ToastHost and LiveRegion mounted, backed by a fresh
 * memory-only store: createGameStore({ storage: memoryStorage(), channel: null, lock: null }).
 */
export function renderWithStore(
  ui: ReactElement,
  { events = [], store: given, ...options }: RenderWithStoreOptions = {},
): RenderResult & { store: GameStore } {
  const store = given ?? createGameStore({ storage: memoryStorage(), channel: null, lock: null });
  for (const [i, event] of events.entries()) {
    const result = store.dispatch(event);
    if (!result.ok) {
      throw new Error(`renderWithStore: event ${i} (${event.type}) rejected: ${result.error.code} ${result.error.message}`);
    }
  }
  const view = render(
    <StoreProvider store={store}>
      {ui}
      <ToastHost />
      <LiveRegion />
    </StoreProvider>,
    options,
  );
  return { ...view, store };
}
