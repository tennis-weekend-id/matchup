import type {
  GenerationMode,
  MatchFormat,
  Participant,
  TeamSlot,
} from '../types';

export interface GeneratedMatchDraft {
  round: number;
  court: number;
  format: MatchFormat;
  generationMode: GenerationMode;
  teamA: TeamSlot;
  teamB: TeamSlot;
}

export interface GenerationResult {
  matches: GeneratedMatchDraft[];
  sitOutsByRound: Record<number, Participant[]>;
}

export interface FixedTeam {
  id: string;
  players: [Participant, Participant];
  slot: TeamSlot;
}

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

/**
 * Generates a balanced Singles (1v1) Round Robin schedule across `courtsCount`
 * courts/tables. Every unique pair meets once; when players cannot all play in
 * the same round, sit-outs rotate evenly so maxGames - minGames <= 1.
 */
export function generateSinglesRoundRobin(
  players: Participant[],
  courtsCount: number,
  options?: { maxRounds?: number; rng?: () => number }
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

  // Build all unique pairings
  interface PendingPair {
    a: Participant;
    b: Participant;
  }
  const pending: PendingPair[] = [];
  for (let i = 0; i < shuffled.length; i++) {
    for (let j = i + 1; j < shuffled.length; j++) {
      pending.push({ a: shuffled[i], b: shuffled[j] });
    }
  }

  const playedCount = new Map<string, number>();
  const lastPlayedRound = new Map<string, number>();
  for (const p of shuffled) {
    playedCount.set(p.id, 0);
    lastPlayedRound.set(p.id, 0);
  }

  const matches: GeneratedMatchDraft[] = [];
  const sitOutsByRound: Record<number, Participant[]> = {};
  const maxRounds = options?.maxRounds ?? Number.POSITIVE_INFINITY;

  let round = 1;
  while (pending.length > 0 && round <= maxRounds) {
    const busyIds = new Set<string>();
    const roundMatches: PendingPair[] = [];

    // Greedy round packing prioritizing players with fewest games / longest wait
    for (let c = 0; c < effectiveCourts; c++) {
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < pending.length; i++) {
        const pair = pending[i];
        if (busyIds.has(pair.a.id) || busyIds.has(pair.b.id)) continue;

        const gamesA = playedCount.get(pair.a.id) ?? 0;
        const gamesB = playedCount.get(pair.b.id) ?? 0;
        const lastA = lastPlayedRound.get(pair.a.id) ?? 0;
        const lastB = lastPlayedRound.get(pair.b.id) ?? 0;

        // Lower score = higher priority to play this round
        const priorityScore =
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

    roundMatches.forEach((m, idx) => {
      playedCount.set(m.a.id, (playedCount.get(m.a.id) ?? 0) + 1);
      playedCount.set(m.b.id, (playedCount.get(m.b.id) ?? 0) + 1);
      lastPlayedRound.set(m.a.id, round);
      lastPlayedRound.set(m.b.id, round);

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

  return { matches, sitOutsByRound };
}

/**
 * Generates a Rotating-Partner Doubles (2v2) schedule across `roundsCount` rounds.
 * Guarantees fair sit-out rotation (maxSitOuts - minSitOuts <= 1) and optimizes
 * partner & opponent diversity across every round.
 */
export function generateDoublesRotatingPartners(
  players: Participant[],
  courtsCount: number,
  roundsCount: number,
  options?: { rng?: () => number }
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
  const pool = shuffleArray(players, rng);

  const gamesPlayed = new Map<string, number>();
  const lastSatOutRound = new Map<string, number>();
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();

  for (const p of pool) {
    gamesPlayed.set(p.id, 0);
    lastSatOutRound.set(p.id, 0);
  }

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
    // Select players with fewest games played; break ties with most recent sit-out
    const sorted = [...pool].sort((a, b) => {
      const ga = gamesPlayed.get(a.id) ?? 0;
      const gb = gamesPlayed.get(b.id) ?? 0;
      if (ga !== gb) return ga - gb;
      const sa = lastSatOutRound.get(a.id) ?? 0;
      const sb = lastSatOutRound.get(b.id) ?? 0;
      if (sa !== sb) return sb - sa;
      return rng() - 0.5;
    });

    const activePlayers = sorted.slice(0, activeNeeded);
    const sitOuts = sorted.slice(activeNeeded);
    sitOutsByRound[round] = sitOuts;

    for (const s of sitOuts) {
      lastSatOutRound.set(s.id, round);
    }

    // Try multiple shuffles to minimize partner/opponent repetition across courts
    const trials = effectiveCourts === 1 ? 1 : 48;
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

    bestLayout.forEach((courtMatch, idx) => {
      const [a1, a2] = courtMatch.teamA;
      const [b1, b2] = courtMatch.teamB;

      [a1, a2, b1, b2].forEach((p) => {
        gamesPlayed.set(p.id, (gamesPlayed.get(p.id) ?? 0) + 1);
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
      id: `${p1.id}__${p2.id}`,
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
 */
export function generateFixedPartnerSchedule(
  teams: FixedTeam[],
  courtsCount: number,
  options?: { maxRounds?: number; rng?: () => number }
): GenerationResult {
  if (teams.length < 2) {
    throw new Error('At least 2 fixed teams (4 players) are required.');
  }

  const effectiveCourts = Math.max(
    1,
    Math.min(Math.trunc(courtsCount), Math.floor(teams.length / 2))
  );
  const rng = options?.rng ?? Math.random;
  const shuffledTeams = shuffleArray(teams, rng);

  interface PendingTeamMatch {
    a: FixedTeam;
    b: FixedTeam;
  }
  const pending: PendingTeamMatch[] = [];
  for (let i = 0; i < shuffledTeams.length; i++) {
    for (let j = i + 1; j < shuffledTeams.length; j++) {
      pending.push({ a: shuffledTeams[i], b: shuffledTeams[j] });
    }
  }

  const playedCount = new Map<string, number>();
  const lastPlayedRound = new Map<string, number>();
  for (const t of shuffledTeams) {
    playedCount.set(t.id, 0);
    lastPlayedRound.set(t.id, 0);
  }

  const matches: GeneratedMatchDraft[] = [];
  const sitOutsByRound: Record<number, Participant[]> = {};
  const maxRounds = options?.maxRounds ?? Number.POSITIVE_INFINITY;

  let round = 1;
  while (pending.length > 0 && round <= maxRounds) {
    const busyTeamIds = new Set<string>();
    const roundMatches: PendingTeamMatch[] = [];

    for (let c = 0; c < effectiveCourts; c++) {
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < pending.length; i++) {
        const pair = pending[i];
        if (busyTeamIds.has(pair.a.id) || busyTeamIds.has(pair.b.id)) continue;

        const gamesA = playedCount.get(pair.a.id) ?? 0;
        const gamesB = playedCount.get(pair.b.id) ?? 0;
        const lastA = lastPlayedRound.get(pair.a.id) ?? 0;
        const lastB = lastPlayedRound.get(pair.b.id) ?? 0;

        const priority =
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
      busyTeamIds.add(chosen.a.id);
      busyTeamIds.add(chosen.b.id);
      roundMatches.push(chosen);
    }

    if (roundMatches.length === 0) break;

    roundMatches.forEach((m, idx) => {
      playedCount.set(m.a.id, (playedCount.get(m.a.id) ?? 0) + 1);
      playedCount.set(m.b.id, (playedCount.get(m.b.id) ?? 0) + 1);
      lastPlayedRound.set(m.a.id, round);
      lastPlayedRound.set(m.b.id, round);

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
      .filter((t) => !busyTeamIds.has(t.id))
      .flatMap((t) => t.players);

    round += 1;
  }

  return { matches, sitOutsByRound };
}
