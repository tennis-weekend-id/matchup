import {
  doc,
  getDoc,
  onSnapshot,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { computeTeamProStatsFromAnalytics } from './courtProStats';
import type { ParsedCourtSightPayload } from './courtSightParser';
import { db } from './firebase';
import type {
  CourtSightMatchAnalytics,
  Match,
  MatchAnalyticsSummary,
  MatchFormat,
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
    | 'changeoverTimesSec'
    | 'mode'
    | 'heatmaps'
    | 'heatmapImageDataUrl'
    | 'totalBounces'
    | 'totalHits'
    | 'inPercentage'
    | 'maxShotSpeedKmh'
    | 'totalRallies'
    | 'teamStats'
  >,
  format?: MatchFormat
): MatchAnalyticsSummary {
  const changeoverCount = analytics.changeoverTimesSec?.length ?? 0;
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
    format: format ?? analytics.mode,
    changeoverCount,
    ...(analytics.teamStats
      ? {
          teamA: analytics.teamStats.A,
          teamB: analytics.teamStats.B,
        }
      : {}),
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
  match: Pick<Match, 'id' | 'meetId'> & { format?: MatchFormat },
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
  const draftDoc: CourtSightMatchAnalytics = stripUndefinedDeep({
    ...parsed,
    matchId: match.id,
    meetId: match.meetId,
    importedAt: now,
    importedBy: userId,
    nearSideTeam,
    ...(cleanChangeovers ? { changeoverTimesSec: cleanChangeovers } : {}),
  });
  const teamStats = computeTeamProStatsFromAnalytics(draftDoc);
  const fullDoc: CourtSightMatchAnalytics = stripUndefinedDeep({
    ...draftDoc,
    teamStats,
  });

  const summary = buildMatchAnalyticsSummary(fullDoc, match.format);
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
  nextNearSideTeam: 'A' | 'B',
  matchFormat?: MatchFormat
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');

  const now = Date.now();
  const draft: CourtSightMatchAnalytics = {
    ...analytics,
    nearSideTeam: nextNearSideTeam,
  };
  const teamStats = stripUndefinedDeep(computeTeamProStatsFromAnalytics(draft));
  const updated: CourtSightMatchAnalytics = {
    ...draft,
    teamStats,
  };
  const summary = buildMatchAnalyticsSummary(updated, matchFormat);

  const batch = writeBatch(db);
  batch.update(doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID), {
    nearSideTeam: nextNearSideTeam,
    teamStats,
  });
  batch.update(doc(db, 'matches', matchId), {
    courtStatsSummary: summary,
    updatedAt: now,
  });
  await batch.commit();
}

export async function updateMatchAnalyticsChangeovers(
  matchId: string,
  changeoverTimesSec: number[],
  analytics?: CourtSightMatchAnalytics,
  matchFormat?: MatchFormat
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  const sourceDoc = analytics ?? (await getMatchCourtSightAnalytics(matchId));
  const batch = writeBatch(db);

  if (sourceDoc) {
    const updated: CourtSightMatchAnalytics = {
      ...sourceDoc,
      changeoverTimesSec,
    };
    const teamStats = stripUndefinedDeep(computeTeamProStatsFromAnalytics(updated));
    updated.teamStats = teamStats;
    const summary = buildMatchAnalyticsSummary(updated, matchFormat);
    batch.update(doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID), {
      changeoverTimesSec,
      teamStats,
    });
    batch.update(doc(db, 'matches', matchId), {
      courtStatsSummary: summary,
      updatedAt: now,
    });
  } else {
    batch.update(doc(db, 'matches', matchId, 'analytics', ANALYTICS_DOC_ID), {
      changeoverTimesSec,
    });
    batch.update(doc(db, 'matches', matchId), {
      updatedAt: now,
    });
  }
  await batch.commit();
}

export function matchNeedsProStatsBackfill(
  match: Pick<Match, 'sport' | 'format' | 'courtStatsSummary'>
): boolean {
  if (match.sport !== 'tennis' || !match.courtStatsSummary) return false;
  return !match.courtStatsSummary.teamA || !match.courtStatsSummary.teamB || !match.courtStatsSummary.format;
}

export async function backfillMatchAnalyticsSummaries(
  matches: readonly Pick<Match, 'id' | 'meetId' | 'sport' | 'format' | 'courtStatsSummary'>[],
  onProgress?: (done: number, total: number) => void
): Promise<{ updated: number; skipped: number }> {
  if (!db) throw new Error('Firestore is not configured.');
  const targets = matches.filter((m) => matchNeedsProStatsBackfill(m));
  let updatedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < targets.length; i += 1) {
    const m = targets[i];
    const docData = await getMatchCourtSightAnalytics(m.id);
    if (!docData) {
      skippedCount += 1;
      onProgress?.(i + 1, targets.length);
      continue;
    }

    const teamStats = stripUndefinedDeep(computeTeamProStatsFromAnalytics(docData));
    const enriched: CourtSightMatchAnalytics = {
      ...docData,
      teamStats,
    };
    const summary = stripUndefinedDeep(buildMatchAnalyticsSummary(enriched, m.format));
    const now = Date.now();
    const batch = writeBatch(db);
    batch.update(doc(db, 'matches', m.id, 'analytics', ANALYTICS_DOC_ID), {
      teamStats,
    });
    batch.update(doc(db, 'matches', m.id), {
      courtStatsSummary: summary,
      updatedAt: now,
    });
    await batch.commit();
    updatedCount += 1;
    onProgress?.(i + 1, targets.length);
  }

  return { updated: updatedCount, skipped: skippedCount };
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
