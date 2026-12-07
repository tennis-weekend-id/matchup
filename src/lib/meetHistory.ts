import { getLeaderboardPlayerKey } from './guestIdentity';
import { getMeetEndsAtMs } from './meetStatus';
import type { GuestLinkTarget, Match, Meet } from '../types';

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
