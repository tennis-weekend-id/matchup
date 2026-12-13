import {
  normalizePlayerName,
  resolveLeaderboardIdentity,
} from './guestIdentity';
import { buildGmt7StartsAtMs } from './meetStatus';
import type {
  GuestLinkTarget,
  LeaderboardOutcome,
  LeaderboardRow,
  LeaderboardSortKey,
  LeaderboardStreak,
  Match,
  MatchFormat,
  Sport,
} from '../types';

export const QUALIFIED_MIN_MATCHES = 3;

export function getPlayerInitials(name: string): string {
  return (name || 'P')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

interface MutableStats {
  playerId: string;
  displayName: string;
  isWalkInGuest: boolean;
  mp: number;
  wins: number;
  losses: number;
  draws: number;
  scoreFor: number;
  scoreAgainst: number;
  sportCounts: Partial<Record<Sport, number>>;
  outcomes: LeaderboardOutcome[];
  meetIds: Set<string>;
  hasCourtStats: boolean;
}

function computeStreaksFromOutcomes(
  outcomes: readonly LeaderboardOutcome[]
): {
  currentStreak: LeaderboardStreak | null;
  bestWinStreak: number;
} {
  if (outcomes.length === 0) {
    return { currentStreak: null, bestWinStreak: 0 };
  }

  const last = outcomes[outcomes.length - 1];
  let currentCount = 0;
  for (let i = outcomes.length - 1; i >= 0; i -= 1) {
    if (outcomes[i] === last) currentCount += 1;
    else break;
  }

  let bestWinStreak = 0;
  let runningWins = 0;
  for (const outcome of outcomes) {
    if (outcome === 'W') {
      runningWins += 1;
      if (runningWins > bestWinStreak) bestWinStreak = runningWins;
    } else {
      runningWins = 0;
    }
  }

  return {
    currentStreak: { type: last, count: currentCount },
    bestWinStreak,
  };
}

export function getCurrentSeasonYear(now: Date = new Date()): number {
  return now.getFullYear();
}

export function getMatchSeasonYear(
  match: Pick<Match, 'meetId' | 'completedAt' | 'createdAt'>,
  meetDateById?: ReadonlyMap<string, string>
): number {
  const meetDate = meetDateById?.get(match.meetId);
  if (meetDate && /^\d{4}-\d{2}-\d{2}$/.test(meetDate)) {
    return Number(meetDate.slice(0, 4));
  }
  const ts = match.completedAt ?? match.createdAt;
  return new Date(ts).getFullYear();
}

export function getAvailableSeasonYears(
  matches: readonly Pick<Match, 'meetId' | 'completedAt' | 'createdAt' | 'status'>[],
  meetDateById?: ReadonlyMap<string, string>,
  currentYear: number = getCurrentSeasonYear()
): number[] {
  const years = new Set<number>([currentYear]);
  for (const m of matches) {
    if (m.status !== 'completed') continue;
    const yr = getMatchSeasonYear(m, meetDateById);
    if (Number.isInteger(yr) && yr >= 2000 && yr <= 2100) {
      years.add(yr);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

export function filterMatchesBySeason(
  matches: Match[],
  seasonYear: number,
  meetDateById?: ReadonlyMap<string, string>
): Match[] {
  return matches.filter(
    (m) => getMatchSeasonYear(m, meetDateById) === seasonYear
  );
}

export function getMatchFormat(
  match: Pick<Match, 'format' | 'teamA' | 'teamB'>
): MatchFormat {
  if (match.format === 'singles' || match.format === 'doubles') {
    return match.format;
  }
  return match.teamA.playerIds.length <= 1 && match.teamB.playerIds.length <= 1
    ? 'singles'
    : 'doubles';
}

type CompletedScoredMatch = Match & {
  score: NonNullable<Match['score']> & {
    winner: NonNullable<NonNullable<Match['score']>['winner']>;
  };
};

function filterCompletedMatchesForStats(
  matches: readonly Match[],
  sportFilter: Sport | 'all',
  formatFilter: MatchFormat | 'all',
  seasonYear?: number,
  meetDateById?: ReadonlyMap<string, string>
): CompletedScoredMatch[] {
  return matches.filter((match): match is CompletedScoredMatch => {
    if (match.status !== 'completed' || !match.score || !match.score.winner) {
      return false;
    }
    if (sportFilter !== 'all' && match.sport !== sportFilter) return false;
    if (formatFilter !== 'all' && getMatchFormat(match) !== formatFilter) {
      return false;
    }
    if (
      seasonYear !== undefined &&
      getMatchSeasonYear(match, meetDateById) !== seasonYear
    ) {
      return false;
    }
    return true;
  });
}

export function sortLeaderboardRows(
  rows: readonly LeaderboardRow[],
  sortBy: LeaderboardSortKey = 'winRate',
  qualifyMinMatches: number = 0
): LeaderboardRow[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    if (qualifyMinMatches > 0) {
      const aQual = a.mp >= qualifyMinMatches ? 1 : 0;
      const bQual = b.mp >= qualifyMinMatches ? 1 : 0;
      if (bQual !== aQual) return bQual - aQual;
    }

    if (sortBy === 'wins') {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.diff !== a.diff) return b.diff - a.diff;
    } else if (sortBy === 'diff') {
      if (b.diff !== a.diff) return b.diff - a.diff;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.wins !== a.wins) return b.wins - a.wins;
    } else if (sortBy === 'mp') {
      if (b.mp !== a.mp) return b.mp - a.mp;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.wins !== a.wins) return b.wins - a.wins;
    } else {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.diff !== a.diff) return b.diff - a.diff;
    }

    return a.displayName.localeCompare(b.displayName);
  });
  return sorted;
}

export function computeLeaderboard(
  matches: Match[],
  sportFilter: Sport | 'all' = 'all',
  options?: {
    formatFilter?: MatchFormat | 'all';
    includeWalkInGuests?: boolean;
    guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
    guestNames?: ReadonlyMap<string, string>;
    userNames?: ReadonlyMap<string, string>;
    seasonYear?: number;
    meetDateById?: ReadonlyMap<string, string>;
    meetStartsAtMsById?: ReadonlyMap<string, number>;
    sortBy?: LeaderboardSortKey;
    qualifyMinMatches?: number;
  }
): LeaderboardRow[] {
  const formatFilter = options?.formatFilter ?? 'all';
  const includeGuests = options?.includeWalkInGuests ?? true;
  const guestLinks = options?.guestLinks;
  const guestNames = options?.guestNames;
  const userNames = options?.userNames;
  const seasonYear = options?.seasonYear;
  const meetDateById = options?.meetDateById;
  const meetStartsAtMsById = options?.meetStartsAtMsById;
  const sortBy = options?.sortBy ?? 'winRate';
  const qualifyMinMatches = options?.qualifyMinMatches ?? 0;
  const statsMap = new Map<string, MutableStats>();

  function getOrCreate(
    canonicalId: string,
    displayName: string,
    isWalkInGuest: boolean,
    preferIncomingName: boolean
  ): MutableStats {
    const existing = statsMap.get(canonicalId);
    if (existing) {
      if (displayName) {
        if (preferIncomingName) {
          existing.displayName = displayName;
        } else {
          const sameNormalized =
            normalizePlayerName(displayName) ===
            normalizePlayerName(existing.displayName);
          if (!sameNormalized) {
            existing.displayName = displayName;
          } else if (
            existing.displayName === existing.displayName.toLowerCase() &&
            displayName !== displayName.toLowerCase()
          ) {
            existing.displayName = displayName;
          }
        }
      }
      if (!isWalkInGuest) {
        existing.isWalkInGuest = false;
      }
      return existing;
    }

    const created: MutableStats = {
      playerId: canonicalId,
      displayName,
      isWalkInGuest,
      mp: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      scoreFor: 0,
      scoreAgainst: 0,
      sportCounts: {},
      outcomes: [],
      meetIds: new Set<string>(),
      hasCourtStats: false,
    };
    statsMap.set(canonicalId, created);
    return created;
  }

  const filteredMatches = filterCompletedMatchesForStats(
    matches,
    sportFilter,
    formatFilter,
    seasonYear,
    meetDateById
  ).sort((a, b) => {
    const aTime = getMatchMeetDateTime(a, meetStartsAtMsById, meetDateById);
    const bTime = getMatchMeetDateTime(b, meetStartsAtMsById, meetDateById);
    if (aTime !== bTime) return aTime - bTime;
    const aRound = Number.isFinite(a.round) ? a.round : 0;
    const bRound = Number.isFinite(b.round) ? b.round : 0;
    if (aRound !== bRound) return aRound - bRound;
    return (a.completedAt ?? a.createdAt) - (b.completedAt ?? b.createdAt);
  });

  for (const match of filteredMatches) {
    const { winner, teamATotal, teamBTotal } = match.score!;
    if (!winner) continue;

    const seenInMatch = new Set<string>();
    const hasStats = Boolean(match.courtStatsSummary);

    const recordSide = (
      playerIds: string[],
      playerNames: string[],
      side: 'A' | 'B'
    ) => {
      const scored = side === 'A' ? teamATotal : teamBTotal;
      const conceded = side === 'A' ? teamBTotal : teamATotal;
      const isWin = winner === side;
      const isDraw = winner === 'draw';
      const outcome: LeaderboardOutcome = isWin ? 'W' : isDraw ? 'D' : 'L';

      playerIds.forEach((pid, idx) => {
        const rawName = playerNames[idx] || 'Player';
        const resolved = resolveLeaderboardIdentity(
          pid,
          rawName,
          guestLinks,
          guestNames,
          userNames
        );
        if (!includeGuests && resolved.isWalkInGuest) return;
        if (seenInMatch.has(resolved.canonicalId)) return;
        seenInMatch.add(resolved.canonicalId);

        const entry = getOrCreate(
          resolved.canonicalId,
          resolved.displayName,
          resolved.isWalkInGuest,
          resolved.wasLinkedFromGuest ||
            Boolean(guestNames?.has(pid)) ||
            Boolean(userNames?.has(resolved.canonicalId))
        );
        entry.mp += 1;
        if (isWin) entry.wins += 1;
        else if (isDraw) entry.draws += 1;
        else entry.losses += 1;

        entry.scoreFor += scored;
        entry.scoreAgainst += conceded;
        entry.sportCounts[match.sport] =
          (entry.sportCounts[match.sport] ?? 0) + 1;
        entry.outcomes.push(outcome);
        if (match.meetId) entry.meetIds.add(match.meetId);
        if (hasStats) entry.hasCourtStats = true;
      });
    };

    recordSide(match.teamA.playerIds, match.teamA.playerNames, 'A');
    recordSide(match.teamB.playerIds, match.teamB.playerNames, 'B');
  }

  const rows: LeaderboardRow[] = Array.from(statsMap.values()).map((s) => {
    const sportsPlayed = (Object.keys(s.sportCounts) as Sport[]).sort(
      (a, b) => (s.sportCounts[b] ?? 0) - (s.sportCounts[a] ?? 0)
    );
    const primarySport =
      sportFilter !== 'all' ? sportFilter : sportsPlayed[0] ?? 'table_tennis';
    const diff = s.scoreFor - s.scoreAgainst;
    const winRate = s.mp > 0 ? Number(((s.wins / s.mp) * 100).toFixed(1)) : 0;
    const avgDiff = s.mp > 0 ? Number((diff / s.mp).toFixed(1)) : 0;
    const { currentStreak, bestWinStreak } = computeStreaksFromOutcomes(
      s.outcomes
    );

    return {
      playerId: s.playerId,
      displayName: s.displayName,
      primarySport,
      sportsPlayed,
      isWalkInGuest: s.isWalkInGuest,
      mp: s.mp,
      wins: s.wins,
      losses: s.losses,
      draws: s.draws,
      scoreFor: s.scoreFor,
      scoreAgainst: s.scoreAgainst,
      diff,
      winRate,
      recentForm: s.outcomes.slice(-5),
      currentStreak,
      bestWinStreak,
      meetsPlayed: s.meetIds.size,
      avgDiff,
      hasCourtStats: s.hasCourtStats,
    };
  });

  return sortLeaderboardRows(rows, sortBy, qualifyMinMatches);
}

export interface PlayerPartnerStat {
  partnerId: string;
  partnerName: string;
  mp: number;
  wins: number;
  winRate: number;
}

export interface PlayerOpponentStat {
  opponentId: string;
  opponentName: string;
  mp: number;
  wins: number;
  losses: number;
  winRate: number;
}

export interface PlayerRecentMatchItem {
  matchId: string;
  meetId: string;
  round: number;
  sport: Sport;
  format: MatchFormat;
  outcome: 'win' | 'loss' | 'draw';
  scoreSummary: string;
  partnerNames: string[];
  opponentNames: string[];
  meetDateTime: number;
  timestamp: number;
  hasCourtStats?: boolean;
}

export interface PlayerSportBreakdown {
  sport: Sport;
  mp: number;
  wins: number;
  losses: number;
  draws: number;
  diff: number;
  winRate: number;
}

export interface PlayerCourtTelemetrySummary {
  trackedMatches: number;
  maxShotSpeedKmh: number;
  avgInPercentage: number;
  totalRallies: number;
  totalHits: number;
  trackedMatchList: PlayerRecentMatchItem[];
}

export interface PlayerDetailStats {
  playerId: string;
  meetsPlayed: number;
  avgScoreFor: number;
  avgScoreAgainst: number;
  avgDiff: number;
  recentForm: LeaderboardOutcome[];
  currentStreak: LeaderboardStreak | null;
  bestWinStreak: number;
  courtTelemetry: PlayerCourtTelemetrySummary;
  sportBreakdown: PlayerSportBreakdown[];
  topPartners: PlayerPartnerStat[];
  topOpponents: PlayerOpponentStat[];
  recentMatches: PlayerRecentMatchItem[];
}

function getMatchMeetDateTime(
  match: Pick<Match, 'meetId' | 'completedAt' | 'createdAt'>,
  meetStartsAtMsById?: ReadonlyMap<string, number>,
  meetDateById?: ReadonlyMap<string, string>
): number {
  const meetStartsAtMs = meetStartsAtMsById?.get(match.meetId);
  if (typeof meetStartsAtMs === 'number' && Number.isFinite(meetStartsAtMs)) {
    return meetStartsAtMs;
  }
  const meetDate = meetDateById?.get(match.meetId);
  if (meetDate && /^\d{4}-\d{2}-\d{2}$/.test(meetDate)) {
    return buildGmt7StartsAtMs(meetDate, 0);
  }
  return match.completedAt ?? match.createdAt;
}

export function computePlayerDetailStats(
  targetPlayerId: string,
  matches: readonly Match[],
  options?: {
    sportFilter?: Sport | 'all';
    formatFilter?: MatchFormat | 'all';
    guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
    guestNames?: ReadonlyMap<string, string>;
    userNames?: ReadonlyMap<string, string>;
    seasonYear?: number;
    meetDateById?: ReadonlyMap<string, string>;
    meetStartsAtMsById?: ReadonlyMap<string, number>;
    maxRecent?: number;
  }
): PlayerDetailStats {
  const sportFilter = options?.sportFilter ?? 'all';
  const formatFilter = options?.formatFilter ?? 'all';
  const guestLinks = options?.guestLinks;
  const guestNames = options?.guestNames;
  const userNames = options?.userNames;
  const seasonYear = options?.seasonYear;
  const meetDateById = options?.meetDateById;
  const meetStartsAtMsById = options?.meetStartsAtMsById;
  const maxRecent = options?.maxRecent ?? 15;

  const sportMap = new Map<
    Sport,
    { mp: number; wins: number; losses: number; draws: number; diff: number }
  >();
  const partnerMap = new Map<
    string,
    { partnerId: string; partnerName: string; mp: number; wins: number }
  >();
  const opponentMap = new Map<
    string,
    { opponentId: string; opponentName: string; mp: number; wins: number; losses: number }
  >();
  const meetIds = new Set<string>();
  const recentMatches: PlayerRecentMatchItem[] = [];
  const trackedMatchList: PlayerRecentMatchItem[] = [];
  let totalScoreFor = 0;
  let totalScoreAgainst = 0;
  let totalMatches = 0;
  let maxShotSpeedKmh = 0;
  let sumInPct = 0;
  let totalRallies = 0;
  let totalHits = 0;

  const filteredMatches = filterCompletedMatchesForStats(
    matches,
    sportFilter,
    formatFilter,
    seasonYear,
    meetDateById
  );

  for (const match of filteredMatches) {
    const fmt = getMatchFormat(match);

    const resolveSide = (ids: string[], names: string[]) =>
      ids.map((id, idx) =>
        resolveLeaderboardIdentity(
          id,
          names[idx] || 'Player',
          guestLinks,
          guestNames,
          userNames
        )
      );

    const teamA = resolveSide(match.teamA.playerIds, match.teamA.playerNames);
    const teamB = resolveSide(match.teamB.playerIds, match.teamB.playerNames);

    const inA = teamA.some((p) => p.canonicalId === targetPlayerId);
    const inB = teamB.some((p) => p.canonicalId === targetPlayerId);
    if (!inA && !inB) continue;

    const mySide: 'A' | 'B' = inA ? 'A' : 'B';
    const myTeam = inA ? teamA : teamB;
    const oppTeam = inA ? teamB : teamA;
    const { winner, teamATotal, teamBTotal, sets } = match.score;
    const outcome: 'win' | 'loss' | 'draw' =
      winner === 'draw' ? 'draw' : winner === mySide ? 'win' : 'loss';
    const scored = mySide === 'A' ? teamATotal : teamBTotal;
    const conceded = mySide === 'A' ? teamBTotal : teamATotal;
    const diff = scored - conceded;

    totalMatches += 1;
    totalScoreFor += scored;
    totalScoreAgainst += conceded;
    if (match.meetId) meetIds.add(match.meetId);

    const sp = sportMap.get(match.sport) ?? {
      mp: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      diff: 0,
    };
    sp.mp += 1;
    if (outcome === 'win') sp.wins += 1;
    else if (outcome === 'draw') sp.draws += 1;
    else sp.losses += 1;
    sp.diff += diff;
    sportMap.set(match.sport, sp);

    const partners = myTeam.filter((p) => p.canonicalId !== targetPlayerId);
    for (const partner of partners) {
      const existing = partnerMap.get(partner.canonicalId) ?? {
        partnerId: partner.canonicalId,
        partnerName: partner.displayName,
        mp: 0,
        wins: 0,
      };
      existing.mp += 1;
      if (outcome === 'win') existing.wins += 1;
      existing.partnerName = partner.displayName;
      partnerMap.set(partner.canonicalId, existing);
    }

    for (const opp of oppTeam) {
      const existing = opponentMap.get(opp.canonicalId) ?? {
        opponentId: opp.canonicalId,
        opponentName: opp.displayName,
        mp: 0,
        wins: 0,
        losses: 0,
      };
      existing.mp += 1;
      if (outcome === 'win') existing.wins += 1;
      else if (outcome === 'loss') existing.losses += 1;
      existing.opponentName = opp.displayName;
      opponentMap.set(opp.canonicalId, existing);
    }

    const scoreSummary = sets
      .map((s) => (mySide === 'A' ? `${s.a}-${s.b}` : `${s.b}-${s.a}`))
      .join(', ');

    const timestamp = match.completedAt ?? match.createdAt;
    const round = Number.isFinite(match.round) ? match.round : 0;
    const meetDateTime = getMatchMeetDateTime(
      match,
      meetStartsAtMsById,
      meetDateById
    );

    const item: PlayerRecentMatchItem = {
      matchId: match.id,
      meetId: match.meetId,
      round,
      sport: match.sport,
      format: fmt,
      outcome,
      scoreSummary,
      partnerNames: partners.map((p) => p.displayName),
      opponentNames: oppTeam.map((p) => p.displayName),
      meetDateTime,
      timestamp,
      hasCourtStats: Boolean(match.courtStatsSummary),
    };
    recentMatches.push(item);

    if (match.courtStatsSummary) {
      trackedMatchList.push(item);
      if (match.courtStatsSummary.maxShotSpeedKmh > maxShotSpeedKmh) {
        maxShotSpeedKmh = match.courtStatsSummary.maxShotSpeedKmh;
      }
      sumInPct += match.courtStatsSummary.inPercentage;
      totalRallies += match.courtStatsSummary.totalRallies;
      totalHits += match.courtStatsSummary.hitCount;
    }
  }

  recentMatches.sort(
    (a, b) =>
      b.meetDateTime - a.meetDateTime ||
      b.round - a.round ||
      b.timestamp - a.timestamp
  );
  trackedMatchList.sort(
    (a, b) =>
      b.meetDateTime - a.meetDateTime ||
      b.round - a.round ||
      b.timestamp - a.timestamp
  );

  // Chronological oldest -> newest for streaks and L5 form
  const chronologicalOutcomes: LeaderboardOutcome[] = [...recentMatches]
    .reverse()
    .map((m) => (m.outcome === 'win' ? 'W' : m.outcome === 'draw' ? 'D' : 'L'));
  const { currentStreak, bestWinStreak } = computeStreaksFromOutcomes(
    chronologicalOutcomes
  );
  const recentForm = chronologicalOutcomes.slice(-5);

  const sportBreakdown: PlayerSportBreakdown[] = Array.from(
    sportMap.entries()
  )
    .map(([sport, s]) => ({
      sport,
      ...s,
      winRate: s.mp > 0 ? Number(((s.wins / s.mp) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.mp - a.mp);

  const topPartners: PlayerPartnerStat[] = Array.from(partnerMap.values())
    .map((p) => ({
      ...p,
      winRate: p.mp > 0 ? Number(((p.wins / p.mp) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.mp - a.mp || b.winRate - a.winRate)
    .slice(0, 5);

  const topOpponents: PlayerOpponentStat[] = Array.from(opponentMap.values())
    .map((o) => ({
      ...o,
      winRate: o.mp > 0 ? Number(((o.wins / o.mp) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.mp - a.mp || b.winRate - a.winRate)
    .slice(0, 5);

  const trackedMatches = trackedMatchList.length;

  return {
    playerId: targetPlayerId,
    meetsPlayed: meetIds.size,
    avgScoreFor:
      totalMatches > 0
        ? Number((totalScoreFor / totalMatches).toFixed(1))
        : 0,
    avgScoreAgainst:
      totalMatches > 0
        ? Number((totalScoreAgainst / totalMatches).toFixed(1))
        : 0,
    avgDiff:
      totalMatches > 0
        ? Number(((totalScoreFor - totalScoreAgainst) / totalMatches).toFixed(1))
        : 0,
    recentForm,
    currentStreak,
    bestWinStreak,
    courtTelemetry: {
      trackedMatches,
      maxShotSpeedKmh: Number(maxShotSpeedKmh.toFixed(0)),
      avgInPercentage:
        trackedMatches > 0
          ? Number((sumInPct / trackedMatches).toFixed(1))
          : 0,
      totalRallies,
      totalHits,
      trackedMatchList: trackedMatchList.slice(0, 10),
    },
    sportBreakdown,
    topPartners,
    topOpponents,
    recentMatches: recentMatches.slice(0, maxRecent),
  };
}
