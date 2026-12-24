import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { commitBatchOperations, type BatchOperation } from './batchUtils';
import { db } from './firebase';
import { buildGuestId, cleanDisplayName } from './guestIdentity';
import { toggleFlagInList } from './participantFlags';
import { createOrGetGuest } from './playerService';
import { buildStartsAtMs } from './sports';
import { resolveMeetMahjongConfig } from './mahjong';
import { closeVirtualRoomOnWorker } from './mahjongVirtualService';
import type {
  CourtBooking,
  MahjongConfig,
  Match,
  Meet,
  MeetStatus,
  Participant,
  ScoringPresetId,
  Sport,
} from '../types';

export interface ParticipantInput {
  id: string;
  displayName: string;
  isGuestWalkIn: boolean;
}

export interface MeetEditableFields {
  title: string;
  clubName: string;
  sport: Sport;
  scoringPresetId: ScoringPresetId;
  padelGoldenPoint?: boolean;
  padelTiebreak?: boolean;
  padelTargetPoints?: number;
  mahjongConfig?: MahjongConfig;
  date: string;
  startHour: number;
  durationHours: 1 | 2 | 3 | 4;
  maxPlayers: number;
  courtBookings?: CourtBooking[];
}

export interface CreateMeetInput extends MeetEditableFields {
  autoJoinHost: boolean;
  initialParticipants?: ParticipantInput[];
}

export type UpdateMeetInput = MeetEditableFields;

export interface ValidatedMeetFields {
  title: string;
  clubName: string;
  startHour: number;
  durationHours: 1 | 2 | 3 | 4;
  maxPlayers: number;
  startsAtMs: number;
  courtBookings: CourtBooking[];
}

export function sanitizeAndValidateCourtBookings(
  bookings?: readonly CourtBooking[]
): CourtBooking[] {
  if (!bookings || bookings.length === 0) return [];
  if (bookings.length > 16) {
    throw new Error('At most 16 court bookings can be added per meet.');
  }

  return bookings.map((b, idx) => {
    const courtLabel = b.courtLabel.trim();
    if (!courtLabel) {
      throw new Error('Each booked court must have a court name or number.');
    }
    if (courtLabel.length > 40) {
      throw new Error('Court label must be 40 characters or fewer.');
    }

    const startHour = Math.trunc(b.startHour);
    if (!Number.isInteger(startHour) || startHour < 0 || startHour > 23) {
      throw new Error(
        `Court "${courtLabel}" start time must be a whole hour between 00:00 and 23:00.`
      );
    }

    const durationHours = Math.trunc(b.durationHours);
    if (
      !Number.isInteger(durationHours) ||
      durationHours < 1 ||
      durationHours > 12
    ) {
      throw new Error(
        `Court "${courtLabel}" duration must be between 1 and 12 hours.`
      );
    }

    return {
      id: b.id?.trim() || `cb-${idx + 1}`,
      courtLabel,
      startHour,
      durationHours,
    };
  });
}

export function validateMeetFields(
  input: Pick<
    MeetEditableFields,
    | 'title'
    | 'clubName'
    | 'date'
    | 'startHour'
    | 'durationHours'
    | 'maxPlayers'
    | 'courtBookings'
  >
): ValidatedMeetFields {
  const title = input.title.trim();
  const clubName = input.clubName.trim();
  if (!title) throw new Error('Meet title is required.');
  if (!clubName) throw new Error('Club or venue name is required.');
  if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error('A valid meet date is required.');
  }

  const startHour = Math.trunc(input.startHour);
  if (!Number.isInteger(startHour) || startHour < 0 || startHour > 23) {
    throw new Error('Start time must be a whole hour between 00:00 and 23:00.');
  }

  const durationHours = input.durationHours;
  if (![1, 2, 3, 4].includes(durationHours)) {
    throw new Error('Duration must be 1, 2, 3, or 4 hours.');
  }

  const maxPlayers = Math.trunc(input.maxPlayers);
  if (maxPlayers < 2 || maxPlayers > 32) {
    throw new Error('Max player capacity must be between 2 and 32.');
  }

  const courtBookings = sanitizeAndValidateCourtBookings(input.courtBookings);

  return {
    title,
    clubName,
    startHour,
    durationHours,
    maxPlayers,
    startsAtMs: buildStartsAtMs(input.date, startHour),
    courtBookings,
  };
}

export function buildInitialParticipants(
  host: { uid: string; displayName: string },
  autoJoinHost: boolean,
  initialParticipants: ParticipantInput[] = [],
  now = Date.now()
): Participant[] {
  const result: Participant[] = [];
  const seenIds = new Set<string>();

  if (autoJoinHost && host.uid) {
    const cleanedHost = cleanDisplayName(host.displayName) || 'Host';
    seenIds.add(host.uid);
    result.push({
      id: host.uid,
      displayName: cleanedHost,
      isGuestWalkIn: false,
      joinedAt: now,
    });
  }

  for (const item of initialParticipants) {
    const cleanedName = cleanDisplayName(item.displayName);
    if (!item.id || !cleanedName || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    result.push({
      id: item.id,
      displayName: cleanedName,
      isGuestWalkIn: Boolean(item.isGuestWalkIn),
      joinedAt: now + result.length,
    });
  }

  return result;
}

export function splitRoster(meet: Pick<Meet, 'participants' | 'maxPlayers'>): {
  joined: Participant[];
  waitlist: Participant[];
} {
  const sorted = [...(meet.participants ?? [])].sort(
    (a, b) => a.joinedAt - b.joinedAt
  );
  return {
    joined: sorted.slice(0, meet.maxPlayers),
    waitlist: sorted.slice(meet.maxPlayers),
  };
}

/**
 * Determines which waitlisted participant (if any) will be automatically promoted
 * into the joined roster when `removedUid` leaves or is removed.
 */
export function detectWaitlistPromotion(
  participants: readonly Participant[],
  maxPlayers: number,
  removedUid: string
): Participant | null {
  const sorted = [...participants].sort((a, b) => a.joinedAt - b.joinedAt);
  const removedIdx = sorted.findIndex((p) => p.id === removedUid);
  if (removedIdx === -1 || removedIdx >= maxPlayers) {
    return null;
  }
  return sorted[maxPlayers] ?? null;
}

export interface SnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export function subscribeMeets(
  onData: (meets: Meet[], meta: SnapshotMeta) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([], { fromCache: false, hasPendingWrites: false });
    return () => {};
  }

  return onSnapshot(
    collection(db, 'meets'),
    { includeMetadataChanges: true },
    (snap) => {
      const list: Meet[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<Meet, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => b.startsAtMs - a.startsAtMs);
      onData(list, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (err) => onError?.(err)
  );
}

export function subscribeMeet(
  meetId: string,
  onData: (meet: Meet | null, meta: SnapshotMeta) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !meetId) {
    onData(null, { fromCache: false, hasPendingWrites: false });
    return () => {};
  }

  return onSnapshot(
    doc(db, 'meets', meetId),
    { includeMetadataChanges: true },
    (snap) => {
      const meta: SnapshotMeta = {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      };
      if (!snap.exists()) {
        onData(null, meta);
        return;
      }
      onData({ ...(snap.data() as Omit<Meet, 'id'>), id: snap.id }, meta);
    },
    (err) => onError?.(err)
  );
}

export async function refreshMeetsFromServer(): Promise<Meet[]> {
  if (!db) return [];
  const snap = await getDocsFromServer(collection(db, 'meets'));
  const list: Meet[] = snap.docs.map((d) => ({
    ...(d.data() as Omit<Meet, 'id'>),
    id: d.id,
  }));
  list.sort((a, b) => b.startsAtMs - a.startsAtMs);
  return list;
}

export async function refreshMeetFromServer(
  meetId: string
): Promise<Meet | null> {
  if (!db || !meetId) return null;
  const snap = await getDocFromServer(doc(db, 'meets', meetId));
  if (!snap.exists()) return null;
  return { ...(snap.data() as Omit<Meet, 'id'>), id: snap.id };
}

export async function createMeet(
  input: CreateMeetInput,
  host: { uid: string; displayName: string }
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');

  const validated = validateMeetFields(input);
  const now = Date.now();
  const initialParticipants = buildInitialParticipants(
    host,
    input.autoJoinHost,
    input.initialParticipants,
    now
  );

  const payload: Omit<Meet, 'id'> = {
    title: validated.title,
    clubName: validated.clubName,
    sport: input.sport,
    scoringPresetId: input.scoringPresetId,
    ...(input.sport === 'padel'
      ? {
          padelGoldenPoint: Boolean(input.padelGoldenPoint),
          padelTiebreak: Boolean(input.padelTiebreak),
          padelTargetPoints: input.padelTargetPoints ?? 24,
        }
      : {}),
    ...(input.sport === 'mahjong'
      ? {
          mahjongConfig: resolveMeetMahjongConfig(
            input.scoringPresetId,
            input.mahjongConfig
          ),
        }
      : {}),
    date: input.date,
    startHour: validated.startHour,
    durationHours: validated.durationHours,
    startsAtMs: validated.startsAtMs,
    maxPlayers: validated.maxPlayers,
    ...(validated.courtBookings.length > 0
      ? { courtBookings: validated.courtBookings }
      : {}),
    hostId: host.uid,
    hostName: host.displayName,
    status: 'upcoming',
    participants: initialParticipants,
    participantUids: initialParticipants.map((p) => p.id),
    createdAt: now,
    updatedAt: now,
  };

  const ref = await addDoc(collection(db, 'meets'), payload);
  return ref.id;
}

export async function updateMeet(
  meetId: string,
  input: UpdateMeetInput,
  options?: { syncScheduledMatches?: boolean }
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!meetId) throw new Error('Meet ID is required.');

  const validated = validateMeetFields(input);
  const now = Date.now();

  const meetUpdates: Record<string, unknown> = {
    title: validated.title,
    clubName: validated.clubName,
    sport: input.sport,
    scoringPresetId: input.scoringPresetId,
    date: input.date,
    startHour: validated.startHour,
    durationHours: validated.durationHours,
    startsAtMs: validated.startsAtMs,
    maxPlayers: validated.maxPlayers,
    courtBookings:
      validated.courtBookings.length > 0
        ? validated.courtBookings
        : deleteField(),
    updatedAt: now,
    ...(input.sport === 'padel'
      ? {
          padelGoldenPoint: Boolean(input.padelGoldenPoint),
          padelTiebreak: Boolean(input.padelTiebreak),
          padelTargetPoints: input.padelTargetPoints ?? 24,
        }
      : {
          padelGoldenPoint: deleteField(),
          padelTiebreak: deleteField(),
          padelTargetPoints: deleteField(),
        }),
    ...(input.sport === 'mahjong'
      ? {
          mahjongConfig: resolveMeetMahjongConfig(
            input.scoringPresetId,
            input.mahjongConfig
          ),
        }
      : {
          mahjongConfig: deleteField(),
          mahjongSeats: deleteField(),
          mahjongTables: deleteField(),
          mahjongSummary: deleteField(),
        }),
  };

  const meetRef = doc(db, 'meets', meetId);

  if (options?.syncScheduledMatches) {
    const matchSnap = await getDocs(
      query(collection(db, 'matches'), where('meetId', '==', meetId))
    );
    const batch = writeBatch(db);
    batch.update(meetRef, meetUpdates);
    matchSnap.docs.forEach((d) => {
      const m = d.data() as Match;
      if (m.status === 'scheduled') {
        batch.update(d.ref, {
          scoringPresetId: input.scoringPresetId,
          updatedAt: now,
        });
      }
    });
    await batch.commit();
    return;
  }

  await updateDoc(meetRef, meetUpdates);
}

export async function joinMeet(
  meetId: string,
  player: { uid: string; displayName: string }
): Promise<'joined' | 'waitlist' | 'already'> {
  if (!db) throw new Error('Firestore is not configured.');
  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);

  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) throw new Error('Meet not found.');
    const meet = snap.data() as Omit<Meet, 'id'>;
    if (meet.status === 'completed') {
      throw new Error('This meet has already been completed.');
    }
    const participants = [...(meet.participants ?? [])];

    if (participants.some((p) => p.id === player.uid)) {
      return 'already';
    }

    const nextParticipant: Participant = {
      id: player.uid,
      displayName: player.displayName,
      isGuestWalkIn: false,
      joinedAt: Date.now(),
    };
    const updated = [...participants, nextParticipant];
    tx.update(meetRef, {
      participants: updated,
      participantUids: updated.map((p) => p.id),
      updatedAt: Date.now(),
    });

    return updated.length <= meet.maxPlayers ? 'joined' : 'waitlist';
  });
}

export async function leaveMeet(
  meetId: string,
  uid: string,
  options?: { stripCoHost?: boolean }
): Promise<{ promotedParticipant: Participant | null }> {
  if (!db) throw new Error('Firestore is not configured.');
  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);

  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) throw new Error('Meet not found.');
    const meet = snap.data() as Omit<Meet, 'id'>;
    if (meet.status === 'completed') {
      throw new Error('This meet has already been completed.');
    }
    const existing = meet.participants ?? [];
    const promotedParticipant = detectWaitlistPromotion(
      existing,
      meet.maxPlayers,
      uid
    );
    const updated = existing.filter((p) => p.id !== uid);
    const updateData: Record<string, unknown> = {
      participants: updated,
      participantUids: updated.map((p) => p.id),
      updatedAt: Date.now(),
    };
    if (
      options?.stripCoHost &&
      Array.isArray(meet.coHostIds) &&
      meet.coHostIds.includes(uid)
    ) {
      updateData.coHostIds = meet.coHostIds.filter((id) => id !== uid);
    }

    tx.update(meetRef, updateData);
    return { promotedParticipant };
  });
}

export async function addParticipantToMeet(
  meetId: string,
  participant: ParticipantInput
): Promise<'joined' | 'waitlist' | 'already'> {
  if (!db) throw new Error('Firestore is not configured.');
  const cleanedName = cleanDisplayName(participant.displayName);
  if (!cleanedName) throw new Error('Player name is required.');

  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);

  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) throw new Error('Meet not found.');
    const meet = snap.data() as Omit<Meet, 'id'>;
    if (meet.status === 'completed') {
      throw new Error('This meet has already been completed.');
    }
    const participants = [...(meet.participants ?? [])];

    if (participants.some((p) => p.id === participant.id)) {
      return 'already';
    }

    const updated: Participant[] = [
      ...participants,
      {
        id: participant.id,
        displayName: cleanedName,
        isGuestWalkIn: participant.isGuestWalkIn,
        joinedAt: Date.now(),
      },
    ];

    tx.update(meetRef, {
      participants: updated,
      participantUids: updated.map((p) => p.id),
      updatedAt: Date.now(),
    });

    return updated.length <= meet.maxPlayers ? 'joined' : 'waitlist';
  });
}

export async function addParticipantsToMeet(
  meetId: string,
  additions: ParticipantInput[]
): Promise<{ addedCount: number; skippedCount: number }> {
  if (!db) throw new Error('Firestore is not configured.');
  if (additions.length === 0) {
    return { addedCount: 0, skippedCount: 0 };
  }

  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);

  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) throw new Error('Meet not found.');
    const meet = snap.data() as Omit<Meet, 'id'>;
    const existing = [...(meet.participants ?? [])];
    const seenIds = new Set(existing.map((p) => p.id));

    const baseTime = Date.now();
    const toAppend: Participant[] = [];
    let skippedCount = 0;

    for (const item of additions) {
      const cleanedName = cleanDisplayName(item.displayName);
      if (!item.id || !cleanedName || seenIds.has(item.id)) {
        skippedCount += 1;
        continue;
      }
      seenIds.add(item.id);
      toAppend.push({
        id: item.id,
        displayName: cleanedName,
        isGuestWalkIn: item.isGuestWalkIn,
        joinedAt: baseTime + toAppend.length,
      });
    }

    if (toAppend.length === 0) {
      return { addedCount: 0, skippedCount };
    }

    const updated = [...existing, ...toAppend];
    tx.update(meetRef, {
      participants: updated,
      participantUids: updated.map((p) => p.id),
      updatedAt: Date.now(),
    });

    return { addedCount: toAppend.length, skippedCount };
  });
}

export async function addGuestParticipant(
  meetId: string,
  guestName: string,
  createdBy = 'host'
): Promise<{
  outcome: 'joined' | 'waitlist' | 'already';
  resolvedName: string;
  linkedToRegistered: boolean;
}> {
  if (!db) throw new Error('Firestore is not configured.');
  const trimmed = cleanDisplayName(guestName);
  if (!trimmed) throw new Error('Guest name is required.');

  let participantId = buildGuestId(trimmed);
  let resolvedName = trimmed;
  let isGuestWalkIn = true;
  let linkedToRegistered = false;

  try {
    const { guest } = await createOrGetGuest(trimmed, createdBy);
    if (guest.linkedUserId) {
      participantId = guest.linkedUserId;
      resolvedName = guest.linkedUserName || guest.displayName;
      isGuestWalkIn = false;
      linkedToRegistered = true;
    } else {
      participantId = guest.id;
      resolvedName = guest.displayName;
    }
  } catch {
    // Fallback to deterministic guest ID if guests collection rules are not deployed yet.
  }

  const outcome = await addParticipantToMeet(meetId, {
    id: participantId,
    displayName: resolvedName,
    isGuestWalkIn,
  });

  return { outcome, resolvedName, linkedToRegistered };
}

export async function removeParticipant(
  meetId: string,
  participantId: string,
  options?: { stripCoHost?: boolean }
): Promise<{ promotedParticipant: Participant | null }> {
  return leaveMeet(meetId, participantId, options);
}

export async function toggleParticipantFlag(
  meetId: string,
  participantId: string,
  flag: string
): Promise<string[]> {
  if (!db) throw new Error('Firestore is not configured.');
  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);

  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) throw new Error('Meet not found.');
    const meet = snap.data() as Omit<Meet, 'id'>;
    let nextFlags: string[] = [];
    let found = false;

    const updated = (meet.participants ?? []).map((p) => {
      if (p.id !== participantId) return p;
      found = true;
      nextFlags = toggleFlagInList(p.flags, flag);
      return {
        ...p,
        flags: nextFlags,
      };
    });

    if (!found) {
      throw new Error('Participant not found in this meet.');
    }

    tx.update(meetRef, {
      participants: updated,
      updatedAt: Date.now(),
    });

    return nextFlags;
  });
}

export async function updateMeetStatus(
  meetId: string,
  status: MeetStatus
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await updateDoc(doc(db, 'meets', meetId), {
    status,
    updatedAt: Date.now(),
  });
}

/**
 * Safely promotes an 'upcoming' meet to 'live' inside a Firestore transaction so
 * stale cached state can never overwrite a meet that was already 'completed'.
 */
export async function promoteMeetToLiveIfUpcoming(
  meetId: string
): Promise<boolean> {
  if (!db || !meetId) return false;
  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);

  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) return false;
    const meet = snap.data() as Omit<Meet, 'id'>;
    if (meet.status !== 'upcoming') return false;

    tx.update(meetRef, {
      status: 'live',
      updatedAt: Date.now(),
    });
    return true;
  });
}

export async function updateMeetCoHosts(
  meetId: string,
  coHostIds: readonly string[]
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!meetId) throw new Error('Meet ID is required.');
  const unique = Array.from(new Set(coHostIds.filter(Boolean))).slice(0, 10);
  await updateDoc(doc(db, 'meets', meetId), {
    coHostIds: unique,
    updatedAt: Date.now(),
  });
}

export async function transferMeetHost(
  meetId: string,
  newHost: { uid: string; displayName: string },
  currentCoHostIds: readonly string[] = []
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!meetId || !newHost.uid) {
    throw new Error('Meet ID and new host are required.');
  }
  const nextCoHosts = currentCoHostIds.filter((id) => id !== newHost.uid);
  await updateDoc(doc(db, 'meets', meetId), {
    hostId: newHost.uid,
    hostName: cleanDisplayName(newHost.displayName) || 'Host',
    coHostIds: nextCoHosts,
    updatedAt: Date.now(),
  });
}

export async function deleteMeet(meetId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const [matchSnap, messageSnap, mahjongEventSnap, virtualRoomsSnap] =
    await Promise.all([
      getDocs(query(collection(db, 'matches'), where('meetId', '==', meetId))),
      getDocs(collection(db, 'meets', meetId, 'messages')).catch(() => null),
      getDocs(collection(db, 'meets', meetId, 'mahjongEvents')).catch(
        () => null
      ),
      getDocs(
        query(collection(db, 'mahjongRooms'), where('meetId', '==', meetId))
      ).catch(() => null),
    ]);

  const refs = [
    ...matchSnap.docs.map((d) => d.ref),
    ...(messageSnap ? messageSnap.docs.map((d) => d.ref) : []),
    ...(mahjongEventSnap ? mahjongEventSnap.docs.map((d) => d.ref) : []),
    doc(db, 'meets', meetId),
  ];

  const ops: BatchOperation[] = refs.map((ref) => (batch) => batch.delete(ref));
  await commitBatchOperations(db, ops);

  if (refs.length === 1) {
    await deleteDoc(doc(db, 'meets', meetId)).catch(() => {});
  }

  // Clean up any Virtual Mahjong lobbies linked to this meet so they don't linger
  if (virtualRoomsSnap && !virtualRoomsSnap.empty) {
    await Promise.allSettled(
      virtualRoomsSnap.docs.map(async (roomDoc) => {
        await deleteDoc(roomDoc.ref);
        void closeVirtualRoomOnWorker(roomDoc.id);
      })
    );
  }
}
