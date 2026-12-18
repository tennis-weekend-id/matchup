export interface SyncStatusState {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

type Listener = (state: SyncStatusState) => void;

const listeners = new Set<Listener>();
let state: SyncStatusState = { fromCache: false, hasPendingWrites: false };
let refreshHandler: (() => Promise<void>) | null = null;

export function setSyncRefreshHandler(fn: (() => Promise<void>) | null): void {
  refreshHandler = fn;
}

export function setSyncStatus(next: SyncStatusState): void {
  if (
    state.fromCache === next.fromCache &&
    state.hasPendingWrites === next.hasPendingWrites
  ) {
    return;
  }
  state = next;
  listeners.forEach((l) => l(state));
}

export function subscribeSyncStatus(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

export function triggerSyncRefresh(): void {
  void refreshHandler?.();
}
