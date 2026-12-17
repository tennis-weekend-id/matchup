import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Check,
  ChevronRight,
  Crosshair,
  Flame,
  Gauge,
  Share2,
  Swords,
  Target,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SportBadge } from './SportBadge';
import {
  computePlayerDetailStats,
  getPlayerInitials,
  type PlayerSeasonProStats,
} from '../lib/leaderboard';
import { SPORT_META } from '../lib/sports';
import type {
  GuestLinkTarget,
  LeaderboardRow,
  Match,
  MatchFormat,
  Sport,
} from '../types';

type ModalTab = 'overview' | 'matches' | 'court';

function pctStr(part: number, total: number): string {
  if (total <= 0) return '--';
  return `${Math.round((100 * part) / total)}%`;
}

function formatDistanceLabel(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${meters.toFixed(0)} m`;
}

function ProSeasonCard({
  pro,
  title,
  subtitle,
}: {
  pro: PlayerSeasonProStats;
  title: string;
  subtitle: string;
}) {
  const strokeEntries = Object.entries(pro.strokeBreakdown).filter(
    ([, c]) => c > 0
  );
  const totalStrokes = strokeEntries.reduce((sum, [, c]) => sum + c, 0);
  const totalSrvTargets = pro.serveWide + pro.serveBody + pro.serveT;
  const totalDirs = pro.crosscourtShots + pro.downTheLineShots;
  const totalTargets = pro.targetShort + pro.targetMid + pro.targetDeep;
  const servesCalled = pro.servesIn + pro.servesFault;
  const shotsCalled = pro.shotsIn + pro.shotsOut;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50/80 px-3 py-2 text-[11px] dark:bg-amber-950/30">
        <span className="font-extrabold text-amber-900 dark:text-amber-300">
          {title}
        </span>
        <span className="font-semibold text-amber-700 dark:text-amber-400">
          {subtitle}
        </span>
      </div>

      {/* Top 4 Pro KPIs */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Zap className="h-3 w-3 text-amber-500" />
            Serve In %
          </div>
          <div className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">
            {servesCalled > 0 ? `${pro.serveInPct.toFixed(1)}%` : '--'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {servesCalled > 0
              ? `${pro.servesIn}/${servesCalled} · ${pro.aces} aces · ${pro.doubleFaults} DF`
              : `${pro.servesTotal} serves`}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Gauge className="h-3 w-3 text-sky-500" />
            Serve Speed
          </div>
          <div className="mt-1 text-xl font-black text-sky-600 dark:text-sky-400">
            {pro.maxServeSpeedKmh > 0 ? `${pro.maxServeSpeedKmh.toFixed(0)} km/h` : '--'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Avg {pro.avgServeSpeedKmh > 0 ? `${pro.avgServeSpeedKmh.toFixed(0)} km/h` : '--'}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Target className="h-3 w-3 text-emerald-500" />
            Shot IN %
          </div>
          <div className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-400">
            {shotsCalled > 0 ? `${pro.shotInPct.toFixed(1)}%` : '--'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {pro.winners}W / {pro.errorsOut}E · {pro.totalShots} shots
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Flame className="h-3 w-3 text-orange-500" />
            Peak Shot Speed
          </div>
          <div className="mt-1 text-xl font-black text-amber-600 dark:text-amber-400">
            {pro.maxShotSpeedKmh > 0 ? `${pro.maxShotSpeedKmh.toFixed(0)} km/h` : '--'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Avg {pro.avgShotSpeedKmh > 0 ? `${pro.avgShotSpeedKmh.toFixed(0)} km/h` : '--'}
          </div>
        </div>
      </div>

      {/* Physical & Positioning */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-100 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-800/40">
        <div>
          <div className="text-[10px] font-bold uppercase text-slate-400">Distance</div>
          <div className="mt-0.5 text-sm font-black text-slate-900 dark:text-slate-100">
            {formatDistanceLabel(pro.distanceRunM)}
          </div>
          <div className="text-[10px] text-slate-500">
            {pro.avgDistancePerMatchM > 0 ? `${pro.avgDistancePerMatchM.toFixed(0)} m/M` : '--'}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-bold uppercase text-slate-400">Peak Sprint</div>
          <div className="mt-0.5 text-sm font-black text-slate-900 dark:text-slate-100">
            {pro.maxSprintKmh > 0 ? `${pro.maxSprintKmh.toFixed(1)} km/h` : '--'}
          </div>
          <div className="text-[10px] text-slate-500">Net {pro.netApproachPct.toFixed(0)}%</div>
        </div>
        <div>
          <div className="text-[10px] font-bold uppercase text-slate-400">Avg Depth</div>
          <div className="mt-0.5 text-sm font-black text-slate-900 dark:text-slate-100">
            {pro.framesTracked > 0 ? `${pro.avgDepthFromBaselineM.toFixed(2)} m` : '--'}
          </div>
          <div className="text-[10px] text-slate-500">from baseline</div>
        </div>
      </div>

      {/* Serve Placement & Shot Tactics */}
      {(pro.deuceServesTotal + pro.adServesTotal > 0 || totalDirs > 0 || totalTargets > 0) && (
        <div className="space-y-2.5 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Crosshair className="h-3.5 w-3.5 text-sky-500" />
            Tactical Profile
          </div>

          {pro.deuceServesTotal + pro.adServesTotal > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                <span>
                  Deuce {pctStr(pro.deuceServesIn, pro.deuceServesTotal)} ({pro.deuceServesIn}/
                  {pro.deuceServesTotal})
                </span>
                <span>
                  Ad {pctStr(pro.adServesIn, pro.adServesTotal)} ({pro.adServesIn}/
                  {pro.adServesTotal})
                </span>
              </div>
              {totalSrvTargets > 0 && (
                <>
                  <div className="flex justify-between text-[10px] font-bold text-slate-500">
                    <span>Wide {pctStr(pro.serveWide, totalSrvTargets)}</span>
                    <span>Body {pctStr(pro.serveBody, totalSrvTargets)}</span>
                    <span>T {pctStr(pro.serveT, totalSrvTargets)}</span>
                  </div>
                  <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div className="bg-sky-500" style={{ width: `${(100 * pro.serveWide) / totalSrvTargets}%` }} />
                    <div className="bg-amber-500" style={{ width: `${(100 * pro.serveBody) / totalSrvTargets}%` }} />
                    <div className="bg-emerald-500" style={{ width: `${(100 * pro.serveT) / totalSrvTargets}%` }} />
                  </div>
                </>
              )}
            </div>
          )}

          {totalDirs > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Crosscourt {pctStr(pro.crosscourtShots, totalDirs)} ({pro.crosscourtShots})</span>
                <span>DTL {pctStr(pro.downTheLineShots, totalDirs)} ({pro.downTheLineShots})</span>
              </div>
              <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="bg-indigo-500" style={{ width: `${(100 * pro.crosscourtShots) / totalDirs}%` }} />
                <div className="bg-rose-500" style={{ width: `${(100 * pro.downTheLineShots) / totalDirs}%` }} />
              </div>
            </div>
          )}

          {totalTargets > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Shot Depth</span>
                <span>
                  Short {pctStr(pro.targetShort, totalTargets)} · Mid {pctStr(pro.targetMid, totalTargets)} · Deep{' '}
                  {pctStr(pro.targetDeep, totalTargets)}
                </span>
              </div>
              <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="bg-amber-400" style={{ width: `${(100 * pro.targetShort) / totalTargets}%` }} />
                <div className="bg-sky-500" style={{ width: `${(100 * pro.targetMid) / totalTargets}%` }} />
                <div className="bg-emerald-500" style={{ width: `${(100 * pro.targetDeep) / totalTargets}%` }} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stroke Mix */}
      {strokeEntries.length > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Stroke Mix ({totalStrokes})
          </div>
          {strokeEntries
            .sort((a, b) => b[1] - a[1])
            .map(([stroke, count]) => {
              const pct = totalStrokes > 0 ? Math.round((100 * count) / totalStrokes) : 0;
              return (
                <div key={stroke} className="space-y-0.5 text-[11px]">
                  <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-200">
                    <span>{stroke}</span>
                    <span>
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}

export function PlayerStatsModal({
  row,
  rank,
  currentUserId,
  matches,
  sportFilter,
  formatFilter,
  seasonYear,
  meetDateById,
  meetStartsAtMsById,
  meetTitleById,
  guestLinks,
  guestNames,
  userNames,
  initialTab = 'overview',
  onClose,
}: {
  row: LeaderboardRow;
  rank?: number;
  currentUserId?: string;
  matches: Match[];
  sportFilter: Sport | 'all';
  formatFilter: MatchFormat | 'all';
  seasonYear?: number;
  meetDateById?: ReadonlyMap<string, string>;
  meetStartsAtMsById?: ReadonlyMap<string, number>;
  meetTitleById?: ReadonlyMap<string, string>;
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
  guestNames?: ReadonlyMap<string, string>;
  userNames?: ReadonlyMap<string, string>;
  initialTab?: ModalTab;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);
  const [copied, setCopied] = useState(false);

  const detail = useMemo(
    () =>
      computePlayerDetailStats(row.playerId, matches, {
        sportFilter,
        formatFilter,
        seasonYear,
        meetDateById,
        meetStartsAtMsById,
        guestLinks,
        guestNames,
        userNames,
      }),
    [
      row.playerId,
      matches,
      sportFilter,
      formatFilter,
      seasonYear,
      meetDateById,
      meetStartsAtMsById,
      guestLinks,
      guestNames,
      userNames,
    ]
  );

  useEffect(() => {
    setActiveTab(initialTab);
  }, [row.playerId, initialTab]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const isMe = Boolean(currentUserId && row.playerId === currentUserId);
  const seasonLabel = seasonYear ? `Season ${seasonYear}` : 'All-Time';
  const sportLabel =
    sportFilter === 'all' ? 'All Sports' : SPORT_META[sportFilter].label;
  const formatLabel =
    formatFilter === 'singles'
      ? 'Singles (1v1)'
      : formatFilter === 'doubles'
      ? 'Doubles (2v2)'
      : 'All Formats';
  const diffStr = row.diff > 0 ? `+${row.diff}` : String(row.diff);
  const avgDiffStr =
    detail.avgDiff > 0 ? `+${detail.avgDiff}` : String(detail.avgDiff);
  const hasCourtStats = detail.courtTelemetry.trackedMatches > 0;

  async function handleShareStats() {
    const streakText = detail.currentStreak
      ? `${detail.currentStreak.count}${detail.currentStreak.type}`
      : '—';
    const formText =
      detail.recentForm.length > 0 ? detail.recentForm.join('') : '—';
    const lines = [
      `🏆 *${row.displayName}*${rank ? ` (#${rank})` : ''}`,
      `${seasonLabel} · ${sportLabel} · ${formatLabel}`,
      `Win Rate: ${row.winRate.toFixed(0)}% (${row.wins}W-${row.losses}L${
        row.draws > 0 ? `-${row.draws}D` : ''
      })`,
      `Diff: ${diffStr} (${row.scoreFor} PF / ${row.scoreAgainst} PA) · Avg ${avgDiffStr}/match`,
      `Meets: ${detail.meetsPlayed} · Streak: ${streakText} (Best ${detail.bestWinStreak}W) · L5: ${formText}`,
    ];
    if (hasCourtStats) {
      const spro = detail.courtTelemetry.singlesPro;
      if (spro) {
        lines.push(
          `CourtSight Pro (${spro.trackedMatches} Singles): Peak ${spro.maxShotSpeedKmh} km/h · Serve ${spro.serveInPct.toFixed(0)}% · Shot IN ${spro.shotInPct.toFixed(0)}% · ${spro.winners}W/${spro.errorsOut}E · ${formatDistanceLabel(spro.distanceRunM)}`
        );
      } else {
        lines.push(
          `CourtSight Pro: ${detail.courtTelemetry.maxShotSpeedKmh} km/h peak · ${detail.courtTelemetry.avgInPercentage}% In (${detail.courtTelemetry.trackedMatches} tracked)`
        );
      }
    }
    const text = lines.join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard is unavailable
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4 dark:bg-black/70"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pro Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-sm font-black text-white dark:bg-slate-800 dark:ring-1 dark:ring-slate-700">
              {getPlayerInitials(row.displayName)}
              {rank !== undefined && (
                <span className="absolute -bottom-1 -right-1 rounded-full bg-amber-400 px-1.5 py-0.2 text-[10px] font-black text-amber-950 shadow-2xs">
                  #{rank}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-lg font-black text-slate-900 dark:text-slate-100">
                  {row.displayName}
                </h2>
                {isMe && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                    You
                  </span>
                )}
                {row.isWalkInGuest && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Guest
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                {seasonLabel} · {sportLabel} · {formatLabel}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleShareStats}
              aria-label="Copy player stats summary"
              title="Copy stats summary"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player stats"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Form & Streak Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              L5 Form
            </span>
            {detail.recentForm.length === 0 ? (
              <span className="text-[11px] text-slate-400">—</span>
            ) : (
              <div className="flex items-center gap-1">
                {detail.recentForm.map((res, idx) => (
                  <span
                    key={idx}
                    className={`flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-black ${
                      res === 'W'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                        : res === 'D'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300'
                    }`}
                  >
                    {res}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-bold">
            {detail.currentStreak && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 ${
                  detail.currentStreak.type === 'W'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                }`}
              >
                {detail.currentStreak.type === 'W' && (
                  <Flame className="h-3 w-3" />
                )}
                {detail.currentStreak.count}
                {detail.currentStreak.type}
              </span>
            )}
            <span className="text-slate-500 dark:text-slate-400">
              Best: <strong className="text-slate-800 dark:text-slate-200">{detail.bestWinStreak}W</strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Meets: <strong className="text-slate-800 dark:text-slate-200">{detail.meetsPlayed}</strong>
            </span>
          </div>
        </div>

        {/* Segmented Tab Switcher */}
        <div
          className={`mt-3 grid gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800 ${
            hasCourtStats ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
              activeTab === 'overview'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('matches')}
            className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
              activeTab === 'matches'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Matches ({detail.recentMatches.length})
          </button>
          {hasCourtStats && (
            <button
              type="button"
              onClick={() => setActiveTab('court')}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg text-xs font-bold transition ${
                activeTab === 'court'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 text-amber-500" />
              Pro Stats
            </button>
          )}
        </div>

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="mt-3 space-y-4">
            {/* 2x2 Pro KPI Grid */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Win Rate
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {row.mp} MP
                  </span>
                </div>
                <div className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-400">
                  {row.winRate.toFixed(0)}%
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-emerald-500 dark:bg-emerald-400"
                    style={{
                      width: `${Math.min(100, Math.max(0, row.winRate))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Match Record
                </div>
                <div className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {row.wins}W
                  </span>{' '}
                  <span className="text-slate-300 dark:text-slate-600">-</span>{' '}
                  <span className="text-rose-600 dark:text-rose-400">
                    {row.losses}L
                  </span>
                  {row.draws > 0 ? ` - ${row.draws}D` : ''}
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Across {detail.meetsPlayed}{' '}
                  {detail.meetsPlayed === 1 ? 'meet' : 'meets'}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Points / Games
                </div>
                <div className="mt-1 text-base font-black text-slate-900 dark:text-slate-100">
                  {row.scoreFor}{' '}
                  <span className="text-xs font-semibold text-slate-400">
                    PF
                  </span>{' '}
                  · {row.scoreAgainst}{' '}
                  <span className="text-xs font-semibold text-slate-400">
                    PA
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Net Diff:{' '}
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
              </div>

              <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Avg Margin
                </div>
                <div
                  className={`mt-1 text-xl font-black ${
                    detail.avgDiff > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : detail.avgDiff < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500'
                  }`}
                >
                  {avgDiffStr}
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {detail.avgScoreFor} : {detail.avgScoreAgainst} per match
                </div>
              </div>
            </div>

            {/* Sport Breakdown */}
            {detail.sportBreakdown.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Award className="h-3.5 w-3.5" />
                  Sport Breakdown
                </h3>
                <div className="space-y-1.5">
                  {detail.sportBreakdown.map((sp) => (
                    <div
                      key={sp.sport}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="flex items-center justify-between">
                        <SportBadge sport={sp.sport} compact />
                        <div className="flex items-center gap-3 font-semibold text-slate-700 dark:text-slate-300">
                          <span>
                            {sp.wins}W-{sp.losses}L
                          </span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {sp.winRate.toFixed(0)}%
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
                        <div
                          className="h-full rounded-full bg-emerald-500 dark:bg-emerald-400"
                          style={{
                            width: `${Math.min(100, Math.max(0, sp.winRate))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Top Doubles Partners */}
            {detail.topPartners.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Users className="h-3.5 w-3.5" />
                  Top Partners
                </h3>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {detail.topPartners.map((partner) => (
                    <div
                      key={partner.partnerId}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {partner.partnerName}
                        </span>
                        <span className="shrink-0 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          {partner.wins}/{partner.mp} (
                          {partner.winRate.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
                        <div
                          className="h-full rounded-full bg-emerald-500 dark:bg-emerald-400"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, partner.winRate)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Top Opponents (Head-to-Head) */}
            {detail.topOpponents.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Swords className="h-3.5 w-3.5" />
                  Frequent Opponents (H2H)
                </h3>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {detail.topOpponents.map((opp) => (
                    <div
                      key={opp.opponentId}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {opp.opponentName}
                        </span>
                        <span className="shrink-0 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          {opp.wins}W-{opp.losses}L ({opp.winRate.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-rose-200/80 dark:bg-rose-950/60">
                        <div
                          className="h-full rounded-full bg-emerald-500 dark:bg-emerald-400"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, opp.winRate)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* MATCHES TAB */}
        {activeTab === 'matches' && (
          <section className="mt-3 space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Trophy className="h-3.5 w-3.5" />
              Recent Matches ({detail.recentMatches.length})
            </h3>
            {detail.recentMatches.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                No completed matches in this filter.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {detail.recentMatches.map((m) => {
                  const meetTitle = meetTitleById?.get(m.meetId);
                  return (
                    <li key={m.matchId}>
                      <Link
                        to={`/meets/${m.meetId}/matches/${m.matchId}${
                          m.sport === 'tennis' && m.hasCourtStats
                            ? '?tab=stats'
                            : ''
                        }`}
                        onClick={onClose}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                m.outcome === 'win'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : m.outcome === 'draw'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              }`}
                            >
                              {m.outcome === 'win'
                                ? 'W'
                                : m.outcome === 'draw'
                                ? 'D'
                                : 'L'}
                            </span>
                            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {m.partnerNames.length > 0
                                ? `w/ ${m.partnerNames.join(' & ')} `
                                : ''}
                              vs {m.opponentNames.join(' & ')}
                            </span>
                            {m.sport === 'tennis' && m.hasCourtStats && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                <BarChart3 className="h-2.5 w-2.5" />
                                Pro
                              </span>
                            )}
                          </div>
                          {meetTitle && (
                            <div className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                              {meetTitle}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                            {m.scoreSummary}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* PRO / COURT STATS TAB */}
        {activeTab === 'court' && hasCourtStats && (
          <div className="mt-3 space-y-4">
            {detail.courtTelemetry.singlesPro ? (
              <ProSeasonCard
                pro={detail.courtTelemetry.singlesPro}
                title={`${seasonLabel} · Individual Pro Stats`}
                subtitle={`${detail.courtTelemetry.singlesPro.trackedMatches} Singles ${
                  detail.courtTelemetry.singlesPro.trackedMatches === 1 ? 'match' : 'matches'
                }`}
              />
            ) : !detail.courtTelemetry.doublesPro ? (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Peak Shot Speed
                  </div>
                  <div className="mt-1 text-xl font-black text-amber-600 dark:text-amber-400">
                    {detail.courtTelemetry.maxShotSpeedKmh} km/h
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Across {detail.courtTelemetry.trackedMatches} tracked{' '}
                    {detail.courtTelemetry.trackedMatches === 1 ? 'match' : 'matches'}
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Avg In-Bounds
                  </div>
                  <div className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-400">
                    {detail.courtTelemetry.avgInPercentage.toFixed(1)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {detail.courtTelemetry.totalRallies} rallies ·{' '}
                    {detail.courtTelemetry.totalHits} hits
                  </div>
                </div>
              </div>
            ) : null}

            {detail.courtTelemetry.doublesPro && (
              <ProSeasonCard
                pro={detail.courtTelemetry.doublesPro}
                title={`${seasonLabel} · Doubles Team Telemetry`}
                subtitle={`${detail.courtTelemetry.doublesPro.trackedMatches} Doubles ${
                  detail.courtTelemetry.doublesPro.trackedMatches === 1 ? 'match' : 'matches'
                } (shared side)`}
              />
            )}

            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Activity className="h-3.5 w-3.5" />
                Match-by-Match Pro Log ({detail.courtTelemetry.proMatchHistory.length})
              </h3>
              <ul className="space-y-1.5">
                {detail.courtTelemetry.proMatchHistory.map((m) => {
                  const meetTitle = meetTitleById?.get(m.meetId);
                  const ps = m.proStats;
                  return (
                    <li key={m.matchId}>
                      <Link
                        to={`/meets/${m.meetId}/matches/${m.matchId}?tab=stats`}
                        onClick={onClose}
                        className="block rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                m.outcome === 'win'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                  : m.outcome === 'draw'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              }`}
                            >
                              {m.outcome === 'win'
                                ? 'W'
                                : m.outcome === 'draw'
                                ? 'D'
                                : 'L'}
                            </span>
                            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {m.partnerNames.length > 0
                                ? `w/ ${m.partnerNames.join(' & ')} `
                                : ''}
                              vs {m.opponentNames.join(' & ')}
                            </span>
                            {m.isDoublesTeamShared && (
                              <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                Team
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                              {m.scoreSummary}
                            </span>
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                              View
                            </span>
                          </div>
                        </div>
                        {ps && (
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                            <span>{ps.totalShots} shots</span>
                            {ps.maxShotSpeedKmh > 0 && (
                              <span>Max {ps.maxShotSpeedKmh.toFixed(0)} km/h</span>
                            )}
                            {ps.servesIn + ps.servesFault > 0 && (
                              <span>Srv {ps.serveInPct.toFixed(0)}%</span>
                            )}
                            <span>
                              {ps.winners}W/{ps.errorsOut}E
                            </span>
                            {ps.distanceRunM > 0 && (
                              <span>{ps.distanceRunM.toFixed(0)} m</span>
                            )}
                          </div>
                        )}
                        {meetTitle && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                            {meetTitle}
                          </div>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
