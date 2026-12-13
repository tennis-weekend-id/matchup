import { Activity, Gauge, Target, Timer, Zap } from 'lucide-react';
import { getSideTeamLabel } from '../lib/courtHeatmapMath';
import type { CourtSightMatchAnalytics } from '../types';

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '--';
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

export function MatchStatsBreakdownView({
  analytics,
  teamANames,
  teamBNames,
}: {
  analytics: CourtSightMatchAnalytics;
  teamANames: readonly string[];
  teamBNames: readonly string[];
}) {
  const teamASideKey = analytics.nearSideTeam === 'A' ? 'near' : 'far';
  const teamBSideKey = analytics.nearSideTeam === 'A' ? 'far' : 'near';
  const teamAStats = analytics.sides[teamASideKey];
  const teamBStats = analytics.sides[teamBSideKey];

  const teamALabel = getSideTeamLabel(
    teamASideKey,
    analytics.nearSideTeam,
    teamANames,
    teamBNames
  ).label;
  const teamBLabel = getSideTeamLabel(
    teamBSideKey,
    analytics.nearSideTeam,
    teamANames,
    teamBNames
  ).label;

  const strokeEntries = Object.entries(analytics.strokeBreakdown).filter(
    ([, count]) => count > 0
  );
  const totalStrokeCount = strokeEntries.reduce((sum, [, c]) => sum + c, 0);
  const outcomeEntries = Object.entries(analytics.outcomeBreakdown).filter(
    ([, count]) => count > 0
  );

  const comparisonRows: Array<{
    label: string;
    aVal: string;
    bVal: string;
  }> = [
    {
      label: 'Distance Run',
      aVal: `${teamAStats.distanceRunM.toFixed(1)} m`,
      bVal: `${teamBStats.distanceRunM.toFixed(1)} m`,
    },
    {
      label: 'Peak Sprint',
      aVal: `${teamAStats.maxSprintKmh.toFixed(1)} km/h`,
      bVal: `${teamBStats.maxSprintKmh.toFixed(1)} km/h`,
    },
    {
      label: 'Net Approach',
      aVal: `${teamAStats.netApproachPct.toFixed(1)}%`,
      bVal: `${teamBStats.netApproachPct.toFixed(1)}%`,
    },
    {
      label: 'Avg Depth from Baseline',
      aVal: `${teamAStats.avgDepthFromBaselineM.toFixed(2)} m`,
      bVal: `${teamBStats.avgDepthFromBaselineM.toFixed(2)} m`,
    },
    {
      label: 'Total Shots',
      aVal: String(teamAStats.totalShots),
      bVal: String(teamBStats.totalShots),
    },
    {
      label: 'Avg Shot Speed',
      aVal:
        teamAStats.avgShotSpeedKmh > 0
          ? `${teamAStats.avgShotSpeedKmh.toFixed(0)} km/h`
          : '--',
      bVal:
        teamBStats.avgShotSpeedKmh > 0
          ? `${teamBStats.avgShotSpeedKmh.toFixed(0)} km/h`
          : '--',
    },
    {
      label: 'Max Shot Speed',
      aVal:
        teamAStats.maxShotSpeedKmh > 0
          ? `${teamAStats.maxShotSpeedKmh.toFixed(0)} km/h`
          : '--',
      bVal:
        teamBStats.maxShotSpeedKmh > 0
          ? `${teamBStats.maxShotSpeedKmh.toFixed(0)} km/h`
          : '--',
    },
  ];

  return (
    <div className="space-y-4">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Target className="h-3.5 w-3.5 text-emerald-500" />
            Line Calls IN
          </div>
          <div className="mt-1 text-xl font-black text-emerald-600 dark:text-emerald-400">
            {analytics.inPercentage.toFixed(1)}%
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {analytics.bouncesIn} IN · {analytics.bouncesOut} OUT ·{' '}
            {analytics.bouncesFault} FLT
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Gauge className="h-3.5 w-3.5 text-sky-500" />
            Shot Speed
          </div>
          <div className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">
            {analytics.maxShotSpeedKmh > 0
              ? `${analytics.maxShotSpeedKmh.toFixed(0)} km/h`
              : '--'}
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Avg{' '}
            {analytics.avgShotSpeedKmh > 0
              ? `${analytics.avgShotSpeedKmh.toFixed(0)} km/h`
              : '--'}{' '}
            · Serve max{' '}
            {analytics.maxServeSpeedKmh > 0
              ? `${analytics.maxServeSpeedKmh.toFixed(0)}`
              : '--'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Zap className="h-3.5 w-3.5 text-amber-500" />
            Serve Accuracy
          </div>
          <div className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">
            {analytics.servesCalled > 0
              ? `${analytics.serveInPercentage.toFixed(1)}%`
              : '--'}
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {analytics.servesIn} IN / {analytics.servesCalled} serves
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Timer className="h-3.5 w-3.5 text-violet-500" />
            Rallies ({analytics.totalRallies})
          </div>
          <div className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">
            {analytics.avgRallyShots.toFixed(1)} shots
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Avg {analytics.avgRallyDurationSec.toFixed(1)}s · Video{' '}
            {formatDuration(analytics.durationSec)}
          </p>
        </div>
      </div>

      {/* Team A vs Team B Side Comparison */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
            Team Comparison ({teamASideKey === 'near' ? 'A = Near' : 'A = Far'})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)] items-center gap-2 bg-slate-50/40 px-3 py-2 text-[11px] font-extrabold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
            <span className="truncate text-left">{teamALabel}</span>
            <span className="text-center">Metric</span>
            <span className="truncate text-right">{teamBLabel}</span>
          </div>
          {comparisonRows.map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)] items-center gap-2 px-3 py-2.5"
            >
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {row.aVal}
              </span>
              <span className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {row.label}
              </span>
              <span className="text-right font-bold text-slate-900 dark:text-slate-100">
                {row.bVal}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Stroke Breakdown */}
      {strokeEntries.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Stroke Breakdown ({analytics.totalHits} hits)
          </h3>
          <div className="mt-2.5 space-y-2">
            {strokeEntries
              .sort((a, b) => b[1] - a[1])
              .map(([stroke, count]) => {
                const pct =
                  totalStrokeCount > 0
                    ? Math.round((count / totalStrokeCount) * 100)
                    : 0;
                return (
                  <div key={stroke} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {stroke}
                      </span>
                      <span className="font-bold text-slate-600 dark:text-slate-300">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* Rally Outcomes */}
      {outcomeEntries.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Rally Outcomes
          </h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {outcomeEntries.map(([outcome, count]) => (
              <span
                key={outcome}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {outcome}: <strong className="font-extrabold">{count}</strong>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Segmented Rallies Preview */}
      {analytics.rallies.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Rallies ({analytics.rallies.length})
            </h3>
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {analytics.rallies.map((r) => (
              <div
                key={r.rallyId}
                className="flex items-center justify-between gap-2 px-3.5 py-2"
              >
                <div>
                  <span className="font-extrabold text-slate-900 dark:text-slate-100">
                    #{r.rallyId}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    {r.durationSec.toFixed(1)}s · {r.shotCount} shots
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {r.maxSpeedKmh > 0 && (
                    <span className="font-semibold text-sky-600 dark:text-sky-400">
                      {r.maxSpeedKmh.toFixed(0)} km/h
                    </span>
                  )}
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {r.outcome || r.lastCall || 'In Play'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
