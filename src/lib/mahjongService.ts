import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  computeMahjongMeetSummary,
  isZeroSumDeltas,
  resolveMeetMahjongConfig,
  sortEventsChronologically,
} from './mahjong';
import type {
  MahjongConfig,
  MahjongEvent,
  MahjongSeat,
  Meet,
} from '../types';

export function subscribeMahjongEvents(
  meetId: string,
  onData: (events: MahjongEvent[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !meetId) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'meets', meetId, 'mahjongEvents'),
    (snap) => {
      const list: MahjongEvent[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<MahjongEvent, 'id'>),
        id: d.id,
      }));
      onData(sortEventsChronologically(list));
    },
    (err) => onError?.(err)
  );
}

export async function getMahjongEvents(meetId: string): Promise<MahjongEvent[]> {
  if (!db || !meetId) return [];
  const snap = await getDocs(collection(db, 'meets', meetId, 'mahjongEvents'));
  const list: MahjongEvent[] = snap.docs.map((d) => ({
    ...(d.data() as Omit<MahjongEvent, 'id'>),
    id: d.id,
  }));
  return sortEventsChronologically(list);
}

export async function saveMahjongSeats(
  meet: Meet,
  seats: MahjongSeat[],
  existingEvents: readonly MahjongEvent[]
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (seats.length !== 4) {
    throw new Error('Exactly 4 players must be seated (East, South, West, North).');
  }
  const uniqueIds = new Set(seats.map((s) => s.playerId));
  if (uniqueIds.size !== 4) {
    throw new Error('Each seat must be assigned to a different player.');
  }

  const orderedSeats: MahjongSeat[] = ([0, 1, 2, 3] as const).map((idx) => {
    const found = seats.find((s) => s.seatIndex === idx);
    if (!found) {
      throw new Error(`Seat ${idx + 1} is missing.`);
    }
    return {
      seatIndex: idx,
      playerId: found.playerId,
      displayName: found.displayName,
      isGuestWalkIn: Boolean(found.isGuestWalkIn),
    };
  });

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const now = Date.now();
  const summary = computeMahjongMeetSummary(
    orderedSeats,
    existingEvents,
    config,
    now
  );

  await updateDoc(doc(db, 'meets', meet.id), {
    mahjongSeats: orderedSeats,
    mahjongSummary: summary,
    updatedAt: now,
  });
}

export type NewMahjongEventInput = Omit<
  MahjongEvent,
  'id' | 'meetId' | 'seq' | 'voided' | 'createdAt'
>;

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export async function recordMahjongEvent(
  meet: Meet,
  existingEvents: readonly MahjongEvent[],
  input: NewMahjongEventInput
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!meet.mahjongSeats || meet.mahjongSeats.length !== 4) {
    throw new Error('Assign 4 seated players before recording rounds.');
  }
  if (!isZeroSumDeltas(input.deltas)) {
    throw new Error('Transaction deltas must be 4 integers summing to 0.');
  }

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const now = Date.now();
  const nextSeq =
    existingEvents.reduce((max, ev) => Math.max(max, ev.seq || 0), 0) + 1;

  const eventRef = doc(collection(db, 'meets', meet.id, 'mahjongEvents'));
  const eventDoc: Omit<MahjongEvent, 'id'> = stripUndefined({
    ...input,
    meetId: meet.id,
    seq: nextSeq,
    voided: false,
    createdAt: now,
  });

  const fullEvents: MahjongEvent[] = [
    ...existingEvents,
    { ...eventDoc, id: eventRef.id },
  ];
  const nextSummary = computeMahjongMeetSummary(
    meet.mahjongSeats,
    fullEvents,
    config,
    now
  );

  const batch = writeBatch(db);
  batch.set(eventRef, eventDoc);
  batch.update(doc(db, 'meets', meet.id), {
    mahjongSummary: nextSummary,
    updatedAt: now,
  });
  await batch.commit();

  return eventRef.id;
}

export async function voidMahjongEvent(
  meet: Meet,
  existingEvents: readonly MahjongEvent[],
  eventId: string,
  actorUid: string,
  reason = 'voided'
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (!meet.mahjongSeats || meet.mahjongSeats.length !== 4) {
    throw new Error('Meet seats are not configured.');
  }
  const target = existingEvents.find((e) => e.id === eventId);
  if (!target) throw new Error('Event not found.');
  if (target.voided) return;

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const now = Date.now();
  const updatedEvents = existingEvents.map((e) =>
    e.id === eventId
      ? {
          ...e,
          voided: true,
          voidedAt: now,
          voidedBy: actorUid,
          voidReason: reason,
        }
      : e
  );
  const nextSummary = computeMahjongMeetSummary(
    meet.mahjongSeats,
    updatedEvents,
    config,
    now
  );

  const batch = writeBatch(db);
  batch.update(doc(db, 'meets', meet.id, 'mahjongEvents', eventId), {
    voided: true,
    voidedAt: now,
    voidedBy: actorUid,
    voidReason: reason,
  });
  batch.update(doc(db, 'meets', meet.id), {
    mahjongSummary: nextSummary,
    updatedAt: now,
  });
  await batch.commit();
}

export async function updateMeetMahjongConfig(
  meet: Meet,
  nextConfig: MahjongConfig,
  existingEvents: readonly MahjongEvent[]
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  const updates: Record<string, unknown> = {
    mahjongConfig: nextConfig,
    updatedAt: now,
  };
  if (meet.mahjongSeats && meet.mahjongSeats.length === 4) {
    updates.mahjongSummary = computeMahjongMeetSummary(
      meet.mahjongSeats,
      existingEvents,
      nextConfig,
      now
    );
  }
  await updateDoc(doc(db, 'meets', meet.id), updates);
}
