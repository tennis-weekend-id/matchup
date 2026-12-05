import { describe, expect, it } from 'vitest';
import {
  WHOLE_HOURS,
  evaluateMatchScore,
  formatHour,
  formatTimeRange,
} from '../sports';

describe('whole-hour time utilities', () => {
  it('provides strictly 24 whole hours from 00:00 to 23:00', () => {
    expect(WHOLE_HOURS).toHaveLength(24);
    expect(WHOLE_HOURS[0]).toEqual({ value: 0, label: '00:00' });
    expect(WHOLE_HOURS[23]).toEqual({ value: 23, label: '23:00' });
    for (const h of WHOLE_HOURS) {
      expect(h.label.endsWith(':00')).toBe(true);
    }
  });

  it('formats hours and durations cleanly', () => {
    expect(formatHour(8)).toBe('08:00');
    expect(formatTimeRange(19, 2)).toBe('19:00 – 21:00 (2h)');
    expect(formatTimeRange(23, 2)).toBe('23:00 – 01:00 (2h)');
  });
});

describe('evaluateMatchScore', () => {
  it('evaluates Table Tennis Best of 3 sets', () => {
    const res = evaluateMatchScore('tt_bo3_11', [
      { a: 11, b: 8 },
      { a: 9, b: 11 },
      { a: 11, b: 6 },
    ]);
    expect(res.valid).toBe(true);
    expect(res.score).toEqual({
      sets: [
        { a: 11, b: 8 },
        { a: 9, b: 11 },
        { a: 11, b: 6 },
      ],
      teamATotal: 31,
      teamBTotal: 25,
      teamASetsWon: 2,
      teamBSetsWon: 1,
      winner: 'A',
    });
  });

  it('rejects incomplete Best of 3 sets where neither side has 2 wins', () => {
    const res = evaluateMatchScore('tt_bo3_11', [
      { a: 11, b: 7 },
      { a: 8, b: 11 },
    ]);
    expect(res.valid).toBe(false);
  });

  it('evaluates Tennis 1-Set race to 6', () => {
    const res = evaluateMatchScore('ten_set_6', [{ a: 4, b: 6 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('B');
    expect(res.score?.teamATotal).toBe(4);
    expect(res.score?.teamBTotal).toBe(6);
  });

  it('supports draws in Padel Americano point totals', () => {
    const res = evaluateMatchScore('pad_americano', [{ a: 12, b: 12 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('draw');
    expect(res.score?.teamATotal).toBe(12);
    expect(res.score?.teamBTotal).toBe(12);
  });
});
