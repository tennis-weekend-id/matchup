import { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { InstallBanner } from '../components/InstallBanner';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { joinMeet, leaveMeet, splitRoster } from '../lib/meetService';
import { isMeetRosterLocked } from '../lib/permissions';
import {
  SPORTS,
  SPORT_META,
  formatTimeRange,
  getScoringPreset,
} from '../lib/sports';
import type { Meet, Sport } from '../types';

export function HomePage() {
  const { user, profile } = useAuth();
  const { meets, meetsLoading, meetsError, isMeetUnread } = useChatReads();
  const [actionError, setActionError] = useState<string | null>(null);
  const [sportFilter, setSportFilter] = useState<Sport | 'all'>('all');
  const [search, setSearch] = useState('');
  const [busyMeetId, setBusyMeetId] = useState<string | null>(null);

  const error = actionError || meetsError;

  const filteredMeets = useMemo(() => {
    const term = search.trim().toLowerCase();
    return meets.filter((m) => {
      if (sportFilter !== 'all' && m.sport !== sportFilter) return false;
      if (term) {
        const hay = `${m.title} ${m.clubName} ${m.hostName}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [meets, sportFilter, search]);

  async function handleToggleJoin(meet: Meet) {
    if (!user || !profile || isMeetRosterLocked(meet)) return;
    setBusyMeetId(meet.id);
    setActionError(null);
    try {
      const isIn = meet.participants.some((p) => p.id === user.uid);
      if (isIn) {
        await leaveMeet(meet.id, user.uid);
      } else {
        await joinMeet(meet.id, {
          uid: user.uid,
          displayName: profile.displayName,
        });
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
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandLogo size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <h1 className="text-lg font-black tracking-tight text-slate-900">
                MatchUp
              </h1>
              <span className="text-[11px] font-bold text-emerald-700">
                by Tennis Weekend
              </span>
            </div>
            <p className="truncate text-xs text-slate-500">
              Hi {profile?.displayName ?? 'Player'} — find or host a session
            </p>
          </div>
        </div>
        <Link
          to="/create"
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          Host Meet
        </Link>
      </header>

      {/* PWA Install Instructions Banner at Top of Home Screen */}
      <InstallBanner />

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search meets or venues..."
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

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Meets Feed */}
      {meetsLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
            />
          ))}
        </div>
      ) : filteredMeets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
          <p className="text-sm font-bold text-slate-700">No meets found</p>
          <p className="mt-1 text-xs text-slate-500">
            Create a new Table Tennis, Tennis, or Padel meet to get started.
          </p>
          <Link
            to="/create"
            className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            Create First Meet
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMeets.map((meet) => {
            const meta = SPORT_META[meet.sport];
            const preset = getScoringPreset(meet.scoringPresetId);
            const { joined, waitlist } = splitRoster(meet);
            const isJoined = joined.some((p) => p.id === user?.uid);
            const waitlistIndex = waitlist.findIndex(
              (p) => p.id === user?.uid
            );
            const isWaitlisted = waitlistIndex !== -1;
            const isFull = joined.length >= meet.maxPlayers;
            const isCompleted = isMeetRosterLocked(meet);
            const isInvolved =
              meet.hostId === user?.uid || isJoined || isWaitlisted;
            const hasUnread = isInvolved && isMeetUnread(meet);
            const fillPct = Math.min(
              100,
              Math.round((joined.length / meet.maxPlayers) * 100)
            );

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
                      <Link
                        to={`/meets/${meet.id}?tab=chat`}
                        aria-label="Unread chat messages"
                        className="relative inline-flex h-7 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <MessageCircle className="h-3 w-3" />
                        <span>New</span>
                        <span className="h-2 w-2 rounded-full bg-rose-500" />
                      </Link>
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
                    </div>
                  </div>
                </Link>

                {/* Capacity Bar */}
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {joined.length} / {meet.maxPlayers} Joined
                    </span>
                    {waitlist.length > 0 && (
                      <span className="text-amber-700">
                        +{waitlist.length} Waitlist
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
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
                        className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100 ${
                          isJoined || isWaitlisted ? '' : 'col-span-2'
                        }`}
                      >
                        <span>View Results</span>
                        {hasUnread && (
                          <span className="h-2 w-2 rounded-full bg-rose-500" />
                        )}
                      </Link>
                      {(isJoined || isWaitlisted) && (
                        <span
                          className={`flex min-h-[44px] items-center justify-center rounded-xl border px-3 text-xs font-bold ${
                            isJoined
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isJoined ? 'Joined' : `Waitlist #${waitlistIndex + 1}`}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <Link
                        to={`/meets/${meet.id}`}
                        className="relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
                      >
                        <span>Open Lobby</span>
                        {hasUnread && (
                          <span className="h-2 w-2 rounded-full bg-rose-500" />
                        )}
                      </Link>
                      <button
                        type="button"
                        disabled={busyMeetId === meet.id}
                        onClick={() => handleToggleJoin(meet)}
                        className={`flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-bold transition disabled:opacity-60 ${
                          isJoined
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : isWaitlisted
                            ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : isFull
                            ? 'bg-amber-500 text-white hover:bg-amber-600'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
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
                    </>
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
