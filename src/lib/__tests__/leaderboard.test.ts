import { describe, expect, it } from 'vitest';
import {
  buildGuestId,
  buildGuestLinkMap,
  buildGuestNameMap,
  buildUserNameMap,
} from '../guestIdentity';
import { createEmptyPlayerMatchProStats } from '../courtProStats';
import {
  computeLeaderboard,
  computePlayerDetailStats,
  computeProStatLeaders,
  filterMatchesBySeason,
  getAvailableSeasonYears,
  getCurrentSeasonYear,
  getMatchFormat,
} from '../leaderboard';
import type { GuestPlayer, Match, PlayerMatchProStats, UserProfile } from '../../types';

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

  it('combines walk-in guests with the same name across different guest IDs on the leaderboard', () => {
    const m1 = makeMatch('m1', 'padel', ['guest_1111aaaa'], ['u1'], 6, 4, 'A');
    m1.teamA.playerNames = ['budi'];
    m1.teamB.playerNames = ['Alice'];

    const m2 = makeMatch('m2', 'padel', ['guest_2222bbbb'], ['u2'], 4, 6, 'B');
    m2.teamA.playerNames = ['  Budi  '];
    m2.teamB.playerNames = ['Bob'];

    const rows = computeLeaderboard([m1, m2], 'padel');
    const budiRows = rows.filter(
      (r) => r.displayName.toLowerCase() === 'budi'
    );

    expect(budiRows).toHaveLength(1);
    expect(budiRows[0].displayName).toBe('Budi');
    expect(budiRows[0].isWalkInGuest).toBe(true);
    expect(budiRows[0].mp).toBe(2);
    expect(budiRows[0].wins).toBe(1);
    expect(budiRows[0].losses).toBe(1);
    expect(budiRows[0].diff).toBe(0);
    expect(budiRows[0].winRate).toBe(50);
  });

  it('keeps distinct registered users separate even if they share a display name', () => {
    const m1 = makeMatch('m1', 'tennis', ['uid_1'], ['uid_3'], 6, 2, 'A');
    m1.teamA.playerNames = ['Alex'];
    const m2 = makeMatch('m2', 'tennis', ['uid_2'], ['uid_3'], 2, 6, 'B');
    m2.teamA.playerNames = ['Alex'];

    const rows = computeLeaderboard([m1, m2], 'tennis');
    const alexRows = rows.filter((r) => r.displayName === 'Alex');

    expect(alexRows).toHaveLength(2);
    expect(alexRows.map((r) => r.playerId).sort()).toEqual(['uid_1', 'uid_2']);
  });

  it('merges linked guest stats (including legacy guest IDs and aliases) into the registered user and keeps them when walk-in guests are hidden', () => {
    const users: UserProfile[] = [
      {
        uid: 'uid_budi',
        displayName: 'Budi Santoso',
        email: 'budi@example.com',
        isAnonymous: false,
        preferredSports: ['padel'],
        createdAt: 100,
        updatedAt: 100,
      },
    ];
    const guests: GuestPlayer[] = [
      {
        id: buildGuestId('Budi'),
        displayName: 'Budi',
        normalizedName: 'budi',
        createdBy: 'host1',
        linkedUserId: 'uid_budi',
        linkedUserName: 'Budi Santoso',
        createdAt: 50,
        updatedAt: 120,
      },
      {
        id: buildGuestId('Budi TT'),
        displayName: 'Budi TT',
        normalizedName: 'budi tt',
        createdBy: 'host1',
        linkedUserId: 'uid_budi',
        linkedUserName: 'Budi Santoso',
        createdAt: 55,
        updatedAt: 120,
      },
    ];
    const guestLinks = buildGuestLinkMap(guests, users);

    // Match 1: Legacy random guest ID as "budi" (Win 6-2, +4)
    const m1 = makeMatch('m1', 'padel', ['guest_legacy99'], ['u2'], 6, 2, 'A');
    m1.teamA.playerNames = ['budi'];
    m1.teamB.playerNames = ['Opponent 1'];

    // Match 2: Persistent guest alias "Budi TT" (Loss 4-6, -2)
    const m2 = makeMatch('m2', 'padel', [buildGuestId('Budi TT')], ['u3'], 4, 6, 'B');
    m2.teamA.playerNames = ['Budi TT'];
    m2.teamB.playerNames = ['Opponent 2'];

    // Match 3: Registered user match as uid_budi (Win 6-3, +3)
    const m3 = makeMatch('m3', 'padel', ['uid_budi'], ['guest_unlinked'], 6, 3, 'A');
    m3.teamA.playerNames = ['Budi Santoso'];
    m3.teamB.playerNames = ['Random Guest'];

    const rowsWithoutWalkIns = computeLeaderboard([m1, m2, m3], 'padel', {
      includeWalkInGuests: false,
      guestLinks,
    });

    const budiRow = rowsWithoutWalkIns.find((r) => r.playerId === 'uid_budi');
    expect(budiRow).toBeDefined();
    expect(budiRow?.displayName).toBe('Budi Santoso');
    expect(budiRow?.isWalkInGuest).toBe(false);
    expect(budiRow?.mp).toBe(3);
    expect(budiRow?.wins).toBe(2);
    expect(budiRow?.losses).toBe(1);
    expect(budiRow?.diff).toBe(5);
    expect(budiRow?.winRate).toBe(66.7);

    // Unlinked walk-in guest is still excluded when includeWalkInGuests is false
    expect(
      rowsWithoutWalkIns.some((r) => r.displayName === 'Random Guest')
    ).toBe(false);
  });

  it('filters leaderboard strictly to a 1-year calendar season (e.g. 2026 vs 2027)', () => {
    const m2026 = makeMatch('m-2026', 'tennis', ['u1'], ['u2'], 6, 2, 'A');
    m2026.meetId = 'meet-2026';
    m2026.completedAt = new Date(2026, 11, 31, 22, 0, 0).getTime();

    const m2027 = makeMatch('m-2027', 'tennis', ['u3'], ['u4'], 6, 4, 'A');
    m2027.meetId = 'meet-2027';
    m2027.completedAt = new Date(2027, 0, 1, 9, 0, 0).getTime();

    const meetDates = new Map([
      ['meet-2026', '2026-12-31'],
      ['meet-2027', '2027-01-01'],
    ]);

    expect(getCurrentSeasonYear(new Date(2026, 11, 6))).toBe(2026);
    expect(getCurrentSeasonYear(new Date(2027, 0, 1))).toBe(2027);

    const only2026 = filterMatchesBySeason([m2026, m2027], 2026, meetDates);
    expect(only2026.map((m) => m.id)).toEqual(['m-2026']);

    const rows2027 = computeLeaderboard([m2026, m2027], 'all', {
      seasonYear: 2027,
      meetDateById: meetDates,
    });
    expect(rows2027.map((r) => r.playerId)).toEqual(['u3', 'u4']);
    expect(rows2027.some((r) => r.playerId === 'u1')).toBe(false);
  });

  it('splits singles (1v1) and doubles (2v2) leaderboards independently per sport', () => {
    const singlesWin = makeMatch('s1', 'padel', ['u1'], ['u2'], 6, 3, 'A');
    const doublesLoss = makeMatch(
      'd1',
      'padel',
      ['u1', 'u3'],
      ['u2', 'u4'],
      2,
      6,
      'B'
    );
    const legacyMissingFormat = makeMatch(
      'd2',
      'padel',
      ['u1', 'u4'],
      ['u2', 'u3'],
      6,
      4,
      'A'
    );
    // Simulate a legacy match record missing explicit format metadata
    (legacyMissingFormat as { format?: string }).format = undefined;

    expect(getMatchFormat(singlesWin)).toBe('singles');
    expect(getMatchFormat(doublesLoss)).toBe('doubles');
    expect(getMatchFormat(legacyMissingFormat)).toBe('doubles');

    const singlesRows = computeLeaderboard(
      [singlesWin, doublesLoss, legacyMissingFormat],
      'padel',
      { formatFilter: 'singles' }
    );
    expect(singlesRows.map((r) => r.playerId)).toEqual(['u1', 'u2']);
    expect(singlesRows[0].mp).toBe(1);
    expect(singlesRows[0].winRate).toBe(100);
    expect(singlesRows[1].mp).toBe(1);
    expect(singlesRows[1].winRate).toBe(0);

    const doublesRows = computeLeaderboard(
      [singlesWin, doublesLoss, legacyMissingFormat],
      'padel',
      { formatFilter: 'doubles' }
    );
    expect(doublesRows).toHaveLength(4);
    const u1Doubles = doublesRows.find((r) => r.playerId === 'u1');
    const u4Doubles = doublesRows.find((r) => r.playerId === 'u4');
    expect(u1Doubles?.mp).toBe(2);
    expect(u1Doubles?.wins).toBe(1);
    expect(u1Doubles?.losses).toBe(1);
    expect(u1Doubles?.winRate).toBe(50);
    expect(u4Doubles?.mp).toBe(2);
    expect(u4Doubles?.wins).toBe(2);
    expect(u4Doubles?.winRate).toBe(100);
  });

  it('discovers available season years, reflects renamed guest names, and computes player detail stats', () => {
    const guestId = buildGuestId('Bdui');
    const guestNames = buildGuestNameMap([
      { id: guestId, displayName: 'Budi Santoso' },
    ]);

    const m1 = makeMatch(
      'm1',
      'padel',
      [guestId, 'u2'],
      ['u3', 'u4'],
      6,
      3,
      'A'
    );
    m1.teamA.playerNames = ['Bdui', 'Rina'];
    m1.completedAt = Date.UTC(2025, 5, 1);

    const m2 = makeMatch(
      'm2',
      'tennis',
      [guestId],
      ['u3'],
      4,
      6,
      'B'
    );
    m2.teamA.playerNames = ['Bdui'];
    m2.completedAt = Date.UTC(2026, 2, 1);

    const seasons = getAvailableSeasonYears([m1, m2], undefined, 2026);
    expect(seasons).toEqual([2026, 2025]);

    const rows = computeLeaderboard([m1, m2], 'all', { guestNames });
    const budiRow = rows.find((r) => r.playerId === guestId);
    expect(budiRow?.displayName).toBe('Budi Santoso');

    const detail = computePlayerDetailStats(guestId, [m1, m2], { guestNames });
    expect(detail.sportBreakdown).toHaveLength(2);
    expect(detail.topPartners[0]).toEqual({
      partnerId: 'u2',
      partnerName: 'Rina',
      mp: 1,
      wins: 1,
      winRate: 100,
    });
    expect(detail.recentMatches[0].matchId).toBe('m2');
  });

  it('updates registered player display names on leaderboard and detail stats via userNames', () => {
    const m1 = makeMatch('m1', 'padel', ['u1'], ['u2'], 6, 3, 'A');
    m1.teamA.playerNames = ['Old Alex'];
    m1.teamB.playerNames = ['Old Bob'];
    const m2 = makeMatch('m2', 'padel', ['u1'], ['u2'], 6, 4, 'A');
    m2.teamA.playerNames = ['Old Alex'];
    m2.teamB.playerNames = ['Old Bob'];

    const userNames = buildUserNameMap([
      { uid: 'u1', displayName: 'Alex New' },
      { uid: 'u2', displayName: 'Bob New' },
    ]);

    const rows = computeLeaderboard([m1, m2], 'padel', { userNames });
    expect(rows.find((r) => r.playerId === 'u1')?.displayName).toBe('Alex New');
    expect(rows.find((r) => r.playerId === 'u2')?.displayName).toBe('Bob New');

    const detail = computePlayerDetailStats('u1', [m1, m2], { userNames });
    expect(detail.recentMatches[0].opponentNames).toEqual(['Bob New']);
    expect(detail.topOpponents[0]).toEqual({
      opponentId: 'u2',
      opponentName: 'Bob New',
      mp: 2,
      wins: 2,
      losses: 0,
      winRate: 100,
    });
  });

  it('sorts player recent match history by meet datetime descending, then match round descending', () => {
    const meetStartsAtMsById = new Map<string, number>([
      ['meet-morning', Date.parse('2026-12-10T08:00:00+07:00')],
      ['meet-evening', Date.parse('2026-12-10T19:00:00+07:00')],
      ['meet-newer-day', Date.parse('2026-12-12T09:00:00+07:00')],
    ]);

    const mMorningR2 = makeMatch('m-morning-r2', 'padel', ['u1'], ['u2'], 6, 4, 'A');
    mMorningR2.meetId = 'meet-morning';
    mMorningR2.round = 2;
    // Completed later (e.g. edited score) than newer meets, should still sort by meet datetime first
    mMorningR2.completedAt = Date.UTC(2026, 11, 13, 10, 0);

    const mEveningR1 = makeMatch('m-evening-r1', 'padel', ['u1'], ['u3'], 6, 3, 'A');
    mEveningR1.meetId = 'meet-evening';
    mEveningR1.round = 1;
    mEveningR1.completedAt = Date.UTC(2026, 11, 10, 20, 0);

    const mEveningR3 = makeMatch('m-evening-r3', 'padel', ['u1'], ['u4'], 4, 6, 'B');
    mEveningR3.meetId = 'meet-evening';
    mEveningR3.round = 3;
    // Lower completedAt than R1, should still rank above R1 because round 3 > round 1
    mEveningR3.completedAt = Date.UTC(2026, 11, 10, 19, 30);

    const mNewerR1 = makeMatch('m-newer-r1', 'padel', ['u1'], ['u5'], 6, 2, 'A');
    mNewerR1.meetId = 'meet-newer-day';
    mNewerR1.round = 1;
    mNewerR1.completedAt = Date.UTC(2026, 11, 12, 10, 0);

    const mNewerR2 = makeMatch('m-newer-r2', 'padel', ['u1'], ['u6'], 6, 1, 'A');
    mNewerR2.meetId = 'meet-newer-day';
    mNewerR2.round = 2;
    mNewerR2.completedAt = Date.UTC(2026, 11, 12, 9, 30);

    const detail = computePlayerDetailStats(
      'u1',
      [mMorningR2, mEveningR1, mEveningR3, mNewerR1, mNewerR2],
      { meetStartsAtMsById }
    );

    expect(detail.recentMatches.map((m) => m.matchId)).toEqual([
      'm-newer-r2',
      'm-newer-r1',
      'm-evening-r3',
      'm-evening-r1',
      'm-morning-r2',
    ]);
  });

  it('computes chronological form, streaks, meetsPlayed, avgDiff, qualification order, and sort modes', () => {
    const meetStartsAtMsById = new Map<string, number>([
      ['meet-1', Date.parse('2026-12-01T18:00:00+07:00')],
      ['meet-2', Date.parse('2026-12-05T18:00:00+07:00')],
    ]);

    // p1: W, W, L, W, W, W across 2 meets (6 matches, 5W-1L, best 3W, current 3W, last 5 = [W, L, W, W, W])
    const m1 = makeMatch('m1', 'padel', ['p1'], ['p2'], 6, 2, 'A');
    m1.meetId = 'meet-1';
    m1.round = 1;
    const m2 = makeMatch('m2', 'padel', ['p1'], ['p2'], 6, 4, 'A');
    m2.meetId = 'meet-1';
    m2.round = 2;
    const m3 = makeMatch('m3', 'padel', ['p1'], ['p2'], 3, 6, 'B');
    m3.meetId = 'meet-1';
    m3.round = 3;
    const m4 = makeMatch('m4', 'padel', ['p1'], ['p2'], 6, 1, 'A');
    m4.meetId = 'meet-2';
    m4.round = 1;
    const m5 = makeMatch('m5', 'padel', ['p1'], ['p2'], 6, 3, 'A');
    m5.meetId = 'meet-2';
    m5.round = 2;
    const m6 = makeMatch('m6', 'padel', ['p1'], ['p2'], 6, 2, 'A');
    m6.meetId = 'meet-2';
    m6.round = 3;

    // p3: 1W-0L (100%, < 3 MP provisional)
    const m7 = makeMatch('m7', 'padel', ['p3'], ['p4'], 6, 0, 'A');
    m7.meetId = 'meet-2';
    m7.round = 4;

    const allMatches = [m6, m3, m1, m7, m5, m2, m4];

    const qualifiedFirst = computeLeaderboard(allMatches, 'padel', {
      meetStartsAtMsById,
      qualifyMinMatches: 3,
      sortBy: 'winRate',
    });

    // p1 (83.3%, 6 MP) and p2 (16.7%, 6 MP) rank ahead of p3 (100%, 1 MP) and p4 (0%, 1 MP)
    expect(qualifiedFirst.map((r) => r.playerId)).toEqual(['p1', 'p2', 'p3', 'p4']);
    const p1 = qualifiedFirst[0];
    expect(p1.recentForm).toEqual(['W', 'L', 'W', 'W', 'W']);
    expect(p1.currentStreak).toEqual({ type: 'W', count: 3 });
    expect(p1.bestWinStreak).toBe(3);
    expect(p1.meetsPlayed).toBe(2);
    expect(p1.avgDiff).toBe(2.5); // (4 + 2 - 3 + 5 + 3 + 4) / 6 = 15 / 6 = 2.5

    const byDiff = computeLeaderboard(allMatches, 'padel', {
      meetStartsAtMsById,
      qualifyMinMatches: 3,
      sortBy: 'diff',
    });
    expect(byDiff[0].playerId).toBe('p1');
  });

  it('aggregates tennis CourtSight telemetry in computePlayerDetailStats', () => {
    const m1 = makeMatch('t1', 'tennis', ['u1'], ['u2'], 6, 3, 'A');
    m1.courtStatsSummary = {
      source: 'courtsight',
      schemaVersion: 1,
      importedAt: 1000,
      importedBy: 'admin',
      nearSideTeam: 'A',
      hasPlayerCoverageGrid: true,
      hasHeatmapImage: true,
      bounceCount: 40,
      hitCount: 80,
      inPercentage: 82.0,
      maxShotSpeedKmh: 168,
      totalRallies: 18,
    };
    const m2 = makeMatch('t2', 'tennis', ['u1'], ['u3'], 6, 4, 'A');
    m2.courtStatsSummary = {
      source: 'courtsight',
      schemaVersion: 1,
      importedAt: 2000,
      importedBy: 'admin',
      nearSideTeam: 'A',
      hasPlayerCoverageGrid: true,
      hasHeatmapImage: true,
      bounceCount: 50,
      hitCount: 100,
      inPercentage: 86.0,
      maxShotSpeedKmh: 182,
      totalRallies: 22,
    };
    const m3 = makeMatch('t3', 'tennis', ['u1'], ['u4'], 4, 6, 'B');

    const rows = computeLeaderboard([m1, m2, m3], 'tennis');
    const u1Row = rows.find((r) => r.playerId === 'u1');
    expect(u1Row?.hasCourtStats).toBe(true);

    const detail = computePlayerDetailStats('u1', [m1, m2, m3], {
      sportFilter: 'tennis',
    });
    expect(detail.courtTelemetry.trackedMatches).toBe(2);
    expect(detail.courtTelemetry.maxShotSpeedKmh).toBe(182);
    expect(detail.courtTelemetry.avgInPercentage).toBe(84);
    expect(detail.courtTelemetry.totalRallies).toBe(40);
    expect(detail.courtTelemetry.totalHits).toBe(180);
    expect(detail.courtTelemetry.trackedMatchList.map((m) => m.matchId)).toHaveLength(2);
  });

  it('accumulates individual singles pro stats per season separately from doubles and ranks Pro Leaders', () => {
    const makePro = (overrides: Partial<PlayerMatchProStats>): PlayerMatchProStats => ({
      ...createEmptyPlayerMatchProStats(),
      ...overrides,
    });

    const s1 = Object.assign(
      makeMatch('s1', 'tennis', ['u1'], ['u2'], 6, 3, 'A'),
      { meetId: 'm2026', completedAt: Date.UTC(2026, 2, 10) }
    );
    s1.courtStatsSummary = {
      source: 'courtsight',
      schemaVersion: 2,
      importedAt: 1000,
      importedBy: 'admin',
      nearSideTeam: 'A',
      hasPlayerCoverageGrid: true,
      hasHeatmapImage: false,
      bounceCount: 30,
      hitCount: 50,
      inPercentage: 80,
      maxShotSpeedKmh: 175,
      totalRallies: 15,
      format: 'singles',
      teamA: makePro({
        framesTracked: 200,
        distanceRunM: 500,
        maxSprintKmh: 22.5,
        netApproachPct: 20,
        avgDepthFromBaselineM: 0.4,
        totalShots: 30,
        avgShotSpeedKmh: 120,
        maxShotSpeedKmh: 175,
        shotsIn: 24,
        shotsOut: 4,
        shotInPct: 85.7,
        winners: 8,
        errorsOut: 4,
        servesTotal: 10,
        servesIn: 8,
        servesFault: 2,
        serveInPct: 80,
        avgServeSpeedKmh: 160,
        maxServeSpeedKmh: 175,
        aces: 3,
      }),
      teamB: makePro({
        framesTracked: 200,
        distanceRunM: 420,
        maxSprintKmh: 19.0,
        totalShots: 20,
        avgShotSpeedKmh: 98,
        maxShotSpeedKmh: 130,
        shotsIn: 12,
        shotsOut: 6,
        shotInPct: 66.7,
        winners: 3,
        errorsOut: 6,
        servesTotal: 8,
        servesIn: 5,
        servesFault: 3,
        serveInPct: 62.5,
        avgServeSpeedKmh: 125,
        maxServeSpeedKmh: 135,
        aces: 0,
      }),
    };

    const s2 = Object.assign(
      makeMatch('s2', 'tennis', ['u3'], ['u1'], 4, 6, 'B'),
      { meetId: 'm2026', completedAt: Date.UTC(2026, 3, 12) }
    );
    s2.courtStatsSummary = {
      source: 'courtsight',
      schemaVersion: 2,
      importedAt: 2000,
      importedBy: 'admin',
      nearSideTeam: 'A',
      hasPlayerCoverageGrid: true,
      hasHeatmapImage: false,
      bounceCount: 25,
      hitCount: 40,
      inPercentage: 78,
      maxShotSpeedKmh: 184,
      totalRallies: 12,
      format: 'singles',
      teamA: makePro({
        totalShots: 18,
        maxShotSpeedKmh: 140,
        servesIn: 4,
        servesFault: 4,
        maxServeSpeedKmh: 142,
      }),
      teamB: makePro({
        framesTracked: 100,
        distanceRunM: 300,
        maxSprintKmh: 24.0,
        netApproachPct: 30,
        avgDepthFromBaselineM: 0.7,
        totalShots: 20,
        avgShotSpeedKmh: 130,
        maxShotSpeedKmh: 184,
        shotsIn: 16,
        shotsOut: 2,
        shotInPct: 88.9,
        winners: 6,
        errorsOut: 2,
        servesTotal: 10,
        servesIn: 7,
        servesFault: 3,
        serveInPct: 70,
        avgServeSpeedKmh: 170,
        maxServeSpeedKmh: 184,
        aces: 2,
      }),
    };

    // Doubles match should stay separate from singlesPro
    const d1 = Object.assign(
      makeMatch('d1', 'tennis', ['u1', 'u4'], ['u2', 'u5'], 6, 2, 'A'),
      {
        meetId: 'm2026',
        format: 'doubles' as const,
        completedAt: Date.UTC(2026, 4, 1),
      }
    );
    d1.courtStatsSummary = {
      source: 'courtsight',
      schemaVersion: 2,
      importedAt: 3000,
      importedBy: 'admin',
      nearSideTeam: 'A',
      hasPlayerCoverageGrid: true,
      hasHeatmapImage: false,
      bounceCount: 20,
      hitCount: 30,
      inPercentage: 85,
      maxShotSpeedKmh: 199,
      totalRallies: 10,
      format: 'doubles',
      teamA: makePro({ totalShots: 18, maxShotSpeedKmh: 199, distanceRunM: 700, winners: 9 }),
      teamB: makePro({ totalShots: 12, maxShotSpeedKmh: 150, distanceRunM: 600, winners: 2 }),
    };

    const meetDateById = new Map([['m2026', '2026-03-10']]);

    const u1Detail = computePlayerDetailStats('u1', [s1, s2, d1], {
      sportFilter: 'tennis',
      seasonYear: 2026,
      meetDateById,
    });
    const spro = u1Detail.courtTelemetry.singlesPro!;
    expect(spro.trackedMatches).toBe(2);
    expect(spro.totalShots).toBe(50);
    expect(spro.maxShotSpeedKmh).toBe(184);
    expect(spro.distanceRunM).toBe(800);
    expect(spro.avgDistancePerMatchM).toBe(400);
    expect(spro.aces).toBe(5);
    expect(spro.winners).toBe(14);
    expect(spro.servesIn).toBe(15);
    expect(spro.servesFault).toBe(5);
    expect(spro.serveInPct).toBe(75);
    expect(u1Detail.courtTelemetry.doublesPro?.trackedMatches).toBe(1);
    expect(u1Detail.courtTelemetry.doublesPro?.maxShotSpeedKmh).toBe(199);

    const u2Detail = computePlayerDetailStats('u2', [s1, s2, d1], {
      sportFilter: 'tennis',
      seasonYear: 2026,
      meetDateById,
    });
    expect(u2Detail.courtTelemetry.singlesPro?.maxShotSpeedKmh).toBe(130);
    expect(u2Detail.courtTelemetry.singlesPro?.aces).toBe(0);

    const leaders = computeProStatLeaders([s1, s2, d1], {
      seasonYear: 2026,
      meetDateById,
    });
    const fastestServe = leaders.find((l) => l.category === 'fastestServe');
    const fastestShot = leaders.find((l) => l.category === 'fastestShot');
    expect(fastestServe?.playerId).toBe('u1');
    expect(fastestServe?.numericValue).toBe(184);
    expect(fastestShot?.playerId).toBe('u1');
    expect(fastestShot?.numericValue).toBe(184);
  });
});
