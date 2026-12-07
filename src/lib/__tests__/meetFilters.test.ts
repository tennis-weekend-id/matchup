import { describe, expect, it } from 'vitest';
import {
  filterMeets,
  formatDateRangeSummary,
  getPresetDateRange,
  matchesDateRange,
  normalizeDateRange,
} from '../meetFilters';
import type { Meet } from '../../types';

function makeMeet(overrides: Partial<Meet>): Meet {
  return {
    id: 'm1',
    title: 'Friday Night Rally',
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
    status: 'upcoming',
    participants: [],
    participantUids: [],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('meetFilters', () => {
  it('computes today, this_week, and this_month date range presets', () => {
    // 2026-12-09 is a Wednesday
    const wednesday = new Date(2026, 11, 9, 15, 30, 0);

    expect(getPresetDateRange('today', wednesday)).toEqual({
      from: '2026-12-09',
      to: '2026-12-09',
    });

    expect(getPresetDateRange('this_week', wednesday)).toEqual({
      from: '2026-12-07',
      to: '2026-12-13',
    });

    expect(getPresetDateRange('this_month', wednesday)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('normalizes reversed from/to bounds and formats summaries', () => {
    expect(normalizeDateRange('2026-12-15', '2026-12-05')).toEqual({
      from: '2026-12-05',
      to: '2026-12-15',
    });
    expect(formatDateRangeSummary('2026-12-07', '2026-12-07')).toBe('2026-12-07');
    expect(formatDateRangeSummary('2026-12-01', '2026-12-07')).toBe(
      '2026-12-01 – 2026-12-07'
    );
    expect(formatDateRangeSummary('2026-12-01', '')).toBe('From 2026-12-01');
    expect(formatDateRangeSummary('', '2026-12-31')).toBe('Until 2026-12-31');
    expect(formatDateRangeSummary('', '')).toBe('All Dates');
  });

  it('matches meets against open-ended and bounded date ranges inclusively', () => {
    const meet = makeMeet({ date: '2026-12-10' });

    expect(matchesDateRange(meet, undefined, undefined)).toBe(true);
    expect(matchesDateRange(meet, '2026-12-10', '2026-12-10')).toBe(true);
    expect(matchesDateRange(meet, '2026-12-07', '2026-12-13')).toBe(true);
    expect(matchesDateRange(meet, '2026-12-10', undefined)).toBe(true);
    expect(matchesDateRange(meet, undefined, '2026-12-10')).toBe(true);

    expect(matchesDateRange(meet, '2026-12-11', undefined)).toBe(false);
    expect(matchesDateRange(meet, undefined, '2026-12-09')).toBe(false);
    expect(matchesDateRange(meet, '2026-12-12', '2026-12-05')).toBe(true);
  });

  it('filters meets by sport, search text (including curated venue area), and date range', () => {
    const meets = [
      makeMeet({
        id: 'm1',
        title: 'Morning Rally',
        clubName: 'FlowPadel Medan',
        sport: 'padel',
        date: '2026-12-05',
      }),
      makeMeet({
        id: 'm2',
        title: 'Sunday Matchplay',
        clubName: 'The Racket Club (TRC)',
        sport: 'tennis',
        date: '2026-12-08',
      }),
      makeMeet({
        id: 'm3',
        title: 'Ping Pong Open',
        clubName: 'Community Hall',
        sport: 'table_tennis',
        date: '2026-12-15',
      }),
    ];

    expect(
      filterMeets(meets, {
        dateFrom: '2026-12-06',
        dateTo: '2026-12-12',
      }).map((m) => m.id)
    ).toEqual(['m2']);

    // Curated venue area match ("Medan Selayang" for TRC)
    expect(
      filterMeets(meets, {
        search: 'Medan Selayang',
      }).map((m) => m.id)
    ).toEqual(['m2']);

    // Combined sport + date range
    expect(
      filterMeets(meets, {
        sport: 'padel',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-10',
      }).map((m) => m.id)
    ).toEqual(['m1']);
  });
});
