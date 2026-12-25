import type { GuestPlayer, Match, Meet } from '../types';

type MeetPermissionSubject = Pick<Meet, 'hostId' | 'participantUids' | 'coHostIds'>;
type MeetAdminSubject = Pick<Meet, 'hostId' | 'coHostIds'>;
type GuestPermissionSubject = Pick<
  GuestPlayer,
  'createdBy' | 'linkedUserId' | 'linkedBy' | 'historyMigratedAt'
>;

const SUPER_ADMIN_UIDS = new Set<string>(['6Y5diCvRaRWB4Kujtk656B1J7hE3']);

/**
 * Returns true if the given UID is configured as a super admin.
 */
export function isSuperAdmin(uid: string | null | undefined): boolean {
  return Boolean(uid && SUPER_ADMIN_UIDS.has(uid));
}

/**
 * Returns true if the given user is the primary host (creator) of the meet.
 */
export function isMeetHost(
  meet: Pick<Meet, 'hostId'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(meet && uid && meet.hostId === uid);
}

/**
 * Returns true if the given user is assigned as a co-host of the meet.
 */
export function isMeetCoHost(
  meet: MeetAdminSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(
    meet &&
      uid &&
      Array.isArray(meet.coHostIds) &&
      meet.coHostIds.includes(uid)
  );
}

/**
 * Returns true if the given user can administer the meet (host, co-host, or super admin).
 */
export function canManageMeet(
  meet: MeetAdminSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  return (
    isMeetHost(meet, uid) ||
    isMeetCoHost(meet, uid) ||
    Boolean(meet && isSuperAdmin(uid))
  );
}

/**
 * Only the primary host or super admin can delete the meet or manage co-hosts.
 */
export function canDeleteOrAssignCoHosts(
  meet: Pick<Meet, 'hostId'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return isMeetHost(meet, uid) || Boolean(meet && isSuperAdmin(uid));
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
 * Host, super admins, and joined meet members can start scheduled matches on
 * court, return an in-progress match to the queue, and submit scores.
 * Non-members have read-only access.
 */
export function canStartAndScoreMatch(
  meet: MeetPermissionSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  return (
    canManageMeet(meet, uid) ||
    isMeetMember(meet, uid)
  );
}

/**
 * Host, co-hosts, super admins, and joined members can edit active Mahjong
 * winning hands while a meet is upcoming/live. Once a meet is completed, only
 * hosts, co-hosts, and super admins can edit winning hands.
 */
export function canEditMahjongWin(
  meet: Pick<Meet, 'hostId' | 'coHostIds' | 'participantUids' | 'status'> | null | undefined,
  uid: string | null | undefined
): boolean {
  if (!meet || !uid) return false;
  if (meet.status === 'completed') {
    return canManageMeet(meet, uid);
  }
  return canStartAndScoreMatch(meet, uid);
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
 * Meet hosts, co-hosts, and super admins can generate/add matches, delete
 * scheduled/live matches, reorder/skip the Order of Play queue, or edit
 * finalized scores. Deleting or resetting completed matches is super-admin only.
 */
export function canManageMeetMatches(
  meet: MeetAdminSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  return canManageMeet(meet, uid);
}

/**
 * Hosts, co-hosts, and super admins can delete scheduled or live matches.
 * Only a super admin can delete a completed match.
 */
export function canDeleteMatch(
  meet: MeetAdminSubject | null | undefined,
  match: Pick<Match, 'status'> | null | undefined,
  uid: string | null | undefined
): boolean {
  if (!meet || !match || !uid) return false;
  if (match.status === 'completed') {
    return isSuperAdmin(uid);
  }
  return canManageMeetMatches(meet, uid);
}

/**
 * Only a super admin can reset a completed match back to 0-0 (scheduled).
 */
export function canResetCompletedMatch(
  match: Pick<Match, 'status'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(match && match.status === 'completed' && isSuperAdmin(uid));
}

/**
 * A guest's creator or a super admin can rename a guest.
 */
export function canRenameGuest(
  guest: Pick<GuestPlayer, 'createdBy'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(guest && uid && (guest.createdBy === uid || isSuperAdmin(uid)));
}

/**
 * A guest's creator or a super admin can link an unlinked guest to any
 * registered account; any other non-anonymous registered user can link an
 * unlinked guest to themselves.
 */
export function canLinkGuestToAnyUser(
  guest: Pick<GuestPlayer, 'createdBy' | 'linkedUserId'> | null | undefined,
  uid: string | null | undefined
): boolean {
  return Boolean(
    guest &&
      uid &&
      !guest.linkedUserId &&
      (guest.createdBy === uid || isSuperAdmin(uid))
  );
}

export function canLinkGuestToSelf(
  guest: Pick<GuestPlayer, 'linkedUserId'> | null | undefined,
  uid: string | null | undefined,
  isAnonymous = false
): boolean {
  return Boolean(guest && uid && !isAnonymous && !guest.linkedUserId);
}

/**
 * A linked guest that has not yet had its history permanently transferred can
 * be unlinked by its creator, the linked user themselves, the user who created
 * the link, or a super admin.
 */
export function canUnlinkGuest(
  guest: GuestPermissionSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  if (!guest || !uid || !guest.linkedUserId || guest.historyMigratedAt) {
    return false;
  }
  return (
    isSuperAdmin(uid) ||
    guest.createdBy === uid ||
    guest.linkedUserId === uid ||
    guest.linkedBy === uid
  );
}

/**
 * A legacy linked guest whose history has not yet been transferred can have
 * its history transferred by its creator, the linked user, the linker, or a
 * super admin.
 */
export function canTransferLinkedGuestHistory(
  guest: GuestPermissionSubject | null | undefined,
  uid: string | null | undefined
): boolean {
  if (!guest || !uid || !guest.linkedUserId || guest.historyMigratedAt) {
    return false;
  }
  return (
    isSuperAdmin(uid) ||
    guest.createdBy === uid ||
    guest.linkedUserId === uid ||
    guest.linkedBy === uid
  );
}

/**
 * Allows deleting a guest when:
 * - Caller is a super admin, OR
 * - Guest is unlinked and caller created it, OR
 * - Guest's history has already been transferred (`historyMigratedAt != null`)
 *   and caller is the creator, the linked user, or the user who linked it.
 */
export function canDeleteGuest(
  guest:
    | Pick<
        GuestPlayer,
        'createdBy' | 'linkedUserId' | 'linkedBy' | 'historyMigratedAt'
      >
    | null
    | undefined,
  uid: string | null | undefined
): boolean {
  if (!guest || !uid) return false;
  if (isSuperAdmin(uid)) return true;
  if (!guest.linkedUserId && guest.createdBy === uid) return true;
  if (guest.historyMigratedAt) {
    return (
      guest.createdBy === uid ||
      guest.linkedUserId === uid ||
      guest.linkedBy === uid
    );
  }
  return false;
}

/**
 * Only a super admin can delete another user's Firestore directory profile.
 */
export function canDeleteUserProfile(
  targetUid: string | null | undefined,
  currentUid: string | null | undefined
): boolean {
  return Boolean(
    targetUid &&
      currentUid &&
      targetUid !== currentUid &&
      isSuperAdmin(currentUid)
  );
}

/**
 * Only super admins can import, flip, or delete CourtSight match analytics.
 */
export function canImportMatchAnalytics(
  uid: string | null | undefined
): boolean {
  return isSuperAdmin(uid);
}

/**
 * Only super admins can edit other players' directory profiles and sports.
 */
export function canEditAnyPlayerProfile(
  uid: string | null | undefined
): boolean {
  return isSuperAdmin(uid);
}
