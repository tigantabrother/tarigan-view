import type { TickIndicatorSnapshot } from '@/types/market';

type Listener = (paneId: string, snapshot: TickIndicatorSnapshot | null) => void;

const snapshots = new Map<string, TickIndicatorSnapshot | null>();
const listeners = new Set<Listener>();

export function publishActiveTickSnapshot(
  paneId: string,
  snapshot: TickIndicatorSnapshot | null,
): void {
  snapshots.set(paneId, snapshot);
  for (const listener of listeners) {
    try {
      listener(paneId, snapshot);
    } catch {
      // Keep other subscribers healthy
    }
  }
}

export function getLatestTickSnapshot(paneId: string): TickIndicatorSnapshot | null {
  return snapshots.get(paneId) ?? null;
}

export function subscribeTickSnapshot(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
