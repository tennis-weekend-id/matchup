import { useMemo, useState } from 'react';
import {
  Calendar,
  Gamepad2,
  MapPin,
  MessageCircle,
  Plus,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AddToCalendarButton,
  AddToCalendarModal,
} from '../components/AddToCalendarModal';
import { MeetShareMenu } from '../components/MeetShareMenu';
import { useToast } from '../contexts/ToastContext';
import { BrandLogo } from '../components/BrandLogo';
import { InstallBanner } from '../components/InstallBanner';
import { MeetSearchAndDateFilter } from '../components/MeetSearchAndDateFilter';
import { NotificationPromptBanner } from '../components/NotificationPromptBanner';
import { SportBadge } from '../components/SportBadge';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { useCurrentTimeMs } from '../hooks/useCurrentTimeMs';
import { filterMeets } from '../lib/meetFilters';
import { hasUserJoinedMeet } from '../lib/meetHistory';
import { joinMeet, leaveMeet, splitRoster } from '../lib/meetService';
import {
  getEffectiveMeetStatus,
  sortActiveMeets,
} from '../lib/meetStatus';
import { isMeetRosterLocked } from '../lib/permissions';
import {
  buildPushMeetSnapshot,
  notifyPushEvent,
  resolveNotificationRecipientUids,
} from '../lib/pushService';
import {
  SPORT_META,
  formatCompactTimeRange,
  formatTimeRange,
  getScoringPreset,
} from '../lib/sports';
import type { Meet, Sport } from '../types';

export function HomePage() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const { guests, guestLinks } = useAppData();
  const { meets, meetsLoading, meetsError, isMeetUnread } = useChatReads();
  const [actionError, setActionError] = useState<string | null>(null);
  const [joinedOnly, setJoinedOnly] = useState(false);
  const [sportFilter, setSportFilter] = useState<Sport | 'all'>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [busyMeetId, setBusyMeetId] = useState<string | null>(null);
  const [calendarModalMeet, setCalendarModalMeet] = useState<Meet | null>(null);
  const nowMs = useCurrentTimeMs(meets);

  const linkedGuestIds = useMemo(() => {
    if (!user?.uid) return new Set<string>();
    return new Set(
      guests.filter((g) => g.linkedUserId === user.uid).map((g) => g.id)
    );
  }, [guests, user?.uid]);

  const error = actionError || meetsError;
  const hasActiveFilters =
    joinedOnly ||
    sportFilter !== 'all' ||
    Boolean(search.trim()) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const scopedMeets = useMemo(
    () =>
      sortActiveMeets(
        meets.filter((m) => getEffectiveMeetStatus(m, nowMs) !== 'completed'),
        nowMs
      ),
    [meets, nowMs]
  );

  const joinedInScopedCount = useMemo(() => {
    if (!user?.uid) return 0;
    return scopedMeets.filter((m) =>
      hasUserJoinedMeet(m, user.uid, linkedGuestIds)
    ).length;
  }, [scopedMeets, user?.uid, linkedGuestIds]);

  const nextMeet = useMemo(() => {
    if (!user?.uid) return null;
    return (
      scopedMeets.find(
        (m) =>
          m.hostId === user.uid ||
          m.participants.some((p) => p.id === user.uid) ||
          hasUserJoinedMeet(m, user.uid, linkedGuestIds)
      ) ?? null
    );
  }, [scopedMeets, user?.uid, linkedGuestIds]);

  const filteredMeets = useMemo(
    () =>
      filterMeets(scopedMeets, {
        sport: sportFilter,
        search,
        dateFrom,
        dateTo,
        joinedOnly,
        currentUserId: user?.uid,
        linkedGuestIds,
      }),
    [
      scopedMeets,
      sportFilter,
      search,
      dateFrom,
      dateTo,
      joinedOnly,
      user?.uid,
      linkedGuestIds,
    ]
  );


  async function handleToggleJoin(meet: Meet) {
    if (!user || !profile || isMeetRosterLocked(meet)) return;
    setBusyMeetId(meet.id);
    setActionError(null);
    try {
      const isIn = meet.participants.some((p) => p.id === user.uid);
      if (isIn) {
        const { promotedParticipant } = await leaveMeet(meet.id, user.uid);
        const remainingParticipants = meet.participants.filter(
          (p) => p.id !== user.uid
        );
        const snapshot = buildPushMeetSnapshot(
          {
            ...meet,
            participants: remainingParticipants,
            participantUids: remainingParticipants.map((p) => p.id),
          },
          guestLinks
        );
        const promotedUid = promotedParticipant
          ? resolveNotificationRecipientUids(
              [promotedParticipant.id],
              guestLinks
            )[0]
          : undefined;
        if (promotedParticipant && promotedUid) {
          void notifyPushEvent({
            type: 'waitlist_promoted',
            meet: snapshot,
            promotedUid,
            promotedName: promotedParticipant.displayName,
          });
        } else {
          void notifyPushEvent({
            type: 'roster_changed',
            meet: snapshot,
            action: 'left',
            playerName: profile.displayName,
            recipientUids: [],
          });
        }
        toast.info(`Left "${meet.title}"`, {
          actionLabel: 'Undo',
          onAction: () => {
            joinMeet(meet.id, {
              uid: user.uid,
              displayName: profile.displayName,
            }).catch((e) =>
              toast.error(e instanceof Error ? e.message : 'Unable to rejoin.')
            );
          },
        });
      } else {
        const outcome = await joinMeet(meet.id, {
          uid: user.uid,
          displayName: profile.displayName,
        });
        if (outcome === 'joined' || outcome === 'waitlist') {
          const nextParticipants = [
            ...meet.participants,
            {
              id: user.uid,
              displayName: profile.displayName,
              isGuestWalkIn: false,
              joinedAt: Date.now(),
            },
          ];
          const snapshot = buildPushMeetSnapshot(
            {
              ...meet,
              participants: nextParticipants,
              participantUids: nextParticipants.map((p) => p.id),
            },
            guestLinks
          );
          const managerUids = resolveNotificationRecipientUids(
            [meet.hostId, ...(meet.coHostIds ?? [])],
            guestLinks,
            user.uid
          );
          void notifyPushEvent({
            type: 'roster_changed',
            meet: snapshot,
            action: outcome,
            playerName: profile.displayName,
            recipientUids: managerUids,
          });
        }
        if (outcome === 'waitlist') {
          toast.info(`Joined waitlist for "${meet.title}"`);
        } else {
          toast.success(`Joined "${meet.title}"`, {
            actionLabel: 'Add to Calendar',
            durationMs: 6000,
            onAction: () => setCalendarModalMeet(meet),
          });
        }
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update meet roster.'
      );
    } finally {
      setBusyMeetId(null);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      {/* Header */}
      <header className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandLogo size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <h1 className="text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
                MatchUp
              </h1>
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                by Tennis Weekend
              </span>
            </div>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Hi {profile?.displayName ?? 'Player'} — find or host a session
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/create"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Host Meet
          </Link>
        </div>
      </header>

      {/* PWA Install Instructions Banner at Top of Home Screen */}
      <InstallBanner />

      {/* Subtle Push Notification Opt-in Banner (when installed / supported) */}
      <NotificationPromptBanner />

      {/* Virtual Mahjong Quick-Launch Strip */}
      {(sportFilter === 'all' || sportFilter === 'mahjong') && (
        <Link
          to="/mahjong/virtual"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-600 to-teal-700 p-3.5 text-white shadow-xs transition hover:brightness-105 dark:border-emerald-800/70"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <Gamepad2 className="h-5 w-5 text-emerald-100" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black tracking-tight">
                Virtual Mahjong Rooms
              </p>
              <p className="truncate text-[11px] text-emerald-100/90">
                Play SG, HK &amp; MCR online · No Meet needed — auto-saves ranked
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-xl bg-white/20 px-2.5 py-1.5 text-[11px] font-extrabold">
            Play →
          </span>
        </Link>
      )}

      {nextMeet && !hasActiveFilters && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/50">
          <Link to={`/meets/${nextMeet.id}`} className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {getEffectiveMeetStatus(nextMeet, nowMs) === 'live'
                ? 'Happening now'
                : 'Your next meet'}
            </p>
            <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {nextMeet.title}
            </p>
            <p className="truncate text-xs text-slate-600 dark:text-slate-400">
              {nextMeet.date} · {formatTimeRange(nextMeet.startHour, nextMeet.durationHours)} · {nextMeet.clubName}
            </p>
          </Link>
          <AddToCalendarButton
            meet={nextMeet}
            variant="compact"
            className="shrink-0"
          />
        </div>
      )}

      {/* Unified Search, Sport, Joined & Date Range Filter */}
      <MeetSearchAndDateFilter
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search meets, venues, or areas..."
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateRangeChange={({ from, to }) => {
          setDateFrom(from);
          setDateTo(to);
        }}
        sportFilter={sportFilter}
        onSportChange={setSportFilter}
        joinedOnly={joinedOnly}
        joinedCount={joinedInScopedCount}
        onJoinedOnlyChange={setJoinedOnly}
        idPrefix="home-filter"
      />

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Meets Feed */}
      {meetsLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : filteredMeets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            {hasActiveFilters && scopedMeets.length > 0
              ? joinedOnly
                ? 'No joined meets found'
                : 'No meets found'
              : 'No active meets right now'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {hasActiveFilters && scopedMeets.length > 0
              ? joinedOnly
                ? 'No meets you joined match your current filters.'
                : 'No meets match your current search or date range filter.'
              : 'Host a new session, or check the History tab for past results.'}
          </p>
          {hasActiveFilters && scopedMeets.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setJoinedOnly(false);
                setSportFilter('all');
                setSearch('');
                setDateFrom('');
                setDateTo('');
              }}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Clear Filters
            </button>
          ) : (
            <Link
              to="/create"
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" />
              Create Meet
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMeets.map((meet) => {
            const meta = SPORT_META[meet.sport];
            const preset = getScoringPreset(meet.scoringPresetId);
            const effectiveStatus = getEffectiveMeetStatus(meet, nowMs);
            const { joined, waitlist } = splitRoster(meet);
            const isJoined = joined.some((p) => p.id === user?.uid);
            const waitlistIndex = waitlist.findIndex(
              (p) => p.id === user?.uid
            );
            const isWaitlisted = waitlistIndex !== -1;
            const isJoinedViaGuest = Boolean(
              user?.uid &&
                !isJoined &&
                !isWaitlisted &&
                hasUserJoinedMeet(meet, user.uid, linkedGuestIds)
            );
            const isFull = joined.length >= meet.maxPlayers;
            const isCompleted = isMeetRosterLocked(meet);
            const isInvolved =
              meet.hostId === user?.uid ||
              isJoined ||
              isWaitlisted ||
              isJoinedViaGuest;
            const hasUnread = isInvolved && isMeetUnread(meet);
            const fillPct = Math.min(
              100,
              Math.round((joined.length / meet.maxPlayers) * 100)
            );

            return (
              <article
                key={meet.id}
                className={`rounded-2xl border border-slate-200 border-l-4 ${meta.borderAccentClass} bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <SportBadge sport={meet.sport} />
                    {meet.isVirtualMahjong && (
                      <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black uppercase text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        Virtual
                      </span>
                    )}
                    <span className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      · {preset?.label ?? meet.scoringPresetId}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {hasUnread && (
                      <Link
                        to={`/meets/${meet.id}?tab=chat`}
                        aria-label="Unread chat messages"
                        className="relative inline-flex h-6 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 text-[10px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/70 dark:text-rose-300 dark:hover:bg-rose-950"
                      >
                        <MessageCircle className="h-3 w-3" />
                        <span>New</span>
                      </Link>
                    )}
                    <MeetShareMenu meet={meet} />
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
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                      <span>{meet.date}</span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {formatTimeRange(meet.startHour, meet.durationHours)}
                      </span>
                    </div>
                    {meet.courtBookings && meet.courtBookings.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {meet.courtBookings.map((cb) => (
                          <span
                            key={cb.id}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            <span>{cb.courtLabel}</span>
                            <span className="font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                              {formatCompactTimeRange(
                                cb.startHour,
                                cb.durationHours
                              )}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </Link>

                {/* Capacity Bar */}
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                      <Users className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      {joined.length} / {meet.maxPlayers} Joined
                    </span>
                    {waitlist.length > 0 && (
                      <span className="text-amber-700 dark:text-amber-400">
                        +{waitlist.length} Waitlist
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isFull ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  {isCompleted ? (
                    <>
                      <Link
                        to={`/meets/${meet.id}`}
                        className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 ${
                          isJoined || isJoinedViaGuest || isWaitlisted
                            ? ''
                            : 'col-span-2'
                        }`}
                      >
                        <span>View Results</span>
                        {hasUnread && (
                          <span className="h-2 w-2 rounded-full bg-rose-500" />
                        )}
                      </Link>
                      {(isJoined || isJoinedViaGuest || isWaitlisted) && (
                        <span
                          className={`flex min-h-[44px] items-center justify-center rounded-xl border px-3 text-xs font-bold ${
                            isJoined || isJoinedViaGuest
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {isJoined
                            ? 'Joined'
                            : isJoinedViaGuest
                            ? 'Joined (Guest)'
                            : `Waitlist #${waitlistIndex + 1}`}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <Link
                        to={`/meets/${meet.id}`}
                        className="relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        <span>Open Lobby</span>
                        {hasUnread && (
                          <span className="h-2 w-2 rounded-full bg-rose-500" />
                        )}
                      </Link>
                      {isJoinedViaGuest ? (
                        <span className="flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Joined (Guest)
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyMeetId === meet.id}
                          onClick={() => handleToggleJoin(meet)}
                          className={`flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-bold transition disabled:opacity-60 ${
                            isJoined
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                              : isWaitlisted
                              ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                              : isFull
                              ? 'bg-amber-500 text-white hover:bg-amber-600'
                              : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                          }`}
                        >
                          {busyMeetId === meet.id
                            ? 'Updating...'
                            : isJoined
                            ? 'Joined (Tap to Leave)'
                            : isWaitlisted
                            ? `Waitlist #${waitlistIndex + 1} (Leave)`
                            : isFull
                            ? 'Join Waitlist'
                            : 'Join Meet'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {calendarModalMeet && (
        <AddToCalendarModal
          meet={calendarModalMeet}
          onClose={() => setCalendarModalMeet(null)}
        />
      )}
    </div>
  );
}
