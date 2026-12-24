import { describe, expect, it } from 'vitest';
import {
  buildMeetScorePdfBytes,
  buildMeetScorePdfFilename,
  sanitizePdfText,
} from '../pdfExport';
import type {
  CourtSightMatchAnalytics,
  MahjongEvent,
  Match,
  Meet,
} from '../../types';

function makeCompletedMeet(overrides: Partial<Meet> = {}): Meet {
  return {
    id: 'meet-1',
    title: 'Sunday Padel Showdown',
    clubName: 'FlowPadel Medan',
    sport: 'padel',
    scoringPresetId: 'pad_set_6',
    date: '2026-12-07',
    startHour: 19,
    durationHours: 2,
    startsAtMs: new Date(2026, 11, 7, 19, 0, 0).getTime(),
    maxPlayers: 8,
    hostId: 'u1',
    hostName: 'Alex',
    status: 'completed',
    participants: [
      { id: 'u1', displayName: 'Alex', isGuestWalkIn: false, joinedAt: 1 },
      { id: 'u2', displayName: 'Budi', isGuestWalkIn: false, joinedAt: 2 },
      { id: 'u3', displayName: 'Clara', isGuestWalkIn: false, joinedAt: 3 },
      { id: 'u4', displayName: 'Dani', isGuestWalkIn: false, joinedAt: 4 },
    ],
    participantUids: ['u1', 'u2', 'u3', 'u4'],
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  };
}

function makeCompletedMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'match-1',
    meetId: 'meet-1',
    sport: 'padel',
    scoringPresetId: 'pad_set_6',
    round: 1,
    court: 1,
    order: 1,
    format: 'doubles',
    generationMode: 'round_robin',
    teamA: {
      playerIds: ['u1', 'u2'],
      playerNames: ['Alex', 'Budi'],
    },
    teamB: {
      playerIds: ['u3', 'u4'],
      playerNames: ['Clara', 'Dani'],
    },
    score: {
      sets: [{ a: 6, b: 4 }],
      teamATotal: 6,
      teamBTotal: 4,
      teamASetsWon: 1,
      teamBSetsWon: 0,
      winner: 'A',
    },
    status: 'completed',
    createdAt: 1000,
    updatedAt: 2000,
    completedAt: 2000,
    ...overrides,
  };
}

describe('pdfExport', () => {
  it('builds a clean filename slug with date', () => {
    expect(
      buildMeetScorePdfFilename({
        title: 'Friday Night Rally (Medan)',
        date: '2026-12-07',
      })
    ).toBe('matchup-friday-night-rally-medan-2026-12-07.pdf');
  });

  it('sanitizes special punctuation and PDF control characters', () => {
    expect(sanitizePdfText('Alex (Host) – 19:00 · Win')).toBe(
      'Alex \\(Host\\) - 19:00 \\267 Win'
    );
  });

  it('generates a valid PDF 1.4 document with standings and match scores', () => {
    const meet = makeCompletedMeet();
    const matches: Match[] = [
      makeCompletedMatch({ id: 'm1', round: 1, court: 1 }),
      makeCompletedMatch({
        id: 'm2',
        round: 2,
        court: 1,
        order: 2,
        teamA: { playerIds: ['u1', 'u3'], playerNames: ['Alex', 'Clara'] },
        teamB: { playerIds: ['u2', 'u4'], playerNames: ['Budi', 'Dani'] },
        score: {
          sets: [{ a: 4, b: 6 }],
          teamATotal: 4,
          teamBTotal: 6,
          teamASetsWon: 0,
          teamBSetsWon: 1,
          winner: 'B',
        },
      }),
      // Scheduled match should be excluded from completed score export
      makeCompletedMatch({
        id: 'm3',
        round: 3,
        status: 'scheduled',
        score: null,
      }),
    ];

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches,
      exportedAt: new Date(2026, 11, 7, 21, 30),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('Sunday Padel Showdown');
    expect(text).toContain('FlowPadel Medan');
    expect(text).toContain('Final Standings - Doubles');
    expect(text).toContain('Match Scores \\(2\\)');
    expect(text).toContain('6-4 \\(6-4\\)');
    expect(text).toContain('4-6 \\(4-6\\)');
    expect(text).toContain('Page 1 of 1');
  });

  it('paginates cleanly when a completed meet has many matches', () => {
    const meet = makeCompletedMeet();
    const manyMatches = Array.from({ length: 28 }, (_, idx) =>
      makeCompletedMatch({
        id: `m-${idx + 1}`,
        round: Math.floor(idx / 2) + 1,
        court: (idx % 2) + 1,
        order: idx + 1,
      })
    );

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: manyMatches,
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('/Count 3');
    expect(text).toContain('Page 1 of 3');
    expect(text).toContain('Page 2 of 3');
    expect(text).toContain('Page 3 of 3');
  });

  it('resolves renamed guests and updated registered user names in PDF standings and scores', () => {
    const meet = makeCompletedMeet();
    const match = makeCompletedMatch({
      teamA: { playerIds: ['u1', 'guest_old'], playerNames: ['Alex Old', 'Budi Old'] },
      teamB: { playerIds: ['u3', 'u4'], playerNames: ['Clara', 'Dani'] },
    });

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: [match],
      guestNames: new Map([['guest_old', 'Budi Renamed']]),
      userNames: new Map([['u1', 'Alex Updated']]),
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).not.toContain('Pro Court Analytics & Heatmaps');
    expect(text).toContain('Alex Updated');
    expect(text).toContain('Budi Renamed');
    expect(text).not.toContain('Alex Old');
    expect(text).not.toContain('Budi Old');
  });

  it('includes pro player statistics highlights and vector court heatmaps when analytics data is available', () => {
    const meet = makeCompletedMeet({
      sport: 'tennis',
      scoringPresetId: 'ten_set_6',
      title: 'Weekend Tennis Pro Cup',
    });
    const match = makeCompletedMatch({
      id: 'ten-1',
      sport: 'tennis',
      scoringPresetId: 'ten_set_6',
      format: 'singles',
      teamA: { playerIds: ['u1'], playerNames: ['Alex'] },
      teamB: { playerIds: ['u2'], playerNames: ['Budi'] },
      courtStatsSummary: {
        source: 'courtsight',
        schemaVersion: 1,
        importedAt: 2000,
        importedBy: 'admin',
        nearSideTeam: 'A',
        hasPlayerCoverageGrid: true,
        hasHeatmapImage: false,
        bounceCount: 38,
        hitCount: 92,
        inPercentage: 84.2,
        maxShotSpeedKmh: 178,
        totalRallies: 19,
      },
    });

    const grid = new Array<number>(36 * 72).fill(0);
    grid[10 * 36 + 18] = 95;
    grid[55 * 36 + 18] = 80;

    const analytics: CourtSightMatchAnalytics = {
      matchId: 'ten-1',
      meetId: 'meet-1',
      source: 'courtsight',
      schemaVersion: 1,
      importedAt: 2000,
      importedBy: 'admin',
      nearSideTeam: 'A',
      mode: 'singles',
      totalRallies: 19,
      avgRallyShots: 4.8,
      avgRallyDurationSec: 6.2,
      totalBounces: 38,
      bouncesIn: 32,
      bouncesOut: 4,
      bouncesFault: 2,
      inPercentage: 84.2,
      servesCalled: 24,
      servesIn: 18,
      servesFault: 6,
      serveInPercentage: 75.0,
      totalHits: 92,
      avgShotSpeedKmh: 112,
      maxShotSpeedKmh: 178,
      avgServeSpeedKmh: 145,
      maxServeSpeedKmh: 178,
      strokeBreakdown: { forehand: 48, backhand: 30, serve: 14 },
      outcomeBreakdown: { winner: 11, unforced_error: 8 },
      sides: {
        near: {
          framesTracked: 2000,
          distanceRunM: 412.5,
          maxSprintKmh: 21.4,
          netApproachPct: 18.5,
          avgDepthFromBaselineM: 1.42,
          totalShots: 49,
          avgShotSpeedKmh: 116,
          maxShotSpeedKmh: 178,
          strokeBreakdown: { forehand: 28, backhand: 21 },
        },
        far: {
          framesTracked: 2000,
          distanceRunM: 389.0,
          maxSprintKmh: 19.8,
          netApproachPct: 12.0,
          avgDepthFromBaselineM: 1.75,
          totalShots: 43,
          avgShotSpeedKmh: 108,
          maxShotSpeedKmh: 162,
          strokeBreakdown: { forehand: 20, backhand: 23 },
        },
      },
      tactical: {
        bounceZones: {
          near: { short: 4, mid: 8, deep: 6, left: 6, center: 6, right: 6 },
          far: { short: 5, mid: 7, deep: 8, left: 7, center: 6, right: 7 },
        },
        servePlacement: {
          near: { deuceTotal: 6, deuceIn: 5, adTotal: 6, adIn: 4, wide: 4, body: 3, t: 5 },
          far: { deuceTotal: 6, deuceIn: 5, adTotal: 6, adIn: 4, wide: 5, body: 2, t: 5 },
        },
        shotDirections: {
          near: { crosscourt: 28, downTheLine: 21 },
          far: { crosscourt: 25, downTheLine: 18 },
        },
        rallyDistribution: {
          len1_2: 5,
          len3_5: 8,
          len6_9: 4,
          len10Plus: 2,
          longestRallyShots: 14,
          longestRallySec: 18.4,
          totalActiveSec: 118,
          activePlayPct: 44,
        },
      },
      quality: {
        trustScore: 92,
        trustGrade: 'A',
        reprojErrorPx: 2.1,
        maxDriftPx: 4.0,
        farBaselineErrCm: 8,
        nearBaselineErrCm: 5,
        closeCallCount: 2,
        warnings: [],
      },
      heatmaps: {
        gridCols: 36,
        gridRows: 72,
        bounds: { xMin: -2.6, xMax: 13.57, yMin: -3.2, yMax: 26.97 },
        playerCoverage: {
          all: grid,
          near: grid,
          far: grid,
        },
      },
      courtPoints: [
        { t: 10, type: 'BOUNCE', side: 'far', x: 4.2, y: 3.5, call: 'IN' },
        { t: 14, type: 'BOUNCE', side: 'near', x: 9.8, y: 24.4, call: 'OUT' },
        { t: 18, type: 'BOUNCE', side: 'far', x: 5.0, y: 5.0, call: 'FAULT' },
      ],
      rallies: [],
    };

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: [match],
      analyticsByMatchId: new Map([['ten-1', analytics]]),
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('Pro Player Statistics Highlights');
    expect(text).toContain('COURTSIGHT PRO PEAK');
    expect(text).toContain('178 km/h Max Shot');
    expect(text).toContain('Pro Court Analytics & Heatmaps \\(1\\)');
    expect(text).toContain('412.5 m');
    expect(text).toContain('21.4 km/h');
    expect(text).toContain('84.2%');
    expect(text).toContain('Heatmap: Player coverage density');
  });

  it('exports Mahjong standings and round ledger with player replacement history', () => {
    const meet = makeCompletedMeet({
      id: 'mj-pdf-1',
      title: 'Friday SG Mahjong',
      sport: 'mahjong',
      scoringPresetId: 'mj_singapore',
      maxPlayers: 4,
      mahjongSeats: [
        { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
        { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
        { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
        { seatIndex: 3, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
      ],
    });

    const mahjongEvents: MahjongEvent[] = [
      {
        id: 'ev-1',
        meetId: 'mj-pdf-1',
        seq: 1,
        type: 'win',
        deltas: [-4, -4, -4, 12],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 3,
        winMethod: 'self_draw',
        primaryHandName: 'All Chow',
        effectiveScore: 1,
      },
      {
        id: 'ev-2',
        meetId: 'mj-pdf-1',
        seq: 2,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        deltas: [0, 0, 0, 0],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 2000,
        createdBy: 'p0',
        createdByName: 'Alice',
        replacedSeat: 3,
        outgoingPlayer: { playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
        incomingPlayer: { playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
      },
      {
        id: 'ev-3',
        meetId: 'mj-pdf-1',
        seq: 3,
        type: 'win',
        deltas: [-8, -8, -8, 24],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 3000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 3,
        winMethod: 'self_draw',
        primaryHandName: 'Half Flush',
        effectiveScore: 2,
      },
    ];

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: [],
      mahjongEvents,
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('Dave \\(Subbed out\\)');
    expect(text).toContain('R1 \\(East\\): Dave - All Chow');
    expect(text).toContain('R2 \\(East\\): Dave replaced by Eve \\(Seat 4\\)');
    expect(text).toContain('R2 \\(East\\): Eve - Half Flush');
  });

  it('exports multi-table Mahjong PDF with combined standings and per-table sections', () => {
    const meet = makeCompletedMeet({
      id: 'mj-pdf-multi',
      title: 'Two-Table SG Mahjong',
      sport: 'mahjong',
      scoringPresetId: 'mj_singapore',
      maxPlayers: 8,
      courtBookings: [
        { id: 'cb-1', courtLabel: 'Table 1', startHour: 19, durationHours: 3 },
        { id: 'cb-2', courtLabel: 'VIP Table', startHour: 19, durationHours: 3 },
      ],
      mahjongTables: {
        'cb-1': {
          tableId: 'cb-1',
          label: 'Table 1',
          seats: [
            { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
            { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
            { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
            { seatIndex: 3, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
          ],
          updatedAt: 1000,
        },
        'cb-2': {
          tableId: 'cb-2',
          label: 'VIP Table',
          seats: [
            { seatIndex: 0, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
            { seatIndex: 1, playerId: 'p5', displayName: 'Frank', isGuestWalkIn: false },
            { seatIndex: 2, playerId: 'p6', displayName: 'Grace', isGuestWalkIn: false },
            { seatIndex: 3, playerId: 'p7', displayName: 'Hank', isGuestWalkIn: false },
          ],
          updatedAt: 1000,
        },
      },
    });

    const mahjongEvents: MahjongEvent[] = [
      {
        id: 'ev-1',
        meetId: 'mj-pdf-multi',
        tableId: 'cb-1',
        seq: 1,
        type: 'win',
        deltas: [12, -4, -4, -4],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 0,
        winMethod: 'self_draw',
        primaryHandName: 'All Chow',
        effectiveScore: 1,
      },
      {
        id: 'ev-2',
        meetId: 'mj-pdf-multi',
        tableId: 'cb-2',
        seq: 2,
        type: 'win',
        deltas: [24, -8, -8, -8],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 2000,
        createdBy: 'p4',
        createdByName: 'Eve',
        winnerSeat: 0,
        winMethod: 'self_draw',
        primaryHandName: 'Half Flush',
        effectiveScore: 2,
      },
    ];

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: [],
      mahjongEvents,
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('Hands Played: 2 \\(2 tables\\)');
    expect(text).toContain('Mahjong Standings - All Tables');
    expect(text).toContain('Table 1 - Standings \\(1 hands\\)');
    expect(text).toContain('VIP Table - Standings \\(1 hands\\)');
    expect(text).toContain('VIP Table - Round Ledger \\(1 entries\\)');
  });

  it('resolves legacy Chicken/Base Hand names to Half Flush and renders all bonuses in Mahjong PDF standings and ledger', () => {
    const meet = makeCompletedMeet({
      id: 'mj-pdf-bonuses',
      title: 'Bonus Breakdown Mahjong',
      sport: 'mahjong',
      scoringPresetId: 'mj_singapore',
      maxPlayers: 4,
      mahjongSeats: [
        { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
        { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
        { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
        { seatIndex: 3, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
      ],
    });

    const mahjongEvents: MahjongEvent[] = [
      {
        id: 'ev-bonus-1',
        meetId: 'mj-pdf-bonuses',
        seq: 1,
        type: 'win',
        deltas: [96, -32, -32, -32],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 0,
        winMethod: 'self_draw',
        primaryHandName: 'Base Hand / Chicken Hand',
        effectiveScore: 4,
        breakdown: [
          { id: 'chicken', label: 'Base Hand / Chicken Hand', zh: '鸡糊', value: 0 },
          { id: 'halfColour', label: 'Half Flush (Hun Yi Se)', zh: '混一色', value: 2 },
          { id: 'dragonPung', label: 'Dragon Pong / Kong', zh: '箭刻', value: 1 },
          { id: 'flower', label: 'Matched Seat Flower', zh: '正花', value: 1 },
        ],
      },
    ];

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: [],
      mahjongEvents,
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).not.toContain('Base Hand / Chicken Hand');
    expect(text).toContain('HIGHEST HAND');
    expect(text).toContain('Alice \\267 Half Flush');
    expect(text).toContain('Half Flush +2, Dragon Pong / Kong +1, Matched Seat Flower +1');
    expect(text).toContain('R1 \\(East\\): Alice - Half Flush \\(4 Tai, Self-Draw, +96\\)');
  });
});
