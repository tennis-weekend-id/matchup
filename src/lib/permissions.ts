import type { GuestPlayer, Meet } from '../types';

type MeetPermissionSubject = Pick<Meet, 'hostId' | 'participantUids'>;
type GuestPermissionSubject = Pick<
  GuestPlayer,
  'createdBy' | 'linkedUserId' | 'linkedBy'
>;

/**
 * Returns true if the given user is the host (creator) of the meet.
 */
export function isMeetHost(
  meet: Pick<Meet, 'hostId'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(meet && uid && meet.hostId === uid);
}

/**
 * Returns true if the given user is currently on the meet's participant list
 * (either active roster or waitlist).
 */
export function isMeetMember(
  meet: Pick<Meet, 'participantUids'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(
    meet && uid && Array.isArray(meet.participantUids) && meet.participantUids.includes(uid)
  );
}

/**
 * Host and joined meet members can start scheduled matches on court,
 * return an in-progress match to the queue, and submit scores.
 * Non-members have read-only access.
 */
export function canStartAndScoreMatch(
  meet: MeetPermissionSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  return isMeetHost(meet, uid) || isMeetMember(meet, uid);
}

/**
 * Returns true if the meet is completed and self-service roster changes are locked.
 */
export function isMeetRosterLocked(
  meet: Pick<Meet, 'status'> | null | undefined
): boolean {
  return Boolean(meet && meet.status === 'completed');
}

/**
 * Returns true if a user can self-join or self-leave the meet.
 */
export function canSelfJoinOrLeaveMeet(
  meet: Pick<Meet, 'status'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(meet && uid && meet.status !== 'completed');
}

/**
 * Only the meet host can generate/add matches, delete matches, reorder/skip
 * the Order of Play queue, or unlock finalized scores.
 */
export function canManageMeetMatches(
  meet: Pick<Meet, 'hostId'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return isMeetHost(meet, uid);
}

/**
 * A guest's creator can link it to any registered account; any other
 * non-anonymous registered user can link an unlinked guest to themselves.
 */
export function canLinkGuestToAnyUser(
  guest: Pick<GuestPlayer, 'createdBy' | 'linkedUserId'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(guest && uid && !guest.linkedUserId && guest.createdBy === uid);
}

export function canLinkGuestToSelf(
  guest: Pick<GuestPlayer, 'linkedUserId'> | null | undefined,
  uid: string | null | undefined,
  isAnonymous = false
): boolean {
  return Boolean(guest && uid && !isAnonymous && !guest.linkedUserId);
}

/**
 * A linked guest can be unlinked by its creator, the linked user themselves,
 * or the user who created the link.
 */
export function canUnlinkGuest(
  guest: GuestPermissionSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  if (!guest || !uid || !guest.linkedUserId) return false;
  return (
    guest.createdBy === uid ||
    guest.linkedUserId === uid ||
    guest.linkedBy === uid
  );
}

/**
 * Only the creator can delete an unlinked guest from the directory.
 */
export function canDeleteGuest(
  guest: Pick<GuestPlayer, 'createdBy' | 'linkedUserId'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(guest && uid && !guest.linkedUserId && guest.createdBy === uid);
}
