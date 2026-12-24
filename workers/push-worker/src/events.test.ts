import { describe, expect, it } from 'vitest';
import {
  buildDispatchJobs,
  parsePrefs,
  selectDueReminders,
  type MeetScheduleSnapshot,
  type ScheduledMeetRow,
} from './events';

const sampleMeet: MeetScheduleSnapshot = {
  meetId: 'meet-1',
  title: 'Saturday Padel',
  clubName: 'FlowPadel Medan',
  sport: 'padel',
  date: '2026-12-26',
  startHour: 19,
  durationHours: 2,
  startsAtMs: Date.UTC(2026, 11, 26, 12, 0, 0),
  status: 'upcoming',
  hostId: 'u-host',
  participantUids: ['u-host', 'u-1', 'u-2'],
};

describe('worker events & reminder scheduling', () => {
  it('builds a broadcast job for meet_created excluding the host', () => {
    const jobs = buildDispatchJobs(
      { type: 'meet_created', meet: sampleMeet, hostName: 'Alex' },
      'u-host'
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].broadcast).toBe(true);
    expect(jobs[0].category).toBe('newMeets');
    expect(jobs[0].excludeUid).toBe('u-host');
    expect(jobs[0].message.url).toBe('#/meets/meet-1');
  });

  it('excludes sender on chat_message and targets chat tab', () => {
    const jobs = buildDispatchJobs(
      {
        type: 'chat_message',
        meetId: 'meet-1',
        meetTitle: 'Saturday Padel',
        senderName: 'Budi',
        preview: 'Bringing extra balls!',
        recipientUids: ['u-host', 'u-1', 'u-2'],
      },
      'u-1'
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].category).toBe('chatMessages');
    expect(jobs[0].recipientUids).toEqual(['u-host', 'u-2']);
    expect(jobs[0].message.url).toBe('#/meets/meet-1?tab=chat');
  });

  it('builds virtual_room_chat excluding sender and bot seats and links to the room', () => {
    const jobs = buildDispatchJobs(
      {
        type: 'virtual_room_chat',
        roomId: 'room-abc',
        roomTitle: 'Friday SG Mahjong',
        senderName: 'Steven',
        preview: 'Ready to deal?',
        recipientUids: ['u-1', 'u-2', 'bot:seat-2', 'u-spec'],
      },
      'u-1'
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].category).toBe('chatMessages');
    expect(jobs[0].recipientUids).toEqual(['u-2', 'u-spec']);
    expect(jobs[0].message.url).toBe('#/mahjong/rooms/room-abc');
    expect(jobs[0].message.tag).toBe('vchat-room-abc');
    expect(jobs[0].topic).toBe('vchat-room-abc');
  });

  it('builds waitlist promotion alert only for the promoted user', () => {
    const jobs = buildDispatchJobs(
      {
        type: 'waitlist_promoted',
        meet: sampleMeet,
        promotedUid: 'u-3',
        promotedName: 'Citra',
      },
      'u-1'
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].recipientUids).toEqual(['u-3']);
    expect(jobs[0].message.title).toContain("You're in!");
  });

  it('builds separate match_completed and up-next jobs without duplicating recipients', () => {
    const jobs = buildDispatchJobs(
      {
        type: 'match_completed',
        meetId: 'meet-1',
        meetTitle: 'Saturday Padel',
        matchSummary: 'A / B vs C / D',
        scoreSummary: '6-4',
        recipientUids: ['u-1', 'u-2'],
        nextUpMatchSummary: 'E / F vs G / H',
        nextUpRecipientUids: ['u-2', 'u-5'],
      },
      'u-1'
    );
    expect(jobs).toHaveLength(2);
    expect(jobs[0].recipientUids).toEqual(['u-2']);
    expect(jobs[1].recipientUids).toEqual(['u-5']);
    expect(jobs[1].message.title).toContain("You're Up Next!");
  });

  it('selects 24h and 1h due reminders accurately and skips already-reminded or completed meets', () => {
    const now = Date.UTC(2026, 11, 25, 12, 0, 0);
    const HOUR = 60 * 60 * 1000;

    const rows: ScheduledMeetRow[] = [
      {
        meet_id: 'm-24h',
        title: 'Tomorrow Tennis',
        club_name: 'Club A',
        sport: 'tennis',
        date_str: '2026-12-26',
        start_hour: 19,
        duration_hours: 2,
        starts_at_ms: now + 24 * HOUR,
        status: 'upcoming',
        host_id: 'u-1',
        participant_uids_json: JSON.stringify(['u-1', 'u-2']),
        reminded_24h: 0,
        reminded_1h: 0,
      },
      {
        meet_id: 'm-1h',
        title: 'Soon Padel',
        club_name: 'Club B',
        sport: 'padel',
        date_str: '2026-12-25',
        start_hour: 20,
        duration_hours: 2,
        starts_at_ms: now + 55 * 60 * 1000,
        status: 'upcoming',
        host_id: 'u-1',
        participant_uids_json: JSON.stringify(['u-1']),
        reminded_24h: 1,
        reminded_1h: 0,
      },
      {
        meet_id: 'm-done',
        title: 'Already Completed',
        club_name: 'Club C',
        sport: 'padel',
        date_str: '2026-12-25',
        start_hour: 20,
        duration_hours: 2,
        starts_at_ms: now + 45 * 60 * 1000,
        status: 'completed',
        host_id: 'u-1',
        participant_uids_json: JSON.stringify(['u-1']),
        reminded_24h: 0,
        reminded_1h: 0,
      },
      {
        meet_id: 'm-already-sent',
        title: 'Already Reminded',
        club_name: 'Club D',
        sport: 'tennis',
        date_str: '2026-12-25',
        start_hour: 20,
        duration_hours: 2,
        starts_at_ms: now + 45 * 60 * 1000,
        status: 'upcoming',
        host_id: 'u-1',
        participant_uids_json: JSON.stringify(['u-1']),
        reminded_24h: 1,
        reminded_1h: 1,
      },
    ];

    const due = selectDueReminders(rows, now);
    expect(due).toHaveLength(2);
    expect(due.find((d) => d.meetId === 'm-24h')?.kind).toBe('24h');
    expect(due.find((d) => d.meetId === 'm-1h')?.kind).toBe('1h');
  });

  it('defaults malformed prefs cleanly', () => {
    expect(parsePrefs('not-json')).toEqual({
      meetReminders: true,
      chatMessages: true,
      rosterAndMeetChanges: true,
      matchUpdates: true,
      newMeets: true,
    });
  });
});
