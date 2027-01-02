import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, ChevronDown, ChevronRight, RefreshCw, Search, Zap } from 'lucide-react';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { LeaderboardPodium } from '../components/LeaderboardPodium';
import { LeaderboardTable } from '../components/LeaderboardTable';
import {
  MahjongLeaderboardPodium,
  MahjongLeaderboardTable,
  MahjongPlayerStatsModal,
} from '../components/mahjong/MahjongLeaderboardTable';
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
  computeMahjongLeaderboard,
  getAvailableMahjongSeasonYears,
} from '../lib/mahjong';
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
  MahjongLeaderboardRow,
  MahjongLeaderboardSortKey,
  MahjongVariant,
  MatchFormat,
  Sport,
} from '../types';

const SORT_OPTIONS: Array<{ key: LeaderboardSortKey; label: string }> = [
  { key: 'winRate', label: 'Win %' },
  { key: 'wins', label: 'Wins' },
  { key: 'diff', label: 'Diff' },
  { key: 'mp', label: 'MP' },
];

const MAHJONG_SORT_OPTIONS: Array<{
  key: MahjongLeaderboardSortKey;
  label: string;
}> = [
  { key: 'netPoints', label: 'Net Pts' },
  { key: 'handsWon', label: 'Wins' },
  { key: 'selfDraws', label: 'Zimo' },
  { key: 'bestHand', label: 'Best Hand' },
  { key: 'gamesPlayed', label: 'Games' },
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
  const [mahjongVariantFilter, setMahjongVariantFilter] = useState<
    MahjongVariant | 'all'
  >('all');
  const [mahjongSortBy, setMahjongSortBy] =
    useState<MahjongLeaderboardSortKey>('netPoints');
  const [mahjongIncludeLive, setMahjongIncludeLive] = useState(false);
  const [selectedMahjongPlayer, setSelectedMahjongPlayer] = useState<{
    row: MahjongLeaderboardRow;
    rank: number;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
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

  const availableSeasons = useMemo(() => {
    const matchYears = getAvailableSeasonYears(matches, meetDateById);
    const mjYears = getAvailableMahjongSeasonYears(meets, true);
    return Array.from(new Set([...matchYears, ...mjYears])).sort((a, b) => b - a);
  }, [matches, meetDateById, meets]);

  const isMahjong = sportFilter === 'mahjong';

  const mahjongResult = useMemo(() => {
    if (!isMahjong) {
      return { rows: [], totalSessions: 0, totalHands: 0, isZeroSumValid: true };
    }
    return computeMahjongLeaderboard(meets, {
      variantFilter: mahjongVariantFilter,
      seasonYear: selectedSeason === 'all' ? undefined : selectedSeason,
      includeLive: mahjongIncludeLive,
      sortBy: mahjongSortBy,
      guestLinks,
      guestNames,
      userNames,
    });
  }, [
    isMahjong,
    meets,
    mahjongVariantFilter,
    selectedSeason,
    mahjongIncludeLive,
    mahjongSortBy,
    guestLinks,
    guestNames,
    userNames,
  ]);

  const mahjongFilteredRows = useMemo(() => {
    const term = playerSearch.trim().toLowerCase();
    if (!term) return mahjongResult.rows;
    return mahjongResult.rows.filter((r) =>
      r.displayName.toLowerCase().includes(term)
    );
  }, [mahjongResult.rows, playerSearch]);

  const showMahjongPodium =
    isMahjong && !playerSearch.trim() && mahjongFilteredRows.length >= 3;
  const mahjongTableRows = showMahjongPodium
    ? mahjongFilteredRows.slice(3)
    : mahjongFilteredRows;
  const mahjongTableStartRank = showMahjongPodium ? 4 : 1;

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

        <div className="relative shrink-0">
          <select
            aria-label="Season filter"
            value={selectedSeason === 'all' ? 'all' : String(selectedSeason)}
            onChange={(e) =>
              setSelectedSeason(
                e.target.value === 'all' ? 'all' : Number(e.target.value)
              )
            }
            className="h-9 cursor-pointer appearance-none rounded-full border border-emerald-200 bg-emerald-50 pl-3.5 pr-8 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-100/80 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/60 dark:focus:ring-emerald-900/60"
          >
            {availableSeasons.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
            <option value="all">All-Time</option>
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-600 dark:text-emerald-400"
          />
        </div>
      </header>

      {/* Compact Controls Card */}
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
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

        {/* Format toggle (or Mahjong Variant toggle) + search icon */}
        <div className="flex items-center gap-1.5">
          {isMahjong ? (
            <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'singapore', label: 'Singapore' },
                  { id: 'hongkong', label: 'Hong Kong' },
                  { id: 'mcr', label: 'MCR' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setMahjongVariantFilter(v.id)}
                  className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
                    mahjongVariantFilter === v.id
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
              {(['singles', 'doubles'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    formatTouchedRef.current = true;
                    setFormatFilter(f);
                  }}
                  className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
                    formatFilter === f
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f === 'singles' ? 'Singles' : 'Doubles'}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            aria-label="Search player"
            aria-pressed={searchOpen}
            onClick={() => {
              if (searchOpen) setPlayerSearch('');
              setSearchOpen((prev) => !prev);
            }}
            className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border transition ${
              searchOpen
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {searchOpen && (
          <input
            type="search"
            autoFocus
            value={playerSearch}
            onChange={(e) => setPlayerSearch(e.target.value)}
            placeholder="Search player..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900 dark:focus:ring-emerald-900/60"
          />
        )}

        {/* Sort & Qualification Bar */}
        {isMahjong ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-1"
              role="group"
              aria-label="Sort Mahjong leaderboard"
            >
              {MAHJONG_SORT_OPTIONS.map((opt) => {
                const active = mahjongSortBy === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setMahjongSortBy(opt.key)}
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
              onClick={() => setMahjongIncludeLive((prev) => !prev)}
              aria-pressed={mahjongIncludeLive}
              title="Include ongoing live Mahjong meets in season totals"
              className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                mahjongIncludeLive
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {mahjongIncludeLive ? 'Incl. Live' : 'Completed Only'}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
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
        )}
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

      {/* Season Pro Stat Leaders (collapsed by default) */}
      {!loading && proLeaders.length > 0 && !playerSearch.trim() && (
        <CollapsibleSection
          title={`${seasonLabel} Pro Leaders`}
          icon={<Zap className="h-3.5 w-3.5 text-amber-500" />}
        >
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
        </CollapsibleSection>
      )}

      {/* Personal Standing Quick-Card: only when you are far down the list */}
      {!isMahjong && !loading && myStanding && myStanding.rank > 10 && !playerSearch.trim() && (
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

      <div className="px-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        {isMahjong ? (
          <>
            {mahjongFilteredRows.length}{' '}
            {mahjongFilteredRows.length === 1 ? 'player' : 'players'} ·{' '}
            {mahjongResult.totalSessions}{' '}
            {mahjongResult.totalSessions === 1 ? 'session' : 'sessions'} ·{' '}
            {mahjongResult.totalHands} hands
            {mahjongResult.totalSessions > 0 && mahjongResult.isZeroSumValid
              ? ' · Zero-sum ✓'
              : ''}
          </>
        ) : (
          <>
            {rows.length} {rows.length === 1 ? 'player' : 'players'} ·{' '}
            {completedCount} {completedCount === 1 ? 'match' : 'matches'}
          </>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {isMahjong ? (
        <>
          {showMahjongPodium && (
            <MahjongLeaderboardPodium
              topThree={mahjongFilteredRows.slice(0, 3)}
              currentUserId={profile?.uid}
              onSelectPlayer={(row, rank) =>
                setSelectedMahjongPlayer({ row, rank })
              }
            />
          )}

          {(mahjongTableRows.length > 0 || !showMahjongPodium) && (
            <MahjongLeaderboardTable
              rows={mahjongTableRows}
              startRank={mahjongTableStartRank}
              currentUserId={profile?.uid}
              onSelectPlayer={(row, rank) =>
                setSelectedMahjongPlayer({ row, rank })
              }
              emptyMessage={`No ${
                mahjongIncludeLive ? '' : 'completed '
              }${
                mahjongVariantFilter === 'all'
                  ? 'Mahjong'
                  : mahjongVariantFilter === 'hongkong'
                  ? 'Hong Kong Mahjong'
                  : mahjongVariantFilter === 'mcr'
                  ? 'Chinese Official (MCR) Mahjong'
                  : 'Singapore Mahjong'
              } sessions in ${seasonLabel} yet.`}
            />
          )}
        </>
      ) : loading ? (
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

      {selectedMahjongPlayer && (
        <MahjongPlayerStatsModal
          row={selectedMahjongPlayer.row}
          rank={selectedMahjongPlayer.rank}
          seasonLabel={seasonLabel}
          onClose={() => setSelectedMahjongPlayer(null)}
        />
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
