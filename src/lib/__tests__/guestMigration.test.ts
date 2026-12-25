import { describe, expect, it } from 'vitest';
import { buildGuestId } from '../guestIdentity';
import {
  buildGuestMigrationPlan,
  doesMeetReferenceGuest,
  planMatchMigration,
  planMeetMigration,
} from '../guestMigration';
import { formatGuestTransferFeedback } from '../guestMigrationService';
import { getDefaultMahjongConfig } from '../mahjong';
import type {
  MahjongEvent,
  MahjongMeetSummary,
  MahjongSeat,
  Match,
  Meet,
} from '../../types';

const BUDI_GUEST_ID = buildGuestId('Budi');
const BUDI_GUEST = { id: BUDI_GUEST_ID, displayName: 'Budi' };
const BUDI_USER = { uid: 'uid_budi', displayName: 'Budi Santoso' };

function makeMatch(
  id: string,
  teamAIds: string[],
  teamANames: string[],
  teamBIds: string[],
  teamBNames: string[]
): Match {
  return {
    id,
    meetId: 'meet-1',
    sport: 'padel',
    scoringPresetId: 'pad_americano',
    round: 1,
    court: 1,
    format: teamAIds.length === 1 ? 'singles' : 'doubles',
    generationMode: 'round_robin',
    teamA: { playerIds: teamAIds, playerNames: teamANames },
    teamB: { playerIds: teamBIds, playerNames: teamBNames },
    score: {
      sets: [{ a: 14, b: 10 }],
      teamATotal: 14,
      teamBTotal: 10,
      teamASetsWon: 1,
      teamBSetsWon: 0,
      winner: 'A',
    },
    status: 'completed',
    createdAt: 1000,
    updatedAt: 2000,
  };
}

function makeMeet(overrides?: Partial<Meet>): Meet {
  return {
    id: 'meet-1',
    title: 'Saturday Padel',
    clubName: 'Court Club',
    sport: 'padel',
    scoringPresetId: 'pad_americano',
    date: '2026-05-10',
    startHour: 10,
    durationHours: 2,
    startsAtMs: 1778382000000,
    maxPlayers: 8,
    hostId: 'uid_host',
    hostName: 'Host',
    status: 'completed',
    participants: [
      { id: 'uid_host', displayName: 'Host', isGuestWalkIn: false, joinedAt: 100 },
      {
        id: BUDI_GUEST_ID,
        displayName: 'Budi',
        isGuestWalkIn: true,
        joinedAt: 200,
        flags: ['paid'],
      },
    ],
    participantUids: ['uid_host', BUDI_GUEST_ID],
    createdAt: 100,
    updatedAt: 200,
    ...overrides,
  };
}

describe('guestMigration - racket matches', () => {
  it('rewrites guest ID and display name in singles and doubles matches while keeping other players untouched', () => {
    const doubles = makeMatch(
      'm1',
      ['uid_host', BUDI_GUEST_ID],
      ['Host', 'Budi'],
      ['uid_c', 'uid_d'],
      ['Carol', 'Dave']
    );

    const res = planMatchMigration(doubles, BUDI_GUEST, BUDI_USER);
    expect(res.status).toBe('migrate');
    if (res.status === 'migrate') {
      expect(res.teamA).toEqual({
        playerIds: ['uid_host', 'uid_budi'],
        playerNames: ['Host', 'Budi Santoso'],
      });
      expect(res.teamB).toEqual({
        playerIds: ['uid_c', 'uid_d'],
        playerNames: ['Carol', 'Dave'],
      });
    }
  });

  it('returns unchanged when the guest is not in the match', () => {
    const match = makeMatch('m2', ['uid_host'], ['Host'], ['uid_c'], ['Carol']);
    expect(planMatchMigration(match, BUDI_GUEST, BUDI_USER)).toEqual({
      status: 'unchanged',
    });
  });

  it('detects conflict and skips when both guest and target user appear in the same match', () => {
    const conflictMatch = makeMatch(
      'm3',
      [BUDI_GUEST_ID],
      ['Budi'],
      ['uid_budi'],
      ['Budi Santoso']
    );
    const res = planMatchMigration(conflictMatch, BUDI_GUEST, BUDI_USER);
    expect(res.status).toBe('conflict');
  });

  it('matches legacy random guest_* IDs by normalized name only when matchLegacyByName is true', () => {
    const legacy = makeMatch(
      'm4',
      ['guest_legacy999'],
      ['  budi '],
      ['uid_host'],
      ['Host']
    );

    expect(planMatchMigration(legacy, BUDI_GUEST, BUDI_USER)).toEqual({
      status: 'unchanged',
    });

    const adminRes = planMatchMigration(legacy, BUDI_GUEST, BUDI_USER, {
      matchLegacyByName: true,
    });
    expect(adminRes.status).toBe('migrate');
    if (adminRes.status === 'migrate') {
      expect(adminRes.teamA).toEqual({
        playerIds: ['uid_budi'],
        playerNames: ['Budi Santoso'],
      });
    }
  });
});

describe('guestMigration - meets & scheduleConfig', () => {
  it('replaces guest in participants, updates participantUids, and rewrites fixedTeamPlayerIds', () => {
    const meet = makeMeet({
      scheduleConfig: {
        courtsCount: 2,
        format: 'doubles',
        generationMode: 'fixed_partner',
        autoAdjustOop: true,
        fixedTeamPlayerIds: [
          ['uid_host', BUDI_GUEST_ID],
          ['uid_c', 'uid_d'],
        ],
      },
    });

    const res = planMeetMigration(meet, [], BUDI_GUEST, BUDI_USER, 9999);
    expect(res.status).toBe('migrate');
    if (res.status === 'migrate') {
      expect(res.deduplicatedParticipant).toBe(false);
      expect(res.patch.participantUids).toEqual(['uid_host', 'uid_budi']);
      expect(res.patch.participants).toEqual([
        { id: 'uid_host', displayName: 'Host', isGuestWalkIn: false, joinedAt: 100 },
        {
          id: 'uid_budi',
          displayName: 'Budi Santoso',
          isGuestWalkIn: false,
          joinedAt: 200,
          flags: ['paid'],
        },
      ]);
      expect(res.patch.scheduleConfig).toEqual({
        courtsCount: 2,
        format: 'doubles',
        generationMode: 'fixed_partner',
        autoAdjustOop: true,
        fixedTeamPlayerIds: [
          ['uid_host', 'uid_budi'],
          ['uid_c', 'uid_d'],
        ],
      });
    }
  });

  it('deduplicates participant when target user is already on the meet roster, merging flags and earliest joinedAt', () => {
    const meet = makeMeet({
      participants: [
        { id: 'uid_host', displayName: 'Host', isGuestWalkIn: false, joinedAt: 100 },
        {
          id: BUDI_GUEST_ID,
          displayName: 'Budi',
          isGuestWalkIn: true,
          joinedAt: 150,
          flags: ['paid', 'balls'],
        },
        {
          id: 'uid_budi',
          displayName: 'Budi Santoso',
          isGuestWalkIn: false,
          joinedAt: 300,
          flags: ['paid'],
        },
      ],
      participantUids: ['uid_host', BUDI_GUEST_ID, 'uid_budi'],
      scheduleConfig: {
        courtsCount: 1,
        format: 'doubles',
        generationMode: 'fixed_partner',
        autoAdjustOop: false,
        fixedTeamPlayerIds: [[BUDI_GUEST_ID, 'uid_budi']],
      },
    });

    const res = planMeetMigration(meet, [], BUDI_GUEST, BUDI_USER, 9999);
    expect(res.status).toBe('migrate');
    if (res.status === 'migrate') {
      expect(res.deduplicatedParticipant).toBe(true);
      expect(res.patch.participantUids).toEqual(['uid_host', 'uid_budi']);
      expect(res.patch.participants).toEqual([
        { id: 'uid_host', displayName: 'Host', isGuestWalkIn: false, joinedAt: 100 },
        {
          id: 'uid_budi',
          displayName: 'Budi Santoso',
          isGuestWalkIn: false,
          joinedAt: 150,
          flags: ['paid', 'balls'],
        },
      ]);
      // Self-pair [uid_budi, uid_budi] dropped cleanly
      expect(res.patch.scheduleConfig).toEqual({
        courtsCount: 1,
        format: 'doubles',
        generationMode: 'fixed_partner',
        autoAdjustOop: false,
      });
    }
  });
});

describe('guestMigration - Mahjong meets & events', () => {
  const mjConfig = getDefaultMahjongConfig('singapore');

  function makeMahjongMeet(
    seats: MahjongSeat[],
    overrides?: Partial<Meet>
  ): Meet {
    return makeMeet({
      id: 'mj-1',
      title: 'Friday Mahjong',
      sport: 'mahjong',
      scoringPresetId: 'mj_singapore',
      mahjongConfig: mjConfig,
      mahjongSeats: seats,
      mahjongTables: {
        'table-1': {
          tableId: 'table-1',
          label: 'Table 1',
          seats,
          summary: null,
          updatedAt: 500,
        },
      },
      participants: seats.map((s, idx) => ({
        id: s.playerId,
        displayName: s.displayName,
        isGuestWalkIn: s.isGuestWalkIn,
        joinedAt: 100 + idx,
      })),
      participantUids: seats.map((s) => s.playerId),
      ...overrides,
    });
  }

  it('migrates Mahjong seats, seat_replace events, and recomputes zero-sum summaries cleanly', () => {
    // Initial seats: Seat 0 = Alice, Seat 1 = Budi (Guest), Seat 2 = Carol, Seat 3 = Dave
    // After round 1, Budi (Guest) is replaced by Eve -> current seats have Eve in Seat 1
    const currentSeats: MahjongSeat[] = [
      { seatIndex: 0, playerId: 'uid_a', displayName: 'Alice', isGuestWalkIn: false },
      { seatIndex: 1, playerId: 'uid_e', displayName: 'Eve', isGuestWalkIn: false },
      { seatIndex: 2, playerId: 'uid_c', displayName: 'Carol', isGuestWalkIn: false },
      { seatIndex: 3, playerId: 'uid_d', displayName: 'Dave', isGuestWalkIn: false },
    ];
    const events: MahjongEvent[] = [
      {
        id: 'ev-1',
        meetId: 'mj-1',
        tableId: 'table-1',
        seq: 1,
        type: 'win',
        deltas: [-8, 24, -8, -8],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'uid_a',
        createdByName: 'Alice',
        winnerSeat: 1,
        winMethod: 'self_draw',
        effectiveScore: 3,
        primaryHandName: 'All Pong',
      },
      {
        id: 'ev-2',
        meetId: 'mj-1',
        tableId: 'table-1',
        seq: 2,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        deltas: [0, 0, 0, 0],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 2000,
        createdBy: 'uid_a',
        createdByName: 'Alice',
        replacedSeat: 1,
        outgoingPlayer: {
          playerId: BUDI_GUEST_ID,
          displayName: 'Budi',
          isGuestWalkIn: true,
        },
        incomingPlayer: {
          playerId: 'uid_e',
          displayName: 'Eve',
          isGuestWalkIn: false,
        },
        note: 'Budi → Eve',
      },
    ];

    const meet = makeMahjongMeet(currentSeats, {
      participants: [
        { id: 'uid_a', displayName: 'Alice', isGuestWalkIn: false, joinedAt: 100 },
        { id: BUDI_GUEST_ID, displayName: 'Budi', isGuestWalkIn: true, joinedAt: 101 },
        { id: 'uid_c', displayName: 'Carol', isGuestWalkIn: false, joinedAt: 102 },
        { id: 'uid_d', displayName: 'Dave', isGuestWalkIn: false, joinedAt: 103 },
        { id: 'uid_e', displayName: 'Eve', isGuestWalkIn: false, joinedAt: 104 },
      ],
      participantUids: ['uid_a', BUDI_GUEST_ID, 'uid_c', 'uid_d', 'uid_e'],
    });

    expect(doesMeetReferenceGuest(meet, BUDI_GUEST)).toBe(true);

    const res = planMeetMigration(meet, events, BUDI_GUEST, BUDI_USER, 5000);
    expect(res.status).toBe('migrate');
    if (res.status === 'migrate') {
      expect(res.hasMahjongChanges).toBe(true);
      expect(res.eventUpdates).toHaveLength(1);
      expect(res.eventUpdates[0]).toEqual({
        meetId: 'mj-1',
        eventId: 'ev-2',
        patch: {
          outgoingPlayer: {
            playerId: 'uid_budi',
            displayName: 'Budi Santoso',
            isGuestWalkIn: false,
          },
          incomingPlayer: {
            playerId: 'uid_e',
            displayName: 'Eve',
            isGuestWalkIn: false,
          },
          note: 'Budi Santoso → Eve',
        },
      });

      const summary = res.patch.mahjongSummary as MahjongMeetSummary;
      const budiRow = summary.players.find((p) => p.playerId === 'uid_budi');
      expect(budiRow).toBeDefined();
      expect(budiRow?.displayName).toBe('Budi Santoso');
      expect(budiRow?.isGuestWalkIn).toBe(false);
      expect(budiRow?.netPoints).toBe(24);
      expect(budiRow?.handsWon).toBe(1);

      const zeroSum = summary.players.reduce((acc, p) => acc + p.netPoints, 0);
      expect(zeroSum).toBe(0);
    }
  });

  it('merges shifts when guest Budi was replaced mid-table by registered Budi', () => {
    const currentSeats: MahjongSeat[] = [
      { seatIndex: 0, playerId: 'uid_a', displayName: 'Alice', isGuestWalkIn: false },
      { seatIndex: 1, playerId: 'uid_budi', displayName: 'Budi Santoso', isGuestWalkIn: false },
      { seatIndex: 2, playerId: 'uid_c', displayName: 'Carol', isGuestWalkIn: false },
      { seatIndex: 3, playerId: 'uid_d', displayName: 'Dave', isGuestWalkIn: false },
    ];
    const events: MahjongEvent[] = [
      {
        id: 'ev-1',
        meetId: 'mj-1',
        tableId: 'table-1',
        seq: 1,
        type: 'win',
        deltas: [-4, 12, -4, -4],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'uid_a',
        createdByName: 'Alice',
        winnerSeat: 1,
        winMethod: 'self_draw',
        effectiveScore: 2,
      },
      {
        id: 'ev-2',
        meetId: 'mj-1',
        tableId: 'table-1',
        seq: 2,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        deltas: [0, 0, 0, 0],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 1500,
        createdBy: 'uid_a',
        createdByName: 'Alice',
        replacedSeat: 1,
        outgoingPlayer: {
          playerId: BUDI_GUEST_ID,
          displayName: 'Budi',
          isGuestWalkIn: true,
        },
        incomingPlayer: {
          playerId: 'uid_budi',
          displayName: 'Budi Santoso',
          isGuestWalkIn: false,
        },
        note: 'Budi → Budi Santoso',
      },
      {
        id: 'ev-3',
        meetId: 'mj-1',
        tableId: 'table-1',
        seq: 3,
        type: 'win',
        deltas: [-4, 12, -4, -4],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 2000,
        createdBy: 'uid_a',
        createdByName: 'Alice',
        winnerSeat: 1,
        winMethod: 'self_draw',
        effectiveScore: 2,
      },
    ];

    const meet = makeMahjongMeet(currentSeats, {
      participants: [
        { id: 'uid_a', displayName: 'Alice', isGuestWalkIn: false, joinedAt: 100 },
        { id: BUDI_GUEST_ID, displayName: 'Budi', isGuestWalkIn: true, joinedAt: 101 },
        { id: 'uid_budi', displayName: 'Budi Santoso', isGuestWalkIn: false, joinedAt: 102 },
        { id: 'uid_c', displayName: 'Carol', isGuestWalkIn: false, joinedAt: 103 },
        { id: 'uid_d', displayName: 'Dave', isGuestWalkIn: false, joinedAt: 104 },
      ],
      participantUids: ['uid_a', BUDI_GUEST_ID, 'uid_budi', 'uid_c', 'uid_d'],
    });

    const res = planMeetMigration(meet, events, BUDI_GUEST, BUDI_USER, 6000);
    expect(res.status).toBe('migrate');
    if (res.status === 'migrate') {
      const summary = res.patch.mahjongSummary as MahjongMeetSummary;
      const budiRows = summary.players.filter((p) => p.playerId === 'uid_budi');
      expect(budiRows).toHaveLength(1);
      expect(budiRows[0].netPoints).toBe(24);
      expect(budiRows[0].handsWon).toBe(2);
      expect(budiRows[0].handsPlayed).toBe(2);
    }
  });

  it('detects simultaneous-seat conflict when guest and target user sat at the same Mahjong table at the same time', () => {
    const conflictSeats: MahjongSeat[] = [
      { seatIndex: 0, playerId: BUDI_GUEST_ID, displayName: 'Budi', isGuestWalkIn: true },
      { seatIndex: 1, playerId: 'uid_budi', displayName: 'Budi Santoso', isGuestWalkIn: false },
      { seatIndex: 2, playerId: 'uid_c', displayName: 'Carol', isGuestWalkIn: false },
      { seatIndex: 3, playerId: 'uid_d', displayName: 'Dave', isGuestWalkIn: false },
    ];
    const meet = makeMahjongMeet(conflictSeats);
    const res = planMeetMigration(meet, [], BUDI_GUEST, BUDI_USER, 6000);
    expect(res.status).toBe('conflict');
  });
});

describe('buildGuestMigrationPlan & feedback formatting', () => {
  it('aggregates counts and conflicts across matches and meets', () => {
    const m1 = makeMatch('m1', [BUDI_GUEST_ID], ['Budi'], ['uid_a'], ['Alice']);
    const mConflict = makeMatch(
      'm2',
      [BUDI_GUEST_ID],
      ['Budi'],
      ['uid_budi'],
      ['Budi Santoso']
    );
    const meet = makeMeet();

    const plan = buildGuestMigrationPlan(
      [m1, mConflict],
      [meet],
      new Map(),
      BUDI_GUEST,
      BUDI_USER,
      7000
    );

    expect(plan.summary).toEqual({
      matchesCount: 1,
      meetsCount: 1,
      mahjongMeetsCount: 0,
      mahjongEventsCount: 0,
      conflictsCount: 1,
    });

    const msgDeleted = formatGuestTransferFeedback('Budi', 'Budi Santoso', {
      matchesTransferred: 1,
      meetsTransferred: 1,
      mahjongMeetsTransferred: 0,
      mahjongEventsTransferred: 0,
      conflictsSkipped: 1,
      guestDeleted: true,
    });
    expect(msgDeleted).toContain('Transferred 1 match & 1 meet');
    expect(msgDeleted).toContain('1 conflicting record skipped');
    expect(msgDeleted).toContain('removed the guest account');

    const msgKept = formatGuestTransferFeedback('Budi', 'Budi Santoso', {
      matchesTransferred: 0,
      meetsTransferred: 0,
      mahjongMeetsTransferred: 0,
      mahjongEventsTransferred: 0,
      conflictsSkipped: 0,
      guestDeleted: false,
    });
    expect(msgKept).toContain('safely remove the guest account anytime');
  });
});
