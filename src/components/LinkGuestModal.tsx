import { useDialogA11y } from '../hooks/useDialogA11y';
import { useMemo, useState } from 'react';
import { Check, Link2, Search, UserCheck, X } from 'lucide-react';
import { linkGuestToUser } from '../lib/playerService';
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
  onLinked: (targetUserName: string) => void;
  onClose: () => void;
}) {
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose);
  const [search, setSearch] = useState('');
  const [selectedUid, setSelectedUid] = useState<string>(
    guest.linkedUserId ?? restrictToUserId ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = registeredUsers.filter(
      (u) => !u.isAnonymous && (!restrictToUserId || u.uid === restrictToUserId)
    );
    if (!term) return list;
    return list.filter((u) => {
      const hay = `${u.displayName} ${u.email ?? ''}`.toLowerCase();
      return hay.includes(term);
    });
  }, [registeredUsers, search, restrictToUserId]);

  const selectedUser = useMemo(
    () => registeredUsers.find((u) => u.uid === selectedUid) ?? null,
    [registeredUsers, selectedUid]
  );

  async function handleConfirm() {
    if (!selectedUser) return;
    setSaving(true);
    setError(null);
    try {
      await linkGuestToUser(
        guest.id,
        { uid: selectedUser.uid, displayName: selectedUser.displayName },
        currentUserId
      );
      onLinked(selectedUser.displayName);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to link guest account.'
      );
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div aria-label="Link guest to account" ref={dialogRef} {...dialogProps} className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Link Guest to Account
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Guest: <strong>{guest.displayName}</strong> ({guest.id})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close link modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Explanation & Search */}
        <div className="space-y-3 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <p className="rounded-xl bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
            Linking treats <strong>{guest.displayName}</strong> and the selected
            registered player as the same person, combining all past and future
            match stats on the leaderboard.
          </p>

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

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Registered Users List */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {filteredUsers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-700">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                No registered accounts found
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Ask the player to register an account first, then link them
                here.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredUsers.map((u) => {
                const isSelected = selectedUid === u.uid;
                return (
                  <li key={u.uid}>
                    <button
                      type="button"
                      onClick={() => setSelectedUid(u.uid)}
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
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            disabled={saving || !selectedUser}
            onClick={handleConfirm}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Link2 className="h-4 w-4" />
            {saving
              ? 'Linking Accounts...'
              : selectedUser
              ? `Link to ${selectedUser.displayName}`
              : 'Select a Registered Account'}
          </button>
        </div>
      </div>
    </div>
  );
}
