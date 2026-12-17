import { HOUR_MS, getMeetStartsAtMs } from './meetStatus';
import type { Meet } from '../types';

type CalendarMeet = Pick<
  Meet,
  'id' | 'title' | 'clubName' | 'startsAtMs' | 'date' | 'startHour' | 'durationHours'
>;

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

export function getMeetEndsAtMs(meet: CalendarMeet): number {
  return getMeetStartsAtMs(meet) + meet.durationHours * HOUR_MS;
}

export function buildMeetDeepLink(meetId: string, baseUrl: string): string {
  const base = baseUrl.split('#')[0];
  return `${base}#/meets/${meetId}`;
}

/** Builds an RFC 5545 .ics document for a meet. */
export function buildMeetIcs(meet: CalendarMeet, link: string, nowMs = Date.now()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MatchUp//Tennis Weekend//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${meet.id}@matchup`,
    `DTSTAMP:${toIcsUtc(nowMs)}`,
    `DTSTART:${toIcsUtc(getMeetStartsAtMs(meet))}`,
    `DTEND:${toIcsUtc(getMeetEndsAtMs(meet))}`,
    `SUMMARY:${escapeIcs(meet.title)}`,
    `LOCATION:${escapeIcs(meet.clubName)}`,
    `DESCRIPTION:${escapeIcs(`Open in MatchUp: ${link}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

export function buildGoogleCalendarUrl(meet: CalendarMeet, link: string): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: meet.title,
    dates: `${toIcsUtc(getMeetStartsAtMs(meet))}/${toIcsUtc(getMeetEndsAtMs(meet))}`,
    location: meet.clubName,
    details: `Open in MatchUp: ${link}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcs(meet: CalendarMeet, link: string) {
  const blob = new Blob([buildMeetIcs(meet, link)], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${meet.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'meet'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
