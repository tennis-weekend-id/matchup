import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, ChevronRight, RefreshCw, Search, Zap } from 'lucide-react';
import { LeaderboardPodium } from '../components/LeaderboardPodium';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { PlayerStatsModal } from '../components/PlayerStatsModal';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import {
  QUALIFIED_MIN_MATCHES,
  computeLeaderboard,
  computeProStatLeaders,
  filterMatchesBySeason,
  getAvailableSeasonYears,
  getCurrentSeasonYear,
  getMatchFormat,
} from '../lib/leaderboard';
import {
  backfillMatchAnalyticsSummaries,
  matchNeedsProStatsBackfill,
} from '../lib/matchAnalyticsService';
import { getMeetStartsAtMs } from '../lib/meetStatus';
import { canImportMatchAnalytics } from '../lib/permissions';
import { SPORTS, SPORT_META, getDefaultPreferredSport } from '../lib/sports';
import type {
  LeaderboardRow,
  LeaderboardSortKey,
  MatchFormat,
  Sport,
} from '../types';

const SORT_OPTIONS: Array<{ key: LeaderboardSortKey; label: string }> = [
  { key: 'winRate', label: 'Win %' },
  { key: 'wins', label: 'Wins' },
  { key: 'diff', label: 'Diff' },
  { key: 'mp', label: 'MP' },
];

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
  const [sportFilter, setSportFilter] = useState<Sport>(() =>
    getDefaultPreferredSport(profile?.preferredSports)
  );
  const sportTouchedRef = useRef(false);
  const [formatFilter, setFormatFilter] = useState<MatchFormat>('singles');
  const formatTouchedRef = useRef(false);

  useEffect(() => {
    if (!sportTouchedRef.current) {
      setSportFilter(getDefaultPreferredSport(profile?.preferredSports));
    }
  }, [profile?.preferredSports]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [sortBy, setSortBy] = useState<LeaderboardSortKey>('winRate');
  const [qualifiedOnly, setQualifiedOnly] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number | 'all'>(() =>
    getCurrentSeasonYear()
  );
  const [selectedPlayer, setSelectedPlayer] = useState<{
    row: LeaderboardRow;
    rank: number;
    initialTab?: 'overview' | 'matches' | 'court';
  } | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillMsg, setBackfillMsg] = useState<string | null>(null);
  const canBackfill = canImportMatchAnalytics(profile?.uid);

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

  const seasonMatches = useMemo(() => {
    if (selectedSeason === 'all') return matches;
    return filterMatchesBySeason(matches, selectedSeason, meetDateById);
  }, [matches, selectedSeason, meetDateById]);

  const scopedMatches = useMemo(
    () => seasonMatches.filter((m) => m.sport === sportFilter),
    [seasonMatches, sportFilter]
  );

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

  const allRankedRows = useMemo(() => {
    return computeLeaderboard(scopedMatches, sportFilter, {
      formatFilter,
      guestLinks,
      guestNames,
      userNames,
      meetDateById,
      meetStartsAtMsById,
      sortBy,
      qualifyMinMatches: QUALIFIED_MIN_MATCHES,
    });
  }, [
    scopedMatches,
    sportFilter,
    formatFilter,
    guestLinks,
    guestNames,
    userNames,
    meetDateById,
    meetStartsAtMsById,
    sortBy,
  ]);

  const qualifiedCount = useMemo(
    () =>
      allRankedRows.filter((row) => row.mp >= QUALIFIED_MIN_MATCHES).length,
    [allRankedRows]
  );

  const baseRows = useMemo(() => {
    if (!qualifiedOnly) return allRankedRows;
    return allRankedRows.filter((row) => row.mp >= QUALIFIED_MIN_MATCHES);
  }, [allRankedRows, qualifiedOnly]);

  const rows = useMemo(() => {
    const term = playerSearch.trim().toLowerCase();
    if (!term) return baseRows;
    return baseRows.filter((row) =>
      row.displayName.toLowerCase().includes(term)
    );
  }, [baseRows, playerSearch]);

  const myStanding = useMemo(() => {
    if (!profile?.uid) return null;
    const idx = baseRows.findIndex((r) => r.playerId === profile.uid);
    if (idx === -1) return null;
    return { row: baseRows[idx], rank: idx + 1 };
  }, [baseRows, profile?.uid]);

  const singlesRankedRows = useMemo(() => {
    if (sportFilter !== 'tennis') return [];
    if (formatFilter === 'singles') return allRankedRows;
    return computeLeaderboard(scopedMatches, 'tennis', {
      formatFilter: 'singles',
      guestLinks,
      guestNames,
      userNames,
      meetDateById,
      meetStartsAtMsById,
      sortBy,
      qualifyMinMatches: QUALIFIED_MIN_MATCHES,
    });
  }, [
    sportFilter,
    formatFilter,
    allRankedRows,
    scopedMatches,
    guestLinks,
    guestNames,
    userNames,
    meetDateById,
    meetStartsAtMsById,
    sortBy,
  ]);

  const proLeaders = useMemo(() => {
    if (sportFilter !== 'tennis') return [];
    return computeProStatLeaders(seasonMatches, {
      meetDateById,
      guestLinks,
      guestNames,
      userNames,
    });
  }, [sportFilter, seasonMatches, meetDateById, guestLinks, guestNames, userNames]);

  const backfillCount = useMemo(() => {
    if (!canBackfill || sportFilter !== 'tennis') return 0;
    return matches.filter((m) => matchNeedsProStatsBackfill(m)).length;
  }, [canBackfill, sportFilter, matches]);

  async function handleRunBackfill() {
    if (!canBackfill || backfilling) return;
    setBackfilling(true);
    setBackfillMsg(null);
    try {
      const res = await backfillMatchAnalyticsSummaries(matches, (done, total) => {
        setBackfillMsg(`Syncing ${done}/${total} matches...`);
      });
      setBackfillMsg(
        `Synced ${res.updated} match${res.updated === 1 ? '' : 'es'}${
          res.skipped > 0 ? ` (${res.skipped} skipped)` : ''
        }.`
      );
    } catch (err) {
      setBackfillMsg(
        err instanceof Error ? err.message : 'Failed to sync legacy matches.'
      );
    } finally {
      setBackfilling(false);
    }
  }

  const showPodium = !playerSearch.trim() && rows.length >= 3;
  const tableRows = showPodium ? rows.slice(3) : rows;
  const tableStartRank = showPodium ? 4 : 1;

  const completedCount =
    formatFilter === 'singles' ? singlesCount : doublesCount;
  const seasonLabel =
    selectedSeason === 'all' ? 'All-Time' : `Season ${selectedSeason}`;
  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.key === sortBy)?.label ?? 'Win %';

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
        </div>

        <select
          aria-label="Season filter"
          value={selectedSeason === 'all' ? 'all' : String(selectedSeason)}
          onChange={(e) =>
            setSelectedSeason(
              e.target.value === 'all' ? 'all' : Number(e.target.value)
            )
          }
          className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 focus:outline-none dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
        >
          {availableSeasons.map((yr) => (
            <option key={yr} value={yr}>
              {yr}
            </option>
          ))}
          <option value="all">All-Time</option>
        </select>
      </header>

      {/* Streamlined Controls Card */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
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

        {/* Singles (1v1) vs Doubles (2v2) */}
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

        {/* Sort & Qualification Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div
            className="inline-flex items-center gap-1"
            role="group"
            aria-label="Sort leaderboard"
          >
            {SORT_OPTIONS.map((opt) => {
              const active = sortBy === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSortBy(opt.key)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setQualifiedOnly((prev) => !prev)}
            aria-pressed={qualifiedOnly}
            title="Show only players with at least 3 matches"
            className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
              qualifiedOnly
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {QUALIFIED_MIN_MATCHES}+ MP ({qualifiedCount})
          </button>
        </div>
      </div>

      {/* Admin Legacy Backfill Banner */}
      {canBackfill && (backfillCount > 0 || backfillMsg) && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs dark:border-amber-900/70 dark:bg-amber-950/30">
          <span className="font-semibold text-amber-900 dark:text-amber-300">
            {backfillMsg ??
              `${backfillCount} legacy CourtSight ${
                backfillCount === 1 ? 'match needs' : 'matches need'
              } individual pro stats sync.`}
          </span>
          {backfillCount > 0 && (
            <button
              type="button"
              disabled={backfilling}
              onClick={handleRunBackfill}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${backfilling ? 'animate-spin' : ''}`} />
              {backfilling ? 'Syncing...' : 'Sync Pro Stats'}
            </button>
          )}
        </div>
      )}

      {/* Season Pro Stat Leaders */}
      {!loading && proLeaders.length > 0 && !playerSearch.trim() && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              {seasonLabel} Pro Leaders
            </h2>
            <span className="text-[10px] font-semibold text-slate-400">
              Tap to view Pro Card
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {proLeaders.map((leader) => {
              const targetIdx = singlesRankedRows.findIndex(
                (r) => r.playerId === leader.playerId
              );
              const targetRow = targetIdx >= 0 ? singlesRankedRows[targetIdx] : null;
              return (
                <button
                  key={leader.category}
                  type="button"
                  disabled={!targetRow}
                  onClick={() => {
                    if (targetRow) {
                      setSelectedPlayer({
                        row: targetRow,
                        rank: targetIdx + 1,
                        initialTab: 'court',
                      });
                    }
                  }}
                  className="min-w-[132px] shrink-0 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-left transition hover:border-amber-300 hover:bg-amber-50/50 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-amber-700"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {leader.label}
                  </div>
                  <div className="mt-0.5 text-base font-black text-amber-600 dark:text-amber-400">
                    {leader.valueLabel}
                  </div>
                  <div className="mt-0.5 truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                    {leader.displayName}
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {leader.subLabel}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Personal Standing Quick-Card */}
      {!loading && myStanding && !playerSearch.trim() && (
        <button
          type="button"
          onClick={() => setSelectedPlayer(myStanding)}
          className="flex w-full items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-left transition hover:bg-emerald-50 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-black text-white">
              #{myStanding.rank}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                Your Standing · {myStanding.row.displayName}
              </div>
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {myStanding.row.winRate.toFixed(0)}% Win ·{' '}
                {myStanding.row.wins}W-{myStanding.row.losses}L ·{' '}
                {myStanding.row.diff > 0
                  ? `+${myStanding.row.diff}`
                  : myStanding.row.diff}{' '}
                Diff
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        </button>
      )}

      <div className="flex items-center justify-between px-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span>
          {rows.length} {rows.length === 1 ? 'player' : 'players'} ·{' '}
          {completedCount} {completedCount === 1 ? 'match' : 'matches'}
        </span>
        <span>Sorted by {activeSortLabel} · Tap player</span>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
      ) : (
        <>
          {showPodium && (
            <LeaderboardPodium
              topThree={rows.slice(0, 3)}
              currentUserId={profile?.uid}
              onSelectPlayer={(row, rank) => setSelectedPlayer({ row, rank })}
            />
          )}

          {(tableRows.length > 0 || !showPodium) && (
            <LeaderboardTable
              rows={tableRows}
              showSportBadge={false}
              startRank={tableStartRank}
              currentUserId={profile?.uid}
              qualifyMinMatches={QUALIFIED_MIN_MATCHES}
              onSelectPlayer={(row, rank) => setSelectedPlayer({ row, rank })}
              emptyMessage={
                qualifiedOnly && allRankedRows.length > 0
                  ? `No players with ${QUALIFIED_MIN_MATCHES}+ matches yet.`
                  : `No completed ${SPORT_META[sportFilter].label} ${
                      formatFilter === 'singles'
                        ? 'Singles (1v1)'
                        : 'Doubles (2v2)'
                    } matches in ${seasonLabel} yet.`
              }
            />
          )}
        </>
      )}

      {selectedPlayer && (
        <PlayerStatsModal
          row={selectedPlayer.row}
          rank={selectedPlayer.rank}
          initialTab={selectedPlayer.initialTab}
          currentUserId={profile?.uid}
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
