import type {
  GuestLinkTarget,
  GuestPlayer,
  PlayerDirectoryEntry,
  UserProfile,
} from '../types';

export function cleanDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function normalizePlayerName(name: string): string {
  return cleanDisplayName(name).toLowerCase();
}

function fnv1aHashHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function isWalkInGuestId(playerId: string): boolean {
  return playerId.startsWith('guest_');
}

/**
 * Generates a deterministic guest ID from a guest's normalized name so that
 * guests with the same name (case/whitespace-insensitive) always share the same ID.
 */
export function buildGuestId(displayName: string): string {
  const normalized = normalizePlayerName(displayName);
  if (!normalized) {
    throw new Error('Guest name is required.');
  }

  const slug = normalized
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const hash = fnv1aHashHex(normalized);
  return slug ? `guest_${slug}_${hash}` : `guest_${hash}`;
}

/**
 * Builds a lookup map from guest IDs (both stored IDs and canonical name-derived IDs)
 * to their linked registered user account.
 */
export function buildGuestLinkMap(
  guests: GuestPlayer[],
  users?: UserProfile[]
): Map<string, GuestLinkTarget> {
  const userNameByUid = new Map<string, string>();
  if (users) {
    for (const user of users) {
      if (user.uid) {
        const cleaned = cleanDisplayName(user.displayName);
        if (cleaned) userNameByUid.set(user.uid, cleaned);
      }
    }
  }

  const linkMap = new Map<string, GuestLinkTarget>();
  for (const guest of guests) {
    if (!guest.linkedUserId) continue;
    const resolvedName =
      userNameByUid.get(guest.linkedUserId) ||
      cleanDisplayName(guest.linkedUserName ?? '') ||
      cleanDisplayName(guest.displayName) ||
      'Player';

    const target: GuestLinkTarget = {
      userId: guest.linkedUserId,
      displayName: resolvedName,
    };

    if (guest.id) {
      linkMap.set(guest.id, target);
    }
    const cleanedGuestName = cleanDisplayName(guest.displayName);
    if (cleanedGuestName) {
      linkMap.set(buildGuestId(cleanedGuestName), target);
    }
  }

  return linkMap;
}

/**
 * Resolves the canonical leaderboard aggregation key for a player.
 * - Registered / Firebase Auth users aggregate strictly by their UID.
 * - Walk-in guests (`guest_*`) aggregate by their deterministic normalized-name
 *   guest ID, and if that guest is linked to a registered account, resolve directly
 *   to the registered user's UID.
 */
export function getLeaderboardPlayerKey(
  playerId: string,
  displayName: string,
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>
): string {
  if (!isWalkInGuestId(playerId)) {
    return playerId;
  }

  const directLink = guestLinks?.get(playerId);
  if (directLink) {
    return directLink.userId;
  }

  const normalized = normalizePlayerName(displayName);
  if (!normalized) {
    return playerId;
  }

  const canonicalGuestId = buildGuestId(displayName);
  const canonicalLink = guestLinks?.get(canonicalGuestId);
  if (canonicalLink) {
    return canonicalLink.userId;
  }

  return canonicalGuestId;
}

/**
 * Builds a lookup map from guest document IDs to their latest cleaned display
 * name so renamed guests reflect across leaderboards and stats.
 */
export function buildGuestNameMap(
  guests: readonly Pick<GuestPlayer, 'id' | 'displayName'>[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const guest of guests) {
    if (!guest.id) continue;
    const cleaned = cleanDisplayName(guest.displayName);
    if (cleaned) {
      map.set(guest.id, cleaned);
    }
  }
  return map;
}

/**
 * Builds a lookup map from registered user UIDs to their latest cleaned display
 * name so profile renames reflect across leaderboards, stats, and exports.
 */
export function buildUserNameMap(
  users: readonly Pick<UserProfile, 'uid' | 'displayName'>[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const user of users) {
    if (!user.uid) continue;
    const cleaned = cleanDisplayName(user.displayName);
    if (cleaned) {
      map.set(user.uid, cleaned);
    }
  }
  return map;
}

export function resolveLeaderboardIdentity(
  playerId: string,
  displayName: string,
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>,
  guestNames?: ReadonlyMap<string, string>,
  userNames?: ReadonlyMap<string, string>
): {
  canonicalId: string;
  displayName: string;
  isWalkInGuest: boolean;
  wasLinkedFromGuest: boolean;
} {
  const cleanedName = cleanDisplayName(displayName) || 'Player';
  if (!isWalkInGuestId(playerId)) {
    return {
      canonicalId: playerId,
      displayName: userNames?.get(playerId) || cleanedName,
      isWalkInGuest: false,
      wasLinkedFromGuest: false,
    };
  }

  const directLink = guestLinks?.get(playerId);
  if (directLink) {
    return {
      canonicalId: directLink.userId,
      displayName: directLink.displayName,
      isWalkInGuest: false,
      wasLinkedFromGuest: true,
    };
  }

  const renamedGuestName = guestNames?.get(playerId);
  if (renamedGuestName) {
    return {
      canonicalId: playerId,
      displayName: renamedGuestName,
      isWalkInGuest: true,
      wasLinkedFromGuest: false,
    };
  }

  const normalized = normalizePlayerName(cleanedName);
  const canonicalGuestId = normalized ? buildGuestId(cleanedName) : playerId;
  const canonicalLink = guestLinks?.get(canonicalGuestId);
  if (canonicalLink) {
    return {
      canonicalId: canonicalLink.userId,
      displayName: canonicalLink.displayName,
      isWalkInGuest: false,
      wasLinkedFromGuest: true,
    };
  }

  return {
    canonicalId: canonicalGuestId,
    displayName: guestNames?.get(canonicalGuestId) ?? cleanedName,
    isWalkInGuest: true,
    wasLinkedFromGuest: false,
  };
}

/**
 * Combines registered/auth users and persistent walk-in guests into a unified,
 * sorted directory list for browsing and selecting meet participants.
 */
export function buildPlayerDirectory(
  users: UserProfile[],
  guests: GuestPlayer[],
  options?: { hideLinkedGuests?: boolean }
): PlayerDirectoryEntry[] {
  const hideLinkedGuests = options?.hideLinkedGuests ?? false;
  const entries: PlayerDirectoryEntry[] = [];
  const seenIds = new Set<string>();

  const userNameByUid = new Map<string, string>();
  for (const user of users) {
    if (user.uid) {
      userNameByUid.set(
        user.uid,
        cleanDisplayName(user.displayName) || 'Player'
      );
    }
  }

  const linkedGuestNamesByUid = new Map<string, string[]>();
  for (const guest of guests) {
    if (!guest.linkedUserId) continue;
    const gName = cleanDisplayName(guest.displayName);
    if (!gName) continue;
    const list = linkedGuestNamesByUid.get(guest.linkedUserId) ?? [];
    if (!list.includes(gName)) {
      list.push(gName);
      linkedGuestNamesByUid.set(guest.linkedUserId, list);
    }
  }

  for (const user of users) {
    if (!user.uid || seenIds.has(user.uid)) continue;
    seenIds.add(user.uid);
    entries.push({
      id: user.uid,
      displayName: cleanDisplayName(user.displayName) || 'Player',
      kind: user.isAnonymous ? 'guest' : 'registered',
      isGuestWalkIn: false,
      email: user.email ?? null,
      preferredSports: user.preferredSports ?? [],
      isAnonymousAuth: Boolean(user.isAnonymous),
      linkedGuestNames: linkedGuestNamesByUid.get(user.uid) ?? [],
      createdAt: user.createdAt ?? 0,
    });
  }

  for (const guest of guests) {
    if (!guest.id || seenIds.has(guest.id)) continue;
    if (hideLinkedGuests && guest.linkedUserId) continue;
    seenIds.add(guest.id);
    const resolvedLinkedName = guest.linkedUserId
      ? userNameByUid.get(guest.linkedUserId) ||
        cleanDisplayName(guest.linkedUserName ?? '') ||
        null
      : null;

    entries.push({
      id: guest.id,
      displayName: cleanDisplayName(guest.displayName) || 'Guest',
      kind: 'guest',
      isGuestWalkIn: true,
      preferredSports: guest.preferredSports ?? [],
      isAnonymousAuth: false,
      createdBy: guest.createdBy,
      linkedUserId: guest.linkedUserId ?? null,
      linkedUserName: resolvedLinkedName,
      historyMigratedAt: guest.historyMigratedAt ?? null,
      createdAt: guest.createdAt ?? 0,
    });
  }

  entries.sort((a, b) => {
    const nameDiff = a.displayName.localeCompare(b.displayName, undefined, {
      sensitivity: 'base',
    });
    if (nameDiff !== 0) return nameDiff;
    if (a.kind !== b.kind) return a.kind === 'registered' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  return entries;
}
