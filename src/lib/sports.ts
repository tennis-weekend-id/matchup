import {
  DEFAULT_TIMEZONE_LABEL,
  buildGmt7StartsAtMs,
} from './meetStatus';
import type {
  CourtBooking,
  MatchScore,
  ScoringPresetId,
  SetScore,
  Sport,
} from '../types';

export { DEFAULT_TIMEZONE_LABEL };

export interface SportMeta {
  id: Sport;
  label: string;
  shortLabel: string;
  venueUnit: string;
  venueUnitPlural: string;
  maxGenerationCourts?: number;
  badgeClass: string;
  activePillClass: string;
  dotClass: string;
  borderAccentClass: string;
  softSurfaceClass: string;
  softBadgeClass: string;
  activeOptionClass: string;
  checkboxClass: string;
}

export const SPORTS: Sport[] = ['tennis', 'table_tennis', 'padel', 'mahjong'];

export function getDefaultPreferredSport(
  preferredSports?: readonly Sport[]
): Sport {
  if (!preferredSports || preferredSports.length === 0) return SPORTS[0];
  return preferredSports.includes('tennis') ? 'tennis' : preferredSports[0];
}

export const SPORT_META: Record<Sport, SportMeta> = {
  table_tennis: {
    id: 'table_tennis',
    label: 'Table Tennis',
    shortLabel: 'Table Tennis',
    venueUnit: 'Table',
    venueUnitPlural: 'Tables',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800/80',
    activePillClass: 'bg-indigo-600 text-white border-indigo-600',
    dotClass: 'bg-indigo-500',
    borderAccentClass: 'border-l-indigo-500',
    softSurfaceClass: 'bg-indigo-50/70 dark:bg-indigo-950/40',
    softBadgeClass:
      'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
    activeOptionClass: 'border-indigo-600 bg-indigo-600 text-white',
    checkboxClass: 'text-indigo-600',
  },
  tennis: {
    id: 'tennis',
    label: 'Tennis',
    shortLabel: 'Tennis',
    venueUnit: 'Court',
    venueUnitPlural: 'Courts',
    maxGenerationCourts: 6,
    badgeClass:
      'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800/80',
    activePillClass: 'bg-orange-600 text-white border-orange-600',
    dotClass: 'bg-orange-500',
    borderAccentClass: 'border-l-orange-500',
    softSurfaceClass: 'bg-orange-50/70 dark:bg-orange-950/40',
    softBadgeClass:
      'bg-orange-50 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
    activeOptionClass: 'border-orange-600 bg-orange-600 text-white',
    checkboxClass: 'text-orange-600',
  },
  padel: {
    id: 'padel',
    label: 'Padel',
    shortLabel: 'Padel',
    venueUnit: 'Court',
    venueUnitPlural: 'Courts',
    maxGenerationCourts: 6,
    badgeClass:
      'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/70 dark:text-cyan-300 dark:border-cyan-800/80',
    activePillClass: 'bg-cyan-700 text-white border-cyan-700',
    dotClass: 'bg-cyan-500',
    borderAccentClass: 'border-l-cyan-500',
    softSurfaceClass: 'bg-cyan-50/70 dark:bg-cyan-950/40',
    softBadgeClass:
      'bg-cyan-50 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300',
    activeOptionClass: 'border-cyan-700 bg-cyan-700 text-white',
    checkboxClass: 'text-cyan-700',
  },
  mahjong: {
    id: 'mahjong',
    label: 'Mahjong',
    shortLabel: 'Mahjong',
    venueUnit: 'Table',
    venueUnitPlural: 'Tables',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/80',
    activePillClass: 'bg-emerald-700 text-white border-emerald-700',
    dotClass: 'bg-emerald-500',
    borderAccentClass: 'border-l-emerald-600',
    softSurfaceClass: 'bg-emerald-50/70 dark:bg-emerald-950/40',
    softBadgeClass:
      'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    activeOptionClass: 'border-emerald-700 bg-emerald-700 text-white',
    checkboxClass: 'text-emerald-700',
  },
};

export function getMaxGenerationCourts(sport: Sport): number | undefined {
  return SPORT_META[sport].maxGenerationCourts;
}

export function getSelectableGenerationCourts(
  sport: Sport,
  maxByPlayers: number
): number {
  const sportCap = getMaxGenerationCourts(sport);
  if (sportCap !== undefined) {
    return sportCap;
  }
  return Math.max(1, Math.trunc(maxByPlayers) || 1);
}

export function clampGenerationCourts(
  sport: Sport,
  courts: number,
  maxByPlayers?: number
): number {
  let result = Math.max(1, Math.trunc(courts) || 1);
  if (maxByPlayers !== undefined && Number.isFinite(maxByPlayers)) {
    result = Math.min(result, Math.max(1, Math.trunc(maxByPlayers)));
  }
  const sportCap = getMaxGenerationCourts(sport);
  if (sportCap !== undefined) {
    result = Math.min(result, sportCap);
  }
  return Math.max(1, result);
}

export interface ScoringPreset {
  id: ScoringPresetId;
  sport: Sport;
  label: string;
  description: string;
  mode: 'sets' | 'total';
  maxSets: number;
  setsToWin: number;
  defaultTarget: number;
  unitLabel: string;
  allowDraw: boolean;
  estimatedMinutes: number;
}

export const SCORING_PRESETS: Record<ScoringPresetId, ScoringPreset> = {
  tt_single_11: {
    id: 'tt_single_11',
    sport: 'table_tennis',
    label: 'Single Game (to 11)',
    description: '1 game to 11 points (win by 2 at deuce)',
    mode: 'sets',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 11,
    unitLabel: 'Game',
    allowDraw: false,
    estimatedMinutes: 10,
  },
  tt_bo3_11: {
    id: 'tt_bo3_11',
    sport: 'table_tennis',
    label: 'Best of 3 (to 11)',
    description: 'First to 2 games, 11 points per game (win by 2)',
    mode: 'sets',
    maxSets: 3,
    setsToWin: 2,
    defaultTarget: 11,
    unitLabel: 'Game',
    allowDraw: false,
    estimatedMinutes: 15,
  },
  tt_bo5_11: {
    id: 'tt_bo5_11',
    sport: 'table_tennis',
    label: 'Best of 5 (to 11)',
    description: 'First to 3 games, 11 points per game (win by 2)',
    mode: 'sets',
    maxSets: 5,
    setsToWin: 3,
    defaultTarget: 11,
    unitLabel: 'Game',
    allowDraw: false,
    estimatedMinutes: 25,
  },
  ten_club_4: {
    id: 'ten_club_4',
    sport: 'tennis',
    label: 'Game to 4',
    description: 'First to 4 games · 1x deuce then Golden Point',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 4,
    unitLabel: 'Games',
    allowDraw: false,
    estimatedMinutes: 15,
  },
  ten_total_5: {
    id: 'ten_total_5',
    sport: 'tennis',
    label: 'Total 5 Games',
    description: 'Play 5 games total (5-0, 4-1, 3-2) · 1x deuce then Golden Point',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 5,
    unitLabel: 'Games',
    allowDraw: false,
    estimatedMinutes: 15,
  },
  ten_set_6: {
    id: 'ten_set_6',
    sport: 'tennis',
    label: 'Game to 6 (ATP/WTA)',
    description: 'First to 6 games · Unlimited deuce & tiebreak at 6-6',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 6,
    unitLabel: 'Games',
    allowDraw: false,
    estimatedMinutes: 25,
  },
  pad_americano: {
    id: 'pad_americano',
    sport: 'padel',
    label: 'Americano / Mexicano',
    description: 'Point-based social format (16 / 21 / 24 / 32 pts per match)',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 24,
    unitLabel: 'Points',
    allowDraw: true,
    estimatedMinutes: 15,
  },
  pad_set_6: {
    id: 'pad_set_6',
    sport: 'padel',
    label: '1 Set to 6',
    description: 'Single set to 6 games · Golden Point / Tiebreak at 6-6',
    mode: 'sets',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 6,
    unitLabel: 'Set',
    allowDraw: false,
    estimatedMinutes: 25,
  },
  pad_bo3_6: {
    id: 'pad_bo3_6',
    sport: 'padel',
    label: 'Best of 3 Sets (FIP)',
    description: 'First to 2 sets, 6 games per set · Golden Point / Tiebreak at 6-6',
    mode: 'sets',
    maxSets: 3,
    setsToWin: 2,
    defaultTarget: 6,
    unitLabel: 'Set',
    allowDraw: false,
    estimatedMinutes: 45,
  },
  mj_singapore: {
    id: 'mj_singapore',
    sport: 'mahjong',
    label: 'Singapore Mahjong (Tai)',
    description: '2^Tai scoring · Half-shooter (2×/1×/1×), self-draw 2× each, animals & flowers',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 5,
    unitLabel: 'Tai',
    allowDraw: true,
    estimatedMinutes: 90,
  },
  mj_hongkong: {
    id: 'mj_hongkong',
    sport: 'mahjong',
    label: 'Hong Kong Mahjong (Fan)',
    description: 'HK Fan scoring · Full-shooter (全銃) or Half-shooter (半銃), Half/Full-spicy',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 8,
    unitLabel: 'Fan',
    allowDraw: true,
    estimatedMinutes: 90,
  },
  mj_mcr: {
    id: 'mj_mcr',
    sport: 'mahjong',
    label: 'Chinese Official (MCR)',
    description: '8-pt minimum (excl. flowers) · Linear Fan + 8 payout · Knitted Straight & 88-pt hands',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 8,
    unitLabel: 'Pts',
    allowDraw: true,
    estimatedMinutes: 90,
  },
};

const LEGACY_SCORING_PRESETS: Record<string, ScoringPreset> = {
  ten_pro_8: {
    id: 'ten_pro_8' as ScoringPresetId,
    sport: 'tennis',
    label: 'Pro-Set (Race to 8)',
    description: 'Single pro-set to 8 games',
    mode: 'sets',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 8,
    unitLabel: 'Pro-Set',
    allowDraw: false,
    estimatedMinutes: 35,
  },
  ten_bo3_6: {
    id: 'ten_bo3_6' as ScoringPresetId,
    sport: 'tennis',
    label: 'Best of 3 Sets',
    description: 'First to 2 sets, 6 games per set (standard ATP & WTA rules)',
    mode: 'sets',
    maxSets: 3,
    setsToWin: 2,
    defaultTarget: 6,
    unitLabel: 'Set',
    allowDraw: false,
    estimatedMinutes: 50,
  },
  tt_total_games: {
    id: 'tt_total_games' as ScoringPresetId,
    sport: 'table_tennis',
    label: 'Total Games Won',
    description: 'Simple total games score per side',
    mode: 'total',
    maxSets: 1,
    setsToWin: 1,
    defaultTarget: 3,
    unitLabel: 'Games',
    allowDraw: true,
    estimatedMinutes: 15,
  },
};

export function getScoringPreset(
  presetId: ScoringPresetId | string
): ScoringPreset | undefined {
  return (
    SCORING_PRESETS[presetId as ScoringPresetId] ??
    LEGACY_SCORING_PRESETS[presetId]
  );
}

/**
 * Returns the estimated average match duration (in minutes) for a scoring
 * preset, used for time-aware court scheduling across staggered court hours.
 */
export function getEstimatedMatchMinutes(
  presetId: ScoringPresetId | string,
  padelTargetPoints?: number
): number {
  if (presetId === 'pad_americano' && padelTargetPoints) {
    if (padelTargetPoints <= 16) return 12;
    if (padelTargetPoints <= 24) return 15;
    return 20;
  }
  return getScoringPreset(presetId)?.estimatedMinutes ?? 20;
}

export function getPresetsForSport(sport: Sport): ScoringPreset[] {
  return Object.values(SCORING_PRESETS).filter((p) => p.sport === sport);
}

export function getDefaultPresetForSport(sport: Sport): ScoringPresetId {
  switch (sport) {
    case 'table_tennis':
      return 'tt_bo3_11';
    case 'tennis':
      return 'ten_set_6';
    case 'padel':
      return 'pad_set_6';
    case 'mahjong':
      return 'mj_singapore';
  }
}

export const WHOLE_HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: hour,
  label: `${String(hour).padStart(2, '0')}:00`,
}));

export const DURATION_HOURS = [1, 2, 3, 4] as const;

export function formatHour(hour: number): string {
  const safeHour = Math.max(0, Math.min(23, Math.trunc(hour)));
  return `${String(safeHour).padStart(2, '0')}:00`;
}

export function formatTimeRange(
  startHour: number,
  durationHours: number
): string {
  const start = formatHour(startHour);
  const endHour = (Math.trunc(startHour) + Math.trunc(durationHours)) % 24;
  const end = formatHour(endHour);
  return `${start} – ${end} (${durationHours}h)`;
}

export function formatCompactTimeRange(
  startHour: number,
  durationHours: number
): string {
  const start = formatHour(startHour);
  const endHour = (Math.trunc(startHour) + Math.trunc(durationHours)) % 24;
  const end = formatHour(endHour);
  return `${start}–${end}`;
}

/**
 * Resolves the display label for a 1-based court/table slot. Uses the booked
 * court label at `courtNumber - 1` when present, otherwise falls back to
 * `<VenueUnit> <N>` while avoiding collisions with already-booked labels.
 */
export function getCourtDisplayLabel(
  sport: Sport,
  courtNumber: number,
  courtBookings?: readonly Pick<CourtBooking, 'courtLabel'>[]
): string {
  const safeNum = Math.max(1, Math.trunc(courtNumber) || 1);
  const unit = SPORT_META[sport].venueUnit;

  if (courtBookings && courtBookings.length > 0) {
    const direct = courtBookings[safeNum - 1]?.courtLabel?.trim();
    if (direct) return direct;

    const used = new Set(
      courtBookings
        .map((b) => b.courtLabel.trim().toLowerCase())
        .filter(Boolean)
    );
    let candidate = safeNum;
    while (used.has(`${unit} ${candidate}`.toLowerCase())) {
      candidate += 1;
    }
    return `${unit} ${candidate}`;
  }

  return `${unit} ${safeNum}`;
}

/**
 * Derives the meet's whole-hour start time and duration (1..4h) from booked
 * court hours: spans earliest start to latest end if within 4h, otherwise
 * follows whichever single court booking has the longest duration.
 */
export function deriveMeetScheduleFromCourtBookings(
  bookings: readonly Pick<CourtBooking, 'startHour' | 'durationHours'>[]
): { startHour: number; durationHours: 1 | 2 | 3 | 4 } | null {
  if (bookings.length === 0) return null;

  let minStart = Infinity;
  let maxEnd = -Infinity;
  let longest = bookings[0];

  for (const b of bookings) {
    const start = Math.max(0, Math.min(23, Math.trunc(b.startHour)));
    const dur = Math.max(1, Math.min(12, Math.trunc(b.durationHours)));
    if (start < minStart) minStart = start;
    if (start + dur > maxEnd) maxEnd = start + dur;

    const longestDur = Math.max(1, Math.min(12, Math.trunc(longest.durationHours)));
    const longestStart = Math.max(0, Math.min(23, Math.trunc(longest.startHour)));
    if (dur > longestDur || (dur === longestDur && start < longestStart)) {
      longest = b;
    }
  }

  const totalSpan = maxEnd - minStart;
  if (totalSpan >= 1 && totalSpan <= 4) {
    return {
      startHour: minStart,
      durationHours: totalSpan as 1 | 2 | 3 | 4,
    };
  }

  const clampedDur = Math.max(
    1,
    Math.min(4, Math.trunc(longest.durationHours))
  ) as 1 | 2 | 3 | 4;
  return {
    startHour: Math.max(0, Math.min(23, Math.trunc(longest.startHour))),
    durationHours: clampedDur,
  };
}

export function buildStartsAtMs(dateStr: string, startHour: number): number {
  return buildGmt7StartsAtMs(dateStr, startHour);
}

export interface ScoreEvaluationResult {
  valid: boolean;
  error?: string;
  score?: MatchScore;
}

export function evaluateMatchScore(
  presetId: ScoringPresetId | string,
  rawSets: SetScore[]
): ScoreEvaluationResult {
  const preset = getScoringPreset(presetId);
  if (!preset) {
    return { valid: false, error: 'Unknown scoring preset.' };
  }

  const nonEmptySets = rawSets.filter(
    (s) =>
      Number.isFinite(s.a) &&
      Number.isFinite(s.b) &&
      (s.a > 0 || s.b > 0 || preset.mode === 'total')
  );

  if (nonEmptySets.length === 0) {
    return { valid: false, error: 'Enter at least one score.' };
  }

  for (const s of nonEmptySets) {
    if (!Number.isInteger(s.a) || !Number.isInteger(s.b) || s.a < 0 || s.b < 0) {
      return { valid: false, error: 'Scores must be non-negative whole numbers.' };
    }
  }

  if (preset.mode === 'total') {
    const first = nonEmptySets[0];
    if (first.a === 0 && first.b === 0) {
      return { valid: false, error: 'Enter points or games scored.' };
    }
    const winner =
      first.a > first.b ? 'A' : first.b > first.a ? 'B' : 'draw';
    if (winner === 'draw' && !preset.allowDraw) {
      return { valid: false, error: 'Match cannot end in a tie for this preset.' };
    }
    return {
      valid: true,
      score: {
        sets: [{ a: first.a, b: first.b }],
        teamATotal: first.a,
        teamBTotal: first.b,
        teamASetsWon: winner === 'A' ? 1 : 0,
        teamBSetsWon: winner === 'B' ? 1 : 0,
        winner,
      },
    };
  }

  if (nonEmptySets.length > preset.maxSets) {
    return {
      valid: false,
      error: `At most ${preset.maxSets} ${preset.unitLabel.toLowerCase()}s allowed.`,
    };
  }

  let teamASetsWon = 0;
  let teamBSetsWon = 0;
  let teamATotal = 0;
  let teamBTotal = 0;

  for (let i = 0; i < nonEmptySets.length; i++) {
    const s = nonEmptySets[i];
    if (
      preset.setsToWin > 1 &&
      (teamASetsWon >= preset.setsToWin || teamBSetsWon >= preset.setsToWin)
    ) {
      return {
        valid: false,
        error: `Match already decided in ${i} ${preset.unitLabel.toLowerCase()}s — remove extra ${preset.unitLabel.toLowerCase()}.`,
      };
    }
    if (s.a === s.b) {
      return {
        valid: false,
        error: `Each ${preset.unitLabel.toLowerCase()} must have a winner (no tied ${preset.unitLabel.toLowerCase()}s).`,
      };
    }
    if (
      presetId === 'tt_single_11' ||
      presetId === 'tt_bo3_11' ||
      presetId === 'tt_bo5_11'
    ) {
      const high = Math.max(s.a, s.b);
      const diff = Math.abs(s.a - s.b);
      if (high < 11) {
        return {
          valid: false,
          error: 'Table Tennis game winner must reach at least 11 points.',
        };
      }
      if (diff < 2 || (high > 11 && diff !== 2)) {
        return {
          valid: false,
          error:
            high > 11
              ? 'Deuce games in Table Tennis must end with a 2-point lead (e.g. 12-10, 14-12).'
              : 'Table Tennis games must be won by at least 2 points (e.g. 11-9).',
        };
      }
    }
    if (s.a > s.b) teamASetsWon += 1;
    else teamBSetsWon += 1;

    teamATotal += s.a;
    teamBTotal += s.b;
  }

  if (teamASetsWon === teamBSetsWon) {
    return {
      valid: false,
      error: `Complete the deciding ${preset.unitLabel.toLowerCase()} to determine a match winner.`,
    };
  }

  const maxWon = Math.max(teamASetsWon, teamBSetsWon);
  if (maxWon < preset.setsToWin) {
    return {
      valid: false,
      error: `Winner must win ${preset.setsToWin} ${preset.unitLabel.toLowerCase()}${preset.setsToWin > 1 ? 's' : ''}.`,
    };
  }

  return {
    valid: true,
    score: {
      sets: nonEmptySets,
      teamATotal,
      teamBTotal,
      teamASetsWon,
      teamBSetsWon,
      winner: teamASetsWon > teamBSetsWon ? 'A' : 'B',
    },
  };
}

/**
 * Returns a non-blocking soft warning if an otherwise valid score looks unusual
 * for the selected scoring preset (e.g. Padel Americano total != target points).
 */
export function getScoreWarning(
  presetId: ScoringPresetId | string,
  sets: SetScore[],
  options?: { padelTargetPoints?: number }
): string | null {
  if (sets.length === 0) return null;
  const first = sets[0];
  if (first.a === 0 && first.b === 0) return null;

  if (presetId === 'pad_americano') {
    const target = options?.padelTargetPoints ?? 24;
    const total = first.a + first.b;
    if (total !== target) {
      return `Combined points = ${total} (meet target is ${target}). Double-check before saving.`;
    }
    return null;
  }

  if (presetId === 'ten_total_5') {
    const total = first.a + first.b;
    if (total !== 5) {
      return `Total games = ${total} (expected 5 games total, e.g. 3-2 or 4-1).`;
    }
    return null;
  }

  if (presetId === 'ten_club_4') {
    const high = Math.max(first.a, first.b);
    if (high !== 4) {
      return `Game to 4 usually ends with the winner at 4 games.`;
    }
    return null;
  }

  if (
    presetId === 'ten_set_6' ||
    presetId === 'pad_set_6' ||
    presetId === 'pad_bo3_6'
  ) {
    for (const s of sets) {
      if (s.a === 0 && s.b === 0) continue;
      const high = Math.max(s.a, s.b);
      const low = Math.min(s.a, s.b);
      const isStandard =
        (high === 6 && low <= 4) ||
        (high === 7 && (low === 5 || low === 6));
      if (!isStandard) {
        return `Score ${s.a}-${s.b} is outside standard 6-game set endings (6-0..6-4, 7-5, 7-6).`;
      }
    }
  }

  return null;
}

export function formatScoreSummary(score: MatchScore): string {
  return score.sets.map((s) => `${s.a}-${s.b}`).join(', ');
}
