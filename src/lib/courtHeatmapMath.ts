import { ITF_COURT } from './courtSightSchema';
import type { CourtCoverageBounds, CourtPointEvent, CourtSide } from '../types';

export const DEFAULT_HEATMAP_BOUNDS: CourtCoverageBounds = {
  xMin: -ITF_COURT.defaultPadXM,
  xMax: ITF_COURT.widthDoublesM + ITF_COURT.defaultPadXM,
  yMin: -ITF_COURT.defaultPadYM,
  yMax: ITF_COURT.lengthM + ITF_COURT.defaultPadYM,
};

/**
 * Computes a normalized [0..100] row-major density grid of size `rows * cols`
 * from court point events using a 2D Gaussian kernel.
 */
export function computeEventDensityGrid(
  points: readonly Pick<CourtPointEvent, 'x' | 'y'>[],
  bounds: CourtCoverageBounds = DEFAULT_HEATMAP_BOUNDS,
  cols: number = ITF_COURT.defaultGridCols,
  rows: number = ITF_COURT.defaultGridRows,
  sigmaCells = 1.6
): number[] {
  const total = cols * rows;
  if (points.length === 0 || cols <= 0 || rows <= 0) {
    return new Array<number>(Math.max(0, total)).fill(0);
  }

  const width = Math.max(1e-6, bounds.xMax - bounds.xMin);
  const height = Math.max(1e-6, bounds.yMax - bounds.yMin);
  const acc = new Float64Array(total);
  const radius = Math.max(1, Math.ceil(sigmaCells * 2.5));
  const twoSigmaSq = 2 * sigmaCells * sigmaCells;

  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const gx = ((pt.x - bounds.xMin) / width) * (cols - 1);
    const gy = ((pt.y - bounds.yMin) / height) * (rows - 1);
    if (gx < -radius || gx > cols - 1 + radius || gy < -radius || gy > rows - 1 + radius) {
      continue;
    }

    const r0 = Math.max(0, Math.floor(gy) - radius);
    const r1 = Math.min(rows - 1, Math.ceil(gy) + radius);
    const c0 = Math.max(0, Math.floor(gx) - radius);
    const c1 = Math.min(cols - 1, Math.ceil(gx) + radius);

    for (let r = r0; r <= r1; r += 1) {
      const dy = r - gy;
      for (let c = c0; c <= c1; c += 1) {
        const dx = c - gx;
        const w = Math.exp(-(dx * dx + dy * dy) / twoSigmaSq);
        acc[r * cols + c] += w;
      }
    }
  }

  let maxVal = 0;
  for (let i = 0; i < total; i += 1) {
    if (acc[i] > maxVal) maxVal = acc[i];
  }
  if (maxVal <= 0) {
    return new Array<number>(total).fill(0);
  }

  const out = new Array<number>(total);
  for (let i = 0; i < total; i += 1) {
    out[i] = Math.min(100, Math.max(0, Math.round((acc[i] / maxVal) * 100)));
  }
  return out;
}

/**
 * Maps an intensity value [0..100] to an RGBA tuple using an inferno-inspired ramp.
 */
export function intensityToInfernoRgba(intensity: number): [number, number, number, number] {
  const t = Math.min(1, Math.max(0, intensity / 100));
  if (t <= 0.03) return [0, 0, 0, 0];

  // Smooth multi-stop ramp: violet -> crimson -> orange -> bright yellow
  let r = 0;
  let g = 0;
  let b = 0;
  if (t < 0.35) {
    const k = t / 0.35;
    r = Math.round(35 + k * 145);
    g = Math.round(12 + k * 24);
    b = Math.round(90 + k * 55);
  } else if (t < 0.7) {
    const k = (t - 0.35) / 0.35;
    r = Math.round(180 + k * 68);
    g = Math.round(36 + k * 95);
    b = Math.round(145 - k * 125);
  } else {
    const k = (t - 0.7) / 0.3;
    r = Math.round(248 + k * 7);
    g = Math.round(131 + k * 115);
    b = Math.round(20 + k * 105);
  }

  const alpha = Math.round(Math.min(220, 45 + Math.pow(t, 0.78) * 175));
  return [r, g, b, alpha];
}

export function getSideTeamLabel(
  side: CourtSide,
  nearSideTeam: 'A' | 'B',
  teamANames: readonly string[],
  teamBNames: readonly string[]
): { team: 'A' | 'B'; label: string } {
  const isTeamA =
    (side === 'near' && nearSideTeam === 'A') ||
    (side === 'far' && nearSideTeam === 'B');
  const names = isTeamA ? teamANames : teamBNames;
  return {
    team: isTeamA ? 'A' : 'B',
    label: names.join(' & ') || (isTeamA ? 'Team A' : 'Team B'),
  };
}

/**
 * Resolves which team ('A' | 'B') occupies `side` at timestamp `timeSec`, accounting
 * for optional court changeover timestamps (e.g. continuous singles sets to 6).
 */
export function resolveTeamAtTime(
  side: CourtSide,
  timeSec: number,
  baseNearSideTeam: 'A' | 'B',
  changeoverTimesSec?: readonly number[]
): 'A' | 'B' {
  let switches = 0;
  if (changeoverTimesSec && changeoverTimesSec.length > 0) {
    for (const ct of changeoverTimesSec) {
      if (Number.isFinite(ct) && timeSec >= ct) {
        switches += 1;
      }
    }
  }
  const effectiveNearTeam: 'A' | 'B' =
    switches % 2 === 1 ? (baseNearSideTeam === 'A' ? 'B' : 'A') : baseNearSideTeam;
  return (side === 'near' && effectiveNearTeam === 'A') ||
    (side === 'far' && effectiveNearTeam === 'B')
    ? 'A'
    : 'B';
}

/**
 * Resolves which team ('A' | 'B') struck `event`.
 * For `BOUNCE` events, `event.side` is the landing court half, so the hitter is
 * attributed to the opposite half; for `HIT` events, `event.side` is the hitter's half.
 */
export function resolveEventHitterTeam(
  event: Pick<CourtPointEvent, 'type' | 'side' | 't'>,
  baseNearSideTeam: 'A' | 'B',
  changeoverTimesSec?: readonly number[]
): 'A' | 'B' {
  const hitterSide: CourtSide =
    event.type === 'BOUNCE'
      ? event.side === 'near'
        ? 'far'
        : 'near'
      : event.side;
  return resolveTeamAtTime(hitterSide, event.t, baseNearSideTeam, changeoverTimesSec);
}

/**
 * Parses a comma-separated list of `MM:SS` or seconds strings into sorted finite changeover timestamps.
 */
export function parseChangeoverTimestamps(input: string): number[] {
  const parts = input
    .split(/[,\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const times: number[] = [];
  for (const part of parts) {
    const mmss = part.match(/^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/);
    if (mmss) {
      const mins = Number(mmss[1]);
      const secs = Number(mmss[2]);
      if (Number.isFinite(mins) && Number.isFinite(secs) && secs < 60) {
        times.push(Math.round((mins * 60 + secs) * 10) / 10);
      }
      continue;
    }
    const rawSec = Number(part);
    if (Number.isFinite(rawSec) && rawSec > 0) {
      times.push(Math.round(rawSec * 10) / 10);
    }
  }
  return Array.from(new Set(times)).sort((a, b) => a - b);
}

export function formatChangeoverTimestamps(times?: readonly number[]): string {
  if (!times || times.length === 0) return '';
  return times
    .map((sec) => {
      const safe = Math.max(0, Math.round(sec));
      const m = Math.floor(safe / 60);
      const s = safe % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    })
    .join(', ');
}
