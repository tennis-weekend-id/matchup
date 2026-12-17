import { describe, expect, it } from 'vitest';
import {
  buildGoogleCalendarUrl,
  buildMeetDeepLink,
  buildMeetIcs,
} from '../calendarExport';

const meet = {
  id: 'abc',
  title: 'Sat, Padel; fun',
  clubName: 'Club X',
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

  it('builds ICS in UTC from GMT+7 start', () => {
    const ics = buildMeetIcs(meet, 'https://x/#/meets/abc', Date.UTC(2026, 0, 1));
    expect(ics).toContain('DTSTART:20260307T020000Z');
    expect(ics).toContain('DTEND:20260307T040000Z');
    expect(ics).toContain('SUMMARY:Sat\\, Padel\\; fun');
    expect(ics).toContain('\r\nEND:VCALENDAR\r\n');
  });

  it('builds a Google Calendar URL', () => {
    const url = buildGoogleCalendarUrl(meet, 'https://x/#/meets/abc');
    expect(url).toContain('dates=20260307T020000Z%2F20260307T040000Z');
  });
});
