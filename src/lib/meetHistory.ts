import { getLeaderboardPlayerKey } from './guestIdentity';
import { getMeetEndsAtMs } from './meetStatus';
import type { GuestLinkTarget, Match, Meet } from '../types';

export const HISTORY_RECENT_DAYS = 7;
export const HISTORY_PAGE_SIZE = 10;
export const HISTORY_FALLBACK_COUNT = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns true if the meet is marked completed OR its scheduled end time has passed.
 */
export function isMeetPast(
  meet: Pick<Meet, 'status' | 'startsAtMs' | 'durationHours'> &
    Partial<Pick<Meet, 'date' | 'startHour'>>,
  nowMs = Date.now()
): boolean {
  if (meet.status === 'completed') return true;
  return getMeetEndsAtMs(meet) <= nowMs;
}

/**
 * Counts how many past meets fall within the last `recentDays` days of `nowMs`.
 */
export function countRecentPastMeets(
  meets: ReadonlyArray<
    Pick<Meet, 'startsAtMs' | 'durationHours'> &
      Partial<Pick<Meet, 'date' | 'startHour'>>
  >,
  nowMs = Date.now(),
  recentDays = HISTORY_RECENT_DAYS
): number {
  const cutoffMs = nowMs - recentDays * DAY_MS;
  let count = 0;
  for (const meet of meets) {
    if (getMeetEndsAtMs(meet) >= cutoffMs) {
      count += 1;
    }
  }
  return count;
}

/**
 * Computes the initial number of past meets to render on the History tab:
 * - When filters are active: up to `pageSize` (10) matching meets.
 * - Unfiltered default: all meets from the last `recentDays` (7) days, capped at
 *   `pageSize` (10). If none occurred in the last 7 days, falls back to the
 *   latest `fallbackCount` (5) meets so the list never looks empty.
 */
export function getInitialHistoryVisibleCount(
  meets: ReadonlyArray<
    Pick<Meet, 'startsAtMs' | 'durationHours'> &
      Partial<Pick<Meet, 'date' | 'startHour'>>
  >,
  nowMs = Date.now(),
  options: {
    hasActiveFilters?: boolean;
    recentDays?: number;
    pageSize?: number;
    fallbackCount?: number;
  } = {}
): number {
  if (meets.length === 0) return 0;

  const {
    hasActiveFilters = false,
    recentDays = HISTORY_RECENT_DAYS,
    pageSize = HISTORY_PAGE_SIZE,
    fallbackCount = HISTORY_FALLBACK_COUNT,
  } = options;

  if (hasActiveFilters) {
    return Math.min(meets.length, pageSize);
  }

  const recentCount = countRecentPastMeets(meets, nowMs, recentDays);
  if (recentCount === 0) {
    return Math.min(meets.length, fallbackCount);
  }

  return Math.min(meets.length, recentCount, pageSize);
}

/**
 * Checks whether a user (directly by UID or via a linked guest profile) is on
 * the meet's roster or waitlist.
 */
export function hasUserJoinedMeet(
  meet: Pick<Meet, 'participants' | 'participantUids'>,
  userId: string,
  linkedGuestIds?: ReadonlySet<string>
): boolean {
  if (!userId) return false;
  if (meet.participantUids?.includes(userId)) return true;

  for (const participant of meet.participants ?? []) {
    if (participant.id === userId) return true;
    if (linkedGuestIds?.has(participant.id)) return true;
  }

  return false;
}

export interface UserMeetRecord {
  mp: number;
  wins: number;
  losses: number;
  draws: number;
}

/**
 * Builds a Map of `meetId -> UserMeetRecord` in a single O(N) pass over matches,
 * avoiding repeated full-list scans per meet card.
 */
export function buildUserMeetRecordMap(
  matches: Match[],
  userId: string,
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>
): Map<string, UserMeetRecord> {
  const records = new Map<string, UserMeetRecord>();
  if (!userId) return records;

  for (const match of matches) {
    if (match.status !== 'completed' || !match.score?.winner) continue;

    const inTeamA = match.teamA.playerIds.some((id, idx) => {
      const name = match.teamA.playerNames[idx] ?? 'Player';
      return getLeaderboardPlayerKey(id, name, guestLinks) === userId;
    });
    const inTeamB = match.teamB.playerIds.some((id, idx) => {
      const name = match.teamB.playerNames[idx] ?? 'Player';
      return getLeaderboardPlayerKey(id, name, guestLinks) === userId;
    });

    if (!inTeamA && !inTeamB) continue;

    let record = records.get(match.meetId);
    if (!record) {
      record = { mp: 0, wins: 0, losses: 0, draws: 0 };
      records.set(match.meetId, record);
    }

    record.mp += 1;
    if (match.score.winner === 'draw') {
      record.draws += 1;
    } else if (
      (inTeamA && match.score.winner === 'A') ||
      (inTeamB && match.score.winner === 'B')
    ) {
      record.wins += 1;
    } else {
      record.losses += 1;
    }
  }

  return records;
}

/**
 * Computes a user's personal W/L/D record for completed matches within a specific meet.
 */
export function computeUserMeetRecord(
  matches: Match[],
  meetId: string,
  userId: string,
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>
): UserMeetRecord {
  const record: UserMeetRecord = { mp: 0, wins: 0, losses: 0, draws: 0 };
  if (!userId || !meetId) return record;

  for (const match of matches) {
    if (match.meetId !== meetId) continue;
    if (match.status !== 'completed' || !match.score?.winner) continue;

    const inTeamA = match.teamA.playerIds.some((id, idx) => {
      const name = match.teamA.playerNames[idx] ?? 'Player';
      return getLeaderboardPlayerKey(id, name, guestLinks) === userId;
    });
    const inTeamB = match.teamB.playerIds.some((id, idx) => {
      const name = match.teamB.playerNames[idx] ?? 'Player';
      return getLeaderboardPlayerKey(id, name, guestLinks) === userId;
    });

    if (!inTeamA && !inTeamB) continue;

    record.mp += 1;
    if (match.score.winner === 'draw') {
      record.draws += 1;
    } else if (
      (inTeamA && match.score.winner === 'A') ||
      (inTeamB && match.score.winner === 'B')
    ) {
      record.wins += 1;
    } else {
      record.losses += 1;
    }
  }

  return record;
}
