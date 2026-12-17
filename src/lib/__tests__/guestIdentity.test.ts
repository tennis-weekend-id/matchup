import { describe, expect, it } from 'vitest';
import {
  buildGuestId,
  buildGuestLinkMap,
  buildPlayerDirectory,
  buildUserNameMap,
  cleanDisplayName,
  getLeaderboardPlayerKey,
  normalizePlayerName,
  resolveLeaderboardIdentity,
} from '../guestIdentity';
import type { GuestPlayer, UserProfile } from '../../types';

describe('guestIdentity', () => {
  it('normalizes casing and extra whitespace to produce the exact same guest ID', () => {
    const id1 = buildGuestId('Budi Santoso');
    const id2 = buildGuestId('  budi   santoso  ');
    const id3 = buildGuestId('BUDI SANTOSO');

    expect(id1).toBe(id2);
    expect(id2).toBe(id3);
    expect(id1.startsWith('guest_')).toBe(true);
  });

  it('produces distinct IDs for different names including non-ASCII names', () => {
    const idA = buildGuestId('Alex');
    const idB = buildGuestId('Alex!');
    const idC = buildGuestId('张三');
    const idD = buildGuestId('李四');

    expect(idA).not.toBe(idB);
    expect(idC).not.toBe(idD);
    expect(idC.startsWith('guest_')).toBe(true);
    expect(idD.startsWith('guest_')).toBe(true);
  });

  it('throws on blank guest names', () => {
    expect(() => buildGuestId('   ')).toThrow('Guest name is required.');
    expect(cleanDisplayName('  John   Doe ')).toBe('John Doe');
    expect(normalizePlayerName('  John   Doe ')).toBe('john doe');
  });

  it('maps legacy random guest IDs with the same name to one leaderboard key while keeping registered UIDs distinct', () => {
    const legacy1 = getLeaderboardPlayerKey('guest_1111aaaa', 'Budi');
    const legacy2 = getLeaderboardPlayerKey('guest_2222bbbb', '  budi ');
    const persistent = getLeaderboardPlayerKey(buildGuestId('Budi'), 'Budi');

    expect(legacy1).toBe(persistent);
    expect(legacy2).toBe(persistent);

    const reg1 = getLeaderboardPlayerKey('uid_user_1', 'Budi');
    const reg2 = getLeaderboardPlayerKey('uid_user_2', 'Budi');
    expect(reg1).toBe('uid_user_1');
    expect(reg2).toBe('uid_user_2');
    expect(reg1).not.toBe(persistent);
  });

  it('combines registered users, anonymous users, and persistent guests into a sorted directory', () => {
    const users: UserProfile[] = [
      {
        uid: 'u2',
        displayName: 'Charlie',
        email: 'charlie@example.com',
        isAnonymous: false,
        preferredSports: ['padel'],
        createdAt: 200,
        updatedAt: 200,
      },
      {
        uid: 'u1',
        displayName: 'Alex',
        email: 'alex@example.com',
        isAnonymous: false,
        preferredSports: ['tennis'],
        createdAt: 100,
        updatedAt: 100,
      },
      {
        uid: 'anon1',
        displayName: 'Dana',
        email: null,
        isAnonymous: true,
        preferredSports: [],
        createdAt: 300,
        updatedAt: 300,
      },
    ];

    const guests: GuestPlayer[] = [
      {
        id: buildGuestId('Budi'),
        displayName: 'Budi',
        normalizedName: 'budi',
        createdBy: 'u1',
        createdAt: 150,
        updatedAt: 150,
      },
      {
        id: buildGuestId('Alex'),
        displayName: 'Alex',
        normalizedName: 'alex',
        createdBy: 'u1',
        createdAt: 250,
        updatedAt: 250,
      },
    ];

    const directory = buildPlayerDirectory(users, guests);
    expect(directory.map((d) => `${d.displayName}:${d.kind}:${d.isGuestWalkIn}`)).toEqual([
      'Alex:registered:false',
      'Alex:guest:true',
      'Budi:guest:true',
      'Charlie:registered:false',
      'Dana:guest:false',
    ]);
  });

  it('resolves linked guests to registered accounts and supports hiding linked guests in participant picker', () => {
    const users: UserProfile[] = [
      {
        uid: 'uid_budi',
        displayName: 'Budi Santoso',
        email: 'budi@example.com',
        isAnonymous: false,
        preferredSports: ['padel'],
        createdAt: 100,
        updatedAt: 100,
      },
    ];
    const guests: GuestPlayer[] = [
      {
        id: buildGuestId('Budi'),
        displayName: 'Budi',
        normalizedName: 'budi',
        createdBy: 'host1',
        linkedUserId: 'uid_budi',
        linkedUserName: 'Budi Old Name',
        createdAt: 50,
        updatedAt: 120,
      },
      {
        id: buildGuestId('Siti'),
        displayName: 'Siti',
        normalizedName: 'siti',
        preferredSports: ['tennis', 'padel'],
        createdBy: 'host1',
        linkedUserId: null,
        createdAt: 60,
        updatedAt: 60,
      },
    ];

    const guestLinks = buildGuestLinkMap(guests, users);
    const resolvedLegacy = resolveLeaderboardIdentity(
      'guest_oldrandom',
      '  budi ',
      guestLinks
    );
    expect(resolvedLegacy).toEqual({
      canonicalId: 'uid_budi',
      displayName: 'Budi Santoso',
      isWalkInGuest: false,
      wasLinkedFromGuest: true,
    });

    const pickerDirectory = buildPlayerDirectory(users, guests, {
      hideLinkedGuests: true,
    });
    expect(pickerDirectory.map((p) => p.id)).toEqual([
      'uid_budi',
      buildGuestId('Siti'),
    ]);
    expect(pickerDirectory[0].linkedGuestNames).toEqual(['Budi']);
    expect(pickerDirectory[1].preferredSports).toEqual(['tennis', 'padel']);

    const userNames = buildUserNameMap(users);
    expect(
      resolveLeaderboardIdentity(
        'uid_budi',
        'Budi Old Name',
        guestLinks,
        undefined,
        userNames
      )
    ).toEqual({
      canonicalId: 'uid_budi',
      displayName: 'Budi Santoso',
      isWalkInGuest: false,
      wasLinkedFromGuest: false,
    });
  });
});
