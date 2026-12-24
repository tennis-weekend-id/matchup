import { useMemo, useState } from 'react';
import { CheckCircle2, Crown, Sparkles, Trophy } from 'lucide-react';
import {
  WIND_BY_ID,
  computeMahjongMultiTableMeetSummary,
  filterMahjongEventsForTable,
  formatMahjongBreakdownItemLabel,
  getEffectiveMahjongBreakdown,
  getMahjongEventTableId,
  getScoreUnitLabel,
  resolveMahjongEventSeatTimeline,
  resolveMahjongTables,
  resolveMahjongWinHandName,
  resolveMeetMahjongConfig,
} from '../../lib/mahjong';
import type { MahjongEvent, Meet } from '../../types';

export function MeetMahjongStandingsTab({
  meet,
  events,
}: {
  meet: Meet;
  events: MahjongEvent[];
}) {
  const config = useMemo(
    () => resolveMeetMahjongConfig(meet.scoringPresetId, meet.mahjongConfig),
    [meet.scoringPresetId, meet.mahjongConfig]
  );
  const unit = getScoreUnitLabel(config.variant);

  const tables = useMemo(
    () => resolveMahjongTables(meet, events),
    [meet, events]
  );
  const isMultiTable = tables.length > 1;
  const [tableFilter, setTableFilter] = useState<string>('all');

  const effectiveFilter =
    isMultiTable &&
    (tableFilter === 'all' || tables.some((t) => t.tableId === tableFilter))
      ? tableFilter
      : 'all';

  const tableLabelById = useMemo(
    () => new Map(tables.map((t) => [t.tableId, t.label])),
    [tables]
  );

  const { meetSummary, perTableSummaries } = useMemo(
    () => computeMahjongMultiTableMeetSummary(tables, events, config),
    [tables, events, config]
  );

  const summary = useMemo(() => {
    if (effectiveFilter === 'all') {
      return meetSummary ?? meet.mahjongSummary ?? null;
    }
    return perTableSummaries.get(effectiveFilter) ?? null;
  }, [effectiveFilter, meetSummary, perTableSummaries, meet.mahjongSummary]);

  const filteredEvents = useMemo(() => {
    if (effectiveFilter === 'all') return events;
    return filterMahjongEventsForTable(events, effectiveFilter, tables);
  }, [effectiveFilter, events, tables]);

  const rankedPlayers = useMemo(() => {
    if (!summary) return [];
    return [...summary.players].sort(
      (a, b) =>
        b.netPoints - a.netPoints ||
        b.handsWon - a.handsWon ||
        b.selfDraws - a.selfDraws
    );
  }, [summary]);

  const highestWinEvent = useMemo(() => {
    let best: MahjongEvent | null = null;
    for (const ev of filteredEvents) {
      if (ev.voided || ev.type !== 'win') continue;
      const sc = ev.effectiveScore ?? 0;
      const bestSc = best?.effectiveScore ?? -1;
      if (
        sc > bestSc ||
        (sc === bestSc &&
          (ev.deltas[ev.winnerSeat ?? 0] ?? 0) >
            (best?.deltas[best.winnerSeat ?? 0] ?? 0))
      ) {
        best = ev;
      }
    }
    return best;
  }, [filteredEvents]);

  const seatTimelinesByTableId = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof resolveMahjongEventSeatTimeline>
    >();
    for (const t of tables) {
      if (t.seats && t.seats.length === 4) {
        const tEvents = filterMahjongEventsForTable(events, t.tableId, tables);
        map.set(t.tableId, resolveMahjongEventSeatTimeline(t.seats, tEvents));
      }
    }
    return map;
  }, [tables, events]);

  const highestWinTableLabel = useMemo(() => {
    if (!highestWinEvent || !isMultiTable) return null;
    const tid = getMahjongEventTableId(highestWinEvent, tables);
    return tableLabelById.get(tid) ?? null;
  }, [highestWinEvent, isMultiTable, tables, tableLabelById]);

  const highestWinWinnerName = useMemo(() => {
    if (!highestWinEvent || highestWinEvent.winnerSeat === undefined) {
      return null;
    }
    const tid = getMahjongEventTableId(highestWinEvent, tables);
    const evSeats = seatTimelinesByTableId
      .get(tid)
      ?.seatsAtEventId.get(highestWinEvent.id);
    if (evSeats && evSeats[highestWinEvent.winnerSeat]) {
      return evSeats[highestWinEvent.winnerSeat].displayName;
    }
    return (
      summary?.players.find((p) => p.seatIndex === highestWinEvent.winnerSeat)
        ?.displayName ?? null
    );
  }, [highestWinEvent, tables, seatTimelinesByTableId, summary]);

  const filterBar = isMultiTable ? (
    <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setTableFilter('all')}
        className={`min-h-[34px] rounded-xl px-3 text-xs font-bold transition ${
          effectiveFilter === 'all'
            ? 'bg-emerald-600 text-white shadow-2xs'
            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
        }`}
      >
        All Tables
      </button>
      {tables.map((t) => {
        const active = effectiveFilter === t.tableId;
        const ts = perTableSummaries.get(t.tableId);
        return (
          <button
            key={t.tableId}
            type="button"
            onClick={() => setTableFilter(t.tableId)}
            className={`min-h-[34px] rounded-xl px-3 text-xs font-bold transition ${
              active
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
            {ts && ts.totalHands > 0 ? ` (${ts.totalHands})` : ''}
          </button>
        );
      })}
    </div>
  ) : null;

  if (!summary || (summary.totalHands === 0 && summary.totalInstants === 0)) {
    return (
      <div className="space-y-3.5">
        {filterBar}
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Trophy className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            No Mahjong hands recorded
            {effectiveFilter !== 'all'
              ? ` on ${tableLabelById.get(effectiveFilter) ?? 'this table'}`
              : ''}{' '}
            yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Assign seats and record wins or Kong payouts in the{' '}
            {isMultiTable ? 'Tables' : 'Table'} tab to populate standings.
          </p>
        </div>
      </div>
    );
  }

  const netSum = rankedPlayers.reduce((sum, p) => sum + p.netPoints, 0);
  const currentWind = WIND_BY_ID[summary.currentTableWind];
  const isShowingCombinedAll = isMultiTable && effectiveFilter === 'all';
  const activeTablesPlayedCount = Array.from(perTableSummaries.values()).filter(
    (ts) => ts.totalHands > 0 || ts.totalInstants > 0
  ).length;

  return (
    <div className="space-y-3.5">
      {filterBar}

      {/* Summary Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {isShowingCombinedAll
            ? `Overall Standings · ${summary.totalHands} Hands (${activeTablesPlayedCount || tables.length} Tables)`
            : `${
                isMultiTable
                  ? `${tableLabelById.get(effectiveFilter) ?? 'Table'} Standings`
                  : 'Table Standings'
              } · ${summary.totalHands} Hands (${summary.totalWins}W / ${
                summary.totalDraws
              }D)`}
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
          <CheckCircle2 className="h-3 w-3" />
          {netSum === 0 ? 'Zero-Sum Balanced' : `Offset ${netSum}`}
          {!isShowingCombinedAll
            ? ` · R${summary.currentRound} ${currentWind.zh}`
            : ''}
        </span>
      </div>

      {/* Standings Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-[2rem_minmax(0,1fr)_2.6rem_2.6rem_3.6rem] items-center gap-1 border-b border-slate-100 bg-slate-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
          <div className="text-center">#</div>
          <div>Player</div>
          <div className="text-center">Wins</div>
          <div className="text-center">Zimo</div>
          <div className="text-right">Net</div>
        </div>

        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {rankedPlayers.map((p, idx) => {
            const rank = idx + 1;
            const totalScore = config.startingScore + p.netPoints;
            const playedTableLabels = (p.tableIds ?? [])
              .map((tid) => tableLabelById.get(tid))
              .filter(Boolean) as string[];
            const playerBestBreakdown = getEffectiveMahjongBreakdown(
              p.highestHandBreakdown
            );
            const playerBestName =
              p.highestHandScore > 0
                ? resolveMahjongWinHandName({
                    primaryHandName: p.highestHandName,
                    breakdown: playerBestBreakdown,
                    effectiveScore: p.highestHandScore,
                  })
                : null;
            return (
              <li
                key={p.playerId}
                className="grid grid-cols-[2rem_minmax(0,1fr)_2.6rem_2.6rem_3.6rem] items-center gap-1 px-3 py-2.5 text-xs"
              >
                <div className="flex justify-center">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-black ${
                      rank === 1
                        ? 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                        : rank === 2
                        ? 'border-slate-300 bg-slate-200 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                        : rank === 3
                        ? 'border-orange-200 bg-orange-100 text-orange-800 dark:border-orange-700 dark:bg-orange-950/70 dark:text-orange-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400'
                    }`}
                  >
                    {rank === 1 ? <Crown className="h-3 w-3" /> : rank}
                  </span>
                </div>

                <div className="min-w-0 pr-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-bold text-slate-900 dark:text-slate-100">
                      {p.displayName}
                    </span>
                    {isShowingCombinedAll && playedTableLabels.length > 0 && (
                      <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {playedTableLabels.join(' · ')}
                      </span>
                    )}
                    {p.isSeated === false && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        Subbed out
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-slate-500 dark:text-slate-400">
                    {config.startingScore > 0 && <span>Pts {totalScore}</span>}
                    {p.handsPlayed !== undefined &&
                      (isShowingCombinedAll ||
                        p.handsPlayed < summary.totalHands) && (
                        <span>{p.handsPlayed} hands</span>
                      )}
                    <span>Deal-in {p.dealIns}</span>
                    {p.kongs > 0 && <span>Kong {p.kongs}</span>}
                    {p.highestHandScore > 0 && (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Best {p.highestHandScore} {unit}
                        {playerBestName ? ` · ${playerBestName}` : ''}
                      </span>
                    )}
                  </div>
                  {p.highestHandScore > 0 && playerBestBreakdown.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {playerBestBreakdown.map((b, bIdx) => (
                        <span
                          key={`${b.id}-${bIdx}`}
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {formatMahjongBreakdownItemLabel(b)} +{b.value}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="text-center font-bold tabular-nums text-slate-800 dark:text-slate-200">
                  {p.handsWon}
                </div>
                <div className="text-center font-semibold tabular-nums text-slate-600 dark:text-slate-400">
                  {p.selfDraws}
                </div>
                <div
                  className={`text-right font-black tabular-nums ${
                    p.netPoints > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : p.netPoints < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500'
                  }`}
                >
                  {p.netPoints > 0 ? `+${p.netPoints}` : p.netPoints}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Highest Hand Highlight */}
      {highestWinEvent && highestWinEvent.winnerSeat !== undefined && (() => {
        const highestHandName = resolveMahjongWinHandName(highestWinEvent);
        const highestBreakdown = getEffectiveMahjongBreakdown(highestWinEvent);
        return (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-800/70 dark:bg-amber-950/30">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Highest Hand
                {isShowingCombinedAll && highestWinTableLabel
                  ? ` · ${highestWinTableLabel}`
                  : ''}
              </span>
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-black text-white">
                {highestWinEvent.effectiveScore ?? 0} {unit} (+
                {highestWinEvent.deltas[highestWinEvent.winnerSeat]})
              </span>
            </div>
            <div className="mt-1.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {highestWinWinnerName ?? 'Player'} · {highestHandName}
            </div>
            {highestBreakdown.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {highestBreakdown.map((b, idx) => (
                  <span
                    key={`${b.id}-${idx}`}
                    className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200 dark:bg-slate-900 dark:text-amber-200 dark:ring-amber-800"
                  >
                    {formatMahjongBreakdownItemLabel(b)} +{b.value}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
