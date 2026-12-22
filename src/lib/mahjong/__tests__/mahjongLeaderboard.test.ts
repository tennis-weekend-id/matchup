import { describe, expect, it } from 'vitest';
import {
  computeMahjongLeaderboard,
  getAvailableMahjongSeasonYears,
} from '../index';
import type { GuestLinkTarget, Meet } from '../../../types';

function makeMahjongMeet(overrides: Partial<Meet>): Meet {
  return {
    id: 'm1',
    title: 'Friday SG Mahjong',
    clubName: 'Home',
    sport: 'mahjong',
    scoringPresetId: 'mj_singapore',
    date: '2026-06-15',
    startHour: 20,
    durationHours: 3,
    startsAtMs: Date.parse('2026-06-15T13:00:00Z'),
    maxPlayers: 4,
    hostId: 'u1',
    hostName: 'Alice',
    status: 'completed',
    participants: [],
    participantUids: [],
    createdAt: Date.parse('2026-06-15T12:00:00Z'),
    updatedAt: Date.parse('2026-06-15T16:00:00Z'),
    mahjongSummary: {
      variant: 'singapore',
      totalHands: 8,
      totalWins: 7,
      totalDraws: 1,
      totalInstants: 2,
      currentRound: 9,
      currentTableWind: 'south',
      currentDealerSeat: 1,
      dealerStreak: 0,
      updatedAt: Date.parse('2026-06-15T16:00:00Z'),
      players: [
        {
          seatIndex: 0,
          playerId: 'u1',
          displayName: 'Alice',
          isGuestWalkIn: false,
          netPoints: 120,
          handsWon: 3,
          selfDraws: 2,
          discardWins: 1,
          baoWins: 0,
          dealIns: 1,
          kongs: 1,
          instantPoints: 6,
          highestHandScore: 5,
          highestHandName: 'Full Flush',
        },
        {
          seatIndex: 1,
          playerId: 'guest_bob',
          displayName: 'Bob',
          isGuestWalkIn: true,
          netPoints: -40,
          handsWon: 2,
          selfDraws: 0,
          discardWins: 2,
          baoWins: 0,
          dealIns: 2,
          kongs: 0,
          instantPoints: -2,
          highestHandScore: 3,
          highestHandName: 'All Pong',
        },
        {
          seatIndex: 2,
          playerId: 'u3',
          displayName: 'Carol',
          isGuestWalkIn: false,
          netPoints: -20,
          handsWon: 1,
          selfDraws: 1,
          discardWins: 0,
          baoWins: 0,
          dealIns: 1,
          kongs: 0,
          instantPoints: -2,
          highestHandScore: 2,
          highestHandName: 'All Chow',
        },
        {
          seatIndex: 3,
          playerId: 'u4',
          displayName: 'Dave',
          isGuestWalkIn: false,
          netPoints: -60,
          handsWon: 1,
          selfDraws: 0,
          discardWins: 1,
          baoWins: 0,
          dealIns: 2,
          kongs: 0,
          instantPoints: -2,
          highestHandScore: 2,
          highestHandName: 'All Pong',
        },
      ],
    },
    ...overrides,
  };
}

describe('Mahjong Season Leaderboard', () => {
  const sgCompleted = makeMahjongMeet({ id: 'm-sg-2026', date: '2026-06-15', status: 'completed' });
  const hkLive = makeMahjongMeet({
    id: 'm-hk-2026',
    title: 'Sunday HK Mahjong',
    scoringPresetId: 'mj_hongkong',
    date: '2026-07-01',
    status: 'live',
    mahjongSummary: {
      variant: 'hongkong',
      totalHands: 4,
      totalWins: 4,
      totalDraws: 0,
      totalInstants: 0,
      currentRound: 5,
      currentTableWind: 'south',
      currentDealerSeat: 0,
      dealerStreak: 0,
      updatedAt: Date.parse('2026-07-01T16:00:00Z'),
      players: [
        {
          seatIndex: 0,
          playerId: 'u2',
          displayName: 'Bob Registered',
          isGuestWalkIn: false,
          netPoints: 96,
          handsWon: 2,
          selfDraws: 1,
          discardWins: 1,
          baoWins: 0,
          dealIns: 0,
          kongs: 0,
          instantPoints: 0,
          highestHandScore: 6,
          highestHandName: 'Full Flush',
        },
        {
          seatIndex: 1,
          playerId: 'u1',
          displayName: 'Alice',
          isGuestWalkIn: false,
          netPoints: -32,
          handsWon: 1,
          selfDraws: 0,
          discardWins: 1,
          baoWins: 0,
          dealIns: 1,
          kongs: 0,
          instantPoints: 0,
          highestHandScore: 3,
          highestHandName: 'All Pong',
        },
        {
          seatIndex: 2,
          playerId: 'u3',
          displayName: 'Carol',
          isGuestWalkIn: false,
          netPoints: -32,
          handsWon: 1,
          selfDraws: 0,
          discardWins: 1,
          baoWins: 0,
          dealIns: 1,
          kongs: 0,
          instantPoints: 0,
          highestHandScore: 3,
          highestHandName: 'Half Flush',
        },
        {
          seatIndex: 3,
          playerId: 'u4',
          displayName: 'Dave',
          isGuestWalkIn: false,
          netPoints: -32,
          handsWon: 0,
          selfDraws: 0,
          discardWins: 0,
          baoWins: 0,
          dealIns: 1,
          kongs: 0,
          instantPoints: 0,
          highestHandScore: 0,
          highestHandName: null,
        },
      ],
    },
  });

  it('defaults to completed meets only and ranks by Net Points zero-sum', () => {
    const res = computeMahjongLeaderboard([sgCompleted, hkLive], {
      seasonYear: 2026,
    });
    expect(res.totalSessions).toBe(1);
    expect(res.isZeroSumValid).toBe(true);
    expect(res.rows[0].displayName).toBe('Alice');
    expect(res.rows[0].netPoints).toBe(120);
    expect(res.rows[0].firstPlaces).toBe(1);
  });

  it('includes live meets when includeLive=true, merges linked guests, and filters SG/HK', () => {
    const guestLinks = new Map<string, GuestLinkTarget>([
      ['guest_bob', { userId: 'u2', displayName: 'Bob Registered' }],
    ]);

    const allRes = computeMahjongLeaderboard([sgCompleted, hkLive], {
      seasonYear: 2026,
      includeLive: true,
      guestLinks,
    });
    expect(allRes.totalSessions).toBe(2);
    expect(allRes.isZeroSumValid).toBe(true);
    // Alice: 120 - 32 = +88, Bob merged: -40 + 96 = +56
    expect(allRes.rows[0].playerId).toBe('u1');
    expect(allRes.rows[0].netPoints).toBe(88);
    expect(allRes.rows[1].playerId).toBe('u2');
    expect(allRes.rows[1].netPoints).toBe(56);
    expect(allRes.rows[1].gamesPlayed).toBe(2);
    expect(allRes.rows[1].bestHandScore).toBe(6);

    const hkOnly = computeMahjongLeaderboard([sgCompleted, hkLive], {
      variantFilter: 'hongkong',
      includeLive: true,
    });
    expect(hkOnly.totalSessions).toBe(1);
    expect(hkOnly.rows[0].displayName).toBe('Bob Registered');
  });

  it('extracts available Mahjong season years', () => {
    expect(getAvailableMahjongSeasonYears([sgCompleted, hkLive], false)).toEqual([2026]);
    expect(getAvailableMahjongSeasonYears([hkLive], false)).toEqual([]);
    expect(getAvailableMahjongSeasonYears([hkLive], true)).toEqual([2026]);
  });

  it('aggregates 5-player meets with substitutions zero-sum and uses per-player handsPlayed', () => {
    const subMeet = makeMahjongMeet({
      id: 'm-sub-2026',
      date: '2026-08-10',
      status: 'completed',
      mahjongSummary: {
        variant: 'singapore',
        totalHands: 6,
        totalWins: 6,
        totalDraws: 0,
        totalInstants: 0,
        currentRound: 7,
        currentTableWind: 'south',
        currentDealerSeat: 3,
        dealerStreak: 1,
        updatedAt: Date.parse('2026-08-10T16:00:00Z'),
        players: [
          { seatIndex: 0, playerId: 'u1', displayName: 'Alice', isGuestWalkIn: false, isSeated: true, handsPlayed: 6, netPoints: 10, handsWon: 2, selfDraws: 1, discardWins: 1, baoWins: 0, dealIns: 1, kongs: 0, instantPoints: 0, highestHandScore: 3, highestHandName: 'All Pong' },
          { seatIndex: 1, playerId: 'u2', displayName: 'Bob', isGuestWalkIn: false, isSeated: true, handsPlayed: 6, netPoints: -20, handsWon: 1, selfDraws: 0, discardWins: 1, baoWins: 0, dealIns: 2, kongs: 0, instantPoints: 0, highestHandScore: 1, highestHandName: 'Ping Hu' },
          { seatIndex: 2, playerId: 'u3', displayName: 'Carol', isGuestWalkIn: false, isSeated: true, handsPlayed: 6, netPoints: -14, handsWon: 1, selfDraws: 0, discardWins: 1, baoWins: 0, dealIns: 1, kongs: 0, instantPoints: 0, highestHandScore: 2, highestHandName: 'All Chow' },
          { seatIndex: 3, playerId: 'u5', displayName: 'Eve', isGuestWalkIn: false, isSeated: true, handsPlayed: 1, netPoints: 24, handsWon: 1, selfDraws: 1, discardWins: 0, baoWins: 0, dealIns: 0, kongs: 0, instantPoints: 0, highestHandScore: 2, highestHandName: 'Half Flush' },
          { seatIndex: 3, playerId: 'u4', displayName: 'Dave', isGuestWalkIn: false, isSeated: false, handsPlayed: 5, netPoints: 0, handsWon: 1, selfDraws: 0, discardWins: 1, baoWins: 0, dealIns: 1, kongs: 0, instantPoints: 0, highestHandScore: 2, highestHandName: 'All Pong' },
          // Zero-activity late sub should not count as a played game
          { seatIndex: 2, playerId: 'u6', displayName: 'Frank', isGuestWalkIn: false, isSeated: false, handsPlayed: 0, netPoints: 0, handsWon: 0, selfDraws: 0, discardWins: 0, baoWins: 0, dealIns: 0, kongs: 0, instantPoints: 0, highestHandScore: 0, highestHandName: null },
        ],
      },
    });

    const res = computeMahjongLeaderboard([subMeet], { seasonYear: 2026 });
    expect(res.isZeroSumValid).toBe(true);
    expect(res.rows).toHaveLength(5);
    expect(res.rows.find((r) => r.playerId === 'u6')).toBeUndefined();
    expect(res.rows.find((r) => r.playerId === 'u5')?.totalHandsPlayed).toBe(1);
    expect(res.rows.find((r) => r.playerId === 'u4')?.totalHandsPlayed).toBe(5);
    expect(res.rows[0].playerId).toBe('u5');
    expect(res.rows[0].firstPlaces).toBe(1);
  });

  it('filters and aggregates Chinese Official (MCR) sessions independently', () => {
    const mcrMeet = makeMahjongMeet({
      id: 'm-mcr-2026',
      title: 'Saturday MCR Mahjong',
      scoringPresetId: 'mj_mcr',
      date: '2026-09-01',
      status: 'completed',
      mahjongSummary: {
        variant: 'mcr',
        totalHands: 16,
        totalWins: 14,
        totalDraws: 2,
        totalInstants: 0,
        currentRound: 17,
        currentTableWind: 'east',
        currentDealerSeat: 0,
        dealerStreak: 0,
        updatedAt: Date.parse('2026-09-01T16:00:00Z'),
        players: [
          { seatIndex: 0, playerId: 'u1', displayName: 'Alice', isGuestWalkIn: false, netPoints: 84, handsWon: 5, selfDraws: 2, discardWins: 3, baoWins: 0, dealIns: 2, kongs: 0, instantPoints: 0, highestHandScore: 24, highestHandName: 'Greater Honors & Knitted Tiles' },
          { seatIndex: 1, playerId: 'u2', displayName: 'Bob', isGuestWalkIn: false, netPoints: 12, handsWon: 4, selfDraws: 1, discardWins: 3, baoWins: 0, dealIns: 3, kongs: 0, instantPoints: 0, highestHandScore: 12, highestHandName: 'Knitted Straight' },
          { seatIndex: 2, playerId: 'u3', displayName: 'Carol', isGuestWalkIn: false, netPoints: -36, handsWon: 3, selfDraws: 0, discardWins: 3, baoWins: 0, dealIns: 3, kongs: 0, instantPoints: 0, highestHandScore: 12, highestHandName: 'Lesser Honors & Knitted Tiles' },
          { seatIndex: 3, playerId: 'u4', displayName: 'Dave', isGuestWalkIn: false, netPoints: -60, handsWon: 2, selfDraws: 0, discardWins: 2, baoWins: 0, dealIns: 3, kongs: 0, instantPoints: 0, highestHandScore: 8, highestHandName: 'Chicken Hand' },
        ],
      },
    });

    const mcrOnly = computeMahjongLeaderboard([sgCompleted, hkLive, mcrMeet], {
      variantFilter: 'mcr',
      seasonYear: 2026,
    });
    expect(mcrOnly.totalSessions).toBe(1);
    expect(mcrOnly.isZeroSumValid).toBe(true);
    expect(mcrOnly.rows[0].displayName).toBe('Alice');
    expect(mcrOnly.rows[0].mcrGames).toBe(1);
    expect(mcrOnly.rows[0].bestHandScore).toBe(24);
    expect(mcrOnly.rows[0].bestHandName).toBe('Greater Honors & Knitted Tiles');
  });

  it('aggregates 8-player multi-table Mahjong meets accurately with strict zero-sum', () => {
    const multiTableMeet = makeMahjongMeet({
      id: 'm-multi-2026',
      title: 'Two-Table Mahjong Night',
      date: '2026-10-05',
      maxPlayers: 8,
      status: 'completed',
      mahjongSummary: {
        variant: 'singapore',
        tableCount: 2,
        totalHands: 12,
        totalWins: 12,
        totalDraws: 0,
        totalInstants: 0,
        currentRound: 7,
        currentTableWind: 'south',
        currentDealerSeat: 2,
        dealerStreak: 0,
        updatedAt: Date.parse('2026-10-05T16:00:00Z'),
        players: [
          { seatIndex: 0, playerId: 'u1', displayName: 'Alice', isGuestWalkIn: false, handsPlayed: 6, netPoints: 48, handsWon: 3, selfDraws: 2, discardWins: 1, baoWins: 0, dealIns: 1, kongs: 0, instantPoints: 0, highestHandScore: 4, highestHandName: 'Full Flush' },
          { seatIndex: 1, playerId: 'u2', displayName: 'Bob', isGuestWalkIn: false, handsPlayed: 6, netPoints: -16, handsWon: 1, selfDraws: 0, discardWins: 1, baoWins: 0, dealIns: 2, kongs: 0, instantPoints: 0, highestHandScore: 2, highestHandName: 'All Pong' },
          { seatIndex: 2, playerId: 'u3', displayName: 'Carol', isGuestWalkIn: false, handsPlayed: 6, netPoints: -16, handsWon: 1, selfDraws: 0, discardWins: 1, baoWins: 0, dealIns: 1, kongs: 0, instantPoints: 0, highestHandScore: 1, highestHandName: 'All Chow' },
          { seatIndex: 3, playerId: 'u4', displayName: 'Dave', isGuestWalkIn: false, handsPlayed: 6, netPoints: -16, handsWon: 1, selfDraws: 1, discardWins: 0, baoWins: 0, dealIns: 1, kongs: 0, instantPoints: 0, highestHandScore: 2, highestHandName: 'All Pong' },
          { seatIndex: 0, playerId: 'u5', displayName: 'Eve', isGuestWalkIn: false, handsPlayed: 6, netPoints: 72, handsWon: 4, selfDraws: 3, discardWins: 1, baoWins: 0, dealIns: 0, kongs: 1, instantPoints: 6, highestHandScore: 5, highestHandName: 'All Honours' },
          { seatIndex: 1, playerId: 'u6', displayName: 'Frank', isGuestWalkIn: false, handsPlayed: 6, netPoints: -24, handsWon: 1, selfDraws: 0, discardWins: 1, baoWins: 0, dealIns: 2, kongs: 0, instantPoints: -2, highestHandScore: 1, highestHandName: 'Ping Hu' },
          { seatIndex: 2, playerId: 'u7', displayName: 'Grace', isGuestWalkIn: false, handsPlayed: 6, netPoints: -24, handsWon: 1, selfDraws: 0, discardWins: 1, baoWins: 0, dealIns: 1, kongs: 0, instantPoints: -2, highestHandScore: 1, highestHandName: 'Ping Hu' },
          { seatIndex: 3, playerId: 'u8', displayName: 'Hank', isGuestWalkIn: false, handsPlayed: 6, netPoints: -24, handsWon: 0, selfDraws: 0, discardWins: 0, baoWins: 0, dealIns: 2, kongs: 0, instantPoints: -2, highestHandScore: 0, highestHandName: null },
        ],
      },
    });

    const res = computeMahjongLeaderboard([multiTableMeet], { seasonYear: 2026 });
    expect(res.totalSessions).toBe(1);
    expect(res.totalHands).toBe(12);
    expect(res.isZeroSumValid).toBe(true);
    expect(res.rows).toHaveLength(8);
    expect(res.rows[0].displayName).toBe('Eve');
    expect(res.rows[0].firstPlaces).toBe(1);
    expect(res.rows[1].displayName).toBe('Alice');
    expect(res.rows[1].firstPlaces).toBe(0);
  });
});
