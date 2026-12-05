import { useState, type FormEvent } from 'react';
import { Check, LogOut, Save, Smartphone, User } from 'lucide-react';
import {
  InstallBanner,
  resetInstallBannerDismissal,
} from '../components/InstallBanner';
import { useAuth } from '../contexts/AuthContext';
import { getAuthProviderLabel } from '../lib/authHelpers';
import { SPORTS, SPORT_META } from '../lib/sports';
import type { Sport } from '../types';

export function ProfilePage() {
  const { user, profile, updateUserProfile, signOut } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [preferredSports, setPreferredSports] = useState<Sport[]>(
    profile?.preferredSports ?? ['table_tennis', 'tennis', 'padel']
  );
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  function toggleSport(sport: Sport) {
    setPreferredSports((prev) =>
      prev.includes(sport) ? prev.filter((s) => s !== sport) : [...prev, sport]
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedToast(false);
    try {
      await updateUserProfile({ displayName, preferredSports });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update profile.'
      );
    } finally {
      setSaving(false);
    }
  }

  function handleOpenInstallGuide() {
    resetInstallBannerDismissal();
    setShowInstallGuide((prev) => !prev);
  }

  const initials = (profile?.displayName || 'P')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <header>
        <h1 className="text-xl font-black tracking-tight text-slate-900">
          Profile
        </h1>
        <p className="text-xs text-slate-500">
          Manage your player name, sports, and app settings
        </p>
      </header>

      {/* Player Card */}
      <section className="flex items-center gap-3.5 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-lg font-black text-emerald-400">
          {initials || <User className="h-6 w-6" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-extrabold text-slate-900">
            {profile?.displayName}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              {getAuthProviderLabel(user)}
            </span>
            {profile?.email && <span className="truncate">{profile.email}</span>}
          </div>
        </div>
      </section>

      {/* Edit Form */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div>
          <label className="text-xs font-semibold text-slate-700">
            Display Name
          </label>
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700">
            Sports You Play
          </label>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {SPORTS.map((s) => {
              const meta = SPORT_META[s];
              const active = preferredSports.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSport(s)}
                  className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold transition ${
                    active
                      ? meta.activePillClass
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {savedToast ? (
            <>
              <Check className="h-4 w-4" />
              Saved!
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Profile'}
            </>
          )}
        </button>
      </form>

      {/* Install Guide Toggle */}
      <button
        type="button"
        onClick={handleOpenInstallGuide}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 shadow-2xs hover:bg-slate-50"
      >
        <Smartphone className="h-4 w-4 text-emerald-600" />
        {showInstallGuide
          ? 'Hide Home Screen Install Guide'
          : 'Show Home Screen Install Guide'}
      </button>

      {showInstallGuide && (
        <InstallBanner
          forceShow
          onDismiss={() => setShowInstallGuide(false)}
        />
      )}

      {/* Sign Out */}
      <button
        type="button"
        onClick={signOut}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 text-sm font-bold text-rose-700 transition hover:bg-rose-100"
      >
        <LogOut className="h-4 w-4" />
        Sign Out
      </button>
    </div>
  );
}
