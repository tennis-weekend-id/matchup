import { useEffect, useMemo, useState, type SubmitEvent } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Link2,
  Pencil,
  Search,
  Trash2,
  Unlink,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ActionMenu, type ActionMenuItem } from '../components/ActionMenu';
import { ConfirmModal } from '../components/ConfirmModal';
import { EditPlayerProfileModal } from '../components/EditPlayerProfileModal';
import { LinkGuestModal } from '../components/LinkGuestModal';
import { PlayerStatsModal } from '../components/PlayerStatsModal';
import { SportBadge } from '../components/SportBadge';
import { SwipeableGuestRow } from '../components/SwipeableGuestRow';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import {
  buildPlayerDirectory,
  normalizePlayerName,
} from '../lib/guestIdentity';
import { formatGuestTransferFeedback } from '../lib/guestMigrationService';
import {
  computeLeaderboard,
  getCurrentSeasonYear,
} from '../lib/leaderboard';
import { getMeetStartsAtMs } from '../lib/meetStatus';
import {
  canDeleteGuest,
  canEditAnyPlayerProfile,
  canLinkGuestToAnyUser,
  canLinkGuestToSelf,
  canRenameGuest,
  canTransferLinkedGuestHistory,
  canUnlinkGuest,
} from '../lib/permissions';
import {
  createOrGetGuest,
  deleteGuest,
  renameGuest,
  unlinkGuest,
} from '../lib/playerService';
import type { GuestPlayer, LeaderboardRow, PlayerDirectoryEntry } from '../types';

type PlayerFilter = 'all' | 'registered' | 'guests';

function getInitials(name: string): string {
  return (name || 'P')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function PlayersPage() {
  const { user } = useAuth();
  const { meets } = useChatReads();
  const {
    users,
    guests,
    loadingUsers,
    loadingGuests,
    directoryError,
    guestLinks,
    guestNames,
    userNames,
    completedMatches,
    ensureCompletedMatches,
  } = useAppData();
  const [filter, setFilter] = useState<PlayerFilter>('all');
  const [search, setSearch] = useState('');
  const [guestName, setGuestName] = useState('');
  const [showAddGuest, setShowAddGuest] = useState(false);
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [swipedGuestId, setSwipedGuestId] = useState<string | null>(null);
  const [linkingGuest, setLinkingGuest] = useState<GuestPlayer | null>(null);
  const [editingProfile, setEditingProfile] = useState<PlayerDirectoryEntry | null>(null);
  const [statsRow, setStatsRow] = useState<LeaderboardRow | null>(null);
  const isAdmin = canEditAnyPlayerProfile(user?.uid);
  const [confirmGuestAction, setConfirmGuestAction] = useState<{
    kind: 'unlink' | 'delete';
    guestId: string;
    name: string;
    transferredTo?: string | null;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [localError, setError] = useState<string | null>(null);
  const error = localError ?? directoryError;
  const currentSeason = useMemo(() => getCurrentSeasonYear(), []);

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

  const playerRowById = useMemo(() => {
    const rows = computeLeaderboard(completedMatches, 'all', {
      seasonYear: currentSeason,
      guestLinks,
      guestNames,
      userNames,
      meetDateById,
      meetStartsAtMsById,
    });
    return new Map(rows.map((r) => [r.playerId, r]));
  }, [
    completedMatches,
    currentSeason,
    guestLinks,
    guestNames,
    userNames,
    meetDateById,
    meetStartsAtMsById,
  ]);

  const guestById = useMemo(
    () => new Map(guests.map((g) => [g.id, g])),
    [guests]
  );

  const directory = useMemo(
    () => buildPlayerDirectory(users, guests),
    [users, guests]
  );

  const registeredCount = useMemo(
    () => directory.filter((p) => p.kind === 'registered').length,
    [directory]
  );

  const guestCount = useMemo(
    () => directory.filter((p) => p.kind === 'guest').length,
    [directory]
  );

  const matchingExistingGuest = useMemo(() => {
    const norm = normalizePlayerName(guestName);
    if (!norm) return null;
    return guests.find((g) => g.normalizedName === norm) ?? null;
  }, [guestName, guests]);

  const filteredPlayers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return directory.filter((p) => {
      if (filter === 'registered' && p.kind !== 'registered') return false;
      if (filter === 'guests' && p.kind !== 'guest') return false;
      if (term) {
        const linkedNames = (p.linkedGuestNames ?? []).join(' ');
        const hay = `${p.displayName} ${p.email ?? ''} ${p.id} ${
          p.linkedUserName ?? ''
        } ${linkedNames}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [directory, filter, search]);

  async function handleAddGuest(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user || !guestName.trim()) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const { guest, alreadyExisted } = await createOrGetGuest(
        guestName,
        user.uid
      );
      setGuestName('');
      setFeedback(
        alreadyExisted
          ? guest.linkedUserName
            ? `"${guest.displayName}" is already linked to registered account "${guest.linkedUserName}".`
            : `"${guest.displayName}" is already in the guest list — using the same ID (${guest.id}).`
          : `Added guest "${guest.displayName}" with persistent ID ${guest.id}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to add guest player.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmGuestAction() {
    if (!confirmGuestAction) return;
    const { kind, guestId, name } = confirmGuestAction;
    setBusyActionId(guestId);
    setError(null);
    setFeedback(null);
    try {
      if (kind === 'unlink') {
        await unlinkGuest(guestId);
        setFeedback(`Unlinked guest "${name}".`);
      } else {
        await deleteGuest(guestId);
        setFeedback(`Removed "${name}" from the guest list.`);
      }
      setConfirmGuestAction(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : kind === 'unlink'
          ? 'Failed to unlink guest.'
          : 'Failed to remove guest.'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleRenameGuest(
    guestId: string,
    oldName: string,
    newName: string
  ) {
    setBusyActionId(guestId);
    setError(null);
    setFeedback(null);
    try {
      const updatedName = await renameGuest(guestId, newName);
      setFeedback(`Renamed guest "${oldName}" to "${updatedName}".`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to rename guest.'
      );
      throw err;
    } finally {
      setBusyActionId(null);
    }
  }

  const loading = loadingUsers && loadingGuests;

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
            Players
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {registeredCount} registered · {guestCount} guests
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddGuest((prev) => !prev)}
          aria-expanded={showAddGuest}
          className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
            showAddGuest
              ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              : 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
          }`}
        >
          {showAddGuest ? (
            <>
              <X className="h-3.5 w-3.5" />
              Close
            </>
          ) : (
            <>
              <UserPlus className="h-3.5 w-3.5" />
              Add Guest
            </>
          )}
        </button>
      </header>

      {/* Collapsible Add Reusable Guest Card */}
      {showAddGuest && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <form onSubmit={handleAddGuest} className="flex gap-2">
            <input
              type="text"
              value={guestName}
              onChange={(e) => {
                setGuestName(e.target.value);
                setFeedback(null);
              }}
              placeholder="Reusable guest name (e.g. Budi)..."
              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
            />
            <button
              type="submit"
              disabled={submitting || !guestName.trim()}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <UserPlus className="h-4 w-4" />
              {submitting ? 'Saving...' : 'Save'}
            </button>
          </form>

          {matchingExistingGuest && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              Guest <strong>{matchingExistingGuest.displayName}</strong> already
              exists ({matchingExistingGuest.id})
              {matchingExistingGuest.linkedUserName
                ? ` and is linked to ${matchingExistingGuest.linkedUserName}.`
                : ' — saving will reuse the same ID.'}
            </p>
          )}
        </section>
      )}

      {feedback && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search registered users or guests..."
          className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
        />
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {(
          [
            { id: 'all', label: `All (${directory.length})` },
            { id: 'registered', label: `Registered (${registeredCount})` },
            { id: 'guests', label: `Guests (${guestCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
              filter === tab.id
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Directory List */}
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-16 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : filteredPlayers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Users className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            No matching players found
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {filter === 'guests'
              ? 'Add a reusable guest above to build your guest directory.'
              : 'Try a different search term or filter.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPlayers.map((player) => {
              const isSelf = player.id === user?.uid;
              const guestRecord = player.isGuestWalkIn
                ? guestById.get(player.id) ?? null
                : null;
              const isLinkedGuest = Boolean(player.linkedUserId);
              const isTransferredGuest = Boolean(
                player.linkedUserId && player.historyMigratedAt
              );
              const canEditGuest = canRenameGuest(guestRecord, user?.uid);
              const canDelete = canDeleteGuest(guestRecord, user?.uid);
              const canUnlink = canUnlinkGuest(guestRecord, user?.uid);
              const canTransferLegacy = canTransferLinkedGuestHistory(
                guestRecord,
                user?.uid
              );
              const canLinkAny = canLinkGuestToAnyUser(guestRecord, user?.uid);
              const canLinkSelf = canLinkGuestToSelf(
                guestRecord,
                user?.uid,
                Boolean(user?.isAnonymous)
              );
              const canLink = canLinkAny || canLinkSelf;

              const guestMenuItems: ActionMenuItem[] = [];
              if (guestRecord) {
                if (isLinkedGuest && !isTransferredGuest) {
                  if (canTransferLegacy) {
                    guestMenuItems.push({
                      id: 'transfer-history',
                      label: 'Transfer History',
                      icon: (
                        <ArrowRight className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      ),
                      disabled: busyActionId === player.id,
                      onSelect: () => {
                        setError(null);
                        setFeedback(null);
                        setLinkingGuest(guestRecord);
                      },
                    });
                  }
                  if (canUnlink) {
                    guestMenuItems.push({
                      id: 'unlink',
                      label: 'Unlink Account',
                      icon: <Unlink className="h-3.5 w-3.5" />,
                      disabled: busyActionId === player.id,
                      onSelect: () =>
                        setConfirmGuestAction({
                          kind: 'unlink',
                          guestId: player.id,
                          name: player.displayName,
                        }),
                    });
                  }
                } else if (!isLinkedGuest && canLink) {
                  guestMenuItems.push({
                    id: 'link',
                    label: 'Link & Transfer History',
                    icon: <Link2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />,
                    disabled: busyActionId === player.id,
                    onSelect: () => {
                      setError(null);
                      setFeedback(null);
                      setLinkingGuest(guestRecord);
                    },
                  });
                }
                if (isAdmin) {
                  guestMenuItems.push({
                    id: 'edit-profile',
                    label: 'Edit Profile & Sports',
                    icon: <Pencil className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />,
                    disabled: busyActionId === player.id,
                    onSelect: () => {
                      setSwipedGuestId(null);
                      setError(null);
                      setFeedback(null);
                      setEditingProfile(player);
                    },
                  });
                }
                if (canEditGuest) {
                  guestMenuItems.push({
                    id: 'rename',
                    label: 'Rename Guest',
                    icon: <Pencil className="h-3.5 w-3.5" />,
                    disabled: busyActionId === player.id,
                    onSelect: () => {
                      setSwipedGuestId(null);
                      setEditingGuestId(player.id);
                    },
                  });
                }
                if (canDelete) {
                  guestMenuItems.push({
                    id: 'delete',
                    label: 'Remove Guest',
                    icon: <Trash2 className="h-3.5 w-3.5" />,
                    tone: 'danger',
                    dividerBefore: guestMenuItems.length > 0,
                    disabled: busyActionId === player.id,
                    onSelect: () =>
                      setConfirmGuestAction({
                        kind: 'delete',
                        guestId: player.id,
                        name: player.displayName,
                        transferredTo: isTransferredGuest
                          ? player.linkedUserName || 'Account'
                          : null,
                      }),
                  });
                }
              }

              const statsTargetId = player.linkedUserId || player.id;
              const seasonRow = playerRowById.get(statsTargetId) ?? null;

              const rowContent = (
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                        player.kind === 'registered'
                          ? 'bg-slate-900 text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700'
                          : isLinkedGuest
                          ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                          : player.isGuestWalkIn
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                      }`}
                    >
                      {getInitials(player.displayName)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {player.displayName}
                        </span>
                        {isSelf && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                            You
                          </span>
                        )}
                        {player.kind === 'guest' && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              player.isGuestWalkIn
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300'
                            }`}
                          >
                            {player.isGuestWalkIn ? 'Guest' : 'Quick Guest'}
                          </span>
                        )}
                      </div>

                      {player.isGuestWalkIn ? (
                        <div className="mt-0.5 space-y-1">
                          {isTransferredGuest ? (
                            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              History transferred →{' '}
                              {player.linkedUserName || 'Account'}
                            </div>
                          ) : isLinkedGuest ? (
                            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                              <Link2 className="h-3 w-3 shrink-0" />
                              Linked → {player.linkedUserName || 'Account'}
                            </div>
                          ) : null}
                          {player.preferredSports &&
                            player.preferredSports.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {player.preferredSports.map((sport) => (
                                  <SportBadge
                                    key={sport}
                                    sport={sport}
                                    compact
                                  />
                                ))}
                              </div>
                            )}
                        </div>
                      ) : (
                        <div className="mt-0.5 space-y-1">
                          {player.linkedGuestNames &&
                            player.linkedGuestNames.length > 0 && (
                              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                                <Link2 className="h-3 w-3 shrink-0" />
                                Linked: {player.linkedGuestNames.join(', ')}
                              </div>
                            )}
                          {player.preferredSports &&
                            player.preferredSports.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {player.preferredSports.map((sport) => (
                                  <SportBadge
                                    key={sport}
                                    sport={sport}
                                    compact
                                  />
                                ))}
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {seasonRow && (
                      <button
                        type="button"
                        onClick={() => setStatsRow(seasonRow)}
                        title={`View ${player.displayName}'s ${currentSeason} stats`}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${
                          seasonRow.hasCourtStats
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <BarChart3 className="h-3 w-3" />
                        <span>{seasonRow.mp}M</span>
                      </button>
                    )}
                    {isAdmin && !guestRecord && (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setFeedback(null);
                          setEditingProfile(player);
                        }}
                        aria-label={`Edit profile for ${player.displayName}`}
                        title={`Edit ${player.displayName}'s profile & sports`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {guestRecord && guestMenuItems.length > 0 && (
                      <ActionMenu
                        items={guestMenuItems}
                        ariaLabel={`Actions for ${player.displayName}`}
                        disabled={busyActionId === player.id}
                        buttonClassName="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      />
                    )}
                  </div>
                </div>
              );

              if (guestRecord) {
                return (
                  <SwipeableGuestRow
                    key={player.id}
                    isOpen={swipedGuestId === player.id}
                    onOpenChange={(open) =>
                      setSwipedGuestId(open ? player.id : null)
                    }
                    editing={editingGuestId === player.id}
                    onEditingChange={(next) =>
                      setEditingGuestId(next ? player.id : null)
                    }
                    canEdit={canEditGuest}
                    canDelete={canDelete}
                    busy={busyActionId === player.id}
                    displayName={player.displayName}
                    onRename={(newName) =>
                      handleRenameGuest(player.id, player.displayName, newName)
                    }
                    onDelete={() =>
                      setConfirmGuestAction({
                        kind: 'delete',
                        guestId: player.id,
                        name: player.displayName,
                        transferredTo: isTransferredGuest
                          ? player.linkedUserName || 'Account'
                          : null,
                      })
                    }
                  >
                    {rowContent}
                  </SwipeableGuestRow>
                );
              }

              return (
                <li key={player.id} className="px-4 py-3">
                  {rowContent}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {editingProfile && (
        <EditPlayerProfileModal
          player={editingProfile}
          onSaved={(savedName) => {
            setFeedback(`Updated profile for "${savedName}".`);
            setEditingProfile(null);
          }}
          onClose={() => setEditingProfile(null)}
        />
      )}

      {statsRow && (
        <PlayerStatsModal
          row={statsRow}
          initialTab={statsRow.hasCourtStats ? 'court' : 'overview'}
          currentUserId={user?.uid}
          matches={completedMatches}
          sportFilter="all"
          formatFilter="all"
          seasonYear={currentSeason}
          meetDateById={meetDateById}
          meetStartsAtMsById={meetStartsAtMsById}
          meetTitleById={meetTitleById}
          guestLinks={guestLinks}
          guestNames={guestNames}
          userNames={userNames}
          onClose={() => setStatsRow(null)}
        />
      )}

      {linkingGuest && user && (
        <LinkGuestModal
          guest={linkingGuest}
          registeredUsers={users}
          currentUserId={user.uid}
          restrictToUserId={
            linkingGuest.linkedUserId
              ? linkingGuest.linkedUserId
              : canLinkGuestToAnyUser(linkingGuest, user.uid)
              ? undefined
              : user.uid
          }
          onLinked={(targetName, result) => {
            setFeedback(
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
        open={Boolean(confirmGuestAction)}
        title={
          confirmGuestAction?.kind === 'unlink'
            ? 'Unlink Guest Account?'
            : 'Remove Guest?'
        }
        message={
          confirmGuestAction?.kind === 'unlink'
            ? `Unlink guest "${confirmGuestAction.name}" from its registered account? Match history will separate again.`
            : confirmGuestAction?.transferredTo
            ? `Remove guest "${confirmGuestAction.name}" from the player directory? All history has already been carried over to "${confirmGuestAction.transferredTo}" and will be kept.`
            : confirmGuestAction
            ? `Remove guest "${confirmGuestAction.name}" from the player directory? Existing match history is kept.`
            : ''
        }
        confirmLabel={
          confirmGuestAction?.kind === 'unlink' ? 'Unlink' : 'Remove Guest'
        }
        tone={confirmGuestAction?.kind === 'unlink' ? 'primary' : 'danger'}
        busy={Boolean(
          confirmGuestAction && busyActionId === confirmGuestAction.guestId
        )}
        onCancel={() => setConfirmGuestAction(null)}
        onConfirm={handleConfirmGuestAction}
      />
    </div>
  );
}
