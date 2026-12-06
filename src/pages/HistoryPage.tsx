import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  History,
  MapPin,
  MessageCircle,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { buildGuestLinkMap } from '../lib/guestIdentity';
import { subscribeCompletedMatches } from '../lib/matchService';
import {
  computeUserMeetRecord,
  hasUserJoinedMeet,
  isMeetPast,
} from '../lib/meetHistory';
import { splitRoster } from '../lib/meetService';
import {
  subscribeGuests,
  subscribeRegisteredUsers,
} from '../lib/playerService';
import {
  SPORTS,
  SPORT_META,
  formatTimeRange,
  getScoringPreset,
} from '../lib/sports';
import type { GuestPlayer, Match, Sport, UserProfile } from '../types';

export function HistoryPage() {
  const { user } = useAuth();
  const { meets, meetsLoading, meetsError, isMeetUnread } = useChatReads();
  const [matches, setMatches] = useState<Match[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [scope, setScope] = useState<'past' | 'all_joined'>('past');
  const [sportFilter, setSportFilter] = useState<Sport | 'all'>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const unsubMatches = subscribeCompletedMatches(setMatches, () => {});
    const unsubGuests = subscribeGuests(setGuests, () => {});
    const unsubUsers = subscribeRegisteredUsers(setUsers, () => {});
    return () => {
      unsubMatches();
      unsubGuests();
      unsubUsers();
    };
  }, []);

  const linkedGuestIds = useMemo(() => {
    if (!user?.uid) return new Set<string>();
    return new Set(
      guests.filter((g) => g.linkedUserId === user.uid).map((g) => g.id)
    );
  }, [guests, user?.uid]);

  const guestLinks = useMemo(
    () => buildGuestLinkMap(guests, users),
    [guests, users]
  );

  const joinedMeets = useMemo(() => {
    if (!user?.uid) return [];
    return meets.filter((m) =>
      hasUserJoinedMeet(m, user.uid, linkedGuestIds)
    );
  }, [meets, user?.uid, linkedGuestIds]);

  const pastJoinedMeets = useMemo(() => {
    const nowMs = Date.now();
    return joinedMeets.filter((m) => isMeetPast(m, nowMs));
  }, [joinedMeets]);

  const scopedMeets = scope === 'past' ? pastJoinedMeets : joinedMeets;

  const filteredMeets = useMemo(() => {
    const term = search.trim().toLowerCase();
    return scopedMeets.filter((m) => {
      if (sportFilter !== 'all' && m.sport !== sportFilter) return false;
      if (term) {
        const hay = `${m.title} ${m.clubName} ${m.hostName}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [scopedMeets, sportFilter, search]);

  const aggregateRecord = useMemo(() => {
    if (!user?.uid) return { mp: 0, wins: 0, losses: 0, draws: 0 };
    return scopedMeets.reduce(
      (acc, meet) => {
        const r = computeUserMeetRecord(matches, meet.id, user.uid, guestLinks);
        return {
          mp: acc.mp + r.mp,
          wins: acc.wins + r.wins,
          losses: acc.losses + r.losses,
          draws: acc.draws + r.draws,
        };
      },
      { mp: 0, wins: 0, losses: 0, draws: 0 }
    );
  }, [scopedMeets, matches, user?.uid, guestLinks]);

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900">
            History
          </h1>
          <p className="text-xs text-slate-500">
            Previous meets you&apos;ve joined &amp; your session records
          </p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-emerald-400">
          <History className="h-5 w-5" />
        </div>
      </header>

      {/* Scope Toggle */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setScope('past')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            scope === 'past'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600'
          }`}
        >
          Past Meets ({pastJoinedMeets.length})
        </button>
        <button
          type="button"
          onClick={() => setScope('all_joined')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            scope === 'all_joined'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600'
          }`}
        >
          All Joined ({joinedMeets.length})
        </button>
      </div>

      {/* Personal Summary Strip */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-2xs">
        <div>
          <div className="text-lg font-black text-slate-900">
            {scopedMeets.length}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Meets
          </div>
        </div>
        <div className="border-x border-slate-100">
          <div className="text-lg font-black text-emerald-700">
            {aggregateRecord.wins}W – {aggregateRecord.losses}L
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Match Record
          </div>
        </div>
        <div>
          <div className="text-lg font-black text-slate-900">
            {aggregateRecord.mp > 0
              ? `${Math.round((aggregateRecord.wins / aggregateRecord.mp) * 100)}%`
              : '—'}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Win Rate
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your meets or venues..."
          className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
        />
      </div>

      {/* Sport Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSportFilter('all')}
          className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-bold transition ${
            sportFilter === 'all'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          All Sports
        </button>
        {SPORTS.map((s) => {
          const meta = SPORT_META[s];
          const active = sportFilter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setSportFilter(s)}
              className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-bold transition ${
                active
                  ? meta.activePillClass
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {meta.label}
            </button>
          );
        })}
      </div>

      {meetsError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {meetsError}
        </div>
      )}

      {/* History List */}
      {meetsLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
            />
          ))}
        </div>
      ) : filteredMeets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
          <History className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-700">
            {scope === 'past'
              ? 'No previous joined meets yet'
              : 'You haven’t joined any meets yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {scope === 'past' && joinedMeets.length > 0
              ? 'Switch to "All Joined" to view your upcoming or live meets.'
              : 'Join a meet from the Meets tab to track your play history here.'}
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex min-h-[42px] items-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white"
          >
            Browse Meets
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMeets.map((meet) => {
            const meta = SPORT_META[meet.sport];
            const preset = getScoringPreset(meet.scoringPresetId);
            const { joined } = splitRoster(meet);
            const record = user?.uid
              ? computeUserMeetRecord(matches, meet.id, user.uid, guestLinks)
              : { mp: 0, wins: 0, losses: 0, draws: 0 };
            const hasUnread = isMeetUnread(meet);

            return (
              <article
                key={meet.id}
                className={`rounded-2xl border border-slate-200 border-l-4 ${meta.borderAccentClass} bg-white p-4 shadow-xs`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SportBadge sport={meet.sport} />
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      {preset?.label ?? meet.scoringPresetId}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {hasUnread && (
                      <span
                        aria-label="Unread chat messages"
                        className="h-2.5 w-2.5 rounded-full bg-rose-500"
                      />
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        meet.status === 'live'
                          ? 'bg-emerald-100 text-emerald-800'
                          : meet.status === 'completed'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-cyan-50 text-cyan-800'
                      }`}
                    >
                      {meet.status}
                    </span>
                  </div>
                </div>

                <Link to={`/meets/${meet.id}`} className="mt-2.5 block group">
                  <h2 className="text-base font-extrabold text-slate-900 group-hover:text-emerald-700">
                    {meet.title}
                  </h2>
                  <div className="mt-2 space-y-1 text-xs text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{meet.clubName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        {meet.date}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatTimeRange(meet.startHour, meet.durationHours)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        {joined.length}/{meet.maxPlayers}
                      </span>
                    </div>
                  </div>
                </Link>

                {record.mp > 0 && (
                  <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                    <Trophy className="h-3.5 w-3.5 text-amber-500" />
                    <span>Your record:</span>
                    <span className="font-extrabold text-emerald-700">
                      {record.wins}W
                    </span>
                    <span className="text-slate-400">–</span>
                    <span className="font-extrabold text-rose-600">
                      {record.losses}L
                    </span>
                    {record.draws > 0 && (
                      <>
                        <span className="text-slate-400">–</span>
                        <span className="font-bold text-slate-600">
                          {record.draws}D
                        </span>
                      </>
                    )}
                    <span className="ml-auto text-[11px] text-slate-400">
                      {record.mp} match{record.mp === 1 ? '' : 'es'}
                    </span>
                  </div>
                )}

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Link
                    to={`/meets/${meet.id}`}
                    className="flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
                  >
                    View Results
                  </Link>
                  <Link
                    to={`/meets/${meet.id}?tab=chat`}
                    className="relative flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Meet Chat</span>
                    {hasUnread && (
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                    )}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
