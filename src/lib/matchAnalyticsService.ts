import {
  doc,
  getDoc,
  onSnapshot,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { ParsedCourtSightPayload } from './courtSightParser';
import { db } from './firebase';
import type {
  CourtSightMatchAnalytics,
  Match,
  MatchAnalyticsSummary,
} from '../types';

const ANALYTICS_DOC_ID = 'courtsight';

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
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

export function buildMatchAnalyticsSummary(
  analytics: Pick<
    CourtSightMatchAnalytics,
    | 'source'
    | 'schemaVersion'
    | 'importedAt'
    | 'importedBy'
    | 'nearSideTeam'
    | 'heatmaps'
    | 'heatmapImageDataUrl'
    | 'totalBounces'
    | 'totalHits'
    | 'inPercentage'
    | 'maxShotSpeedKmh'
    | 'totalRallies'
  >
): MatchAnalyticsSummary {
  return {
    source: analytics.source,
    schemaVersion: analytics.schemaVersion,
    importedAt: analytics.importedAt,
    importedBy: analytics.importedBy,
    nearSideTeam: analytics.nearSideTeam,
    hasPlayerCoverageGrid: Boolean(analytics.heatmaps?.playerCoverage),
    hasHeatmapImage: Boolean(analytics.heatmapImageDataUrl),
    bounceCount: analytics.totalBounces,
    hitCount: analytics.totalHits,
    inPercentage: analytics.inPercentage,
    maxShotSpeedKmh: analytics.maxShotSpeedKmh,
    totalRallies: analytics.totalRallies,
  };
}

export async function getMatchCourtSightAnalytics(
  matchId: string
): Promise<CourtSightMatchAnalytics | null> {
  if (!db || !matchId) return null;
  const snap = await getDoc(
    doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID)
  );
  if (!snap.exists()) return null;
  return snap.data() as CourtSightMatchAnalytics;
}

export function subscribeMatchCourtSightAnalytics(
  matchId: string,
  onData: (analytics: CourtSightMatchAnalytics | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !matchId) {
    onData(null);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CourtSightMatchAnalytics) : null);
    },
    (err) => onError?.(err)
  );
}

export async function saveMatchCourtSightAnalytics(
  match: Pick<Match, 'id' | 'meetId'>,
  parsed: ParsedCourtSightPayload,
  nearSideTeam: 'A' | 'B',
  userId: string,
  changeoverTimesSec?: number[]
): Promise<CourtSightMatchAnalytics> {
  if (!db) throw new Error('Firestore is not configured.');

  const now = Date.now();
  const cleanChangeovers =
    changeoverTimesSec && changeoverTimesSec.length > 0
      ? changeoverTimesSec
      : undefined;
  const fullDoc: CourtSightMatchAnalytics = stripUndefinedDeep({
    ...parsed,
    matchId: match.id,
    meetId: match.meetId,
    importedAt: now,
    importedBy: userId,
    nearSideTeam,
    ...(cleanChangeovers ? { changeoverTimesSec: cleanChangeovers } : {}),
  });

  const summary = buildMatchAnalyticsSummary(fullDoc);
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'matches', match.id, 'analytics', ANALYTICS_DOC_ID),
    fullDoc
  );
  batch.update(doc(db, 'matches', match.id), {
    courtStatsSummary: summary,
    updatedAt: now,
  });

  await batch.commit();
  return fullDoc;
}

export async function updateMatchAnalyticsNearSide(
  matchId: string,
  analytics: CourtSightMatchAnalytics,
  nextNearSideTeam: 'A' | 'B'
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');

  const now = Date.now();
  const updated: CourtSightMatchAnalytics = {
    ...analytics,
    nearSideTeam: nextNearSideTeam,
  };
  const summary = buildMatchAnalyticsSummary(updated);

  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID), {
    nearSideTeam: nextNearSideTeam,
  });
  batch.update(doc(db, 'matches', matchId), {
    courtStatsSummary: summary,
    updatedAt: now,
  });
  await batch.commit();
}

export async function updateMatchAnalyticsChangeovers(
  matchId: string,
  changeoverTimesSec: number[]
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID), {
    changeoverTimesSec,
  });
  batch.update(doc(db, 'matches', matchId), {
    updatedAt: now,
  });
  await batch.commit();
}

export async function deleteMatchCourtSightAnalytics(
  matchId: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');

  const now = Date.now();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID));
  batch.update(doc(db, 'matches', matchId), {
    courtStatsSummary: null,
    updatedAt: now,
  });
  await batch.commit();
}
