import { describe, expect, it } from 'vitest';
import { computeLeaderboard } from '../leaderboard';
import type { Match } from '../../types';

function makeMatch(
  id: string,
  sport: Match['sport'],
  teamAIds: string[],
  teamBIds: string[],
  teamATotal: number,
  teamBTotal: number,
  winner: 'A' | 'B' | 'draw'
): Match {
  return {
    id,
    meetId: 'meet-1',
    sport,
    scoringPresetId:
      sport === 'table_tennis'
        ? 'tt_bo3_11'
        : sport === 'tennis'
        ? 'ten_set_6'
        : 'pad_set_6',
    round: 1,
    court: 1,
    format: teamAIds.length === 1 ? 'singles' : 'doubles',
    generationMode: 'round_robin',
    teamA: {
      playerIds: teamAIds,
      playerNames: teamAIds.map((p) => p.toUpperCase()),
    },
    teamB: {
      playerIds: teamBIds,
      playerNames: teamBIds.map((p) => p.toUpperCase()),
    },
    score: {
      sets: [{ a: teamATotal, b: teamBTotal }],
      teamATotal,
      teamBTotal,
      teamASetsWon: winner === 'A' ? 1 : 0,
      teamBSetsWon: winner === 'B' ? 1 : 0,
      winner,
    },
    status: 'completed',
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('computeLeaderboard', () => {
  it('ranks by Win Rate %, then Total Wins, then Diff (+/-)', () => {
    const matches: Match[] = [
      // Alice: 2 matches, 1W 1L -> 50%, diff +2
      makeMatch('m1', 'padel', ['alice'], ['bob'], 6, 2, 'A'),
      makeMatch('m2', 'padel', ['alice'], ['carol'], 4, 6, 'B'),
      // Carol: 2 matches, 1W 1L -> 50%, diff -1 (beat Alice +2, lost to Dave -3)
      makeMatch('m3', 'padel', ['carol'], ['dave'], 3, 6, 'B'),
      // Dave: 1 match, 1W 0L -> 100%, diff +3
    ];

    const rows = computeLeaderboard(matches, 'padel');
    expect(rows.map((r) => r.playerId)).toEqual([
      'dave',
      'alice',
      'carol',
      'bob',
    ]);

    expect(rows[0].winRate).toBe(100);
    expect(rows[1].winRate).toBe(50);
    expect(rows[1].diff).toBe(2);
    expect(rows[2].winRate).toBe(50);
    expect(rows[2].diff).toBe(-1);
    expect(rows[3].winRate).toBe(0);
  });

  it('breaks equal Win Rate % by Total Wins before Diff', () => {
    const matches: Match[] = [
      // P1: 2/2 wins (100%, 2 wins, diff +2)
      makeMatch('m1', 'tennis', ['p1'], ['p3'], 6, 5, 'A'),
      makeMatch('m2', 'tennis', ['p1'], ['p4'], 6, 5, 'A'),
      // P2: 1/1 win (100%, 1 win, diff +6)
      makeMatch('m3', 'tennis', ['p2'], ['p5'], 6, 0, 'A'),
    ];

    const rows = computeLeaderboard(matches, 'tennis');
    expect(rows[0].playerId).toBe('p1');
    expect(rows[1].playerId).toBe('p2');
  });

  it('filters by sport and optionally excludes walk-in guests', () => {
    const matches: Match[] = [
      makeMatch('m1', 'table_tennis', ['u1'], ['guest_abc'], 22, 16, 'A'),
      makeMatch('m2', 'padel', ['u2'], ['u3'], 6, 3, 'A'),
    ];

    const ttOnly = computeLeaderboard(matches, 'table_tennis', {
      includeWalkInGuests: false,
    });
    expect(ttOnly).toHaveLength(1);
    expect(ttOnly[0].playerId).toBe('u1');
  });
});
