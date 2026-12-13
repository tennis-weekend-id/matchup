import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Search } from 'lucide-react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { PlayerStatsModal } from '../components/PlayerStatsModal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import {
  computeLeaderboard,
  filterMatchesBySeason,
  getAvailableSeasonYears,
  getCurrentSeasonYear,
  getMatchFormat,
} from '../lib/leaderboard';
import { getMeetStartsAtMs } from '../lib/meetStatus';
import { SPORTS, SPORT_META } from '../lib/sports';
import type { LeaderboardRow, MatchFormat, Sport } from '../types';

export function LeaderboardPage() {
  const { profile } = useAuth();
  const { meets } = useChatReads();
  const {
    guestLinks,
    guestNames,
    userNames,
    completedMatches: matches,
    loadingCompletedMatches: loading,
    completedMatchesError: error,
    ensureCompletedMatches,
  } = useAppData();
  const [sportFilter, setSportFilter] = useState<Sport>(
    () => profile?.preferredSports?.[0] ?? SPORTS[0]
  );
  const sportTouchedRef = useRef(false);
  const [formatFilter, setFormatFilter] = useState<MatchFormat>('singles');
  const formatTouchedRef = useRef(false);

  useEffect(() => {
    const preferred = profile?.preferredSports?.[0];
    if (!sportTouchedRef.current && preferred) {
      setSportFilter(preferred);
    }
  }, [profile?.preferredSports]);
  const [scope, setScope] = useState<'overall' | 'meet'>('overall');
  const [selectedMeetId, setSelectedMeetId] = useState<string>('');
  const [playerSearch, setPlayerSearch] = useState('');
  const [selectedSeason, setSelectedSeason] = useState<number | 'all'>(() =>
    getCurrentSeasonYear()
  );
  const [selectedPlayer, setSelectedPlayer] = useState<LeaderboardRow | null>(
    null
  );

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

  const availableSeasons = useMemo(
    () => getAvailableSeasonYears(matches, meetDateById),
    [matches, meetDateById]
  );

  const seasonMeets = useMemo(() => {
    if (selectedSeason === 'all') return meets;
    return meets.filter((m) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(m.date)) {
        return Number(m.date.slice(0, 4)) === selectedSeason;
      }
      return new Date(m.startsAtMs).getFullYear() === selectedSeason;
    });
  }, [meets, selectedSeason]);

  const sportSeasonMeets = useMemo(
    () => seasonMeets.filter((m) => m.sport === sportFilter),
    [seasonMeets, sportFilter]
  );

  useEffect(() => {
    if (sportSeasonMeets.length > 0) {
      setSelectedMeetId((prev) =>
        sportSeasonMeets.some((m) => m.id === prev) ? prev : sportSeasonMeets[0].id
      );
    } else {
      setSelectedMeetId('');
    }
  }, [sportSeasonMeets]);

  const seasonMatches = useMemo(() => {
    if (selectedSeason === 'all') return matches;
    return filterMatchesBySeason(matches, selectedSeason, meetDateById);
  }, [matches, selectedSeason, meetDateById]);

  const scopedMatches = useMemo(() => {
    const bySport = seasonMatches.filter((m) => m.sport === sportFilter);
    if (scope === 'meet') {
      if (!selectedMeetId) return [];
      return bySport.filter((m) => m.meetId === selectedMeetId);
    }
    return bySport;
  }, [seasonMatches, sportFilter, scope, selectedMeetId]);

  const singlesCount = useMemo(
    () =>
      scopedMatches.filter((m) => getMatchFormat(m) === 'singles').length,
    [scopedMatches]
  );

  const doublesCount = useMemo(
    () =>
      scopedMatches.filter((m) => getMatchFormat(m) === 'doubles').length,
    [scopedMatches]
  );

  useEffect(() => {
    if (!formatTouchedRef.current && singlesCount === 0 && doublesCount > 0) {
      setFormatFilter('doubles');
    }
  }, [singlesCount, doublesCount]);

  const rows = useMemo(() => {
    const base = computeLeaderboard(scopedMatches, sportFilter, {
      formatFilter,
      guestLinks,
      guestNames,
      userNames,
    });
    const term = playerSearch.trim().toLowerCase();
    if (!term) return base;
    return base.filter((row) => row.displayName.toLowerCase().includes(term));
  }, [
    scopedMatches,
    sportFilter,
    formatFilter,
    playerSearch,
    guestLinks,
    guestNames,
    userNames,
  ]);

  const completedCount =
    formatFilter === 'singles' ? singlesCount : doublesCount;
  const seasonLabel =
    selectedSeason === 'all' ? 'All-Time' : `Season ${selectedSeason}`;

  return (
    <div className="mx-auto max-w-lg space-y-3 px-4 pb-24 pt-4">
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
            <Award className="h-4 w-4" />
          </div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
            Leaderboard
          </h1>
          <select
            aria-label="Season filter"
            value={selectedSeason === 'all' ? 'all' : String(selectedSeason)}
            onChange={(e) =>
              setSelectedSeason(
                e.target.value === 'all' ? 'all' : Number(e.target.value)
              )
            }
            className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 focus:outline-none dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
          >
            {availableSeasons.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
            <option value="all">All-Time</option>
          </select>
        </div>

        {/* Overall vs Meet Scope Toggle */}
        <div className="inline-flex shrink-0 rounded-xl bg-slate-200/70 p-0.5 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setScope('overall')}
            className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold transition ${
              scope === 'overall'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Overall
          </button>
          <button
            type="button"
            onClick={() => setScope('meet')}
            className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold transition ${
              scope === 'meet'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            By Meet
          </button>
        </div>
      </header>

      {/* Streamlined Controls Card */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {scope === 'meet' && (
          <select
            aria-label="Select Meet"
            value={selectedMeetId}
            onChange={(e) => setSelectedMeetId(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {sportSeasonMeets.length === 0 ? (
              <option value="">
                No {SPORT_META[sportFilter].label}{' '}
                {selectedSeason === 'all' ? '' : `${selectedSeason} `}meets
                available
              </option>
            ) : (
              sportSeasonMeets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.date})
                </option>
              ))
            )}
          </select>
        )}

        {/* Sport Pills */}
        <div className="flex gap-1.5 overflow-x-auto">
          {SPORTS.map((s) => {
            const meta = SPORT_META[s];
            const active = sportFilter === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  sportTouchedRef.current = true;
                  setSportFilter(s);
                }}
                className={`min-h-[34px] flex-1 shrink-0 rounded-xl border px-2.5 text-xs font-bold transition ${
                  active
                    ? meta.activePillClass
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>

        {/* Singles (1v1) vs Doubles (2v2) + Search */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              formatTouchedRef.current = true;
              setFormatFilter('singles');
            }}
            className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
              formatFilter === 'singles'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Singles (1v1) · {singlesCount}
          </button>
          <button
            type="button"
            onClick={() => {
              formatTouchedRef.current = true;
              setFormatFilter('doubles');
            }}
            className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
              formatFilter === 'doubles'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Doubles (2v2) · {doublesCount}
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="search"
            value={playerSearch}
            onChange={(e) => setPlayerSearch(e.target.value)}
            placeholder="Search player..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900 dark:focus:ring-emerald-900/60"
          />
        </div>
      </div>

      <div className="flex items-center justify-between px-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span>
          {rows.length} {rows.length === 1 ? 'player' : 'players'} ·{' '}
          {completedCount} {completedCount === 1 ? 'match' : 'matches'}
        </span>
        <span>Win % → Wins → Diff · Tap row</span>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
      ) : (
        <LeaderboardTable
          rows={rows}
          showSportBadge={false}
          onSelectPlayer={(row) => setSelectedPlayer(row)}
          emptyMessage={`No completed ${SPORT_META[sportFilter].label} ${
            formatFilter === 'singles' ? 'Singles (1v1)' : 'Doubles (2v2)'
          } matches in ${seasonLabel} yet.`}
        />
      )}

      {selectedPlayer && (
        <PlayerStatsModal
          row={selectedPlayer}
          matches={scopedMatches}
          sportFilter={sportFilter}
          formatFilter={formatFilter}
          seasonYear={selectedSeason === 'all' ? undefined : selectedSeason}
          meetDateById={meetDateById}
          meetStartsAtMsById={meetStartsAtMsById}
          meetTitleById={meetTitleById}
          guestLinks={guestLinks}
          guestNames={guestNames}
          userNames={userNames}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
    </div>
  );
}
