import { hasUserJoinedMeet } from './meetHistory';
import { formatIsoDateInGmt7 } from './meetStatus';
import { findVenueByName } from './venues';
import type { Meet, Sport } from '../types';

export type DateRangePreset =
  | 'all'
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'custom';

export interface DateRangeFilter {
  from: string;
  to: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMeetIsoDate(
  meet: Pick<Meet, 'date' | 'startsAtMs'>
): string {
  if (ISO_DATE_RE.test(meet.date)) {
    return meet.date;
  }
  return formatIsoDateInGmt7(meet.startsAtMs);
}

export function getPresetDateRange(
  preset: Exclude<DateRangePreset, 'all' | 'custom'>,
  now?: Date
): DateRangeFilter {
  let base: Date;
  if (now) {
    base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else {
    const [y, m, d] = formatIsoDateInGmt7().split('-').map(Number);
    base = new Date(y, m - 1, d);
  }

  if (preset === 'today') {
    const iso = formatLocalIsoDate(base);
    return { from: iso, to: iso };
  }

  if (preset === 'this_week') {
    // Monday (0) through Sunday (6)
    const dayOffset = (base.getDay() + 6) % 7;
    const start = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() - dayOffset
    );
    const end = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + 6
    );
    return {
      from: formatLocalIsoDate(start),
      to: formatLocalIsoDate(end),
    };
  }

  // this_month
  const monthStart = new Date(base.getFullYear(), base.getMonth(), 1);
  const monthEnd = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  return {
    from: formatLocalIsoDate(monthStart),
    to: formatLocalIsoDate(monthEnd),
  };
}

export function normalizeDateRange(
  from?: string,
  to?: string
): { from?: string; to?: string } {
  const cleanFrom = from && ISO_DATE_RE.test(from.trim()) ? from.trim() : undefined;
  const cleanTo = to && ISO_DATE_RE.test(to.trim()) ? to.trim() : undefined;

  if (cleanFrom && cleanTo && cleanFrom > cleanTo) {
    return { from: cleanTo, to: cleanFrom };
  }
  return { from: cleanFrom, to: cleanTo };
}

export function matchesDateRange(
  meet: Pick<Meet, 'date' | 'startsAtMs'>,
  dateFrom?: string,
  dateTo?: string
): boolean {
  const { from, to } = normalizeDateRange(dateFrom, dateTo);
  if (!from && !to) return true;

  const meetDate = getMeetIsoDate(meet);
  if (from && meetDate < from) return false;
  if (to && meetDate > to) return false;
  return true;
}

export interface MeetFilterOptions {
  sport?: Sport | 'all';
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  joinedOnly?: boolean;
  currentUserId?: string;
  linkedGuestIds?: ReadonlySet<string>;
}

export function filterMeets(
  meets: Meet[],
  options: MeetFilterOptions
): Meet[] {
  const {
    sport = 'all',
    search = '',
    dateFrom,
    dateTo,
    joinedOnly = false,
    currentUserId,
    linkedGuestIds,
  } = options;
  const term = search.trim().toLowerCase();
  const normalizedRange = normalizeDateRange(dateFrom, dateTo);

  return meets.filter((m) => {
    if (joinedOnly) {
      if (!currentUserId || !hasUserJoinedMeet(m, currentUserId, linkedGuestIds)) {
        return false;
      }
    }
    if (sport !== 'all' && m.sport !== sport) return false;
    if (!matchesDateRange(m, normalizedRange.from, normalizedRange.to)) {
      return false;
    }
    if (term) {
      const venue = findVenueByName(m.sport, m.clubName);
      const courtsText = (m.courtBookings ?? [])
        .map((b) => b.courtLabel)
        .join(' ');
      const hay = `${m.title} ${m.clubName} ${m.hostName} ${
        venue?.area ?? ''
      } ${venue?.address ?? ''} ${courtsText}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });
}

export function formatDateRangeSummary(from?: string, to?: string): string {
  const normalized = normalizeDateRange(from, to);
  if (normalized.from && normalized.to) {
    if (normalized.from === normalized.to) return normalized.from;
    return `${normalized.from} – ${normalized.to}`;
  }
  if (normalized.from) return `From ${normalized.from}`;
  if (normalized.to) return `Until ${normalized.to}`;
  return 'All Dates';
}
