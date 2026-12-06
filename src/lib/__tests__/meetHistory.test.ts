import { describe, expect, it } from 'vitest';
import {
  computeUserMeetRecord,
  hasUserJoinedMeet,
  isMeetPast,
} from '../meetHistory';
import type { Match } from '../../types';

describe('meetHistory utilities', () => {
  it('identifies past meets by completed status or elapsed end time', () => {
    const now = new Date(2026, 11, 6, 20, 0, 0).getTime();

    expect(
      isMeetPast(
        {
          status: 'completed',
          startsAtMs: now + 3_600_000,
          durationHours: 2,
        },
        now
      )
    ).toBe(true);

    // Started 3h ago, duration 2h -> ended 1h ago
    expect(
      isMeetPast(
        {
          status: 'upcoming',
          startsAtMs: now - 3 * 3_600_000,
          durationHours: 2,
        },
        now
      )
    ).toBe(true);

    // Started 1h ago, duration 2h -> still ongoing
    expect(
      isMeetPast(
        {
          status: 'live',
          startsAtMs: now - 1 * 3_600_000,
          durationHours: 2,
        },
        now
      )
    ).toBe(false);
  });

  it('detects joined meets by direct UID or linked guest ID', () => {
    const meet = {
      participants: [
        { id: 'guest_andi_1234', displayName: 'Andi', isGuestWalkIn: true, joinedAt: 1 },
      ],
      participantUids: ['guest_andi_1234'],
    };

    expect(hasUserJoinedMeet(meet, 'uid-andi')).toBe(false);
    expect(
      hasUserJoinedMeet(meet, 'uid-andi', new Set(['guest_andi_1234']))
    ).toBe(true);
  });

  it('computes a user personal W/L/D record for a meet including linked guests', () => {
    const matches: Match[] = [
      {
        id: 'm1',
        meetId: 'meet-1',
        sport: 'padel',
        scoringPresetId: 'pad_set_6',
        round: 1,
        court: 1,
        format: 'doubles',
        generationMode: 'round_robin',
        teamA: { playerIds: ['u1', 'u2'], playerNames: ['Steven', 'Budi'] },
        teamB: { playerIds: ['u3', 'u4'], playerNames: ['C', 'D'] },
        score: {
          sets: [{ a: 6, b: 3 }],
          teamATotal: 6,
          teamBTotal: 3,
          teamASetsWon: 1,
          teamBSetsWon: 0,
          winner: 'A',
        },
        status: 'completed',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'm2',
        meetId: 'meet-1',
        sport: 'padel',
        scoringPresetId: 'pad_set_6',
        round: 2,
        court: 1,
        format: 'doubles',
        generationMode: 'round_robin',
        teamA: { playerIds: ['u3', 'u4'], playerNames: ['C', 'D'] },
        teamB: { playerIds: ['guest_steven_abc', 'u2'], playerNames: ['Steven', 'Budi'] },
        score: {
          sets: [{ a: 6, b: 4 }],
          teamATotal: 6,
          teamBTotal: 4,
          teamASetsWon: 1,
          teamBSetsWon: 0,
          winner: 'A',
        },
        status: 'completed',
        createdAt: 2,
        updatedAt: 2,
      },
    ];

    const guestLinks = new Map([
      ['guest_steven_abc', { userId: 'u1', displayName: 'Steven' }],
    ]);

    expect(computeUserMeetRecord(matches, 'meet-1', 'u1', guestLinks)).toEqual({
      mp: 2,
      wins: 1,
      losses: 1,
      draws: 0,
    });
  });
});
