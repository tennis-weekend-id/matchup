import type { Meet, MeetStatus } from '../types';

export const HOUR_MS = 60 * 60 * 1000;
export const DEFAULT_TIMEZONE_OFFSET_HOURS = 7;
export const DEFAULT_TIMEZONE_OFFSET_MS = DEFAULT_TIMEZONE_OFFSET_HOURS * HOUR_MS;
export const DEFAULT_TIMEZONE_LABEL = 'GMT+7';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Converts a YYYY-MM-DD date and whole hour (0..23) in GMT+7 (WIB) to UTC epoch ms.
 */
export function buildGmt7StartsAtMs(
  dateStr: string,
  startHour: number
): number {
  if (!ISO_DATE_RE.test(dateStr)) return Date.now();
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return Date.now();

  const hour = Math.trunc(startHour);
  if (!Number.isFinite(hour)) return Date.now();

  return Date.UTC(
    year,
    month - 1,
    day,
    hour - DEFAULT_TIMEZONE_OFFSET_HOURS,
    0,
    0,
    0
  );
}

/**
 * Formats an epoch timestamp as YYYY-MM-DD in GMT+7.
 */
export function formatIsoDateInGmt7(nowMs = Date.now()): string {
  const shifted = new Date(nowMs + DEFAULT_TIMEZONE_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolves a meet's scheduled start timestamp in GMT+7 when date and startHour are
 * valid, falling back to the stored startsAtMs otherwise.
 */
export function getMeetStartsAtMs(
  meet: Pick<Meet, 'startsAtMs'> & Partial<Pick<Meet, 'date' | 'startHour'>>
): number {
  if (
    meet.date &&
    ISO_DATE_RE.test(meet.date) &&
    typeof meet.startHour === 'number' &&
    Number.isInteger(meet.startHour) &&
    meet.startHour >= 0 &&
    meet.startHour <= 23
  ) {
    return buildGmt7StartsAtMs(meet.date, meet.startHour);
  }
  return meet.startsAtMs;
}

/**
 * Resolves a meet's scheduled end timestamp in UTC epoch ms.
 */
export function getMeetEndsAtMs(
  meet: Pick<Meet, 'startsAtMs' | 'durationHours'> &
    Partial<Pick<Meet, 'date' | 'startHour'>>
): number {
  const durationHours = Number.isFinite(meet.durationHours)
    ? meet.durationHours
    : 1;
  return getMeetStartsAtMs(meet) + durationHours * HOUR_MS;
}

/**
 * Derives the effective meet status at `nowMs`:
 * - `completed` and `live` stay as stored.
 * - `upcoming` automatically becomes `live` once its GMT+7 start time is reached.
 */
export function getEffectiveMeetStatus(
  meet: Pick<Meet, 'status' | 'startsAtMs'> &
    Partial<Pick<Meet, 'date' | 'startHour'>>,
  nowMs = Date.now()
): MeetStatus {
  if (meet.status === 'completed') return 'completed';
  if (meet.status === 'live') return 'live';
  return nowMs >= getMeetStartsAtMs(meet) ? 'live' : 'upcoming';
}

/**
 * Sorts active (non-completed) meets with Live sessions first, followed by
 * Upcoming sessions ordered soonest-first.
 */
export function sortActiveMeets(meets: Meet[], nowMs = Date.now()): Meet[] {
  return [...meets].sort((a, b) => {
    const statusA = getEffectiveMeetStatus(a, nowMs);
    const statusB = getEffectiveMeetStatus(b, nowMs);
    if (statusA !== statusB) {
      if (statusA === 'live') return -1;
      if (statusB === 'live') return 1;
    }
    return getMeetStartsAtMs(a) - getMeetStartsAtMs(b);
  });
}

/**
 * Returns the delay in ms until the next upcoming meet starts (clamped to 1s..60s)
 * or until the next minute boundary so open pages transition smoothly.
 */
export function getNextStatusTransitionDelayMs(
  meets: Array<
    Pick<Meet, 'status' | 'startsAtMs'> &
      Partial<Pick<Meet, 'date' | 'startHour' | 'courtBookings'>>
  >,
  nowMs = Date.now()
): number {
  const msToNextMinute = 60_000 - (nowMs % 60_000);
  let nextDelay = Math.max(1_000, msToNextMinute);

  for (const meet of meets) {
    if (meet.status === 'upcoming') {
      const startsAt = getMeetStartsAtMs(meet);
      if (startsAt > nowMs) {
        nextDelay = Math.min(nextDelay, Math.max(1_000, startsAt - nowMs));
      }
    }
    if (meet.status !== 'completed' && meet.date && meet.courtBookings) {
      for (const cb of meet.courtBookings) {
        const cbStart = buildGmt7StartsAtMs(meet.date, cb.startHour);
        const cbEnd = cbStart + cb.durationHours * HOUR_MS;
        if (cbStart > nowMs) {
          nextDelay = Math.min(nextDelay, Math.max(1_000, cbStart - nowMs));
        }
        if (cbEnd > nowMs) {
          nextDelay = Math.min(nextDelay, Math.max(1_000, cbEnd - nowMs));
        }
      }
    }
  }

  return Math.min(60_000, Math.max(1_000, nextDelay));
}
