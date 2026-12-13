import { useEffect, useMemo } from 'react';
import { Award, BarChart3, ChevronRight, Swords, Trophy, Users, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SportBadge } from './SportBadge';
import { computePlayerDetailStats } from '../lib/leaderboard';
import { SPORT_META } from '../lib/sports';
import type {
  GuestLinkTarget,
  LeaderboardRow,
  Match,
  MatchFormat,
  Sport,
} from '../types';

export function PlayerStatsModal({
  row,
  matches,
  sportFilter,
  formatFilter,
  seasonYear,
  meetDateById,
  meetStartsAtMsById,
  meetTitleById,
  guestLinks,
  guestNames,
  userNames,
  onClose,
}: {
  row: LeaderboardRow;
  matches: Match[];
  sportFilter: Sport | 'all';
  formatFilter: MatchFormat | 'all';
  seasonYear?: number;
  meetDateById?: ReadonlyMap<string, string>;
  meetStartsAtMsById?: ReadonlyMap<string, number>;
  meetTitleById?: ReadonlyMap<string, string>;
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
  guestNames?: ReadonlyMap<string, string>;
  userNames?: ReadonlyMap<string, string>;
  onClose: () => void;
}) {
  const detail = useMemo(
    () =>
      computePlayerDetailStats(row.playerId, matches, {
        sportFilter,
        formatFilter,
        seasonYear,
        meetDateById,
        meetStartsAtMsById,
        guestLinks,
        guestNames,
        userNames,
      }),
    [
      row.playerId,
      matches,
      sportFilter,
      formatFilter,
      seasonYear,
      meetDateById,
      meetStartsAtMsById,
      guestLinks,
      guestNames,
      userNames,
    ]
  );

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4 dark:bg-black/70">
      <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-4 shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">
                {row.displayName}
              </h2>
              {row.isWalkInGuest && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  Guest
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {seasonYear ? `Season ${seasonYear}` : 'All-Time'} ·{' '}
              {sportFilter === 'all'
                ? 'All Sports'
                : SPORT_META[sportFilter].label}{' '}
              · {formatFilter === 'singles' ? 'Singles (1v1)' : formatFilter === 'doubles' ? 'Doubles (2v2)' : 'All Formats'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player stats"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-3 grid grid-cols-4 gap-2">
          <div className="rounded-2xl bg-slate-50 p-2.5 text-center dark:bg-slate-800/70">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Win %
            </div>
            <div className="mt-0.5 text-base font-black text-emerald-700 dark:text-emerald-400">
              {row.winRate.toFixed(0)}%
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5 text-center dark:bg-slate-800/70">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Record
            </div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {row.wins}W-{row.losses}L
              {row.draws > 0 ? `-${row.draws}D` : ''}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5 text-center dark:bg-slate-800/70">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Matches
            </div>
            <div className="mt-0.5 text-base font-black text-slate-900 dark:text-slate-100">
              {row.mp}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5 text-center dark:bg-slate-800/70">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              Diff
            </div>
            <div
              className={`mt-0.5 text-base font-black ${
                row.diff > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : row.diff < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500'
              }`}
            >
              {row.diff > 0 ? `+${row.diff}` : row.diff}
            </div>
          </div>
        </div>

        {/* Sport Breakdown */}
        {detail.sportBreakdown.length > 0 && (
          <section className="mt-4 space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Award className="h-3.5 w-3.5" />
              Sport Breakdown
            </h3>
            <div className="space-y-1.5">
              {detail.sportBreakdown.map((sp) => (
                <div
                  key={sp.sport}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <SportBadge sport={sp.sport} compact />
                  <div className="flex items-center gap-3 font-semibold text-slate-700 dark:text-slate-300">
                    <span>
                      {sp.wins}W-{sp.losses}L
                    </span>
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {sp.winRate.toFixed(0)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Top Doubles Partners */}
        {detail.topPartners.length > 0 && (
          <section className="mt-4 space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Users className="h-3.5 w-3.5" />
              Top Partners
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {detail.topPartners.map((partner) => (
                <div
                  key={partner.partnerId}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                    {partner.partnerName}
                  </span>
                  <span className="shrink-0 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    {partner.wins}/{partner.mp} ({partner.winRate.toFixed(0)}%)
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Top Opponents (Head-to-Head) */}
        {detail.topOpponents.length > 0 && (
          <section className="mt-4 space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Swords className="h-3.5 w-3.5" />
              Frequent Opponents (H2H)
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {detail.topOpponents.map((opp) => (
                <div
                  key={opp.opponentId}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                    {opp.opponentName}
                  </span>
                  <span className="shrink-0 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    {opp.wins}W-{opp.losses}L ({opp.winRate.toFixed(0)}%)
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent Matches */}
        <section className="mt-4 space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Trophy className="h-3.5 w-3.5" />
            Recent Matches ({detail.recentMatches.length})
          </h3>
          {detail.recentMatches.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
              No completed matches in this filter.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {detail.recentMatches.map((m) => {
                const meetTitle = meetTitleById?.get(m.meetId);
                return (
                  <li key={m.matchId}>
                    <Link
                      to={`/meets/${m.meetId}/matches/${m.matchId}${
                        m.sport === 'tennis' && m.hasCourtStats ? '?tab=stats' : ''
                      }`}
                      onClick={onClose}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                              m.outcome === 'win'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : m.outcome === 'draw'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                            }`}
                          >
                            {m.outcome === 'win'
                              ? 'W'
                              : m.outcome === 'draw'
                              ? 'D'
                              : 'L'}
                          </span>
                          <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                            {m.partnerNames.length > 0
                              ? `w/ ${m.partnerNames.join(' & ')} `
                              : ''}
                            vs {m.opponentNames.join(' & ')}
                          </span>
                          {m.sport === 'tennis' && m.hasCourtStats && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                              <BarChart3 className="h-2.5 w-2.5" />
                              Stats (Beta)
                            </span>
                          )}
                        </div>
                        {meetTitle && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                            {meetTitle}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                          {m.scoreSummary}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
