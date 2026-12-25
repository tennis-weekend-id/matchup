import { formatIsoDateInGmt7 } from '../meetStatus';
import { getDefaultMahjongConfig } from './catalog';
import type { MahjongConfig, MahjongVariant } from '../../types';

export interface HotWeekRange {
  year: number;
  month: number; // 1..12
  startDay: number;
  endDay: number;
  startDate: string; // YYYY-MM-DD (Monday)
  endDate: string; // YYYY-MM-DD (Sunday)
  rangeLabel: string; // e.g. "Mon Dec 21 – Sun Dec 27"
}

export interface HotWeekStatus {
  isHotWeek: boolean;
  date: string; // YYYY-MM-DD evaluated in GMT+7
  startDate: string;
  endDate: string;
  rangeLabel: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIso(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Computes the Hot Week range for a given calendar year & month (1..12).
 *
 * Rule: Last full Monday–Sunday week of the month.
 * - `lastSunday = daysInMonth - dayOfWeek(lastDayOfMonth)` (where Sun=0..Sat=6)
 * - `startMonday = lastSunday - 6`
 *
 * Always produces exactly 7 days starting on Monday and ending on Sunday,
 * never splitting a Friday–Sunday weekend.
 */
export function getHotWeekRangeForMonth(
  year: number,
  month: number
): HotWeekRange {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDayDow = new Date(Date.UTC(year, month - 1, daysInMonth)).getUTCDay();
  const endDay = daysInMonth - lastDayDow;
  const startDay = endDay - 6;
  const monthLabel = SHORT_MONTHS[month - 1] ?? String(month);

  return {
    year,
    month,
    startDay,
    endDay,
    startDate: formatIso(year, month, startDay),
    endDate: formatIso(year, month, endDay),
    rangeLabel: `Mon ${monthLabel} ${startDay} – Sun ${monthLabel} ${endDay}`,
  };
}

/**
 * Evaluates whether the given ISO date (`YYYY-MM-DD`) or epoch ms (interpreted in GMT+7)
 * falls within that month's Hot Week.
 */
export function getHotWeekStatus(dateOrMs?: string | number): HotWeekStatus {
  const isoDate =
    typeof dateOrMs === 'string' && ISO_DATE_RE.test(dateOrMs)
      ? dateOrMs
      : formatIsoDateInGmt7(typeof dateOrMs === 'number' ? dateOrMs : Date.now());

  const [year, month, day] = isoDate.split('-').map(Number);
  const range = getHotWeekRangeForMonth(year, month);
  const isHotWeek = day >= range.startDay && day <= range.endDay;

  return {
    isHotWeek,
    date: isoDate,
    startDate: range.startDate,
    endDate: range.endDate,
    rangeLabel: range.rangeLabel,
  };
}

/**
 * Returns the uncapped `maxCap` value for the given Mahjong variant.
 * - MCR uses `0` (No Cap)
 * - Singapore & Hong Kong use `13` (13 Tai / 13 Fan — No Cap)
 */
export function getUncappedMaxCap(variant: MahjongVariant): number {
  return variant === 'mcr' ? 0 : 13;
}

/**
 * Returns the default Mahjong config for `variant` on `dateOrMs` (GMT+7),
 * automatically uncapping `maxCap` during Hot Week.
 */
export function getScheduledMahjongConfig(
  variant: MahjongVariant = 'singapore',
  dateOrMs?: string | number
): { config: MahjongConfig; hotWeek: HotWeekStatus } {
  const hotWeek = getHotWeekStatus(dateOrMs);
  const base = getDefaultMahjongConfig(variant);
  const config: MahjongConfig = hotWeek.isHotWeek
    ? { ...base, maxCap: getUncappedMaxCap(variant) }
    : base;
  return { config, hotWeek };
}
