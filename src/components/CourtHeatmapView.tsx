import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Flame, Image as ImageIcon, Layers, MapPin, X } from 'lucide-react';
import {
  DEFAULT_HEATMAP_BOUNDS,
  computeEventDensityGrid,
  getSideTeamLabel,
  intensityToInfernoRgba,
  resolveEventHitterTeam,
} from '../lib/courtHeatmapMath';
import { ITF_COURT } from '../lib/courtSightSchema';
import type {
  CourtCallVerdict,
  CourtPointEvent,
  CourtSide,
  CourtSightMatchAnalytics,
} from '../types';

type HeatmapLayerMode = 'combined' | 'coverage' | 'bounces' | 'hits';
type SideFilter = 'all' | 'teamA' | 'teamB';
type CallFilter = 'all' | CourtCallVerdict;
type DisplayMode = 'interactive' | 'png';

function formatTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function CourtHeatmapView({
  analytics,
  teamANames,
  teamBNames,
  canFlipSides = false,
  flipping = false,
  onFlipNearSide,
}: {
  analytics: CourtSightMatchAnalytics;
  teamANames: readonly string[];
  teamBNames: readonly string[];
  canFlipSides?: boolean;
  flipping?: boolean;
  onFlipNearSide?: () => void;
}) {
  const hasPoints = analytics.courtPoints.length > 0;
  const hasCoverageGrid = Boolean(analytics.heatmaps?.playerCoverage);
  const hasInteractiveData = hasPoints || hasCoverageGrid;
  const hasPngImage = Boolean(analytics.heatmapImageDataUrl);

  const [displayMode, setDisplayMode] = useState<DisplayMode>(() =>
    hasInteractiveData ? 'interactive' : 'png'
  );
  const [layerMode, setLayerMode] = useState<HeatmapLayerMode>(() =>
    hasCoverageGrid && hasPoints
      ? 'combined'
      : hasCoverageGrid
      ? 'coverage'
      : 'bounces'
  );
  const [sideFilter, setSideFilter] = useState<SideFilter>('all');
  const [callFilter, setCallFilter] = useState<CallFilter>('all');
  const [showMarkers, setShowMarkers] = useState(true);
  const [showDensity, setShowDensity] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<CourtPointEvent | null>(
    null
  );
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!hasInteractiveData && hasPngImage) {
      setDisplayMode('png');
    } else if (hasInteractiveData && !hasPngImage) {
      setDisplayMode('interactive');
    }
  }, [hasInteractiveData, hasPngImage]);

  const bounds = analytics.heatmaps?.bounds ?? DEFAULT_HEATMAP_BOUNDS;
  const gridCols = analytics.heatmaps?.gridCols ?? ITF_COURT.defaultGridCols;
  const gridRows = analytics.heatmaps?.gridRows ?? ITF_COURT.defaultGridRows;

  const totalWidth = bounds.xMax - bounds.xMin;
  const totalHeight = bounds.yMax - bounds.yMin;

  const nearSideInfo = getSideTeamLabel(
    'near',
    analytics.nearSideTeam,
    teamANames,
    teamBNames
  );
  const farSideInfo = getSideTeamLabel(
    'far',
    analytics.nearSideTeam,
    teamANames,
    teamBNames
  );

  const hasChangeovers =
    Boolean(analytics.changeoverTimesSec && analytics.changeoverTimesSec.length > 0);
  const teamANamesStr = teamANames.join(' & ') || 'Team A';
  const teamBNamesStr = teamBNames.join(' & ') || 'Team B';

  const filteredMarkers = useMemo(() => {
    if (layerMode === 'coverage') {
      return [];
    }
    return analytics.courtPoints.filter((pt) => {
      if (layerMode === 'bounces' || layerMode === 'combined') {
        if (pt.type !== 'BOUNCE') return false;
      } else if (layerMode === 'hits') {
        if (pt.type !== 'HIT') return false;
      }
      if (sideFilter !== 'all') {
        const ptTeam = resolveEventHitterTeam(
          pt,
          analytics.nearSideTeam,
          analytics.changeoverTimesSec
        );
        if (sideFilter === 'teamA' && ptTeam !== 'A') return false;
        if (sideFilter === 'teamB' && ptTeam !== 'B') return false;
      }
      if (
        (layerMode === 'bounces' || layerMode === 'combined') &&
        callFilter !== 'all' &&
        pt.call !== callFilter
      ) {
        return false;
      }
      return true;
    });
  }, [
    analytics.courtPoints,
    analytics.nearSideTeam,
    analytics.changeoverTimesSec,
    layerMode,
    sideFilter,
    callFilter,
  ]);

  const densityGrid = useMemo(() => {
    if (!showDensity) return null;

    if (
      (layerMode === 'coverage' || layerMode === 'combined') &&
      analytics.heatmaps?.playerCoverage &&
      !hasChangeovers
    ) {
      const cov = analytics.heatmaps.playerCoverage;
      if (sideFilter === 'all') return cov.all;
      const targetCourtSide: CourtSide =
        (sideFilter === 'teamA' && analytics.nearSideTeam === 'A') ||
        (sideFilter === 'teamB' && analytics.nearSideTeam === 'B')
          ? 'near'
          : 'far';
      return targetCourtSide === 'near' ? cov.near : cov.far;
    }

    if (
      (layerMode === 'coverage' || layerMode === 'combined') &&
      analytics.heatmaps?.playerCoverage &&
      hasChangeovers &&
      sideFilter === 'all'
    ) {
      return analytics.heatmaps.playerCoverage.all;
    }

    if (filteredMarkers.length > 0) {
      return computeEventDensityGrid(
        filteredMarkers,
        bounds,
        gridCols,
        gridRows,
        1.65
      );
    }

    return null;
  }, [
    showDensity,
    layerMode,
    analytics.heatmaps,
    analytics.nearSideTeam,
    hasChangeovers,
    sideFilter,
    filteredMarkers,
    bounds,
    gridCols,
    gridRows,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || displayMode !== 'interactive') return;

    const scale = 8;
    const targetW = gridCols * scale;
    const targetH = gridRows * scale;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, targetW, targetH);

    if (!densityGrid || densityGrid.length !== gridCols * gridRows) return;

    const offscreen = document.createElement('canvas');
    offscreen.width = gridCols;
    offscreen.height = gridRows;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return;

    const imgData = offCtx.createImageData(gridCols, gridRows);
    for (let i = 0; i < densityGrid.length; i += 1) {
      const [r, g, b, a] = intensityToInfernoRgba(densityGrid[i]);
      const base = i * 4;
      imgData.data[base] = r;
      imgData.data[base + 1] = g;
      imgData.data[base + 2] = b;
      imgData.data[base + 3] = a;
    }
    offCtx.putImageData(imgData, 0, 0);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, 0, 0, targetW, targetH);
  }, [densityGrid, gridCols, gridRows, displayMode]);

  const markerCounts = useMemo(() => {
    let inCount = 0;
    let outCount = 0;
    let faultCount = 0;
    let hitCount = 0;
    for (const pt of filteredMarkers) {
      if (pt.type === 'HIT') {
        hitCount += 1;
      } else if (pt.call === 'IN') {
        inCount += 1;
      } else if (pt.call === 'FAULT') {
        faultCount += 1;
      } else {
        outCount += 1;
      }
    }
    return { inCount, outCount, faultCount, hitCount };
  }, [filteredMarkers]);

  return (
    <div className="space-y-3">
      {/* Display Mode Switcher (Interactive vs Legacy Coverage PNG) */}
      {hasInteractiveData && hasPngImage && (
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setDisplayMode('interactive')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
              displayMode === 'interactive'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Flame className="h-3.5 w-3.5 text-orange-500" />
            Interactive Court
          </button>
          <button
            type="button"
            onClick={() => setDisplayMode('png')}
            className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
              displayMode === 'png'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5 text-sky-500" />
            CourtSight Image
          </button>
        </div>
      )}

      {displayMode === 'interactive' && hasInteractiveData ? (
        <>
          {/* Layer & Filter Controls */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ...(hasCoverageGrid && hasPoints
                      ? [['combined', 'Coverage + Bounces'] as const]
                      : []),
                    ...(hasCoverageGrid
                      ? [['coverage', 'Player Coverage'] as const]
                      : []),
                    ...(hasPoints
                      ? [
                          ['bounces', 'Bounces'] as const,
                          ['hits', 'Shot Hits'] as const,
                        ]
                      : []),
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setLayerMode(id);
                      setSelectedEvent(null);
                    }}
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                      layerMode === id
                        ? 'bg-slate-900 text-white dark:bg-emerald-600'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {canFlipSides && onFlipNearSide && (
                <button
                  type="button"
                  disabled={flipping}
                  onClick={onFlipNearSide}
                  title="Swap which team is on Near vs Far side"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  Flip Sides
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Side / Team Filter */}
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['all', 'Both'],
                    ['teamA', teamANamesStr],
                    ['teamB', teamBNamesStr],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setSideFilter(id);
                      setSelectedEvent(null);
                    }}
                    className={`max-w-[120px] truncate rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                      sideFilter === id
                        ? 'bg-sky-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                    title={label}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Density / Markers toggles */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowDensity((p) => !p)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                    showDensity
                      ? 'bg-orange-500 text-white'
                      : 'bg-white text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700'
                  }`}
                >
                  <Flame className="h-3 w-3" />
                  Heat
                </button>
                {layerMode !== 'coverage' && hasPoints && (
                  <button
                    type="button"
                    onClick={() => setShowMarkers((p) => !p)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                      showMarkers
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700'
                    }`}
                  >
                    <MapPin className="h-3 w-3" />
                    Points
                  </button>
                )}
              </div>
            </div>

            {/* Call filter for bounce modes */}
            {(layerMode === 'bounces' || layerMode === 'combined') && hasPoints && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Call:
                </span>
                {(['all', 'IN', 'OUT', 'FAULT'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setCallFilter(c);
                      setSelectedEvent(null);
                    }}
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                      callFilter === c
                        ? c === 'IN'
                          ? 'bg-emerald-600 text-white'
                          : c === 'OUT'
                          ? 'bg-rose-600 text-white'
                          : c === 'FAULT'
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                  >
                    {c === 'all' ? 'All' : c}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2D ITF Court Canvas + SVG Overlay */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] p-2.5 shadow-sm">
            {/* Far Team Banner */}
            <div className="mb-1.5 flex items-center justify-between px-1 text-[11px]">
              <span className="rounded-md bg-slate-800 px-2 py-0.5 font-bold text-slate-300">
                FAR · Team {farSideInfo.team}: {farSideInfo.label}
              </span>
              <span className="font-semibold uppercase tracking-wider text-slate-400">
                {analytics.mode}
              </span>
            </div>

            <div
              className="relative mx-auto w-full max-w-[360px] overflow-hidden rounded-xl bg-[#162944]"
              style={{ aspectRatio: `${totalWidth} / ${totalHeight}` }}
            >
              {/* Base court surface rectangle */}
              <svg
                viewBox={`${bounds.xMin} ${bounds.yMin} ${totalWidth} ${totalHeight}`}
                className="absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <rect
                  x={bounds.xMin}
                  y={bounds.yMin}
                  width={totalWidth}
                  height={totalHeight}
                  fill="#173053"
                />
                <rect
                  x={0}
                  y={0}
                  width={ITF_COURT.widthDoublesM}
                  height={ITF_COURT.lengthM}
                  fill="#1d4ed8"
                />
              </svg>

              {/* Smooth Canvas Heatmap Layer */}
              <canvas
                ref={canvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />

              {/* Crisp ITF Court Lines + Interactive Point Markers */}
              <svg
                viewBox={`${bounds.xMin} ${bounds.yMin} ${totalWidth} ${totalHeight}`}
                className="absolute inset-0 h-full w-full"
                role="img"
                aria-label="2D ITF Tennis Court Heatmap"
              >
                {/* Outer doubles boundary */}
                <rect
                  x={0}
                  y={0}
                  width={ITF_COURT.widthDoublesM}
                  height={ITF_COURT.lengthM}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={0.14}
                />
                {/* Singles sidelines */}
                <line
                  x1={ITF_COURT.alleyWidthM}
                  y1={0}
                  x2={ITF_COURT.alleyWidthM}
                  y2={ITF_COURT.lengthM}
                  stroke="#ffffff"
                  strokeWidth={0.11}
                />
                <line
                  x1={ITF_COURT.widthDoublesM - ITF_COURT.alleyWidthM}
                  y1={0}
                  x2={ITF_COURT.widthDoublesM - ITF_COURT.alleyWidthM}
                  y2={ITF_COURT.lengthM}
                  stroke="#ffffff"
                  strokeWidth={0.11}
                />
                {/* Service lines */}
                <line
                  x1={ITF_COURT.alleyWidthM}
                  y1={ITF_COURT.farServiceYM}
                  x2={ITF_COURT.widthDoublesM - ITF_COURT.alleyWidthM}
                  y2={ITF_COURT.farServiceYM}
                  stroke="#ffffff"
                  strokeWidth={0.11}
                />
                <line
                  x1={ITF_COURT.alleyWidthM}
                  y1={ITF_COURT.nearServiceYM}
                  x2={ITF_COURT.widthDoublesM - ITF_COURT.alleyWidthM}
                  y2={ITF_COURT.nearServiceYM}
                  stroke="#ffffff"
                  strokeWidth={0.11}
                />
                {/* Center service line */}
                <line
                  x1={ITF_COURT.centerXM}
                  y1={ITF_COURT.farServiceYM}
                  x2={ITF_COURT.centerXM}
                  y2={ITF_COURT.nearServiceYM}
                  stroke="#ffffff"
                  strokeWidth={0.11}
                />
                {/* Center marks */}
                <line
                  x1={ITF_COURT.centerXM}
                  y1={0}
                  x2={ITF_COURT.centerXM}
                  y2={0.3}
                  stroke="#ffffff"
                  strokeWidth={0.11}
                />
                <line
                  x1={ITF_COURT.centerXM}
                  y1={ITF_COURT.lengthM - 0.3}
                  x2={ITF_COURT.centerXM}
                  y2={ITF_COURT.lengthM}
                  stroke="#ffffff"
                  strokeWidth={0.11}
                />
                {/* Net */}
                <line
                  x1={-0.45}
                  y1={ITF_COURT.netYM}
                  x2={ITF_COURT.widthDoublesM + 0.45}
                  y2={ITF_COURT.netYM}
                  stroke="#e2e8f0"
                  strokeWidth={0.16}
                  strokeDasharray="0.35 0.25"
                />

                {/* Event Markers */}
                {showMarkers &&
                  filteredMarkers.map((pt, idx) => {
                    const isSelected = selectedEvent === pt;
                    if (pt.type === 'HIT') {
                      return (
                        <circle
                          key={`h-${idx}-${pt.t}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={isSelected ? 0.36 : 0.24}
                          fill="#38bdf8"
                          stroke="#082f49"
                          strokeWidth={0.08}
                          className="cursor-pointer"
                          onClick={() => setSelectedEvent(pt)}
                        />
                      );
                    }
                    if (pt.call === 'IN') {
                      return (
                        <circle
                          key={`b-${idx}-${pt.t}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={isSelected ? 0.38 : 0.26}
                          fill="#22c55e"
                          stroke="#052e16"
                          strokeWidth={0.09}
                          className="cursor-pointer"
                          onClick={() => setSelectedEvent(pt)}
                        />
                      );
                    }
                    if (pt.call === 'FAULT') {
                      const d = isSelected ? 0.4 : 0.28;
                      return (
                        <polygon
                          key={`b-${idx}-${pt.t}`}
                          points={`${pt.x},${pt.y - d} ${pt.x + d},${pt.y} ${pt.x},${pt.y + d} ${pt.x - d},${pt.y}`}
                          fill="#f59e0b"
                          stroke="#ffffff"
                          strokeWidth={0.07}
                          className="cursor-pointer"
                          onClick={() => setSelectedEvent(pt)}
                        />
                      );
                    }
                    // OUT cross
                    const s = isSelected ? 0.32 : 0.23;
                    return (
                      <g
                        key={`b-${idx}-${pt.t}`}
                        className="cursor-pointer"
                        onClick={() => setSelectedEvent(pt)}
                      >
                        <circle cx={pt.x} cy={pt.y} r={0.34} fill="transparent" />
                        <line
                          x1={pt.x - s}
                          y1={pt.y - s}
                          x2={pt.x + s}
                          y2={pt.y + s}
                          stroke="#ef4444"
                          strokeWidth={0.14}
                          strokeLinecap="round"
                        />
                        <line
                          x1={pt.x + s}
                          y1={pt.y - s}
                          x2={pt.x - s}
                          y2={pt.y + s}
                          stroke="#ef4444"
                          strokeWidth={0.14}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  })}
              </svg>
            </div>

            {/* Near Team Banner */}
            <div className="mt-1.5 flex items-center justify-between px-1 text-[11px]">
              <span className="rounded-md bg-emerald-950/80 px-2 py-0.5 font-bold text-emerald-300 ring-1 ring-emerald-700/60">
                NEAR · Team {nearSideInfo.team}: {nearSideInfo.label}
              </span>
              <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-300">
                {markerCounts.inCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    IN ({markerCounts.inCount})
                  </span>
                )}
                {markerCounts.outCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    OUT ({markerCounts.outCount})
                  </span>
                )}
                {markerCounts.faultCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    FLT ({markerCounts.faultCount})
                  </span>
                )}
                {markerCounts.hitCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-sky-400" />
                    Hits ({markerCounts.hitCount})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Selected Point Inspector */}
          {selectedEvent ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs dark:border-sky-800/70 dark:bg-sky-950/40">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                  <span>{selectedEvent.type === 'HIT' ? 'Shot Hit' : 'Ball Bounce'}</span>
                  {selectedEvent.call && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white ${
                        selectedEvent.call === 'IN'
                          ? 'bg-emerald-600'
                          : selectedEvent.call === 'FAULT'
                          ? 'bg-amber-500'
                          : 'bg-rose-600'
                      }`}
                    >
                      {selectedEvent.call}
                    </span>
                  )}
                  {selectedEvent.stroke && (
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {selectedEvent.stroke}
                    </span>
                  )}
                  {selectedEvent.speedKmh ? (
                    <span className="text-sky-700 dark:text-sky-300">
                      {selectedEvent.speedKmh.toFixed(0)} km/h
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {formatTimestamp(selectedEvent.t)} ·{' '}
                  {selectedEvent.type === 'BOUNCE'
                    ? `Landed ${selectedEvent.side === 'near' ? 'Near' : 'Far'} end · Hit by Team ${resolveEventHitterTeam(
                        selectedEvent,
                        analytics.nearSideTeam,
                        analytics.changeoverTimesSec
                      )}`
                    : `${selectedEvent.side === 'near' ? 'Near' : 'Far'} end · Team ${resolveEventHitterTeam(
                        selectedEvent,
                        analytics.nearSideTeam,
                        analytics.changeoverTimesSec
                      )}`}{' '}
                  · ({selectedEvent.x.toFixed(2)}m, {selectedEvent.y.toFixed(2)}m)
                  {selectedEvent.marginCm !== undefined
                    ? ` · Margin ${selectedEvent.marginCm >= 0 ? '+' : ''}${selectedEvent.marginCm.toFixed(1)} cm`
                    : ''}
                </p>
                {selectedEvent.type === 'BOUNCE' &&
                  selectedEvent.marginCm !== undefined &&
                  analytics.quality &&
                  (() => {
                    const sideErr =
                      selectedEvent.side === 'near'
                        ? analytics.quality.nearBaselineErrCm
                        : analytics.quality.farBaselineErrCm;
                    if (sideErr > 0 && Math.abs(selectedEvent.marginCm) < sideErr) {
                      return (
                        <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          Close call: within ±{sideErr.toFixed(0)} cm{' '}
                          {selectedEvent.side}-end homography uncertainty
                        </p>
                      );
                    }
                    return null;
                  })()}
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Clear selected point"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Layers className="h-3.5 w-3.5" />
              {showMarkers && filteredMarkers.length > 0
                ? 'Tap any bounce or hit marker to inspect speed, call & court coordinates.'
                : 'Showing court heatmap density.'}
            </p>
          )}
        </>
      ) : hasPngImage && analytics.heatmapImageDataUrl ? (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 dark:border-slate-800"
          >
            <img
              src={analytics.heatmapImageDataUrl}
              alt="CourtSight 2D Court Heatmap"
              className="mx-auto max-h-[520px] w-full object-contain"
            />
          </button>
          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            Tap image to view full size.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          No heatmap points or image found in this import.
        </div>
      )}

      {lightboxOpen && analytics.heatmapImageDataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close heatmap image"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={analytics.heatmapImageDataUrl}
            alt="CourtSight 2D Court Heatmap Full"
            className="max-h-[90vh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
