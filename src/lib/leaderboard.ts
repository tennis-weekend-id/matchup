import {
  normalizePlayerName,
  resolveLeaderboardIdentity,
} from './guestIdentity';
import type {
  GuestLinkTarget,
  LeaderboardRow,
  Match,
  MatchFormat,
  Sport,
} from '../types';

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

export function computeLeaderboard(
  matches: Match[],
  sportFilter: Sport | 'all' = 'all',
  options?: {
    formatFilter?: MatchFormat | 'all';
    includeWalkInGuests?: boolean;
    guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
    seasonYear?: number;
    meetDateById?: ReadonlyMap<string, string>;
  }
): LeaderboardRow[] {
  const formatFilter = options?.formatFilter ?? 'all';
  const includeGuests = options?.includeWalkInGuests ?? true;
  const guestLinks = options?.guestLinks;
  const seasonYear = options?.seasonYear;
  const meetDateById = options?.meetDateById;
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
    };
    statsMap.set(canonicalId, created);
    return created;
  }

  for (const match of matches) {
    if (match.status !== 'completed' || !match.score) continue;
    if (sportFilter !== 'all' && match.sport !== sportFilter) continue;
    if (formatFilter !== 'all' && getMatchFormat(match) !== formatFilter) {
      continue;
    }
    if (
      seasonYear !== undefined &&
      getMatchSeasonYear(match, meetDateById) !== seasonYear
    ) {
      continue;
    }

    const { winner, teamATotal, teamBTotal } = match.score;
    if (!winner) continue;

    const seenInMatch = new Set<string>();

    const recordSide = (
      playerIds: string[],
      playerNames: string[],
      side: 'A' | 'B'
    ) => {
      const scored = side === 'A' ? teamATotal : teamBTotal;
      const conceded = side === 'A' ? teamBTotal : teamATotal;
      const isWin = winner === side;
      const isDraw = winner === 'draw';

      playerIds.forEach((pid, idx) => {
        const rawName = playerNames[idx] || 'Player';
        const resolved = resolveLeaderboardIdentity(pid, rawName, guestLinks);
        if (!includeGuests && resolved.isWalkInGuest) return;
        if (seenInMatch.has(resolved.canonicalId)) return;
        seenInMatch.add(resolved.canonicalId);

        const entry = getOrCreate(
          resolved.canonicalId,
          resolved.displayName,
          resolved.isWalkInGuest,
          resolved.wasLinkedFromGuest
        );
        entry.mp += 1;
        if (isWin) entry.wins += 1;
        else if (isDraw) entry.draws += 1;
        else entry.losses += 1;

        entry.scoreFor += scored;
        entry.scoreAgainst += conceded;
        entry.sportCounts[match.sport] =
          (entry.sportCounts[match.sport] ?? 0) + 1;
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
    };
  });

  rows.sort((a, b) => {
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.diff !== a.diff) return b.diff - a.diff;
    return a.displayName.localeCompare(b.displayName);
  });

  return rows;
}
