import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { buildStartsAtMs } from './sports';
import type {
  Meet,
  MeetStatus,
  Participant,
  ScoringPresetId,
  Sport,
} from '../types';

export interface CreateMeetInput {
  title: string;
  clubName: string;
  sport: Sport;
  scoringPresetId: ScoringPresetId;
  padelGoldenPoint?: boolean;
  padelTiebreak?: boolean;
  padelTargetPoints?: number;
  date: string;
  startHour: number;
  durationHours: 1 | 2 | 3 | 4;
  maxPlayers: number;
  autoJoinHost: boolean;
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

export function subscribeMeets(
  onData: (meets: Meet[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'meets'),
    (snap) => {
      const list: Meet[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<Meet, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => b.startsAtMs - a.startsAtMs);
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeMeet(
  meetId: string,
  onData: (meet: Meet | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !meetId) {
    onData(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'meets', meetId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ ...(snap.data() as Omit<Meet, 'id'>), id: snap.id });
    },
    (err) => onError?.(err)
  );
}

export async function createMeet(
  input: CreateMeetInput,
  host: { uid: string; displayName: string }
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');

  const title = input.title.trim();
  const clubName = input.clubName.trim();
  if (!title) throw new Error('Meet title is required.');
  if (!clubName) throw new Error('Club or venue name is required.');

  const startHour = Math.trunc(input.startHour);
  if (!Number.isInteger(startHour) || startHour < 0 || startHour > 23) {
    throw new Error('Start time must be a whole hour between 00:00 and 23:00.');
  }

  const maxPlayers = Math.trunc(input.maxPlayers);
  if (maxPlayers < 2 || maxPlayers > 32) {
    throw new Error('Max player capacity must be between 2 and 32.');
  }

  const now = Date.now();
  const initialParticipants: Participant[] = input.autoJoinHost
    ? [
        {
          id: host.uid,
          displayName: host.displayName,
          isGuestWalkIn: false,
          joinedAt: now,
        },
      ]
    : [];

  const payload: Omit<Meet, 'id'> = {
    title,
    clubName,
    sport: input.sport,
    scoringPresetId: input.scoringPresetId,
    ...(input.sport === 'padel'
      ? {
          padelGoldenPoint: Boolean(input.padelGoldenPoint),
          padelTiebreak: Boolean(input.padelTiebreak),
          padelTargetPoints: input.padelTargetPoints ?? 24,
        }
      : {}),
    date: input.date,
    startHour,
    durationHours: input.durationHours,
    startsAtMs: buildStartsAtMs(input.date, startHour),
    maxPlayers,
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

export async function leaveMeet(meetId: string, uid: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);

  await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) throw new Error('Meet not found.');
    const meet = snap.data() as Omit<Meet, 'id'>;
    const updated = (meet.participants ?? []).filter((p) => p.id !== uid);

    tx.update(meetRef, {
      participants: updated,
      participantUids: updated.map((p) => p.id),
      updatedAt: Date.now(),
    });
  });
}

export async function addGuestParticipant(
  meetId: string,
  guestName: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const trimmed = guestName.trim();
  if (!trimmed) throw new Error('Guest name is required.');

  const firestore = db;
  const meetRef = doc(firestore, 'meets', meetId);
  const guestId = `guest_${
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  }`;

  await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(meetRef);
    if (!snap.exists()) throw new Error('Meet not found.');
    const meet = snap.data() as Omit<Meet, 'id'>;
    const updated: Participant[] = [
      ...(meet.participants ?? []),
      {
        id: guestId,
        displayName: trimmed,
        isGuestWalkIn: true,
        joinedAt: Date.now(),
      },
    ];

    tx.update(meetRef, {
      participants: updated,
      participantUids: updated.map((p) => p.id),
      updatedAt: Date.now(),
    });
  });
}

export async function removeParticipant(
  meetId: string,
  participantId: string
): Promise<void> {
  await leaveMeet(meetId, participantId);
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

export async function deleteMeet(meetId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const matchSnap = await getDocs(
    query(collection(db, 'matches'), where('meetId', '==', meetId))
  );
  const batch = writeBatch(db);
  matchSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'meets', meetId));
  await batch.commit();
  // Ensure deleteDoc fallback if batch only had meet
  if (matchSnap.empty) {
    await deleteDoc(doc(db, 'meets', meetId)).catch(() => {});
  }
}
