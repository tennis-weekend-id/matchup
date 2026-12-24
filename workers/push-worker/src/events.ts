import type { WebPushMessage } from './webPush';

export interface NotificationPreferences {
  meetReminders: boolean;
  chatMessages: boolean;
  rosterAndMeetChanges: boolean;
  matchUpdates: boolean;
  newMeets: boolean;
}

export type NotificationCategory = keyof NotificationPreferences;

export const DEFAULT_PREFS: NotificationPreferences = {
  meetReminders: true,
  chatMessages: true,
  rosterAndMeetChanges: true,
  matchUpdates: true,
  newMeets: true,
};

export interface MeetScheduleSnapshot {
  meetId: string;
  title: string;
  clubName: string;
  sport: string;
  date: string;
  startHour: number;
  durationHours: number;
  startsAtMs: number;
  status: string;
  hostId: string;
  participantUids: string[];
}

export type PushEventPayload =
  | {
      type: 'meet_created';
      meet: MeetScheduleSnapshot;
      hostName: string;
    }
  | {
      type: 'meet_updated';
      meet: MeetScheduleSnapshot;
      notifyParticipants: boolean;
      changeSummary?: string;
    }
  | {
      type: 'meet_cancelled';
      meetId: string;
      title: string;
      recipientUids: string[];
    }
  | {
      type: 'roster_changed';
      meet: MeetScheduleSnapshot;
      action: 'joined' | 'waitlist' | 'left';
      playerName: string;
      recipientUids: string[];
    }
  | {
      type: 'waitlist_promoted';
      meet: MeetScheduleSnapshot;
      promotedUid: string;
      promotedName: string;
    }
  | {
      type: 'chat_message';
      meetId: string;
      meetTitle: string;
      senderName: string;
      preview: string;
      recipientUids: string[];
    }
  | {
      type: 'virtual_room_chat';
      roomId: string;
      roomTitle: string;
      senderName: string;
      preview: string;
      recipientUids: string[];
    }
  | {
      type: 'match_started';
      meetId: string;
      meetTitle: string;
      courtLabel: string;
      matchSummary: string;
      recipientUids: string[];
    }
  | {
      type: 'match_completed';
      meetId: string;
      meetTitle: string;
      matchSummary: string;
      scoreSummary: string;
      recipientUids: string[];
      nextUpMatchSummary?: string;
      nextUpRecipientUids?: string[];
    };

export interface DispatchJob {
  category: NotificationCategory;
  /** When `broadcast` is true, targets all subscribed users except `excludeUid`. */
  broadcast?: boolean;
  recipientUids: string[];
  excludeUid?: string;
  message: WebPushMessage;
  urgency?: 'very-low' | 'low' | 'normal' | 'high';
  topic?: string;
}

export function parsePrefs(raw: string | unknown): NotificationPreferences {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }
  if (!obj || typeof obj !== 'object') return { ...DEFAULT_PREFS };
  const p = obj as Partial<Record<NotificationCategory, unknown>>;
  return {
    meetReminders:
      typeof p.meetReminders === 'boolean'
        ? p.meetReminders
        : DEFAULT_PREFS.meetReminders,
    chatMessages:
      typeof p.chatMessages === 'boolean'
        ? p.chatMessages
        : DEFAULT_PREFS.chatMessages,
    rosterAndMeetChanges:
      typeof p.rosterAndMeetChanges === 'boolean'
        ? p.rosterAndMeetChanges
        : DEFAULT_PREFS.rosterAndMeetChanges,
    matchUpdates:
      typeof p.matchUpdates === 'boolean'
        ? p.matchUpdates
        : DEFAULT_PREFS.matchUpdates,
    newMeets:
      typeof p.newMeets === 'boolean' ? p.newMeets : DEFAULT_PREFS.newMeets,
  };
}

function clampText(text: string | undefined, maxLen: number): string {
  return (text ?? '').trim().slice(0, maxLen);
}

function formatHourRange(startHour: number, durationHours: number): string {
  const pad = (h: number) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
  return `${pad(startHour)}-${pad(startHour + durationHours)}`;
}

const SPORT_LABELS: Record<string, string> = {
  tennis: 'Tennis',
  table_tennis: 'Table Tennis',
  padel: 'Padel',
  mahjong: 'Mahjong',
};

function dedupeUids(uids: readonly string[], excludeUid?: string): string[] {
  const out = new Set<string>();
  for (const id of uids) {
    if (!id || id === excludeUid) continue;
    out.add(id);
  }
  return Array.from(out);
}

export function buildDispatchJobs(
  event: PushEventPayload,
  actorUid: string
): DispatchJob[] {
  switch (event.type) {
    case 'meet_created': {
      const sportLabel = SPORT_LABELS[event.meet.sport] ?? event.meet.sport;
      const timeRange = formatHourRange(
        event.meet.startHour,
        event.meet.durationHours
      );
      return [
        {
          category: 'newMeets',
          broadcast: true,
          recipientUids: [],
          excludeUid: actorUid,
          message: {
            title: `New ${sportLabel} Meet: ${clampText(event.meet.title, 80)}`,
            body: `${event.meet.date} · ${timeRange} at ${clampText(
              event.meet.clubName,
              80
            )} (Host: ${clampText(event.hostName, 40)})`,
            url: `#/meets/${event.meet.meetId}`,
            tag: `meet-new-${event.meet.meetId}`,
          },
        },
      ];
    }

    case 'meet_updated': {
      if (!event.notifyParticipants) return [];
      const recipients = dedupeUids(event.meet.participantUids, actorUid);
      if (recipients.length === 0) return [];
      const summary =
        clampText(event.changeSummary, 140) ||
        `${event.meet.date} · ${formatHourRange(
          event.meet.startHour,
          event.meet.durationHours
        )} at ${clampText(event.meet.clubName, 60)}`;
      return [
        {
          category: 'rosterAndMeetChanges',
          recipientUids: recipients,
          excludeUid: actorUid,
          message: {
            title: `Meet Updated: ${clampText(event.meet.title, 80)}`,
            body: summary,
            url: `#/meets/${event.meet.meetId}`,
            tag: `meet-upd-${event.meet.meetId}`,
          },
          urgency: 'high',
        },
      ];
    }

    case 'meet_cancelled': {
      const recipients = dedupeUids(event.recipientUids, actorUid);
      if (recipients.length === 0) return [];
      return [
        {
          category: 'rosterAndMeetChanges',
          recipientUids: recipients,
          excludeUid: actorUid,
          message: {
            title: `Meet Cancelled: ${clampText(event.title, 80)}`,
            body: 'This session was cancelled by the host.',
            url: '#/',
            tag: `meet-cancel-${event.meetId}`,
          },
          urgency: 'high',
        },
      ];
    }

    case 'roster_changed': {
      if (event.action === 'left') return [];
      const recipients = dedupeUids(event.recipientUids, actorUid);
      if (recipients.length === 0) return [];
      const player = clampText(event.playerName, 50) || 'A player';
      return [
        {
          category: 'rosterAndMeetChanges',
          recipientUids: recipients,
          excludeUid: actorUid,
          message: {
            title: clampText(event.meet.title, 80),
            body:
              event.action === 'waitlist'
                ? `${player} joined the waitlist.`
                : `${player} joined your meet.`,
            url: `#/meets/${event.meet.meetId}`,
            tag: `roster-${event.meet.meetId}`,
          },
        },
      ];
    }

    case 'waitlist_promoted': {
      if (!event.promotedUid || event.promotedUid === actorUid) return [];
      return [
        {
          category: 'rosterAndMeetChanges',
          recipientUids: [event.promotedUid],
          message: {
            title: `You're in! ${clampText(event.meet.title, 70)}`,
            body: `A spot opened up — you were promoted from the waitlist to the active roster.`,
            url: `#/meets/${event.meet.meetId}`,
            tag: `promo-${event.meet.meetId}`,
          },
          urgency: 'high',
        },
      ];
    }

    case 'chat_message': {
      const recipients = dedupeUids(event.recipientUids, actorUid);
      if (recipients.length === 0) return [];
      const sender = clampText(event.senderName, 50) || 'Player';
      const preview = clampText(event.preview, 140) || 'Sent a message';
      return [
        {
          category: 'chatMessages',
          recipientUids: recipients,
          excludeUid: actorUid,
          message: {
            title: clampText(event.meetTitle, 80),
            body: `${sender}: ${preview}`,
            url: `#/meets/${event.meetId}?tab=chat`,
            tag: `chat-${event.meetId}`,
          },
          topic: `chat-${event.meetId}`,
        },
      ];
    }

    case 'virtual_room_chat': {
      const recipients = dedupeUids(event.recipientUids, actorUid).filter(
        (uid) => !uid.startsWith('bot:')
      );
      if (recipients.length === 0) return [];
      const sender = clampText(event.senderName, 50) || 'Player';
      const preview = clampText(event.preview, 140) || 'Sent a message';
      return [
        {
          category: 'chatMessages',
          recipientUids: recipients,
          excludeUid: actorUid,
          message: {
            title: `🀄 ${clampText(event.roomTitle, 75) || 'Virtual Mahjong'}`,
            body: `${sender}: ${preview}`,
            url: `#/mahjong/rooms/${event.roomId}`,
            tag: `vchat-${event.roomId}`,
          },
          topic: `vchat-${event.roomId}`,
        },
      ];
    }

    case 'match_started': {
      const recipients = dedupeUids(event.recipientUids, actorUid);
      if (recipients.length === 0) return [];
      return [
        {
          category: 'matchUpdates',
          recipientUids: recipients,
          excludeUid: actorUid,
          message: {
            title: `Match Starting — ${clampText(event.courtLabel, 30)}`,
            body: `${clampText(event.matchSummary, 100)} (${clampText(
              event.meetTitle,
              50
            )})`,
            url: `#/meets/${event.meetId}`,
            tag: `match-start-${event.meetId}`,
          },
          urgency: 'high',
        },
      ];
    }

    case 'match_completed': {
      const jobs: DispatchJob[] = [];
      const completedRecipients = dedupeUids(event.recipientUids, actorUid);
      if (completedRecipients.length > 0) {
        jobs.push({
          category: 'matchUpdates',
          recipientUids: completedRecipients,
          excludeUid: actorUid,
          message: {
            title: `Score Recorded — ${clampText(event.meetTitle, 60)}`,
            body: `${clampText(event.matchSummary, 90)} (${clampText(
              event.scoreSummary,
              40
            )})`,
            url: `#/meets/${event.meetId}`,
            tag: `match-done-${event.meetId}`,
          },
        });
      }

      const nextRecipients = dedupeUids(
        event.nextUpRecipientUids ?? [],
        actorUid
      ).filter((uid) => !completedRecipients.includes(uid));
      if (nextRecipients.length > 0 && event.nextUpMatchSummary) {
        jobs.push({
          category: 'matchUpdates',
          recipientUids: nextRecipients,
          excludeUid: actorUid,
          message: {
            title: `You're Up Next! — ${clampText(event.meetTitle, 55)}`,
            body: `${clampText(event.nextUpMatchSummary, 110)} — get ready for the next court.`,
            url: `#/meets/${event.meetId}`,
            tag: `match-next-${event.meetId}`,
          },
          urgency: 'high',
        });
      }
      return jobs;
    }
  }
}

export interface ScheduledMeetRow {
  meet_id: string;
  title: string;
  club_name: string;
  sport: string;
  date_str: string;
  start_hour: number;
  duration_hours: number;
  starts_at_ms: number;
  status: string;
  host_id: string;
  participant_uids_json: string;
  reminded_24h: number;
  reminded_1h: number;
}

const HOUR_MS = 60 * 60 * 1000;

export function selectDueReminders(
  rows: readonly ScheduledMeetRow[],
  nowMs: number
): Array<{
  meetId: string;
  kind: '24h' | '1h';
  recipientUids: string[];
  message: WebPushMessage;
}> {
  const due: Array<{
    meetId: string;
    kind: '24h' | '1h';
    recipientUids: string[];
    message: WebPushMessage;
  }> = [];

  for (const row of rows) {
    if (row.status !== 'upcoming') continue;
    const msUntilStart = row.starts_at_ms - nowMs;
    if (msUntilStart <= 0) continue;

    let participantUids: string[] = [];
    try {
      const parsed = JSON.parse(row.participant_uids_json) as unknown;
      if (Array.isArray(parsed)) {
        participantUids = parsed.filter(
          (id): id is string => typeof id === 'string' && id.length > 0
        );
      }
    } catch {
      participantUids = [];
    }
    if (participantUids.length === 0) continue;

    const timeRange = formatHourRange(row.start_hour, row.duration_hours);

    // 1-hour reminder window: starts within 1h 10m
    if (!row.reminded_1h && msUntilStart <= 70 * 60 * 1000) {
      due.push({
        meetId: row.meet_id,
        kind: '1h',
        recipientUids: participantUids,
        message: {
          title: `Starting in 1 hour: ${clampText(row.title, 70)}`,
          body: `${timeRange} at ${clampText(row.club_name, 80)}`,
          url: `#/meets/${row.meet_id}`,
          tag: `rem-1h-${row.meet_id}`,
        },
      });
      continue;
    }

    // 24-hour reminder window: starts within 24h 10m and more than 2h away
    if (
      !row.reminded_24h &&
      msUntilStart <= 24 * HOUR_MS + 10 * 60 * 1000 &&
      msUntilStart > 2 * HOUR_MS
    ) {
      due.push({
        meetId: row.meet_id,
        kind: '24h',
        recipientUids: participantUids,
        message: {
          title: `Tomorrow: ${clampText(row.title, 75)}`,
          body: `${row.date_str} · ${timeRange} at ${clampText(row.club_name, 80)}`,
          url: `#/meets/${row.meet_id}`,
          tag: `rem-24h-${row.meet_id}`,
        },
      });
    }
  }

  return due;
}
