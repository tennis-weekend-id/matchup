import { Award, ChevronRight, Crown, Sparkles, Trophy, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { getPlayerInitials } from '../../lib/leaderboard';
import {
  formatMahjongBreakdownItemLabel,
  getEffectiveMahjongBreakdown,
  getMahjongVariantShortLabel,
} from '../../lib/mahjong';
import type { MahjongLeaderboardRow } from '../../types';

export function MahjongPlayerStatsModal({
  row,
  rank,
  seasonLabel,
  onClose,
}: {
  row: MahjongLeaderboardRow;
  rank: number;
  seasonLabel: string;
  onClose: () => void;
}) {
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose);
  const netStr = row.netPoints > 0 ? `+${row.netPoints}` : String(row.netPoints);
  const avgStr =
    row.avgNetPerGame > 0 ? `+${row.avgNetPerGame}` : String(row.avgNetPerGame);
  const variantBreakdownParts = [
    row.sgGames > 0 ? `${row.sgGames} SG` : null,
    row.hkGames > 0 ? `${row.hkGames} HK` : null,
    (row.mcrGames ?? 0) > 0 ? `${row.mcrGames} MCR` : null,
  ].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75"
      onClick={onClose}
    >
      <div
        aria-label={`${row.displayName} Mahjong stats`}
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-sm font-black text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
              {getPlayerInitials(row.displayName)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-base font-black text-slate-900 dark:text-slate-100">
                  {row.displayName}
                </h2>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  #{rank}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mahjong · {seasonLabel} · {row.gamesPlayed}{' '}
                {row.gamesPlayed === 1 ? 'session' : 'sessions'}
                {variantBreakdownParts.length > 0
                  ? ` (${variantBreakdownParts.join(' / ')})`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player stats"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Net Points
              </div>
              <div
                className={`mt-1 text-2xl font-black tabular-nums ${
                  row.netPoints > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : row.netPoints < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-800 dark:text-slate-200'
                }`}
              >
                {netStr}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Avg {avgStr} / session
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Hands Won
              </div>
              <div className="mt-1 text-2xl font-black tabular-nums text-slate-900 dark:text-slate-100">
                {row.handsWon}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {row.selfDraws} Self-Draw · {row.discardWins} Discard
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Sparkles className="h-3 w-3 text-amber-500" />
                Best Hand
              </div>
              <div className="mt-1 text-lg font-black text-amber-600 dark:text-amber-400">
                {row.bestHandScore > 0 ? `${row.bestHandScore} Pts/Fan/Tai` : '--'}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {row.bestHandName || 'No wins yet'}
              </div>
              {row.bestHandScore > 0 &&
                getEffectiveMahjongBreakdown(row.bestHandBreakdown).length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {getEffectiveMahjongBreakdown(row.bestHandBreakdown).map(
                      (b, bIdx) => (
                        <span
                          key={`${b.id}-${bIdx}`}
                          className="rounded bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
                        >
                          {formatMahjongBreakdownItemLabel(b)} +{b.value}
                        </span>
                      )
                    )}
                  </div>
                )}
            </div>

            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Award className="h-3 w-3 text-emerald-500" />
                Table Record
              </div>
              <div className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100">
                {row.firstPlaces} × #1
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {row.dealIns} deal-ins · {row.kongs} kongs
              </div>
            </div>
          </div>

          {/* Recent Sessions */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Sessions ({row.recentSessions.length})
            </h3>
            <div className="space-y-1.5">
              {row.recentSessions.map((s) => (
                <Link
                  key={s.meetId}
                  to={`/meets/${s.meetId}`}
                  onClick={onClose}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs transition hover:border-emerald-300 hover:bg-emerald-50/40 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-emerald-700"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-bold text-slate-900 dark:text-slate-100">
                        {s.meetTitle}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        {getMahjongVariantShortLabel(s.variant)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                      {s.date} · #{s.rank} · {s.handsWon}W ({s.selfDraws} Zimo)
                      {s.highestHandScore > 0
                        ? ` · Best ${s.highestHandScore}`
                        : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={`text-sm font-black tabular-nums ${
                        s.netPoints > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : s.netPoints < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {s.netPoints > 0 ? `+${s.netPoints}` : s.netPoints}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MahjongLeaderboardPodium({
  topThree,
  currentUserId,
  onSelectPlayer,
}: {
  topThree: MahjongLeaderboardRow[];
  currentUserId?: string;
  onSelectPlayer: (row: MahjongLeaderboardRow, rank: number) => void;
}) {
  if (topThree.length < 3) return null;

  const slots: Array<{ row: MahjongLeaderboardRow; rank: 1 | 2 | 3 }> = [
    { row: topThree[1], rank: 2 },
    { row: topThree[0], rank: 1 },
    { row: topThree[2], rank: 3 },
  ];

  const styles = {
    1: {
      card: 'h-[196px] border-amber-300/90 bg-gradient-to-b from-amber-50/90 via-white to-white shadow-sm dark:border-amber-700/70 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900',
      avatar:
        'h-11 w-11 bg-amber-100 text-amber-800 ring-2 ring-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:ring-amber-700',
      badge: 'bg-amber-400 text-amber-950',
    },
    2: {
      card: 'h-[176px] border-slate-200 bg-white shadow-2xs dark:border-slate-700/80 dark:bg-slate-900',
      avatar:
        'h-9 w-9 bg-slate-100 text-slate-700 ring-1 ring-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-600',
      badge: 'bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-slate-100',
    },
    3: {
      card: 'h-[160px] border-orange-200/80 bg-white shadow-2xs dark:border-orange-900/60 dark:bg-slate-900',
      avatar:
        'h-9 w-9 bg-orange-50 text-orange-800 ring-1 ring-orange-200 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800',
      badge:
        'bg-orange-200 text-orange-900 dark:bg-orange-800 dark:text-orange-100',
    },
  } as const;

  return (
    <section aria-label="Top 3 Mahjong Leaders" className="grid grid-cols-3 items-end gap-2">
      {slots.map(({ row, rank }) => {
        const st = styles[rank];
        const isMe = Boolean(currentUserId && row.playerId === currentUserId);
        const netStr =
          row.netPoints > 0 ? `+${row.netPoints}` : String(row.netPoints);
        return (
          <button
            key={row.playerId}
            type="button"
            onClick={() => onSelectPlayer(row, rank)}
            className={`group relative flex flex-col items-center justify-between rounded-2xl border px-2 py-2.5 text-center transition hover:-translate-y-0.5 ${
              st.card
            } ${isMe ? 'ring-2 ring-inset ring-emerald-500/60' : ''}`}
          >
            <div className="flex w-full flex-col items-center">
              {rank === 1 ? (
                <Crown className="mb-1 h-4 w-4 text-amber-500 dark:text-amber-400" />
              ) : (
                <span className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  #{rank}
                </span>
              )}
              <div className="relative">
                <div
                  className={`flex items-center justify-center rounded-full text-xs font-black ${st.avatar}`}
                >
                  {getPlayerInitials(row.displayName)}
                </div>
                <span
                  className={`absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-black shadow-2xs ${st.badge}`}
                >
                  {rank}
                </span>
              </div>
              <div className="mt-2 max-w-full truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                {row.displayName}
              </div>
            </div>

            <div className="mt-2 w-full space-y-0.5 border-t border-slate-100 pt-1.5 dark:border-slate-800/80">
              <div
                className={`text-sm font-black leading-none tabular-nums ${
                  row.netPoints > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : row.netPoints < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {netStr}
              </div>
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                {row.handsWon}W · {row.gamesPlayed}G
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}

export function MahjongLeaderboardTable({
  rows,
  startRank = 1,
  currentUserId,
  emptyMessage = 'No Mahjong sessions recorded yet.',
  onSelectPlayer,
}: {
  rows: MahjongLeaderboardRow[];
  startRank?: number;
  currentUserId?: string;
  emptyMessage?: string;
  onSelectPlayer?: (row: MahjongLeaderboardRow, rank: number) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
        <Trophy className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
        <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
          {emptyMessage}
        </p>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          Finish a Mahjong meet (or enable &quot;Include Live&quot;) to populate season rankings.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_2.2rem_2.6rem_2.6rem_3.6rem] items-center gap-1 border-b border-slate-100 bg-slate-50 px-2.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
        <div className="text-center">#</div>
        <div>Player</div>
        <div className="text-center">G</div>
        <div className="text-center">Wins</div>
        <div className="text-center">Best</div>
        <div className="text-right">Net</div>
      </div>

      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row, index) => {
          const rank = startRank + index;
          const isMe = Boolean(currentUserId && row.playerId === currentUserId);
          const netStr =
            row.netPoints > 0 ? `+${row.netPoints}` : String(row.netPoints);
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
                className={`grid grid-cols-[2rem_minmax(0,1fr)_2.2rem_2.6rem_2.6rem_3.6rem] items-center gap-1 px-2.5 py-2.5 text-xs ${
                  isMe ? 'bg-emerald-50/60 dark:bg-emerald-950/25' : ''
                } ${
                  onSelectPlayer
                    ? 'cursor-pointer transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/60'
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
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                    <span>{row.selfDraws} Zimo</span>
                    <span>·</span>
                    <span>{row.dealIns} Deal-in</span>
                    {row.firstPlaces > 0 && (
                      <span className="rounded bg-amber-100 px-1 text-[9px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                        {row.firstPlaces}× #1
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-center font-medium tabular-nums text-slate-700 dark:text-slate-300">
                  {row.gamesPlayed}
                </div>
                <div className="text-center font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                  {row.handsWon}
                </div>
                <div className="text-center font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {row.bestHandScore > 0 ? row.bestHandScore : '-'}
                </div>
                <div
                  className={`text-right font-black tabular-nums ${
                    row.netPoints > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.netPoints < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {netStr}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
