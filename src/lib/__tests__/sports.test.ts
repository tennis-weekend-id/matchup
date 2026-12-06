import { describe, expect, it } from 'vitest';
import {
  SPORT_META,
  WHOLE_HOURS,
  clampGenerationCourts,
  evaluateMatchScore,
  formatHour,
  formatTimeRange,
  getDefaultPresetForSport,
  getMaxGenerationCourts,
  getPresetsForSport,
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

  it('evaluates Tennis 1 Set to 6', () => {
    const res = evaluateMatchScore('ten_set_6', [{ a: 4, b: 6 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('B');
    expect(res.score?.teamATotal).toBe(4);
    expect(res.score?.teamBTotal).toBe(6);
  });

  it('evaluates Tennis 1 Set to 4', () => {
    const res = evaluateMatchScore('ten_club_4', [{ a: 4, b: 2 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('A');
    expect(res.score?.teamATotal).toBe(4);
    expect(res.score?.teamBTotal).toBe(2);
  });

  it('evaluates Tennis Best of 3 Sets', () => {
    const res = evaluateMatchScore('ten_bo3_6', [
      { a: 6, b: 4 },
      { a: 3, b: 6 },
      { a: 7, b: 6 },
    ]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('A');
    expect(res.score?.teamASetsWon).toBe(2);
    expect(res.score?.teamBSetsWon).toBe(1);
  });

  it('provides exactly 3 tennis scoring presets in order', () => {
    const tennisPresets = getPresetsForSport('tennis');
    expect(tennisPresets).toHaveLength(3);
    expect(tennisPresets.map((p) => p.id)).toEqual([
      'ten_set_6',
      'ten_club_4',
      'ten_bo3_6',
    ]);
    expect(tennisPresets.map((p) => p.label)).toEqual([
      '1 Set to 6',
      '1 Set to 4',
      'Best of 3 Sets',
    ]);
    expect(tennisPresets.map((p) => p.defaultTarget)).toEqual([6, 4, 6]);
    expect(tennisPresets.map((p) => p.maxSets)).toEqual([1, 1, 3]);
    expect(tennisPresets[1].description).toContain('1x deuce');
    expect(tennisPresets[1].description).toContain('Golden Point');
    expect(getDefaultPresetForSport('tennis')).toBe('ten_set_6');
  });

  it('supports draws in Padel Americano point totals', () => {
    const res = evaluateMatchScore('pad_americano', [{ a: 12, b: 12 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('draw');
    expect(res.score?.teamATotal).toBe(12);
    expect(res.score?.teamBTotal).toBe(12);
  });
});

describe('SPORT_META Pro Tournament Trio color scheme', () => {
  it('uses Indigo for Table Tennis with no red or rose classes', () => {
    const tt = SPORT_META.table_tennis;
    const allClasses = [
      tt.badgeClass,
      tt.activePillClass,
      tt.dotClass,
      tt.borderAccentClass,
      tt.softSurfaceClass,
      tt.softBadgeClass,
    ].join(' ');
    expect(allClasses).toContain('indigo-');
    expect(allClasses).not.toMatch(/rose-|red-/);
  });

  it('uses Orange for Tennis and Cyan for Padel', () => {
    expect(SPORT_META.tennis.activePillClass).toContain('orange-');
    expect(SPORT_META.tennis.badgeClass).toContain('orange-');
    expect(SPORT_META.padel.activePillClass).toContain('cyan-');
    expect(SPORT_META.padel.badgeClass).toContain('cyan-');
    expect(SPORT_META.padel.softBadgeClass).toContain('cyan-');
  });

  it('caps max match generation courts at 6 for Tennis and Padel while leaving Table Tennis uncapped', () => {
    expect(getMaxGenerationCourts('tennis')).toBe(6);
    expect(getMaxGenerationCourts('padel')).toBe(6);
    expect(getMaxGenerationCourts('table_tennis')).toBeUndefined();

    expect(clampGenerationCourts('tennis', 8, 8)).toBe(6);
    expect(clampGenerationCourts('padel', 12, 16)).toBe(6);
    expect(clampGenerationCourts('tennis', 4, 8)).toBe(4);
    expect(clampGenerationCourts('padel', 5, 3)).toBe(3);
    expect(clampGenerationCourts('table_tennis', 10, 12)).toBe(10);
  });
});
