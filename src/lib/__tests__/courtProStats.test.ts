import { describe, expect, it } from 'vitest';
import { computeTeamProStatsFromAnalytics } from '../courtProStats';
import type { CourtSightMatchAnalytics } from '../../types';

function makeBaseAnalytics(
  overrides?: Partial<CourtSightMatchAnalytics>
): CourtSightMatchAnalytics {
  return {
    matchId: 'm1',
    meetId: 'meet1',
    source: 'courtsight',
    schemaVersion: 2,
    importedAt: 1000,
    importedBy: 'admin',
    nearSideTeam: 'A',
    mode: 'singles',
    totalRallies: 4,
    avgRallyShots: 2,
    avgRallyDurationSec: 3,
    totalBounces: 4,
    bouncesIn: 2,
    bouncesOut: 1,
    bouncesFault: 1,
    inPercentage: 50,
    servesCalled: 2,
    servesIn: 1,
    servesFault: 1,
    serveInPercentage: 50,
    totalHits: 4,
    avgShotSpeedKmh: 130,
    maxShotSpeedKmh: 175,
    avgServeSpeedKmh: 160,
    maxServeSpeedKmh: 175,
    strokeBreakdown: { Serve: 2, Forehand: 2 },
    outcomeBreakdown: { Ace: 1, 'Serve Fault': 1, 'Winner / Point': 1, 'Out / Error': 1 },
    sides: {
      near: {
        framesTracked: 200,
        distanceRunM: 80.5,
        maxSprintKmh: 21.4,
        netApproachPct: 15,
        avgDepthFromBaselineM: 0.4,
        totalShots: 2,
        avgShotSpeedKmh: 145,
        maxShotSpeedKmh: 175,
        strokeBreakdown: { Serve: 1, Forehand: 1 },
        servesTotal: 1,
        servesIn: 1,
        servesFault: 0,
        serveInPct: 100,
        avgServeSpeedKmh: 175,
        maxServeSpeedKmh: 175,
        aces: 1,
        doubleFaults: 0,
        shotsIn: 1,
        shotsOut: 0,
        shotInPct: 100,
        winners: 2,
        errorsOut: 0,
        ralliesWon: 2,
      },
      far: {
        framesTracked: 190,
        distanceRunM: 64.2,
        maxSprintKmh: 18.2,
        netApproachPct: 8,
        avgDepthFromBaselineM: 0.2,
        totalShots: 2,
        avgShotSpeedKmh: 115,
        maxShotSpeedKmh: 145,
        strokeBreakdown: { Serve: 1, Forehand: 1 },
        servesTotal: 1,
        servesIn: 0,
        servesFault: 1,
        serveInPct: 0,
        avgServeSpeedKmh: 145,
        maxServeSpeedKmh: 145,
        aces: 0,
        doubleFaults: 0,
        shotsIn: 0,
        shotsOut: 1,
        shotInPct: 0,
        winners: 0,
        errorsOut: 1,
        ralliesWon: 0,
      },
    },
    tactical: {
      bounceZones: {
        near: { short: 0, mid: 0, deep: 0, left: 0, center: 0, right: 0 },
        far: { short: 0, mid: 0, deep: 1, left: 1, center: 0, right: 0 },
      },
      servePlacement: {
        near: { deuceTotal: 1, deuceIn: 1, adTotal: 0, adIn: 0, wide: 0, body: 0, t: 1 },
        far: { deuceTotal: 1, deuceIn: 0, adTotal: 0, adIn: 0, wide: 1, body: 0, t: 0 },
      },
      shotDirections: {
        near: { crosscourt: 1, downTheLine: 0 },
        far: { crosscourt: 0, downTheLine: 1 },
      },
      rallyDistribution: {
        len1_2: 4,
        len3_5: 0,
        len6_9: 0,
        len10Plus: 0,
        longestRallyShots: 1,
        longestRallySec: 4,
        totalActiveSec: 12,
        activePlayPct: 50,
      },
    },
    courtPoints: [
      { t: 1.0, type: 'HIT', side: 'near', x: 6.5, y: 23.4, stroke: 'Serve', isServe: true, speedKmh: 175 },
      { t: 1.4, type: 'BOUNCE', side: 'far', x: 4.8, y: 8.2, call: 'IN', isServe: true },
      { t: 6.0, type: 'HIT', side: 'near', x: 7.2, y: 22.0, stroke: 'Forehand', speedKmh: 115 },
      { t: 6.6, type: 'BOUNCE', side: 'far', x: 2.5, y: 1.5, call: 'IN' },
      { t: 18.0, type: 'HIT', side: 'far', x: 3.5, y: 0.3, stroke: 'Serve', isServe: true, speedKmh: 145 },
      { t: 18.5, type: 'BOUNCE', side: 'near', x: 8.5, y: 19.5, call: 'FAULT', isServe: true },
      { t: 22.0, type: 'HIT', side: 'far', x: 3.0, y: 1.2, stroke: 'Forehand', speedKmh: 85 },
      { t: 22.7, type: 'BOUNCE', side: 'near', x: 9.8, y: 24.5, call: 'OUT' },
    ],
    rallies: [
      { rallyId: 1, startSec: 0.5, endSec: 2.0, durationSec: 1.5, shotCount: 1, bounceCount: 1, lastCall: 'IN', outcome: 'Ace', maxSpeedKmh: 175, serverSide: 'near', lastHitSide: 'near', winnerSide: 'near' },
      { rallyId: 2, startSec: 5.5, endSec: 7.5, durationSec: 2.0, shotCount: 1, bounceCount: 1, lastCall: 'IN', outcome: 'Winner / Point', maxSpeedKmh: 115, lastHitSide: 'near', winnerSide: 'near' },
      { rallyId: 3, startSec: 17.5, endSec: 19.0, durationSec: 1.5, shotCount: 1, bounceCount: 1, lastCall: 'FAULT', outcome: 'Serve Fault', maxSpeedKmh: 145, serverSide: 'far', lastHitSide: 'far' },
      { rallyId: 4, startSec: 21.5, endSec: 23.5, durationSec: 2.0, shotCount: 1, bounceCount: 1, lastCall: 'OUT', outcome: 'Out / Error', maxSpeedKmh: 85, lastHitSide: 'far', winnerSide: 'near' },
    ],
    movementBuckets: [
      {
        t0: 0,
        t1: 15,
        near: { frames: 200, distM: 80.5, netFrames: 30, depthSumM: 80, maxSprintKmh: 21.4 },
        far: { frames: 100, distM: 30.0, netFrames: 5, depthSumM: 20, maxSprintKmh: 15.0 },
      },
      {
        t0: 15,
        t1: 30,
        near: { frames: 0, distM: 0, netFrames: 0, depthSumM: 0, maxSprintKmh: 0 },
        far: { frames: 90, distM: 34.2, netFrames: 10, depthSumM: 18, maxSprintKmh: 18.2 },
      },
    ],
    ...overrides,
  };
}

describe('computeTeamProStatsFromAnalytics', () => {
  it('maps near/far sides cleanly to Team A and Team B without changeovers', () => {
    const res = computeTeamProStatsFromAnalytics(makeBaseAnalytics({ nearSideTeam: 'B' }));
    // Team B is near, Team A is far
    expect(res.B.maxServeSpeedKmh).toBe(175);
    expect(res.B.aces).toBe(1);
    expect(res.B.winners).toBe(2);
    expect(res.B.distanceRunM).toBe(80.5);
    expect(res.B.targetDeep).toBe(1);
    expect(res.B.serveT).toBe(1);

    expect(res.A.servesFault).toBe(1);
    expect(res.A.errorsOut).toBe(1);
    expect(res.A.distanceRunM).toBe(64.2);
  });

  it('re-attributes events, rallies, and movement buckets across changeovers', () => {
    // At t=0..15, Team A is near, Team B is far.
    // Changeover at t=15 swaps ends: after t=15, Team A is far and Team B is near!
    // In makeBaseAnalytics, events at t=1..6 are on near (Team A), and events at t=18..22 are on far (ALSO Team A after changeover!).
    const res = computeTeamProStatsFromAnalytics(
      makeBaseAnalytics({
        nearSideTeam: 'A',
        changeoverTimesSec: [15],
      })
    );

    // Team A played near [0..15] AND far [15..30]
    expect(res.A.totalShots).toBe(4);
    expect(res.A.aces).toBe(1);
    expect(res.A.winners).toBe(2);
    expect(res.A.errorsOut).toBe(1);
    expect(res.A.servesIn).toBe(1);
    expect(res.A.servesFault).toBe(1);
    expect(res.A.distanceRunM).toBe(114.7); // 80.5 (near 0-15) + 34.2 (far 15-30)
    expect(res.A.maxSprintKmh).toBe(21.4);

    // Team B played far [0..15] only
    expect(res.B.totalShots).toBe(0);
    expect(res.B.distanceRunM).toBe(30);
    expect(res.B.maxSprintKmh).toBe(15);
  });
});
