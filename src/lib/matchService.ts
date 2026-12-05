import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import type { GeneratedMatchDraft } from './matchGenerator';
import type { Match, MatchScore, Meet } from '../types';

export function subscribeMeetMatches(
  meetId: string,
  onData: (matches: Match[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !meetId) {
    onData([]);
    return () => {};
  }

  const q = query(collection(db, 'matches'), where('meetId', '==', meetId));
  return onSnapshot(
    q,
    (snap) => {
      const list: Match[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<Match, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => a.round - b.round || a.court - b.court);
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeCompletedMatches(
  onData: (matches: Match[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, 'matches'),
    where('status', '==', 'completed')
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: Match[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<Match, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export async function saveGeneratedMatches(
  meet: Meet,
  drafts: GeneratedMatchDraft[],
  options?: { replaceScheduled?: boolean }
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (drafts.length === 0) return;

  const firestore = db;
  const batch = writeBatch(firestore);
  const now = Date.now();

  if (options?.replaceScheduled) {
    const existingSnap = await getDocs(
      query(collection(firestore, 'matches'), where('meetId', '==', meet.id))
    );
    existingSnap.docs.forEach((d) => {
      const data = d.data() as Match;
      if (data.status === 'scheduled') {
        batch.delete(d.ref);
      }
    });
  }

  for (const draft of drafts) {
    const newRef = doc(collection(firestore, 'matches'));
    const payload: Omit<Match, 'id'> = {
      meetId: meet.id,
      sport: meet.sport,
      scoringPresetId: meet.scoringPresetId,
      round: draft.round,
      court: draft.court,
      format: draft.format,
      generationMode: draft.generationMode,
      teamA: draft.teamA,
      teamB: draft.teamB,
      score: null,
      status: 'scheduled',
      completedAt: null,
      completedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    batch.set(newRef, payload);
  }

  await batch.commit();
}

export async function createManualMatch(
  meet: Meet,
  draft: GeneratedMatchDraft
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  const payload: Omit<Match, 'id'> = {
    meetId: meet.id,
    sport: meet.sport,
    scoringPresetId: meet.scoringPresetId,
    round: draft.round,
    court: draft.court,
    format: draft.format,
    generationMode: 'manual',
    teamA: draft.teamA,
    teamB: draft.teamB,
    score: null,
    status: 'scheduled',
    completedAt: null,
    completedBy: null,
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(db, 'matches'), payload);
  return ref.id;
}

export async function submitMatchScore(
  matchId: string,
  score: MatchScore,
  userId: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  await updateDoc(doc(db, 'matches', matchId), {
    score,
    status: 'completed',
    completedAt: now,
    completedBy: userId,
    updatedAt: now,
  });
}

export async function unlockMatchScore(matchId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await updateDoc(doc(db, 'matches', matchId), {
    status: 'scheduled',
    updatedAt: Date.now(),
  });
}

export async function deleteMatch(matchId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await deleteDoc(doc(db, 'matches', matchId));
}
