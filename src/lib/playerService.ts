import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  buildGuestId,
  cleanDisplayName,
  normalizePlayerName,
} from './guestIdentity';
import type { GuestPlayer, Sport, UserProfile } from '../types';

function mapGuestDoc(id: string, data: Partial<GuestPlayer>): GuestPlayer {
  const displayName = cleanDisplayName(data.displayName ?? 'Guest') || 'Guest';
  const sports = Array.isArray(data.preferredSports)
    ? data.preferredSports.filter(
        (s): s is Sport => s === 'table_tennis' || s === 'tennis' || s === 'padel'
      )
    : undefined;
  return {
    id: data.id ?? id,
    displayName,
    normalizedName: data.normalizedName ?? normalizePlayerName(displayName),
    ...(sports ? { preferredSports: sports } : {}),
    createdBy: data.createdBy ?? '',
    linkedUserId: data.linkedUserId ?? null,
    linkedUserName: data.linkedUserName ?? null,
    linkedAt: data.linkedAt ?? null,
    linkedBy: data.linkedBy ?? null,
    historyMigratedAt: data.historyMigratedAt ?? null,
    historyMigratedBy: data.historyMigratedBy ?? null,
    createdAt: data.createdAt ?? 0,
    updatedAt: data.updatedAt ?? 0,
  };
}

export function subscribeRegisteredUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const list: UserProfile[] = snap.docs.map((d) => {
        const data = d.data() as Partial<UserProfile>;
        return {
          uid: data.uid ?? d.id,
          displayName: data.displayName ?? 'Player',
          email: data.email ?? null,
          isAnonymous: Boolean(data.isAnonymous),
          preferredSports: data.preferredSports ?? [],
          createdAt: data.createdAt ?? 0,
          updatedAt: data.updatedAt ?? 0,
        };
      });
      list.sort((a, b) =>
        a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: 'base',
        })
      );
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeGuests(
  onData: (guests: GuestPlayer[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'guests'),
    (snap) => {
      const list: GuestPlayer[] = snap.docs.map((d) =>
        mapGuestDoc(d.id, d.data() as Partial<GuestPlayer>)
      );
      list.sort((a, b) =>
        a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: 'base',
        })
      );
      onData(list);
    },
    (err) => onError?.(err)
  );
}

/**
 * Creates a persistent guest entry with a deterministic ID derived from the
 * normalized name, or returns the existing guest entry if one already exists.
 */
export async function createOrGetGuest(
  displayName: string,
  createdBy: string
): Promise<{ guest: GuestPlayer; alreadyExisted: boolean }> {
  if (!db) throw new Error('Firestore is not configured.');
  const cleaned = cleanDisplayName(displayName);
  if (!cleaned) {
    throw new Error('Guest name is required.');
  }

  const guestId = buildGuestId(cleaned);
  const normalizedName = normalizePlayerName(cleaned);
  const guestRef = doc(db, 'guests', guestId);
  const existingSnap = await getDoc(guestRef);

  if (existingSnap.exists()) {
    return {
      guest: mapGuestDoc(
        existingSnap.id,
        existingSnap.data() as Partial<GuestPlayer>
      ),
      alreadyExisted: true,
    };
  }

  const now = Date.now();
  const created: GuestPlayer = {
    id: guestId,
    displayName: cleaned,
    normalizedName,
    createdBy,
    linkedUserId: null,
    linkedUserName: null,
    linkedAt: null,
    linkedBy: null,
    historyMigratedAt: null,
    historyMigratedBy: null,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(guestRef, created);
  return { guest: created, alreadyExisted: false };
}

/**
 * Links an existing persistent guest profile to a registered user account so
 * all past and future match statistics combine under the registered user.
 */
export async function linkGuestToUser(
  guestId: string,
  targetUser: { uid: string; displayName: string },
  linkedBy: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!guestId) throw new Error('Guest ID is required.');
  if (!targetUser.uid) throw new Error('Registered user is required.');

  const cleanedTargetName =
    cleanDisplayName(targetUser.displayName) || 'Player';
  const now = Date.now();

  await updateDoc(doc(db, 'guests', guestId), {
    linkedUserId: targetUser.uid,
    linkedUserName: cleanedTargetName,
    linkedAt: now,
    linkedBy,
    updatedAt: now,
  });
}

/**
 * Creates/reuses a guest record for a guest name (including legacy walk-in names
 * from past matches) and links it to a registered user account.
 */
export async function linkGuestNameToUser(
  guestName: string,
  targetUser: { uid: string; displayName: string },
  linkedBy: string
): Promise<GuestPlayer> {
  const { guest } = await createOrGetGuest(guestName, linkedBy);
  await linkGuestToUser(guest.id, targetUser, linkedBy);
  const now = Date.now();
  return {
    ...guest,
    linkedUserId: targetUser.uid,
    linkedUserName: cleanDisplayName(targetUser.displayName) || 'Player',
    linkedAt: now,
    linkedBy,
    updatedAt: now,
  };
}

export async function unlinkGuest(guestId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!guestId) throw new Error('Guest ID is required.');

  await updateDoc(doc(db, 'guests', guestId), {
    linkedUserId: null,
    linkedUserName: null,
    linkedAt: null,
    linkedBy: null,
    updatedAt: Date.now(),
  });
}

export async function markGuestHistoryMigrated(
  guestId: string,
  migratedBy: string,
  migratedAt = Date.now()
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!guestId) throw new Error('Guest ID is required.');
  if (!migratedBy) throw new Error('Migrated by UID is required.');

  await updateDoc(doc(db, 'guests', guestId), {
    historyMigratedAt: migratedAt,
    historyMigratedBy: migratedBy,
    updatedAt: migratedAt,
  });
}

async function validateUniqueGuestName(
  guestId: string,
  newDisplayName: string
): Promise<{ cleaned: string; normalizedName: string }> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!guestId) throw new Error('Guest ID is required.');

  const cleaned = cleanDisplayName(newDisplayName);
  if (!cleaned) {
    throw new Error('Player name is required.');
  }
  if (cleaned.length > 60) {
    throw new Error('Player name must be 60 characters or fewer.');
  }

  const normalizedName = normalizePlayerName(cleaned);
  const dupSnap = await getDocs(
    query(collection(db, 'guests'), where('normalizedName', '==', normalizedName))
  );
  const conflict = dupSnap.docs.find((d) => d.id !== guestId);
  if (conflict) {
    const existingName =
      (conflict.data() as Partial<GuestPlayer>).displayName ?? cleaned;
    throw new Error(`Another guest named "${existingName}" already exists.`);
  }
  return { cleaned, normalizedName };
}

export async function renameGuest(
  guestId: string,
  newDisplayName: string
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');
  const { cleaned, normalizedName } = await validateUniqueGuestName(
    guestId,
    newDisplayName
  );
  await updateDoc(doc(db, 'guests', guestId), {
    displayName: cleaned,
    normalizedName,
    updatedAt: Date.now(),
  });
  return cleaned;
}

export async function adminUpdateGuestProfile(
  guestId: string,
  updates: { displayName: string; preferredSports: Sport[] }
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');
  const { cleaned, normalizedName } = await validateUniqueGuestName(
    guestId,
    updates.displayName
  );
  await updateDoc(doc(db, 'guests', guestId), {
    displayName: cleaned,
    normalizedName,
    preferredSports: Array.from(new Set(updates.preferredSports)),
    updatedAt: Date.now(),
  });
  return cleaned;
}

export async function adminUpdateUserProfile(
  uid: string,
  updates: { displayName: string; preferredSports: Sport[] }
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!uid) throw new Error('User ID is required.');
  const cleaned = cleanDisplayName(updates.displayName);
  if (!cleaned) {
    throw new Error('Player name is required.');
  }
  if (cleaned.length > 60) {
    throw new Error('Player name must be 60 characters or fewer.');
  }
  await updateDoc(doc(db, 'users', uid), {
    uid,
    displayName: cleaned,
    preferredSports: Array.from(new Set(updates.preferredSports)),
    updatedAt: Date.now(),
  });
  return cleaned;
}

export async function deleteGuest(guestId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await deleteDoc(doc(db, 'guests', guestId));
}

export async function deleteUserProfile(uid: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!uid) throw new Error('User ID is required.');
  await deleteDoc(doc(db, 'users', uid));
}
