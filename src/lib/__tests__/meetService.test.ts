import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockDoc, mockRunTransaction } = vi.hoisted(() => ({
  mockDoc: vi.fn((_db: unknown, _col: string, id: string) => ({ id })),
  mockRunTransaction: vi.fn(),
}));

vi.mock('../firebase', () => ({
  db: { __mock: true },
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: mockDoc,
    runTransaction: mockRunTransaction,
  };
});

import {
  buildInitialParticipants,
  detectWaitlistPromotion,
  promoteMeetToLiveIfUpcoming,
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

describe('promoteMeetToLiveIfUpcoming', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('promotes an upcoming meet to live inside a transaction', async () => {
    const txUpdate = vi.fn();
    mockRunTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<boolean>) =>
        fn({
          get: async () => ({
            exists: () => true,
            data: () => ({ status: 'upcoming' }),
          }),
          update: txUpdate,
        })
    );

    const promoted = await promoteMeetToLiveIfUpcoming('meet-1');
    expect(promoted).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledWith(
      { id: 'meet-1' },
      expect.objectContaining({ status: 'live' })
    );
  });

  it('never overwrites a completed or already-live meet', async () => {
    for (const status of ['completed', 'live'] as const) {
      const txUpdate = vi.fn();
      mockRunTransaction.mockImplementation(
        async (_db: unknown, fn: (tx: unknown) => Promise<boolean>) =>
          fn({
            get: async () => ({
              exists: () => true,
              data: () => ({ status }),
            }),
            update: txUpdate,
          })
      );

      const promoted = await promoteMeetToLiveIfUpcoming('meet-2');
      expect(promoted).toBe(false);
      expect(txUpdate).not.toHaveBeenCalled();
    }
  });
});

describe('detectWaitlistPromotion', () => {
  const roster = [
    { id: 'u1', displayName: 'A', isGuestWalkIn: false, joinedAt: 10 },
    { id: 'u2', displayName: 'B', isGuestWalkIn: false, joinedAt: 20 },
    { id: 'u3', displayName: 'C', isGuestWalkIn: false, joinedAt: 30 },
    { id: 'u4', displayName: 'D', isGuestWalkIn: false, joinedAt: 40 },
  ];

  it('returns the first waitlisted player when a joined player leaves', () => {
    const promoted = detectWaitlistPromotion(roster, 2, 'u1');
    expect(promoted?.id).toBe('u3');
  });

  it('returns null when a waitlisted player leaves', () => {
    expect(detectWaitlistPromotion(roster, 2, 'u3')).toBeNull();
  });

  it('returns null when there is no waitlist', () => {
    expect(detectWaitlistPromotion(roster.slice(0, 2), 2, 'u1')).toBeNull();
  });
});
