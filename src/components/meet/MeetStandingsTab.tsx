import { LeaderboardTable } from '../LeaderboardTable';
import type { LeaderboardRow, MatchFormat } from '../../types';

export function MeetStandingsTab({
  standings,
  effectiveStandingsFormat,
  singlesCompletedCount,
  doublesCompletedCount,
  onSelectFormat,
  onSelectPlayer,
}: {
  standings: LeaderboardRow[];
  effectiveStandingsFormat: MatchFormat;
  singlesCompletedCount: number;
  doublesCompletedCount: number;
  onSelectFormat: (format: MatchFormat) => void;
  onSelectPlayer?: (row: LeaderboardRow) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Meet Standings
        </h2>
        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
          Win % → Wins → Diff{onSelectPlayer ? ' · Tap player' : ''}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800">
        <button
          type="button"
          onClick={() => onSelectFormat('singles')}
          className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
            effectiveStandingsFormat === 'singles'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Singles (1v1) · {singlesCompletedCount}
        </button>
        <button
          type="button"
          onClick={() => onSelectFormat('doubles')}
          className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
            effectiveStandingsFormat === 'doubles'
              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Doubles (2v2) · {doublesCompletedCount}
        </button>
      </div>
      <LeaderboardTable
        rows={standings}
        showSportBadge={false}
        onSelectPlayer={onSelectPlayer}
        emptyMessage={`No completed ${
          effectiveStandingsFormat === 'singles'
            ? 'Singles (1v1)'
            : 'Doubles (2v2)'
        } matches in this meet yet.`}
      />
    </div>
  );
}
