import type {
  GenerationMode,
  MatchFormat,
  Participant,
  TeamSlot,
} from '../types';

export interface GeneratedMatchDraft {
  round: number;
  court: number;
  order?: number;
  format: MatchFormat;
  generationMode: GenerationMode;
  teamA: TeamSlot;
  teamB: TeamSlot;
}

export interface GenerationResult {
  matches: GeneratedMatchDraft[];
  sitOutsByRound: Record<number, Participant[]>;
  cyclesCompleted?: number;
}

export interface FixedTeam {
  id: string;
  players: [Participant, Participant];
  slot: TeamSlot;
}

export interface MatchHistorySeed {
  gamesPlayed: ReadonlyMap<string, number>;
  lastPlayedStep: ReadonlyMap<string, number>;
  partnerCounts: ReadonlyMap<string, number>;
  opponentCounts: ReadonlyMap<string, number>;
  fixedTeamPairCounts: ReadonlyMap<string, number>;
}

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

export function teamCanonicalKey(playerIds: readonly string[]): string {
  return [...playerIds].sort().join('__');
}

export function computeSingleCycleRounds(
  entityCount: number,
  courtsCount: number
): number {
  if (entityCount < 2) return 0;
  const effectiveCourts = Math.max(
    1,
    Math.min(Math.trunc(courtsCount), Math.floor(entityCount / 2))
  );
  const totalPairs = (entityCount * (entityCount - 1)) / 2;
  return Math.max(1, Math.ceil(totalPairs / effectiveCourts));
}

/**
 * Generates a balanced Singles (1v1) Round Robin schedule across `courtsCount`
 * courts/tables.
 * - When `maxRounds` is omitted, schedules 1 complete cycle (every unique pair once).
 * - When `maxRounds` is specified (e.g. 2 players requesting 3 rounds), repeats
 *   cycles cleanly until `maxRounds` is reached, alternating sides and minimizing
 *   repeat pairings using optional `history`.
 */
export function generateSinglesRoundRobin(
  players: Participant[],
  courtsCount: number,
  options?: {
    maxRounds?: number;
    rng?: () => number;
    history?: MatchHistorySeed;
  }
): GenerationResult {
  if (players.length < 2) {
    throw new Error('At least 2 players are required for Singles matches.');
  }
  const effectiveCourts = Math.max(
    1,
    Math.min(Math.trunc(courtsCount), Math.floor(players.length / 2))
  );
  const rng = options?.rng ?? Math.random;
  const shuffled = shuffleArray(players, rng);
  const history = options?.history;

  const hasExplicitMaxRounds =
    options?.maxRounds !== undefined && Number.isFinite(options.maxRounds);
  const maxRounds = hasExplicitMaxRounds
    ? Math.max(1, Math.min(30, Math.trunc(options!.maxRounds!)))
    : Number.POSITIVE_INFINITY;

  interface PendingPair {
    a: Participant;
    b: Participant;
  }

  const buildCyclePairs = (cycleNum: number): PendingPair[] => {
    const flip = cycleNum % 2 === 0;
    const list: PendingPair[] = [];
    for (let i = 0; i < shuffled.length; i++) {
      for (let j = i + 1; j < shuffled.length; j++) {
        list.push(
          flip
            ? { a: shuffled[j], b: shuffled[i] }
            : { a: shuffled[i], b: shuffled[j] }
        );
      }
    }
    return list;
  };

  let cycle = 1;
  let pending: PendingPair[] = buildCyclePairs(cycle);

  const playedCount = new Map<string, number>();
  const lastPlayedStep = new Map<string, number>();
  const pairPlayedCount = new Map<string, number>();

  for (const p of shuffled) {
    playedCount.set(p.id, history?.gamesPlayed.get(p.id) ?? 0);
    lastPlayedStep.set(p.id, history?.lastPlayedStep.get(p.id) ?? 0);
  }
  if (history) {
    for (const [k, v] of history.opponentCounts.entries()) {
      pairPlayedCount.set(k, v);
    }
  }

  let stepCounter = Math.max(0, ...Array.from(lastPlayedStep.values()));
  const matches: GeneratedMatchDraft[] = [];
  const sitOutsByRound: Record<number, Participant[]> = {};

  let round = 1;
  while (round <= maxRounds) {
    if (pending.length === 0) {
      if (!hasExplicitMaxRounds) break;
      cycle += 1;
      pending = buildCyclePairs(cycle);
    }

    const busyIds = new Set<string>();
    const roundMatches: PendingPair[] = [];

    // Greedy round packing prioritizing least-repeated pairs, fewest games, longest wait
    for (let c = 0; c < effectiveCourts; c++) {
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < pending.length; i++) {
        const pair = pending[i];
        if (busyIds.has(pair.a.id) || busyIds.has(pair.b.id)) continue;

        const gamesA = playedCount.get(pair.a.id) ?? 0;
        const gamesB = playedCount.get(pair.b.id) ?? 0;
        const lastA = lastPlayedStep.get(pair.a.id) ?? 0;
        const lastB = lastPlayedStep.get(pair.b.id) ?? 0;
        const repeatCount = pairPlayedCount.get(pairKey(pair.a.id, pair.b.id)) ?? 0;

        // Lower score = higher priority to play this round
        const priorityScore =
          repeatCount * 10000 +
          (gamesA + gamesB) * 100 +
          Math.max(gamesA, gamesB) * 20 +
          (lastA + lastB);

        if (priorityScore < bestScore) {
          bestScore = priorityScore;
          bestIdx = i;
        }
      }

      if (bestIdx === -1) break;
      const chosen = pending.splice(bestIdx, 1)[0];
      busyIds.add(chosen.a.id);
      busyIds.add(chosen.b.id);
      roundMatches.push(chosen);
    }

    if (roundMatches.length === 0) break;

    stepCounter += 1;
    roundMatches.forEach((m, idx) => {
      playedCount.set(m.a.id, (playedCount.get(m.a.id) ?? 0) + 1);
      playedCount.set(m.b.id, (playedCount.get(m.b.id) ?? 0) + 1);
      lastPlayedStep.set(m.a.id, stepCounter);
      lastPlayedStep.set(m.b.id, stepCounter);
      const pk = pairKey(m.a.id, m.b.id);
      pairPlayedCount.set(pk, (pairPlayedCount.get(pk) ?? 0) + 1);

      matches.push({
        round,
        court: idx + 1,
        format: 'singles',
        generationMode: 'round_robin',
        teamA: { playerIds: [m.a.id], playerNames: [m.a.displayName] },
        teamB: { playerIds: [m.b.id], playerNames: [m.b.displayName] },
      });
    });

    sitOutsByRound[round] = shuffled.filter((p) => !busyIds.has(p.id));
    round += 1;
  }

  return { matches, sitOutsByRound, cyclesCompleted: cycle };
}

/**
 * Generates a Rotating-Partner Doubles (2v2) schedule across `roundsCount` rounds.
 * Guarantees fair sit-out rotation (maxGames - minGames <= 1) and optimizes
 * partner & opponent diversity across every round, optionally seeded from prior
 * played/ongoing `history`.
 */
export function generateDoublesRotatingPartners(
  players: Participant[],
  courtsCount: number,
  roundsCount: number,
  options?: { rng?: () => number; history?: MatchHistorySeed }
): GenerationResult {
  if (players.length < 4) {
    throw new Error('At least 4 players are required for Doubles matches.');
  }

  const effectiveCourts = Math.max(
    1,
    Math.min(Math.trunc(courtsCount), Math.floor(players.length / 4))
  );
  const totalRounds = Math.max(1, Math.min(20, Math.trunc(roundsCount)));
  const rng = options?.rng ?? Math.random;
  const history = options?.history;
  const pool = shuffleArray(players, rng);

  const gamesPlayed = new Map<string, number>();
  const lastPlayedStep = new Map<string, number>();
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();

  for (const p of pool) {
    gamesPlayed.set(p.id, history?.gamesPlayed.get(p.id) ?? 0);
    lastPlayedStep.set(p.id, history?.lastPlayedStep.get(p.id) ?? 0);
  }
  if (history) {
    for (const [k, v] of history.partnerCounts.entries()) {
      partnerCounts.set(k, v);
    }
    for (const [k, v] of history.opponentCounts.entries()) {
      opponentCounts.set(k, v);
    }
  }

  let stepCounter = Math.max(0, ...Array.from(lastPlayedStep.values()));

  const getPartnerCount = (a: string, b: string) =>
    partnerCounts.get(pairKey(a, b)) ?? 0;
  const getOpponentCount = (a: string, b: string) =>
    opponentCounts.get(pairKey(a, b)) ?? 0;

  const incPartner = (a: string, b: string) => {
    const k = pairKey(a, b);
    partnerCounts.set(k, (partnerCounts.get(k) ?? 0) + 1);
  };
  const incOpponent = (a: string, b: string) => {
    const k = pairKey(a, b);
    opponentCounts.set(k, (opponentCounts.get(k) ?? 0) + 1);
  };

  function scoreQuad(
    a1: Participant,
    a2: Participant,
    b1: Participant,
    b2: Participant
  ): number {
    const partnerPenalty =
      getPartnerCount(a1.id, a2.id) * 100 +
      getPartnerCount(b1.id, b2.id) * 100;
    const oppPenalty =
      (getOpponentCount(a1.id, b1.id) +
        getOpponentCount(a1.id, b2.id) +
        getOpponentCount(a2.id, b1.id) +
        getOpponentCount(a2.id, b2.id)) *
      12;
    return partnerPenalty + oppPenalty;
  }

  function bestSplitForFour(quad: Participant[]): {
    teamA: [Participant, Participant];
    teamB: [Participant, Participant];
    cost: number;
  } {
    const [p0, p1, p2, p3] = quad;
    const candidates: Array<{
      teamA: [Participant, Participant];
      teamB: [Participant, Participant];
    }> = [
      { teamA: [p0, p1], teamB: [p2, p3] },
      { teamA: [p0, p2], teamB: [p1, p3] },
      { teamA: [p0, p3], teamB: [p1, p2] },
    ];

    let best = candidates[0];
    let bestCost = Number.POSITIVE_INFINITY;
    for (const c of candidates) {
      const cost = scoreQuad(c.teamA[0], c.teamA[1], c.teamB[0], c.teamB[1]);
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
      }
    }
    return { ...best, cost: bestCost };
  }

  const matches: GeneratedMatchDraft[] = [];
  const sitOutsByRound: Record<number, Participant[]> = {};
  const activeNeeded = effectiveCourts * 4;

  for (let round = 1; round <= totalRounds; round++) {
    // Select players with fewest games played; break ties by longest wait (smallest lastPlayedStep)
    const tieNoise = new Map<string, number>();
    for (const p of pool) {
      tieNoise.set(p.id, rng());
    }
    const sorted = [...pool].sort((a, b) => {
      const ga = gamesPlayed.get(a.id) ?? 0;
      const gb = gamesPlayed.get(b.id) ?? 0;
      if (ga !== gb) return ga - gb;
      const la = lastPlayedStep.get(a.id) ?? 0;
      const lb = lastPlayedStep.get(b.id) ?? 0;
      if (la !== lb) return la - lb;
      return (tieNoise.get(a.id) ?? 0) - (tieNoise.get(b.id) ?? 0);
    });

    const activePlayers = sorted.slice(0, activeNeeded);
    const sitOuts = sorted.slice(activeNeeded);
    sitOutsByRound[round] = sitOuts;

    // Try multiple shuffles to minimize partner/opponent repetition across courts
    const trials = effectiveCourts === 1 ? 1 : 80;
    let bestLayout: Array<{
      teamA: [Participant, Participant];
      teamB: [Participant, Participant];
    }> = [];
    let bestTotalCost = Number.POSITIVE_INFINITY;

    for (let t = 0; t < trials; t++) {
      const arranged = t === 0 ? activePlayers : shuffleArray(activePlayers, rng);
      const layout: Array<{
        teamA: [Participant, Participant];
        teamB: [Participant, Participant];
      }> = [];
      let totalCost = 0;

      for (let c = 0; c < effectiveCourts; c++) {
        const quad = arranged.slice(c * 4, c * 4 + 4);
        const split = bestSplitForFour(quad);
        layout.push({ teamA: split.teamA, teamB: split.teamB });
        totalCost += split.cost;
      }

      if (totalCost < bestTotalCost) {
        bestTotalCost = totalCost;
        bestLayout = layout;
        if (totalCost === 0) break;
      }
    }

    stepCounter += 1;
    bestLayout.forEach((courtMatch, idx) => {
      const [a1, a2] = courtMatch.teamA;
      const [b1, b2] = courtMatch.teamB;

      [a1, a2, b1, b2].forEach((p) => {
        gamesPlayed.set(p.id, (gamesPlayed.get(p.id) ?? 0) + 1);
        lastPlayedStep.set(p.id, stepCounter);
      });

      incPartner(a1.id, a2.id);
      incPartner(b1.id, b2.id);
      incOpponent(a1.id, b1.id);
      incOpponent(a1.id, b2.id);
      incOpponent(a2.id, b1.id);
      incOpponent(a2.id, b2.id);

      matches.push({
        round,
        court: idx + 1,
        format: 'doubles',
        generationMode: 'round_robin',
        teamA: {
          playerIds: [a1.id, a2.id],
          playerNames: [a1.displayName, a2.displayName],
        },
        teamB: {
          playerIds: [b1.id, b2.id],
          playerNames: [b1.displayName, b2.displayName],
        },
      });
    });
  }

  return { matches, sitOutsByRound };
}

/**
 * Pairs players into fixed 2-player teams (either shuffled or in order).
 * Returns formed teams plus any single leftover player when count is odd.
 */
export function pairPlayersIntoFixedTeams(
  players: Participant[],
  options?: { shuffle?: boolean; rng?: () => number }
): { teams: FixedTeam[]; unpaired: Participant | null } {
  const ordered = options?.shuffle
    ? shuffleArray(players, options.rng)
    : [...players];

  const teams: FixedTeam[] = [];
  for (let i = 0; i + 1 < ordered.length; i += 2) {
    const p1 = ordered[i];
    const p2 = ordered[i + 1];
    teams.push({
      id: teamCanonicalKey([p1.id, p2.id]),
      players: [p1, p2],
      slot: {
        playerIds: [p1.id, p2.id],
        playerNames: [p1.displayName, p2.displayName],
      },
    });
  }

  const unpaired = ordered.length % 2 === 1 ? ordered[ordered.length - 1] : null;
  return { teams, unpaired };
}

/**
 * Generates a Round Robin schedule among fixed 2-player teams.
 * - When `maxRounds` is omitted, schedules 1 complete cycle.
 * - When `maxRounds` is provided, repeats cycles cleanly up to `maxRounds`.
 */
export function generateFixedPartnerSchedule(
  teams: FixedTeam[],
  courtsCount: number,
  options?: {
    maxRounds?: number;
    rng?: () => number;
    history?: MatchHistorySeed;
  }
): GenerationResult {
  if (teams.length < 2) {
    throw new Error('At least 2 fixed teams (4 players) are required.');
  }

  const effectiveCourts = Math.max(
    1,
    Math.min(Math.trunc(courtsCount), Math.floor(teams.length / 2))
  );
  const rng = options?.rng ?? Math.random;
  const history = options?.history;
  const shuffledTeams = shuffleArray(teams, rng);

  const hasExplicitMaxRounds =
    options?.maxRounds !== undefined && Number.isFinite(options.maxRounds);
  const maxRounds = hasExplicitMaxRounds
    ? Math.max(1, Math.min(30, Math.trunc(options!.maxRounds!)))
    : Number.POSITIVE_INFINITY;

  interface PendingTeamMatch {
    a: FixedTeam;
    b: FixedTeam;
  }

  const buildCycleTeamPairs = (cycleNum: number): PendingTeamMatch[] => {
    const flip = cycleNum % 2 === 0;
    const list: PendingTeamMatch[] = [];
    for (let i = 0; i < shuffledTeams.length; i++) {
      for (let j = i + 1; j < shuffledTeams.length; j++) {
        list.push(
          flip
            ? { a: shuffledTeams[j], b: shuffledTeams[i] }
            : { a: shuffledTeams[i], b: shuffledTeams[j] }
        );
      }
    }
    return list;
  };

  let cycle = 1;
  let pending: PendingTeamMatch[] = buildCycleTeamPairs(cycle);

  const canonicalIdForTeam = (t: FixedTeam) =>
    teamCanonicalKey(t.slot.playerIds);

  const playedCount = new Map<string, number>();
  const lastPlayedStep = new Map<string, number>();
  const teamPairCount = new Map<string, number>();

  for (const t of shuffledTeams) {
    const cid = canonicalIdForTeam(t);
    const p1Games = history?.gamesPlayed.get(t.players[0].id) ?? 0;
    const p2Games = history?.gamesPlayed.get(t.players[1].id) ?? 0;
    const p1Last = history?.lastPlayedStep.get(t.players[0].id) ?? 0;
    const p2Last = history?.lastPlayedStep.get(t.players[1].id) ?? 0;
    playedCount.set(cid, Math.max(p1Games, p2Games));
    lastPlayedStep.set(cid, Math.max(p1Last, p2Last));
  }
  if (history) {
    for (const [k, v] of history.fixedTeamPairCounts.entries()) {
      teamPairCount.set(k, v);
    }
  }

  let stepCounter = Math.max(0, ...Array.from(lastPlayedStep.values()));
  const matches: GeneratedMatchDraft[] = [];
  const sitOutsByRound: Record<number, Participant[]> = {};

  let round = 1;
  while (round <= maxRounds) {
    if (pending.length === 0) {
      if (!hasExplicitMaxRounds) break;
      cycle += 1;
      pending = buildCycleTeamPairs(cycle);
    }

    const busyTeamIds = new Set<string>();
    const roundMatches: PendingTeamMatch[] = [];

    for (let c = 0; c < effectiveCourts; c++) {
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < pending.length; i++) {
        const pair = pending[i];
        const cidA = canonicalIdForTeam(pair.a);
        const cidB = canonicalIdForTeam(pair.b);
        if (busyTeamIds.has(cidA) || busyTeamIds.has(cidB)) continue;

        const gamesA = playedCount.get(cidA) ?? 0;
        const gamesB = playedCount.get(cidB) ?? 0;
        const lastA = lastPlayedStep.get(cidA) ?? 0;
        const lastB = lastPlayedStep.get(cidB) ?? 0;
        const repeatCount = teamPairCount.get(pairKey(cidA, cidB)) ?? 0;

        const priority =
          repeatCount * 10000 +
          (gamesA + gamesB) * 100 +
          Math.max(gamesA, gamesB) * 20 +
          (lastA + lastB);

        if (priority < bestScore) {
          bestScore = priority;
          bestIdx = i;
        }
      }

      if (bestIdx === -1) break;
      const chosen = pending.splice(bestIdx, 1)[0];
      busyTeamIds.add(canonicalIdForTeam(chosen.a));
      busyTeamIds.add(canonicalIdForTeam(chosen.b));
      roundMatches.push(chosen);
    }

    if (roundMatches.length === 0) break;

    stepCounter += 1;
    roundMatches.forEach((m, idx) => {
      const cidA = canonicalIdForTeam(m.a);
      const cidB = canonicalIdForTeam(m.b);
      playedCount.set(cidA, (playedCount.get(cidA) ?? 0) + 1);
      playedCount.set(cidB, (playedCount.get(cidB) ?? 0) + 1);
      lastPlayedStep.set(cidA, stepCounter);
      lastPlayedStep.set(cidB, stepCounter);
      const tk = pairKey(cidA, cidB);
      teamPairCount.set(tk, (teamPairCount.get(tk) ?? 0) + 1);

      matches.push({
        round,
        court: idx + 1,
        format: 'doubles',
        generationMode: 'fixed_partner',
        teamA: m.a.slot,
        teamB: m.b.slot,
      });
    });

    sitOutsByRound[round] = shuffledTeams
      .filter((t) => !busyTeamIds.has(canonicalIdForTeam(t)))
      .flatMap((t) => t.players);

    round += 1;
  }

  return { matches, sitOutsByRound, cyclesCompleted: cycle };
}
