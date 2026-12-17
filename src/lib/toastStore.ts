export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs: number;
}

export type ToastInput = Omit<ToastItem, 'id' | 'durationMs' | 'tone'> & {
  tone?: ToastTone;
  durationMs?: number;
};

/** Pure reducer helpers (unit-tested). */
export function addToast(
  list: ToastItem[],
  input: ToastInput,
  id: number,
  max = 3
): ToastItem[] {
  const item: ToastItem = {
    ...input,
    id,
    tone: input.tone ?? 'info',
    durationMs: input.durationMs ?? (input.tone === 'error' ? 6000 : 3500),
  };
  return [...list, item].slice(-max);
}

export function removeToast(list: ToastItem[], id: number): ToastItem[] {
  return list.filter((t) => t.id !== id);
}
