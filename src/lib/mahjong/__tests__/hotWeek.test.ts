import { describe, expect, it } from 'vitest';
import { buildInitialPracticeState } from '../../../hooks/useLocalVirtualMahjongRoom';
import {
  getDefaultMahjongConfig,
  getHotWeekRangeForMonth,
  getHotWeekStatus,
  getScheduledMahjongConfig,
  getUncappedMaxCap,
} from '../index';

describe('Hot Week scheduling (last full week Monday through month end)', () => {
  it('computes exact start Monday through month-end range across diverse month-end weekdays', () => {
    // May 2026 ends Sunday May 31 -> Mon May 25 – Sun May 31
    expect(getHotWeekRangeForMonth(2026, 5)).toMatchObject({
      startDay: 25,
      endDay: 31,
      startDate: '2026-05-25',
      endDate: '2026-05-31',
      rangeLabel: 'Mon May 25 – Sun May 31',
    });

    // March 2026 ends Tuesday Mar 31 -> last Sunday is Mar 29 -> Mon Mar 23 – Tue Mar 31
    expect(getHotWeekRangeForMonth(2026, 3)).toMatchObject({
      startDay: 23,
      endDay: 31,
      startDate: '2026-03-23',
      endDate: '2026-03-31',
      rangeLabel: 'Mon Mar 23 – Tue Mar 31',
    });

    // Dec 2026 ends Thursday Dec 31 -> last Sunday is Dec 27 -> Mon Dec 21 – Thu Dec 31
    expect(getHotWeekRangeForMonth(2026, 12)).toMatchObject({
      startDay: 21,
      endDay: 31,
      startDate: '2026-12-21',
      endDate: '2026-12-31',
      rangeLabel: 'Mon Dec 21 – Thu Dec 31',
    });

    // Oct 2026 ends Saturday Oct 31 -> last Sunday is Oct 25 -> Mon Oct 19 – Sat Oct 31
    expect(getHotWeekRangeForMonth(2026, 10)).toMatchObject({
      startDay: 19,
      endDay: 31,
      startDate: '2026-10-19',
      endDate: '2026-10-31',
      rangeLabel: 'Mon Oct 19 – Sat Oct 31',
    });

    // Feb 2026 (non-leap, ends Sat Feb 28) -> Mon Feb 16 – Sat Feb 28
    expect(getHotWeekRangeForMonth(2026, 2)).toMatchObject({
      startDay: 16,
      endDay: 28,
      startDate: '2026-02-16',
      endDate: '2026-02-28',
      rangeLabel: 'Mon Feb 16 – Sat Feb 28',
    });

    // Feb 2028 (leap year, ends Tue Feb 29) -> last Sunday is Feb 27 -> Mon Feb 21 – Tue Feb 29
    expect(getHotWeekRangeForMonth(2028, 2)).toMatchObject({
      startDay: 21,
      endDay: 29,
      startDate: '2028-02-21',
      endDate: '2028-02-29',
      rangeLabel: 'Mon Feb 21 – Tue Feb 29',
    });
  });

  it('correctly classifies boundary dates before, during, and after Hot Week', () => {
    // March 2026 Hot Week: Mon Mar 23 – Tue Mar 31
    expect(getHotWeekStatus('2026-03-22').isHotWeek).toBe(false);
    expect(getHotWeekStatus('2026-03-23').isHotWeek).toBe(true);
    expect(getHotWeekStatus('2026-03-27').isHotWeek).toBe(true);
    expect(getHotWeekStatus('2026-03-29').isHotWeek).toBe(true);
    expect(getHotWeekStatus('2026-03-30').isHotWeek).toBe(true);
    expect(getHotWeekStatus('2026-03-31').isHotWeek).toBe(true);
    expect(getHotWeekStatus('2026-04-01').isHotWeek).toBe(false);
  });

  it('defaults SG to Min 2 Tai / Cap 5 normally and auto-uncaps to 13 Tai during Hot Week', () => {
    const sgDefault = getDefaultMahjongConfig('singapore');
    expect(sgDefault.minScore).toBe(2);
    expect(sgDefault.maxCap).toBe(5);

    const normalWeek = getScheduledMahjongConfig('singapore', '2026-12-15');
    expect(normalWeek.hotWeek.isHotWeek).toBe(false);
    expect(normalWeek.config.minScore).toBe(2);
    expect(normalWeek.config.maxCap).toBe(5);

    const hotWeek = getScheduledMahjongConfig('singapore', '2026-12-25');
    expect(hotWeek.hotWeek.isHotWeek).toBe(true);
    expect(hotWeek.config.minScore).toBe(2);
    expect(hotWeek.config.maxCap).toBe(getUncappedMaxCap('singapore'));
    expect(hotWeek.config.maxCap).toBe(13);

    // HK auto-uncaps from 8 -> 13 during Hot Week
    const hkHot = getScheduledMahjongConfig('hongkong', '2026-12-25');
    expect(hkHot.config.maxCap).toBe(13);

    // MCR stays uncapped (0)
    const mcrHot = getScheduledMahjongConfig('mcr', '2026-12-25');
    expect(mcrHot.config.maxCap).toBe(0);
  });

  it('applies Hot Week auto-uncap to Deal Instant and Custom Rules practice tables vs bots', () => {
    // 2026-12-27 12:00 GMT+7 (inside Dec 21–31 Hot Week)
    const hotWeekMs = Date.parse('2026-12-27T05:00:00.000Z');
    // 2026-12-10 12:00 GMT+7 (normal week)
    const normalWeekMs = Date.parse('2026-12-10T05:00:00.000Z');

    const sgInstantHot = buildInitialPracticeState({
      uid: 'u1',
      displayName: 'Steven',
      variant: 'singapore',
      autoDeal: true,
      now: hotWeekMs,
    });
    expect(sgInstantHot.status).toBe('playing');
    expect(sgInstantHot.config.maxCap).toBe(13);

    const hkCustomHot = buildInitialPracticeState({
      uid: 'u1',
      displayName: 'Steven',
      variant: 'hongkong',
      autoDeal: false,
      now: hotWeekMs,
    });
    expect(hkCustomHot.status).toBe('lobby');
    expect(hkCustomHot.config.maxCap).toBe(13);

    const mcrInstantHot = buildInitialPracticeState({
      uid: 'u1',
      displayName: 'Steven',
      variant: 'mcr',
      autoDeal: true,
      now: hotWeekMs,
    });
    expect(mcrInstantHot.config.maxCap).toBe(0);

    const sgInstantNormal = buildInitialPracticeState({
      uid: 'u1',
      displayName: 'Steven',
      variant: 'singapore',
      autoDeal: true,
      now: normalWeekMs,
    });
    expect(sgInstantNormal.config.maxCap).toBe(5);

    const hkInstantNormal = buildInitialPracticeState({
      uid: 'u1',
      displayName: 'Steven',
      variant: 'hongkong',
      autoDeal: true,
      now: normalWeekMs,
    });
    expect(hkInstantNormal.config.maxCap).toBe(8);
  });
});
