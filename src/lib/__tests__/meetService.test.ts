import { describe, expect, it } from 'vitest';
import {
  buildInitialParticipants,
  validateMeetFields,
} from '../meetService';

describe('validateMeetFields', () => {
  it('accepts valid meet fields and computes startsAtMs in GMT+7', () => {
    const validated = validateMeetFields({
      title: '  Sunday Rally  ',
      clubName: '  FlowPadel Medan  ',
      date: '2026-12-06',
      startHour: 19,
      durationHours: 2,
      maxPlayers: 8,
    });
    expect(validated.title).toBe('Sunday Rally');
    expect(validated.clubName).toBe('FlowPadel Medan');
    expect(validated.startHour).toBe(19);
    expect(validated.durationHours).toBe(2);
    expect(validated.maxPlayers).toBe(8);
    expect(validated.startsAtMs).toBe(Date.parse('2026-12-06T19:00:00+07:00'));
    expect(validated.courtBookings).toEqual([]);
  });

  it('sanitizes and validates optional courtBookings', () => {
    const validated = validateMeetFields({
      title: 'Morning Tennis',
      clubName: 'Sempurna Tennis Center',
      date: '2026-12-07',
      startHour: 9,
      durationHours: 3,
      maxPlayers: 8,
      courtBookings: [
        { id: 'c1', courtLabel: '  Court 2  ', startHour: 9, durationHours: 3 },
        { id: '', courtLabel: 'Court 3', startHour: 10, durationHours: 2 },
      ],
    });
    expect(validated.courtBookings).toEqual([
      { id: 'c1', courtLabel: 'Court 2', startHour: 9, durationHours: 3 },
      { id: 'cb-2', courtLabel: 'Court 3', startHour: 10, durationHours: 2 },
    ]);

    expect(() =>
      validateMeetFields({
        title: 'Morning Tennis',
        clubName: 'Sempurna Tennis Center',
        date: '2026-12-07',
        startHour: 9,
        durationHours: 3,
        maxPlayers: 8,
        courtBookings: [
          { id: 'c1', courtLabel: '   ', startHour: 9, durationHours: 3 },
        ],
      })
    ).toThrow(/court name or number/i);
  });

  it('rejects missing title, venue, invalid hour, or out-of-range maxPlayers', () => {
    expect(() =>
      validateMeetFields({
        title: '   ',
        clubName: 'Venue',
        date: '2026-12-06',
        startHour: 18,
        durationHours: 2,
        maxPlayers: 8,
      })
    ).toThrow(/title/i);

    expect(() =>
      validateMeetFields({
        title: 'Meet',
        clubName: '',
        date: '2026-12-06',
        startHour: 18,
        durationHours: 2,
        maxPlayers: 8,
      })
    ).toThrow(/venue/i);

    expect(() =>
      validateMeetFields({
        title: 'Meet',
        clubName: 'Venue',
        date: '2026-12-06',
        startHour: 24,
        durationHours: 2,
        maxPlayers: 8,
      })
    ).toThrow(/whole hour/i);

    expect(() =>
      validateMeetFields({
        title: 'Meet',
        clubName: 'Venue',
        date: '2026-12-06',
        startHour: 18,
        durationHours: 2,
        maxPlayers: 1,
      })
    ).toThrow(/between 2 and 32/i);
  });
});

describe('buildInitialParticipants', () => {
  it('combines autoJoinHost and pre-added registered players without duplicates', () => {
    const result = buildInitialParticipants(
      { uid: 'host-1', displayName: 'Steven' },
      true,
      [
        { id: 'host-1', displayName: 'Steven', isGuestWalkIn: false },
        { id: 'user-2', displayName: '  Andi  ', isGuestWalkIn: false },
        { id: 'user-3', displayName: 'Budi', isGuestWalkIn: false },
        { id: 'user-2', displayName: 'Andi Dup', isGuestWalkIn: false },
      ],
      1000
    );

    expect(result).toEqual([
      { id: 'host-1', displayName: 'Steven', isGuestWalkIn: false, joinedAt: 1000 },
      { id: 'user-2', displayName: 'Andi', isGuestWalkIn: false, joinedAt: 1001 },
      { id: 'user-3', displayName: 'Budi', isGuestWalkIn: false, joinedAt: 1002 },
    ]);
  });

  it('supports pre-adding registered players even when autoJoinHost is false', () => {
    const result = buildInitialParticipants(
      { uid: 'host-1', displayName: 'Steven' },
      false,
      [{ id: 'user-2', displayName: 'Andi', isGuestWalkIn: false }],
      2000
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('user-2');
  });
});
