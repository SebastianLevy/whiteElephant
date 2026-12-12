import type { GameDoc } from '../engine/types';

export type SyncMessage = { kind: 'doc'; from: string; doc: GameDoc } | { kind: 'hello'; from: string };

export interface SyncChannel {
  post(m: SyncMessage): void;
  subscribe(cb: (m: SyncMessage) => void): () => void;
  close(): void;
}

export const CHANNEL_NAME = 'white-elephant';

/** Structural check for incoming messages (other windows may run a different build). */
export function isSyncMessage(x: unknown): x is SyncMessage {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as { kind?: unknown; from?: unknown; doc?: unknown };
  if (typeof m.from !== 'string') return false;
  if (m.kind === 'hello') return true;
  return m.kind === 'doc' && typeof m.doc === 'object' && m.doc !== null;
}

/**
 * BroadcastChannel('white-elephant'); null if unsupported. Messages are tagged with `from` by
 * the sender; this channel drops malformed messages and any message that claims to be from `tabId`.
 */
export function createSyncChannel(tabId: string): SyncChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  let bc: BroadcastChannel;
  try {
    bc = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return null;
  }
  const listeners = new Set<(m: SyncMessage) => void>();
  let closed = false;
  bc.onmessage = (ev: MessageEvent<unknown>) => {
    const m = ev.data;
    if (!isSyncMessage(m) || m.from === tabId) return;
    for (const cb of [...listeners]) cb(m);
  };
  return {
    post(m) {
      if (closed) return;
      try {
        bc.postMessage(m);
      } catch {
        // DataCloneError or a closed channel: sync is best-effort.
      }
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    close() {
      if (closed) return;
      closed = true;
      listeners.clear();
      bc.onmessage = null;
      bc.close();
    },
  };
}

/**
 * In-memory hub for tests. Delivery is synchronous and structured-cloned (like BroadcastChannel,
 * receivers never share objects with the sender). A channel never receives its own posts.
 */
export function createMemoryChannelHub(): { create(tabId: string): SyncChannel } {
  const open = new Set<{ tabId: string; listeners: Set<(m: SyncMessage) => void> }>();
  return {
    create(tabId) {
      const self = { tabId, listeners: new Set<(m: SyncMessage) => void>() };
      open.add(self);
      let closed = false;
      return {
        post(m) {
          if (closed) return;
          for (const other of [...open]) {
            if (other === self) continue;
            for (const cb of [...other.listeners]) cb(structuredClone(m));
          }
        },
        subscribe(cb) {
          self.listeners.add(cb);
          return () => {
            self.listeners.delete(cb);
          };
        },
        close() {
          closed = true;
          self.listeners.clear();
          open.delete(self);
        },
      };
    },
  };
}
