type Listener = (needsRefresh: boolean) => void;

const listeners = new Set<Listener>();
let needsRefresh = false;
let updater: ((reload?: boolean) => Promise<void>) | null = null;

export function setPwaUpdater(fn: (reload?: boolean) => Promise<void>) {
  updater = fn;
}

export function markPwaNeedsRefresh() {
  needsRefresh = true;
  listeners.forEach((l) => l(true));
}

export function subscribePwaUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(needsRefresh);
  return () => {
    listeners.delete(listener);
  };
}

export function applyPwaUpdate() {
  void updater?.(true);
}
