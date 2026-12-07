import { describe, expect, it } from 'vitest';
import {
  buildGmt7StartsAtMs,
  formatIsoDateInGmt7,
  getEffectiveMeetStatus,
  getMeetEndsAtMs,
  getMeetStartsAtMs,
  getNextStatusTransitionDelayMs,
  sortActiveMeets,
} from '../meetStatus';
import type { Meet } from '../../types';

function makeMeet(overrides: Partial<Meet> = {}): Meet {
  return {
    id: 'm1',
    title: 'Evening Session',
    clubName: 'FlowPadel Medan',
    sport: 'padel',
    scoringPresetId: 'pad_set_6',
    date: '2026-12-07',
    startHour: 19,
    durationHours: 2,
    startsAtMs: Date.parse('2026-12-07T19:00:00+07:00'),
    maxPlayers: 8,
    hostId: 'u1',
    hostName: 'Alex',
    status: 'upcoming',
    participants: [],
    participantUids: [],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('meetStatus GMT+7 utilities', () => {
  it('computes exact UTC epoch ms for GMT+7 dates and hours', () => {
    expect(buildGmt7StartsAtMs('2026-12-07', 19)).toBe(
      Date.parse('2026-12-07T12:00:00.000Z')
    );
    // 02:00 GMT+7 on Dec 7 is 19:00 UTC on Dec 6
    expect(buildGmt7StartsAtMs('2026-12-07', 2)).toBe(
      Date.parse('2026-12-06T19:00:00.000Z')
    );
  });

  it('formats ISO date in GMT+7 across UTC midnight boundaries', () => {
    // 2026-12-07T17:30:00Z is 2026-12-08T00:30:00+07:00
    expect(
      formatIsoDateInGmt7(Date.parse('2026-12-07T17:30:00.000Z'))
    ).toBe('2026-12-08');
    // 2026-12-07T16:59:59Z is 2026-12-07T23:59:59+07:00
    expect(
      formatIsoDateInGmt7(Date.parse('2026-12-07T16:59:59.000Z'))
    ).toBe('2026-12-07');
  });

  it('derives startsAtMs and endsAtMs from date and startHour in GMT+7 even if stored startsAtMs drifted', () => {
    const meet = makeMeet({
      date: '2026-12-07',
      startHour: 19,
      durationHours: 2,
      startsAtMs: 123456, // stale/wrong timezone value
    });
    expect(getMeetStartsAtMs(meet)).toBe(Date.parse('2026-12-07T19:00:00+07:00'));
    expect(getMeetEndsAtMs(meet)).toBe(Date.parse('2026-12-07T21:00:00+07:00'));
  });

  it('transitions upcoming meets to live at exact GMT+7 start time while preserving manual live/completed', () => {
    const startMs = Date.parse('2026-12-07T19:00:00+07:00');
    const upcomingMeet = makeMeet({ status: 'upcoming' });

    expect(getEffectiveMeetStatus(upcomingMeet, startMs - 1)).toBe('upcoming');
    expect(getEffectiveMeetStatus(upcomingMeet, startMs)).toBe('live');
    expect(getEffectiveMeetStatus(upcomingMeet, startMs + 3_600_000)).toBe('live');

    // Host started early
    const manualLive = makeMeet({ status: 'live' });
    expect(getEffectiveMeetStatus(manualLive, startMs - 3_600_000)).toBe('live');

    // Completed always stays completed
    const completed = makeMeet({ status: 'completed' });
    expect(getEffectiveMeetStatus(completed, startMs - 3_600_000)).toBe('completed');
    expect(getEffectiveMeetStatus(completed, startMs + 3_600_000)).toBe('completed');
  });

  it('sorts active meets with live meets first, then upcoming soonest-first', () => {
    const nowMs = Date.parse('2026-12-07T19:05:00+07:00');
    const laterUpcoming = makeMeet({
      id: 'later',
      date: '2026-12-09',
      startHour: 19,
      status: 'upcoming',
    });
    const soonUpcoming = makeMeet({
      id: 'soon',
      date: '2026-12-07',
      startHour: 20,
      status: 'upcoming',
    });
    const autoLive = makeMeet({
      id: 'live-auto',
      date: '2026-12-07',
      startHour: 19,
      status: 'upcoming',
    });
    const earlyManualLive = makeMeet({
      id: 'live-manual',
      date: '2026-12-07',
      startHour: 21,
      status: 'live',
    });

    const sorted = sortActiveMeets(
      [laterUpcoming, soonUpcoming, earlyManualLive, autoLive],
      nowMs
    );

    expect(sorted.map((m) => m.id)).toEqual([
      'live-auto',
      'live-manual',
      'soon',
      'later',
    ]);
  });

  it('computes bounded transition delay until the next upcoming start or minute tick', () => {
    const nowMs = Date.parse('2026-12-07T18:59:45.000+07:00');
    const meet = makeMeet({
      date: '2026-12-07',
      startHour: 19,
      status: 'upcoming',
    });

    expect(getNextStatusTransitionDelayMs([meet], nowMs)).toBe(15_000);
    expect(getNextStatusTransitionDelayMs([], nowMs)).toBe(15_000);
  });
});
