import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  FileDown,
  History,
  MapPin,
  MessageCircle,
  Trophy,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { MeetSearchAndDateFilter } from '../components/MeetSearchAndDateFilter';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { useCurrentTimeMs } from '../hooks/useCurrentTimeMs';
import { buildGuestLinkMap } from '../lib/guestIdentity';
import { subscribeCompletedMatches } from '../lib/matchService';
import { filterMeets } from '../lib/meetFilters';
import { downloadMeetScorePdf } from '../lib/pdfExport';
import {
  computeUserMeetRecord,
  hasUserJoinedMeet,
  isMeetPast,
} from '../lib/meetHistory';
import { splitRoster } from '../lib/meetService';
import { getEffectiveMeetStatus } from '../lib/meetStatus';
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
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const nowMs = useCurrentTimeMs(meets);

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

  const pastJoinedMeets = useMemo(
    () => joinedMeets.filter((m) => isMeetPast(m, nowMs)),
    [joinedMeets, nowMs]
  );

  const scopedMeets = scope === 'past' ? pastJoinedMeets : joinedMeets;
  const hasActiveFilters =
    sportFilter !== 'all' || Boolean(search.trim()) || Boolean(dateFrom) || Boolean(dateTo);

  const filteredMeets = useMemo(
    () =>
      filterMeets(scopedMeets, {
        sport: sportFilter,
        search,
        dateFrom,
        dateTo,
      }),
    [scopedMeets, sportFilter, search, dateFrom, dateTo]
  );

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
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
            History
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Previous meets you&apos;ve joined &amp; your session records
          </p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700">
          <History className="h-5 w-5" />
        </div>
      </header>

      {/* Scope Toggle */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800">
        <button
          type="button"
          onClick={() => setScope('past')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            scope === 'past'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Past Meets ({pastJoinedMeets.length})
        </button>
        <button
          type="button"
          onClick={() => setScope('all_joined')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            scope === 'all_joined'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          All Joined ({joinedMeets.length})
        </button>
      </div>

      {/* Personal Summary Strip */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="text-lg font-black text-slate-900 dark:text-slate-100">
            {scopedMeets.length}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Meets
          </div>
        </div>
        <div className="border-x border-slate-100 dark:border-slate-800">
          <div className="text-lg font-black text-emerald-700 dark:text-emerald-400">
            {aggregateRecord.wins}W – {aggregateRecord.losses}L
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Match Record
          </div>
        </div>
        <div>
          <div className="text-lg font-black text-slate-900 dark:text-slate-100">
            {aggregateRecord.mp > 0
              ? `${Math.round((aggregateRecord.wins / aggregateRecord.mp) * 100)}%`
              : '—'}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Win Rate
          </div>
        </div>
      </div>

      {/* Search & Date Range Filter */}
      <MeetSearchAndDateFilter
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search your meets, venues, or areas..."
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateRangeChange={({ from, to }) => {
          setDateFrom(from);
          setDateTo(to);
        }}
        idPrefix="history-filter"
      />

      {/* Sport Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSportFilter('all')}
          className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-bold transition ${
            sportFilter === 'all'
              ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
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
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {meta.label}
            </button>
          );
        })}
      </div>

      {meetsError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300">
          {meetsError}
        </div>
      )}

      {/* History List */}
      {meetsLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : filteredMeets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <History className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            {hasActiveFilters && scopedMeets.length > 0
              ? 'No meets match your filter'
              : scope === 'past'
              ? 'No previous joined meets yet'
              : 'You haven’t joined any meets yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {hasActiveFilters && scopedMeets.length > 0
              ? 'Try clearing your search or date range filter.'
              : scope === 'past' && joinedMeets.length > 0
              ? 'Switch to "All Joined" to view your upcoming or live meets.'
              : 'Join a meet from the Meets tab to track your play history here.'}
          </p>
          {hasActiveFilters && scopedMeets.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSportFilter('all');
                setSearch('');
                setDateFrom('');
                setDateTo('');
              }}
              className="mt-4 inline-flex min-h-[42px] items-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Clear Filters
            </button>
          ) : (
            <Link
              to="/"
              className="mt-4 inline-flex min-h-[42px] items-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Browse Meets
            </Link>
          )}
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
            const effectiveStatus = getEffectiveMeetStatus(meet, nowMs);

            return (
              <article
                key={meet.id}
                className={`rounded-2xl border border-slate-200 border-l-4 ${meta.borderAccentClass} bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SportBadge sport={meet.sport} />
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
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
                        effectiveStatus === 'live'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : effectiveStatus === 'completed'
                          ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          : 'bg-cyan-50 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300'
                      }`}
                    >
                      {effectiveStatus}
                    </span>
                  </div>
                </div>

                <Link to={`/meets/${meet.id}`} className="mt-2.5 block group">
                  <h2 className="text-base font-extrabold text-slate-900 group-hover:text-emerald-700 dark:text-slate-100 dark:group-hover:text-emerald-400">
                    {meet.title}
                  </h2>
                  <div className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                      <span className="truncate">{meet.clubName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                        {meet.date}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                        <Clock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                        {formatTimeRange(meet.startHour, meet.durationHours)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                        {joined.length}/{meet.maxPlayers}
                      </span>
                    </div>
                  </div>
                </Link>

                {record.mp > 0 && (
                  <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                    <Trophy className="h-3.5 w-3.5 text-amber-500" />
                    <span>Your record:</span>
                    <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                      {record.wins}W
                    </span>
                    <span className="text-slate-400 dark:text-slate-500">–</span>
                    <span className="font-extrabold text-rose-600 dark:text-rose-400">
                      {record.losses}L
                    </span>
                    {record.draws > 0 && (
                      <>
                        <span className="text-slate-400 dark:text-slate-500">–</span>
                        <span className="font-bold text-slate-600 dark:text-slate-400">
                          {record.draws}D
                        </span>
                      </>
                    )}
                    <span className="ml-auto text-[11px] text-slate-400 dark:text-slate-500">
                      {record.mp} match{record.mp === 1 ? '' : 'es'}
                    </span>
                  </div>
                )}

                <div
                  className={`mt-3 grid gap-2 ${
                    meet.status === 'completed'
                      ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]'
                      : 'grid-cols-2'
                  }`}
                >
                  <Link
                    to={`/meets/${meet.id}`}
                    className="flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    View Results
                  </Link>
                  <Link
                    to={`/meets/${meet.id}?tab=chat`}
                    className="relative flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Meet Chat</span>
                    {hasUnread && (
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                    )}
                  </Link>
                  {meet.status === 'completed' && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadMeetScorePdf({
                          meet,
                          matches: matches.filter((m) => m.meetId === meet.id),
                          guestLinks,
                        })
                      }
                      aria-label={`Export ${meet.title} scores as PDF`}
                      title="Export scores as PDF"
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>PDF</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
