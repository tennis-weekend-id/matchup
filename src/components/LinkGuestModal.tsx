import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Loader2,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { GuestMigrationPlan } from '../lib/guestMigration';
import {
  executeGuestHistoryTransfer,
  previewGuestHistoryTransfer,
  type GuestMigrationResult,
} from '../lib/guestMigrationService';
import type { GuestPlayer, UserProfile } from '../types';

export function LinkGuestModal({
  guest,
  registeredUsers,
  currentUserId,
  restrictToUserId,
  onLinked,
  onClose,
}: {
  guest: GuestPlayer;
  registeredUsers: UserProfile[];
  currentUserId: string;
  restrictToUserId?: string;
  onLinked: (targetUserName: string, result: GuestMigrationResult) => void;
  onClose: () => void;
}) {
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose);
  const lockedUserId = guest.linkedUserId ?? restrictToUserId;
  const isFinalizingLegacyLink = Boolean(
    guest.linkedUserId && !guest.historyMigratedAt
  );

  const [search, setSearch] = useState('');
  const [selectedUid, setSelectedUid] = useState<string>(lockedUserId ?? '');
  const [deleteAfterTransfer, setDeleteAfterTransfer] = useState(true);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewPlan, setPreviewPlan] = useState<GuestMigrationPlan | null>(
    null
  );
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = registeredUsers.filter(
      (u) => !u.isAnonymous && (!lockedUserId || u.uid === lockedUserId)
    );
    if (!term) return list;
    return list.filter((u) => {
      const hay = `${u.displayName} ${u.email ?? ''}`.toLowerCase();
      return hay.includes(term);
    });
  }, [registeredUsers, search, lockedUserId]);

  const selectedUser = useMemo(() => {
    if (!selectedUid) return null;
    const found = registeredUsers.find((u) => u.uid === selectedUid);
    if (found) return found;
    if (guest.linkedUserId && guest.linkedUserId === selectedUid) {
      return {
        uid: guest.linkedUserId,
        displayName: guest.linkedUserName || 'Player',
        email: null,
        isAnonymous: false,
        preferredSports: [],
        createdAt: 0,
        updatedAt: 0,
      } satisfies UserProfile;
    }
    return null;
  }, [registeredUsers, selectedUid, guest.linkedUserId, guest.linkedUserName]);

  const selectedUserUid = selectedUser?.uid ?? '';
  const selectedUserName = selectedUser?.displayName ?? '';

  useEffect(() => {
    if (!selectedUserUid) {
      setPreviewPlan(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewPlan(null);

    previewGuestHistoryTransfer(
      { id: guest.id, displayName: guest.displayName },
      { uid: selectedUserUid, displayName: selectedUserName },
      currentUserId
    )
      .then((plan) => {
        if (!cancelled) {
          setPreviewPlan(plan);
          setPreviewLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(
            err instanceof Error
              ? err.message
              : 'Failed to scan guest match history.'
          );
          setPreviewLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    guest.id,
    guest.displayName,
    selectedUserUid,
    selectedUserName,
    currentUserId,
  ]);

  async function handleConfirm() {
    if (!selectedUser || !previewPlan) return;
    setSaving(true);
    setError(null);
    try {
      const result = await executeGuestHistoryTransfer(previewPlan, {
        guest,
        targetUser: {
          uid: selectedUser.uid,
          displayName: selectedUser.displayName,
        },
        actorUid: currentUserId,
        deleteGuestAfterTransfer: deleteAfterTransfer,
      });
      onLinked(selectedUser.displayName, result);
    } catch (err) {
      const rawMessage =
        err instanceof Error ? err.message : 'Failed to transfer guest history.';
      setError(
        rawMessage.toLowerCase().includes('permission')
          ? 'Permission denied while transferring history. Deploy the latest firestore.rules in Firebase Console and try again.'
          : rawMessage
      );
      setSaving(false);
    }
  }

  const showUserPicker = !lockedUserId;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div
        aria-label="Link guest and transfer history"
        ref={dialogRef}
        {...dialogProps}
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {isFinalizingLegacyLink
                ? 'Transfer Guest History'
                : 'Link & Transfer History'}
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Guest: <strong>{guest.displayName}</strong>
              {selectedUser ? (
                <>
                  {' '}
                  <ArrowRight className="inline h-3 w-3" />{' '}
                  <strong>{selectedUser.displayName}</strong>
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close link modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <p className="rounded-xl bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
            All matches, meet rosters, and Mahjong records for{' '}
            <strong>{guest.displayName}</strong> will be permanently carried
            over under the registered player&apos;s name so you can safely
            delete the guest account.
          </p>

          {showUserPicker && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search registered accounts..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
            </div>
          )}

          {/* Registered Users List */}
          {showUserPicker ? (
            filteredUsers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center dark:border-slate-700">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  No registered accounts found
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Ask the player to register an account first, then link them
                  here.
                </p>
              </div>
            ) : (
              <ul className="max-h-48 space-y-2 overflow-y-auto pr-0.5">
                {filteredUsers.map((u) => {
                  const isSelected = selectedUid === u.uid;
                  return (
                    <li key={u.uid}>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setSelectedUid(u.uid);
                          setError(null);
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500 dark:border-indigo-500 dark:bg-indigo-950/50'
                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                              {u.displayName}
                            </span>
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                              <UserCheck className="h-2.5 w-2.5" />
                              Registered
                            </span>
                          </div>
                          {u.email && (
                            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {u.email}
                            </div>
                          )}
                        </div>

                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                            isSelected
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                          }`}
                        >
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : selectedUser ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 dark:border-indigo-800/70 dark:bg-indigo-950/40">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Target Player Account
                </div>
                <div className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  {selectedUser.displayName}
                </div>
                {selectedUser.email && (
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {selectedUser.email}
                  </div>
                )}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                <UserCheck className="h-3.5 w-3.5" />
                Registered
              </span>
            </div>
          ) : null}

          {/* Migration Preview */}
          {selectedUser && (
            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Transfer Preview
              </div>

              {previewLoading ? (
                <div className="flex items-center gap-2 py-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                  Scanning matches, meets, and Mahjong history...
                </div>
              ) : previewError ? (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  {previewError}
                </div>
              ) : previewPlan ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-white p-2 shadow-2xs dark:bg-slate-900">
                      <div className="text-base font-black text-slate-900 dark:text-slate-100">
                        {previewPlan.summary.matchesCount}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {previewPlan.summary.matchesCount === 1
                          ? 'Match'
                          : 'Matches'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white p-2 shadow-2xs dark:bg-slate-900">
                      <div className="text-base font-black text-slate-900 dark:text-slate-100">
                        {previewPlan.summary.meetsCount}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {previewPlan.summary.meetsCount === 1
                          ? 'Meet'
                          : 'Meets'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white p-2 shadow-2xs dark:bg-slate-900">
                      <div className="text-base font-black text-slate-900 dark:text-slate-100">
                        {previewPlan.summary.mahjongMeetsCount}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Mahjong
                      </div>
                    </div>
                  </div>

                  {previewPlan.summary.matchesCount === 0 &&
                  previewPlan.summary.meetsCount === 0 ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      No past matches or meets still reference{' '}
                      <strong>{guest.displayName}</strong>. Completing transfer
                      will mark this guest ready to delete.
                    </p>
                  ) : (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      These records will be permanently rewritten under{' '}
                      <strong>{selectedUser.displayName}</strong>. This action
                      cannot be undone via Unlink.
                    </p>
                  )}

                  {previewPlan.conflicts.length > 0 && (
                    <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        {previewPlan.conflicts.length} conflicting{' '}
                        {previewPlan.conflicts.length === 1
                          ? 'record'
                          : 'records'}{' '}
                        will be skipped
                      </div>
                      <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
                        {previewPlan.conflicts.slice(0, 4).map((c) => (
                          <li key={`${c.kind}-${c.id}`}>
                            <span className="font-semibold">{c.label}:</span>{' '}
                            {c.reason}
                          </li>
                        ))}
                        {previewPlan.conflicts.length > 4 && (
                          <li>
                            +{previewPlan.conflicts.length - 4} more conflicting
                            record(s)
                          </li>
                        )}
                      </ul>
                    </div>
                  )}
                </div>
              ) : null}

              {/* Delete Guest Option */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
                <input
                  type="checkbox"
                  checked={deleteAfterTransfer}
                  disabled={saving}
                  onChange={(e) => setDeleteAfterTransfer(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <Trash2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    Delete guest &quot;{guest.displayName}&quot; after transfer
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Recommended — all history is carried over to{' '}
                    {selectedUser.displayName}. Uncheck if you prefer to remove
                    the guest manually later.
                  </p>
                </div>
              </label>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            disabled={saving || previewLoading || !selectedUser || !previewPlan}
            onClick={handleConfirm}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Transferring History...
              </>
            ) : selectedUser ? (
              <>
                <ArrowRight className="h-4 w-4" />
                {deleteAfterTransfer
                  ? `Transfer to ${selectedUser.displayName} & Delete Guest`
                  : `Transfer History to ${selectedUser.displayName}`}
              </>
            ) : (
              'Select a Registered Account'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
