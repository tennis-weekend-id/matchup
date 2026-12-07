import { useMemo, useState } from 'react';
import { Play, RefreshCw, Sparkles, UserCheck, Zap } from 'lucide-react';
import { MatchCard } from '../MatchCard';
import {
  getMatchConflicts,
  getMatchPlayerIds,
  type CourtSlotAvailability,
  type ScheduleHistory,
} from '../../lib/scheduleEngine';
import {
  SPORT_META,
  formatCompactTimeRange,
  formatHour,
  getCourtDisplayLabel,
} from '../../lib/sports';
import type { Match, MatchScore, Meet, Participant } from '../../types';

export function MeetMatchesTab({
  meet,
  joined,
  matches,
  scheduledMatches,
  inProgressMatches,
  completedMatches,
  matchesByRound,
  autoScheduledMatches,
  scheduledIndexMap,
  activeCourtsCount,
  autoAdjustOop,
  courtAvailabilities,
  availableCourts,
  scheduleHistory,
  nextReadyMatch,
  isHost,
  isSuperAdmin = false,
  canStartAndScore,
  currentUserId,
  myPlayerIds,
  oopBusy,
  nowMs,
  onOpenGenerator,
  onToggleAutoOop,
  onManualRecalculateOop,
  onStartMatch,
  onReassignCourt,
  onReturnToQueue,
  onSkipMatch,
  onMoveScheduledMatch,
  onCompleteMatch,
}: {
  meet: Meet;
  joined: Participant[];
  matches: Match[];
  scheduledMatches: Match[];
  inProgressMatches: Match[];
  completedMatches: Match[];
  matchesByRound: [number, Match[]][];
  autoScheduledMatches: Match[];
  scheduledIndexMap: Map<string, number>;
  activeCourtsCount: number;
  autoAdjustOop: boolean;
  courtAvailabilities: CourtSlotAvailability[];
  availableCourts: number[];
  scheduleHistory: ScheduleHistory;
  nextReadyMatch: Match | null;
  isHost: boolean;
  isSuperAdmin?: boolean;
  canStartAndScore: boolean;
  currentUserId: string;
  myPlayerIds?: ReadonlySet<string>;
  oopBusy: boolean;
  nowMs: number;
  onOpenGenerator: () => void;
  onToggleAutoOop: () => void;
  onManualRecalculateOop: () => void;
  onStartMatch: (match: Match, court: number) => Promise<void>;
  onReassignCourt: (match: Match, court: number) => Promise<void>;
  onReturnToQueue: (match: Match) => Promise<void>;
  onSkipMatch: (match: Match) => Promise<void>;
  onMoveScheduledMatch: (
    match: Match,
    direction: 'up' | 'down'
  ) => Promise<void>;
  onCompleteMatch: (match: Match, score: MatchScore) => Promise<void>;
}) {
  const [matchesView, setMatchesView] = useState<'oop' | 'rounds'>('oop');
  const [onlyMyMatches, setOnlyMyMatches] = useState(false);

  const effectiveMyIds = useMemo(() => {
    const ids = new Set<string>(myPlayerIds);
    if (currentUserId) ids.add(currentUserId);
    return ids;
  }, [myPlayerIds, currentUserId]);

  const isMyMatch = (m: Match) =>
    getMatchPlayerIds(m).some((id) => effectiveMyIds.has(id));

  const myMatchesCount = useMemo(
    () => matches.filter(isMyMatch).length,
    [matches, effectiveMyIds]
  );

  const visibleInProgressMatches = useMemo(
    () => (onlyMyMatches ? inProgressMatches.filter(isMyMatch) : inProgressMatches),
    [onlyMyMatches, inProgressMatches, effectiveMyIds]
  );
  const visibleScheduledMatches = useMemo(
    () => (onlyMyMatches ? scheduledMatches.filter(isMyMatch) : scheduledMatches),
    [onlyMyMatches, scheduledMatches, effectiveMyIds]
  );
  const visibleCompletedMatches = useMemo(
    () => (onlyMyMatches ? completedMatches.filter(isMyMatch) : completedMatches),
    [onlyMyMatches, completedMatches, effectiveMyIds]
  );
  const visibleMatchesByRound = useMemo(() => {
    if (!onlyMyMatches) return matchesByRound;
    return matchesByRound
      .map(([r, list]) => [r, list.filter(isMyMatch)] as [number, Match[]])
      .filter(([, list]) => list.length > 0);
  }, [onlyMyMatches, matchesByRound, effectiveMyIds]);

  const myLiveMatch = useMemo(
    () => inProgressMatches.find(isMyMatch) ?? null,
    [inProgressMatches, effectiveMyIds]
  );
  const myNextQueueIdx = useMemo(
    () => scheduledMatches.findIndex(isMyMatch),
    [scheduledMatches, effectiveMyIds]
  );
  const myNextMatch =
    myNextQueueIdx !== -1 ? scheduledMatches[myNextQueueIdx] : null;

  const compactScheduledScores = visibleScheduledMatches.length > 4;

  return (
    <div className="space-y-4">
      {isHost && (
        <button
          type="button"
          onClick={onOpenGenerator}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <Sparkles className="h-4 w-4 text-emerald-400 dark:text-white" />
          Generate / Add Matches
        </button>
      )}

      {matches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No matches generated yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isHost
              ? 'Tap "Generate / Add Matches" to create Singles or Doubles rounds.'
              : 'Waiting for the host to generate matches.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* View & Live OOP Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMatchesView('oop')}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold transition ${
                  matchesView === 'oop'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Order of Play
              </button>
              <button
                type="button"
                onClick={() => setMatchesView('rounds')}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold transition ${
                  matchesView === 'rounds'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                By Round
              </button>
            </div>

            {myMatchesCount > 0 && (
              <button
                type="button"
                aria-pressed={onlyMyMatches}
                onClick={() => setOnlyMyMatches((prev) => !prev)}
                className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                  onlyMyMatches
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <UserCheck className="h-3 w-3" />
                My Matches ({myMatchesCount})
              </button>
            )}

            {isHost && autoScheduledMatches.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={oopBusy}
                  onClick={onToggleAutoOop}
                  title="Automatically adjust next Order of Play when skipping, starting out-of-order, or completing a court with conflicts"
                  className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition disabled:opacity-50 ${
                    autoAdjustOop
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                      : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                  }`}
                >
                  <Zap className="h-3 w-3" />
                  Auto-OOP {autoAdjustOop ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  disabled={oopBusy}
                  onClick={onManualRecalculateOop}
                  title="Recalculate upcoming scheduled matches using played & ongoing history"
                  className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${oopBusy ? 'animate-spin' : ''}`}
                  />
                  Recalc
                </button>
              </div>
            )}
          </div>

          {/* Personal Live / Up Next Callout */}
          {(myLiveMatch || myNextMatch) && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs dark:border-emerald-800/70 dark:bg-emerald-950/45">
              <div className="min-w-0">
                {myLiveMatch ? (
                  <p className="font-bold text-emerald-900 dark:text-emerald-200">
                    You&apos;re live now on{' '}
                    <span className="underline decoration-emerald-400">
                      {getCourtDisplayLabel(
                        meet.sport,
                        myLiveMatch.court,
                        meet.courtBookings
                      )}
                    </span>{' '}
                    ({myLiveMatch.teamA.playerNames.join(' & ')} vs{' '}
                    {myLiveMatch.teamB.playerNames.join(' & ')})
                  </p>
                ) : (
                  myNextMatch && (
                    <p className="font-bold text-emerald-900 dark:text-emerald-200">
                      Your next match is{' '}
                      <span className="font-extrabold">
                        #{myNextQueueIdx + 1} in queue
                      </span>{' '}
                      ({getCourtDisplayLabel(
                        meet.sport,
                        myNextMatch.court,
                        meet.courtBookings
                      )}
                      )
                    </p>
                  )
                )}
              </div>
            </div>
          )}

          {matchesView === 'oop' ? (
            <div className="space-y-5">
              {/* Live Courts Strip */}
              {(activeCourtsCount > 1 || inProgressMatches.length > 0) && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Live {SPORT_META[meet.sport].venueUnitPlural} (
                      {inProgressMatches.length}/{activeCourtsCount} active)
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      {scheduleHistory.busyPlayerIds.size} on court ·{' '}
                      {Math.max(
                        0,
                        joined.length - scheduleHistory.busyPlayerIds.size
                      )}{' '}
                      free
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {courtAvailabilities.map((slot) => {
                      const courtNum = slot.court;
                      const liveMatch =
                        scheduleHistory.occupiedCourts.get(courtNum);
                      const courtLabel = getCourtDisplayLabel(
                        meet.sport,
                        courtNum,
                        meet.courtBookings
                      );
                      const booking = meet.courtBookings?.[courtNum - 1];
                      const isUpcoming = slot.state === 'upcoming';
                      const isEnded = slot.state === 'ended';
                      return (
                        <div
                          key={courtNum}
                          className={`rounded-2xl border p-2.5 transition ${
                            liveMatch
                              ? 'border-sky-200 bg-sky-50/70 dark:border-sky-800/70 dark:bg-sky-950/40'
                              : isUpcoming || isEnded
                              ? 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/70'
                              : 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/70 dark:bg-emerald-950/35'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                              {courtLabel}
                            </span>
                            {liveMatch ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                                LIVE
                              </span>
                            ) : isUpcoming && booking ? (
                              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                Opens {formatHour(booking.startHour)}
                              </span>
                            ) : isEnded && booking ? (
                              <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                Ended{' '}
                                {formatHour(
                                  (booking.startHour +
                                    booking.durationHours) %
                                    24
                                )}
                              </span>
                            ) : (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                OPEN
                              </span>
                            )}
                          </div>
                          {booking && (
                            <p className="mt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              {formatCompactTimeRange(
                                booking.startHour,
                                booking.durationHours
                              )}
                            </p>
                          )}
                          {liveMatch ? (
                            <p className="mt-1.5 truncate text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                              {liveMatch.teamA.playerNames.join(' & ')} vs{' '}
                              {liveMatch.teamB.playerNames.join(' & ')}
                            </p>
                          ) : canStartAndScore && nextReadyMatch ? (
                            <button
                              type="button"
                              disabled={oopBusy}
                              onClick={() =>
                                onStartMatch(nextReadyMatch, courtNum)
                              }
                              className={`mt-1.5 inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition disabled:opacity-50 ${
                                isUpcoming || isEnded
                                  ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
                              }`}
                            >
                              <Play className="h-3 w-3 fill-current" />
                              {isUpcoming
                                ? 'Start Early'
                                : isEnded
                                ? 'Use Overtime'
                                : 'Start Next Ready'}
                            </button>
                          ) : (
                            <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {scheduledMatches.length > 0
                                ? 'Waiting for ready players'
                                : 'No queued matches'}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* On Court Now */}
              {visibleInProgressMatches.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                      On {SPORT_META[meet.sport].venueUnit} Now (
                      {visibleInProgressMatches.length})
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      Enter score when finished
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {visibleInProgressMatches.map((m) => (
                      <MatchCard
                        key={m.id}
                        match={m}
                        isHost={isHost}
                        isSuperAdmin={isSuperAdmin}
                        canStartAndScore={canStartAndScore}
                        currentUserId={currentUserId}
                        showRoundBadge
                        availableCourts={availableCourts}
                        courtBookings={meet.courtBookings}
                        padelTargetPoints={meet.padelTargetPoints}
                        actionBusy={oopBusy}
                        nowMs={nowMs}
                        onReassignCourt={onReassignCourt}
                        onReturnToQueue={onReturnToQueue}
                        onComplete={onCompleteMatch}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Up Next: Order of Play Queue */}
              {visibleScheduledMatches.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Up Next · Order of Play ({visibleScheduledMatches.length})
                    </h2>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {
                        visibleScheduledMatches.filter(
                          (m) =>
                            !getMatchConflicts(m, scheduleHistory).hasConflict
                        ).length
                      }{' '}
                      ready
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {visibleScheduledMatches.map((m) => {
                      const idx = scheduledIndexMap.get(m.id) ?? 0;
                      return (
                      <MatchCard
                        key={m.id}
                        match={m}
                        isHost={isHost}
                        isSuperAdmin={isSuperAdmin}
                        canStartAndScore={canStartAndScore}
                        currentUserId={currentUserId}
                        oopPosition={idx + 1}
                        showRoundBadge
                        conflicts={getMatchConflicts(m, scheduleHistory)}
                        availableCourts={availableCourts}
                        courtBookings={meet.courtBookings}
                        padelTargetPoints={meet.padelTargetPoints}
                        compactScoreEntry={compactScheduledScores}
                        actionBusy={oopBusy}
                        canMoveUp={!onlyMyMatches && idx > 0}
                        canMoveDown={!onlyMyMatches && idx < scheduledMatches.length - 1}
                        onStartOnCourt={onStartMatch}
                        onSkip={onSkipMatch}
                        onMoveUp={(item) => onMoveScheduledMatch(item, 'up')}
                        onMoveDown={(item) =>
                          onMoveScheduledMatch(item, 'down')
                        }
                        onComplete={onCompleteMatch}
                      />
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Completed Matches */}
              {visibleCompletedMatches.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Completed ({visibleCompletedMatches.length})
                    </h2>
                  </div>
                  <div className="space-y-2.5">
                    {visibleCompletedMatches.map((m) => (
                      <MatchCard
                        key={m.id}
                        match={m}
                        isHost={isHost}
                        isSuperAdmin={isSuperAdmin}
                        canStartAndScore={canStartAndScore}
                        currentUserId={currentUserId}
                        showRoundBadge
                        courtBookings={meet.courtBookings}
                        padelTargetPoints={meet.padelTargetPoints}
                        actionBusy={oopBusy}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {visibleMatchesByRound.map(([roundNum, roundMatches]) => (
                <div key={roundNum} className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Round {roundNum}
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      {
                        roundMatches.filter((m) => m.status === 'completed')
                          .length
                      }{' '}
                      / {roundMatches.length} completed
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {roundMatches.map((m) => {
                      const schedIdx = scheduledIndexMap.get(m.id);
                      return (
                        <MatchCard
                          key={m.id}
                          match={m}
                          isHost={isHost}
                          isSuperAdmin={isSuperAdmin}
                          canStartAndScore={canStartAndScore}
                          currentUserId={currentUserId}
                          oopPosition={
                            schedIdx !== undefined ? schedIdx + 1 : undefined
                          }
                          conflicts={
                            m.status === 'scheduled'
                              ? getMatchConflicts(m, scheduleHistory)
                              : undefined
                          }
                          availableCourts={
                            m.status === 'scheduled' || m.status === 'in_progress'
                              ? availableCourts
                              : undefined
                          }
                          courtBookings={meet.courtBookings}
                          padelTargetPoints={meet.padelTargetPoints}
                          compactScoreEntry={compactScheduledScores}
                          actionBusy={oopBusy}
                          nowMs={nowMs}
                          canMoveUp={schedIdx !== undefined && schedIdx > 0}
                          canMoveDown={
                            schedIdx !== undefined &&
                            schedIdx < scheduledMatches.length - 1
                          }
                          onStartOnCourt={onStartMatch}
                          onReassignCourt={onReassignCourt}
                          onReturnToQueue={onReturnToQueue}
                          onSkip={onSkipMatch}
                          onMoveUp={(item) =>
                            onMoveScheduledMatch(item, 'up')
                          }
                          onMoveDown={(item) =>
                            onMoveScheduledMatch(item, 'down')
                          }
                          onComplete={onCompleteMatch}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
