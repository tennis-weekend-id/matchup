import { useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Link2,
  LogOut,
  Monitor,
  Moon,
  Save,
  Smartphone,
  Sun,
  Trash2,
  Unlink,
  User,
} from 'lucide-react';
import { AppFooter } from '../components/AppFooter';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  InstallBanner,
  resetInstallBannerDismissal,
} from '../components/InstallBanner';
import { LinkGuestModal } from '../components/LinkGuestModal';
import { NotificationSettingsCard } from '../components/NotificationSettingsCard';
import { PlayerStatsModal } from '../components/PlayerStatsModal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { useTheme } from '../contexts/ThemeContext';
import { getAuthProviderLabel } from '../lib/authHelpers';
import { normalizePlayerName } from '../lib/guestIdentity';
import { formatGuestTransferFeedback } from '../lib/guestMigrationService';
import {
  computeLeaderboard,
  computePlayerDetailStats,
  getAvailableSeasonYears,
  getCurrentSeasonYear,
} from '../lib/leaderboard';
import { getMeetStartsAtMs } from '../lib/meetStatus';
import {
  canDeleteGuest,
  canTransferLinkedGuestHistory,
  canUnlinkGuest,
} from '../lib/permissions';
import {
  createOrGetGuest,
  deleteGuest,
  unlinkGuest,
} from '../lib/playerService';
import { SPORTS, SPORT_META } from '../lib/sports';
import type { GuestPlayer, Sport } from '../types';

export function ProfilePage() {
  const { user, profile, updateUserProfile, signOut } = useAuth();
  const { meets } = useChatReads();
  const {
    users,
    guests,
    guestLinks,
    guestNames,
    userNames,
    completedMatches,
    ensureCompletedMatches,
  } = useAppData();
  const { preference, resolvedTheme, setPreference } = useTheme();
  const [selectedSeason, setSelectedSeason] = useState<number | 'all'>(() =>
    getCurrentSeasonYear()
  );
  const [showMyStatsModal, setShowMyStatsModal] = useState(false);

  useEffect(() => {
    ensureCompletedMatches();
  }, [ensureCompletedMatches]);

  const meetDateById = useMemo(
    () => new Map(meets.map((m) => [m.id, m.date])),
    [meets]
  );
  const meetStartsAtMsById = useMemo(
    () => new Map(meets.map((m) => [m.id, getMeetStartsAtMs(m)])),
    [meets]
  );
  const meetTitleById = useMemo(
    () => new Map(meets.map((m) => [m.id, m.title])),
    [meets]
  );
  const availableSeasons = useMemo(
    () => getAvailableSeasonYears(completedMatches, meetDateById),
    [completedMatches, meetDateById]
  );
  const seasonYearNum = selectedSeason === 'all' ? undefined : selectedSeason;
  const myLeaderboardRow = useMemo(() => {
    if (!profile?.uid) return null;
    const rows = computeLeaderboard(completedMatches, 'all', {
      seasonYear: seasonYearNum,
      guestLinks,
      guestNames,
      userNames,
      meetDateById,
      meetStartsAtMsById,
    });
    return rows.find((r) => r.playerId === profile.uid) ?? null;
  }, [
    profile?.uid,
    completedMatches,
    seasonYearNum,
    guestLinks,
    guestNames,
    userNames,
    meetDateById,
    meetStartsAtMsById,
  ]);
  const myDetail = useMemo(() => {
    if (!profile?.uid) return null;
    return computePlayerDetailStats(profile.uid, completedMatches, {
      seasonYear: seasonYearNum,
      sportFilter: 'all',
      formatFilter: 'all',
      meetDateById,
      meetStartsAtMsById,
      guestLinks,
      guestNames,
      userNames,
    });
  }, [
    profile?.uid,
    completedMatches,
    seasonYearNum,
    meetDateById,
    meetStartsAtMsById,
    guestLinks,
    guestNames,
    userNames,
  ]);
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [preferredSports, setPreferredSports] = useState<Sport[]>(
    profile?.preferredSports ?? ['tennis', 'table_tennis', 'padel']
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
          : ['tennis', 'table_tennis', 'padel']
      );
    }
  }, [profile]);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [selectedGuestId, setSelectedGuestId] = useState('');
  const [legacyGuestName, setLegacyGuestName] = useState('');
  const [linkingGuest, setLinkingGuest] = useState<GuestPlayer | null>(null);
  const [confirmDeleteGuest, setConfirmDeleteGuest] =
    useState<GuestPlayer | null>(null);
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

  function openSelfTransferModal(guest: GuestPlayer) {
    setLinkError(null);
    setLinkFeedback(null);
    setLinkingGuest(guest);
  }

  async function handleLinkByName(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user || !profile || !legacyGuestName.trim()) return;
    setLinkBusy(true);
    setLinkError(null);
    setLinkFeedback(null);
    try {
      const { guest } = await createOrGetGuest(legacyGuestName, user.uid);
      if (guest.linkedUserId && guest.linkedUserId !== profile.uid) {
        setLinkError(
          `Guest "${guest.displayName}" is already linked to ${
            guest.linkedUserName || 'another account'
          }.`
        );
        return;
      }
      if (guest.historyMigratedAt) {
        setLinkFeedback(
          `Guest "${guest.displayName}" has already been transferred to your account.`
        );
        return;
      }
      setLegacyGuestName('');
      setLinkingGuest(guest);
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : 'Failed to find guest name.'
      );
    } finally {
      setLinkBusy(false);
    }
  }

  async function handleDeleteTransferredGuest() {
    if (!confirmDeleteGuest) return;
    setLinkBusy(true);
    setLinkError(null);
    setLinkFeedback(null);
    try {
      await deleteGuest(confirmDeleteGuest.id);
      setLinkFeedback(
        `Removed guest "${confirmDeleteGuest.displayName}" — your transferred history is kept.`
      );
      setConfirmDeleteGuest(null);
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : 'Failed to remove guest.'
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

      {/* Unified Player Card & Profile Edit Form */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-3.5 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-base font-black text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700">
            {initials || <User className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-extrabold text-slate-900 dark:text-slate-100">
              {profile?.displayName}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {getAuthProviderLabel(user)}
              </span>
              {profile?.email && <span className="truncate">{profile.email}</span>}
            </div>
          </div>
        </div>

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
            className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Sports You Play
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
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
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

      {/* My Season Pro Stats */}
      {myLeaderboardRow && myDetail && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100">
              <BarChart3 className="h-4 w-4 text-amber-500" />
              My Season Stats
            </h2>
            <select
              aria-label="Profile season filter"
              value={selectedSeason === 'all' ? 'all' : String(selectedSeason)}
              onChange={(e) =>
                setSelectedSeason(
                  e.target.value === 'all' ? 'all' : Number(e.target.value)
                )
              }
              className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 focus:outline-none dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
            >
              {availableSeasons.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
              <option value="all">All-Time</option>
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/60">
              <div className="text-[10px] font-bold uppercase text-slate-400">Record</div>
              <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                {myLeaderboardRow.wins}W-{myLeaderboardRow.losses}L
              </div>
              <div className="text-[10px] text-slate-500">
                {myLeaderboardRow.winRate.toFixed(0)}% Win
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/60">
              <div className="text-[10px] font-bold uppercase text-slate-400">Peak Shot</div>
              <div className="text-sm font-black text-amber-600 dark:text-amber-400">
                {myDetail.courtTelemetry.singlesPro?.maxShotSpeedKmh
                  ? `${myDetail.courtTelemetry.singlesPro.maxShotSpeedKmh.toFixed(0)} km/h`
                  : myDetail.courtTelemetry.maxShotSpeedKmh > 0
                  ? `${myDetail.courtTelemetry.maxShotSpeedKmh} km/h`
                  : '--'}
              </div>
              <div className="text-[10px] text-slate-500">
                {myDetail.courtTelemetry.singlesPro?.serveInPct
                  ? `Srv ${myDetail.courtTelemetry.singlesPro.serveInPct.toFixed(0)}%`
                  : `${myDetail.courtTelemetry.trackedMatches} tracked`}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/60">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {myDetail.courtTelemetry.singlesPro ? 'Distance' : 'Meets'}
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                {myDetail.courtTelemetry.singlesPro
                  ? myDetail.courtTelemetry.singlesPro.distanceRunM >= 1000
                    ? `${(myDetail.courtTelemetry.singlesPro.distanceRunM / 1000).toFixed(2)} km`
                    : `${myDetail.courtTelemetry.singlesPro.distanceRunM.toFixed(0)} m`
                  : myDetail.meetsPlayed}
              </div>
              <div className="text-[10px] text-slate-500">
                {myDetail.courtTelemetry.singlesPro
                  ? `${myDetail.courtTelemetry.singlesPro.winners}W / ${myDetail.courtTelemetry.singlesPro.errorsOut}E`
                  : `${myLeaderboardRow.mp} matches`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMyStatsModal(true)}
            className="flex min-h-[38px] w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span>
              {myDetail.courtTelemetry.trackedMatches > 0
                ? 'Open Full Pro Player Card'
                : 'Open Season Stats Card'}
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>
        </section>
      )}

      {showMyStatsModal && myLeaderboardRow && (
        <PlayerStatsModal
          row={myLeaderboardRow}
          initialTab={myDetail && myDetail.courtTelemetry.trackedMatches > 0 ? 'court' : 'overview'}
          currentUserId={profile?.uid}
          matches={completedMatches}
          sportFilter="all"
          formatFilter="all"
          seasonYear={seasonYearNum}
          meetDateById={meetDateById}
          meetStartsAtMsById={meetStartsAtMsById}
          meetTitleById={meetTitleById}
          guestLinks={guestLinks}
          guestNames={guestNames}
          userNames={userNames}
          onClose={() => setShowMyStatsModal(false)}
        />
      )}

      {/* Appearance / Dark Mode */}
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
            Appearance
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {preference === 'system'
              ? `Auto (${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
              : `${preference === 'dark' ? 'Dark' : 'Light'} mode`}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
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
                className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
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

      {/* Push Notifications */}
      <NotificationSettingsCard
        onShowInstallGuide={() => {
          resetInstallBannerDismissal();
          setShowInstallGuide(true);
        }}
      />

      {/* Link Past Guest Account (Registered Users Only, Collapsible) */}
      {profile && !profile.isAnonymous && (
        <CollapsibleSection
          title="Link Past Guest Stats"
          icon={<Link2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
          badge={
            suggestedGuest
              ? 'Match found'
              : linkedToMe.some((g) => !g.historyMigratedAt)
              ? 'Transfer ready'
              : linkedToMe.length > 0
              ? `${linkedToMe.length} transferred`
              : undefined
          }
          defaultOpen={Boolean(
            suggestedGuest || linkedToMe.some((g) => !g.historyMigratedAt)
          )}
        >
          <div className="space-y-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Played as a walk-in guest before registering? Link it to carry
              over all past matches, meets, and Mahjong records under your
              name.
            </p>

            {suggestedGuest && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 dark:border-indigo-800/70 dark:bg-indigo-950/50">
                <div className="min-w-0 text-xs text-indigo-900 dark:text-indigo-200">
                  Found matching guest{' '}
                  <strong>{suggestedGuest.displayName}</strong>
                </div>
                <button
                  type="button"
                  disabled={linkBusy}
                  onClick={() => openSelfTransferModal(suggestedGuest)}
                  className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Transfer Now
                </button>
              </div>
            )}

            {linkedToMe.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Linked Guest Profiles ({linkedToMe.length})
                </div>
                <ul className="space-y-1.5">
                  {linkedToMe.map((g) => {
                    const isTransferred = Boolean(g.historyMigratedAt);
                    const showTransfer = canTransferLinkedGuestHistory(
                      g,
                      user?.uid
                    );
                    const showUnlink = canUnlinkGuest(g, user?.uid);
                    const showDelete = canDeleteGuest(g, user?.uid);
                    return (
                      <li
                        key={g.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                          isTransferred
                            ? 'border-emerald-100 bg-emerald-50/40 dark:border-emerald-900/70 dark:bg-emerald-950/20'
                            : 'border-indigo-100 bg-indigo-50/40 dark:border-indigo-900/70 dark:bg-indigo-950/30'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                            {g.displayName}
                          </div>
                          {isTransferred ? (
                            <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              History transferred — safe to remove
                            </div>
                          ) : (
                            <div className="text-[10px] font-medium text-indigo-700 dark:text-indigo-300">
                              Soft-linked — transfer history to delete guest
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {showTransfer && (
                            <button
                              type="button"
                              disabled={linkBusy}
                              onClick={() => openSelfTransferModal(g)}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                            >
                              <ArrowRight className="h-3 w-3" />
                              Transfer
                            </button>
                          )}
                          {showUnlink && (
                            <button
                              type="button"
                              disabled={linkBusy}
                              onClick={() => handleUnlinkMyGuest(g)}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <Unlink className="h-3 w-3" />
                              Unlink
                            </button>
                          )}
                          {isTransferred && showDelete && (
                            <button
                              type="button"
                              disabled={linkBusy}
                              onClick={() => setConfirmDeleteGuest(g)}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800/70 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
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
                    if (g) {
                      setSelectedGuestId('');
                      openSelfTransferModal(g);
                    }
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
                Find & Link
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
          </div>
        </CollapsibleSection>
      )}

      {linkingGuest && user && profile && (
        <LinkGuestModal
          guest={linkingGuest}
          registeredUsers={users}
          currentUserId={user.uid}
          restrictToUserId={profile.uid}
          onLinked={(targetName, result) => {
            setLinkFeedback(
              formatGuestTransferFeedback(
                linkingGuest.displayName,
                targetName,
                result
              )
            );
            setLinkingGuest(null);
          }}
          onClose={() => setLinkingGuest(null)}
        />
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteGuest)}
        title="Remove Guest?"
        message={
          confirmDeleteGuest
            ? `Remove guest "${confirmDeleteGuest.displayName}" from the player directory? All history has already been carried over to your account and will be kept.`
            : ''
        }
        confirmLabel="Remove Guest"
        tone="danger"
        busy={linkBusy}
        onCancel={() => setConfirmDeleteGuest(null)}
        onConfirm={handleDeleteTransferredGuest}
      />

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

      {/* Club Brand & Version Footer */}
      <AppFooter className="pt-2 pb-1" />
    </div>
  );
}
