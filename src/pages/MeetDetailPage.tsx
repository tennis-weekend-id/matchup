import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Crown,
  MapPin,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AddParticipantsModal } from '../components/AddParticipantsModal';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { MatchCard } from '../components/MatchCard';
import { MatchGeneratorModal } from '../components/MatchGeneratorModal';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import { buildGuestLinkMap } from '../lib/guestIdentity';
import { computeLeaderboard } from '../lib/leaderboard';
import { subscribeMeetMatches } from '../lib/matchService';
import {
  addGuestParticipant,
  deleteMeet,
  joinMeet,
  leaveMeet,
  removeParticipant,
  splitRoster,
  subscribeMeet,
  updateMeetStatus,
} from '../lib/meetService';
import {
  subscribeGuests,
  subscribeRegisteredUsers,
} from '../lib/playerService';
import { formatTimeRange, getScoringPreset } from '../lib/sports';
import type { GuestPlayer, Match, Meet, MeetStatus, UserProfile } from '../types';

export function MeetDetailPage() {
  const { meetId } = useParams<{ meetId: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();

  const [meet, setMeet] = useState<Meet | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'roster' | 'matches' | 'standings'>(
    'roster'
  );
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [showPlayerPicker, setShowPlayerPicker] = useState(false);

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

  const guestLinks = useMemo(
    () => buildGuestLinkMap(guests, users),
    [guests, users]
  );

  const standings = useMemo(
    () => computeLeaderboard(matches, 'all', { guestLinks }),
    [matches, guestLinks]
  );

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
  const isJoined = joined.some((p) => p.id === user?.uid);
  const waitlistIdx = waitlist.findIndex((p) => p.id === user?.uid);
  const isWaitlisted = waitlistIdx !== -1;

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
          <div className="flex items-center gap-2">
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
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
              Golden Point
            </span>
          )}
          {meet.sport === 'padel' &&
            meet.scoringPresetId === 'pad_americano' && (
              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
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

      {/* Section Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-200/70 p-1">
        {(
          [
            { id: 'roster', label: `Roster (${joined.length})` },
            { id: 'matches', label: `Matches (${matches.length})` },
            { id: 'standings', label: 'Standings' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[42px] rounded-xl text-xs font-bold transition ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          {isHost && (
            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setError(null);
                  setShowPlayerPicker(true);
                }}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition hover:bg-emerald-700"
              >
                <Users className="h-4 w-4" />
                Add from Player List (Registered &amp; Guests)
              </button>

              <form onSubmit={handleAddGuest} className="flex gap-2">
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Quick add guest name (reuses same ID)..."
                  className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-sm font-medium focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !guestName.trim()}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  Add Guest
                </button>
              </form>
            </div>
          )}

          {/* Joined Roster */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Active Roster ({joined.length} / {meet.maxPlayers})
            </div>
            {joined.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                No players joined yet. Tap Join Meet above!
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {joined.map((p, idx) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {p.displayName}
                          </span>
                          {p.id === meet.hostId && (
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
                          {p.isGuestWalkIn && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                              Guest
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isHost && (
                      <button
                        type="button"
                        onClick={() => handleRemovePlayer(p.id)}
                        disabled={busy}
                        aria-label={`Remove ${p.displayName}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <UserMinus className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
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
                {waitlist.map((p, idx) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800">
                        W{idx + 1}
                      </span>
                      <span className="truncate text-sm font-semibold text-slate-800">
                        {p.displayName}
                      </span>
                      {p.isGuestWalkIn && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                          Guest
                        </span>
                      )}
                    </div>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => handleRemovePlayer(p.id)}
                        disabled={busy}
                        aria-label={`Remove ${p.displayName}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <UserMinus className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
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
    </div>
  );
}
