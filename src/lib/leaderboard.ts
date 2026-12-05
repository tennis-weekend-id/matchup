import type { LeaderboardRow, Match, Sport } from '../types';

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

export function computeLeaderboard(
  matches: Match[],
  sportFilter: Sport | 'all' = 'all',
  options?: { includeWalkInGuests?: boolean }
): LeaderboardRow[] {
  const includeGuests = options?.includeWalkInGuests ?? true;
  const statsMap = new Map<string, MutableStats>();

  function getOrCreate(playerId: string, displayName: string): MutableStats {
    const existing = statsMap.get(playerId);
    if (existing) {
      if (displayName && displayName !== existing.displayName) {
        existing.displayName = displayName;
      }
      return existing;
    }

    const created: MutableStats = {
      playerId,
      displayName,
      isWalkInGuest: playerId.startsWith('guest_'),
      mp: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      scoreFor: 0,
      scoreAgainst: 0,
      sportCounts: {},
    };
    statsMap.set(playerId, created);
    return created;
  }

  for (const match of matches) {
    if (match.status !== 'completed' || !match.score) continue;
    if (sportFilter !== 'all' && match.sport !== sportFilter) continue;

    const { winner, teamATotal, teamBTotal } = match.score;
    if (!winner) continue;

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
        if (!includeGuests && pid.startsWith('guest_')) return;
        const name = playerNames[idx] || 'Player';
        const entry = getOrCreate(pid, name);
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
