import {
  pairKey,
  teamCanonicalKey,
  type FixedTeam,
  type GeneratedMatchDraft,
  type MatchHistorySeed,
} from './matchGenerator';
import {
  buildGmt7StartsAtMs,
  getMeetEndsAtMs,
  getMeetStartsAtMs,
  HOUR_MS,
} from './meetStatus';
import {
  getEstimatedMatchMinutes,
  getMaxGenerationCourts,
} from './sports';
import type {
  GenerationMode,
  Match,
  MatchFormat,
  Meet,
  Participant,
  Sport,
} from '../types';

export interface ScheduleHistory extends MatchHistorySeed {
  gamesPlayed: Map<string, number>;
  lastPlayedStep: Map<string, number>;
  partnerCounts: Map<string, number>;
  opponentCounts: Map<string, number>;
  fixedTeamPairCounts: Map<string, number>;
  busyPlayerIds: Set<string>;
  busyCourtByPlayerId: Map<string, number>;
  occupiedCourts: Map<number, Match>;
  committedMatchCount: number;
}

export interface BusyPlayerConflict {
  playerId: string;
  playerName: string;
  court: number;
}

export interface MatchConflictInfo {
  hasConflict: boolean;
  busyPlayers: BusyPlayerConflict[];
}

export function getMatchOrder(
  match: Pick<Match, 'order' | 'round' | 'court'>
): number {
  return typeof match.order === 'number' && Number.isFinite(match.order)
    ? match.order
    : match.round * 100 + match.court;
}

export function getMatchSignature(
  teamAIds: readonly string[],
  teamBIds: readonly string[]
): string {
  const a = teamCanonicalKey(teamAIds);
  const b = teamCanonicalKey(teamBIds);
  return a < b ? `${a}|vs|${b}` : `${b}|vs|${a}`;
}

export function getMatchPlayerIds(
  match: Pick<Match, 'teamA' | 'teamB'>
): string[] {
  return [...match.teamA.playerIds, ...match.teamB.playerIds];
}

/**
 * Builds an immutable snapshot of played & currently ongoing match history.
 * Only `completed` and `in_progress` matches contribute to counts; `in_progress`
 * matches additionally mark their players and courts as busy.
 */
export function buildScheduleHistory(
  matches: readonly Match[],
  players: readonly Participant[] = [],
  options?: { includeScheduled?: boolean }
): ScheduleHistory {
  const gamesPlayed = new Map<string, number>();
  const lastPlayedStep = new Map<string, number>();
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();
  const fixedTeamPairCounts = new Map<string, number>();
  const busyPlayerIds = new Set<string>();
  const busyCourtByPlayerId = new Map<string, number>();
  const occupiedCourts = new Map<number, Match>();

  for (const p of players) {
    gamesPlayed.set(p.id, 0);
    lastPlayedStep.set(p.id, 0);
  }

  const includeScheduled = options?.includeScheduled ?? false;
  const committed = matches
    .filter(
      (m) =>
        m.status === 'completed' ||
        m.status === 'in_progress' ||
        (includeScheduled && m.status === 'scheduled')
    )
    .sort((a, b) => {
      // Completed first, then in_progress, then scheduled; chronological within each group
      const statusRank = (m: Match) =>
        m.status === 'completed' ? 0 : m.status === 'in_progress' ? 1 : 2;
      if (statusRank(a) !== statusRank(b)) {
        return statusRank(a) - statusRank(b);
      }
      const timeA =
        a.status === 'completed'
          ? a.completedAt ?? getMatchOrder(a)
          : a.startedAt ?? getMatchOrder(a);
      const timeB =
        b.status === 'completed'
          ? b.completedAt ?? getMatchOrder(b)
          : b.startedAt ?? getMatchOrder(b);
      if (timeA !== timeB) return timeA - timeB;
      return getMatchOrder(a) - getMatchOrder(b);
    });

  let step = 0;
  for (const m of committed) {
    step += 1;
    const teamAIds = m.teamA.playerIds;
    const teamBIds = m.teamB.playerIds;
    const allIds = [...teamAIds, ...teamBIds];

    for (const pid of allIds) {
      gamesPlayed.set(pid, (gamesPlayed.get(pid) ?? 0) + 1);
      lastPlayedStep.set(pid, step);
    }

    if (teamAIds.length === 2) {
      const pk = pairKey(teamAIds[0], teamAIds[1]);
      partnerCounts.set(pk, (partnerCounts.get(pk) ?? 0) + 1);
    }
    if (teamBIds.length === 2) {
      const pk = pairKey(teamBIds[0], teamBIds[1]);
      partnerCounts.set(pk, (partnerCounts.get(pk) ?? 0) + 1);
    }

    for (const aId of teamAIds) {
      for (const bId of teamBIds) {
        const ok = pairKey(aId, bId);
        opponentCounts.set(ok, (opponentCounts.get(ok) ?? 0) + 1);
      }
    }

    if (
      m.format === 'doubles' &&
      teamAIds.length === 2 &&
      teamBIds.length === 2
    ) {
      const keyA = teamCanonicalKey(teamAIds);
      const keyB = teamCanonicalKey(teamBIds);
      const tk = pairKey(keyA, keyB);
      fixedTeamPairCounts.set(tk, (fixedTeamPairCounts.get(tk) ?? 0) + 1);
    }

    if (m.status === 'in_progress') {
      occupiedCourts.set(m.court, m);
      for (const pid of allIds) {
        busyPlayerIds.add(pid);
        busyCourtByPlayerId.set(pid, m.court);
      }
    }
  }

  return {
    gamesPlayed,
    lastPlayedStep,
    partnerCounts,
    opponentCounts,
    fixedTeamPairCounts,
    busyPlayerIds,
    busyCourtByPlayerId,
    occupiedCourts,
    committedMatchCount: committed.length,
  };
}

export function getMatchConflicts(
  match: Pick<Match, 'teamA' | 'teamB'>,
  history: Pick<ScheduleHistory, 'busyCourtByPlayerId'>
): MatchConflictInfo {
  const busyPlayers: BusyPlayerConflict[] = [];
  const checkTeam = (ids: string[], names: string[]) => {
    ids.forEach((pid, idx) => {
      const court = history.busyCourtByPlayerId.get(pid);
      if (court !== undefined) {
        busyPlayers.push({
          playerId: pid,
          playerName: names[idx] || 'Player',
          court,
        });
      }
    });
  };
  checkTeam(match.teamA.playerIds, match.teamA.playerNames);
  checkTeam(match.teamB.playerIds, match.teamB.playerNames);

  return {
    hasConflict: busyPlayers.length > 0,
    busyPlayers,
  };
}

export interface CourtTimeWindow {
  court: number;
  startsAtMs: number;
  endsAtMs: number;
}

export interface CourtScheduleContext {
  windows: CourtTimeWindow[];
  matchDurationMs: number;
  nowMs: number;
}

export type CourtAvailabilityState = 'occupied' | 'open' | 'upcoming' | 'ended';

export interface CourtSlotAvailability {
  court: number;
  state: CourtAvailabilityState;
  opensAtMs?: number;
  endsAtMs?: number;
}

export interface SessionScheduleSummary {
  totalRounds: number;
  preFullCourtsRounds: number;
  staggered: boolean;
}

export function hasStaggeredCourtWindows(
  windows: readonly CourtTimeWindow[]
): boolean {
  if (windows.length < 2) return false;
  const first = windows[0];
  return windows.some(
    (w) => w.startsAtMs !== first.startsAtMs || w.endsAtMs !== first.endsAtMs
  );
}

/**
 * Builds a time-aware court schedule context from a meet's optional
 * `courtBookings` and its scoring preset's estimated match duration.
 */
export function buildCourtScheduleContext(
  meet: Pick<
    Meet,
    | 'date'
    | 'startHour'
    | 'durationHours'
    | 'startsAtMs'
    | 'scoringPresetId'
    | 'padelTargetPoints'
    | 'courtBookings'
  >,
  courtsCount: number,
  nowMs = Date.now()
): CourtScheduleContext | undefined {
  if (!meet.courtBookings || meet.courtBookings.length === 0) {
    return undefined;
  }

  const safeCourts = Math.max(1, Math.trunc(courtsCount));
  const meetStartMs = getMeetStartsAtMs(meet);
  const meetEndMs = getMeetEndsAtMs(meet);
  const windows: CourtTimeWindow[] = [];

  for (let c = 1; c <= safeCourts; c++) {
    const booking = meet.courtBookings[c - 1];
    if (booking) {
      const startsAtMs = buildGmt7StartsAtMs(meet.date, booking.startHour);
      const endsAtMs = startsAtMs + booking.durationHours * HOUR_MS;
      windows.push({ court: c, startsAtMs, endsAtMs });
    } else {
      windows.push({
        court: c,
        startsAtMs: meetStartMs,
        endsAtMs: meetEndMs,
      });
    }
  }

  const matchMinutes = getEstimatedMatchMinutes(
    meet.scoringPresetId,
    meet.padelTargetPoints
  );

  return {
    windows,
    matchDurationMs: Math.max(1, matchMinutes) * 60_000,
    nowMs,
  };
}

/**
 * Computes per-court availability (`occupied`, `open`, `upcoming`, `ended`)
 * at `courtSchedule.nowMs`. Before the first court opens, courts starting at
 * the earliest hour are treated as ready while later courts show `upcoming`.
 * After all booked windows end, unoccupied courts reopen for overtime play.
 */
export function getCourtSlotAvailabilities(
  courtsCount: number,
  occupiedCourts: ReadonlyMap<number, Match>,
  courtSchedule?: CourtScheduleContext
): CourtSlotAvailability[] {
  const safeCount = Math.max(1, Math.trunc(courtsCount));
  if (!courtSchedule || courtSchedule.windows.length === 0) {
    return Array.from({ length: safeCount }, (_, i) => {
      const court = i + 1;
      return {
        court,
        state: occupiedCourts.has(court) ? 'occupied' : 'open',
      };
    });
  }

  const relevant = courtSchedule.windows.filter(
    (w) => w.court >= 1 && w.court <= safeCount
  );
  if (relevant.length === 0) {
    return Array.from({ length: safeCount }, (_, i) => {
      const court = i + 1;
      return {
        court,
        state: occupiedCourts.has(court) ? 'occupied' : 'open',
      };
    });
  }

  const minStartMs = Math.min(...relevant.map((w) => w.startsAtMs));
  const maxEndMs = Math.max(...relevant.map((w) => w.endsAtMs));
  const windowMap = new Map(relevant.map((w) => [w.court, w]));
  const nowMs = courtSchedule.nowMs;
  const effectiveNowMs = nowMs < minStartMs ? minStartMs : nowMs;
  const overtimeAllOpen = nowMs >= maxEndMs;

  const result: CourtSlotAvailability[] = [];
  for (let c = 1; c <= safeCount; c++) {
    if (occupiedCourts.has(c)) {
      result.push({ court: c, state: 'occupied' });
      continue;
    }
    const w = windowMap.get(c);
    if (!w || overtimeAllOpen) {
      result.push({ court: c, state: 'open' });
      continue;
    }
    if (effectiveNowMs < w.startsAtMs) {
      result.push({ court: c, state: 'upcoming', opensAtMs: w.startsAtMs });
    } else if (effectiveNowMs >= w.endsAtMs) {
      result.push({ court: c, state: 'ended', endsAtMs: w.endsAtMs });
    } else {
      result.push({ court: c, state: 'open' });
    }
  }

  return result;
}

export function getOpenCourtsForSchedule(
  courtsCount: number,
  occupiedCourts: ReadonlyMap<number, Match>,
  courtSchedule?: CourtScheduleContext
): number[] {
  if (!courtSchedule) {
    return getAvailableCourts(courtsCount, occupiedCourts);
  }
  const slots = getCourtSlotAvailabilities(
    courtsCount,
    occupiedCourts,
    courtSchedule
  );
  return slots.filter((s) => s.state === 'open').map((s) => s.court);
}

/**
 * Estimates how many wave rounds fit within the booked court windows based on
 * the preset's match duration, plus how many rounds occur before all courts open.
 */
export function estimateSessionScheduleSummary(
  courtSchedule: CourtScheduleContext,
  maxRoundsCap = 20
): SessionScheduleSummary {
  const windows = courtSchedule.windows;
  if (windows.length === 0) {
    return { totalRounds: 4, preFullCourtsRounds: 0, staggered: false };
  }

  const minStartMs = Math.min(...windows.map((w) => w.startsAtMs));
  const maxEndMs = Math.max(...windows.map((w) => w.endsAtMs));
  const maxOpenStartMs = Math.max(...windows.map((w) => w.startsAtMs));
  const staggered = hasStaggeredCourtWindows(windows);
  const matchDurationMs = Math.max(60_000, courtSchedule.matchDurationMs);

  interface SimEvent {
    court: number;
    timeMs: number;
    kind: 'open' | 'finish';
  }

  const idleCourts: number[] = [];
  const events: SimEvent[] = [];
  const windowMap = new Map(windows.map((w) => [w.court, w]));

  for (const w of windows) {
    if (w.startsAtMs <= minStartMs && w.endsAtMs > minStartMs) {
      idleCourts.push(w.court);
    } else if (w.startsAtMs > minStartMs) {
      events.push({ court: w.court, timeMs: w.startsAtMs, kind: 'open' });
    }
  }
  idleCourts.sort((a, b) => a - b);

  let simClockMs = minStartMs;
  let totalRounds = 0;
  let preFullCourtsRounds = 0;

  while (totalRounds < maxRoundsCap && simClockMs < maxEndMs) {
    if (idleCourts.length > 0) {
      const startingCourts = idleCourts.splice(0, idleCourts.length);
      totalRounds += 1;
      if (staggered && simClockMs < maxOpenStartMs) {
        preFullCourtsRounds += 1;
      }
      for (const court of startingCourts) {
        events.push({
          court,
          timeMs: simClockMs + matchDurationMs,
          kind: 'finish',
        });
      }
      continue;
    }

    if (events.length === 0) break;
    events.sort((a, b) => a.timeMs - b.timeMs || a.court - b.court);
    const nextTime = events[0].timeMs;
    if (nextTime >= maxEndMs) break;
    simClockMs = Math.max(simClockMs, nextTime);

    while (events.length > 0 && events[0].timeMs <= simClockMs) {
      const ev = events.shift()!;
      const w = windowMap.get(ev.court);
      if (w && simClockMs < w.endsAtMs && !idleCourts.includes(ev.court)) {
        idleCourts.push(ev.court);
      }
    }
    idleCourts.sort((a, b) => a - b);
  }

  return {
    totalRounds: Math.max(1, totalRounds),
    preFullCourtsRounds,
    staggered,
  };
}

export function getAvailableCourts(
  courtsCount: number,
  occupiedCourts: ReadonlyMap<number, Match>
): number[] {
  const safeCount = Math.max(1, Math.trunc(courtsCount));
  const open: number[] = [];
  for (let c = 1; c <= safeCount; c++) {
    if (!occupiedCourts.has(c)) {
      open.push(c);
    }
  }
  return open;
}

export function inferCourtsCount(
  matches: readonly Match[],
  configuredCourts?: number,
  playersCount?: number,
  format?: MatchFormat,
  sport?: Sport
): number {
  const sportCap = sport ? getMaxGenerationCourts(sport) : undefined;
  if (configuredCourts && configuredCourts >= 1) {
    const count = Math.trunc(configuredCourts);
    return sportCap ? Math.min(count, sportCap) : count;
  }
  const maxCourtInMatches = matches.reduce((max, m) => Math.max(max, m.court), 0);
  if (maxCourtInMatches >= 1) return maxCourtInMatches;
  if (playersCount && playersCount >= 2) {
    const perCourt = format === 'singles' ? 2 : 4;
    const byPlayers = Math.max(1, Math.floor(playersCount / perCourt));
    return sportCap ? Math.min(byPlayers, sportCap) : byPlayers;
  }
  return 1;
}

/**
 * Reconstructs active FixedTeam definitions from saved config or existing
 * fixed-partner matches, filtering to players still in the active roster.
 */
export function resolveFixedTeams(
  players: readonly Participant[],
  allMatches: readonly Match[],
  configuredTeamIds?: readonly [string, string][]
): FixedTeam[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const teams: FixedTeam[] = [];

  const tryAdd = (id1: string, id2: string) => {
    if (id1 === id2) return;
    const p1 = byId.get(id1);
    const p2 = byId.get(id2);
    if (!p1 || !p2) return;
    const cid = teamCanonicalKey([id1, id2]);
    if (seen.has(cid)) return;
    seen.add(cid);
    teams.push({
      id: cid,
      players: [p1, p2],
      slot: {
        playerIds: [p1.id, p2.id],
        playerNames: [p1.displayName, p2.displayName],
      },
    });
  };

  if (configuredTeamIds && configuredTeamIds.length > 0) {
    for (const [id1, id2] of configuredTeamIds) {
      tryAdd(id1, id2);
    }
  }

  if (teams.length < 2) {
    for (const m of allMatches) {
      if (m.generationMode !== 'fixed_partner') continue;
      if (m.teamA.playerIds.length === 2) {
        tryAdd(m.teamA.playerIds[0], m.teamA.playerIds[1]);
      }
      if (m.teamB.playerIds.length === 2) {
        tryAdd(m.teamB.playerIds[0], m.teamB.playerIds[1]);
      }
    }
  }

  return teams;
}

export interface RecalculateOopParams {
  players: readonly Participant[];
  allMatches: readonly Match[];
  courtsCount: number;
  format: MatchFormat;
  generationMode: Exclude<GenerationMode, 'manual'>;
  targetScheduledCount?: number;
  maxRounds?: number;
  courtSchedule?: CourtScheduleContext;
  fixedTeamPlayerIds?: readonly [string, string][];
  deferPlayerIds?: ReadonlySet<string>;
  deferMatchSignature?: string;
  includeScheduledInHistory?: boolean;
  rng?: () => number;
}

interface PickedMatch {
  teamA: { playerIds: string[]; playerNames: string[] };
  teamB: { playerIds: string[]; playerNames: string[] };
}

/**
 * Dynamically recalculates the remaining automated `'scheduled'` Order of Play
 * while preserving every `completed` and `in_progress` match's play counts,
 * partner history, and opponent history.
 *
 * Step 1 immediately fills currently open courts using only free players
 * (prioritizing lowest gamesPlayed & longest wait, zero conflicts).
 * Step 2 runs a rolling-court lookahead simulation so subsequent OOP slots
 * stay conflict-free and balanced as ongoing courts finish.
 */
export function recalculateRemainingOop(
  params: RecalculateOopParams
): GeneratedMatchDraft[] {
  const {
    players,
    allMatches,
    courtsCount,
    format,
    generationMode,
    deferPlayerIds,
    deferMatchSignature,
  } = params;
  const rng = params.rng ?? Math.random;

  const autoScheduledCount = allMatches.filter(
    (m) => m.status === 'scheduled' && m.generationMode !== 'manual'
  ).length;
  const targetCount = params.targetScheduledCount ?? autoScheduledCount;
  if (targetCount <= 0) return [];

  const minNeeded = format === 'singles' ? 2 : 4;
  if (players.length < minNeeded) return [];

  const fixedTeams =
    generationMode === 'fixed_partner' && format === 'doubles'
      ? resolveFixedTeams(players, allMatches, params.fixedTeamPlayerIds)
      : [];
  if (generationMode === 'fixed_partner' && fixedTeams.length < 2) {
    return [];
  }

  const maxPlayableCourts =
    generationMode === 'fixed_partner'
      ? Math.floor(fixedTeams.length / 2)
      : Math.floor(players.length / minNeeded);
  const effectiveCourts = Math.max(
    1,
    Math.min(Math.trunc(courtsCount), maxPlayableCourts)
  );

  // Build mutable simulation state from immutable committed history
  const baseHistory = buildScheduleHistory(allMatches, players, {
    includeScheduled: params.includeScheduledInHistory,
  });
  const gamesPlayed = new Map(baseHistory.gamesPlayed);
  const lastPlayedStep = new Map(baseHistory.lastPlayedStep);
  const partnerCounts = new Map(baseHistory.partnerCounts);
  const opponentCounts = new Map(baseHistory.opponentCounts);
  const fixedTeamPairCounts = new Map(baseHistory.fixedTeamPairCounts);
  const simBusyIds = new Set(baseHistory.busyPlayerIds);

  let stepCounter = Math.max(0, ...Array.from(lastPlayedStep.values()));

  const lockedMatches = allMatches.filter(
    (m) => m.status === 'completed' || m.status === 'in_progress'
  );
  const lockedMaxRound = lockedMatches.reduce(
    (max, m) => Math.max(max, m.round),
    0
  );
  const lockedMaxOrder = lockedMatches.reduce(
    (max, m) => Math.max(max, getMatchOrder(m)),
    0
  );

  // Also ensure order stays above any preserved manual matches? No, manual matches keep their own order.
  const pickNextSinglesMatch = (
    eligible: Participant[],
    avoidSignature?: string
  ): PickedMatch | null => {
    if (eligible.length < 2) return null;

    let bestPair: [Participant, Participant] | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let i = 0; i < eligible.length; i++) {
      for (let j = i + 1; j < eligible.length; j++) {
        const a = eligible[i];
        const b = eligible[j];
        const gamesA = gamesPlayed.get(a.id) ?? 0;
        const gamesB = gamesPlayed.get(b.id) ?? 0;
        const lastA = lastPlayedStep.get(a.id) ?? 0;
        const lastB = lastPlayedStep.get(b.id) ?? 0;
        const oppCount = opponentCounts.get(pairKey(a.id, b.id)) ?? 0;
        const sig = getMatchSignature([a.id], [b.id]);
        const deferPen = avoidSignature && sig === avoidSignature ? 50000 : 0;

        const score =
          deferPen +
          (gamesA + gamesB) * 1000 +
          Math.max(gamesA, gamesB) * 200 +
          oppCount * 500 +
          (lastA + lastB) * 2 +
          rng() * 0.5;

        if (score < bestScore) {
          bestScore = score;
          bestPair = [a, b];
        }
      }
    }

    if (!bestPair) return null;
    const [a, b] = bestPair;
    const prevMeetings = opponentCounts.get(pairKey(a.id, b.id)) ?? 0;
    const flip = prevMeetings % 2 === 1;
    const pA = flip ? b : a;
    const pB = flip ? a : b;
    return {
      teamA: { playerIds: [pA.id], playerNames: [pA.displayName] },
      teamB: { playerIds: [pB.id], playerNames: [pB.displayName] },
    };
  };

  const pickNextFixedPartnerMatch = (
    eligibleIds: ReadonlySet<string>,
    avoidSignature?: string
  ): PickedMatch | null => {
    const availableTeams = fixedTeams.filter(
      (t) => eligibleIds.has(t.players[0].id) && eligibleIds.has(t.players[1].id)
    );
    if (availableTeams.length < 2) return null;

    let bestPair: [FixedTeam, FixedTeam] | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let i = 0; i < availableTeams.length; i++) {
      for (let j = i + 1; j < availableTeams.length; j++) {
        const tA = availableTeams[i];
        const tB = availableTeams[j];
        const gamesA = Math.max(
          gamesPlayed.get(tA.players[0].id) ?? 0,
          gamesPlayed.get(tA.players[1].id) ?? 0
        );
        const gamesB = Math.max(
          gamesPlayed.get(tB.players[0].id) ?? 0,
          gamesPlayed.get(tB.players[1].id) ?? 0
        );
        const lastA = Math.max(
          lastPlayedStep.get(tA.players[0].id) ?? 0,
          lastPlayedStep.get(tA.players[1].id) ?? 0
        );
        const lastB = Math.max(
          lastPlayedStep.get(tB.players[0].id) ?? 0,
          lastPlayedStep.get(tB.players[1].id) ?? 0
        );
        const repeat = fixedTeamPairCounts.get(pairKey(tA.id, tB.id)) ?? 0;
        const sig = getMatchSignature(tA.slot.playerIds, tB.slot.playerIds);
        const deferPen = avoidSignature && sig === avoidSignature ? 50000 : 0;

        const score =
          deferPen +
          (gamesA + gamesB) * 1000 +
          Math.max(gamesA, gamesB) * 200 +
          repeat * 500 +
          (lastA + lastB) * 2 +
          rng() * 0.5;

        if (score < bestScore) {
          bestScore = score;
          bestPair = [tA, tB];
        }
      }
    }

    if (!bestPair) return null;
    const [tA, tB] = bestPair;
    const prevMeetings = fixedTeamPairCounts.get(pairKey(tA.id, tB.id)) ?? 0;
    const flip = prevMeetings % 2 === 1;
    const sideA = flip ? tB : tA;
    const sideB = flip ? tA : tB;
    return {
      teamA: {
        playerIds: [...sideA.slot.playerIds],
        playerNames: [...sideA.slot.playerNames],
      },
      teamB: {
        playerIds: [...sideB.slot.playerIds],
        playerNames: [...sideB.slot.playerNames],
      },
    };
  };

  const pickNextDoublesMatch = (
    eligible: Participant[],
    avoidSignature?: string
  ): PickedMatch | null => {
    if (eligible.length < 4) return null;

    // Sort by fewest games -> longest wait -> deterministic jitter
    const noise = new Map<string, number>();
    for (const p of eligible) noise.set(p.id, rng());

    const sorted = [...eligible].sort((a, b) => {
      const ga = gamesPlayed.get(a.id) ?? 0;
      const gb = gamesPlayed.get(b.id) ?? 0;
      if (ga !== gb) return ga - gb;
      const la = lastPlayedStep.get(a.id) ?? 0;
      const lb = lastPlayedStep.get(b.id) ?? 0;
      if (la !== lb) return la - lb;
      return (noise.get(a.id) ?? 0) - (noise.get(b.id) ?? 0);
    });

    // Include all players up to the 4th player's gamesPlayed tier (capped at 12 for exact search)
    const borderGames = gamesPlayed.get(sorted[3].id) ?? 0;
    let poolSize = 4;
    while (
      poolSize < sorted.length &&
      poolSize < 12 &&
      ((gamesPlayed.get(sorted[poolSize].id) ?? 0) <= borderGames ||
        poolSize < 8)
    ) {
      poolSize += 1;
    }
    const candidates = sorted.slice(0, poolSize);

    let bestTeamA: [Participant, Participant] | null = null;
    let bestTeamB: [Participant, Participant] | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    const getPartner = (a: string, b: string) =>
      partnerCounts.get(pairKey(a, b)) ?? 0;
    const getOpp = (a: string, b: string) =>
      opponentCounts.get(pairKey(a, b)) ?? 0;

    for (let i = 0; i < candidates.length - 3; i++) {
      const p0 = candidates[i];
      const g0 = gamesPlayed.get(p0.id) ?? 0;
      const l0 = lastPlayedStep.get(p0.id) ?? 0;
      for (let j = i + 1; j < candidates.length - 2; j++) {
        const p1 = candidates[j];
        const g1 = gamesPlayed.get(p1.id) ?? 0;
        const l1 = lastPlayedStep.get(p1.id) ?? 0;
        for (let k = j + 1; k < candidates.length - 1; k++) {
          const p2 = candidates[k];
          const g2 = gamesPlayed.get(p2.id) ?? 0;
          const l2 = lastPlayedStep.get(p2.id) ?? 0;
          for (let l = k + 1; l < candidates.length; l++) {
            const p3 = candidates[l];
            const g3 = gamesPlayed.get(p3.id) ?? 0;
            const l3 = lastPlayedStep.get(p3.id) ?? 0;

            const gamesPenalty =
              (g0 + g1 + g2 + g3) * 1000 + Math.max(g0, g1, g2, g3) * 200;
            const waitPenalty = (l0 + l1 + l2 + l3) * 2;

            const splits: Array<[[Participant, Participant], [Participant, Participant]]> = [
              [
                [p0, p1],
                [p2, p3],
              ],
              [
                [p0, p2],
                [p1, p3],
              ],
              [
                [p0, p3],
                [p1, p2],
              ],
            ];

            for (const [tA, tB] of splits) {
              const partnerPenalty =
                (getPartner(tA[0].id, tA[1].id) +
                  getPartner(tB[0].id, tB[1].id)) *
                100;
              const oppPenalty =
                (getOpp(tA[0].id, tB[0].id) +
                  getOpp(tA[0].id, tB[1].id) +
                  getOpp(tA[1].id, tB[0].id) +
                  getOpp(tA[1].id, tB[1].id)) *
                12;
              const sig = getMatchSignature(
                [tA[0].id, tA[1].id],
                [tB[0].id, tB[1].id]
              );
              const deferPen =
                avoidSignature && sig === avoidSignature ? 50000 : 0;

              const score =
                deferPen +
                gamesPenalty +
                partnerPenalty +
                oppPenalty +
                waitPenalty;

              if (score < bestScore) {
                bestScore = score;
                bestTeamA = tA;
                bestTeamB = tB;
              }
            }
          }
        }
      }
    }

    if (!bestTeamA || !bestTeamB) return null;
    return {
      teamA: {
        playerIds: [bestTeamA[0].id, bestTeamA[1].id],
        playerNames: [bestTeamA[0].displayName, bestTeamA[1].displayName],
      },
      teamB: {
        playerIds: [bestTeamB[0].id, bestTeamB[1].id],
        playerNames: [bestTeamB[0].displayName, bestTeamB[1].displayName],
      },
    };
  };

  const selectMatchForPool = (
    freePlayers: Participant[],
    isFirstSlot: boolean
  ): PickedMatch | null => {
    const avoidSig = isFirstSlot ? deferMatchSignature : undefined;
    let pool = freePlayers;

    if (isFirstSlot && deferPlayerIds && deferPlayerIds.size > 0) {
      const nonDeferred = freePlayers.filter((p) => !deferPlayerIds.has(p.id));
      if (generationMode === 'fixed_partner') {
        const nonDefIds = new Set(nonDeferred.map((p) => p.id));
        const usableTeams = fixedTeams.filter(
          (t) => nonDefIds.has(t.players[0].id) && nonDefIds.has(t.players[1].id)
        );
        if (usableTeams.length >= 2) {
          pool = nonDeferred;
        }
      } else if (nonDeferred.length >= minNeeded) {
        pool = nonDeferred;
      }
    }

    if (format === 'singles') {
      return pickNextSinglesMatch(pool, avoidSig);
    }
    if (generationMode === 'fixed_partner') {
      return pickNextFixedPartnerMatch(
        new Set(pool.map((p) => p.id)),
        avoidSig
      );
    }
    return pickNextDoublesMatch(pool, avoidSig);
  };

  const commitSimulatedMatch = (picked: PickedMatch) => {
    stepCounter += 1;
    const allIds = [...picked.teamA.playerIds, ...picked.teamB.playerIds];
    for (const pid of allIds) {
      gamesPlayed.set(pid, (gamesPlayed.get(pid) ?? 0) + 1);
      lastPlayedStep.set(pid, stepCounter);
      simBusyIds.add(pid);
    }
    if (picked.teamA.playerIds.length === 2) {
      const pk = pairKey(picked.teamA.playerIds[0], picked.teamA.playerIds[1]);
      partnerCounts.set(pk, (partnerCounts.get(pk) ?? 0) + 1);
    }
    if (picked.teamB.playerIds.length === 2) {
      const pk = pairKey(picked.teamB.playerIds[0], picked.teamB.playerIds[1]);
      partnerCounts.set(pk, (partnerCounts.get(pk) ?? 0) + 1);
    }
    for (const aId of picked.teamA.playerIds) {
      for (const bId of picked.teamB.playerIds) {
        const ok = pairKey(aId, bId);
        opponentCounts.set(ok, (opponentCounts.get(ok) ?? 0) + 1);
      }
    }
    if (
      format === 'doubles' &&
      picked.teamA.playerIds.length === 2 &&
      picked.teamB.playerIds.length === 2
    ) {
      const tk = pairKey(
        teamCanonicalKey(picked.teamA.playerIds),
        teamCanonicalKey(picked.teamB.playerIds)
      );
      fixedTeamPairCounts.set(tk, (fixedTeamPairCounts.get(tk) ?? 0) + 1);
    }
  };

  // Rolling court finish queue: oldest in_progress court finishes first
  interface ActiveCourtSlot {
    court: number;
    playerIds: string[];
  }
  const activeCourtQueue: ActiveCourtSlot[] = Array.from(
    baseHistory.occupiedCourts.entries()
  )
    .sort(([, a], [, b]) => {
      const sa = a.startedAt ?? getMatchOrder(a);
      const sb = b.startedAt ?? getMatchOrder(b);
      return sa - sb;
    })
    .map(([court, m]) => ({
      court,
      playerIds: getMatchPlayerIds(m),
    }));

  const usedManualOrders = new Set(
    allMatches
      .filter((m) => m.status === 'scheduled' && m.generationMode === 'manual')
      .map((m) => getMatchOrder(m))
  );
  let nextOrderCursor = lockedMaxOrder;
  const allocateNextOrder = () => {
    nextOrderCursor += 1;
    while (usedManualOrders.has(nextOrderCursor)) {
      nextOrderCursor += 1;
    }
    return nextOrderCursor;
  };

  const drafts: GeneratedMatchDraft[] = [];
  let isFirstSlot = true;

  const pushDraft = (court: number, picked: PickedMatch, roundOverride?: number) => {
    const idx = drafts.length;
    drafts.push({
      round:
        roundOverride ??
        lockedMaxRound + 1 + Math.floor(idx / effectiveCourts),
      court,
      order: allocateNextOrder(),
      format,
      generationMode,
      teamA: picked.teamA,
      teamB: picked.teamB,
    });
  };

  if (
    params.courtSchedule &&
    params.courtSchedule.windows.length > 0 &&
    (hasStaggeredCourtWindows(params.courtSchedule.windows) ||
      params.maxRounds !== undefined)
  ) {
    const { windows, matchDurationMs, nowMs } = params.courtSchedule;
    const safeMatchDurationMs = Math.max(60_000, matchDurationMs);
    const windowMap = new Map(
      windows
        .filter((w) => w.court >= 1 && w.court <= effectiveCourts)
        .map((w) => [w.court, w])
    );
    const relevantWindows = Array.from(windowMap.values());
    const minStartMs =
      relevantWindows.length > 0
        ? Math.min(...relevantWindows.map((w) => w.startsAtMs))
        : nowMs;
    const maxEndMs =
      relevantWindows.length > 0
        ? Math.max(...relevantWindows.map((w) => w.endsAtMs))
        : nowMs + safeMatchDurationMs;

    const overtimeAllOpen = nowMs >= maxEndMs;
    let simClockMs = overtimeAllOpen ? nowMs : Math.max(nowMs, minStartMs);

    interface SimCourtEvent {
      kind: 'finish' | 'open';
      court: number;
      timeMs: number;
      playerIds: string[];
    }

    const events: SimCourtEvent[] = [];
    const idleCourts: number[] = [];

    for (let c = 1; c <= effectiveCourts; c++) {
      const liveMatch = baseHistory.occupiedCourts.get(c);
      if (liveMatch) {
        const expectedEnd =
          (liveMatch.startedAt ?? simClockMs) + safeMatchDurationMs;
        events.push({
          kind: 'finish',
          court: c,
          timeMs: Math.max(simClockMs + 60_000, expectedEnd),
          playerIds: getMatchPlayerIds(liveMatch),
        });
        continue;
      }

      const w = windowMap.get(c);
      if (overtimeAllOpen || !w || (simClockMs >= w.startsAtMs && simClockMs < w.endsAtMs)) {
        idleCourts.push(c);
      } else if (simClockMs < w.startsAtMs) {
        events.push({
          kind: 'open',
          court: c,
          timeMs: w.startsAtMs,
          playerIds: [],
        });
      }
    }
    idleCourts.sort((a, b) => a - b);

    let waveRound = lockedMaxRound;
    let overtimeReopened = overtimeAllOpen;

    while (drafts.length < targetCount) {
      if (
        params.maxRounds !== undefined &&
        waveRound >= lockedMaxRound + params.maxRounds
      ) {
        break;
      }

      if (idleCourts.length > 0) {
        const nextWaveRound = waveRound + 1;
        const remainingIdle: number[] = [];
        let assignedInWave = 0;

        for (const court of idleCourts) {
          if (drafts.length >= targetCount) {
            remainingIdle.push(court);
            continue;
          }
          const freePlayers = players.filter((p) => !simBusyIds.has(p.id));
          const picked = selectMatchForPool(freePlayers, isFirstSlot);
          if (!picked) {
            remainingIdle.push(court);
            continue;
          }

          commitSimulatedMatch(picked);
          pushDraft(court, picked, nextWaveRound);
          events.push({
            kind: 'finish',
            court,
            timeMs: simClockMs + safeMatchDurationMs,
            playerIds: [...picked.teamA.playerIds, ...picked.teamB.playerIds],
          });
          isFirstSlot = false;
          assignedInWave += 1;
        }

        idleCourts.splice(0, idleCourts.length, ...remainingIdle);
        if (assignedInWave > 0) {
          waveRound = nextWaveRound;
          if (drafts.length >= targetCount) break;
          if (
            params.maxRounds !== undefined &&
            waveRound >= lockedMaxRound + params.maxRounds
          ) {
            break;
          }
          // If more idle courts remain but players weren't available, fall through to advance clock
          if (events.length === 0) break;
        } else if (events.length === 0) {
          break;
        }
      }

      if (events.length === 0) {
        if (!overtimeReopened) {
          overtimeReopened = true;
          for (let c = 1; c <= effectiveCourts; c++) {
            if (!idleCourts.includes(c)) idleCourts.push(c);
          }
          idleCourts.sort((a, b) => a - b);
          continue;
        }
        break;
      }

      events.sort((a, b) => {
        if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
        if (a.kind !== b.kind) return a.kind === 'finish' ? -1 : 1;
        return a.court - b.court;
      });

      const nextTime = events[0].timeMs;
      simClockMs = Math.max(simClockMs, nextTime);
      if (simClockMs >= maxEndMs) {
        overtimeReopened = true;
      }

      while (events.length > 0 && events[0].timeMs <= simClockMs) {
        const ev = events.shift()!;
        if (ev.kind === 'finish') {
          for (const pid of ev.playerIds) {
            simBusyIds.delete(pid);
          }
          const w = windowMap.get(ev.court);
          if (
            overtimeReopened ||
            !w ||
            simClockMs < w.endsAtMs
          ) {
            if (!idleCourts.includes(ev.court)) {
              idleCourts.push(ev.court);
            }
          }
        } else {
          if (!idleCourts.includes(ev.court)) {
            idleCourts.push(ev.court);
          }
        }
      }
      idleCourts.sort((a, b) => a - b);
    }

    return drafts;
  }

  // Step 1: Immediately assign conflict-free matches to currently open courts
  const openCourts = getAvailableCourts(
    effectiveCourts,
    baseHistory.occupiedCourts
  );
  for (const court of openCourts) {
    if (drafts.length >= targetCount) break;
    const freePlayers = players.filter((p) => !simBusyIds.has(p.id));
    const picked = selectMatchForPool(freePlayers, isFirstSlot);
    if (!picked) break;

    commitSimulatedMatch(picked);
    pushDraft(court, picked);
    activeCourtQueue.push({
      court,
      playerIds: [...picked.teamA.playerIds, ...picked.teamB.playerIds],
    });
    isFirstSlot = false;
  }

  // Step 2: Rolling court simulation for remaining OOP queue slots
  while (drafts.length < targetCount) {
    const finished = activeCourtQueue.shift();
    if (!finished) break;

    for (const pid of finished.playerIds) {
      simBusyIds.delete(pid);
    }

    const freePlayers = players.filter((p) => !simBusyIds.has(p.id));
    const picked = selectMatchForPool(freePlayers, isFirstSlot);
    if (!picked) {
      // If still not enough free players (e.g. a court with >1 active match), keep draining
      if (activeCourtQueue.length === 0) break;
      continue;
    }

    commitSimulatedMatch(picked);
    pushDraft(finished.court, picked);
    activeCourtQueue.push({
      court: finished.court,
      playerIds: [...picked.teamA.playerIds, ...picked.teamB.playerIds],
    });
    isFirstSlot = false;
  }

  return drafts;
}

export type CompleteOopAction =
  | { type: 'noop' }
  | { type: 'recalculate' }
  | { type: 'reassign_court'; matchId: string; court: number };

/**
 * Decides whether completing a match should trigger OOP recalculation or
 * simply reassign the ready front match to the newly opened court.
 * Keeps the "on deck" match stable whenever it has zero busy-player conflicts.
 */
export function evaluateOopAfterComplete(
  updatedMatches: readonly Match[],
  courtsCount: number,
  courtSchedule?: CourtScheduleContext
): CompleteOopAction {
  const history = buildScheduleHistory(updatedMatches);
  const openCourts = getOpenCourtsForSchedule(
    courtsCount,
    history.occupiedCourts,
    courtSchedule
  );
  if (openCourts.length === 0) return { type: 'noop' };

  const scheduledAuto = updatedMatches
    .filter((m) => m.status === 'scheduled' && m.generationMode !== 'manual')
    .sort((a, b) => getMatchOrder(a) - getMatchOrder(b));

  if (scheduledAuto.length === 0) return { type: 'noop' };

  // Check if any of the next `openCourts.length` matches have a busy-player conflict
  const frontSlice = scheduledAuto.slice(0, openCourts.length);
  for (const m of frontSlice) {
    if (getMatchConflicts(m, history).hasConflict) {
      return { type: 'recalculate' };
    }
  }

  // Front match is ready & conflict-free; if its suggested court is currently occupied,
  // reassign it to the first open court without changing its players.
  const firstReady = frontSlice[0];
  if (history.occupiedCourts.has(firstReady.court)) {
    return {
      type: 'reassign_court',
      matchId: firstReady.id,
      court: openCourts[0],
    };
  }

  return { type: 'noop' };
}
