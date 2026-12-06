import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Crown,
  Flag,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AddParticipantsModal } from '../components/AddParticipantsModal';
import { EditMeetModal } from '../components/EditMeetModal';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { MatchCard } from '../components/MatchCard';
import { MatchGeneratorModal } from '../components/MatchGeneratorModal';
import { MeetChatPanel } from '../components/MeetChatPanel';
import { RegisteredUserPicker } from '../components/RegisteredUserPicker';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { buildGuestLinkMap } from '../lib/guestIdentity';
import { computeLeaderboard } from '../lib/leaderboard';
import { subscribeMeetMatches } from '../lib/matchService';
import {
  addGuestParticipant,
  addParticipantToMeet,
  deleteMeet,
  joinMeet,
  leaveMeet,
  removeParticipant,
  splitRoster,
  subscribeMeet,
  toggleParticipantFlag,
  updateMeetStatus,
  type ParticipantInput,
} from '../lib/meetService';
import {
  MAX_CUSTOM_FLAG_LENGTH,
  PAID_FLAG_ID,
  PRESET_PARTICIPANT_FLAGS,
  countPaidParticipants,
  getFlagDisplay,
  hasParticipantFlag,
} from '../lib/participantFlags';
import {
  subscribeGuests,
  subscribeRegisteredUsers,
} from '../lib/playerService';
import { SPORT_META, formatTimeRange, getScoringPreset } from '../lib/sports';
import type {
  GuestPlayer,
  Match,
  Meet,
  MeetStatus,
  Participant,
  UserProfile,
} from '../types';

type DetailTab = 'roster' | 'matches' | 'standings' | 'chat';

export function MeetDetailPage() {
  const { meetId } = useParams<{ meetId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { isMeetUnread } = useChatReads();

  const [meet, setMeet] = useState<Meet | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DetailTab>(() => {
    const param = searchParams.get('tab');
    if (
      param === 'roster' ||
      param === 'matches' ||
      param === 'standings' ||
      param === 'chat'
    ) {
      return param;
    }
    return 'roster';
  });
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [flagBusyId, setFlagBusyId] = useState<string | null>(null);
  const [openFlagTrayId, setOpenFlagTrayId] = useState<string | null>(null);
  const [customFlagInput, setCustomFlagInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [showPlayerPicker, setShowPlayerPicker] = useState(false);
  const [showEditMeet, setShowEditMeet] = useState(false);

  useEffect(() => {
    const param = searchParams.get('tab');
    if (
      param === 'roster' ||
      param === 'matches' ||
      param === 'standings' ||
      param === 'chat'
    ) {
      setActiveTab(param);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!meetId) return;
    const unsubMeet = subscribeMeet(
      meetId,
      (data) => {
        setMeet(data);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    const unsubMatches = subscribeMeetMatches(meetId, setMatches, (err) =>
      setError(err.message)
    );
    const unsubGuests = subscribeGuests(setGuests, () => {});
    const unsubUsers = subscribeRegisteredUsers(setUsers, () => {});
    return () => {
      unsubMeet();
      unsubMatches();
      unsubGuests();
      unsubUsers();
    };
  }, [meetId]);

  const { joined, waitlist } = useMemo(
    () => (meet ? splitRoster(meet) : { joined: [], waitlist: [] }),
    [meet]
  );

  const joinedIdSet = useMemo(
    () => new Set(joined.map((p) => p.id)),
    [joined]
  );
  const waitlistIdSet = useMemo(
    () => new Set(waitlist.map((p) => p.id)),
    [waitlist]
  );

  const paidJoinedCount = useMemo(
    () => countPaidParticipants(joined),
    [joined]
  );

  const matchesByRound = useMemo(() => {
    const grouped = new Map<number, Match[]>();
    for (const m of matches) {
      const list = grouped.get(m.round) ?? [];
      list.push(m);
      grouped.set(m.round, list);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  }, [matches]);

  const maxRound = useMemo(
    () => matches.reduce((max, m) => Math.max(max, m.round), 0),
    [matches]
  );

  const scheduledMatchCount = useMemo(
    () => matches.filter((m) => m.status === 'scheduled').length,
    [matches]
  );

  const guestLinks = useMemo(
    () => buildGuestLinkMap(guests, users),
    [guests, users]
  );

  const standings = useMemo(
    () => computeLeaderboard(matches, 'all', { guestLinks }),
    [matches, guestLinks]
  );

  function selectTab(nextTab: DetailTab) {
    setActiveTab(nextTab);
    if (nextTab === 'chat') {
      setSearchParams({ tab: 'chat' }, { replace: true });
    } else if (searchParams.has('tab')) {
      setSearchParams({}, { replace: true });
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-lg px-4 pb-24 pt-6">
        <div className="h-48 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  if (!meet) {
    return (
      <div className="mx-auto max-w-lg px-4 pb-24 pt-8 text-center">
        <p className="text-sm font-bold text-slate-700">Meet not found.</p>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white"
        >
          Back to Meets
        </Link>
      </div>
    );
  }

  const isHost = user?.uid === meet.hostId;
  const preset = getScoringPreset(meet.scoringPresetId);
  const padelMeta = SPORT_META.padel;
  const isJoined = joined.some((p) => p.id === user?.uid);
  const waitlistIdx = waitlist.findIndex((p) => p.id === user?.uid);
  const isWaitlisted = waitlistIdx !== -1;
  const hasUnreadChat = activeTab !== 'chat' && isMeetUnread(meet);

  async function handleJoinOrLeave() {
    if (!user || !profile || !meet) return;
    setBusy(true);
    setError(null);
    try {
      if (isJoined || isWaitlisted) {
        await leaveMeet(meet.id, user.uid);
      } else {
        await joinMeet(meet.id, {
          uid: user.uid,
          displayName: profile.displayName,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update roster.');
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickAddRegistered(participant: ParticipantInput) {
    if (!meet) return;
    setError(null);
    setNotice(null);
    try {
      const outcome = await addParticipantToMeet(meet.id, participant);
      if (outcome === 'already') {
        setNotice(`"${participant.displayName}" is already in this meet.`);
      } else if (outcome === 'waitlist') {
        setNotice(
          `Added registered player "${participant.displayName}" to waitlist.`
        );
      } else {
        setNotice(
          `Added registered player "${participant.displayName}" to active roster.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to add registered player.'
      );
    }
  }

  async function handleAddGuest(e: FormEvent) {
    e.preventDefault();
    if (!meet || !guestName.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { outcome, resolvedName, linkedToRegistered } =
        await addGuestParticipant(meet.id, guestName, user?.uid ?? 'host');
      if (outcome === 'already') {
        setNotice(
          linkedToRegistered
            ? `"${resolvedName}" (linked registered account) is already in this meet.`
            : `"${resolvedName}" is already in this meet.`
        );
      } else if (linkedToRegistered) {
        setNotice(
          outcome === 'waitlist'
            ? `Matched linked account "${resolvedName}" — added to waitlist.`
            : `Matched linked account "${resolvedName}" — added to roster.`
        );
      } else {
        setNotice(
          outcome === 'waitlist'
            ? `Added guest "${resolvedName}" to waitlist (persistent ID).`
            : `Added guest "${resolvedName}" to roster (persistent ID).`
        );
      }
      setGuestName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add guest.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemovePlayer(participantId: string) {
    if (!meet) return;
    setBusy(true);
    setError(null);
    try {
      await removeParticipant(meet.id, participantId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove participant.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFlag(participantId: string, flag: string) {
    if (!meet || !flag.trim()) return;
    setFlagBusyId(participantId);
    setError(null);
    try {
      await toggleParticipantFlag(meet.id, participantId, flag);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update player flag.'
      );
    } finally {
      setFlagBusyId(null);
    }
  }

  async function handleAddCustomFlag(e: FormEvent, participantId: string) {
    e.preventDefault();
    const cleaned = customFlagInput.trim();
    if (!cleaned) return;
    await handleToggleFlag(participantId, cleaned);
    setCustomFlagInput('');
  }

  async function handleStatusChange(status: MeetStatus) {
    if (!meet) return;
    try {
      await updateMeetStatus(meet.id, status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  async function handleDeleteMeet() {
    if (!meet) return;
    if (!window.confirm('Delete this meet and all its matches?')) return;
    try {
      await deleteMeet(meet.id);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete meet.');
    }
  }

  function renderParticipantRow(
    p: Participant,
    badgeLabel: string,
    isWaitlistRow: boolean
  ) {
    const isPaid = hasParticipantFlag(p, PAID_FLAG_ID);
    const activeFlags = p.flags ?? [];
    const flagTrayOpen = openFlagTrayId === p.id;
    const isUpdatingFlags = flagBusyId === p.id;

    return (
      <li key={p.id} className="px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                isWaitlistRow
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {badgeLabel}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-slate-900">
                  {p.displayName}
                </span>
                {p.id === meet?.hostId && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    <Crown className="h-2.5 w-2.5" />
                    Host
                  </span>
                )}
                {p.id === user?.uid && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    You
                  </span>
                )}
                {p.isGuestWalkIn ? (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                    Guest
                  </span>
                ) : (
                  p.id !== user?.uid &&
                  p.id !== meet?.hostId && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      <UserCheck className="h-2.5 w-2.5 text-emerald-600" />
                      Registered
                    </span>
                  )
                )}
              </div>

              {/* Player Flags (visible to everyone) */}
              {activeFlags.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {activeFlags.map((flag) => {
                    const display = getFlagDisplay(flag);
                    return (
                      <span
                        key={display.id}
                        className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${display.badgeClass}`}
                      >
                        {display.id === PAID_FLAG_ID && (
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        )}
                        {display.label}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Host Controls: 1-tap PAID + Extra Flag tray + Remove */}
          {isHost && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={isUpdatingFlags}
                onClick={() => handleToggleFlag(p.id, PAID_FLAG_ID)}
                aria-label={
                  isPaid
                    ? `Unmark ${p.displayName} as paid`
                    : `Mark ${p.displayName} as paid`
                }
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[10px] font-extrabold transition disabled:opacity-50 ${
                  isPaid
                    ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700'
                }`}
              >
                {isPaid && <Check className="h-3 w-3 stroke-[3]" />}
                PAID
              </button>

              <button
                type="button"
                disabled={isUpdatingFlags}
                onClick={() => {
                  setOpenFlagTrayId((prev) => (prev === p.id ? null : p.id));
                  setCustomFlagInput('');
                }}
                aria-label={`Manage flags for ${p.displayName}`}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                  flagTrayOpen
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleRemovePlayer(p.id)}
                disabled={busy}
                aria-label={`Remove ${p.displayName}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <UserMinus className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Expandable Flag Tray for Host */}
        {isHost && flagTrayOpen && (
          <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {PRESET_PARTICIPANT_FLAGS.map((presetFlag) => {
                const active = hasParticipantFlag(p, presetFlag.id);
                return (
                  <button
                    key={presetFlag.id}
                    type="button"
                    disabled={isUpdatingFlags}
                    onClick={() => handleToggleFlag(p.id, presetFlag.id)}
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition disabled:opacity-50 ${
                      active
                        ? presetFlag.activeButtonClass
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {presetFlag.label}
                  </button>
                );
              })}

              {/* Custom flags currently on this player (tap to remove) */}
              {activeFlags
                .filter((f) => !getFlagDisplay(f).isPreset)
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    disabled={isUpdatingFlags}
                    onClick={() => handleToggleFlag(p.id, custom)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-300 bg-teal-600 px-2 text-[11px] font-bold text-white"
                  >
                    <span>{custom}</span>
                    <span className="text-teal-200">×</span>
                  </button>
                ))}
            </div>

            <form
              onSubmit={(e) => handleAddCustomFlag(e, p.id)}
              className="flex gap-1.5"
            >
              <input
                type="text"
                maxLength={MAX_CUSTOM_FLAG_LENGTH}
                value={customFlagInput}
                onChange={(e) => setCustomFlagInput(e.target.value)}
                placeholder="Custom flag (e.g. Need Racket)..."
                className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isUpdatingFlags || !customFlagInput.trim()}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white disabled:opacity-40"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </form>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Meets
        </Link>

        {isHost && (
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Meet status"
              value={meet.status}
              onChange={(e) => handleStatusChange(e.target.value as MeetStatus)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800"
            >
              <option value="upcoming">Upcoming</option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setError(null);
                setShowEditMeet(true);
              }}
              aria-label="Edit meet"
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={handleDeleteMeet}
              aria-label="Delete meet"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Meet Summary Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <SportBadge sport={meet.sport} />
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            {preset?.label}
          </span>
          {meet.sport === 'padel' && meet.padelGoldenPoint && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${padelMeta.softBadgeClass}`}
            >
              Golden Point
            </span>
          )}
          {meet.sport === 'padel' &&
            meet.scoringPresetId === 'pad_americano' && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${padelMeta.softBadgeClass}`}
              >
                Target {meet.padelTargetPoints ?? 24} pts
              </span>
            )}
        </div>

        <h1 className="mt-2.5 text-xl font-black tracking-tight text-slate-900">
          {meet.title}
        </h1>
        <p className="mt-0.5 text-xs font-medium text-slate-500">
          Hosted by {meet.hostName}
        </p>

        <div className="mt-3 space-y-1.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
            <span>{meet.clubName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-slate-400" />
              {meet.date}
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Clock className="h-4 w-4 text-slate-400" />
              {formatTimeRange(meet.startHour, meet.durationHours)}
            </span>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Users className="h-4 w-4 text-emerald-600" />
              {joined.length} / {meet.maxPlayers} Joined
            </div>
            {waitlist.length > 0 && (
              <p className="text-[11px] font-semibold text-amber-700">
                {waitlist.length} on Waitlist (auto-promotes)
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleJoinOrLeave}
            className={`min-h-[44px] rounded-xl px-4 text-xs font-bold transition disabled:opacity-60 ${
              isJoined
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : isWaitlisted
                ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : joined.length >= meet.maxPlayers
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {isJoined
              ? 'Leave Meet'
              : isWaitlisted
              ? `Waitlist #${waitlistIdx + 1} · Leave`
              : joined.length >= meet.maxPlayers
              ? 'Join Waitlist'
              : 'Join Meet'}
          </button>
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Section Tabs (4 tabs including Chat with Unread Red Dot) */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-200/70 p-1">
        {(
          [
            { id: 'roster', label: `Roster (${joined.length})` },
            { id: 'matches', label: `Matches (${matches.length})` },
            { id: 'standings', label: 'Standings' },
            { id: 'chat', label: 'Chat' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => selectTab(tab.id)}
            className={`relative flex min-h-[42px] items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-bold transition ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.id === 'chat' && <MessageCircle className="h-3.5 w-3.5" />}
            <span className="truncate">{tab.label}</span>
            {tab.id === 'chat' && hasUnreadChat && (
              <span
                aria-label="Unread chat messages"
                className="h-2 w-2 shrink-0 rounded-full bg-rose-500"
              />
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          {isHost && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
              {/* 1-Tap Quick-Add Registered Users */}
              <RegisteredUserPicker
                mode="quick-add"
                users={users}
                existingJoinedIds={joinedIdSet}
                existingWaitlistIds={waitlistIdSet}
                onQuickAdd={handleQuickAddRegistered}
                busy={busy}
              />

              <div className="h-px bg-slate-100" />

              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setError(null);
                  setShowPlayerPicker(true);
                }}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
              >
                <Users className="h-4 w-4" />
                Browse All Players &amp; Guests (Multi-Select)
              </button>

              <form onSubmit={handleAddGuest} className="flex gap-2">
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Quick add walk-in guest name..."
                  className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-xs font-medium focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !guestName.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Guest
                </button>
              </form>
            </div>
          )}

          {/* Joined Roster */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Active Roster ({joined.length} / {meet.maxPlayers})
              </span>
              {joined.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    paidJoinedCount === joined.length
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200/80 text-slate-700'
                  }`}
                >
                  {paidJoinedCount === joined.length && (
                    <Check className="h-3 w-3 stroke-[3]" />
                  )}
                  {paidJoinedCount}/{joined.length} PAID
                </span>
              )}
            </div>
            {joined.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                No players joined yet. Tap Join Meet above!
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {joined.map((p, idx) =>
                  renderParticipantRow(p, String(idx + 1), false)
                )}
              </ul>
            )}
          </div>

          {/* Waitlist */}
          {waitlist.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-2xs">
              <div className="border-b border-amber-100 bg-amber-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-amber-800">
                Waitlist Queue ({waitlist.length})
              </div>
              <ul className="divide-y divide-amber-50">
                {waitlist.map((p, idx) =>
                  renderParticipantRow(p, `W${idx + 1}`, true)
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      {activeTab === 'matches' && (
        <div className="space-y-4">
          {isHost && (
            <button
              type="button"
              onClick={() => setShowGenerator(true)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-slate-800"
            >
              <Sparkles className="h-4 w-4 text-emerald-400" />
              Generate / Add Matches
            </button>
          )}

          {matchesByRound.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
              <p className="text-sm font-bold text-slate-700">
                No matches generated yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isHost
                  ? 'Tap "Generate / Add Matches" to create Singles or Doubles rounds.'
                  : 'Waiting for the host to generate matches.'}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {matchesByRound.map(([roundNum, roundMatches]) => (
                <div key={roundNum} className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Round {roundNum}
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {roundMatches.filter((m) => m.status === 'completed').length} /{' '}
                      {roundMatches.length} completed
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {roundMatches.map((m) => (
                      <MatchCard
                        key={m.id}
                        match={m}
                        isHost={isHost}
                        currentUserId={user?.uid ?? ''}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'standings' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Meet Standings
            </h2>
            <span className="text-[11px] font-medium text-slate-400">
              Ranked by Win % → Wins → Diff
            </span>
          </div>
          <LeaderboardTable
            rows={standings}
            showSportBadge={false}
            emptyMessage="No completed matches in this meet yet."
          />
        </div>
      )}

      {activeTab === 'chat' && user && profile && (
        <MeetChatPanel
          meet={meet}
          currentUser={{ uid: user.uid, displayName: profile.displayName }}
          isHost={isHost}
        />
      )}

      {showGenerator && (
        <MatchGeneratorModal
          meet={meet}
          joinedPlayers={joined}
          existingRoundCount={maxRound}
          onClose={() => setShowGenerator(false)}
        />
      )}

      {showPlayerPicker && user && (
        <AddParticipantsModal
          meet={meet}
          currentUserId={user.uid}
          onClose={() => setShowPlayerPicker(false)}
        />
      )}

      {showEditMeet && (
        <EditMeetModal
          meet={meet}
          matchCount={matches.length}
          scheduledMatchCount={scheduledMatchCount}
          registeredUsers={users}
          onClose={() => setShowEditMeet(false)}
          onSaved={(msg) => setNotice(msg)}
        />
      )}
    </div>
  );
}
