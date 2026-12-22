import { describe, expect, it } from 'vitest';
import {
  SPORTS,
  SPORT_META,
  WHOLE_HOURS,
  clampGenerationCourts,
  deriveMeetScheduleFromCourtBookings,
  evaluateMatchScore,
  formatCompactTimeRange,
  formatHour,
  formatTimeRange,
  getCourtDisplayLabel,
  getDefaultPresetForSport,
  getEstimatedMatchMinutes,
  getMaxGenerationCourts,
  getPresetsForSport,
  getScoreWarning,
  getScoringPreset,
  getSelectableGenerationCourts,
} from '../sports';

describe('whole-hour time utilities', () => {
  it('places Tennis as the primary default sport first in SPORTS', () => {
    expect(SPORTS[0]).toBe('tennis');
    expect(SPORTS).toEqual(['tennis', 'table_tennis', 'padel', 'mahjong']);
  });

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

  it('rejects extra sets entered after a Best of 3 match is already clinched', () => {
    const res = evaluateMatchScore('tt_bo3_11', [
      { a: 11, b: 5 },
      { a: 11, b: 7 },
      { a: 11, b: 9 },
    ]);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/already decided/i);

    const padelRes = evaluateMatchScore('pad_bo3_6', [
      { a: 6, b: 4 },
      { a: 6, b: 3 },
      { a: 6, b: 2 },
    ]);
    expect(padelRes.valid).toBe(false);
  });

  it('evaluates Table Tennis Single Game to 11', () => {
    const res = evaluateMatchScore('tt_single_11', [{ a: 11, b: 9 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('A');
    expect(res.score?.teamATotal).toBe(11);
    expect(res.score?.teamBTotal).toBe(9);
    expect(res.score?.teamASetsWon).toBe(1);

    const deuceWin = evaluateMatchScore('tt_single_11', [{ a: 12, b: 14 }]);
    expect(deuceWin.valid).toBe(true);
    expect(deuceWin.score?.winner).toBe('B');

    expect(evaluateMatchScore('tt_single_11', [{ a: 10, b: 10 }]).valid).toBe(
      false
    );
    expect(
      evaluateMatchScore('tt_single_11', [
        { a: 11, b: 8 },
        { a: 11, b: 7 },
      ]).valid
    ).toBe(false);
  });

  it('evaluates Tennis Game to 6 (ATP/WTA)', () => {
    const res = evaluateMatchScore('ten_set_6', [{ a: 4, b: 6 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('B');
    expect(res.score?.teamATotal).toBe(4);
    expect(res.score?.teamBTotal).toBe(6);
  });

  it('evaluates Tennis Game to 4', () => {
    const res = evaluateMatchScore('ten_club_4', [{ a: 4, b: 2 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('A');
    expect(res.score?.teamATotal).toBe(4);
    expect(res.score?.teamBTotal).toBe(2);
  });

  it('evaluates Tennis Total 5 Games and rejects ties or empty scores', () => {
    const res = evaluateMatchScore('ten_total_5', [{ a: 3, b: 2 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('A');
    expect(res.score?.teamATotal).toBe(3);
    expect(res.score?.teamBTotal).toBe(2);
    expect(res.score?.teamASetsWon).toBe(1);
    expect(res.score?.teamBSetsWon).toBe(0);

    const sweep = evaluateMatchScore('ten_total_5', [{ a: 0, b: 5 }]);
    expect(sweep.valid).toBe(true);
    expect(sweep.score?.winner).toBe('B');

    expect(evaluateMatchScore('ten_total_5', [{ a: 2, b: 2 }]).valid).toBe(
      false
    );
    expect(evaluateMatchScore('ten_total_5', [{ a: 0, b: 0 }]).valid).toBe(
      false
    );
  });

  it('keeps legacy presets resolvable and scorable for backwards compatibility', () => {
    expect(getScoringPreset('ten_bo3_6')?.label).toBe('Best of 3 Sets');
    expect(getScoringPreset('tt_total_games')?.label).toBe('Total Games Won');
    expect(getScoringPreset('ten_pro_8')?.label).toBe('Pro-Set (Race to 8)');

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

  it('provides exactly 3 game-based tennis scoring presets in order (no sets or 11-point presets)', () => {
    const tennisPresets = getPresetsForSport('tennis');
    expect(tennisPresets).toHaveLength(3);
    expect(tennisPresets.map((p) => p.id)).toEqual([
      'ten_club_4',
      'ten_total_5',
      'ten_set_6',
    ]);
    expect(tennisPresets.map((p) => p.label)).toEqual([
      'Game to 4',
      'Total 5 Games',
      'Game to 6 (ATP/WTA)',
    ]);
    expect(tennisPresets.map((p) => p.defaultTarget)).toEqual([4, 5, 6]);
    expect(tennisPresets.every((p) => p.mode === 'total')).toBe(true);
    expect(tennisPresets.every((p) => p.unitLabel === 'Games')).toBe(true);
    expect(tennisPresets.every((p) => !p.allowDraw)).toBe(true);
    expect(tennisPresets[0].description).toContain('1x deuce');
    expect(tennisPresets[1].description).toContain('1x deuce');
    expect(tennisPresets[2].description).toContain('Unlimited deuce');
    expect(tennisPresets[2].description).toContain('tiebreak at 6-6');
    expect(getDefaultPresetForSport('tennis')).toBe('ten_set_6');
  });

  it('provides exactly 3 table tennis scoring presets in order', () => {
    const ttPresets = getPresetsForSport('table_tennis');
    expect(ttPresets).toHaveLength(3);
    expect(ttPresets.map((p) => p.id)).toEqual([
      'tt_single_11',
      'tt_bo3_11',
      'tt_bo5_11',
    ]);
    expect(ttPresets.map((p) => p.maxSets)).toEqual([1, 3, 5]);
    expect(ttPresets.map((p) => p.setsToWin)).toEqual([1, 2, 3]);
    expect(ttPresets.map((p) => p.defaultTarget)).toEqual([11, 11, 11]);
    expect(getDefaultPresetForSport('table_tennis')).toBe('tt_bo3_11');
  });

  it('provides exactly 3 common padel scoring presets in order', () => {
    const padelPresets = getPresetsForSport('padel');
    expect(padelPresets).toHaveLength(3);
    expect(padelPresets.map((p) => p.id)).toEqual([
      'pad_americano',
      'pad_set_6',
      'pad_bo3_6',
    ]);
    expect(getDefaultPresetForSport('padel')).toBe('pad_set_6');
  });

  it('provides Singapore, Hong Kong, and MCR scoring presets for Mahjong', () => {
    const mjPresets = getPresetsForSport('mahjong');
    expect(mjPresets).toHaveLength(3);
    expect(mjPresets.map((p) => p.id)).toEqual([
      'mj_singapore',
      'mj_hongkong',
      'mj_mcr',
    ]);
    expect(getDefaultPresetForSport('mahjong')).toBe('mj_singapore');
    expect(SPORT_META.mahjong.venueUnit).toBe('Table');
    expect(SPORT_META.mahjong.activePillClass).toContain('emerald-');
  });

  it('supports draws in Padel Americano point totals', () => {
    const res = evaluateMatchScore('pad_americano', [{ a: 12, b: 12 }]);
    expect(res.valid).toBe(true);
    expect(res.score?.winner).toBe('draw');
    expect(res.score?.teamATotal).toBe(12);
    expect(res.score?.teamBTotal).toBe(12);
  });

  it('enforces Table Tennis 11-point and win-by-2 rules', () => {
    expect(evaluateMatchScore('tt_single_11', [{ a: 11, b: 10 }]).valid).toBe(
      false
    );
    expect(evaluateMatchScore('tt_single_11', [{ a: 8, b: 4 }]).valid).toBe(
      false
    );
    expect(evaluateMatchScore('tt_single_11', [{ a: 14, b: 11 }]).valid).toBe(
      false
    );
    expect(evaluateMatchScore('tt_single_11', [{ a: 12, b: 10 }]).valid).toBe(
      true
    );
  });

  it('produces helpful soft score warnings without blocking unusual scores', () => {
    expect(
      getScoreWarning('pad_americano', [{ a: 10, b: 12 }], {
        padelTargetPoints: 24,
      })
    ).toContain('22');
    expect(
      getScoreWarning('pad_americano', [{ a: 14, b: 10 }], {
        padelTargetPoints: 24,
      })
    ).toBeNull();
    expect(getScoreWarning('ten_total_5', [{ a: 4, b: 2 }])).toContain('6');
    expect(getScoreWarning('ten_total_5', [{ a: 3, b: 2 }])).toBeNull();
    expect(getScoreWarning('ten_set_6', [{ a: 6, b: 4 }])).toBeNull();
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

  it('allows selecting 1 to 6 courts in match generation for Tennis and Padel regardless of current player count', () => {
    expect(getSelectableGenerationCourts('tennis', 1)).toBe(6);
    expect(getSelectableGenerationCourts('tennis', 3)).toBe(6);
    expect(getSelectableGenerationCourts('tennis', 8)).toBe(6);
    expect(getSelectableGenerationCourts('padel', 2)).toBe(6);
    expect(getSelectableGenerationCourts('padel', 10)).toBe(6);
    expect(getSelectableGenerationCourts('table_tennis', 3)).toBe(3);
    expect(getSelectableGenerationCourts('table_tennis', 10)).toBe(10);
  });
});

describe('court booking helpers', () => {
  it('formats compact court booking time ranges', () => {
    expect(formatCompactTimeRange(9, 3)).toBe('09:00–12:00');
    expect(formatCompactTimeRange(22, 3)).toBe('22:00–01:00');
  });

  it('maps 1-based court slots to booked court labels with collision-safe fallback', () => {
    const bookings = [{ courtLabel: 'Court 2' }, { courtLabel: 'Court 3' }];
    expect(getCourtDisplayLabel('tennis', 1, bookings)).toBe('Court 2');
    expect(getCourtDisplayLabel('tennis', 2, bookings)).toBe('Court 3');
    // Slot 3 avoids colliding with booked "Court 3"
    expect(getCourtDisplayLabel('tennis', 3, bookings)).toBe('Court 4');

    // No bookings falls back to Court 1, Court 2
    expect(getCourtDisplayLabel('tennis', 1)).toBe('Court 1');
    expect(getCourtDisplayLabel('tennis', 2, [])).toBe('Court 2');
    expect(getCourtDisplayLabel('table_tennis', 1)).toBe('Table 1');
  });

  it('derives meet schedule from court bookings using combined span or longest court', () => {
    expect(deriveMeetScheduleFromCourtBookings([])).toBeNull();

    // Sempurna Tennis Center: Court 2 09-12, Court 3 10-12 -> 09:00-12:00 (3h)
    expect(
      deriveMeetScheduleFromCourtBookings([
        { startHour: 9, durationHours: 3 },
        { startHour: 10, durationHours: 2 },
      ])
    ).toEqual({ startHour: 9, durationHours: 3 });

    // Staggered within 4h: 09-11 + 10-12 -> 09:00-12:00 (3h)
    expect(
      deriveMeetScheduleFromCourtBookings([
        { startHour: 9, durationHours: 2 },
        { startHour: 10, durationHours: 2 },
      ])
    ).toEqual({ startHour: 9, durationHours: 3 });

    // Combined span > 4h falls back to longest individual booking (clamped to 4h)
    expect(
      deriveMeetScheduleFromCourtBookings([
        { startHour: 8, durationHours: 2 },
        { startHour: 13, durationHours: 3 },
      ])
    ).toEqual({ startHour: 13, durationHours: 3 });
  });

  it('provides estimated match durations by scoring preset', () => {
    expect(getEstimatedMatchMinutes('ten_club_4')).toBe(15);
    expect(getEstimatedMatchMinutes('ten_total_5')).toBe(15);
    expect(getEstimatedMatchMinutes('ten_set_6')).toBe(25);
    expect(getEstimatedMatchMinutes('pad_americano', 16)).toBe(12);
    expect(getEstimatedMatchMinutes('pad_americano', 24)).toBe(15);
    expect(getEstimatedMatchMinutes('pad_americano', 32)).toBe(20);
  });
});
