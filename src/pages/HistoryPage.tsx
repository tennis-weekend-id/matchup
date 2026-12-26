import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  History,
  MapPin,
  MessageCircle,
  Trophy,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { MeetExportMenu } from '../components/MeetExportMenu';
import { MeetSearchAndDateFilter } from '../components/MeetSearchAndDateFilter';
import { SportBadge } from '../components/SportBadge';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { useToast } from '../contexts/ToastContext';
import { useCurrentTimeMs } from '../hooks/useCurrentTimeMs';
import { getMahjongEvents } from '../lib/mahjongService';
import { filterMeets } from '../lib/meetFilters';
import { exportMeetScorePdfWithAnalytics } from '../lib/pdfExport';
import {
  HISTORY_PAGE_SIZE,
  HISTORY_RECENT_DAYS,
  buildUserMeetRecordMap,
  countRecentPastMeets,
  getInitialHistoryVisibleCount,
  hasUserJoinedMeet,
  isMeetPast,
  type UserMeetRecord,
} from '../lib/meetHistory';
import { splitRoster } from '../lib/meetService';
import { getEffectiveMeetStatus } from '../lib/meetStatus';
import { isSuperAdmin } from '../lib/permissions';
import {
  SPORT_META,
  formatTimeRange,
  getScoringPreset,
} from '../lib/sports';
import {
  MAX_WHATSAPP_URL_TEXT_LENGTH,
  buildWhatsAppShareUrl,
  copyTextToClipboard,
  formatMeetWhatsAppResults,
} from '../lib/whatsappExport';
import type { Sport } from '../types';

const EMPTY_RECORD: UserMeetRecord = { mp: 0, wins: 0, losses: 0, draws: 0 };

export function HistoryPage() {
  const { user } = useAuth();
  const {
    guests,
    guestLinks,
    guestNames,
    userNames,
    completedMatches: matches,
    ensureCompletedMatches,
  } = useAppData();
  const { meets, meetsLoading, meetsError, isMeetUnread } = useChatReads();
  const toast = useToast();
  const [sportFilter, setSportFilter] = useState<Sport | 'all'>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [extraLoadedCount, setExtraLoadedCount] = useState(0);
  const [exportingMeetId, setExportingMeetId] = useState<string | null>(null);
  const nowMs = useCurrentTimeMs(meets);

  async function buildMeetResultsText(targetMeet: (typeof meets)[number]) {
    const mahjongEvents =
      targetMeet.sport === 'mahjong'
        ? await getMahjongEvents(targetMeet.id).catch(() => [])
        : undefined;
    return formatMeetWhatsAppResults(
      targetMeet,
      matches.filter((m) => m.meetId === targetMeet.id),
      {
        guestLinks,
        guestNames,
        userNames,
        mahjongEvents,
      }
    );
  }

  async function handleExportMeetPdf(targetMeet: (typeof meets)[number]) {
    if (exportingMeetId) return;
    setExportingMeetId(targetMeet.id);
    try {
      const filename = await exportMeetScorePdfWithAnalytics({
        meet: targetMeet,
        matches: matches.filter((m) => m.meetId === targetMeet.id),
        guestLinks,
        guestNames,
        userNames,
      });
      toast.success(`Exported PDF (${filename})`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to export PDF report.'
      );
    } finally {
      setExportingMeetId(null);
    }
  }

  async function handleCopyMeetResultsText(targetMeet: (typeof meets)[number]) {
    if (exportingMeetId) return;
    setExportingMeetId(targetMeet.id);
    try {
      const text = await buildMeetResultsText(targetMeet);
      await copyTextToClipboard(text);
      toast.success('Copied WhatsApp results text to clipboard');
    } catch {
      toast.error('Unable to copy results text.');
    } finally {
      setExportingMeetId(null);
    }
  }

  async function handleShareMeetWhatsApp(targetMeet: (typeof meets)[number]) {
    if (exportingMeetId) return;
    setExportingMeetId(targetMeet.id);
    try {
      const text = await buildMeetResultsText(targetMeet);
      if (text.length > MAX_WHATSAPP_URL_TEXT_LENGTH) {
        await copyTextToClipboard(text);
        toast.info(
          'Results text is long for a direct WhatsApp link — copied to clipboard instead.'
        );
        return;
      }
      window.open(buildWhatsAppShareUrl(text), '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('Unable to open WhatsApp share.');
    } finally {
      setExportingMeetId(null);
    }
  }

  useEffect(() => {
    ensureCompletedMatches();
  }, [ensureCompletedMatches]);

  const linkedGuestIds = useMemo(() => {
    if (!user?.uid) return new Set<string>();
    return new Set(
      guests.filter((g) => g.linkedUserId === user.uid).map((g) => g.id)
    );
  }, [guests, user?.uid]);

  const isAdmin = isSuperAdmin(user?.uid);

  // Admins see every completed meet; others only meets they host or joined.
  const scopedMeets = useMemo(() => {
    if (!user?.uid) return [];
    return meets.filter((m) => {
      if (!isMeetPast(m, nowMs)) return false;
      if (isAdmin) return true;
      return (
        m.hostId === user.uid ||
        Boolean(m.coHostIds?.includes(user.uid)) ||
        hasUserJoinedMeet(m, user.uid, linkedGuestIds)
      );
    });
  }, [meets, nowMs, user?.uid, isAdmin, linkedGuestIds]);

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

  // Reset incremental pagination whenever filters change
  useEffect(() => {
    setExtraLoadedCount(0);
  }, [sportFilter, search, dateFrom, dateTo]);

  const userRecordByMeetId = useMemo(
    () =>
      user?.uid
        ? buildUserMeetRecordMap(matches, user.uid, guestLinks)
        : new Map<string, UserMeetRecord>(),
    [matches, user?.uid, guestLinks]
  );

  const recentWeekCount = useMemo(
    () =>
      hasActiveFilters
        ? 0
        : countRecentPastMeets(filteredMeets, nowMs, HISTORY_RECENT_DAYS),
    [filteredMeets, nowMs, hasActiveFilters]
  );

  const baseVisibleCount = useMemo(
    () =>
      getInitialHistoryVisibleCount(filteredMeets, nowMs, {
        hasActiveFilters,
      }),
    [filteredMeets, nowMs, hasActiveFilters]
  );

  const visibleCount = Math.min(
    filteredMeets.length,
    baseVisibleCount + extraLoadedCount
  );

  const visibleMeets = useMemo(
    () => filteredMeets.slice(0, visibleCount),
    [filteredMeets, visibleCount]
  );

  const remainingCount = filteredMeets.length - visibleMeets.length;

  const hiddenUnreadCount = useMemo(() => {
    if (remainingCount <= 0) return 0;
    let count = 0;
    for (let i = visibleCount; i < filteredMeets.length; i += 1) {
      if (isMeetUnread(filteredMeets[i])) count += 1;
    }
    return count;
  }, [filteredMeets, visibleCount, remainingCount, isMeetUnread]);

  const showingLastWeekOnly =
    !hasActiveFilters &&
    extraLoadedCount === 0 &&
    remainingCount > 0 &&
    recentWeekCount > 0 &&
    recentWeekCount <= HISTORY_PAGE_SIZE;

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
            History
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAdmin ? 'All completed meets' : 'Completed meets you hosted or joined'}
          </p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700">
          <History className="h-5 w-5" />
        </div>
      </header>

      {/* Unified Search, Sport & Date Range Filter */}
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
        sportFilter={sportFilter}
        onSportChange={setSportFilter}
        idPrefix="history-filter"
      />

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
              : 'No completed meets yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {hasActiveFilters && scopedMeets.length > 0
              ? 'Try clearing your search or date range filter.'
              : 'Host or join a meet from the Meets tab to track your play history here.'}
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
          {visibleMeets.map((meet) => {
            const meta = SPORT_META[meet.sport];
            const preset = getScoringPreset(meet.scoringPresetId);
            const { joined } = splitRoster(meet);
            const record = userRecordByMeetId.get(meet.id) ?? EMPTY_RECORD;
            const hasUnread = isMeetUnread(meet);
            const effectiveStatus = getEffectiveMeetStatus(meet, nowMs);
            const isPastMeet = isMeetPast(meet, nowMs);

            return (
              <article
                key={meet.id}
                className={`rounded-2xl border border-slate-200 border-l-4 ${meta.borderAccentClass} bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <SportBadge sport={meet.sport} />
                    <span className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      · {preset?.label ?? meet.scoringPresetId}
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

                <Link to={`/meets/${meet.id}`} className="mt-2 block group">
                  <h2 className="text-base font-extrabold text-slate-900 group-hover:text-emerald-700 dark:text-slate-100 dark:group-hover:text-emerald-400">
                    {meet.title}
                  </h2>
                  <div className="mt-1.5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                      <span className="truncate">{meet.clubName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                        {meet.date}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {formatTimeRange(meet.startHour, meet.durationHours)}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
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
                    isPastMeet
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
                  {isPastMeet && (
                    <MeetExportMenu
                      compact
                      busy={exportingMeetId === meet.id}
                      ariaLabel={`Export ${meet.title} results`}
                      onExportPdf={() => handleExportMeetPdf(meet)}
                      onCopyWhatsAppResults={() =>
                        handleCopyMeetResultsText(meet)
                      }
                      onShareWhatsAppResults={() =>
                        handleShareMeetWhatsApp(meet)
                      }
                    />
                  )}
                </div>
              </article>
            );
          })}

          {(remainingCount > 0 || extraLoadedCount > 0) && (
            <div className="flex flex-col items-center gap-2.5 pt-1">
              <p className="text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                Showing{' '}
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {visibleMeets.length}
                </span>{' '}
                of{' '}
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {filteredMeets.length}
                </span>{' '}
                past meet{filteredMeets.length === 1 ? '' : 's'}
                {showingLastWeekOnly ? ` · Last ${HISTORY_RECENT_DAYS} days` : ''}
              </p>

              {remainingCount > 0 && (
                <>
                  {hiddenUnreadCount > 0 && (
                    <p className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-[11px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                      {hiddenUnreadCount} unread chat
                      {hiddenUnreadCount === 1 ? '' : 's'} in older meets
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setExtraLoadedCount((prev) => prev + HISTORY_PAGE_SIZE)
                    }
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-extrabold text-slate-800 shadow-2xs transition hover:border-emerald-400 hover:bg-emerald-50/60 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-emerald-600 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300"
                  >
                    <ChevronDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Load More ({Math.min(HISTORY_PAGE_SIZE, remainingCount)}{' '}
                      more)
                    </span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
