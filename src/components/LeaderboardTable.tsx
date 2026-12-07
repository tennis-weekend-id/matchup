import { ChevronRight, Trophy } from 'lucide-react';
import { SportBadge } from './SportBadge';
import type { LeaderboardRow } from '../types';

export function LeaderboardTable({
  rows,
  showSportBadge = true,
  emptyMessage = 'No completed matches yet.',
  onSelectPlayer,
}: {
  rows: LeaderboardRow[];
  showSportBadge?: boolean;
  emptyMessage?: string;
  onSelectPlayer?: (row: LeaderboardRow) => void;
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
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_2rem_2rem_2rem_2.6rem_3.4rem] items-center gap-1 border-b border-slate-100 bg-slate-50 px-2.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
        <div className="text-center">#</div>
        <div>Player</div>
        <div className="text-center">MP</div>
        <div className="text-center">W</div>
        <div className="text-center">L</div>
        <div className="text-center">+/-</div>
        <div className="text-right">Win%</div>
      </div>

      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row, index) => {
          const rank = index + 1;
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
                onClick={onSelectPlayer ? () => onSelectPlayer(row) : undefined}
                onKeyDown={
                  onSelectPlayer
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectPlayer(row);
                        }
                      }
                    : undefined
                }
                className={`grid grid-cols-[2rem_minmax(0,1fr)_2rem_2rem_2rem_2.6rem_3.4rem] items-center gap-1 px-2.5 py-2.5 text-xs ${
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
                    {row.isWalkInGuest && (
                      <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        Guest
                      </span>
                    )}
                    {onSelectPlayer && (
                      <ChevronRight className="h-3 w-3 shrink-0 text-slate-300 dark:text-slate-600" />
                    )}
                  </div>
                  {showSportBadge && (
                    <div className="mt-0.5">
                      <SportBadge sport={row.primarySport} compact />
                    </div>
                  )}
                </div>

                <div className="text-center font-medium text-slate-700 dark:text-slate-300">
                  {row.mp}
                </div>
                <div className="text-center font-semibold text-emerald-700 dark:text-emerald-400">
                  {row.wins}
                </div>
                <div className="text-center font-medium text-rose-600 dark:text-rose-400">
                  {row.losses}
                </div>
                <div
                  className={`text-center font-semibold ${
                    row.diff > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.diff < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {row.diff > 0 ? `+${row.diff}` : row.diff}
                </div>
                <div className="text-right font-bold text-slate-900 dark:text-slate-100">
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
