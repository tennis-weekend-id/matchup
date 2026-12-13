import { useRef, useState, type ReactNode, type SubmitEvent, type TouchEvent } from 'react';
import { Check, ChevronLeft, Pencil, Trash2, X } from 'lucide-react';

interface SwipeableGuestRowProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: boolean;
  onEditingChange?: (editing: boolean) => void;
  canEdit: boolean;
  canDelete: boolean;
  busy?: boolean;
  displayName: string;
  onRename: (newName: string) => Promise<void>;
  onDelete: () => void;
  children: ReactNode;
}

export function SwipeableGuestRow({
  isOpen,
  onOpenChange,
  editing: controlledEditing,
  onEditingChange,
  canEdit,
  canDelete,
  busy = false,
  displayName,
  onRename,
  onDelete,
  children,
}: SwipeableGuestRowProps) {
  const hasActions = canEdit || canDelete;
  const actionWidth = (canEdit ? 60 : 0) + (canDelete ? 60 : 0);

  const [uncontrolledEditing, setUncontrolledEditing] = useState(false);
  const editing = controlledEditing ?? uncontrolledEditing;
  function setEditing(next: boolean) {
    if (controlledEditing === undefined) {
      setUncontrolledEditing(next);
    }
    onEditingChange?.(next);
  }
  const [draftName, setDraftName] = useState(displayName);
  const [savingRename, setSavingRename] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<number | null>(null);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const isHorizontalSwipe = useRef<boolean | null>(null);

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    if (!hasActions || editing || e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    isHorizontalSwipe.current = null;
  }

  function handleTouchMove(e: TouchEvent<HTMLDivElement>) {
    if (
      !hasActions ||
      editing ||
      touchStartX.current === null ||
      touchStartY.current === null
    ) {
      return;
    }

    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;

    if (isHorizontalSwipe.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      isHorizontalSwipe.current = Math.abs(dx) > Math.abs(dy);
    }

    if (!isHorizontalSwipe.current) return;

    const base = isOpen ? -actionWidth : 0;
    const next = Math.max(-actionWidth, Math.min(0, base + dx));
    setDragOffset(next);
  }

  function handleTouchEnd() {
    if (dragOffset !== null) {
      const shouldOpen = dragOffset < -(actionWidth * 0.4);
      onOpenChange(shouldOpen);
    }
    touchStartX.current = null;
    touchStartY.current = null;
    isHorizontalSwipe.current = null;
    setDragOffset(null);
  }

  async function handleSubmitRename(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) return;
    if (trimmed === displayName.trim()) {
      setEditing(false);
      onOpenChange(false);
      return;
    }
    setSavingRename(true);
    setRenameError(null);
    try {
      await onRename(trimmed);
      setEditing(false);
      onOpenChange(false);
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : 'Failed to rename guest.'
      );
    } finally {
      setSavingRename(false);
    }
  }

  if (editing) {
    return (
      <li className="bg-slate-50/70 px-4 py-3 dark:bg-slate-800/40">
        <form onSubmit={handleSubmitRename} className="space-y-1.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              autoFocus
              maxLength={60}
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                setRenameError(null);
              }}
              aria-label={`Edit name for ${displayName}`}
              className="h-10 min-w-0 flex-1 rounded-xl border border-emerald-400 bg-white px-3 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-emerald-600 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-emerald-900/60"
            />
            <button
              type="submit"
              disabled={savingRename || busy || !draftName.trim()}
              aria-label="Save guest name"
              className="inline-flex h-10 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {savingRename ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              disabled={savingRename}
              onClick={() => {
                setDraftName(displayName);
                setRenameError(null);
                setEditing(false);
              }}
              aria-label="Cancel guest rename"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {renameError && (
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
              {renameError}
            </p>
          )}
        </form>
      </li>
    );
  }

  const translateX = dragOffset !== null ? dragOffset : isOpen ? -actionWidth : 0;

  return (
    <li className="relative overflow-hidden">
      {hasActions && (
        <div
          aria-hidden={!isOpen}
          className="absolute inset-y-0 right-0 flex items-stretch"
          style={{ width: `${actionWidth}px` }}
        >
          {canEdit && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDraftName(displayName);
                setRenameError(null);
                setEditing(true);
              }}
              aria-label={`Edit guest ${displayName}`}
              className="flex flex-1 flex-col items-center justify-center gap-0.5 bg-amber-500 text-[10px] font-bold text-white transition hover:bg-amber-600 disabled:opacity-50"
            >
              <Pencil className="h-4 w-4" />
              <span>Edit</span>
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onOpenChange(false);
                onDelete();
              }}
              aria-label={`Delete guest ${displayName}`}
              className="flex flex-1 flex-col items-center justify-center gap-0.5 bg-rose-600 text-[10px] font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          transform: `translateX(${translateX}px)`,
          transition: dragOffset !== null ? 'none' : 'transform 180ms ease-out',
        }}
        className="relative flex items-center justify-between gap-2.5 bg-white px-4 py-3 dark:bg-slate-900"
      >
        <div className="min-w-0 flex-1">{children}</div>
        {hasActions && (
          <button
            type="button"
            onClick={() => onOpenChange(!isOpen)}
            aria-label={
              isOpen
                ? `Hide actions for ${displayName}`
                : `Show edit and delete actions for ${displayName}`
            }
            title="Slide left or tap for Edit / Delete"
            className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          >
            <ChevronLeft
              className={`h-4 w-4 transition-transform ${
                isOpen ? 'rotate-180 text-slate-700 dark:text-slate-200' : ''
              }`}
            />
          </button>
        )}
      </div>
    </li>
  );
}
