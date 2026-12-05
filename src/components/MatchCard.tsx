import { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import {
  deleteMatch,
  submitMatchScore,
  unlockMatchScore,
} from '../lib/matchService';
import {
  SPORT_META,
  evaluateMatchScore,
  formatScoreSummary,
  getDefaultPresetForSport,
  getScoringPreset,
} from '../lib/sports';
import type { Match, SetScore } from '../types';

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
  currentUserId,
}: {
  match: Match;
  isHost: boolean;
  currentUserId: string;
}) {
  const sportMeta = SPORT_META[match.sport];
  const preset =
    getScoringPreset(match.scoringPresetId) ??
    getScoringPreset(getDefaultPresetForSport(match.sport))!;
  const [sets, setSets] = useState<SetScore[]>(() => createInitialSets(match));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSets(createInitialSets(match));
    setError(null);
  }, [match.id, match.status, match.updatedAt]);

  const isCompleted = match.status === 'completed';

  function updateSetValue(index: number, side: 'a' | 'b', raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    const num = cleaned === '' ? 0 : Math.min(99, Number(cleaned));
    setSets((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, [side]: num } : s))
    );
    setError(null);
  }

  function addSetRow() {
    if (sets.length >= preset.maxSets) return;
    setSets((prev) => [...prev, { a: 0, b: 0 }]);
  }

  function removeLastSetRow() {
    if (sets.length <= 1) return;
    setSets((prev) => prev.slice(0, -1));
  }

  async function handleSaveScore() {
    const result = evaluateMatchScore(match.scoringPresetId, sets);
    if (!result.valid || !result.score) {
      setError(result.error ?? 'Invalid score.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await submitMatchScore(match.id, result.score, currentUserId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save score.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUnlock() {
    setSaving(true);
    setError(null);
    try {
      await unlockMatchScore(match.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlock match.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await deleteMatch(match.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete match.');
      setSaving(false);
    }
  }

  const teamAWon = isCompleted && match.score?.winner === 'A';
  const teamBWon = isCompleted && match.score?.winner === 'B';

  return (
    <div
      className={`rounded-2xl border bg-white p-3.5 shadow-xs transition ${
        isCompleted ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
            {sportMeta.venueUnit} {match.court}
          </span>
          <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {match.format === 'singles' ? '1v1 Singles' : '2v2 Doubles'}
          </span>
          {isCompleted ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              <CheckCircle2 className="h-3 w-3" />
              Final
            </span>
          ) : (
            <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
              Live / Pending
            </span>
          )}
        </div>

        {isHost && !isCompleted && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={saving}
            aria-label="Delete match"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Matchup Header */}
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl bg-slate-50 p-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Team A
          </div>
          <div
            className={`mt-0.5 truncate text-xs font-bold sm:text-sm ${
              teamAWon ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {match.teamA.playerNames.join(' & ')}
          </div>
        </div>

        <div className="rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-400 shadow-2xs">
          VS
        </div>

        <div className="min-w-0 text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Team B
          </div>
          <div
            className={`mt-0.5 truncate text-xs font-bold sm:text-sm ${
              teamBWon ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {match.teamB.playerNames.join(' & ')}
          </div>
        </div>
      </div>

      {/* Completed Score View */}
      {isCompleted && match.score ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-3 py-2.5">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Lock className="h-3 w-3 text-emerald-600" />
              <span>{preset.label}</span>
            </div>
            <div className="mt-0.5 text-sm font-extrabold tracking-tight text-slate-900">
              {formatScoreSummary(match.score)}
              <span className="ml-2 text-xs font-semibold text-slate-500">
                ({match.score.teamATotal} – {match.score.teamBTotal})
              </span>
            </div>
          </div>

          {isHost && (
            <button
              type="button"
              onClick={handleUnlock}
              disabled={saving}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <Unlock className="h-3.5 w-3.5" />
              Unlock / Edit
            </button>
          )}
        </div>
      ) : (
        /* Editable Score Entry */
        <div className="mt-3 space-y-2.5">
          {isHost ? (
            <>
              <div className="space-y-1.5">
                {sets.map((s, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2"
                  >
                    <span className="text-[11px] font-semibold text-slate-500">
                      {preset.mode === 'total'
                        ? preset.unitLabel
                        : `${preset.unitLabel} ${idx + 1}`}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`Team A ${preset.unitLabel} ${idx + 1}`}
                      value={s.a}
                      onChange={(e) => updateSetValue(idx, 'a', e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2 text-center text-base font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    />
                    <span className="text-xs font-bold text-slate-400">:</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`Team B ${preset.unitLabel} ${idx + 1}`}
                      value={s.b}
                      onChange={(e) => updateSetValue(idx, 'b', e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2 text-center text-base font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    />
                  </div>
                ))}
              </div>

              {preset.mode === 'sets' && preset.maxSets > 1 && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  {sets.length < preset.maxSets ? (
                    <button
                      type="button"
                      onClick={addSetRow}
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add {preset.unitLabel} {sets.length + 1}
                    </button>
                  ) : (
                    <span />
                  )}
                  {sets.length > 1 && (
                    <button
                      type="button"
                      onClick={removeLastSetRow}
                      className="font-semibold text-slate-500 hover:text-slate-700"
                    >
                      Remove last
                    </button>
                  )}
                </div>
              )}

              {error && (
                <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={handleSaveScore}
                disabled={saving}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save / Complete Match'}
              </button>
            </>
          ) : (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-center text-xs text-slate-500">
              Waiting for host to submit match score ({preset.label})
            </p>
          )}
        </div>
      )}
    </div>
  );
}
