import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/** A "We drew numbers" draw in progress: how far it got, and how to bring it back into view. */
export interface DrawProgress {
  placed: number;
  total: number;
  /** Scroll the draw into view and focus its "Who has #k?" prompt. */
  focus: () => void;
}

interface DrawProgressApi {
  progress: DrawProgress | null;
  setProgress: (p: DrawProgress | null) => void;
}

const DrawProgressContext = createContext<DrawProgressApi | null>(null);

/**
 * Setup-screen UI state shared between NumberDraw (which owns the draw) and StartBar (which must
 * not start the game over a half-finished draw and silently drop it). Local to #/setup: it is UI
 * state, never part of the game doc.
 */
export function DrawProgressProvider({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState<DrawProgress | null>(null);
  const value = useMemo(() => ({ progress, setProgress }), [progress]);
  return <DrawProgressContext.Provider value={value}>{children}</DrawProgressContext.Provider>;
}

/** The current draw, or null (no draw open, or rendered outside SetupScreen). */
export function useDrawProgress(): DrawProgress | null {
  return useContext(DrawProgressContext)?.progress ?? null;
}

/** For NumberDraw: report progress (null clears it). A no-op outside the provider. */
export function useReportDrawProgress(): (p: DrawProgress | null) => void {
  return useContext(DrawProgressContext)?.setProgress ?? noop;
}

function noop(): void {}

/** Visible reason on "Let's go" while a draw has at least one number placed. */
export function drawBlockReason(p: DrawProgress | null): string | null {
  if (!p || p.placed === 0) return null;
  return `Finish the number draw (${p.placed} of ${p.total} placed)`;
}
