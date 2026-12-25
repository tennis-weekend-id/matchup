import { describe, expect, it } from 'vitest';
import {
  canDeleteGuest,
  canDeleteMatch,
  canDeleteOrAssignCoHosts,
  canDeleteUserProfile,
  canEditAnyPlayerProfile,
  canEditMahjongWin,
  canImportMatchAnalytics,
  canLinkGuestToAnyUser,
  canLinkGuestToSelf,
  canManageMeet,
  canManageMeetMatches,
  canRenameGuest,
  canResetCompletedMatch,
  canSelfJoinOrLeaveMeet,
  canStartAndScoreMatch,
  canTransferLinkedGuestHistory,
  canUnlinkGuest,
  isMeetCoHost,
  isMeetHost,
  isMeetMember,
  isMeetRosterLocked,
  isSuperAdmin,
} from '../permissions';

describe('meet match permissions', () => {
  const meet = {
    hostId: 'andy-uid',
    participantUids: ['andy-uid', 'budi-uid', 'citra-uid'],
  };

  it('grants host full meet and match management rights', () => {
    expect(isMeetHost(meet, 'andy-uid')).toBe(true);
    expect(isMeetMember(meet, 'andy-uid')).toBe(true);
    expect(canStartAndScoreMatch(meet, 'andy-uid')).toBe(true);
    expect(canManageMeetMatches(meet, 'andy-uid')).toBe(true);
  });

  it('allows joined members to start matches and enter scores, but not generate or delete', () => {
    expect(isMeetHost(meet, 'budi-uid')).toBe(false);
    expect(isMeetMember(meet, 'budi-uid')).toBe(true);
    expect(canStartAndScoreMatch(meet, 'budi-uid')).toBe(true);
    expect(canManageMeetMatches(meet, 'budi-uid')).toBe(false);
  });

  it('allows host to start/score even if host is not on participantUids', () => {
    const spectatorHostMeet = {
      hostId: 'andy-uid',
      participantUids: ['budi-uid'],
    };
    expect(isMeetHost(spectatorHostMeet, 'andy-uid')).toBe(true);
    expect(isMeetMember(spectatorHostMeet, 'andy-uid')).toBe(false);
    expect(canStartAndScoreMatch(spectatorHostMeet, 'andy-uid')).toBe(true);
    expect(canManageMeetMatches(spectatorHostMeet, 'andy-uid')).toBe(true);
  });

  it('denies non-members from starting matches, entering scores, or managing matches', () => {
    expect(isMeetHost(meet, 'stranger-uid')).toBe(false);
    expect(isMeetMember(meet, 'stranger-uid')).toBe(false);
    expect(canStartAndScoreMatch(meet, 'stranger-uid')).toBe(false);
    expect(canManageMeetMatches(meet, 'stranger-uid')).toBe(false);
    expect(canStartAndScoreMatch(meet, null)).toBe(false);
    expect(canStartAndScoreMatch(null, 'andy-uid')).toBe(false);
  });

  it('locks self-join and self-leave when a meet is completed', () => {
    expect(isMeetRosterLocked({ status: 'upcoming' })).toBe(false);
    expect(isMeetRosterLocked({ status: 'live' })).toBe(false);
    expect(isMeetRosterLocked({ status: 'completed' })).toBe(true);
    expect(isMeetRosterLocked(null)).toBe(false);

    expect(canSelfJoinOrLeaveMeet({ status: 'upcoming' }, 'budi-uid')).toBe(true);
    expect(canSelfJoinOrLeaveMeet({ status: 'live' }, 'budi-uid')).toBe(true);
    expect(canSelfJoinOrLeaveMeet({ status: 'completed' }, 'budi-uid')).toBe(false);
    expect(canSelfJoinOrLeaveMeet({ status: 'upcoming' }, null)).toBe(false);
  });
});

describe('guest directory permissions', () => {
  const unlinkedGuest = {
    createdBy: 'andy-uid',
    linkedUserId: null,
    linkedBy: null,
  };

  const linkedGuest = {
    createdBy: 'andy-uid',
    linkedUserId: 'budi-uid',
    linkedBy: 'citra-uid',
    historyMigratedAt: null,
  };

  const migratedGuest = {
    createdBy: 'andy-uid',
    linkedUserId: 'budi-uid',
    linkedBy: 'citra-uid',
    historyMigratedAt: 1700000000000,
  };

  it('allows only creator to link unlinked guest to any user or delete it', () => {
    expect(canLinkGuestToAnyUser(unlinkedGuest, 'andy-uid')).toBe(true);
    expect(canLinkGuestToAnyUser(unlinkedGuest, 'budi-uid')).toBe(false);
    expect(canDeleteGuest(unlinkedGuest, 'andy-uid')).toBe(true);
    expect(canDeleteGuest(unlinkedGuest, 'budi-uid')).toBe(false);
  });

  it('allows registered non-creators to link an unlinked guest to themselves', () => {
    expect(canLinkGuestToSelf(unlinkedGuest, 'budi-uid', false)).toBe(true);
    expect(canLinkGuestToSelf(unlinkedGuest, 'budi-uid', true)).toBe(false);
    expect(canLinkGuestToSelf(linkedGuest, 'budi-uid', false)).toBe(false);
  });

  it('allows creator, linked user, or linker to unlink or transfer a legacy linked guest, and blocks deletion until migrated', () => {
    expect(canUnlinkGuest(linkedGuest, 'andy-uid')).toBe(true);
    expect(canUnlinkGuest(linkedGuest, 'budi-uid')).toBe(true);
    expect(canUnlinkGuest(linkedGuest, 'citra-uid')).toBe(true);
    expect(canUnlinkGuest(linkedGuest, 'stranger-uid')).toBe(false);
    expect(canUnlinkGuest(unlinkedGuest, 'andy-uid')).toBe(false);

    expect(canTransferLinkedGuestHistory(linkedGuest, 'andy-uid')).toBe(true);
    expect(canTransferLinkedGuestHistory(linkedGuest, 'budi-uid')).toBe(true);
    expect(canTransferLinkedGuestHistory(linkedGuest, 'citra-uid')).toBe(true);
    expect(canTransferLinkedGuestHistory(linkedGuest, 'stranger-uid')).toBe(false);
    expect(canTransferLinkedGuestHistory(unlinkedGuest, 'andy-uid')).toBe(false);

    expect(canDeleteGuest(linkedGuest, 'andy-uid')).toBe(false);
    expect(canDeleteGuest(linkedGuest, 'budi-uid')).toBe(false);
  });

  it('allows creator, linked user, or linker to delete a history-migrated guest and disallows unlinking it', () => {
    expect(canDeleteGuest(migratedGuest, 'andy-uid')).toBe(true);
    expect(canDeleteGuest(migratedGuest, 'budi-uid')).toBe(true);
    expect(canDeleteGuest(migratedGuest, 'citra-uid')).toBe(true);
    expect(canDeleteGuest(migratedGuest, 'stranger-uid')).toBe(false);

    expect(canUnlinkGuest(migratedGuest, 'andy-uid')).toBe(false);
    expect(canUnlinkGuest(migratedGuest, 'budi-uid')).toBe(false);
    expect(canTransferLinkedGuestHistory(migratedGuest, 'andy-uid')).toBe(false);
  });
});

describe('super admin permissions', () => {
  const superAdminUid = '6Y5diCvRaRWB4Kujtk656B1J7hE3';
  const meet = {
    hostId: 'andy-uid',
    participantUids: ['budi-uid'],
  };
  const linkedGuest = {
    createdBy: 'andy-uid',
    linkedUserId: 'budi-uid',
    linkedBy: 'citra-uid',
  };
  const unlinkedGuest = {
    createdBy: 'andy-uid',
    linkedUserId: null,
    linkedBy: null,
  };

  it('recognizes configured super admin UID and grants full meet/match control without changing host identity', () => {
    expect(isSuperAdmin(superAdminUid)).toBe(true);
    expect(isSuperAdmin('andy-uid')).toBe(false);
    expect(isMeetHost(meet, superAdminUid)).toBe(false);
    expect(canManageMeet(meet, superAdminUid)).toBe(true);
    expect(canManageMeetMatches(meet, superAdminUid)).toBe(true);
    expect(canStartAndScoreMatch(meet, superAdminUid)).toBe(true);
    expect(canManageMeet(null, superAdminUid)).toBe(false);
  });

  it('allows super admin to manage any guest and delete other user profiles', () => {
    expect(canDeleteGuest(unlinkedGuest, superAdminUid)).toBe(true);
    expect(canDeleteGuest(linkedGuest, superAdminUid)).toBe(true);
    expect(canUnlinkGuest(linkedGuest, superAdminUid)).toBe(true);
    expect(canLinkGuestToAnyUser(unlinkedGuest, superAdminUid)).toBe(true);
    expect(canDeleteUserProfile('andy-uid', superAdminUid)).toBe(true);
    expect(canDeleteUserProfile(superAdminUid, superAdminUid)).toBe(false);
    expect(canDeleteUserProfile('budi-uid', 'andy-uid')).toBe(false);
    expect(canEditAnyPlayerProfile(superAdminUid)).toBe(true);
    expect(canEditAnyPlayerProfile('andy-uid')).toBe(false);
  });

  it('allows only super admin to delete or reset completed matches', () => {
    const meetWithCoHost = {
      hostId: 'andy-uid',
      coHostIds: ['citra-uid'],
      participantUids: ['andy-uid', 'budi-uid', 'citra-uid'],
    };
    const scheduled = { status: 'scheduled' as const };
    const inProgress = { status: 'in_progress' as const };
    const completed = { status: 'completed' as const };

    // Scheduled / in-progress match deletion: host, co-host, and super admin allowed
    expect(canDeleteMatch(meetWithCoHost, scheduled, 'andy-uid')).toBe(true);
    expect(canDeleteMatch(meetWithCoHost, inProgress, 'citra-uid')).toBe(true);
    expect(canDeleteMatch(meetWithCoHost, scheduled, superAdminUid)).toBe(true);
    expect(canDeleteMatch(meetWithCoHost, scheduled, 'budi-uid')).toBe(false);
    expect(canDeleteMatch(meetWithCoHost, scheduled, 'stranger-uid')).toBe(false);

    // Completed match deletion: super admin ONLY
    expect(canDeleteMatch(meetWithCoHost, completed, superAdminUid)).toBe(true);
    expect(canDeleteMatch(meetWithCoHost, completed, 'andy-uid')).toBe(false);
    expect(canDeleteMatch(meetWithCoHost, completed, 'citra-uid')).toBe(false);
    expect(canDeleteMatch(meetWithCoHost, completed, 'budi-uid')).toBe(false);
    expect(canDeleteMatch(meetWithCoHost, completed, 'stranger-uid')).toBe(false);
    expect(canDeleteMatch(null, completed, superAdminUid)).toBe(false);
    expect(canDeleteMatch(meetWithCoHost, null, superAdminUid)).toBe(false);
    expect(canDeleteMatch(meetWithCoHost, completed, null)).toBe(false);

    // Completed match reset to 0-0: super admin ONLY, and only when completed
    expect(canResetCompletedMatch(completed, superAdminUid)).toBe(true);
    expect(canResetCompletedMatch(completed, 'andy-uid')).toBe(false);
    expect(canResetCompletedMatch(completed, 'citra-uid')).toBe(false);
    expect(canResetCompletedMatch(completed, 'budi-uid')).toBe(false);
    expect(canResetCompletedMatch(completed, null)).toBe(false);
    expect(canResetCompletedMatch(scheduled, superAdminUid)).toBe(false);
    expect(canResetCompletedMatch(inProgress, superAdminUid)).toBe(false);
    expect(canResetCompletedMatch(null, superAdminUid)).toBe(false);
  });
});

describe('co-host and guest rename permissions', () => {
  const meetWithCoHost = {
    hostId: 'andy-uid',
    coHostIds: ['citra-uid'],
    participantUids: ['andy-uid', 'budi-uid', 'citra-uid'],
  };

  it('grants co-host match and meet management rights without allowing meet deletion or co-host assignment', () => {
    expect(isMeetCoHost(meetWithCoHost, 'citra-uid')).toBe(true);
    expect(isMeetCoHost(meetWithCoHost, 'budi-uid')).toBe(false);
    expect(canManageMeet(meetWithCoHost, 'citra-uid')).toBe(true);
    expect(canManageMeetMatches(meetWithCoHost, 'citra-uid')).toBe(true);
    expect(canStartAndScoreMatch(meetWithCoHost, 'citra-uid')).toBe(true);
    expect(canDeleteOrAssignCoHosts(meetWithCoHost, 'citra-uid')).toBe(false);
    expect(canDeleteOrAssignCoHosts(meetWithCoHost, 'andy-uid')).toBe(true);
  });

  it('allows guest creator or super admin to rename a guest', () => {
    const guest = { createdBy: 'andy-uid' };
    expect(canRenameGuest(guest, 'andy-uid')).toBe(true);
    expect(canRenameGuest(guest, '6Y5diCvRaRWB4Kujtk656B1J7hE3')).toBe(true);
    expect(canRenameGuest(guest, 'budi-uid')).toBe(false);
    expect(canRenameGuest(null, 'andy-uid')).toBe(false);
  });

  it('allows only super admin to import or remove CourtSight match analytics', () => {
    expect(canImportMatchAnalytics('6Y5diCvRaRWB4Kujtk656B1J7hE3')).toBe(true);
    expect(canImportMatchAnalytics('andy-uid')).toBe(false);
    expect(canImportMatchAnalytics(null)).toBe(false);
  });

  it('controls Mahjong winning hand editing across active and completed meets', () => {
    const superAdminUid = '6Y5diCvRaRWB4Kujtk656B1J7hE3';
    const liveMeet = {
      ...meetWithCoHost,
      status: 'live' as const,
    };
    const completedMeet = {
      ...meetWithCoHost,
      status: 'completed' as const,
    };

    // Active meet: host, co-host, super admin, and joined members can edit; strangers cannot
    expect(canEditMahjongWin(liveMeet, 'andy-uid')).toBe(true);
    expect(canEditMahjongWin(liveMeet, 'citra-uid')).toBe(true);
    expect(canEditMahjongWin(liveMeet, 'budi-uid')).toBe(true);
    expect(canEditMahjongWin(liveMeet, superAdminUid)).toBe(true);
    expect(canEditMahjongWin(liveMeet, 'stranger-uid')).toBe(false);
    expect(canEditMahjongWin(liveMeet, null)).toBe(false);

    // Completed meet: only host, co-host, and super admin can edit
    expect(canEditMahjongWin(completedMeet, 'andy-uid')).toBe(true);
    expect(canEditMahjongWin(completedMeet, 'citra-uid')).toBe(true);
    expect(canEditMahjongWin(completedMeet, superAdminUid)).toBe(true);
    expect(canEditMahjongWin(completedMeet, 'budi-uid')).toBe(false);
    expect(canEditMahjongWin(completedMeet, 'stranger-uid')).toBe(false);
    expect(canEditMahjongWin(null, 'andy-uid')).toBe(false);
  });
});
