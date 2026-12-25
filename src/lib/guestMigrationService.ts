import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { commitBatchOperations, type BatchOperation } from './batchUtils';
import { db } from './firebase';
import {
  buildGuestMigrationPlan,
  doesMeetReferenceGuest,
  type GuestMigrationPlan,
  type GuestMigrationTarget,
} from './guestMigration';
import { getMahjongEvents } from './mahjongService';
import { isSuperAdmin } from './permissions';
import { linkGuestToUser, markGuestHistoryMigrated } from './playerService';
import type { GuestPlayer, MahjongEvent, Match, Meet } from '../types';

export interface GuestMigrationResult {
  matchesTransferred: number;
  meetsTransferred: number;
  mahjongMeetsTransferred: number;
  mahjongEventsTransferred: number;
  conflictsSkipped: number;
  guestDeleted: boolean;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Scans Firestore for every match, meet, and Mahjong event referencing `guest`
 * and computes a full migration plan + conflict report without writing anything.
 */
export async function previewGuestHistoryTransfer(
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  targetUser: GuestMigrationTarget,
  actorUid?: string | null
): Promise<GuestMigrationPlan> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!guest.id) throw new Error('Guest ID is required.');
  if (!targetUser.uid) throw new Error('Target registered player is required.');

  const matchLegacyByName = isSuperAdmin(actorUid);

  const [teamASnap, teamBSnap, participantMeetsSnap, mahjongMeetsSnap] =
    await Promise.all([
      getDocs(
        query(
          collection(db, 'matches'),
          where('teamA.playerIds', 'array-contains', guest.id)
        )
      ),
      getDocs(
        query(
          collection(db, 'matches'),
          where('teamB.playerIds', 'array-contains', guest.id)
        )
      ),
      getDocs(
        query(
          collection(db, 'meets'),
          where('participantUids', 'array-contains', guest.id)
        )
      ),
      getDocs(query(collection(db, 'meets'), where('sport', '==', 'mahjong'))),
    ]);

  const matchById = new Map<string, Match>();
  for (const snap of [teamASnap, teamBSnap]) {
    for (const d of snap.docs) {
      if (!matchById.has(d.id)) {
        matchById.set(d.id, {
          ...(d.data() as Omit<Match, 'id'>),
          id: d.id,
        });
      }
    }
  }

  // For super admins, also scan for any ultra-legacy random `guest_*` IDs with matching name
  if (matchLegacyByName) {
    const allMatchesSnap = await getDocs(collection(db, 'matches'));
    for (const d of allMatchesSnap.docs) {
      if (matchById.has(d.id)) continue;
      matchById.set(d.id, {
        ...(d.data() as Omit<Match, 'id'>),
        id: d.id,
      });
    }
  }

  const meetById = new Map<string, Meet>();
  for (const d of participantMeetsSnap.docs) {
    meetById.set(d.id, { ...(d.data() as Omit<Meet, 'id'>), id: d.id });
  }
  for (const d of mahjongMeetsSnap.docs) {
    if (meetById.has(d.id)) continue;
    const meet: Meet = { ...(d.data() as Omit<Meet, 'id'>), id: d.id };
    if (doesMeetReferenceGuest(meet, guest, matchLegacyByName)) {
      meetById.set(d.id, meet);
    }
  }

  const candidateMeets = Array.from(meetById.values());
  const mahjongMeets = candidateMeets.filter((m) => m.sport === 'mahjong');
  const mahjongEventsByMeetId = new Map<string, MahjongEvent[]>();

  if (mahjongMeets.length > 0) {
    const fetched = await Promise.all(
      mahjongMeets.map(async (m) => ({
        meetId: m.id,
        events: await getMahjongEvents(m.id),
      }))
    );
    for (const item of fetched) {
      mahjongEventsByMeetId.set(item.meetId, item.events);
    }
  }

  return buildGuestMigrationPlan(
    Array.from(matchById.values()),
    candidateMeets,
    mahjongEventsByMeetId,
    guest,
    targetUser,
    Date.now(),
    { matchLegacyByName }
  );
}

/**
 * Executes a previously previewed guest-to-player history transfer:
 * 1. Links `guests/{guest.id}` to `targetUser` if not already linked.
 * 2. Rewrites all planned Mahjong events, meets, and matches in chunked batches.
 * 3. Marks `guests/{guest.id}` with `historyMigratedAt` & `historyMigratedBy`.
 * 4. Optionally deletes `guests/{guest.id}` immediately after transfer completes.
 */
export async function executeGuestHistoryTransfer(
  plan: GuestMigrationPlan,
  options: {
    guest: GuestPlayer;
    targetUser: GuestMigrationTarget;
    actorUid: string;
    deleteGuestAfterTransfer: boolean;
  }
): Promise<GuestMigrationResult> {
  if (!db) throw new Error('Firestore is not configured.');
  const { guest, targetUser, actorUid, deleteGuestAfterTransfer } = options;

  if (!guest.id || !targetUser.uid || !actorUid) {
    throw new Error('Guest, target player, and caller are required.');
  }

  // Step 1: Ensure the guest document is linked to targetUser so Firestore rules
  // authorize the subsequent match/meet/event migration writes.
  if (!guest.linkedUserId) {
    await linkGuestToUser(guest.id, targetUser, actorUid);
  } else if (guest.linkedUserId !== targetUser.uid) {
    throw new Error(
      `Guest "${guest.displayName}" is already linked to a different account.`
    );
  }

  // Step 2: Commit all historical record migrations in chunked Firestore batches.
  const now = Date.now();
  const ops: BatchOperation[] = [];

  for (const evUpdate of plan.mahjongEventUpdates) {
    const cleanPatch = stripUndefinedDeep(evUpdate.patch);
    ops.push((batch) =>
      batch.update(
        doc(db!, 'meets', evUpdate.meetId, 'mahjongEvents', evUpdate.eventId),
        cleanPatch
      )
    );
  }

  for (const meetUpdate of plan.meetUpdates) {
    const cleanPatch = stripUndefinedDeep({
      ...meetUpdate.patch,
      updatedAt: now,
    });
    ops.push((batch) =>
      batch.update(doc(db!, 'meets', meetUpdate.meetId), cleanPatch)
    );
  }

  for (const matchUpdate of plan.matchUpdates) {
    const cleanPatch = stripUndefinedDeep({
      teamA: matchUpdate.teamA,
      teamB: matchUpdate.teamB,
      updatedAt: now,
    });
    ops.push((batch) =>
      batch.update(doc(db!, 'matches', matchUpdate.matchId), cleanPatch)
    );
  }

  await commitBatchOperations(db, ops);

  // Step 3: Record migration completion on the guest document (unlocks deletion
  // in Firestore rules even if Step 4 is skipped or fails on a transient error).
  await markGuestHistoryMigrated(guest.id, actorUid, now);

  // Step 4: Optionally delete the guest record right away.
  let guestDeleted = false;
  if (deleteGuestAfterTransfer) {
    await deleteDoc(doc(db, 'guests', guest.id));
    guestDeleted = true;
  }

  return {
    matchesTransferred: plan.summary.matchesCount,
    meetsTransferred: plan.summary.meetsCount,
    mahjongMeetsTransferred: plan.summary.mahjongMeetsCount,
    mahjongEventsTransferred: plan.summary.mahjongEventsCount,
    conflictsSkipped: plan.summary.conflictsCount,
    guestDeleted,
  };
}

export function formatGuestTransferFeedback(
  guestName: string,
  targetUserName: string,
  result: GuestMigrationResult
): string {
  const parts: string[] = [];
  if (result.matchesTransferred > 0) {
    parts.push(
      `${result.matchesTransferred} ${
        result.matchesTransferred === 1 ? 'match' : 'matches'
      }`
    );
  }
  if (result.meetsTransferred > 0) {
    parts.push(
      `${result.meetsTransferred} ${
        result.meetsTransferred === 1 ? 'meet' : 'meets'
      }`
    );
  }

  const movedText =
    parts.length > 0
      ? `Transferred ${parts.join(' & ')} from "${guestName}" to "${targetUserName}"`
      : `Linked "${guestName}" to "${targetUserName}" (no past records needed updating)`;

  const conflictSuffix =
    result.conflictsSkipped > 0
      ? ` (${result.conflictsSkipped} conflicting ${
          result.conflictsSkipped === 1 ? 'record' : 'records'
        } skipped)`
      : '';

  const deleteSuffix = result.guestDeleted
    ? ' and removed the guest account.'
    : '. You can now safely remove the guest account anytime.';

  return `${movedText}${conflictSuffix}${deleteSuffix}`;
}
