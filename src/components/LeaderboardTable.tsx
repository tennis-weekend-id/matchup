import { BarChart3, ChevronRight, Flame, Trophy } from 'lucide-react';
import { SportBadge } from './SportBadge';
import type { LeaderboardRow } from '../types';

export function LeaderboardTable({
  rows,
  showSportBadge = true,
  startRank = 1,
  currentUserId,
  qualifyMinMatches = 0,
  emptyMessage = 'No completed matches yet.',
  onSelectPlayer,
}: {
  rows: LeaderboardRow[];
  showSportBadge?: boolean;
  startRank?: number;
  currentUserId?: string;
  qualifyMinMatches?: number;
  emptyMessage?: string;
  onSelectPlayer?: (row: LeaderboardRow, rank: number) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
        <Trophy className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
        <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
          {emptyMessage}
        </p>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          Complete matches and save scores to populate rankings.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_1.9rem_3.1rem_2.4rem_3rem] items-center gap-1 border-b border-slate-100 bg-slate-50 px-2.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
        <div className="text-center">#</div>
        <div>Player</div>
        <div className="text-center">MP</div>
        <div className="text-center">W-L</div>
        <div className="text-center">+/-</div>
        <div className="text-right">Win%</div>
      </div>

      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row, index) => {
          const rank = startRank + index;
          const isMe = Boolean(currentUserId && row.playerId === currentUserId);
          const isProvisional =
            qualifyMinMatches > 0 && row.mp < qualifyMinMatches;
          const hasWinStreak =
            row.currentStreak?.type === 'W' && row.currentStreak.count >= 2;
          const recentForm = row.recentForm ?? [];

          const rankColor =
            rank === 1
              ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700'
              : rank === 2
              ? 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600'
              : rank === 3
              ? 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-700'
              : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700';

          return (
            <li key={row.playerId}>
              <div
                role={onSelectPlayer ? 'button' : undefined}
                tabIndex={onSelectPlayer ? 0 : undefined}
                onClick={
                  onSelectPlayer ? () => onSelectPlayer(row, rank) : undefined
                }
                onKeyDown={
                  onSelectPlayer
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectPlayer(row, rank);
                        }
                      }
                    : undefined
                }
                className={`grid grid-cols-[2rem_minmax(0,1fr)_1.9rem_3.1rem_2.4rem_3rem] items-center gap-1 px-2.5 py-2.5 text-xs ${
                  isMe
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/25'
                    : ''
                } ${
                  onSelectPlayer
                    ? 'cursor-pointer transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/60 dark:active:bg-slate-800'
                    : ''
                }`}
              >
                <div className="flex justify-center">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold ${rankColor}`}
                  >
                    {rank}
                  </span>
                </div>

                <div className="min-w-0 pr-1">
                  <div className="flex items-center gap-1">
                    <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {row.displayName}
                    </span>
                    {isMe && (
                      <span className="shrink-0 rounded bg-emerald-100 px-1 py-0.2 text-[9px] font-extrabold uppercase text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
                        You
                      </span>
                    )}
                    {onSelectPlayer && (
                      <ChevronRight className="h-3 w-3 shrink-0 text-slate-300 dark:text-slate-600" />
                    )}
                  </div>

                  {(recentForm.length > 0 ||
                    hasWinStreak ||
                    row.hasCourtStats ||
                    isProvisional ||
                    showSportBadge) && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      {showSportBadge && (
                        <SportBadge sport={row.primarySport} compact />
                      )}
                      {recentForm.length > 0 && (
                        <div
                          className="inline-flex items-center gap-0.5"
                          title={`Recent form: ${recentForm.join('')}`}
                          aria-label={`Recent form: ${recentForm.join(' ')}`}
                        >
                          {recentForm.map((outcome, i) => (
                            <span
                              key={i}
                              className={`h-1.5 w-1.5 rounded-full ${
                                outcome === 'W'
                                  ? 'bg-emerald-500 dark:bg-emerald-400'
                                  : outcome === 'D'
                                  ? 'bg-amber-400'
                                  : 'bg-rose-400 dark:bg-rose-500'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                      {hasWinStreak && row.currentStreak && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.2 text-[9px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                          <Flame className="h-2.5 w-2.5" />
                          {row.currentStreak.count}W
                        </span>
                      )}
                      {row.hasCourtStats && (
                        <span
                          title="Has CourtSight Pro Analytics"
                          className="inline-flex items-center text-amber-600 dark:text-amber-400"
                        >
                          <BarChart3 className="h-2.5 w-2.5" />
                        </span>
                      )}
                      {isProvisional && (
                        <span className="rounded bg-slate-100 px-1 py-0.2 text-[9px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          &lt;{qualifyMinMatches} MP
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-center font-medium text-slate-700 dark:text-slate-300">
                  {row.mp}
                </div>
                <div className="text-center font-semibold tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {row.wins}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">-</span>
                  <span className="text-rose-600 dark:text-rose-400">
                    {row.losses}
                  </span>
                </div>
                <div
                  className={`text-center font-semibold tabular-nums ${
                    row.diff > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.diff < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {row.diff > 0 ? `+${row.diff}` : row.diff}
                </div>
                <div className="text-right font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {row.winRate.toFixed(0)}%
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
