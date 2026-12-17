import { Crown, Flame } from 'lucide-react';
import { getPlayerInitials } from '../lib/leaderboard';
import type { LeaderboardRow } from '../types';

interface PodiumSlot {
  row: LeaderboardRow;
  rank: 1 | 2 | 3;
}

const PODIUM_STYLES: Record<
  1 | 2 | 3,
  {
    cardClass: string;
    avatarClass: string;
    badgeClass: string;
    winRateClass: string;
  }
> = {
  1: {
    cardClass:
      'h-[196px] border-amber-300/90 bg-gradient-to-b from-amber-50/90 via-white to-white shadow-sm dark:border-amber-700/70 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900',
    avatarClass:
      'h-11 w-11 bg-amber-100 text-amber-800 ring-2 ring-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:ring-amber-700',
    badgeClass:
      'bg-amber-400 text-amber-950 dark:bg-amber-500 dark:text-amber-950',
    winRateClass: 'text-amber-700 dark:text-amber-300',
  },
  2: {
    cardClass:
      'h-[176px] border-slate-200 bg-white shadow-2xs dark:border-slate-700/80 dark:bg-slate-900',
    avatarClass:
      'h-9 w-9 bg-slate-100 text-slate-700 ring-1 ring-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-600',
    badgeClass:
      'bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-slate-100',
    winRateClass: 'text-slate-900 dark:text-slate-100',
  },
  3: {
    cardClass:
      'h-[160px] border-orange-200/80 bg-white shadow-2xs dark:border-orange-900/60 dark:bg-slate-900',
    avatarClass:
      'h-9 w-9 bg-orange-50 text-orange-800 ring-1 ring-orange-200 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800',
    badgeClass:
      'bg-orange-200 text-orange-900 dark:bg-orange-800 dark:text-orange-100',
    winRateClass: 'text-slate-900 dark:text-slate-100',
  },
};

export function LeaderboardPodium({
  topThree,
  currentUserId,
  onSelectPlayer,
}: {
  topThree: LeaderboardRow[];
  currentUserId?: string;
  onSelectPlayer: (row: LeaderboardRow, rank: number) => void;
}) {
  if (topThree.length < 3) return null;

  // Classic podium order: #2 left, #1 center, #3 right
  const slots: PodiumSlot[] = [
    { row: topThree[1], rank: 2 },
    { row: topThree[0], rank: 1 },
    { row: topThree[2], rank: 3 },
  ];

  return (
    <section aria-label="Top 3 Leaders" className="grid grid-cols-3 items-end gap-2">
      {slots.map(({ row, rank }) => {
        const style = PODIUM_STYLES[rank];
        const isMe = Boolean(currentUserId && row.playerId === currentUserId);
        const hasWinStreak =
          row.currentStreak?.type === 'W' && row.currentStreak.count >= 2;
        const diffStr = row.diff > 0 ? `+${row.diff}` : String(row.diff);

        return (
          <button
            key={row.playerId}
            type="button"
            onClick={() => onSelectPlayer(row, rank)}
            className={`group relative flex flex-col items-center justify-between rounded-2xl border px-2 py-2.5 text-center transition hover:-translate-y-0.5 active:translate-y-0 ${
              style.cardClass
            } ${isMe ? 'ring-2 ring-inset ring-emerald-500/60 dark:ring-emerald-400/50' : ''}`}
          >
            <div className="flex w-full flex-col items-center">
              {rank === 1 ? (
                <Crown className="mb-1 h-4 w-4 text-amber-500 dark:text-amber-400" />
              ) : (
                <span className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  #{rank}
                </span>
              )}

              <div className="relative">
                <div
                  className={`flex items-center justify-center rounded-full text-xs font-black ${style.avatarClass}`}
                >
                  {getPlayerInitials(row.displayName)}
                </div>
                <span
                  className={`absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-black shadow-2xs ${style.badgeClass}`}
                >
                  {rank}
                </span>
              </div>

              <div className="mt-2 flex max-w-full items-center justify-center gap-1">
                <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                  {row.displayName}
                </span>
              </div>
              {isMe && (
                <span className="absolute right-1 top-1 rounded bg-emerald-100 px-1.5 py-0.2 text-[9px] font-extrabold uppercase text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                  You
                </span>
              )}
            </div>

            <div className="mt-2 w-full space-y-0.5 border-t border-slate-100 pt-1.5 dark:border-slate-800/80">
              <div className={`text-sm font-black leading-none ${style.winRateClass}`}>
                {row.winRate.toFixed(0)}%
              </div>
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                {row.wins}W-{row.losses}L ·{' '}
                <span
                  className={
                    row.diff > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.diff < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : ''
                  }
                >
                  {diffStr}
                </span>
              </div>
              {hasWinStreak && row.currentStreak && (
                <div className="inline-flex items-center gap-0.5 rounded-full bg-amber-100/90 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  <Flame className="h-2.5 w-2.5" />
                  {row.currentStreak.count}W
                </div>
              )}
            </div>
          </button>
        );
      })}
    </section>
  );
}
