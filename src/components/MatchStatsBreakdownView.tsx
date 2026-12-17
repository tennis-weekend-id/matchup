import { useMemo } from 'react';
import {
  Activity,
  BarChart2,
  Crosshair,
  Gauge,
  ShieldCheck,
  Target,
  Timer,
  Zap,
} from 'lucide-react';
import { computeTeamProStatsFromAnalytics } from '../lib/courtProStats';
import {
  formatChangeoverTimestamps,
  getSideTeamLabel,
} from '../lib/courtHeatmapMath';
import type { CourtSightMatchAnalytics } from '../types';

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '--';
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

function pctLabel(part: number, total: number): string {
  if (total <= 0) return '--';
  return `${Math.round((100 * part) / total)}%`;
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
  const teamStats = useMemo(
    () => analytics.teamStats ?? computeTeamProStatsFromAnalytics(analytics),
    [analytics]
  );
  const teamAStats = teamStats.A;
  const teamBStats = teamStats.B;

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

  const hasChangeovers =
    Boolean(analytics.changeoverTimesSec && analytics.changeoverTimesSec.length > 0);
  const hasChangeoverMovement =
    !hasChangeovers || Boolean(analytics.movementBuckets && analytics.movementBuckets.length > 0);
  const strokeEntries = Object.entries(analytics.strokeBreakdown).filter(
    ([, count]) => count > 0
  );
  const totalStrokeCount = strokeEntries.reduce((sum, [, c]) => sum + c, 0);
  const outcomeEntries = Object.entries(analytics.outcomeBreakdown).filter(
    ([, count]) => count > 0
  );

  const quality = analytics.quality;
  const tactical = analytics.tactical;

  const comparisonRows: Array<{
    label: string;
    aVal: string;
    bVal: string;
  }> = [
    {
      label: 'Total Shots',
      aVal: String(teamAStats.totalShots),
      bVal: String(teamBStats.totalShots),
    },
    {
      label: 'Shot Accuracy (IN%)',
      aVal:
        teamAStats.shotsIn + teamAStats.shotsOut > 0
          ? `${teamAStats.shotInPct.toFixed(1)}% (${teamAStats.shotsIn}/${
              teamAStats.shotsIn + teamAStats.shotsOut
            })`
          : '--',
      bVal:
        teamBStats.shotsIn + teamBStats.shotsOut > 0
          ? `${teamBStats.shotInPct.toFixed(1)}% (${teamBStats.shotsIn}/${
              teamBStats.shotsIn + teamBStats.shotsOut
            })`
          : '--',
    },
    {
      label: 'Winners / Out Errors',
      aVal: `${teamAStats.winners}W / ${teamAStats.errorsOut}E`,
      bVal: `${teamBStats.winners}W / ${teamBStats.errorsOut}E`,
    },
    {
      label: 'Serve Accuracy',
      aVal:
        teamAStats.servesIn + teamAStats.servesFault > 0
          ? `${teamAStats.serveInPct.toFixed(0)}% (${teamAStats.servesIn}/${
              teamAStats.servesIn + teamAStats.servesFault
            })`
          : '--',
      bVal:
        teamBStats.servesIn + teamBStats.servesFault > 0
          ? `${teamBStats.serveInPct.toFixed(0)}% (${teamBStats.servesIn}/${
              teamBStats.servesIn + teamBStats.servesFault
            })`
          : '--',
    },
    {
      label: 'Aces / Double Faults',
      aVal: `${teamAStats.aces} / ${teamAStats.doubleFaults}`,
      bVal: `${teamBStats.aces} / ${teamBStats.doubleFaults}`,
    },
    {
      label: 'Avg / Max Serve Speed',
      aVal:
        teamAStats.maxServeSpeedKmh > 0
          ? `${teamAStats.avgServeSpeedKmh.toFixed(0)} / ${teamAStats.maxServeSpeedKmh.toFixed(
              0
            )} km/h`
          : '--',
      bVal:
        teamBStats.maxServeSpeedKmh > 0
          ? `${teamBStats.avgServeSpeedKmh.toFixed(0)} / ${teamBStats.maxServeSpeedKmh.toFixed(
              0
            )} km/h`
          : '--',
    },
    {
      label: 'Avg / Max Shot Speed',
      aVal:
        teamAStats.maxShotSpeedKmh > 0
          ? `${teamAStats.avgShotSpeedKmh.toFixed(0)} / ${teamAStats.maxShotSpeedKmh.toFixed(
              0
            )} km/h`
          : '--',
      bVal:
        teamBStats.maxShotSpeedKmh > 0
          ? `${teamBStats.avgShotSpeedKmh.toFixed(0)} / ${teamBStats.maxShotSpeedKmh.toFixed(
              0
            )} km/h`
          : '--',
    },
    {
      label: 'Crosscourt / DTL',
      aVal:
        teamAStats.crosscourtShots + teamAStats.downTheLineShots > 0
          ? `${teamAStats.crosscourtShots} / ${teamAStats.downTheLineShots}`
          : '--',
      bVal:
        teamBStats.crosscourtShots + teamBStats.downTheLineShots > 0
          ? `${teamBStats.crosscourtShots} / ${teamBStats.downTheLineShots}`
          : '--',
    },
    {
      label: 'Distance Run',
      aVal: hasChangeoverMovement ? `${teamAStats.distanceRunM.toFixed(1)} m` : '--',
      bVal: hasChangeoverMovement ? `${teamBStats.distanceRunM.toFixed(1)} m` : '--',
    },
    {
      label: 'Peak Sprint',
      aVal: hasChangeoverMovement ? `${teamAStats.maxSprintKmh.toFixed(1)} km/h` : '--',
      bVal: hasChangeoverMovement ? `${teamBStats.maxSprintKmh.toFixed(1)} km/h` : '--',
    },
    {
      label: 'Net Approach',
      aVal: hasChangeoverMovement ? `${teamAStats.netApproachPct.toFixed(1)}%` : '--',
      bVal: hasChangeoverMovement ? `${teamBStats.netApproachPct.toFixed(1)}%` : '--',
    },
    {
      label: 'Avg Depth from Baseline',
      aVal: hasChangeoverMovement
        ? `${teamAStats.avgDepthFromBaselineM.toFixed(2)} m`
        : '--',
      bVal: hasChangeoverMovement
        ? `${teamBStats.avgDepthFromBaselineM.toFixed(2)} m`
        : '--',
    },
  ];

  // Aggregate serve & placement across both sides for clean match-wide tactical cards
  const srvNear = tactical?.servePlacement.near;
  const srvFar = tactical?.servePlacement.far;
  const totalDeuce = (srvNear?.deuceTotal ?? 0) + (srvFar?.deuceTotal ?? 0);
  const totalDeuceIn = (srvNear?.deuceIn ?? 0) + (srvFar?.deuceIn ?? 0);
  const totalAd = (srvNear?.adTotal ?? 0) + (srvFar?.adTotal ?? 0);
  const totalAdIn = (srvNear?.adIn ?? 0) + (srvFar?.adIn ?? 0);
  const totalT = (srvNear?.t ?? 0) + (srvFar?.t ?? 0);
  const totalBody = (srvNear?.body ?? 0) + (srvFar?.body ?? 0);
  const totalWide = (srvNear?.wide ?? 0) + (srvFar?.wide ?? 0);
  const totalSrvTargets = totalT + totalBody + totalWide;

  const bzNear = tactical?.bounceZones.near;
  const bzFar = tactical?.bounceZones.far;
  const totalShort = (bzNear?.short ?? 0) + (bzFar?.short ?? 0);
  const totalMid = (bzNear?.mid ?? 0) + (bzFar?.mid ?? 0);
  const totalDeep = (bzNear?.deep ?? 0) + (bzFar?.deep ?? 0);
  const totalDepthBounces = totalShort + totalMid + totalDeep;

  const dirNear = tactical?.shotDirections.near;
  const dirFar = tactical?.shotDirections.far;
  const totalCross = (dirNear?.crosscourt ?? 0) + (dirFar?.crosscourt ?? 0);
  const totalDtl = (dirNear?.downTheLine ?? 0) + (dirFar?.downTheLine ?? 0);
  const totalDirections = totalCross + totalDtl;

  const rd = tactical?.rallyDistribution;
  const rallyBuckets = rd
    ? [
        { label: '1–2', count: rd.len1_2 },
        { label: '3–5', count: rd.len3_5 },
        { label: '6–9', count: rd.len6_9 },
        { label: '10+', count: rd.len10Plus },
      ]
    : [];
  const maxBucket = Math.max(1, ...rallyBuckets.map((b) => b.count));

  return (
    <div className="space-y-4">
      {/* Data Confidence & Calibration Uncertainty Banner */}
      {quality && (
        <section className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">
              <ShieldCheck
                className={`h-4 w-4 ${
                  quality.trustGrade === 'HIGH'
                    ? 'text-emerald-500'
                    : quality.trustGrade === 'MEDIUM'
                    ? 'text-amber-500'
                    : 'text-rose-500'
                }`}
              />
              <span>Tracking Confidence: {quality.trustScore}/100</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                  quality.trustGrade === 'HIGH'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : quality.trustGrade === 'MEDIUM'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                }`}
              >
                {quality.trustGrade}
              </span>
            </div>
            {analytics.ballKalmanCoveragePct !== undefined && (
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Ball {analytics.ballKalmanCoveragePct.toFixed(0)}% tracked
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            Line uncertainty: Near ±{quality.nearBaselineErrCm.toFixed(0)} cm ·
            Far ±{quality.farBaselineErrCm.toFixed(0)} cm
            {quality.closeCallCount > 0
              ? ` · ${quality.closeCallCount} close call(s)`
              : ''}
          </p>
          {quality.warnings.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-[10px] text-amber-800 dark:text-amber-300">
              {quality.warnings.map((w, idx) => (
                <li key={idx}>• {w}</li>
              ))}
            </ul>
          )}
        </section>
      )}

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
            Shot Speed (Avg Flight)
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

      {/* Tactical Placement: Serve & Depth & Direction */}
      {(totalDeuce + totalAd > 0 || totalDepthBounces > 0 || totalDirections > 0) && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            <Crosshair className="h-3.5 w-3.5 text-sky-500" />
            Shot &amp; Serve Placement
          </h3>

          {totalDeuce + totalAd > 0 && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Deuce Serves
                  </span>
                  <p className="font-extrabold text-slate-900 dark:text-slate-100">
                    {pctLabel(totalDeuceIn, totalDeuce)}{' '}
                    <span className="text-[11px] font-semibold text-slate-500">
                      ({totalDeuceIn}/{totalDeuce})
                    </span>
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Ad Serves
                  </span>
                  <p className="font-extrabold text-slate-900 dark:text-slate-100">
                    {pctLabel(totalAdIn, totalAd)}{' '}
                    <span className="text-[11px] font-semibold text-slate-500">
                      ({totalAdIn}/{totalAd})
                    </span>
                  </p>
                </div>
              </div>
              {totalSrvTargets > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-bold text-slate-500">
                    <span>Wide {pctLabel(totalWide, totalSrvTargets)}</span>
                    <span>Body {pctLabel(totalBody, totalSrvTargets)}</span>
                    <span>T {pctLabel(totalT, totalSrvTargets)}</span>
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className="bg-sky-500"
                      style={{ width: `${(100 * totalWide) / totalSrvTargets}%` }}
                    />
                    <div
                      className="bg-amber-500"
                      style={{ width: `${(100 * totalBody) / totalSrvTargets}%` }}
                    />
                    <div
                      className="bg-emerald-500"
                      style={{ width: `${(100 * totalT) / totalSrvTargets}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {totalDepthBounces > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Bounce Depth (IN)</span>
                <span>
                  Short {pctLabel(totalShort, totalDepthBounces)} · Mid{' '}
                  {pctLabel(totalMid, totalDepthBounces)} · Deep{' '}
                  {pctLabel(totalDeep, totalDepthBounces)}
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="bg-amber-400"
                  style={{ width: `${(100 * totalShort) / totalDepthBounces}%` }}
                />
                <div
                  className="bg-sky-500"
                  style={{ width: `${(100 * totalMid) / totalDepthBounces}%` }}
                />
                <div
                  className="bg-emerald-500"
                  style={{ width: `${(100 * totalDeep) / totalDepthBounces}%` }}
                />
              </div>
            </div>
          )}

          {totalDirections > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Rally Shot Direction</span>
                <span>
                  Crosscourt {pctLabel(totalCross, totalDirections)} ({totalCross}) ·
                  Down the Line {pctLabel(totalDtl, totalDirections)} ({totalDtl})
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="bg-indigo-500"
                  style={{ width: `${(100 * totalCross) / totalDirections}%` }}
                />
                <div
                  className="bg-rose-500"
                  style={{ width: `${(100 * totalDtl) / totalDirections}%` }}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Rally Length Distribution */}
      {rd && analytics.totalRallies > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <BarChart2 className="h-3.5 w-3.5 text-violet-500" />
              Rally Length Distribution
            </h3>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Best {rd.longestRallyShots} shots ({rd.longestRallySec.toFixed(1)}s)
              {rd.activePlayPct > 0 ? ` · ${rd.activePlayPct.toFixed(0)}% active` : ''}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {rallyBuckets.map((b) => (
              <div key={b.label} className="flex flex-col items-center gap-1">
                <div className="flex h-14 w-full items-end rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <div
                    className="w-full rounded bg-violet-500 transition-all"
                    style={{
                      height: `${Math.max(
                        b.count > 0 ? 12 : 0,
                        Math.round((b.count / maxBucket) * 100)
                      )}%`,
                    }}
                  />
                </div>
                <span className="text-[11px] font-extrabold text-slate-900 dark:text-slate-100">
                  {b.count}
                </span>
                <span className="text-[10px] font-semibold text-slate-400">
                  {b.label} shots
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Team A vs Team B Individual / Team Comparison */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
            {analytics.mode === 'doubles'
              ? `Team Comparison (${teamASideKey === 'near' ? 'A = Near' : 'A = Far'})`
              : `Individual Comparison (${teamASideKey === 'near' ? 'A = Near' : 'A = Far'})`}
          </h3>
          {hasChangeovers && (
            <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300">
              Changeover-adjusted at{' '}
              {formatChangeoverTimestamps(analytics.changeoverTimesSec)}
              {!hasChangeoverMovement
                ? ' · Re-export from CourtSight v2 to split movement across ends.'
                : '.'}
            </p>
          )}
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
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-800">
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
