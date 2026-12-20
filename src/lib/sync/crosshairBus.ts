export interface CrosshairSyncEvent {
  sourcePaneId: string;
  timestamp: number | null;
  dataIndex: number | null;
}

type CrosshairListener = (event: CrosshairSyncEvent) => void;

const listeners = new Set<CrosshairListener>();

export function emitCrosshairSync(event: CrosshairSyncEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Keep other panes alive if one throws
    }
  }
}

export function subscribeCrosshairSync(listener: CrosshairListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
