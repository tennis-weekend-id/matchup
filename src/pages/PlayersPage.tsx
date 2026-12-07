import { useEffect, useMemo, useState, type SubmitEvent } from 'react';
import {
  CheckCircle2,
  Link2,
  Search,
  Trash2,
  Unlink,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { LinkGuestModal } from '../components/LinkGuestModal';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import {
  buildPlayerDirectory,
  normalizePlayerName,
} from '../lib/guestIdentity';
import {
  canDeleteGuest,
  canDeleteUserProfile,
  canLinkGuestToAnyUser,
  canLinkGuestToSelf,
  canUnlinkGuest,
} from '../lib/permissions';
import {
  createOrGetGuest,
  deleteGuest,
  deleteUserProfile,
  subscribeGuests,
  subscribeRegisteredUsers,
  unlinkGuest,
} from '../lib/playerService';
import type { GuestPlayer, UserProfile } from '../types';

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
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingGuests, setLoadingGuests] = useState(true);
  const [filter, setFilter] = useState<PlayerFilter>('all');
  const [search, setSearch] = useState('');
  const [guestName, setGuestName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [linkingGuest, setLinkingGuest] = useState<GuestPlayer | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubUsers = subscribeRegisteredUsers(
      (list) => {
        setUsers(list);
        setLoadingUsers(false);
      },
      (err) => {
        setError(err.message);
        setLoadingUsers(false);
      }
    );

    const unsubGuests = subscribeGuests(
      (list) => {
        setGuests(list);
        setLoadingGuests(false);
      },
      (err) => {
        setError(
          err.message.includes('permission')
            ? 'Unable to load guest list. Deploy the latest firestore.rules in Firebase Console.'
            : err.message
        );
        setLoadingGuests(false);
      }
    );

    return () => {
      unsubUsers();
      unsubGuests();
    };
  }, []);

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

  async function handleUnlinkGuest(guestId: string, name: string) {
    if (
      !window.confirm(
        `Unlink guest "${name}" from its registered account? Match history will separate again.`
      )
    ) {
      return;
    }
    setBusyActionId(guestId);
    setError(null);
    setFeedback(null);
    try {
      await unlinkGuest(guestId);
      setFeedback(`Unlinked guest "${name}".`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to unlink guest.'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDeleteGuest(guestId: string, name: string) {
    if (
      !window.confirm(
        `Remove guest "${name}" from the player directory? Existing match history is kept.`
      )
    ) {
      return;
    }
    setBusyActionId(guestId);
    setError(null);
    setFeedback(null);
    try {
      await deleteGuest(guestId);
      setFeedback(`Removed "${name}" from the guest list.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove guest.'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDeleteUserProfile(targetUid: string, name: string) {
    if (
      !window.confirm(
        `Remove player profile "${name}" from the directory? Existing match history is kept (their Firebase Auth login must be removed separately in Firebase Console).`
      )
    ) {
      return;
    }
    setBusyActionId(targetUid);
    setError(null);
    setFeedback(null);
    try {
      await deleteUserProfile(targetUid);
      setFeedback(`Removed "${name}" from the player directory.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove user profile.'
      );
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
            Registered players, reusable guests &amp; account linking
          </p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
          <Users className="h-5 w-5" />
        </div>
      </header>

      {/* Add Persistent Guest Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
          <UserPlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Add Reusable Guest
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          Guests get a single persistent ID so their scores combine across all
          meets, and can be linked once they register an account.
        </p>

        <form onSubmit={handleAddGuest} className="mt-2.5 flex gap-2">
          <input
            type="text"
            value={guestName}
            onChange={(e) => {
              setGuestName(e.target.value);
              setFeedback(null);
            }}
            placeholder="Guest name (e.g. Budi)"
            className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
          />
          <button
            type="submit"
            disabled={submitting || !guestName.trim()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? 'Saving...' : 'Add Guest'}
          </button>
        </form>

        {matchingExistingGuest && (
          <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            Guest <strong>{matchingExistingGuest.displayName}</strong> already
            exists ({matchingExistingGuest.id})
            {matchingExistingGuest.linkedUserName
              ? ` and is linked to ${matchingExistingGuest.linkedUserName}.`
              : ' — adding again will reuse the same ID.'}
          </p>
        )}
      </section>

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
              const canDelete = canDeleteGuest(guestRecord, user?.uid);
              const canDeleteUser =
                !player.isGuestWalkIn &&
                canDeleteUserProfile(player.id, user?.uid);
              const canUnlink = canUnlinkGuest(guestRecord, user?.uid);
              const canLinkAny = canLinkGuestToAnyUser(guestRecord, user?.uid);
              const canLinkSelf = canLinkGuestToSelf(
                guestRecord,
                user?.uid,
                Boolean(user?.isAnonymous)
              );
              const canLink = canLinkAny || canLinkSelf;

              return (
                <li
                  key={player.id}
                  className="flex items-center justify-between gap-2.5 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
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
                        {player.kind === 'registered' ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                            <UserCheck className="h-2.5 w-2.5" />
                            Registered
                          </span>
                        ) : player.isGuestWalkIn ? (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                            Guest
                          </span>
                        ) : (
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                            Quick Guest
                          </span>
                        )}
                      </div>

                      {player.isGuestWalkIn ? (
                        <div className="mt-0.5 space-y-0.5">
                          {isLinkedGuest && (
                            <div className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                              <Link2 className="h-2.5 w-2.5" />
                              Linked to {player.linkedUserName || 'Account'}
                            </div>
                          )}
                          <div className="truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                            ID: {player.id}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1 space-y-1">
                          {player.linkedGuestNames &&
                            player.linkedGuestNames.length > 0 && (
                              <div className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                                <Link2 className="h-2.5 w-2.5" />
                                Linked guest:{' '}
                                {player.linkedGuestNames.join(', ')}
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

                  {/* Guest Actions */}
                  {guestRecord && (canUnlink || canLink || canDelete) && (
                    <div className="flex shrink-0 items-center gap-1">
                      {isLinkedGuest ? (
                        canUnlink && (
                          <button
                            type="button"
                            disabled={busyActionId === player.id}
                            onClick={() =>
                              handleUnlinkGuest(player.id, player.displayName)
                            }
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            Unlink
                          </button>
                        )
                      ) : (
                        canLink && (
                          <button
                            type="button"
                            disabled={busyActionId === player.id}
                            onClick={() => {
                              setError(null);
                              setFeedback(null);
                              setLinkingGuest(guestRecord);
                            }}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 dark:hover:bg-indigo-950"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Link
                          </button>
                        )
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          disabled={busyActionId === player.id}
                          onClick={() =>
                            handleDeleteGuest(player.id, player.displayName)
                          }
                          aria-label={`Delete guest ${player.displayName}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:text-slate-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Super Admin User Profile Actions */}
                  {canDeleteUser && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={busyActionId === player.id}
                        onClick={() =>
                          handleDeleteUserProfile(player.id, player.displayName)
                        }
                        aria-label={`Delete user ${player.displayName}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:text-slate-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {linkingGuest && user && (
        <LinkGuestModal
          guest={linkingGuest}
          registeredUsers={users}
          currentUserId={user.uid}
          restrictToUserId={
            canLinkGuestToAnyUser(linkingGuest, user.uid) ? undefined : user.uid
          }
          onLinked={(targetName) => {
            setFeedback(
              `Linked guest "${linkingGuest.displayName}" to "${targetName}" — all statistics are now combined.`
            );
            setLinkingGuest(null);
          }}
          onClose={() => setLinkingGuest(null)}
        />
      )}
    </div>
  );
}
