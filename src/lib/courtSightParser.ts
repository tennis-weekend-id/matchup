import {
  COURTSIGHT_MAX_EVENTS,
  COURTSIGHT_MAX_HEATMAP_IMAGE_CHARS,
  COURTSIGHT_SCHEMA_ID,
  COURTSIGHT_SCHEMA_VERSION,
  ITF_COURT,
  type CourtSightExportV1,
} from './courtSightSchema';
import { computeScaledDimensions } from './imageUpload';
import type {
  CourtCallVerdict,
  CourtCoverageHeatmaps,
  CourtPointEvent,
  CourtSide,
  CourtSightMatchAnalytics,
  CourtSightRallySummary,
  CourtSightSideStats,
} from '../types';

export type ParsedCourtSightPayload = Omit<
  CourtSightMatchAnalytics,
  'matchId' | 'meetId' | 'importedAt' | 'importedBy' | 'nearSideTeam'
>;

export interface ParsedCourtSightImport {
  payload: ParsedCourtSightPayload;
  warnings: string[];
  detectedFiles: string[];
}

function toFiniteNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toOptionalFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function normalizeStrokeBreakdown(raw: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const num = Math.max(0, Math.round(toFiniteNumber(v, 0)));
    if (k.trim()) result[k] = num;
  }
  return result;
}

function normalizeOutcomeBreakdown(raw: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const num = Math.max(0, Math.round(toFiniteNumber(v, 0)));
    if (k.trim() && num > 0) result[k] = num;
  }
  return result;
}

function normalizeSideStats(raw: unknown): CourtSightSideStats {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    framesTracked: Math.max(0, Math.round(toFiniteNumber(obj.frames_tracked, 0))),
    distanceRunM: roundTo(Math.max(0, toFiniteNumber(obj.distance_run_m, 0)), 1),
    maxSprintKmh: roundTo(Math.max(0, toFiniteNumber(obj.max_sprint_kmh, 0)), 1),
    netApproachPct: roundTo(Math.max(0, toFiniteNumber(obj.net_approach_pct, 0)), 1),
    avgDepthFromBaselineM: roundTo(
      toFiniteNumber(obj.avg_depth_from_baseline_m, 0),
      2
    ),
    totalShots: Math.max(0, Math.round(toFiniteNumber(obj.total_shots, 0))),
    avgShotSpeedKmh: roundTo(
      Math.max(0, toFiniteNumber(obj.avg_shot_speed_kmh, 0)),
      1
    ),
    maxShotSpeedKmh: roundTo(
      Math.max(0, toFiniteNumber(obj.max_shot_speed_kmh, 0)),
      1
    ),
    strokeBreakdown: normalizeStrokeBreakdown(obj.stroke_breakdown),
  };
}

function inferCourtSide(playerLabel: unknown, sideField: unknown, y: number): CourtSide {
  if (sideField === 'near' || sideField === 'far') return sideField;
  const label = typeof playerLabel === 'string' ? playerLabel : '';
  if (label.startsWith('Player_Near') || label === 'Near_Court') return 'near';
  if (label.startsWith('Player_Far') || label === 'Far_Court') return 'far';
  return y >= ITF_COURT.netYM ? 'near' : 'far';
}

function normalizeCallVerdict(val: unknown): CourtCallVerdict | undefined {
  if (typeof val !== 'string') return undefined;
  const upper = val.trim().toUpperCase();
  if (upper === 'IN' || upper === 'OUT' || upper === 'FAULT') {
    return upper;
  }
  return undefined;
}

function normalizeCourtEvent(raw: Record<string, unknown>): CourtPointEvent | null {
  const x = toOptionalFiniteNumber(raw.x ?? raw.court_x);
  const y = toOptionalFiniteNumber(raw.y ?? raw.court_y);
  if (x === undefined || y === undefined) return null;
  // Filter clearly corrupted coordinates far outside padded court range
  if (x < -12 || x > ITF_COURT.widthDoublesM + 12 || y < -15 || y > ITF_COURT.lengthM + 15) {
    return null;
  }
  const rawType = String(raw.type ?? raw.event_type ?? '').toUpperCase();
  const type: 'HIT' | 'BOUNCE' = rawType === 'HIT' ? 'HIT' : 'BOUNCE';
  const t = roundTo(Math.max(0, toFiniteNumber(raw.t ?? raw.time_sec, 0)), 2);
  const side = inferCourtSide(raw.player, raw.side, y);

  const event: CourtPointEvent = {
    t,
    type,
    side,
    x: roundTo(x, 3),
    y: roundTo(y, 3),
  };

  const call = normalizeCallVerdict(raw.call);
  if (call) event.call = call;

  if (typeof raw.stroke === 'string' && raw.stroke.trim()) {
    event.stroke = raw.stroke.trim();
  }

  const speedKmh = toOptionalFiniteNumber(raw.speed_kmh ?? raw.speedKmh);
  if (speedKmh !== undefined && speedKmh > 0) {
    event.speedKmh = roundTo(speedKmh, 1);
  }

  const marginCm = toOptionalFiniteNumber(raw.margin_cm ?? raw.marginCm);
  if (type === 'BOUNCE' && marginCm !== undefined) {
    event.marginCm = roundTo(marginCm, 1);
  }

  if (raw.is_serve === true || raw.is_serve === 'True' || raw.is_serve === 'true' || raw.isServe === true) {
    event.isServe = true;
  }

  return event;
}

export function downsampleCourtPoints(
  points: CourtPointEvent[],
  maxCount = COURTSIGHT_MAX_EVENTS
): CourtPointEvent[] {
  if (points.length <= maxCount) return points;
  const sampled: CourtPointEvent[] = [];
  const step = points.length / maxCount;
  for (let i = 0; i < maxCount; i += 1) {
    sampled.push(points[Math.floor(i * step)]);
  }
  return sampled;
}

function normalizeGridArray(arr: unknown, expectedLen: number): number[] {
  if (!Array.isArray(arr) || arr.length !== expectedLen) {
    return new Array<number>(expectedLen).fill(0);
  }
  return arr.map((v) => {
    const n = Math.round(toFiniteNumber(v, 0));
    return Math.min(100, Math.max(0, n));
  });
}

function normalizeHeatmaps(raw: CourtSightExportV1['heatmaps']): CourtCoverageHeatmaps | null {
  if (!raw || typeof raw !== 'object') return null;
  const gridCols = Math.max(1, Math.round(toFiniteNumber(raw.grid_cols, ITF_COURT.defaultGridCols)));
  const gridRows = Math.max(1, Math.round(toFiniteNumber(raw.grid_rows, ITF_COURT.defaultGridRows)));
  const expectedLen = gridCols * gridRows;
  if (!raw.player_coverage || !Array.isArray(raw.player_coverage.all)) {
    return null;
  }
  const all = normalizeGridArray(raw.player_coverage.all, expectedLen);
  const near = normalizeGridArray(raw.player_coverage.near, expectedLen);
  const far = normalizeGridArray(raw.player_coverage.far, expectedLen);

  if (all.every((v) => v === 0) && near.every((v) => v === 0) && far.every((v) => v === 0)) {
    return null;
  }

  return {
    gridCols,
    gridRows,
    bounds: {
      xMin: toFiniteNumber(raw.bounds?.x_min, -ITF_COURT.defaultPadXM),
      xMax: toFiniteNumber(raw.bounds?.x_max, ITF_COURT.widthDoublesM + ITF_COURT.defaultPadXM),
      yMin: toFiniteNumber(raw.bounds?.y_min, -ITF_COURT.defaultPadYM),
      yMax: toFiniteNumber(raw.bounds?.y_max, ITF_COURT.lengthM + ITF_COURT.defaultPadYM),
    },
    playerCoverage: {
      all,
      near,
      far,
    },
  };
}

function normalizeRallies(rawRallies: unknown): CourtSightRallySummary[] {
  if (!Array.isArray(rawRallies)) return [];
  const out: CourtSightRallySummary[] = [];
  for (const item of rawRallies.slice(0, 400)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    out.push({
      rallyId: Math.max(1, Math.round(toFiniteNumber(r.rally_id ?? r.rallyId, out.length + 1))),
      startSec: roundTo(Math.max(0, toFiniteNumber(r.start_sec ?? r.startSec, 0)), 2),
      endSec: roundTo(Math.max(0, toFiniteNumber(r.end_sec ?? r.endSec, 0)), 2),
      durationSec: roundTo(Math.max(0, toFiniteNumber(r.duration_sec ?? r.durationSec, 0)), 2),
      shotCount: Math.max(0, Math.round(toFiniteNumber(r.shot_count ?? r.shotCount, 0))),
      bounceCount: Math.max(0, Math.round(toFiniteNumber(r.bounce_count ?? r.bounceCount, 0))),
      lastCall: typeof r.last_call === 'string' ? r.last_call : typeof r.lastCall === 'string' ? r.lastCall : '',
      outcome: typeof r.outcome === 'string' ? r.outcome : 'In Play',
      maxSpeedKmh: roundTo(Math.max(0, toFiniteNumber(r.max_speed_kmh ?? r.maxSpeedKmh, 0)), 1),
    });
  }
  return out;
}

/**
 * Parses either standardized `matchup_export.json` (`courtsight.matchup.v1`) or
 * legacy `match_stats.json` into the canonical MatchUp analytics payload.
 */
export function parseCourtSightJson(jsonText: string): ParsedCourtSightPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('Selected JSON file is not valid JSON.');
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('CourtSight JSON must be an object.');
  }

  const obj = raw as Record<string, unknown>;

  // Standardized v1 schema (`matchup_export.json`)
  if (obj.schema === COURTSIGHT_SCHEMA_ID) {
    const data = obj as unknown as CourtSightExportV1;
    const version = toFiniteNumber(data.schema_version, 1);
    if (version > COURTSIGHT_SCHEMA_VERSION) {
      throw new Error(
        `Unsupported CourtSight export schema version (${version}). Please update MatchUp.`
      );
    }
    const s = data.summary ?? {};
    const m = data.match ?? {};
    const rawEvents = Array.isArray(data.events) ? data.events : [];
    const points = downsampleCourtPoints(
      rawEvents
        .map((e) => normalizeCourtEvent(e))
        .filter((e): e is CourtPointEvent => e !== null)
    );

    const modeStr = String(m.mode ?? 'singles').toLowerCase();
    const totalBounces = Math.max(0, Math.round(toFiniteNumber(s.total_bounces, 0)));
    const bouncesIn = Math.max(0, Math.round(toFiniteNumber(s.bounces_in, 0)));

    return {
      source: 'courtsight',
      schemaVersion: version,
      exportedAt: typeof data.exported_at === 'string' ? data.exported_at : undefined,
      mode: modeStr === 'doubles' ? 'doubles' : 'singles',
      nearHand: typeof m.near_hand === 'string' ? m.near_hand : undefined,
      farHand: typeof m.far_hand === 'string' ? m.far_hand : undefined,
      fps: toOptionalFiniteNumber(m.fps),
      totalFrames: toOptionalFiniteNumber(m.total_frames),
      durationSec: toOptionalFiniteNumber(m.duration_sec),
      ballRawCoveragePct: toOptionalFiniteNumber(m.ball_raw_coverage_pct),
      ballKalmanCoveragePct: toOptionalFiniteNumber(m.ball_kalman_coverage_pct),
      totalRallies: Math.max(0, Math.round(toFiniteNumber(s.total_rallies, 0))),
      avgRallyShots: roundTo(Math.max(0, toFiniteNumber(s.avg_rally_shots, 0)), 2),
      avgRallyDurationSec: roundTo(
        Math.max(0, toFiniteNumber(s.avg_rally_duration_sec, 0)),
        2
      ),
      totalBounces,
      bouncesIn,
      bouncesOut: Math.max(0, Math.round(toFiniteNumber(s.bounces_out, 0))),
      bouncesFault: Math.max(0, Math.round(toFiniteNumber(s.bounces_fault, 0))),
      inPercentage: roundTo(
        toFiniteNumber(
          s.in_percentage,
          totalBounces > 0 ? (100 * bouncesIn) / totalBounces : 0
        ),
        1
      ),
      servesCalled: Math.max(0, Math.round(toFiniteNumber(s.serves_called, 0))),
      servesIn: Math.max(0, Math.round(toFiniteNumber(s.serves_in, 0))),
      servesFault: Math.max(0, Math.round(toFiniteNumber(s.serves_fault, 0))),
      serveInPercentage: roundTo(Math.max(0, toFiniteNumber(s.serve_in_percentage, 0)), 1),
      totalHits: Math.max(0, Math.round(toFiniteNumber(s.total_hits, 0))),
      avgShotSpeedKmh: roundTo(Math.max(0, toFiniteNumber(s.avg_shot_speed_kmh, 0)), 1),
      maxShotSpeedKmh: roundTo(Math.max(0, toFiniteNumber(s.max_shot_speed_kmh, 0)), 1),
      avgServeSpeedKmh: roundTo(Math.max(0, toFiniteNumber(s.avg_serve_speed_kmh, 0)), 1),
      maxServeSpeedKmh: roundTo(Math.max(0, toFiniteNumber(s.max_serve_speed_kmh, 0)), 1),
      strokeBreakdown: normalizeStrokeBreakdown(s.stroke_breakdown),
      outcomeBreakdown: normalizeOutcomeBreakdown(s.outcome_breakdown),
      sides: {
        near: normalizeSideStats(data.sides?.near),
        far: normalizeSideStats(data.sides?.far),
      },
      heatmaps: normalizeHeatmaps(data.heatmaps),
      courtPoints: points,
      rallies: normalizeRallies(data.rallies),
      heatmapImageDataUrl: null,
      sourceFileNames: [],
    };
  }

  // Legacy `match_stats.json` fallback
  const looksLikeLegacyStats =
    'total_bounces' in obj ||
    'events_preview' in obj ||
    'player_stats' in obj ||
    'total_rallies' in obj;
  if (!looksLikeLegacyStats) {
    throw new Error(
      'JSON does not match CourtSight `matchup_export.json` or `match_stats.json` format.'
    );
  }

  const pstats =
    obj.player_stats && typeof obj.player_stats === 'object'
      ? (obj.player_stats as Record<string, unknown>)
      : {};
  const preview = Array.isArray(obj.events_preview)
    ? (obj.events_preview as Array<Record<string, unknown>>)
    : [];
  const points = downsampleCourtPoints(
    preview
      .map((e) => normalizeCourtEvent(e))
      .filter((e): e is CourtPointEvent => e !== null)
  );
  const fps = toOptionalFiniteNumber(obj.fps);
  const totalFrames = toOptionalFiniteNumber(obj.total_frames);
  const durationSec =
    fps && totalFrames && fps > 0 ? roundTo(totalFrames / fps, 2) : undefined;
  const totalBounces = Math.max(0, Math.round(toFiniteNumber(obj.total_bounces, 0)));
  const bouncesIn = Math.max(0, Math.round(toFiniteNumber(obj.bounces_in, 0)));

  return {
    source: 'courtsight',
    schemaVersion: COURTSIGHT_SCHEMA_VERSION,
    mode: String(obj.mode ?? 'singles').toLowerCase() === 'doubles' ? 'doubles' : 'singles',
    nearHand: typeof obj.near_hand === 'string' ? obj.near_hand : undefined,
    farHand: typeof obj.far_hand === 'string' ? obj.far_hand : undefined,
    fps,
    totalFrames,
    durationSec,
    ballRawCoveragePct: toOptionalFiniteNumber(obj.ball_raw_coverage_pct),
    ballKalmanCoveragePct: toOptionalFiniteNumber(obj.ball_kalman_coverage_pct),
    totalRallies: Math.max(0, Math.round(toFiniteNumber(obj.total_rallies, 0))),
    avgRallyShots: roundTo(Math.max(0, toFiniteNumber(obj.avg_rally_shots, 0)), 2),
    avgRallyDurationSec: roundTo(
      Math.max(0, toFiniteNumber(obj.avg_rally_duration_sec, 0)),
      2
    ),
    totalBounces,
    bouncesIn,
    bouncesOut: Math.max(0, Math.round(toFiniteNumber(obj.bounces_out, 0))),
    bouncesFault: Math.max(0, Math.round(toFiniteNumber(obj.bounces_fault, 0))),
    inPercentage: roundTo(
      toFiniteNumber(
        obj.in_percentage,
        totalBounces > 0 ? (100 * bouncesIn) / totalBounces : 0
      ),
      1
    ),
    servesCalled: Math.max(0, Math.round(toFiniteNumber(obj.serves_called, 0))),
    servesIn: Math.max(0, Math.round(toFiniteNumber(obj.serves_in, 0))),
    servesFault: Math.max(0, Math.round(toFiniteNumber(obj.serves_fault, 0))),
    serveInPercentage: roundTo(Math.max(0, toFiniteNumber(obj.serve_in_percentage, 0)), 1),
    totalHits: Math.max(0, Math.round(toFiniteNumber(obj.total_hits, 0))),
    avgShotSpeedKmh: roundTo(Math.max(0, toFiniteNumber(obj.avg_shot_speed_kmh, 0)), 1),
    maxShotSpeedKmh: roundTo(Math.max(0, toFiniteNumber(obj.max_shot_speed_kmh, 0)), 1),
    avgServeSpeedKmh: roundTo(Math.max(0, toFiniteNumber(obj.avg_serve_speed_kmh, 0)), 1),
    maxServeSpeedKmh: roundTo(Math.max(0, toFiniteNumber(obj.max_serve_speed_kmh, 0)), 1),
    strokeBreakdown: normalizeStrokeBreakdown(obj.stroke_breakdown),
    outcomeBreakdown: normalizeOutcomeBreakdown(obj.outcome_breakdown),
    sides: {
      near: normalizeSideStats(pstats.Player_Near),
      far: normalizeSideStats(pstats.Player_Far),
    },
    heatmaps: null,
    courtPoints: points,
    rallies: normalizeRallies(obj.rallies),
    heatmapImageDataUrl: null,
    sourceFileNames: [],
  };
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

/**
 * Parses CourtSight `match_events.csv` rows into normalized CourtPointEvent[].
 */
export function parseCourtSightEventsCsv(csvText: string): CourtPointEvent[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  const out: CourtPointEvent[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const vals = splitCsvLine(lines[i]);
    const row: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? '';
    });
    const ev = normalizeCourtEvent(row);
    if (ev) out.push(ev);
  }
  return downsampleCourtPoints(out);
}

/**
 * Extracts an embedded base64 heatmap image from CourtSight `match_report.html`.
 */
export function extractHeatmapDataUrlFromHtml(htmlText: string): string | null {
  const match = htmlText.match(
    /<img[^>]+src=["'](data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+)["'][^>]*>/i
  );
  return match?.[1] ?? null;
}

function buildEmptyPayloadFromPoints(points: CourtPointEvent[]): ParsedCourtSightPayload {
  const bounces = points.filter((p) => p.type === 'BOUNCE');
  const hits = points.filter((p) => p.type === 'HIT');
  const bouncesIn = bounces.filter((b) => b.call === 'IN').length;
  const bouncesOut = bounces.filter((b) => b.call === 'OUT').length;
  const bouncesFault = bounces.filter((b) => b.call === 'FAULT').length;
  const serveBounces = bounces.filter((b) => b.isServe);
  const servesIn = serveBounces.filter((b) => b.call === 'IN').length;
  const servesFault = serveBounces.filter((b) => b.call === 'FAULT').length;
  const hitSpeeds = hits.map((h) => h.speedKmh ?? 0).filter((s) => s > 0);
  const serveSpeeds = hits
    .filter((h) => h.stroke === 'Serve' && (h.speedKmh ?? 0) > 0)
    .map((h) => h.speedKmh ?? 0);

  const strokeBreakdown: Record<string, number> = {};
  for (const h of hits) {
    if (h.stroke) {
      strokeBreakdown[h.stroke] = (strokeBreakdown[h.stroke] ?? 0) + 1;
    }
  }

  return {
    source: 'courtsight',
    schemaVersion: COURTSIGHT_SCHEMA_VERSION,
    mode: 'singles',
    totalRallies: 0,
    avgRallyShots: 0,
    avgRallyDurationSec: 0,
    totalBounces: bounces.length,
    bouncesIn,
    bouncesOut,
    bouncesFault,
    inPercentage: bounces.length > 0 ? roundTo((100 * bouncesIn) / bounces.length, 1) : 0,
    servesCalled: serveBounces.length,
    servesIn,
    servesFault,
    serveInPercentage:
      serveBounces.length > 0 ? roundTo((100 * servesIn) / serveBounces.length, 1) : 0,
    totalHits: hits.length,
    avgShotSpeedKmh:
      hitSpeeds.length > 0
        ? roundTo(hitSpeeds.reduce((a, b) => a + b, 0) / hitSpeeds.length, 1)
        : 0,
    maxShotSpeedKmh: hitSpeeds.length > 0 ? roundTo(Math.max(...hitSpeeds), 1) : 0,
    avgServeSpeedKmh:
      serveSpeeds.length > 0
        ? roundTo(serveSpeeds.reduce((a, b) => a + b, 0) / serveSpeeds.length, 1)
        : 0,
    maxServeSpeedKmh: serveSpeeds.length > 0 ? roundTo(Math.max(...serveSpeeds), 1) : 0,
    strokeBreakdown,
    outcomeBreakdown: {},
    sides: {
      near: normalizeSideStats(null),
      far: normalizeSideStats(null),
    },
    heatmaps: null,
    courtPoints: points,
    rallies: [],
    heatmapImageDataUrl: null,
    sourceFileNames: [],
  };
}

/**
 * Pure text-only parser useful for both browser imports and Vitest unit tests.
 */
export function parseCourtSightTextPayloads(inputs: {
  jsonFiles?: Array<{ name: string; text: string }>;
  csvFiles?: Array<{ name: string; text: string }>;
  htmlFiles?: Array<{ name: string; text: string }>;
  hasExternalHeatmapImage?: boolean;
}): ParsedCourtSightImport {
  const warnings: string[] = [];
  const detectedFiles: string[] = [];

  // Prefer standardized `matchup_export.json` if multiple JSONs are selected
  const jsonFiles = [...(inputs.jsonFiles ?? [])].sort((a, b) => {
    const aPref = a.name.toLowerCase().includes('matchup_export') ? 0 : 1;
    const bPref = b.name.toLowerCase().includes('matchup_export') ? 0 : 1;
    return aPref - bPref;
  });

  let payload: ParsedCourtSightPayload | null = null;
  for (const jf of jsonFiles) {
    try {
      payload = parseCourtSightJson(jf.text);
      detectedFiles.push(jf.name);
      break;
    } catch (err) {
      warnings.push(
        `Skipped ${jf.name}: ${err instanceof Error ? err.message : 'invalid JSON'}`
      );
    }
  }

  let csvPoints: CourtPointEvent[] = [];
  for (const cf of inputs.csvFiles ?? []) {
    const parsedCsv = parseCourtSightEventsCsv(cf.text);
    if (parsedCsv.length > 0) {
      csvPoints = parsedCsv;
      detectedFiles.push(cf.name);
      break;
    }
  }

  let htmlHeatmapDataUrl: string | null = null;
  for (const hf of inputs.htmlFiles ?? []) {
    const imgUrl = extractHeatmapDataUrlFromHtml(hf.text);
    if (imgUrl) {
      htmlHeatmapDataUrl = imgUrl;
      detectedFiles.push(hf.name);
      break;
    }
  }

  if (!payload && csvPoints.length > 0) {
    payload = buildEmptyPayloadFromPoints(csvPoints);
    warnings.push(
      'Imported from CSV events only. Include matchup_export.json for player movement coverage & rally stats.'
    );
  } else if (!payload && (htmlHeatmapDataUrl || inputs.hasExternalHeatmapImage)) {
    payload = buildEmptyPayloadFromPoints([]);
    warnings.push(
      'Imported heatmap image only. Include matchup_export.json for interactive court heatmaps & stats.'
    );
  }

  if (!payload) {
    throw new Error(
      'No valid CourtSight files found. Select matchup_export.json (recommended) or match_stats.json / court_heatmap.png / match_events.csv / match_report.html.'
    );
  }

  if (csvPoints.length > payload.courtPoints.length) {
    payload.courtPoints = csvPoints;
  }

  if (htmlHeatmapDataUrl && !payload.heatmapImageDataUrl) {
    payload.heatmapImageDataUrl = htmlHeatmapDataUrl;
  }

  payload.sourceFileNames = detectedFiles;
  return { payload, warnings, detectedFiles };
}

async function compressHeatmapImageToDataUrl(src: File | string): Promise<string> {
  if (typeof document === 'undefined') {
    throw new Error('Browser canvas is unavailable.');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    let objectUrl: string | null = null;
    el.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(el);
    };
    el.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode heatmap image.'));
    };
    if (typeof src === 'string') {
      el.src = src;
    } else {
      objectUrl = URL.createObjectURL(src);
      el.src = objectUrl;
    }
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  const sourceW = img.naturalWidth || img.width;
  const sourceH = img.naturalHeight || img.height;
  let mimeType = 'image/jpeg';
  try {
    canvas.width = 1;
    canvas.height = 1;
    if (canvas.toDataURL('image/webp', 0.8).startsWith('data:image/webp')) {
      mimeType = 'image/webp';
    }
  } catch {
    mimeType = 'image/jpeg';
  }

  let maxDim = 1200;
  let finalDataUrl = '';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const scaled = computeScaledDimensions(sourceW, sourceH, maxDim);
    canvas.width = scaled.width;
    canvas.height = scaled.height;
    ctx.clearRect(0, 0, scaled.width, scaled.height);
    ctx.drawImage(img, 0, 0, scaled.width, scaled.height);

    for (let q = 0.86; q >= 0.45; q -= 0.08) {
      const candidate = canvas.toDataURL(mimeType, q);
      finalDataUrl = candidate;
      if (candidate.length <= COURTSIGHT_MAX_HEATMAP_IMAGE_CHARS) {
        return candidate;
      }
    }
    maxDim = Math.round(maxDim * 0.78);
  }

  if (finalDataUrl.length > COURTSIGHT_MAX_HEATMAP_IMAGE_CHARS) {
    throw new Error('Heatmap image could not be compressed small enough for Firestore.');
  }
  return finalDataUrl;
}

/**
 * Browser entry point: reads one or more CourtSight output files
 * (`matchup_export.json`, `match_stats.json`, `match_events.csv`, `court_heatmap.png`, `match_report.html`).
 */
export async function parseCourtSightFiles(
  fileList: FileList | File[]
): Promise<ParsedCourtSightImport> {
  const files = Array.from(fileList);
  if (files.length === 0) {
    throw new Error('Please choose at least one CourtSight result file.');
  }

  const jsonFiles: Array<{ name: string; text: string }> = [];
  const csvFiles: Array<{ name: string; text: string }> = [];
  const htmlFiles: Array<{ name: string; text: string }> = [];
  let imageFile: File | null = null;

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.json')) {
      jsonFiles.push({ name: file.name, text: await file.text() });
    } else if (lower.endsWith('.csv')) {
      csvFiles.push({ name: file.name, text: await file.text() });
    } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      htmlFiles.push({ name: file.name, text: await file.text() });
    } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) {
      if (!imageFile) imageFile = file;
    }
  }

  const parsed = parseCourtSightTextPayloads({
    jsonFiles,
    csvFiles,
    htmlFiles,
    hasExternalHeatmapImage: Boolean(imageFile),
  });

  if (imageFile) {
    parsed.payload.heatmapImageDataUrl = await compressHeatmapImageToDataUrl(imageFile);
    parsed.detectedFiles.push(imageFile.name);
    parsed.payload.sourceFileNames = [...parsed.detectedFiles];
  } else if (parsed.payload.heatmapImageDataUrl) {
    parsed.payload.heatmapImageDataUrl = await compressHeatmapImageToDataUrl(
      parsed.payload.heatmapImageDataUrl
    );
  }

  return parsed;
}
