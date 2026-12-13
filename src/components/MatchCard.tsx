import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardEdit,
  Clock,
  Flame,
  Lock,
  Minus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  Undo2,
} from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import {
  deleteMatch,
  resetCompletedMatch,
  submitMatchScore,
} from '../lib/matchService';
import type { MatchConflictInfo } from '../lib/scheduleEngine';
import {
  SPORT_META,
  evaluateMatchScore,
  formatScoreSummary,
  getCourtDisplayLabel,
  getDefaultPresetForSport,
  getScoreWarning,
  getScoringPreset,
} from '../lib/sports';
import type { CourtBooking, Match, MatchScore, SetScore } from '../types';

interface DraftSetScore {
  a: string;
  b: string;
}

function toDraftSets(sets: SetScore[]): DraftSetScore[] {
  return sets.map((s) => ({ a: String(s.a), b: String(s.b) }));
}

function toNumericSets(drafts: DraftSetScore[]): SetScore[] {
  return drafts.map((d) => ({
    a: d.a === '' ? 0 : Math.min(99, Math.max(0, Number(d.a) || 0)),
    b: d.b === '' ? 0 : Math.min(99, Math.max(0, Number(d.b) || 0)),
  }));
}

function createInitialSets(match: Match): SetScore[] {
  if (match.score?.sets && match.score.sets.length > 0) {
    return match.score.sets.map((s) => ({ ...s }));
  }
  const preset =
    getScoringPreset(match.scoringPresetId) ??
    getScoringPreset(getDefaultPresetForSport(match.sport))!;
  const initialCount = preset.mode === 'total' ? 1 : preset.setsToWin;
  return Array.from({ length: initialCount }, () => ({ a: 0, b: 0 }));
}

export function MatchCard({
  match,
  isHost,
  isSuperAdmin = false,
  canStartAndScore,
  currentUserId,
  oopPosition,
  showRoundBadge = false,
  conflicts,
  availableCourts,
  courtBookings,
  padelTargetPoints,
  compactScoreEntry = false,
  actionBusy = false,
  nowMs,
  canMoveUp = false,
  canMoveDown = false,
  onStartOnCourt,
  onReassignCourt,
  onReturnToQueue,
  onSkip,
  onMoveUp,
  onMoveDown,
  onComplete,
}: {
  match: Match;
  isHost: boolean;
  isSuperAdmin?: boolean;
  canStartAndScore?: boolean;
  currentUserId: string;
  oopPosition?: number;
  showRoundBadge?: boolean;
  conflicts?: MatchConflictInfo;
  availableCourts?: number[];
  courtBookings?: readonly CourtBooking[];
  padelTargetPoints?: number;
  compactScoreEntry?: boolean;
  actionBusy?: boolean;
  nowMs?: number;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onStartOnCourt?: (match: Match, court: number) => Promise<void> | void;
  onReassignCourt?: (match: Match, court: number) => Promise<void> | void;
  onReturnToQueue?: (match: Match) => Promise<void> | void;
  onSkip?: (match: Match) => Promise<void> | void;
  onMoveUp?: (match: Match) => Promise<void> | void;
  onMoveDown?: (match: Match) => Promise<void> | void;
  onComplete?: (match: Match, score: MatchScore) => Promise<void>;
}) {
  const sportMeta = SPORT_META[match.sport];
  const preset =
    getScoringPreset(match.scoringPresetId) ??
    getScoringPreset(getDefaultPresetForSport(match.sport))!;
  const [draftSets, setDraftSets] = useState<DraftSetScore[]>(() =>
    toDraftSets(createInitialSets(match))
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingCompleted, setEditingCompleted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const isDirtyRef = useRef(false);
  const [scoreExpanded, setScoreExpanded] = useState<boolean>(
    !compactScoreEntry || match.status === 'in_progress'
  );

  const preferredStartCourt =
    availableCourts && availableCourts.length > 0
      ? availableCourts.includes(match.court)
        ? match.court
        : availableCourts[0]
      : match.court;
  const [selectedCourt, setSelectedCourt] = useState<number>(preferredStartCourt);

  useEffect(() => {
    isDirtyRef.current = false;
    setEditingCompleted(false);
    setConfirmDelete(false);
    setConfirmReset(false);
    setDraftSets(toDraftSets(createInitialSets(match)));
    setError(null);
  }, [match.id]);

  useEffect(() => {
    if (match.status !== 'completed') {
      setEditingCompleted(false);
      setConfirmReset(false);
    }
    if (match.status === 'completed' || !isDirtyRef.current) {
      isDirtyRef.current = false;
      setDraftSets(toDraftSets(createInitialSets(match)));
      setError(null);
    }
  }, [match.status]);

  useEffect(() => {
    if (!isDirtyRef.current && !editingCompleted) {
      setDraftSets(toDraftSets(createInitialSets(match)));
      setError(null);
    }
  }, [match.updatedAt]);

  useEffect(() => {
    setSelectedCourt(preferredStartCourt);
  }, [preferredStartCourt]);

  useEffect(() => {
    if (match.status === 'in_progress' || !compactScoreEntry) {
      setScoreExpanded(true);
    }
  }, [match.status, compactScoreEntry]);

  const numericSets = useMemo(() => toNumericSets(draftSets), [draftSets]);
  const scoreWarning = useMemo(
    () =>
      getScoreWarning(match.scoringPresetId, numericSets, {
        padelTargetPoints,
      }),
    [match.scoringPresetId, numericSets, padelTargetPoints]
  );

  const isCompleted = match.status === 'completed';
  const isInProgress = match.status === 'in_progress';
  const isScheduled = match.status === 'scheduled';
  const canOperate = canStartAndScore ?? isHost;
  const canDeleteThisMatch = isCompleted ? isSuperAdmin : isHost;
  const canResetThisMatch = isCompleted && isSuperAdmin;
  const hasConflict = Boolean(conflicts?.hasConflict);
  const busyFlag = saving || actionBusy;

  const canStartNow =
    isScheduled &&
    Boolean(onStartOnCourt) &&
    !hasConflict &&
    availableCourts !== undefined &&
    availableCourts.length > 0;

  function updateSetValue(index: number, side: 'a' | 'b', raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    const nextVal =
      cleaned === '' ? '' : String(Math.min(99, Number(cleaned)));
    isDirtyRef.current = true;
    setDraftSets((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, [side]: nextVal } : s))
    );
    setError(null);
  }

  function normalizeSetOnBlur(index: number, side: 'a' | 'b') {
    setDraftSets((prev) =>
      prev.map((s, idx) =>
        idx === index && s[side] === '' ? { ...s, [side]: '0' } : s
      )
    );
  }

  function stepSetValue(index: number, side: 'a' | 'b', delta: number) {
    isDirtyRef.current = true;
    setDraftSets((prev) =>
      prev.map((s, idx) => {
        if (idx !== index) return s;
        const curr = s[side] === '' ? 0 : Number(s[side]) || 0;
        const next = Math.min(99, Math.max(0, curr + delta));
        return { ...s, [side]: String(next) };
      })
    );
    setError(null);
  }

  function applyQuickScore(a: number, b: number) {
    isDirtyRef.current = true;
    setDraftSets([{ a: String(a), b: String(b) }]);
    setError(null);
  }

  function swapDraftSides() {
    isDirtyRef.current = true;
    setDraftSets((prev) => prev.map((s) => ({ a: s.b, b: s.a })));
    setError(null);
  }

  function addSetRow() {
    if (draftSets.length >= preset.maxSets) return;
    isDirtyRef.current = true;
    setDraftSets((prev) => [...prev, { a: '0', b: '0' }]);
  }

  function removeLastSetRow() {
    if (draftSets.length <= 1) return;
    isDirtyRef.current = true;
    setDraftSets((prev) => prev.slice(0, -1));
  }

  async function handleSaveScore() {
    const sets = toNumericSets(draftSets);
    const isAllZero = sets.every((s) => s.a === 0 && s.b === 0);
    if (canResetThisMatch && isAllZero) {
      setError(null);
      setConfirmReset(true);
      return;
    }
    const result = evaluateMatchScore(match.scoringPresetId, sets);
    if (!result.valid || !result.score) {
      setError(result.error ?? 'Invalid score.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (isCompleted) {
        await submitMatchScore(match.id, result.score, currentUserId);
        isDirtyRef.current = false;
        setEditingCompleted(false);
      } else if (onComplete) {
        await onComplete(match, result.score);
        isDirtyRef.current = false;
      } else {
        await submitMatchScore(match.id, result.score, currentUserId);
        isDirtyRef.current = false;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save score.');
    } finally {
      setSaving(false);
    }
  }

  function handleStartEditCompleted() {
    isDirtyRef.current = false;
    setDraftSets(toDraftSets(createInitialSets(match)));
    setError(null);
    setEditingCompleted(true);
  }

  function handleCancelEditCompleted() {
    isDirtyRef.current = false;
    setDraftSets(toDraftSets(createInitialSets(match)));
    setError(null);
    setEditingCompleted(false);
  }

  async function handleDeleteConfirmed() {
    if (!canDeleteThisMatch) return;
    setSaving(true);
    setError(null);
    try {
      await deleteMatch(match.id);
      setConfirmDelete(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete match.');
      setSaving(false);
    }
  }

  async function handleResetConfirmed() {
    if (!canResetThisMatch) return;
    setSaving(true);
    setError(null);
    try {
      await resetCompletedMatch(match.id);
      isDirtyRef.current = false;
      setEditingCompleted(false);
      setConfirmReset(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset match.');
    } finally {
      setSaving(false);
    }
  }

  const teamAWon = isCompleted && match.score?.winner === 'A';
  const teamBWon = isCompleted && match.score?.winner === 'B';
  const formatCourtLabel = (courtNum: number) =>
    getCourtDisplayLabel(match.sport, courtNum, courtBookings);

  const elapsedMinutes =
    isInProgress && match.startedAt
      ? Math.max(0, Math.floor(((nowMs ?? Date.now()) - match.startedAt) / 60_000))
      : null;

  const switchableCourts =
    isInProgress && availableCourts
      ? availableCourts.filter((c) => c !== match.court)
      : [];

  const conflictSummary = conflicts?.busyPlayers
    .map((bp) => `${bp.playerName} (${formatCourtLabel(bp.court)})`)
    .join(', ');

  return (
    <div
      className={`rounded-2xl border bg-white p-3.5 shadow-xs transition dark:bg-slate-900 ${
        isCompleted
          ? 'border-emerald-200 bg-emerald-50/20 dark:border-emerald-800/70 dark:bg-emerald-950/25'
          : isInProgress
          ? 'border-sky-400 bg-sky-50/25 ring-1 ring-sky-200 dark:border-sky-500 dark:bg-sky-950/30 dark:ring-sky-800/70'
          : hasConflict
          ? 'border-amber-300 bg-amber-50/20 dark:border-amber-700/80 dark:bg-amber-950/20'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {oopPosition !== undefined && isScheduled && (
            <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800">
              #{oopPosition}
            </span>
          )}
          <span
            className={`rounded-lg px-2 py-0.5 text-[11px] font-bold text-white ${
              isInProgress ? 'bg-sky-600' : 'bg-slate-900 dark:bg-slate-700'
            }`}
          >
            {formatCourtLabel(match.court)}
          </span>
          {showRoundBadge && (
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              R{match.round}
            </span>
          )}
          <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {match.format === 'singles' ? '1v1' : '2v2'}
          </span>
          {match.generationMode === 'manual' && (
            <span className="rounded-lg bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/70 dark:text-violet-300">
              Manual
            </span>
          )}
          {isCompleted ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Final
            </span>
          ) : isInProgress ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-600 dark:bg-sky-400" />
              On {sportMeta.venueUnit}
              {elapsedMinutes !== null && (
                <span className="inline-flex items-center gap-0.5 text-sky-700/80 dark:text-sky-300/80">
                  · <Clock className="h-2.5 w-2.5" />
                  {elapsedMinutes < 1 ? '<1m' : `${elapsedMinutes}m`}
                </span>
              )}
            </span>
          ) : hasConflict ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
              <AlertTriangle className="h-3 w-3" />
              Waiting
            </span>
          ) : availableCourts !== undefined ? (
            <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              Ready
            </span>
          ) : (
            <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
              Pending
            </span>
          )}
          <Link
            to={`/meets/${match.meetId}/matches/${match.id}${
              match.sport === 'tennis' &&
              (match.courtStatsSummary || isSuperAdmin)
                ? '?tab=stats'
                : ''
            }`}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${
              match.sport === 'tennis' && match.courtStatsSummary
                ? 'bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:hover:bg-amber-900'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {match.sport === 'tennis' && match.courtStatsSummary ? (
              <>
                <Flame className="h-3 w-3 text-orange-500" />
                Stats (Beta)
              </>
            ) : match.sport === 'tennis' ? (
              <>
                <BarChart3 className="h-3 w-3" />
                {isSuperAdmin ? 'Stats (Beta)' : 'Details'}
              </>
            ) : (
              'Details'
            )}
          </Link>
        </div>

        {((!isCompleted &&
          (isHost ||
            (canOperate &&
              isInProgress &&
              (Boolean(onReturnToQueue) ||
                (Boolean(onReassignCourt) && switchableCourts.length > 0))))) ||
          (isCompleted && (canResetThisMatch || canDeleteThisMatch))) && (
          <div className="flex shrink-0 items-center gap-1">
            {!isCompleted &&
              canOperate &&
              isInProgress &&
              onReassignCourt &&
              switchableCourts.length > 0 && (
                <select
                  aria-label={`Move live match to another ${sportMeta.venueUnit.toLowerCase()}`}
                  value={match.court}
                  disabled={busyFlag}
                  onChange={(e) => {
                    const nextCourt = Number(e.target.value);
                    if (nextCourt && nextCourt !== match.court) {
                      void onReassignCourt(match, nextCourt);
                    }
                  }}
                  className="h-8 rounded-lg border border-sky-200 bg-sky-50 px-1.5 text-[11px] font-bold text-sky-800 focus:outline-none disabled:opacity-40 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                >
                  <option value={match.court}>
                    Move {formatCourtLabel(match.court)}
                  </option>
                  {switchableCourts.map((c) => (
                    <option key={c} value={c}>
                      → {formatCourtLabel(c)}
                    </option>
                  ))}
                </select>
              )}
            {!isCompleted && canOperate && isInProgress && onReturnToQueue && (
              <button
                type="button"
                onClick={() => onReturnToQueue(match)}
                disabled={busyFlag}
                title="Move back to queue"
                aria-label="Return match to queue"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <Undo2 className="h-4 w-4" />
              </button>
            )}
            {canResetThisMatch && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                disabled={busyFlag}
                title="Reset match to 0–0 (Super Admin)"
                aria-label="Reset completed match to 0–0"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-amber-50 hover:text-amber-700 disabled:opacity-40 dark:text-slate-500 dark:hover:bg-amber-950/60 dark:hover:text-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            {canDeleteThisMatch && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={busyFlag}
                title={
                  isCompleted
                    ? 'Delete completed match (Super Admin)'
                    : 'Delete match'
                }
                aria-label="Delete match"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:text-slate-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Busy Player Conflict Banner */}
      {isScheduled && hasConflict && conflictSummary && (
        <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="truncate">Busy on court: {conflictSummary}</span>
        </div>
      )}

      {/* Matchup Header */}
      <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Team A
          </div>
          <div
            className={`mt-0.5 truncate text-xs font-bold sm:text-sm ${
              teamAWon ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {match.teamA.playerNames.join(' & ')}
          </div>
        </div>

        <div className="rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-400 shadow-2xs dark:bg-slate-900 dark:text-slate-500">
          VS
        </div>

        <div className="min-w-0 text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Team B
          </div>
          <div
            className={`mt-0.5 truncate text-xs font-bold sm:text-sm ${
              teamBWon ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {match.teamB.playerNames.join(' & ')}
          </div>
        </div>
      </div>

      {/* Live Queue Controls (Scheduled Matches Only) */}
      {isScheduled &&
        ((canOperate && (onStartOnCourt || compactScoreEntry)) ||
          (isHost && (onSkip || onMoveUp || onMoveDown))) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {canOperate && onStartOnCourt && (
              <div className="inline-flex items-center">
                {availableCourts && availableCourts.length > 1 && !hasConflict && (
                  <select
                    aria-label={`Select ${sportMeta.venueUnit.toLowerCase()} to start`}
                    value={selectedCourt}
                    onChange={(e) => setSelectedCourt(Number(e.target.value))}
                    disabled={busyFlag}
                    className="h-9 rounded-l-xl border border-r-0 border-sky-200 bg-sky-50 px-2 text-xs font-bold text-sky-900 focus:outline-none dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-200"
                  >
                    {availableCourts.map((c) => (
                      <option key={c} value={c}>
                        {formatCourtLabel(c)}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={!canStartNow || busyFlag}
                  onClick={() => onStartOnCourt(match, selectedCourt)}
                  className={`inline-flex h-9 items-center gap-1.5 px-3 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    availableCourts && availableCourts.length > 1 && !hasConflict
                      ? 'rounded-r-xl bg-sky-600 text-white hover:bg-sky-700'
                      : 'rounded-xl bg-sky-600 text-white hover:bg-sky-700'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {hasConflict
                    ? 'Player Busy'
                    : availableCourts && availableCourts.length === 0
                    ? 'All Full'
                    : `Start · ${formatCourtLabel(selectedCourt)}`}
                </button>
              </div>
            )}

            {isHost && onSkip && match.generationMode !== 'manual' && (
              <button
                type="button"
                disabled={busyFlag}
                onClick={() => onSkip(match)}
                title="Skip this match and auto-recalculate next Order of Play"
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-45 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Skip
              </button>
            )}

            {canOperate && compactScoreEntry && (
              <button
                type="button"
                onClick={() => setScoreExpanded((prev) => !prev)}
                className={`inline-flex h-9 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition ${
                  scoreExpanded
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <ClipboardEdit className="h-3.5 w-3.5" />
                Score
              </button>
            )}
          </div>

          {isHost && (onMoveUp || onMoveDown) && (
            <div className="flex items-center gap-1">
              {onMoveUp && (
                <button
                  type="button"
                  disabled={!canMoveUp || busyFlag}
                  onClick={() => onMoveUp(match)}
                  aria-label="Move earlier in order of play"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
              )}
              {onMoveDown && (
                <button
                  type="button"
                  disabled={!canMoveDown || busyFlag}
                  onClick={() => onMoveDown(match)}
                  aria-label="Move later in order of play"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Completed Score View */}
      {isCompleted && match.score && !editingCompleted ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-3 py-2.5 dark:border-emerald-800/70 dark:bg-slate-800/60">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <Lock className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              <span>{preset.label}</span>
            </div>
            <div className="mt-0.5 text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              {formatScoreSummary(match.score)}
              <span className="ml-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                ({match.score.teamATotal} – {match.score.teamBTotal})
              </span>
            </div>
          </div>

          {isHost && (
            <button
              type="button"
              onClick={handleStartEditCompleted}
              disabled={busyFlag}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Score
            </button>
          )}
        </div>
      ) : (
        /* Editable Score Entry */
        (editingCompleted ||
          isInProgress ||
          !compactScoreEntry ||
          scoreExpanded ||
          !canOperate) && (
          <div className="mt-3 space-y-2.5">
            {canOperate ? (
              <>
                <div className="space-y-2">
                  {draftSets.map((s, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5"
                    >
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {preset.mode === 'total'
                          ? preset.unitLabel
                          : `${preset.unitLabel} ${idx + 1}`}
                      </span>
                      <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => stepSetValue(idx, 'a', -1)}
                          aria-label={`Decrease Team A ${preset.unitLabel} ${idx + 1}`}
                          className="flex h-10 w-8 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          aria-label={`Team A ${preset.unitLabel} ${idx + 1}`}
                          value={s.a}
                          onFocus={(e) => e.target.select()}
                          onBlur={() => normalizeSetOnBlur(idx, 'a')}
                          onChange={(e) => updateSetValue(idx, 'a', e.target.value)}
                          className="h-10 min-w-0 flex-1 bg-transparent px-1 text-center text-base font-bold text-slate-900 focus:outline-none dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => stepSetValue(idx, 'a', 1)}
                          aria-label={`Increase Team A ${preset.unitLabel} ${idx + 1}`}
                          className="flex h-10 w-8 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="text-xs font-bold text-slate-400 dark:text-slate-500">:</span>
                      <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => stepSetValue(idx, 'b', -1)}
                          aria-label={`Decrease Team B ${preset.unitLabel} ${idx + 1}`}
                          className="flex h-10 w-8 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          aria-label={`Team B ${preset.unitLabel} ${idx + 1}`}
                          value={s.b}
                          onFocus={(e) => e.target.select()}
                          onBlur={() => normalizeSetOnBlur(idx, 'b')}
                          onChange={(e) => updateSetValue(idx, 'b', e.target.value)}
                          className="h-10 min-w-0 flex-1 bg-transparent px-1 text-center text-base font-bold text-slate-900 focus:outline-none dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => stepSetValue(idx, 'b', 1)}
                          aria-label={`Increase Team B ${preset.unitLabel} ${idx + 1}`}
                          className="flex h-10 w-8 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Quick-score chips for common presets */}
                {match.scoringPresetId === 'ten_club_4' && (
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        [4, 0],
                        [4, 1],
                        [4, 2],
                        [4, 3],
                        [3, 4],
                        [2, 4],
                        [1, 4],
                        [0, 4],
                      ] as const
                    ).map(([a, b]) => (
                      <button
                        key={`${a}-${b}`}
                        type="button"
                        onClick={() => applyQuickScore(a, b)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        {a}-{b}
                      </button>
                    ))}
                  </div>
                )}

                {match.scoringPresetId === 'ten_total_5' && (
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        [5, 0],
                        [4, 1],
                        [3, 2],
                        [2, 3],
                        [1, 4],
                        [0, 5],
                      ] as const
                    ).map(([a, b]) => (
                      <button
                        key={`${a}-${b}`}
                        type="button"
                        onClick={() => applyQuickScore(a, b)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        {a}-{b}
                      </button>
                    ))}
                  </div>
                )}

                {(match.scoringPresetId === 'ten_set_6' ||
                  match.scoringPresetId === 'pad_set_6') && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        [6, 0],
                        [6, 1],
                        [6, 2],
                        [6, 3],
                        [6, 4],
                        [7, 5],
                        [7, 6],
                      ] as const
                    ).map(([a, b]) => (
                      <button
                        key={`${a}-${b}`}
                        type="button"
                        onClick={() => applyQuickScore(a, b)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        {a}-{b}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={swapDraftSides}
                      title="Swap Team A and Team B scores"
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      Swap A↔B
                    </button>
                  </div>
                )}

                {match.scoringPresetId === 'pad_americano' &&
                  (() => {
                    const target = padelTargetPoints ?? 24;
                    const aVal = numericSets[0]?.a ?? 0;
                    const bVal = numericSets[0]?.b ?? 0;
                    const rem = target - aVal;
                    if (aVal > 0 && aVal <= target && bVal !== rem) {
                      return (
                        <button
                          type="button"
                          onClick={() => applyQuickScore(aVal, rem)}
                          className="rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[11px] font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300"
                        >
                          Fill Team B = {rem} (of {target} pts)
                        </button>
                      );
                    }
                    return null;
                  })()}

                {preset.mode === 'sets' && preset.maxSets > 1 && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    {draftSets.length < preset.maxSets ? (
                      <button
                        type="button"
                        onClick={addSetRow}
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add {preset.unitLabel} {draftSets.length + 1}
                      </button>
                    ) : (
                      <span />
                    )}
                    {draftSets.length > 1 && (
                      <button
                        type="button"
                        onClick={removeLastSetRow}
                        className="font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        Remove last
                      </button>
                    )}
                  </div>
                )}

                {scoreWarning && !error && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
                    {scoreWarning}
                  </p>
                )}

                {error && (
                  <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                    {error}
                  </p>
                )}

                {editingCompleted ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                      <button
                        type="button"
                        onClick={handleCancelEditCompleted}
                        disabled={busyFlag}
                        className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveScore}
                        disabled={busyFlag}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {saving ? 'Saving...' : 'Save Updated Score'}
                      </button>
                    </div>
                    {canResetThisMatch && (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        disabled={busyFlag}
                        className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset Match to 0–0
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleSaveScore}
                    disabled={busyFlag}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {saving ? 'Saving...' : 'Save / Complete Match'}
                  </button>
                )}
              </>
            ) : (
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-center text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                {isInProgress
                  ? `Match currently live on ${formatCourtLabel(match.court)} (${preset.label}) · Join this meet to enter score`
                  : `Join this meet to start matches or submit scores (${preset.label})`}
              </p>
            )}
          </div>
        )
      )}

      <ConfirmModal
        open={confirmDelete}
        title={isCompleted ? 'Delete Completed Match?' : 'Delete Match?'}
        message={
          isCompleted
            ? `Permanently delete the finalized match ${match.teamA.playerNames.join(
                ' & '
              )} vs ${match.teamB.playerNames.join(' & ')}${
                match.score ? ` (${formatScoreSummary(match.score)})` : ''
              }? This will remove it from standings and leaderboards and cannot be undone.`
            : `Remove ${match.teamA.playerNames.join(
                ' & '
              )} vs ${match.teamB.playerNames.join(' & ')} from this meet?`
        }
        confirmLabel="Delete Match"
        busy={saving}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDeleteConfirmed}
      />

      <ConfirmModal
        open={confirmReset}
        title="Reset Match to 0–0?"
        message={`Clear the finalized score${
          match.score ? ` (${formatScoreSummary(match.score)})` : ''
        } for ${match.teamA.playerNames.join(
          ' & '
        )} vs ${match.teamB.playerNames.join(
          ' & '
        )} and return it to the scheduled queue at 0–0? Standings and leaderboards will update accordingly.`}
        confirmLabel="Reset to 0–0"
        busy={saving}
        onCancel={() => setConfirmReset(false)}
        onConfirm={handleResetConfirmed}
      />
    </div>
  );
}
