import { useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react';
import {
  Check,
  Link2,
  LogOut,
  Monitor,
  Moon,
  Save,
  Smartphone,
  Sun,
  Unlink,
  User,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  InstallBanner,
  resetInstallBannerDismissal,
} from '../components/InstallBanner';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { getAuthProviderLabel } from '../lib/authHelpers';
import { normalizePlayerName } from '../lib/guestIdentity';
import {
  linkGuestNameToUser,
  linkGuestToUser,
  unlinkGuest,
} from '../lib/playerService';
import { SPORTS, SPORT_META } from '../lib/sports';
import type { GuestPlayer, Sport } from '../types';

export function ProfilePage() {
  const { user, profile, updateUserProfile, signOut } = useAuth();
  const { guests } = useAppData();
  const { preference, resolvedTheme, setPreference } = useTheme();
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [preferredSports, setPreferredSports] = useState<Sport[]>(
    profile?.preferredSports ?? ['table_tennis', 'tennis', 'padel']
  );
  const nameDirtyRef = useRef(false);
  const sportsDirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    if (!nameDirtyRef.current) {
      setDisplayName(profile.displayName);
    }
    if (!sportsDirtyRef.current) {
      setPreferredSports(
        profile.preferredSports.length > 0
          ? profile.preferredSports
          : ['table_tennis', 'tennis', 'padel']
      );
    }
  }, [profile]);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [selectedGuestId, setSelectedGuestId] = useState('');
  const [legacyGuestName, setLegacyGuestName] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const linkedToMe = useMemo(
    () =>
      profile ? guests.filter((g) => g.linkedUserId === profile.uid) : [],
    [guests, profile]
  );

  const unlinkedGuests = useMemo(
    () => guests.filter((g) => !g.linkedUserId),
    [guests]
  );

  const suggestedGuest = useMemo(() => {
    if (!profile) return null;
    const myNorm = normalizePlayerName(profile.displayName);
    if (!myNorm) return null;
    return unlinkedGuests.find((g) => g.normalizedName === myNorm) ?? null;
  }, [profile, unlinkedGuests]);

  async function handleLinkSelectedGuest(guest: GuestPlayer) {
    if (!user || !profile) return;
    setLinkBusy(true);
    setLinkError(null);
    setLinkFeedback(null);
    try {
      await linkGuestToUser(
        guest.id,
        { uid: profile.uid, displayName: profile.displayName },
        user.uid
      );
      setSelectedGuestId('');
      setLinkFeedback(
        `Linked guest "${guest.displayName}" to your account — all past & future stats are now combined.`
      );
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : 'Failed to link guest account.'
      );
    } finally {
      setLinkBusy(false);
    }
  }

  async function handleLinkByName(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user || !profile || !legacyGuestName.trim()) return;
    setLinkBusy(true);
    setLinkError(null);
    setLinkFeedback(null);
    try {
      const linked = await linkGuestNameToUser(
        legacyGuestName,
        { uid: profile.uid, displayName: profile.displayName },
        user.uid
      );
      setLegacyGuestName('');
      setLinkFeedback(
        `Linked guest "${linked.displayName}" to your account — all past & future stats are now combined.`
      );
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : 'Failed to link guest name.'
      );
    } finally {
      setLinkBusy(false);
    }
  }

  async function handleUnlinkMyGuest(guest: GuestPlayer) {
    setLinkBusy(true);
    setLinkError(null);
    setLinkFeedback(null);
    try {
      await unlinkGuest(guest.id);
      setLinkFeedback(`Unlinked guest "${guest.displayName}".`);
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : 'Failed to unlink guest.'
      );
    } finally {
      setLinkBusy(false);
    }
  }

  function toggleSport(sport: Sport) {
    sportsDirtyRef.current = true;
    setPreferredSports((prev) =>
      prev.includes(sport) ? prev.filter((s) => s !== sport) : [...prev, sport]
    );
  }

  async function handleSave(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedToast(false);
    try {
      await updateUserProfile({ displayName, preferredSports });
      nameDirtyRef.current = false;
      sportsDirtyRef.current = false;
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
        <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
          Profile
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Manage your player name, sports, and app settings
        </p>
      </header>

      {/* Player Card */}
      <section className="flex items-center gap-3.5 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-lg font-black text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700">
          {initials || <User className="h-6 w-6" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-extrabold text-slate-900 dark:text-slate-100">
            {profile?.displayName}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {getAuthProviderLabel(user)}
            </span>
            {profile?.email && <span className="truncate">{profile.email}</span>}
          </div>
        </div>
      </section>

      {/* Appearance / Dark Mode */}
      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              Appearance
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {preference === 'system'
                ? `Following device setting (${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
                : `${preference === 'dark' ? 'Dark' : 'Light'} mode enabled`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
          {(
            [
              { id: 'system', label: 'System', icon: Monitor },
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'dark', label: 'Dark', icon: Moon },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = preference === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPreference(id)}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Edit Form */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Display Name
          </label>
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => {
              nameDirtyRef.current = true;
              setDisplayName(e.target.value);
            }}
            className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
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

      {/* Link Past Guest Account (Registered Users Only) */}
      {profile && !profile.isAnonymous && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                Link Past Guest Stats
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Played as a walk-in guest before registering? Link it to combine
                your leaderboard stats.
              </p>
            </div>
          </div>

          {suggestedGuest && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 dark:border-indigo-800/70 dark:bg-indigo-950/50">
              <div className="min-w-0 text-xs text-indigo-900 dark:text-indigo-200">
                Found matching guest{' '}
                <strong>{suggestedGuest.displayName}</strong>
              </div>
              <button
                type="button"
                disabled={linkBusy}
                onClick={() => handleLinkSelectedGuest(suggestedGuest)}
                className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Link Now
              </button>
            </div>
          )}

          {linkedToMe.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Linked Guest Profiles ({linkedToMe.length})
              </div>
              <ul className="space-y-1.5">
                {linkedToMe.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 px-3 py-2 dark:border-indigo-900/70 dark:bg-indigo-950/30"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                        {g.displayName}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                        {g.id}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={linkBusy}
                      onClick={() => handleUnlinkMyGuest(g)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Unlink className="h-3 w-3" />
                      Unlink
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {unlinkedGuests.length > 0 && (
            <div className="flex gap-2">
              <select
                aria-label="Select existing guest to link"
                value={selectedGuestId}
                onChange={(e) => setSelectedGuestId(e.target.value)}
                className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">Select an unlinked guest...</option>
                {unlinkedGuests.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.displayName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={linkBusy || !selectedGuestId}
                onClick={() => {
                  const g = unlinkedGuests.find(
                    (item) => item.id === selectedGuestId
                  );
                  if (g) handleLinkSelectedGuest(g);
                }}
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Link2 className="h-3.5 w-3.5" />
                Link
              </button>
            </div>
          )}

          <form onSubmit={handleLinkByName} className="flex gap-2">
            <input
              type="text"
              value={legacyGuestName}
              onChange={(e) => setLegacyGuestName(e.target.value)}
              placeholder="Or type past guest name (e.g. Budi)..."
              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={linkBusy || !legacyGuestName.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Link Name
            </button>
          </form>

          {linkFeedback && (
            <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              {linkFeedback}
            </div>
          )}
          {linkError && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {linkError}
            </div>
          )}
        </section>
      )}

      {/* Install Guide Toggle */}
      <button
        type="button"
        onClick={handleOpenInstallGuide}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 shadow-2xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <Smartphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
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
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 text-sm font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950"
      >
        <LogOut className="h-4 w-4" />
        Sign Out
      </button>

      {/* Club Brand Footer */}
      <div className="flex items-center justify-center gap-2 pt-2 pb-1 text-xs font-semibold text-slate-400 dark:text-slate-500">
        <BrandLogo size="xs" />
        <span>MatchUp · by Tennis Weekend</span>
      </div>
    </div>
  );
}
