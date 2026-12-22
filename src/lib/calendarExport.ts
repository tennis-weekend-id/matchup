import { HOUR_MS, getMeetStartsAtMs } from './meetStatus';
import {
  SPORT_META,
  formatCompactTimeRange,
  getScoringPreset,
} from './sports';
import type { Meet } from '../types';

export type CalendarMeet = Pick<
  Meet,
  'id' | 'title' | 'clubName' | 'startsAtMs' | 'date' | 'startHour' | 'durationHours'
> &
  Partial<Pick<Meet, 'sport' | 'scoringPresetId' | 'hostName' | 'courtBookings'>>;

export interface BuildMeetIcsOptions {
  /** Minutes before start for VALARM reminders. Defaults to [60]. Pass [] to omit alarms. */
  reminderMinutes?: number[];
}

export type IcsExportOutcome = 'shared' | 'downloaded' | 'cancelled';

function toIcsUtc(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Folds an RFC 5545 content line so no line exceeds 75 UTF-8 octets.
 */
export function foldIcsLine(line: string, maxOctets = 75): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= maxOctets) return line;

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    const limit = chunks.length === 0 ? maxOctets : maxOctets - 1;
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks.join('\r\n ');
}

export function getMeetEndsAtMs(meet: CalendarMeet): number {
  return getMeetStartsAtMs(meet) + meet.durationHours * HOUR_MS;
}

export function buildMeetDeepLink(meetId: string, baseUrl: string): string {
  const base = baseUrl.split('#')[0];
  return `${base}#/meets/${meetId}`;
}

export function buildIcsFilename(meet: Pick<CalendarMeet, 'title'>): string {
  const slug = meet.title
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${slug || 'meet'}.ics`;
}

export function buildCalendarDescription(meet: CalendarMeet, link: string): string {
  const lines: string[] = [];

  if (meet.sport) {
    const sportLabel = SPORT_META[meet.sport]?.label ?? meet.sport;
    const presetLabel = meet.scoringPresetId
      ? getScoringPreset(meet.scoringPresetId)?.label
      : undefined;
    lines.push(
      presetLabel ? `Sport: ${sportLabel} (${presetLabel})` : `Sport: ${sportLabel}`
    );
  }

  if (meet.clubName) {
    lines.push(`Venue: ${meet.clubName}`);
  }

  if (meet.courtBookings && meet.courtBookings.length > 0) {
    const courtSummary = meet.courtBookings
      .map(
        (cb) =>
          `${cb.courtLabel} (${formatCompactTimeRange(cb.startHour, cb.durationHours)})`
      )
      .join(', ');
    lines.push(`Courts: ${courtSummary}`);
  }

  if (meet.hostName) {
    lines.push(`Host: ${meet.hostName}`);
  }

  lines.push(`Open in MatchUp: ${link}`);
  return lines.join('\n');
}

function formatAlarmLeadLabel(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? '1 day' : `${days} days`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }
  return `${minutes} minutes`;
}

/** Builds an RFC 5545 .ics document for a meet, including VALARM reminder(s). */
export function buildMeetIcs(
  meet: CalendarMeet,
  link: string,
  nowMs = Date.now(),
  options?: BuildMeetIcsOptions
): string {
  const reminderMinutes = options?.reminderMinutes ?? [60];
  const description = buildCalendarDescription(meet, link);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MatchUp//Tennis Weekend//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${meet.id}@matchup`,
    `DTSTAMP:${toIcsUtc(nowMs)}`,
    `DTSTART:${toIcsUtc(getMeetStartsAtMs(meet))}`,
    `DTEND:${toIcsUtc(getMeetEndsAtMs(meet))}`,
    'STATUS:CONFIRMED',
    `SUMMARY:${escapeIcs(meet.title)}`,
    `LOCATION:${escapeIcs(meet.clubName)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    `URL:${link}`,
  ];

  for (const rawMinutes of reminderMinutes) {
    const minutes = Math.trunc(rawMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    lines.push(
      'BEGIN:VALARM',
      `TRIGGER:-PT${minutes}M`,
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcs(
        `MatchUp: ${meet.title} starts in ${formatAlarmLeadLabel(minutes)}`
      )}`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map((line) => foldIcsLine(line)).join('\r\n') + '\r\n';
}

export function buildGoogleCalendarUrl(meet: CalendarMeet, link: string): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: meet.title,
    dates: `${toIcsUtc(getMeetStartsAtMs(meet))}/${toIcsUtc(getMeetEndsAtMs(meet))}`,
    location: meet.clubName,
    details: buildCalendarDescription(meet, link),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarUrl(meet: CalendarMeet, link: string): string {
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: meet.title,
    startdt: new Date(getMeetStartsAtMs(meet)).toISOString(),
    enddt: new Date(getMeetEndsAtMs(meet)).toISOString(),
    location: meet.clubName,
    body: buildCalendarDescription(meet, link),
  });
  return `https://outlook.live.com/calendar/0/action/compose?${params.toString()}`;
}

export function downloadIcs(
  meet: CalendarMeet,
  link: string,
  options?: BuildMeetIcsOptions
): void {
  const blob = new Blob([buildMeetIcs(meet, link, Date.now(), options)], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildIcsFilename(meet);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isIosStandalonePwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isIos && isStandalone;
}

/**
 * Exports a meet as an .ics file in a PWA-friendly way.
 * On iOS Home Screen PWAs where `<a download>` on a blob URL is often ignored,
 * prefers Web Share with the .ics File (opens iOS "Add to Calendar" share sheet)
 * and falls back to standard file download on Android/desktop.
 */
export async function exportMeetToCalendarIcs(
  meet: CalendarMeet,
  link: string,
  options?: BuildMeetIcsOptions
): Promise<IcsExportOutcome> {
  const icsContent = buildMeetIcs(meet, link, Date.now(), options);
  const filename = buildIcsFilename(meet);

  if (
    isIosStandalonePwa() &&
    typeof File !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([icsContent], filename, {
        type: 'text/calendar;charset=utf-8',
      });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: meet.title,
        });
        return 'shared';
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to blob download if share failed
    }
  }

  downloadIcs(meet, link, options);
  return 'downloaded';
}
