import { useEffect, useMemo, useState, type SubmitEvent } from 'react';
import {
  Check,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  buildGuestId,
  buildPlayerDirectory,
  cleanDisplayName,
  normalizePlayerName,
} from '../lib/guestIdentity';
import {
  addParticipantsToMeet,
  splitRoster,
  type ParticipantInput,
} from '../lib/meetService';
import {
  createOrGetGuest,
  subscribeGuests,
  subscribeRegisteredUsers,
} from '../lib/playerService';
import type { GuestPlayer, Meet, PlayerDirectoryEntry, UserProfile } from '../types';

type PickerFilter = 'all' | 'registered' | 'guests';

function getInitials(name: string): string {
  return (name || 'P')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function AddParticipantsModal({
  meet,
  currentUserId,
  onClose,
}: {
  meet: Meet;
  currentUserId: string;
  onClose: () => void;
}) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<PickerFilter>('registered');
  const [search, setSearch] = useState('');
  const [newGuestName, setNewGuestName] = useState('');
  const [selectedMap, setSelectedMap] = useState<
    Record<string, ParticipantInput>
  >({});
  const [creatingGuest, setCreatingGuest] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let loadedUsers = false;
    let loadedGuests = false;
    const markDone = () => {
      if (loadedUsers || loadedGuests) setLoading(false);
    };

    const unsubUsers = subscribeRegisteredUsers(
      (list) => {
        setUsers(list);
        loadedUsers = true;
        markDone();
      },
      (err) => {
        setError(err.message);
        loadedUsers = true;
        markDone();
      }
    );

    const unsubGuests = subscribeGuests(
      (list) => {
        setGuests(list);
        loadedGuests = true;
        markDone();
      },
      (err) => {
        setError(
          err.message.includes('permission')
            ? 'Guest list unavailable until firestore.rules is deployed. You can still select registered players.'
            : err.message
        );
        loadedGuests = true;
        markDone();
      }
    );

    return () => {
      unsubUsers();
      unsubGuests();
    };
  }, []);

  const { joined, waitlist } = useMemo(() => splitRoster(meet), [meet]);

  const joinedIdSet = useMemo(
    () => new Set(joined.map((p) => p.id)),
    [joined]
  );
  const waitlistIdSet = useMemo(
    () => new Set(waitlist.map((p) => p.id)),
    [waitlist]
  );

  const directory = useMemo(
    () => buildPlayerDirectory(users, guests, { hideLinkedGuests: true }),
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

  const filteredPlayers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return directory.filter((p) => {
      if (filter === 'registered' && p.kind !== 'registered') return false;
      if (filter === 'guests' && p.kind !== 'guest') return false;
      if (term) {
        const linkedNames = (p.linkedGuestNames ?? []).join(' ');
        const hay = `${p.displayName} ${p.email ?? ''} ${linkedNames}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [directory, filter, search]);

  const selectedList = useMemo(
    () => Object.values(selectedMap),
    [selectedMap]
  );

  const slotsRemaining = Math.max(0, meet.maxPlayers - joined.length);
  const overflowToWaitlist = Math.max(0, selectedList.length - slotsRemaining);

  function togglePlayer(entry: PlayerDirectoryEntry) {
    if (joinedIdSet.has(entry.id) || waitlistIdSet.has(entry.id)) return;
    setError(null);
    setNotice(null);
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[entry.id]) {
        delete next[entry.id];
      } else {
        next[entry.id] = {
          id: entry.id,
          displayName: entry.displayName,
          isGuestWalkIn: entry.isGuestWalkIn,
        };
      }
      return next;
    });
  }

  async function handleCreateAndSelectGuest(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = cleanDisplayName(newGuestName);
    if (!cleaned) return;

    setCreatingGuest(true);
    setError(null);
    setNotice(null);

    let participantId = buildGuestId(cleaned);
    let resolvedName = cleaned;
    let isGuestWalkIn = true;
    let alreadyExisted = false;
    let linkedToRegistered = false;

    try {
      const result = await createOrGetGuest(cleaned, currentUserId);
      alreadyExisted = result.alreadyExisted;
      if (result.guest.linkedUserId) {
        participantId = result.guest.linkedUserId;
        resolvedName = result.guest.linkedUserName || result.guest.displayName;
        isGuestWalkIn = false;
        linkedToRegistered = true;
      } else {
        participantId = result.guest.id;
        resolvedName = result.guest.displayName;
      }
    } catch {
      // Fallback to deterministic ID if guests collection rules aren't deployed yet
      const localMatch = guests.find(
        (g) => g.normalizedName === normalizePlayerName(cleaned)
      );
      if (localMatch) {
        alreadyExisted = true;
        if (localMatch.linkedUserId) {
          participantId = localMatch.linkedUserId;
          resolvedName = localMatch.linkedUserName || localMatch.displayName;
          isGuestWalkIn = false;
          linkedToRegistered = true;
        } else {
          participantId = localMatch.id;
          resolvedName = localMatch.displayName;
        }
      }
    } finally {
      setCreatingGuest(false);
    }

    setNewGuestName('');

    if (joinedIdSet.has(participantId) || waitlistIdSet.has(participantId)) {
      setNotice(`"${resolvedName}" is already in this meet.`);
      return;
    }

    setSelectedMap((prev) => ({
      ...prev,
      [participantId]: {
        id: participantId,
        displayName: resolvedName,
        isGuestWalkIn,
      },
    }));

    setNotice(
      linkedToRegistered
        ? `Guest "${cleaned}" is linked to registered account "${resolvedName}" — selected account.`
        : alreadyExisted
        ? `Selected existing guest "${resolvedName}" (same persistent ID).`
        : `Created & selected guest "${resolvedName}".`
    );
  }

  async function handleConfirmAdd() {
    if (selectedList.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await addParticipantsToMeet(meet.id, selectedList);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to add participants.'
      );
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Add from Player List
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {joined.length} / {meet.maxPlayers} joined · Select registered
              players or guests
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player picker"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search, Filter & Quick New Guest */}
        <div className="space-y-3 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search players by name..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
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
                className={`min-h-[34px] rounded-lg text-[11px] font-bold transition ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateAndSelectGuest} className="flex gap-2">
            <input
              type="text"
              value={newGuestName}
              onChange={(e) => setNewGuestName(e.target.value)}
              placeholder="Or create a new guest..."
              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={creatingGuest || !newGuestName.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <UserPlus className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {creatingGuest ? 'Adding...' : 'New Guest'}
            </button>
          </form>

          {notice && (
            <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              {notice}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Scrollable Player List */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800"
                />
              ))}
            </div>
          ) : filteredPlayers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-700">
              <Users className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
              <p className="mt-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                No players match this filter
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Use &ldquo;New Guest&rdquo; above to add a reusable guest
                player.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredPlayers.map((entry) => {
                const isInJoined = joinedIdSet.has(entry.id);
                const isInWaitlist = waitlistIdSet.has(entry.id);
                const alreadyInMeet = isInJoined || isInWaitlist;
                const isSelected = Boolean(selectedMap[entry.id]);

                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      disabled={alreadyInMeet}
                      onClick={() => togglePlayer(entry)}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 text-left transition ${
                        alreadyInMeet
                          ? 'cursor-default border-slate-100 bg-slate-50/80 opacity-75 dark:border-slate-800 dark:bg-slate-800/40'
                          : isSelected
                          ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500 dark:border-emerald-500 dark:bg-emerald-950/50'
                          : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                            entry.kind === 'registered'
                              ? 'bg-slate-900 text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700'
                              : entry.isGuestWalkIn
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                          }`}
                        >
                          {getInitials(entry.displayName)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                              {entry.displayName}
                            </span>
                            {entry.kind === 'registered' ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                                <UserCheck className="h-2.5 w-2.5" />
                                Registered
                              </span>
                            ) : entry.isGuestWalkIn ? (
                              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                                Guest
                              </span>
                            ) : (
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                                Quick Guest
                              </span>
                            )}
                          </div>
                          {entry.linkedGuestNames &&
                            entry.linkedGuestNames.length > 0 && (
                              <div className="mt-0.5 truncate text-[10px] font-medium text-slate-400 dark:text-slate-500">
                                Linked guest: {entry.linkedGuestNames.join(', ')}
                              </div>
                            )}
                        </div>
                      </div>

                      {isInJoined ? (
                        <span className="shrink-0 rounded-lg bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                          Joined
                        </span>
                      ) : isInWaitlist ? (
                        <span className="shrink-0 rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                          Waitlist
                        </span>
                      ) : (
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                          }`}
                        >
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          {selectedList.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {selectedList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setSelectedMap((prev) => {
                      const next = { ...prev };
                      delete next[item.id];
                      return next;
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/70"
                >
                  <span>{item.displayName}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
          {selectedList.length > 0 && overflowToWaitlist > 0 && (
            <p className="mb-2 text-center text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              {slotsRemaining > 0
                ? `${slotsRemaining} will join active roster, ${overflowToWaitlist} will be added to waitlist.`
                : `Meet is full — all ${selectedList.length} selected player(s) will be added to waitlist.`}
            </p>
          )}
          <button
            type="button"
            disabled={saving || selectedList.length === 0}
            onClick={handleConfirmAdd}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            {saving
              ? 'Adding Participants...'
              : selectedList.length === 0
              ? 'Select Players to Add'
              : `Add ${selectedList.length} Participant${
                  selectedList.length === 1 ? '' : 's'
                }`}
          </button>
        </div>
      </div>
    </div>
  );
}
