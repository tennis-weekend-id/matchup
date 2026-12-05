import { describe, expect, it } from 'vitest';
import {
  generateDoublesRotatingPartners,
  generateFixedPartnerSchedule,
  generateSinglesRoundRobin,
  pairPlayersIntoFixedTeams,
} from '../matchGenerator';
import type { Participant } from '../../types';

function makePlayers(count: number): Participant[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    displayName: `Player ${i + 1}`,
    isGuestWalkIn: false,
    joinedAt: 1000 + i,
  }));
}

function seededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('generateSinglesRoundRobin', () => {
  it('generates all unique pairs for 4 players on 2 courts', () => {
    const players = makePlayers(4);
    const { matches } = generateSinglesRoundRobin(players, 2, {
      rng: seededRng(1),
    });

    // 4 choose 2 = 6 matches
    expect(matches).toHaveLength(6);

    const pairs = new Set(
      matches.map((m) =>
        [m.teamA.playerIds[0], m.teamB.playerIds[0]].sort().join('-')
      )
    );
    expect(pairs.size).toBe(6);
  });

  it('rotates sit-outs fairly for odd player count (5 players, 2 courts)', () => {
    const players = makePlayers(5);
    const { matches, sitOutsByRound } = generateSinglesRoundRobin(players, 2, {
      rng: seededRng(2),
    });

    // 5 choose 2 = 10 matches across 5 rounds
    expect(matches).toHaveLength(10);
    const sitOutCounts = new Map<string, number>();
    for (const roundSitOuts of Object.values(sitOutsByRound)) {
      expect(roundSitOuts).toHaveLength(1);
      for (const p of roundSitOuts) {
        sitOutCounts.set(p.id, (sitOutCounts.get(p.id) ?? 0) + 1);
      }
    }
    expect(sitOutCounts.size).toBe(5);
    for (const count of sitOutCounts.values()) {
      expect(count).toBe(1);
    }
  });
});

describe('generateDoublesRotatingPartners', () => {
  it('balances sit-outs across 5 players over 5 rounds (max-min <= 1)', () => {
    const players = makePlayers(5);
    const { matches, sitOutsByRound } = generateDoublesRotatingPartners(
      players,
      1,
      5,
      { rng: seededRng(7) }
    );

    expect(matches).toHaveLength(5);
    const playCounts = new Map<string, number>();
    players.forEach((p) => playCounts.set(p.id, 0));

    for (const m of matches) {
      const all = [...m.teamA.playerIds, ...m.teamB.playerIds];
      expect(new Set(all).size).toBe(4);
      all.forEach((id) => playCounts.set(id, (playCounts.get(id) ?? 0) + 1));
    }

    const counts = Array.from(playCounts.values());
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(sitOutsByRound[1]).toHaveLength(1);
  });

  it('handles 9 players across 2 courts with balanced play time & no duplicate players per round', () => {
    const players = makePlayers(9);
    const { matches, sitOutsByRound } = generateDoublesRotatingPartners(
      players,
      2,
      6,
      { rng: seededRng(99) }
    );

    expect(matches).toHaveLength(12); // 6 rounds * 2 courts

    const playCounts = new Map<string, number>();
    players.forEach((p) => playCounts.set(p.id, 0));

    for (let r = 1; r <= 6; r++) {
      const roundMatches = matches.filter((m) => m.round === r);
      const activeInRound = roundMatches.flatMap((m) => [
        ...m.teamA.playerIds,
        ...m.teamB.playerIds,
      ]);
      expect(new Set(activeInRound).size).toBe(8);
      expect(sitOutsByRound[r]).toHaveLength(1);
      activeInRound.forEach((id) =>
        playCounts.set(id, (playCounts.get(id) ?? 0) + 1)
      );
    }

    const counts = Array.from(playCounts.values());
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });
});

describe('fixed partner doubles', () => {
  it('pairs 8 players into 4 teams and runs full round robin', () => {
    const players = makePlayers(8);
    const { teams, unpaired } = pairPlayersIntoFixedTeams(players, {
      shuffle: true,
      rng: seededRng(5),
    });

    expect(teams).toHaveLength(4);
    expect(unpaired).toBeNull();

    const { matches } = generateFixedPartnerSchedule(teams, 2, {
      rng: seededRng(5),
    });
    // 4 teams choose 2 = 6 matches
    expect(matches).toHaveLength(6);
    expect(matches.every((m) => m.generationMode === 'fixed_partner')).toBe(
      true
    );
  });
});
