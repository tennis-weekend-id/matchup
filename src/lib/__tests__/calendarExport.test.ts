import { describe, expect, it } from 'vitest';
import {
  buildCalendarDescription,
  buildGoogleCalendarUrl,
  buildIcsFilename,
  buildMeetDeepLink,
  buildMeetIcs,
  buildOutlookCalendarUrl,
  foldIcsLine,
} from '../calendarExport';

const meet = {
  id: 'abc',
  title: 'Sat, Padel; fun',
  clubName: 'Club X',
  sport: 'padel' as const,
  scoringPresetId: 'pad_americano' as const,
  hostName: 'Alex',
  courtBookings: [
    { id: 'cb-1', courtLabel: 'Court 1', startHour: 9, durationHours: 2 },
  ],
  date: '2026-03-07',
  startHour: 9,
  durationHours: 2 as const,
  startsAtMs: 0,
};

describe('calendarExport', () => {
  it('builds a deep link without duplicating the hash', () => {
    expect(buildMeetDeepLink('m1', 'https://x.io/app/#/history')).toBe(
      'https://x.io/app/#/meets/m1'
    );
  });

  it('builds a clean ICS filename', () => {
    expect(buildIcsFilename({ title: 'Sat, Padel; fun!' })).toBe('sat-padel-fun.ics');
    expect(buildIcsFilename({ title: '   ' })).toBe('meet.ics');
  });

  it('builds an enriched calendar description with sport, venue, courts, host, and link', () => {
    const desc = buildCalendarDescription(meet, 'https://x/#/meets/abc');
    expect(desc).toContain('Sport: Padel');
    expect(desc).toContain('Venue: Club X');
    expect(desc).toContain('Courts: Court 1');
    expect(desc).toContain('Host: Alex');
    expect(desc).toContain('Open in MatchUp: https://x/#/meets/abc');
  });

  it('builds ICS in UTC from GMT+7 start with URL, STATUS, and 1-hour VALARM', () => {
    const ics = buildMeetIcs(meet, 'https://x/#/meets/abc', Date.UTC(2026, 0, 1));
    expect(ics).toContain('DTSTART:20260307T020000Z');
    expect(ics).toContain('DTEND:20260307T040000Z');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('SUMMARY:Sat\\, Padel\\; fun');
    expect(ics).toContain('URL:https://x/#/meets/abc');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT60M');
    expect(ics).toContain('ACTION:DISPLAY');
    expect(ics).toContain('END:VALARM');
    expect(ics).toContain('\r\nEND:VCALENDAR\r\n');
  });

  it('omits VALARM when reminderMinutes is empty', () => {
    const ics = buildMeetIcs(meet, 'https://x/#/meets/abc', Date.UTC(2026, 0, 1), {
      reminderMinutes: [],
    });
    expect(ics).not.toContain('BEGIN:VALARM');
  });

  it('folds RFC 5545 lines exceeding 75 octets', () => {
    const longLine = `DESCRIPTION:${'A'.repeat(120)}`;
    const folded = foldIcsLine(longLine);
    const segments = folded.split('\r\n');
    expect(segments.length).toBeGreaterThan(1);
    expect(segments[1].startsWith(' ')).toBe(true);
    for (const seg of segments) {
      expect(new TextEncoder().encode(seg).length).toBeLessThanOrEqual(75);
    }
  });

  it('builds a Google Calendar URL', () => {
    const url = buildGoogleCalendarUrl(meet, 'https://x/#/meets/abc');
    expect(url).toContain('dates=20260307T020000Z%2F20260307T040000Z');
    expect(url).toContain('location=Club+X');
    expect(url).toContain('Court+1');
  });

  it('builds an Outlook Calendar URL in ISO UTC', () => {
    const url = buildOutlookCalendarUrl(meet, 'https://x/#/meets/abc');
    expect(url).toContain('https://outlook.live.com/calendar/0/action/compose?');
    expect(url).toContain('startdt=2026-03-07T02%3A00%3A00.000Z');
    expect(url).toContain('enddt=2026-03-07T04%3A00%3A00.000Z');
    expect(url).toContain('location=Club+X');
  });
});
