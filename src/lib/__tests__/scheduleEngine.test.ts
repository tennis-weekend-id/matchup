import { describe, expect, it } from 'vitest';
import {
  buildCourtScheduleContext,
  buildScheduleHistory,
  estimateSessionScheduleSummary,
  evaluateOopAfterComplete,
  getAvailableCourts,
  getCourtSlotAvailabilities,
  getMatchConflicts,
  getMatchPlayerIds,
  getMatchSignature,
  getOpenCourtsForSchedule,
  inferCourtsCount,
  recalculateRemainingOop,
} from '../scheduleEngine';
import { buildGmt7StartsAtMs } from '../meetStatus';
import { pairKey } from '../matchGenerator';
import type { Match, Participant } from '../../types';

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

function makeMatch(
  overrides: Partial<Match> & {
    id: string;
    teamAIds: string[];
    teamBIds: string[];
  }
): Match {
  const { teamAIds, teamBIds, ...rest } = overrides;
  return {
    meetId: 'meet-1',
    sport: 'tennis',
    scoringPresetId: 'ten_set_6',
    round: 1,
    court: 1,
    order: 1,
    format: teamAIds.length === 1 ? 'singles' : 'doubles',
    generationMode: 'round_robin',
    teamA: {
      playerIds: teamAIds,
      playerNames: teamAIds.map((id) => `Player ${id.slice(1)}`),
    },
    teamB: {
      playerIds: teamBIds,
      playerNames: teamBIds.map((id) => `Player ${id.slice(1)}`),
    },
    score: null,
    status: 'scheduled',
    startedAt: null,
    completedAt: null,
    completedBy: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...rest,
  };
}

describe('scheduleEngine', () => {
  it('tracks played + in_progress history and flags busy players on active courts', () => {
    const players = makePlayers(10);
    const m1 = makeMatch({
      id: 'm1',
      round: 1,
      court: 1,
      order: 1,
      status: 'completed',
      completedAt: 2000,
      teamAIds: ['p1', 'p2'],
      teamBIds: ['p3', 'p4'],
    });
    const m2 = makeMatch({
      id: 'm2',
      round: 1,
      court: 3,
      order: 2,
      status: 'in_progress',
      startedAt: 2100,
      teamAIds: ['p5', 'p6'],
      teamBIds: ['p7', 'p8'],
    });
    const m3 = makeMatch({
      id: 'm3',
      round: 2,
      court: 1,
      order: 3,
      status: 'scheduled',
      teamAIds: ['p9', 'p5'], // p5 is busy on Court 3!
      teamBIds: ['p10', 'p1'],
    });

    const history = buildScheduleHistory([m1, m2, m3], players);

    // Completed + in_progress count; scheduled does not
    expect(history.committedMatchCount).toBe(2);
    expect(history.gamesPlayed.get('p1')).toBe(1);
    expect(history.gamesPlayed.get('p5')).toBe(1);
    expect(history.gamesPlayed.get('p9')).toBe(0);
    expect(history.partnerCounts.get(pairKey('p1', 'p2'))).toBe(1);
    expect(history.opponentCounts.get(pairKey('p1', 'p3'))).toBe(1);
    expect(history.partnerCounts.get(pairKey('p9', 'p5'))).toBeUndefined();

    // Only in_progress players are busy
    expect(history.busyPlayerIds.has('p5')).toBe(true);
    expect(history.busyPlayerIds.has('p1')).toBe(false);

    const conflict = getMatchConflicts(m3, history);
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.busyPlayers).toEqual([
      { playerId: 'p5', playerName: 'Player 5', court: 3 },
    ]);

    expect(getAvailableCourts(4, history.occupiedCourts)).toEqual([1, 2, 4]);
  });

  it('26 players, 4 courts: fills open Court 1 with resting players when Player A is still ongoing on Court 3', () => {
    const players = makePlayers(26);

    // Court 1 completed (p1..p4), Courts 2..4 still ongoing (p5..p16), bench = p17..p26 (10 players with 0 games)
    const m1 = makeMatch({
      id: 'm1',
      round: 1,
      court: 1,
      order: 1,
      status: 'completed',
      completedAt: 3000,
      teamAIds: ['p1', 'p2'],
      teamBIds: ['p3', 'p4'],
    });
    const m2 = makeMatch({
      id: 'm2',
      round: 1,
      court: 2,
      order: 2,
      status: 'in_progress',
      startedAt: 1000,
      teamAIds: ['p5', 'p6'],
      teamBIds: ['p7', 'p8'],
    });
    const m3 = makeMatch({
      id: 'm3',
      round: 1,
      court: 3,
      order: 3,
      status: 'in_progress',
      startedAt: 1100,
      teamAIds: ['p9', 'p10'], // p9 = "Player A" ongoing on Court 3
      teamBIds: ['p11', 'p12'],
    });
    const m4 = makeMatch({
      id: 'm4',
      round: 1,
      court: 4,
      order: 4,
      status: 'in_progress',
      startedAt: 1200,
      teamAIds: ['p13', 'p14'],
      teamBIds: ['p15', 'p16'],
    });

    // Blocked pre-scheduled Match #5 has Player A (p9) who is busy on Court 3
    const blockedNext = makeMatch({
      id: 'm5',
      round: 2,
      court: 1,
      order: 5,
      status: 'scheduled',
      teamAIds: ['p17', 'p9'],
      teamBIds: ['p18', 'p19'],
    });
    const sched6 = makeMatch({
      id: 'm6',
      round: 2,
      court: 2,
      order: 6,
      status: 'scheduled',
      teamAIds: ['p20', 'p21'],
      teamBIds: ['p22', 'p23'],
    });
    const sched7 = makeMatch({
      id: 'm7',
      round: 2,
      court: 3,
      order: 7,
      status: 'scheduled',
      teamAIds: ['p24', 'p25'],
      teamBIds: ['p26', 'p1'],
    });
    const sched8 = makeMatch({
      id: 'm8',
      round: 2,
      court: 4,
      order: 8,
      status: 'scheduled',
      teamAIds: ['p2', 'p3'],
      teamBIds: ['p4', 'p10'],
    });

    const allMatches = [m1, m2, m3, m4, blockedNext, sched6, sched7, sched8];

    // Completing m1 triggers recalculation because blockedNext has busy Player A (p9)
    expect(evaluateOopAfterComplete(allMatches, 4)).toEqual({
      type: 'recalculate',
    });

    const drafts = recalculateRemainingOop({
      players,
      allMatches,
      courtsCount: 4,
      format: 'doubles',
      generationMode: 'round_robin',
      rng: seededRng(26),
    });

    expect(drafts).toHaveLength(4);

    // Slot #1 MUST be assigned to open Court 1, contain ZERO busy players (p5..p16),
    // and pick exclusively from the 10 resting players (p17..p26) who have 0 games!
    const busySet = new Set([
      'p5',
      'p6',
      'p7',
      'p8',
      'p9',
      'p10',
      'p11',
      'p12',
      'p13',
      'p14',
      'p15',
      'p16',
    ]);
    const restingSet = new Set([
      'p17',
      'p18',
      'p19',
      'p20',
      'p21',
      'p22',
      'p23',
      'p24',
      'p25',
      'p26',
    ]);

    const firstPlayers = getMatchPlayerIds(drafts[0]);
    expect(drafts[0].court).toBe(1);
    expect(firstPlayers.every((id) => !busySet.has(id))).toBe(true);
    expect(firstPlayers.every((id) => restingSet.has(id))).toBe(true);

    // Slot #2 should ALSO pick 4 more distinct resting players (zero overlap with Slot #1 or busy Courts 3 & 4)
    const secondPlayers = getMatchPlayerIds(drafts[1]);
    expect(secondPlayers.every((id) => restingSet.has(id))).toBe(true);
    expect(secondPlayers.every((id) => !firstPlayers.includes(id))).toBe(true);

    // Played partner pairs from m1 (p1&p2, p3&p4) should not be repeated in the lookahead
    for (const d of drafts) {
      expect(pairKey(d.teamA.playerIds[0], d.teamA.playerIds[1])).not.toBe(
        pairKey('p1', 'p2')
      );
      expect(pairKey(d.teamB.playerIds[0], d.teamB.playerIds[1])).not.toBe(
        pairKey('p1', 'p2')
      );
    }
  });

  it('skips an unconflicted match cleanly by rotating a fresh matchup to #1 and returning deferred players next', () => {
    const players = makePlayers(12);
    const m1 = makeMatch({
      id: 'm1',
      round: 1,
      court: 1,
      order: 1,
      status: 'scheduled',
      teamAIds: ['p1', 'p2'],
      teamBIds: ['p3', 'p4'],
    });
    const m2 = makeMatch({
      id: 'm2',
      round: 1,
      court: 2,
      order: 2,
      status: 'scheduled',
      teamAIds: ['p5', 'p6'],
      teamBIds: ['p7', 'p8'],
    });
    const m3 = makeMatch({
      id: 'm3',
      round: 2,
      court: 1,
      order: 3,
      status: 'scheduled',
      teamAIds: ['p9', 'p10'],
      teamBIds: ['p11', 'p12'],
    });

    const skippedIds = new Set(['p1', 'p2', 'p3', 'p4']);
    const drafts = recalculateRemainingOop({
      players,
      allMatches: [m1, m2, m3],
      courtsCount: 2,
      format: 'doubles',
      generationMode: 'round_robin',
      deferPlayerIds: skippedIds,
      deferMatchSignature: getMatchSignature(['p1', 'p2'], ['p3', 'p4']),
      rng: seededRng(77),
    });

    expect(drafts).toHaveLength(3);
    // Slot #1 excludes skipped players
    expect(
      getMatchPlayerIds(drafts[0]).every((id) => !skippedIds.has(id))
    ).toBe(true);
    // Deferred players still appear in subsequent slots (not lost!)
    const laterPlayers = new Set([
      ...getMatchPlayerIds(drafts[1]),
      ...getMatchPlayerIds(drafts[2]),
    ]);
    expect(
      ['p1', 'p2', 'p3', 'p4'].some((id) => laterPlayers.has(id))
    ).toBe(true);
  });

  it('keeps ready on-deck match stable on complete and only reassigns its court when needed', () => {
    // Court 1 completed, Court 2 still ongoing (p5..p8); next scheduled match (p9..p12) has 0 conflicts
    // but was suggested for occupied Court 2 -> should reassign to open Court 1 without reshuffling players
    const matches = [
      makeMatch({
        id: 'm1',
        court: 1,
        order: 1,
        status: 'completed',
        teamAIds: ['p1', 'p2'],
        teamBIds: ['p3', 'p4'],
      }),
      makeMatch({
        id: 'm2',
        court: 2,
        order: 2,
        status: 'in_progress',
        teamAIds: ['p5', 'p6'],
        teamBIds: ['p7', 'p8'],
      }),
      makeMatch({
        id: 'm3',
        round: 2,
        court: 2,
        order: 3,
        status: 'scheduled',
        teamAIds: ['p9', 'p10'],
        teamBIds: ['p11', 'p12'],
      }),
    ];

    expect(evaluateOopAfterComplete(matches, 2)).toEqual({
      type: 'reassign_court',
      matchId: 'm3',
      court: 1,
    });
  });

  it('preserves manual scheduled matches and avoids order collisions during recalculation', () => {
    const players = makePlayers(8);
    const manualMatch = makeMatch({
      id: 'manual-1',
      round: 2,
      court: 1,
      order: 3,
      generationMode: 'manual',
      status: 'scheduled',
      teamAIds: ['p1', 'p2'],
      teamBIds: ['p3', 'p4'],
    });
    const auto1 = makeMatch({
      id: 'auto-1',
      round: 1,
      court: 1,
      order: 1,
      status: 'completed',
      teamAIds: ['p1', 'p3'],
      teamBIds: ['p2', 'p4'],
    });
    const auto2 = makeMatch({
      id: 'auto-2',
      round: 1,
      court: 2,
      order: 2,
      status: 'scheduled',
      teamAIds: ['p5', 'p6'],
      teamBIds: ['p7', 'p8'],
    });
    const auto3 = makeMatch({
      id: 'auto-3',
      round: 2,
      court: 2,
      order: 4,
      status: 'scheduled',
      teamAIds: ['p1', 'p5'],
      teamBIds: ['p2', 'p6'],
    });

    const drafts = recalculateRemainingOop({
      players,
      allMatches: [auto1, auto2, manualMatch, auto3],
      courtsCount: 2,
      format: 'doubles',
      generationMode: 'round_robin',
      rng: seededRng(33),
    });

    // Only 2 automated scheduled matches recalculated; manual match order (3) is skipped
    expect(drafts).toHaveLength(2);
    expect(drafts.map((d) => d.order)).not.toContain(3);
  });

  it('supports recalculating Singles and Fixed Partner OOP with history awareness', () => {
    // Singles 2 players, Round 1 completed, 2 scheduled remaining
    const twoPlayers = makePlayers(2);
    const s1 = makeMatch({
      id: 's1',
      round: 1,
      court: 1,
      order: 1,
      status: 'completed',
      teamAIds: ['p1'],
      teamBIds: ['p2'],
    });
    const s2 = makeMatch({
      id: 's2',
      round: 2,
      court: 1,
      order: 2,
      status: 'scheduled',
      teamAIds: ['p1'],
      teamBIds: ['p2'],
    });
    const s3 = makeMatch({
      id: 's3',
      round: 3,
      court: 1,
      order: 3,
      status: 'scheduled',
      teamAIds: ['p1'],
      teamBIds: ['p2'],
    });

    const singlesDrafts = recalculateRemainingOop({
      players: twoPlayers,
      allMatches: [s1, s2, s3],
      courtsCount: 1,
      format: 'singles',
      generationMode: 'round_robin',
      rng: seededRng(1),
    });
    expect(singlesDrafts).toHaveLength(2);
    expect(singlesDrafts[0].format).toBe('singles');

    // Fixed partner 4 teams (8 players), 1 ongoing on Court 2, Court 1 open
    const eightPlayers = makePlayers(8);
    const fixedTeamIds: [string, string][] = [
      ['p1', 'p2'],
      ['p3', 'p4'],
      ['p5', 'p6'],
      ['p7', 'p8'],
    ];
    const fpLive = makeMatch({
      id: 'fp1',
      court: 2,
      order: 1,
      generationMode: 'fixed_partner',
      status: 'in_progress',
      teamAIds: ['p1', 'p2'],
      teamBIds: ['p3', 'p4'],
    });
    const fpSched = makeMatch({
      id: 'fp2',
      court: 1,
      order: 2,
      generationMode: 'fixed_partner',
      status: 'scheduled',
      teamAIds: ['p1', 'p2'], // blocked!
      teamBIds: ['p5', 'p6'],
    });

    const fpDrafts = recalculateRemainingOop({
      players: eightPlayers,
      allMatches: [fpLive, fpSched],
      courtsCount: 2,
      format: 'doubles',
      generationMode: 'fixed_partner',
      fixedTeamPlayerIds: fixedTeamIds,
      rng: seededRng(2),
    });
    expect(fpDrafts).toHaveLength(1);
    expect(fpDrafts[0].court).toBe(1);
    expect(getMatchPlayerIds(fpDrafts[0]).sort()).toEqual([
      'p5',
      'p6',
      'p7',
      'p8',
    ]);
  });

  it('caps inferred courts count at 6 for tennis and padel, but not table tennis', () => {
    expect(inferCourtsCount([], undefined, 32, 'doubles', 'tennis')).toBe(6);
    expect(inferCourtsCount([], undefined, 20, 'singles', 'padel')).toBe(6);
    expect(inferCourtsCount([], 10, 32, 'doubles', 'tennis')).toBe(6);
    expect(inferCourtsCount([], 10, 32, 'doubles', 'padel')).toBe(6);
    expect(inferCourtsCount([], undefined, 32, 'doubles', 'table_tennis')).toBe(8);
    expect(inferCourtsCount([], 10, 32, 'doubles', 'table_tennis')).toBe(10);
  });

  it('schedules early single-court rounds before staggered second court opens based on preset duration', () => {
    const players = makePlayers(8);
    const meetBase = {
      date: '2026-12-07',
      startHour: 9,
      durationHours: 3 as const,
      startsAtMs: buildGmt7StartsAtMs('2026-12-07', 9),
      padelTargetPoints: 24,
      courtBookings: [
        { id: 'c2', courtLabel: 'Court 2', startHour: 9, durationHours: 3 },
        { id: 'c3', courtLabel: 'Court 3', startHour: 10, durationHours: 2 },
      ],
    };

    // Game to 4 (~15 min): 4 single-court rounds on Court 2 (09:00..10:00), then both courts from Round 5
    const beforeStartMs = buildGmt7StartsAtMs('2026-12-07', 8);
    const fastSchedule = buildCourtScheduleContext(
      { ...meetBase, scoringPresetId: 'ten_club_4' },
      2,
      beforeStartMs
    )!;
    const fastSummary = estimateSessionScheduleSummary(fastSchedule);
    expect(fastSummary.staggered).toBe(true);
    expect(fastSummary.preFullCourtsRounds).toBe(4);
    expect(fastSummary.totalRounds).toBe(12);

    const fastDrafts = recalculateRemainingOop({
      players,
      allMatches: [],
      courtsCount: 2,
      format: 'doubles',
      generationMode: 'round_robin',
      targetScheduledCount: Number.POSITIVE_INFINITY,
      maxRounds: 6,
      courtSchedule: fastSchedule,
      rng: seededRng(10),
    });

    // R1..R4: 1 match each on slot 1 (Court 2); R5..R6: 2 matches each on slot 1 & 2
    expect(fastDrafts).toHaveLength(8);
    expect(fastDrafts.slice(0, 4).map((d) => [d.round, d.court])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
    expect(fastDrafts.slice(4).map((d) => [d.round, d.court])).toEqual([
      [5, 1],
      [5, 2],
      [6, 1],
      [6, 2],
    ]);
    // Simultaneous R5 matches on Court 2 & Court 3 have zero player overlap
    const r5A = getMatchPlayerIds(fastDrafts[4]);
    const r5B = getMatchPlayerIds(fastDrafts[5]);
    expect(new Set([...r5A, ...r5B]).size).toBe(8);

    // Game to 6 (~25 min): Match 3 starts at 09:50 on Court 2 (09:50-10:15),
    // so Match 4 at 10:00 on Court 3 picks the 4 free players while Court 2 is still busy
    const set6Schedule = buildCourtScheduleContext(
      { ...meetBase, scoringPresetId: 'ten_set_6' },
      2,
      beforeStartMs
    )!;
    const set6Drafts = recalculateRemainingOop({
      players,
      allMatches: [],
      courtsCount: 2,
      format: 'doubles',
      generationMode: 'round_robin',
      targetScheduledCount: Number.POSITIVE_INFINITY,
      maxRounds: 4,
      courtSchedule: set6Schedule,
      rng: seededRng(11),
    });
    expect(set6Drafts).toHaveLength(4);
    expect(set6Drafts.map((d) => [d.round, d.court])).toEqual([
      [1, 1], // 09:00
      [2, 1], // 09:25
      [3, 1], // 09:50..10:15
      [4, 2], // 10:00..10:25
    ]);
    const m3Ids = getMatchPlayerIds(set6Drafts[2]);
    const m4Ids = getMatchPlayerIds(set6Drafts[3]);
    expect(new Set([...m3Ids, ...m4Ids]).size).toBe(8);
  });

  it('tracks live court open/upcoming/ended states and keeps Auto-OOP court-aware at 09:30 vs 10:00', () => {
    const players = makePlayers(8);
    const meetBase = {
      date: '2026-12-07',
      startHour: 9,
      durationHours: 3 as const,
      startsAtMs: buildGmt7StartsAtMs('2026-12-07', 9),
      scoringPresetId: 'ten_club_4' as const,
      courtBookings: [
        { id: 'c2', courtLabel: 'Court 2', startHour: 9, durationHours: 3 },
        { id: 'c3', courtLabel: 'Court 3', startHour: 10, durationHours: 2 },
      ],
    };

    // At 09:30, slot 1 (Court 2) is open/occupied while slot 2 (Court 3) is upcoming
    const at0930 = buildGmt7StartsAtMs('2026-12-07', 9) + 30 * 60_000;
    const sched0930 = buildCourtScheduleContext(meetBase, 2, at0930)!;
    const liveOnCt2 = makeMatch({
      id: 'm-live',
      court: 1,
      order: 1,
      status: 'in_progress',
      startedAt: at0930 - 5 * 60_000,
      teamAIds: ['p1', 'p2'],
      teamBIds: ['p3', 'p4'],
    });
    const nextReady = makeMatch({
      id: 'm-next',
      court: 1,
      order: 2,
      status: 'scheduled',
      teamAIds: ['p5', 'p6'],
      teamBIds: ['p7', 'p8'],
    });

    const occupied = new Map<number, Match>([[1, liveOnCt2]]);
    expect(getCourtSlotAvailabilities(2, occupied, sched0930)).toEqual([
      { court: 1, state: 'occupied' },
      {
        court: 2,
        state: 'upcoming',
        opensAtMs: buildGmt7StartsAtMs('2026-12-07', 10),
      },
    ]);
    expect(getOpenCourtsForSchedule(2, occupied, sched0930)).toEqual([]);

    // Completing m-live at 09:30 opens slot 1 only, keeping m-next stable on slot 1
    const afterComplete0930 = evaluateOopAfterComplete(
      [{ ...liveOnCt2, status: 'completed' }, nextReady],
      2,
      sched0930
    );
    expect(afterComplete0930).toEqual({ type: 'noop' });

    // At 10:00, both courts are open
    const at1000 = buildGmt7StartsAtMs('2026-12-07', 10);
    const sched1000 = buildCourtScheduleContext(meetBase, 2, at1000)!;
    expect(getOpenCourtsForSchedule(2, new Map(), sched1000)).toEqual([1, 2]);

    // Recalculating at 09:30 keeps next matches on slot 1 before slot 2 opens at 10:00
    const midDrafts = recalculateRemainingOop({
      players,
      allMatches: [liveOnCt2, nextReady],
      courtsCount: 2,
      format: 'doubles',
      generationMode: 'round_robin',
      targetScheduledCount: 3,
      courtSchedule: sched0930,
      rng: seededRng(12),
    });
    expect(midDrafts).toHaveLength(3);
    // At 09:40 (live finishes) -> slot 1, 09:55 -> slot 1, 10:00 -> slot 2!
    expect(midDrafts.map((d) => d.court)).toEqual([1, 1, 2]);
  });

  it('respects existing scheduled matches when includeScheduledInHistory is true', () => {
    const players = makePlayers(4);
    const existingScheduled = makeMatch({
      id: 's1',
      round: 1,
      court: 1,
      order: 1,
      status: 'scheduled',
      teamAIds: ['p1', 'p2'],
      teamBIds: ['p3', 'p4'],
    });

    const appended = recalculateRemainingOop({
      players,
      allMatches: [existingScheduled],
      courtsCount: 1,
      format: 'doubles',
      generationMode: 'round_robin',
      targetScheduledCount: 1,
      includeScheduledInHistory: true,
      rng: seededRng(1),
    });

    expect(appended).toHaveLength(1);
    const prevSig = getMatchSignature(['p1', 'p2'], ['p3', 'p4']);
    const nextSig = getMatchSignature(
      appended[0].teamA.playerIds,
      appended[0].teamB.playerIds
    );
    expect(nextSig).not.toBe(prevSig);
  });
});
