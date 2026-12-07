import { useEffect, useMemo, useState } from 'react';
import { Shuffle, Sparkles, Users, X } from 'lucide-react';
import {
  computeSingleCycleRounds,
  generateDoublesRotatingPartners,
  generateFixedPartnerSchedule,
  generateSinglesRoundRobin,
  pairPlayersIntoFixedTeams,
  type FixedTeam,
} from '../lib/matchGenerator';
import { createManualMatch, saveGeneratedMatches } from '../lib/matchService';
import {
  buildCourtScheduleContext,
  buildScheduleHistory,
  estimateSessionScheduleSummary,
  getMatchOrder,
  recalculateRemainingOop,
  resolveFixedTeams,
} from '../lib/scheduleEngine';
import {
  SPORT_META,
  clampGenerationCourts,
  formatCompactTimeRange,
  getCourtDisplayLabel,
  getEstimatedMatchMinutes,
  getMaxGenerationCourts,
  getSelectableGenerationCourts,
} from '../lib/sports';
import type {
  GenerationMode,
  Match,
  MatchFormat,
  Meet,
  Participant,
} from '../types';

export function MatchGeneratorModal({
  meet,
  joinedPlayers,
  matches,
  onClose,
}: {
  meet: Meet;
  joinedPlayers: Participant[];
  matches: Match[];
  onClose: () => void;
}) {
  const sportMeta = SPORT_META[meet.sport];
  const initialFormat: MatchFormat =
    meet.scheduleConfig?.format ??
    (joinedPlayers.length >= 4 ? 'doubles' : 'singles');
  const [format, setFormat] = useState<MatchFormat>(initialFormat);
  const [mode, setMode] = useState<GenerationMode>(() => {
    const saved = meet.scheduleConfig?.generationMode;
    if (saved === 'fixed_partner' && initialFormat === 'doubles') {
      return 'fixed_partner';
    }
    return 'round_robin';
  });
  const [courtsCount, setCourtsCount] = useState<number>(() => {
    const byPlayers = Math.max(
      1,
      Math.floor(joinedPlayers.length / (initialFormat === 'doubles' ? 4 : 2))
    );
    const maxSelectable = getSelectableGenerationCourts(meet.sport, byPlayers);
    if (meet.scheduleConfig?.courtsCount) {
      return clampGenerationCourts(
        meet.sport,
        meet.scheduleConfig.courtsCount,
        maxSelectable
      );
    }
    if (meet.courtBookings && meet.courtBookings.length > 0) {
      return clampGenerationCourts(
        meet.sport,
        meet.courtBookings.length,
        maxSelectable
      );
    }
    return clampGenerationCourts(meet.sport, byPlayers, byPlayers);
  });
  const [roundsCount, setRoundsCount] = useState<number>(
    joinedPlayers.length === 2 ? 3 : 4
  );
  const [fixedRoundsOption, setFixedRoundsOption] = useState<'full' | number>(
    'full'
  );
  const [replaceScheduled, setReplaceScheduled] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [saving, onClose]);

  const existingRoundCount = useMemo(
    () => matches.reduce((max, m) => Math.max(max, m.round), 0),
    [matches]
  );
  const lockedMatches = useMemo(
    () => matches.filter((m) => m.status !== 'scheduled'),
    [matches]
  );
  const lockedMaxRound = useMemo(
    () => lockedMatches.reduce((max, m) => Math.max(max, m.round), 0),
    [lockedMatches]
  );
  const lockedMaxOrder = useMemo(
    () => lockedMatches.reduce((max, m) => Math.max(max, getMatchOrder(m)), 0),
    [lockedMatches]
  );
  const maxOrder = useMemo(
    () => matches.reduce((max, m) => Math.max(max, getMatchOrder(m)), 0),
    [matches]
  );

  // Manual mode state
  const [manualRound, setManualRound] = useState<number>(existingRoundCount + 1);
  const [manualCourt, setManualCourt] = useState<number>(1);
  const [teamAIds, setTeamAIds] = useState<string[]>(['', '']);
  const [teamBIds, setTeamBIds] = useState<string[]>(['', '']);

  // Fixed partner teams state (hydrate from saved config/matches if valid, else random)
  const [fixedTeams, setFixedTeams] = useState<FixedTeam[]>(() => {
    const existing = resolveFixedTeams(
      joinedPlayers,
      matches,
      meet.scheduleConfig?.fixedTeamPlayerIds
    );
    if (existing.length >= 2) {
      return existing;
    }
    return pairPlayersIntoFixedTeams(joinedPlayers, { shuffle: true }).teams;
  });
  const [manualTeamP1, setManualTeamP1] = useState<string>('');
  const [manualTeamP2, setManualTeamP2] = useState<string>('');

  const minPlayersNeeded = format === 'singles' ? 2 : 4;
  const maxCourtsByPlayers = Math.max(
    1,
    Math.floor(joinedPlayers.length / minPlayersNeeded)
  );
  const maxSelectableCourts = getSelectableGenerationCourts(
    meet.sport,
    maxCourtsByPlayers
  );
  const maxManualCourt = getMaxGenerationCourts(meet.sport) ?? 16;

  const selectedCourts = clampGenerationCourts(
    meet.sport,
    courtsCount,
    maxSelectableCourts
  );
  const playableCourts = Math.min(selectedCourts, maxCourtsByPlayers);

  const seedHistory = useMemo(
    () =>
      buildScheduleHistory(
        replaceScheduled ? lockedMatches : matches,
        joinedPlayers
      ),
    [replaceScheduled, lockedMatches, matches, joinedPlayers]
  );

  const singleCycleFixedRounds = useMemo(
    () => computeSingleCycleRounds(fixedTeams.length, playableCourts),
    [fixedTeams.length, playableCourts]
  );

  const courtSchedule = useMemo(
    () => buildCourtScheduleContext(meet, playableCourts),
    [meet, playableCourts]
  );

  const sessionSummary = useMemo(
    () =>
      courtSchedule ? estimateSessionScheduleSummary(courtSchedule) : null,
    [courtSchedule]
  );

  const estimatedMatchMinutes = getEstimatedMatchMinutes(
    meet.scoringPresetId,
    meet.padelTargetPoints
  );

  const roundOptions = useMemo(() => {
    const base = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12];
    if (
      sessionSummary?.staggered &&
      sessionSummary.totalRounds >= 1 &&
      !base.includes(sessionSummary.totalRounds)
    ) {
      return [...base, sessionSummary.totalRounds].sort((a, b) => a - b);
    }
    return base;
  }, [sessionSummary]);

  const previewResult = useMemo(() => {
    if (joinedPlayers.length < minPlayersNeeded) return null;
    try {
      if (sessionSummary?.staggered && courtSchedule) {
        if (mode === 'fixed_partner' && format === 'doubles' && fixedTeams.length < 2) {
          return null;
        }
        const targetRounds =
          mode === 'fixed_partner'
            ? fixedRoundsOption === 'full'
              ? singleCycleFixedRounds
              : fixedRoundsOption
            : roundsCount;
        const drafts = recalculateRemainingOop({
          players: joinedPlayers,
          allMatches: replaceScheduled ? lockedMatches : matches,
          courtsCount: playableCourts,
          format,
          generationMode: mode === 'fixed_partner' ? 'fixed_partner' : 'round_robin',
          targetScheduledCount: Number.POSITIVE_INFINITY,
          maxRounds: Math.max(1, targetRounds),
          courtSchedule,
          fixedTeamPlayerIds:
            mode === 'fixed_partner'
              ? fixedTeams.map(
                  (t) => [t.players[0].id, t.players[1].id] as [string, string]
                )
              : undefined,
          includeScheduledInHistory: !replaceScheduled,
        });
        return {
          matches: drafts.map((m) => ({
            ...m,
            round: Math.max(1, m.round - lockedMaxRound),
          })),
          sitOutsByRound: {},
        };
      }

      if (mode === 'round_robin') {
        if (format === 'singles') {
          return generateSinglesRoundRobin(joinedPlayers, playableCourts, {
            maxRounds: roundsCount,
            history: seedHistory,
          });
        }
        return generateDoublesRotatingPartners(
          joinedPlayers,
          playableCourts,
          roundsCount,
          { history: seedHistory }
        );
      }
      if (mode === 'fixed_partner' && format === 'doubles') {
        if (fixedTeams.length < 2) return null;
        return generateFixedPartnerSchedule(fixedTeams, playableCourts, {
          maxRounds:
            fixedRoundsOption === 'full' ? undefined : fixedRoundsOption,
          history: seedHistory,
        });
      }
    } catch {
      return null;
    }
    return null;
  }, [
    joinedPlayers,
    minPlayersNeeded,
    mode,
    format,
    playableCourts,
    roundsCount,
    fixedTeams,
    fixedRoundsOption,
    singleCycleFixedRounds,
    seedHistory,
    sessionSummary,
    courtSchedule,
    replaceScheduled,
    lockedMatches,
    matches,
    lockedMaxRound,
  ]);

  const assignedInFixedTeams = useMemo(
    () => new Set(fixedTeams.flatMap((t) => t.players.map((p) => p.id))),
    [fixedTeams]
  );

  const unassignedPlayers = useMemo(
    () => joinedPlayers.filter((p) => !assignedInFixedTeams.has(p.id)),
    [joinedPlayers, assignedInFixedTeams]
  );

  function handleFormatChange(nextFormat: MatchFormat) {
    setFormat(nextFormat);
    setError(null);
    if (nextFormat === 'singles' && mode === 'fixed_partner') {
      setMode('round_robin');
    }
    const maxByPlayers = Math.max(
      1,
      Math.floor(joinedPlayers.length / (nextFormat === 'singles' ? 2 : 4))
    );
    const maxSelectable = getSelectableGenerationCourts(meet.sport, maxByPlayers);
    const preferred =
      meet.courtBookings && meet.courtBookings.length > 0
        ? meet.courtBookings.length
        : maxByPlayers;
    setCourtsCount(clampGenerationCourts(meet.sport, preferred, maxSelectable));
  }

  function handleRandomizeFixedTeams() {
    const { teams } = pairPlayersIntoFixedTeams(joinedPlayers, {
      shuffle: true,
    });
    setFixedTeams(teams);
    setManualTeamP1('');
    setManualTeamP2('');
    setError(null);
  }

  function handleAddFixedTeam() {
    if (!manualTeamP1 || !manualTeamP2 || manualTeamP1 === manualTeamP2) {
      setError('Select two distinct unassigned players for a fixed team.');
      return;
    }
    const p1 = joinedPlayers.find((p) => p.id === manualTeamP1);
    const p2 = joinedPlayers.find((p) => p.id === manualTeamP2);
    if (!p1 || !p2) return;

    setFixedTeams((prev) => [
      ...prev,
      {
        id: [p1.id, p2.id].sort().join('__'),
        players: [p1, p2],
        slot: {
          playerIds: [p1.id, p2.id],
          playerNames: [p1.displayName, p2.displayName],
        },
      },
    ]);
    setManualTeamP1('');
    setManualTeamP2('');
    setError(null);
  }

  function removeFixedTeam(id: string) {
    setFixedTeams((prev) => prev.filter((t) => t.id !== id));
  }

  async function handleGenerateAutomated() {
    if (!previewResult || previewResult.matches.length === 0) {
      setError('Not enough players or teams to generate matches.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const roundOffset = replaceScheduled ? lockedMaxRound : existingRoundCount;
      const orderOffset = replaceScheduled ? lockedMaxOrder : maxOrder;
      const drafts = previewResult.matches.map((m, idx) => ({
        ...m,
        round: m.round + roundOffset,
        order: orderOffset + idx + 1,
      }));
      await saveGeneratedMatches(meet, drafts, {
        replaceScheduled,
        orderOffset,
        scheduleConfig: {
          courtsCount: selectedCourts,
          format,
          generationMode: mode,
          autoAdjustOop: meet.scheduleConfig?.autoAdjustOop ?? true,
          fixedTeamPlayerIds:
            mode === 'fixed_partner'
              ? fixedTeams.map(
                  (t) => [t.players[0].id, t.players[1].id] as [string, string]
                )
              : undefined,
        },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save matches.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateManual() {
    const requiredPerSide = format === 'singles' ? 1 : 2;
    const selectedA = teamAIds.slice(0, requiredPerSide).filter(Boolean);
    const selectedB = teamBIds.slice(0, requiredPerSide).filter(Boolean);

    if (
      selectedA.length !== requiredPerSide ||
      selectedB.length !== requiredPerSide
    ) {
      setError(`Select ${requiredPerSide} player(s) for both Team A and Team B.`);
      return;
    }

    const allSelected = [...selectedA, ...selectedB];
    if (new Set(allSelected).size !== allSelected.length) {
      setError('A player cannot appear twice in the same match.');
      return;
    }

    const getNames = (ids: string[]) =>
      ids.map(
        (id) => joinedPlayers.find((p) => p.id === id)?.displayName ?? 'Player'
      );

    setSaving(true);
    setError(null);
    try {
      await createManualMatch(meet, {
        round: Math.max(1, manualRound),
        court: Math.max(1, Math.min(maxManualCourt, manualCourt)),
        order: maxOrder + 1,
        format,
        generationMode: 'manual',
        teamA: { playerIds: selectedA, playerNames: getNames(selectedA) },
        teamB: { playerIds: selectedB, playerNames: getNames(selectedB) },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create match.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Match Generator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {joinedPlayers.length} joined players ready in lobby
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close match generator"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Format Toggle */}
        <div className="mt-4">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            1. Format
          </label>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleFormatChange('singles')}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-bold transition ${
                format === 'singles'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Singles (1v1)
            </button>
            <button
              type="button"
              onClick={() => handleFormatChange('doubles')}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-bold transition ${
                format === 'doubles'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Doubles (2v2)
            </button>
          </div>
        </div>

        {/* Generation Mode */}
        <div className="mt-4">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            2. Generation Mode
          </label>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('round_robin');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                mode === 'round_robin'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Round Robin
            </button>
            <button
              type="button"
              disabled={format === 'singles'}
              onClick={() => {
                setMode('fixed_partner');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition disabled:opacity-40 ${
                mode === 'fixed_partner'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Fixed Partner
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                mode === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Manual
            </button>
          </div>
        </div>

        {joinedPlayers.length < minPlayersNeeded ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
            Need at least <strong>{minPlayersNeeded}</strong> joined players for{' '}
            {format === 'singles' ? 'Singles (1v1)' : 'Doubles (2v2)'}. Currently{' '}
            {joinedPlayers.length} joined.
          </div>
        ) : mode === 'manual' ? (
          /* Manual Match Creation */
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Round
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={manualRound}
                  onChange={(e) => setManualRound(Math.max(1, Number(e.target.value)))}
                  className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {sportMeta.venueUnit}
                </label>
                {meet.courtBookings && meet.courtBookings.length > 0 ? (
                  <select
                    value={manualCourt}
                    onChange={(e) => setManualCourt(Number(e.target.value))}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {Array.from(
                      {
                        length: Math.max(
                          maxManualCourt,
                          meet.courtBookings.length
                        ),
                      },
                      (_, i) => i + 1
                    ).map((c) => {
                      const booking = meet.courtBookings?.[c - 1];
                      const label = getCourtDisplayLabel(
                        meet.sport,
                        c,
                        meet.courtBookings
                      );
                      return (
                        <option key={c} value={c}>
                          {booking
                            ? `${label} (${formatCompactTimeRange(
                                booking.startHour,
                                booking.durationHours
                              )})`
                            : label}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    type="number"
                    min={1}
                    max={maxManualCourt}
                    value={manualCourt}
                    onChange={(e) =>
                      setManualCourt(
                        Math.max(
                          1,
                          Math.min(maxManualCourt, Number(e.target.value) || 1)
                        )
                      )
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Team A</div>
              {Array.from({ length: format === 'singles' ? 1 : 2 }).map((_, idx) => (
                <select
                  key={`a-${idx}`}
                  value={teamAIds[idx] ?? ''}
                  onChange={(e) =>
                    setTeamAIds((prev) => {
                      const next = [...prev];
                      next[idx] = e.target.value;
                      return next;
                    })
                  }
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Select Player {idx + 1}</option>
                  {joinedPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              ))}
            </div>

            <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Team B</div>
              {Array.from({ length: format === 'singles' ? 1 : 2 }).map((_, idx) => (
                <select
                  key={`b-${idx}`}
                  value={teamBIds[idx] ?? ''}
                  onChange={(e) =>
                    setTeamBIds((prev) => {
                      const next = [...prev];
                      next[idx] = e.target.value;
                      return next;
                    })
                  }
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Select Player {idx + 1}</option>
                  {joinedPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              ))}
            </div>

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleCreateManual}
              disabled={saving}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving ? 'Adding Match...' : 'Add Manual Match'}
            </button>
          </div>
        ) : (
          /* Automated Modes: Round Robin & Fixed Partner */
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Active {sportMeta.venueUnitPlural}
                </label>
                <select
                  value={selectedCourts}
                  onChange={(e) => setCourtsCount(Number(e.target.value))}
                  className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {Array.from(
                    { length: maxSelectableCourts },
                    (_, i) => i + 1
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c} {c === 1 ? sportMeta.venueUnit : sportMeta.venueUnitPlural}
                    </option>
                  ))}
                </select>
              </div>

              {mode === 'round_robin' ? (
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Rounds
                  </label>
                  <select
                    value={roundsCount}
                    onChange={(e) => setRoundsCount(Number(e.target.value))}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {roundOptions.map((r) => (
                      <option key={r} value={r}>
                        {r} {r === 1 ? 'Round' : 'Rounds'}
                        {sessionSummary?.staggered &&
                        r === sessionSummary.totalRounds
                          ? ' (Booked Span)'
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Rounds
                  </label>
                  <select
                    value={String(fixedRoundsOption)}
                    onChange={(e) =>
                      setFixedRoundsOption(
                        e.target.value === 'full'
                          ? 'full'
                          : Number(e.target.value)
                      )
                    }
                    className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="full">
                      Full Cycle ({singleCycleFixedRounds || 1} rd)
                    </option>
                    {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((r) => (
                      <option key={r} value={String(r)}>
                        {r} {r === 1 ? 'Round' : 'Rounds'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {meet.courtBookings && meet.courtBookings.length > 0 && (
              <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
                <p>
                  Using booked {sportMeta.venueUnitPlural.toLowerCase()}:{' '}
                  <strong>
                    {Array.from({ length: selectedCourts }, (_, i) =>
                      getCourtDisplayLabel(
                        meet.sport,
                        i + 1,
                        meet.courtBookings
                      )
                    ).join(', ')}
                  </strong>
                </p>
                {sessionSummary?.staggered && (
                  <p className="text-emerald-700 dark:text-emerald-400">
                    Time-aware OOP (~{estimatedMatchMinutes} min/match): first{' '}
                    <strong>{sessionSummary.preFullCourtsRounds}</strong>{' '}
                    {sessionSummary.preFullCourtsRounds === 1
                      ? 'round'
                      : 'rounds'}{' '}
                    on early {sportMeta.venueUnit.toLowerCase()}s before all{' '}
                    {playableCourts}{' '}
                    {sportMeta.venueUnitPlural.toLowerCase()} open.
                  </p>
                )}
              </div>
            )}

            {selectedCourts > playableCourts && (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                Up to <strong>{playableCourts}</strong> simultaneous{' '}
                {playableCourts === 1 ? 'match' : 'matches'} with{' '}
                {joinedPlayers.length} joined players;{' '}
                <strong>
                  {selectedCourts}{' '}
                  {sportMeta.venueUnitPlural.toLowerCase()}
                </strong>{' '}
                will stay available in Live {sportMeta.venueUnitPlural}.
              </p>
            )}

            {mode === 'fixed_partner' && (
              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Fixed Teams ({fixedTeams.length})
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRandomizeFixedTeams}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-700"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      Randomize
                    </button>
                    {fixedTeams.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFixedTeams([])}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {fixedTeams.length > 0 && (
                  <ul className="space-y-1.5">
                    {fixedTeams.map((t, idx) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700"
                      >
                        <span>
                          Team {idx + 1}: {t.players[0].displayName} &amp;{' '}
                          {t.players[1].displayName}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFixedTeam(t.id)}
                          className="text-slate-400 hover:text-rose-600 dark:text-slate-500 dark:hover:text-rose-400"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {unassignedPlayers.length >= 2 && (
                  <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Manually Pair Unassigned Players ({unassignedPlayers.length})
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={manualTeamP1}
                        onChange={(e) => setManualTeamP1(e.target.value)}
                        className="h-10 rounded-xl border border-slate-300 bg-white px-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="">Player 1</option>
                        {unassignedPlayers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.displayName}
                          </option>
                        ))}
                      </select>
                      <select
                        value={manualTeamP2}
                        onChange={(e) => setManualTeamP2(e.target.value)}
                        className="h-10 rounded-xl border border-slate-300 bg-white px-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="">Player 2</option>
                        {unassignedPlayers
                          .filter((p) => p.id !== manualTeamP1)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.displayName}
                            </option>
                          ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddFixedTeam}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      + Add Fixed Team
                    </button>
                  </div>
                )}

                {unassignedPlayers.length === 1 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Odd player count: <strong>{unassignedPlayers[0].displayName}</strong>{' '}
                    is unassigned.
                  </p>
                )}
              </div>
            )}

            {existingRoundCount > 0 && (
              <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={replaceScheduled}
                  onChange={(e) => setReplaceScheduled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600"
                />
                Replace unplayed scheduled matches (keeps ongoing &amp; completed)
              </label>
            )}

            {previewResult && previewResult.matches.length > 0 && (
              <div className="space-y-1 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                <div className="font-bold">
                  Preview: {previewResult.matches.length} matches across{' '}
                  {Math.max(...previewResult.matches.map((m) => m.round))}{' '}
                  {Math.max(...previewResult.matches.map((m) => m.round)) === 1
                    ? 'round'
                    : 'rounds'}
                </div>
                <p className="text-emerald-700 dark:text-emerald-300">
                  {format === 'doubles' && mode === 'round_robin'
                    ? 'Rotating partners & opponents with balanced sit-out rotation and live OOP support.'
                    : previewResult.cyclesCompleted &&
                      previewResult.cyclesCompleted > 1
                    ? `Multi-cycle round robin: pairings repeat across ${previewResult.cyclesCompleted} cycles so all requested rounds are filled.`
                    : 'All-play-all round robin with balanced sit-outs.'}
                </p>
                {seedHistory.committedMatchCount > 0 && (
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    Remembers {seedHistory.committedMatchCount} played/ongoing{' '}
                    {seedHistory.committedMatchCount === 1 ? 'match' : 'matches'}{' '}
                    to avoid repeating combinations.
                  </p>
                )}
              </div>
            )}

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleGenerateAutomated}
              disabled={saving || !previewResult || previewResult.matches.length === 0}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {saving ? 'Generating...' : 'Generate Matches'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
