import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Flame,
  FlaskConical,
  RefreshCw,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { CourtHeatmapView } from '../components/CourtHeatmapView';
import { MatchStatsBreakdownView } from '../components/MatchStatsBreakdownView';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import { computeTeamProStatsFromAnalytics } from '../lib/courtProStats';
import {
  formatChangeoverTimestamps,
  parseChangeoverTimestamps,
} from '../lib/courtHeatmapMath';
import {
  parseCourtSightFiles,
  type ParsedCourtSightImport,
} from '../lib/courtSightParser';
import {
  deleteMatchCourtSightAnalytics,
  saveMatchCourtSightAnalytics,
  subscribeMatchCourtSightAnalytics,
  updateMatchAnalyticsChangeovers,
  updateMatchAnalyticsNearSide,
} from '../lib/matchAnalyticsService';
import { subscribeMatch } from '../lib/matchService';
import { subscribeMeet } from '../lib/meetService';
import { canImportMatchAnalytics } from '../lib/permissions';
import {
  SPORT_META,
  formatScoreSummary,
  getCourtDisplayLabel,
  getDefaultPresetForSport,
  getScoringPreset,
} from '../lib/sports';
import type { CourtSightMatchAnalytics, Match, Meet } from '../types';

type MatchPageTab = 'overview' | 'stats';
type StatsSubTab = 'heatmaps' | 'breakdown';

function formatTimestamp(ms?: number | null): string {
  if (!ms) return '--';
  try {
    return new Date(ms).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '--';
  }
}

export function MatchDetailPage() {
  const { meetId, matchId } = useParams<{ meetId: string; matchId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [meet, setMeet] = useState<Meet | null>(null);
  const [match, setMatch] = useState<Match | null>(null);
  const [analytics, setAnalytics] = useState<CourtSightMatchAnalytics | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MatchPageTab>(() =>
    searchParams.get('tab') === 'stats' ? 'stats' : 'overview'
  );
  const [statsSubTab, setStatsSubTab] = useState<StatsSubTab>('heatmaps');

  // Super-admin importer state
  const [showImporter, setShowImporter] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [flipping, setFlipping] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [parsedImport, setParsedImport] =
    useState<ParsedCourtSightImport | null>(null);
  const [nearSideTeam, setNearSideTeam] = useState<'A' | 'B'>('A');
  const [changeoverInput, setChangeoverInput] = useState('');
  const [editingChangeovers, setEditingChangeovers] = useState(false);
  const [savingChangeovers, setSavingChangeovers] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const param = searchParams.get('tab');
    if (param === 'stats' || param === 'overview') {
      setActiveTab(param);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!matchId) return;
    setLoading(true);
    const unsubMatch = subscribeMatch(
      matchId,
      (data) => {
        setMatch(data);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    const unsubMeet = meetId
      ? subscribeMeet(meetId, setMeet, () => {})
      : () => {};

    return () => {
      unsubMatch();
      unsubMeet();
    };
  }, [meetId, matchId]);

  const isTennis = match?.sport === 'tennis';
  const canImport = canImportMatchAnalytics(user?.uid);

  useEffect(() => {
    if (!matchId || !isTennis) {
      setAnalytics(null);
      return;
    }
    setAnalyticsLoading(true);
    const unsub = subscribeMatchCourtSightAnalytics(
      matchId,
      (data) => {
        setAnalytics(data);
        setAnalyticsLoading(false);
      },
      (err) => {
        setError(err.message);
        setAnalyticsLoading(false);
      }
    );
    return unsub;
  }, [matchId, isTennis]);

  const preset = useMemo(() => {
    if (!match) return null;
    return (
      getScoringPreset(match.scoringPresetId) ??
      getScoringPreset(getDefaultPresetForSport(match.sport)) ??
      null
    );
  }, [match]);

  function selectTab(next: MatchPageTab) {
    setActiveTab(next);
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      updated.set('tab', next);
      return updated;
    });
  }

  function handleBack() {
    if (window.history.length > 1) {
      navigate(-1);
    } else if (meetId) {
      navigate(`/meets/${meetId}?tab=matches`);
    } else {
      navigate('/');
    }
  }

  async function handleFilesSelected(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setParsing(true);
    setError(null);
    try {
      const parsed = await parseCourtSightFiles(files);
      setParsedImport(parsed);
      let suggestedSide: 'A' | 'B' = analytics?.nearSideTeam ?? 'A';
      if (!analytics && match) {
        const nearHint = parsed.payload.nearPlayerName?.trim().toLowerCase();
        const farHint = parsed.payload.farPlayerName?.trim().toLowerCase();
        const teamAStr = match.teamA.playerNames.join(' ').toLowerCase();
        const teamBStr = match.teamB.playerNames.join(' ').toLowerCase();
        if (nearHint && teamBStr.includes(nearHint) && !teamAStr.includes(nearHint)) {
          suggestedSide = 'B';
        } else if (farHint && teamAStr.includes(farHint) && !teamBStr.includes(farHint)) {
          suggestedSide = 'B';
        }
      }
      setNearSideTeam(suggestedSide);
      setChangeoverInput(
        formatChangeoverTimestamps(analytics?.changeoverTimesSec)
      );
    } catch (err) {
      setParsedImport(null);
      setError(
        err instanceof Error ? err.message : 'Failed to parse CourtSight files.'
      );
    } finally {
      setParsing(false);
      e.target.value = '';
    }
  }

  async function handleSaveImport() {
    if (!match || !parsedImport || !user?.uid || !canImport) return;
    setSaving(true);
    setError(null);
    try {
      const changeoverTimesSec = parseChangeoverTimestamps(changeoverInput);
      await saveMatchCourtSightAnalytics(
        match,
        parsedImport.payload,
        nearSideTeam,
        user.uid,
        changeoverTimesSec
      );
      setParsedImport(null);
      setShowImporter(false);
      setStatsSubTab('heatmaps');
      setNotice('CourtSight statistics imported.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save statistics.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleFlipNearSide() {
    if (!match || !analytics || !canImport) return;
    setFlipping(true);
    setError(null);
    try {
      const next = analytics.nearSideTeam === 'A' ? 'B' : 'A';
      await updateMatchAnalyticsNearSide(match.id, analytics, next, match.format);
      setNotice(
        `Swapped court sides: Near = Team ${next}, Far = Team ${
          next === 'A' ? 'B' : 'A'
        }.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update side mapping.'
      );
    } finally {
      setFlipping(false);
    }
  }

  async function handleSaveChangeovers() {
    if (!match || !analytics || !canImport) return;
    setSavingChangeovers(true);
    setError(null);
    try {
      const times = parseChangeoverTimestamps(changeoverInput);
      await updateMatchAnalyticsChangeovers(match.id, times, analytics, match.format);
      setEditingChangeovers(false);
      setNotice(
        times.length > 0
          ? `Saved ${times.length} changeover timestamp(s).`
          : 'Cleared changeover timestamps (single orientation).'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save changeovers.'
      );
    } finally {
      setSavingChangeovers(false);
    }
  }

  async function handleDeleteAnalytics() {
    if (!match || !canImport) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteMatchCourtSightAnalytics(match.id);
      setConfirmDelete(false);
      setParsedImport(null);
      setShowImporter(false);
      setNotice('CourtSight statistics removed.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove statistics.'
      );
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
        <div className="h-32 animate-pulse rounded-3xl bg-white dark:bg-slate-900" />
        <div className="h-64 animate-pulse rounded-3xl bg-white dark:bg-slate-900" />
      </div>
    );
  }

  if (!match) {
    return (
      <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-base font-bold text-slate-900 dark:text-slate-100">
            Match not found
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            This match may have been deleted or reset.
          </p>
        </div>
      </div>
    );
  }

  const teamAWon = match.status === 'completed' && match.score?.winner === 'A';
  const teamBWon = match.status === 'completed' && match.score?.winner === 'B';
  const courtLabel = getCourtDisplayLabel(
    match.sport,
    match.court,
    meet?.courtBookings
  );
  const effectiveNearLabel =
    nearSideTeam === 'A'
      ? `Team A (${match.teamA.playerNames.join(' & ')})`
      : `Team B (${match.teamB.playerNames.join(' & ')})`;
  const effectiveFarLabel =
    nearSideTeam === 'A'
      ? `Team B (${match.teamB.playerNames.join(' & ')})`
      : `Team A (${match.teamA.playerNames.join(' & ')})`;

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        {meetId && (
          <Link
            to={`/meets/${meetId}?tab=matches`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 dark:border-slate-800 dark:bg-slate-900 dark:text-emerald-400 dark:hover:bg-slate-800"
          >
            <span>{meet?.title ? meet.title : 'Open Meet'}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* Match Header Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <SportBadge sport={match.sport} compact />
            <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-slate-700">
              {courtLabel}
            </span>
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              R{match.round} · {match.format === 'singles' ? '1v1' : '2v2'}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
              match.status === 'completed'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                : match.status === 'in_progress'
                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {match.status === 'completed'
              ? 'Final'
              : match.status === 'in_progress'
              ? `On ${SPORT_META[match.sport].venueUnit}`
              : 'Scheduled'}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Team A {teamAWon ? '· Winner' : ''}
            </div>
            <div
              className={`mt-0.5 truncate text-sm font-extrabold ${
                teamAWon
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {match.teamA.playerNames.join(' & ')}
            </div>
          </div>

          <div className="rounded-xl bg-white px-3 py-1.5 text-center shadow-2xs dark:bg-slate-900">
            {match.score ? (
              <div className="font-mono text-sm font-black text-slate-900 dark:text-slate-100">
                {formatScoreSummary(match.score)}
              </div>
            ) : (
              <div className="text-xs font-extrabold text-slate-400">VS</div>
            )}
          </div>

          <div className="min-w-0 text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {teamBWon ? 'Winner · ' : ''}Team B
            </div>
            <div
              className={`mt-0.5 truncate text-sm font-extrabold ${
                teamBWon
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {match.teamB.playerNames.join(' & ')}
            </div>
          </div>
        </div>

        {/* Primary Match Details Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => selectTab('overview')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
              activeTab === 'overview'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Overview
          </button>
          <button
            type="button"
            onClick={() => selectTab('stats')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
              activeTab === 'stats'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 text-emerald-500" />
            <span>Statistics</span>
            <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
              Beta
            </span>
          </button>
        </div>
      </section>

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Match Summary
          </h2>

          {match.score ? (
            <div className="space-y-2">
              <div className="overflow-hidden rounded-2xl border border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <span className="truncate">{match.teamA.playerNames.join(' & ')}</span>
                  <span className="px-2 text-center">Set</span>
                  <span className="truncate text-right">
                    {match.teamB.playerNames.join(' & ')}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {match.score.sets.map((s, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-3 py-2 text-sm font-extrabold text-slate-900 dark:text-slate-100"
                    >
                      <span
                        className={
                          s.a > s.b
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                        }
                      >
                        {s.a}
                      </span>
                      <span className="px-2 text-center text-[11px] font-semibold text-slate-400">
                        {preset?.mode === 'total'
                          ? preset.unitLabel
                          : `${preset?.unitLabel ?? 'Set'} ${idx + 1}`}
                      </span>
                      <span
                        className={`text-right ${
                          s.b > s.a
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                        }`}
                      >
                        {s.b}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total: {match.score.teamATotal} – {match.score.teamBTotal} ·{' '}
                {preset?.label ?? match.scoringPresetId}
              </p>
            </div>
          ) : (
            <p className="rounded-2xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
              Score has not been recorded yet.
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Started
              </div>
              <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200">
                {formatTimestamp(match.startedAt)}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Completed
              </div>
              <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200">
                {formatTimestamp(match.completedAt)}
              </div>
            </div>
          </div>

          {isTennis && (
            <button
              type="button"
              onClick={() => selectTab('stats')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-extrabold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <Flame className="h-4 w-4 text-orange-500" />
              <span>
                {match.courtStatsSummary
                  ? 'View Court Heatmaps & Statistics (Beta)'
                  : canImport
                  ? 'Open Statistics (Beta) · Import CourtSight Data'
                  : 'Open Statistics (Beta)'}
              </span>
            </button>
          )}
        </section>
      )}

      {/* TAB 2: STATISTICS (BETA) */}
      {activeTab === 'stats' && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {/* Experimental Beta Banner */}
          <div className="flex items-start justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3 py-2.5 dark:border-amber-800/60 dark:bg-amber-950/40">
            <div className="flex items-start gap-2">
              <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-[11px] text-amber-900 dark:text-amber-200">
                <span className="font-extrabold">Statistics (Beta)</span> —
                Experimental video analytics powered by CourtSight (
                <code className="font-mono">courtsight.matchup.v1</code>).
              </div>
            </div>
            {canImport && isTennis && analytics && (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowImporter((p) => !p);
                    setParsedImport(null);
                  }}
                  title="Re-import CourtSight files"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 text-[10px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                >
                  <RefreshCw className="h-3 w-3" />
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  title="Remove imported statistics"
                  aria-label="Remove imported statistics"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {!isTennis ? (
            <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center dark:border-slate-700">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Tennis Only (Beta)
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                CourtSight video analytics &amp; court heatmaps are currently
                supported for Tennis matches only.
              </p>
            </div>
          ) : (
            <>
              {/* Super Admin CourtSight Importer */}
              {canImport && (!analytics || showImporter) && (
                <div className="space-y-3 rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/20">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        Import CourtSight Results
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Select{' '}
                        <code className="font-mono font-semibold">
                          matchup_export.json
                        </code>{' '}
                        (recommended) or legacy{' '}
                        <code className="font-mono">match_stats.json</code> /{' '}
                        <code className="font-mono">court_heatmap.png</code> /{' '}
                        <code className="font-mono">match_events.csv</code>.
                      </p>
                    </div>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".json,.csv,.png,.jpg,.jpeg,.webp,.html,.htm"
                    onChange={handleFilesSelected}
                    className="hidden"
                  />

                  <button
                    type="button"
                    disabled={parsing || saving}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 text-xs font-bold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-slate-800"
                  >
                    <Upload className="h-4 w-4" />
                    {parsing
                      ? 'Parsing CourtSight files...'
                      : 'Choose CourtSight Files...'}
                  </button>

                  {parsedImport && (
                    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                        <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                          Ready to Import (v{parsedImport.payload.schemaVersion})
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {parsedImport.detectedFiles.join(', ')}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/70">
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            Points
                          </div>
                          <div className="font-extrabold text-slate-900 dark:text-slate-100">
                            {parsedImport.payload.courtPoints.length}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/70">
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            Coverage Grid
                          </div>
                          <div className="font-extrabold text-slate-900 dark:text-slate-100">
                            {parsedImport.payload.heatmaps ? 'Yes' : 'Points only'}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/70">
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            Rallies
                          </div>
                          <div className="font-extrabold text-slate-900 dark:text-slate-100">
                            {parsedImport.payload.totalRallies}
                          </div>
                        </div>
                      </div>

                      {parsedImport.warnings.length > 0 && (
                        <p className="rounded-xl bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                          {parsedImport.warnings.join(' ')}
                        </p>
                      )}

                      {/* Near / Far Side Mapping */}
                      <div className="space-y-1.5 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            Court Side Mapping
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setNearSideTeam((p) => (p === 'A' ? 'B' : 'A'))
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                            Swap
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          <strong>Near (Bottom):</strong> {effectiveNearLabel}
                          {parsedImport.payload.nearPlayerName
                            ? ` (CourtSight: ${parsedImport.payload.nearPlayerName})`
                            : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          <strong>Far (Top):</strong> {effectiveFarLabel}
                          {parsedImport.payload.farPlayerName
                            ? ` (CourtSight: ${parsedImport.payload.farPlayerName})`
                            : ''}
                        </p>
                        {(() => {
                          const previewTeams = computeTeamProStatsFromAnalytics({
                            nearSideTeam,
                            changeoverTimesSec: parseChangeoverTimestamps(changeoverInput),
                            sides: parsedImport.payload.sides,
                            tactical: parsedImport.payload.tactical,
                            courtPoints: parsedImport.payload.courtPoints,
                            rallies: parsedImport.payload.rallies,
                            movementBuckets: parsedImport.payload.movementBuckets,
                          });
                          return (
                            <div className="grid grid-cols-2 gap-2 pt-1 text-[10px]">
                              <div className="rounded-lg bg-white px-2 py-1.5 dark:bg-slate-900">
                                <div className="truncate font-bold text-slate-700 dark:text-slate-200">
                                  {match.teamA.playerNames.join(' & ') || 'Team A'}
                                </div>
                                <div className="text-slate-500 dark:text-slate-400">
                                  {previewTeams.A.totalShots} shots ·{' '}
                                  {previewTeams.A.maxShotSpeedKmh > 0
                                    ? `${previewTeams.A.maxShotSpeedKmh.toFixed(0)} km/h`
                                    : '--'}{' '}
                                  · {previewTeams.A.distanceRunM.toFixed(0)} m
                                </div>
                              </div>
                              <div className="rounded-lg bg-white px-2 py-1.5 dark:bg-slate-900">
                                <div className="truncate font-bold text-slate-700 dark:text-slate-200">
                                  {match.teamB.playerNames.join(' & ') || 'Team B'}
                                </div>
                                <div className="text-slate-500 dark:text-slate-400">
                                  {previewTeams.B.totalShots} shots ·{' '}
                                  {previewTeams.B.maxShotSpeedKmh > 0
                                    ? `${previewTeams.B.maxShotSpeedKmh.toFixed(0)} km/h`
                                    : '--'}{' '}
                                  · {previewTeams.B.distanceRunM.toFixed(0)} m
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                        <div className="pt-1">
                          <label className="block text-[10px] font-bold uppercase text-slate-400">
                            Changeovers (Optional · e.g. singles to 6: 04:20, 09:15)
                          </label>
                          <input
                            type="text"
                            value={changeoverInput}
                            onChange={(e) => setChangeoverInput(e.target.value)}
                            placeholder="Leave blank if no end switches (e.g. doubles to 4)"
                            className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setParsedImport(null);
                            if (analytics) setShowImporter(false);
                          }}
                          disabled={saving}
                          className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleSaveImport}
                          className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {saving
                            ? 'Saving Statistics...'
                            : 'Save Heatmaps & Stats'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {analyticsLoading ? (
                <div className="h-64 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
              ) : analytics ? (
                <>
                  {/* Sub-tabs inside Statistics (Beta): Court Heatmaps | Match Stats */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setStatsSubTab('heatmaps')}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
                        statsSubTab === 'heatmaps'
                          ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5 text-orange-500" />
                      Court Heatmaps
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatsSubTab('breakdown')}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
                        statsSubTab === 'breakdown'
                          ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <BarChart3 className="h-3.5 w-3.5 text-emerald-500" />
                      Match Stats
                    </button>
                  </div>

                  {canImport && !showImporter && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Changeovers:{' '}
                          {analytics.changeoverTimesSec &&
                          analytics.changeoverTimesSec.length > 0
                            ? formatChangeoverTimestamps(
                                analytics.changeoverTimesSec
                              )
                            : 'None (single orientation)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setChangeoverInput(
                              formatChangeoverTimestamps(
                                analytics.changeoverTimesSec
                              )
                            );
                            setEditingChangeovers((p) => !p);
                          }}
                          className="font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          {editingChangeovers ? 'Close' : 'Edit'}
                        </button>
                      </div>
                      {editingChangeovers && (
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="text"
                            value={changeoverInput}
                            onChange={(e) => setChangeoverInput(e.target.value)}
                            placeholder="04:20, 09:15 (blank = none)"
                            className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={savingChangeovers}
                            onClick={handleSaveChangeovers}
                            className="h-8 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {savingChangeovers ? 'Saving...' : 'Save'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {statsSubTab === 'heatmaps' ? (
                    <CourtHeatmapView
                      analytics={analytics}
                      teamANames={match.teamA.playerNames}
                      teamBNames={match.teamB.playerNames}
                      canFlipSides={canImport}
                      flipping={flipping}
                      onFlipNearSide={handleFlipNearSide}
                    />
                  ) : (
                    <MatchStatsBreakdownView
                      analytics={analytics}
                      teamANames={match.teamA.playerNames}
                      teamBNames={match.teamB.playerNames}
                    />
                  )}
                </>
              ) : (
                !canImport && (
                  <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center dark:border-slate-700">
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                      No CourtSight statistics imported yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Court heatmaps and match analytics will appear here once
                      imported by the admin.
                    </p>
                  </div>
                )
              )}
            </>
          )}
        </section>
      )}

      <ConfirmModal
        open={confirmDelete}
        title="Remove Imported Statistics?"
        message="Delete the imported CourtSight heatmaps and analytics for this match? You can re-import the files later."
        confirmLabel="Remove Stats"
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDeleteAnalytics}
      />
    </div>
  );
}
