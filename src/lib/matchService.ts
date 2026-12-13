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
import { commitBatchOperations, type BatchOperation } from './batchUtils';
import { db } from './firebase';
import type { GeneratedMatchDraft } from './matchGenerator';
import { getMatchOrder } from './scheduleEngine';
import { clampGenerationCourts } from './sports';
import type {
  Match,
  MatchScore,
  Meet,
  MeetScheduleConfig,
  Sport,
} from '../types';

function sanitizeScheduleConfig(
  config: MeetScheduleConfig,
  sport?: Sport
): MeetScheduleConfig {
  const courtsCount = sport
    ? clampGenerationCourts(sport, config.courtsCount)
    : Math.max(1, Math.trunc(config.courtsCount));
  const clean: MeetScheduleConfig = {
    courtsCount,
    format: config.format,
    generationMode: config.generationMode,
    autoAdjustOop: Boolean(config.autoAdjustOop),
  };
  if (config.fixedTeamPlayerIds && config.fixedTeamPlayerIds.length > 0) {
    clean.fixedTeamPlayerIds = config.fixedTeamPlayerIds;
  }
  return clean;
}

export function subscribeMatch(
  matchId: string,
  onData: (match: Match | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !matchId) {
    onData(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'matches', matchId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({
        ...(snap.data() as Omit<Match, 'id'>),
        id: snap.id,
      });
    },
    (err) => onError?.(err)
  );
}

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
      list.sort(
        (a, b) =>
          getMatchOrder(a) - getMatchOrder(b) ||
          a.round - b.round ||
          a.court - b.court
      );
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
  options?: {
    replaceScheduled?: boolean;
    orderOffset?: number;
    scheduleConfig?: MeetScheduleConfig;
  }
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (drafts.length === 0) return;

  const firestore = db;
  const ops: BatchOperation[] = [];
  const now = Date.now();
  const baseOrder = options?.orderOffset ?? 0;

  if (options?.replaceScheduled) {
    const existingSnap = await getDocs(
      query(collection(firestore, 'matches'), where('meetId', '==', meet.id))
    );
    existingSnap.docs.forEach((d) => {
      const data = d.data() as Match;
      // Preserve both completed AND currently in_progress matches
      if (data.status === 'scheduled') {
        ops.push((batch) => batch.delete(d.ref));
      }
    });
  }

  drafts.forEach((draft, idx) => {
    const newRef = doc(collection(firestore, 'matches'));
    const payload: Omit<Match, 'id'> = {
      meetId: meet.id,
      sport: meet.sport,
      scoringPresetId: meet.scoringPresetId,
      round: draft.round,
      court: draft.court,
      order: draft.order ?? baseOrder + idx + 1,
      format: draft.format,
      generationMode: draft.generationMode,
      teamA: draft.teamA,
      teamB: draft.teamB,
      score: null,
      status: 'scheduled',
      startedAt: null,
      completedAt: null,
      completedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    ops.push((batch) => batch.set(newRef, payload));
  });

  if (options?.scheduleConfig) {
    const config = sanitizeScheduleConfig(options.scheduleConfig, meet.sport);
    ops.push((batch) =>
      batch.update(doc(firestore, 'meets', meet.id), {
        scheduleConfig: config,
        updatedAt: now,
      })
    );
  }

  await commitBatchOperations(firestore, ops);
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
    order: draft.order ?? draft.round * 100 + draft.court,
    format: draft.format,
    generationMode: 'manual',
    teamA: draft.teamA,
    teamB: draft.teamB,
    score: null,
    status: 'scheduled',
    startedAt: null,
    completedAt: null,
    completedBy: null,
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(db, 'matches'), payload);
  return ref.id;
}

export async function startMatchOnCourt(
  matchId: string,
  court: number
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  await updateDoc(doc(db, 'matches', matchId), {
    status: 'in_progress',
    court: Math.max(1, Math.trunc(court)),
    startedAt: now,
    updatedAt: now,
  });
}

export async function returnMatchToQueue(matchId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await updateDoc(doc(db, 'matches', matchId), {
    status: 'scheduled',
    startedAt: null,
    updatedAt: Date.now(),
  });
}

export async function reassignMatchCourt(
  matchId: string,
  court: number
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await updateDoc(doc(db, 'matches', matchId), {
    court: Math.max(1, Math.trunc(court)),
    updatedAt: Date.now(),
  });
}

export async function swapMatchOrder(
  matchA: Match,
  matchB: Match
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const firestore = db;
  const batch = writeBatch(firestore);
  const now = Date.now();
  const orderA = getMatchOrder(matchA);
  const orderB = getMatchOrder(matchB);

  // If legacy matches had identical order fallback, disambiguate cleanly
  const nextOrderA = orderB === orderA ? orderA + 1 : orderB;
  const nextOrderB = orderB === orderA ? orderA : orderA;

  batch.update(doc(firestore, 'matches', matchA.id), {
    order: nextOrderA,
    updatedAt: now,
  });
  batch.update(doc(firestore, 'matches', matchB.id), {
    order: nextOrderB,
    updatedAt: now,
  });

  await batch.commit();
}

/**
 * Atomically updates automated `'scheduled'` matches in-place to match a newly
 * recalculated Order of Play (preserving doc IDs when count stays equal and
 * never touching `completed`, `in_progress`, or `manual` matches).
 */
export async function applyRecalculatedOop(
  meet: Meet,
  existingAutoScheduled: readonly Match[],
  drafts: readonly GeneratedMatchDraft[]
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const firestore = db;
  const ops: BatchOperation[] = [];
  const now = Date.now();

  const sortedExisting = [...existingAutoScheduled].sort(
    (a, b) => getMatchOrder(a) - getMatchOrder(b)
  );
  const overlap = Math.min(sortedExisting.length, drafts.length);

  for (let i = 0; i < overlap; i++) {
    const existing = sortedExisting[i];
    const draft = drafts[i];
    ops.push((batch) =>
      batch.update(doc(firestore, 'matches', existing.id), {
        round: draft.round,
        court: draft.court,
        order: draft.order ?? getMatchOrder(existing),
        format: draft.format,
        generationMode: draft.generationMode,
        teamA: draft.teamA,
        teamB: draft.teamB,
        updatedAt: now,
      })
    );
  }

  for (let i = overlap; i < drafts.length; i++) {
    const draft = drafts[i];
    const newRef = doc(collection(firestore, 'matches'));
    const payload: Omit<Match, 'id'> = {
      meetId: meet.id,
      sport: meet.sport,
      scoringPresetId: meet.scoringPresetId,
      round: draft.round,
      court: draft.court,
      order: draft.order ?? i + 1,
      format: draft.format,
      generationMode: draft.generationMode,
      teamA: draft.teamA,
      teamB: draft.teamB,
      score: null,
      status: 'scheduled',
      startedAt: null,
      completedAt: null,
      completedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    ops.push((batch) => batch.set(newRef, payload));
  }

  for (let i = overlap; i < sortedExisting.length; i++) {
    const deleteId = sortedExisting[i].id;
    ops.push((batch) => batch.delete(doc(firestore, 'matches', deleteId)));
  }

  await commitBatchOperations(firestore, ops);
}

export async function updateMeetScheduleConfig(
  meetId: string,
  config: MeetScheduleConfig
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await updateDoc(doc(db, 'meets', meetId), {
    scheduleConfig: sanitizeScheduleConfig(config),
    updatedAt: Date.now(),
  });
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

/**
 * Super-admin only: clears a completed match's finalized score and returns it
 * to the scheduled queue at 0-0 (removing it from standings & leaderboards).
 */
export async function resetCompletedMatch(matchId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await updateDoc(doc(db, 'matches', matchId), {
    score: null,
    status: 'scheduled',
    startedAt: null,
    completedAt: null,
    completedBy: null,
    updatedAt: Date.now(),
  });
}

export async function deleteMatch(matchId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  await deleteDoc(doc(db, 'matches', matchId));
}
