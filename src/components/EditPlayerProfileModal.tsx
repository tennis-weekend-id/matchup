import { useDialogA11y } from '../hooks/useDialogA11y';
import { useState, type SubmitEvent } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import {
  adminUpdateGuestProfile,
  adminUpdateUserProfile,
} from '../lib/playerService';
import { SPORTS, SPORT_META } from '../lib/sports';
import type { PlayerDirectoryEntry, Sport } from '../types';

export function EditPlayerProfileModal({
  player,
  onSaved,
  onClose,
}: {
  player: PlayerDirectoryEntry;
  onSaved: (updatedName: string) => void;
  onClose: () => void;
}) {
  const { ref: dialogRef, dialogProps } = useDialogA11y<HTMLFormElement>(onClose);
  const [displayName, setDisplayName] = useState(player.displayName);
  const [preferredSports, setPreferredSports] = useState<Sport[]>(
    player.preferredSports ?? []
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleSport(sport: Sport) {
    setPreferredSports((prev) =>
      prev.includes(sport) ? prev.filter((s) => s !== sport) : [...prev, sport]
    );
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Player name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const savedName = player.isGuestWalkIn
        ? await adminUpdateGuestProfile(player.id, {
            displayName,
            preferredSports,
          })
        : await adminUpdateUserProfile(player.id, {
            displayName,
            preferredSports,
          });
      onSaved(savedName);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update player profile.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4 dark:bg-black/70"
      onClick={onClose}
    >
      <form aria-label="Edit player profile" ref={dialogRef} {...dialogProps}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-t-3xl bg-white p-4 shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
                Edit Player Profile
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {player.isGuestWalkIn ? 'Guest Profile' : 'Registered Account'}
                {player.email ? ` · ${player.email}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit player modal"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Display Name
          </label>
          <input
            type="text"
            required
            maxLength={60}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Sports Played
          </label>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {SPORTS.map((s) => {
              const meta = SPORT_META[s];
              const active = preferredSports.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSport(s)}
                  className={`min-h-[40px] rounded-xl border px-2 text-xs font-bold transition ${
                    active
                      ? meta.activePillClass
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
            Select all sports this player participates in.
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            <Check className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
