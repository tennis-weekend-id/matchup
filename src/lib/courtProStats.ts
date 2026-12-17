import { resolveTeamAtTime } from './courtHeatmapMath';
import { ITF_COURT } from './courtSightSchema';
import type {
  CourtPointEvent,
  CourtSide,
  CourtSightMatchAnalytics,
  CourtSightRallySummary,
  CourtSightSideStats,
  PlayerMatchProStats,
} from '../types';

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function createEmptyPlayerMatchProStats(): PlayerMatchProStats {
  return {
    framesTracked: 0,
    distanceRunM: 0,
    maxSprintKmh: 0,
    netApproachPct: 0,
    avgDepthFromBaselineM: 0,
    totalShots: 0,
    avgShotSpeedKmh: 0,
    maxShotSpeedKmh: 0,
    shotsIn: 0,
    shotsOut: 0,
    shotInPct: 0,
    winners: 0,
    errorsOut: 0,
    ralliesWon: 0,
    servesTotal: 0,
    servesIn: 0,
    servesFault: 0,
    serveInPct: 0,
    avgServeSpeedKmh: 0,
    maxServeSpeedKmh: 0,
    aces: 0,
    doubleFaults: 0,
    deuceServesTotal: 0,
    deuceServesIn: 0,
    adServesTotal: 0,
    adServesIn: 0,
    serveWide: 0,
    serveBody: 0,
    serveT: 0,
    strokeBreakdown: {},
    crosscourtShots: 0,
    downTheLineShots: 0,
    targetShort: 0,
    targetMid: 0,
    targetDeep: 0,
  };
}

interface TeamEventAcc {
  totalShots: number;
  shotSpeedSum: number;
  shotSpeedCount: number;
  maxShotSpeedKmh: number;
  fhSpeedSum: number;
  fhSpeedCount: number;
  bhSpeedSum: number;
  bhSpeedCount: number;
  shotsIn: number;
  shotsOut: number;
  servesHits: number;
  servesIn: number;
  servesFault: number;
  serveSpeedSum: number;
  serveSpeedCount: number;
  maxServeSpeedKmh: number;
  deuceServesTotal: number;
  deuceServesIn: number;
  adServesTotal: number;
  adServesIn: number;
  serveWide: number;
  serveBody: number;
  serveT: number;
  strokeBreakdown: Record<string, number>;
  crosscourtShots: number;
  downTheLineShots: number;
  targetShort: number;
  targetMid: number;
  targetDeep: number;
  aces: number;
  doubleFaults: number;
  winners: number;
  errorsOut: number;
  ralliesWon: number;
}

function createTeamEventAcc(): TeamEventAcc {
  return {
    totalShots: 0,
    shotSpeedSum: 0,
    shotSpeedCount: 0,
    maxShotSpeedKmh: 0,
    fhSpeedSum: 0,
    fhSpeedCount: 0,
    bhSpeedSum: 0,
    bhSpeedCount: 0,
    shotsIn: 0,
    shotsOut: 0,
    servesHits: 0,
    servesIn: 0,
    servesFault: 0,
    serveSpeedSum: 0,
    serveSpeedCount: 0,
    maxServeSpeedKmh: 0,
    deuceServesTotal: 0,
    deuceServesIn: 0,
    adServesTotal: 0,
    adServesIn: 0,
    serveWide: 0,
    serveBody: 0,
    serveT: 0,
    strokeBreakdown: {},
    crosscourtShots: 0,
    downTheLineShots: 0,
    targetShort: 0,
    targetMid: 0,
    targetDeep: 0,
    aces: 0,
    doubleFaults: 0,
    winners: 0,
    errorsOut: 0,
    ralliesWon: 0,
  };
}

function oppositeSide(side: CourtSide): CourtSide {
  return side === 'near' ? 'far' : 'near';
}

function oppositeTeam(team: 'A' | 'B'): 'A' | 'B' {
  return team === 'A' ? 'B' : 'A';
}

function recordBounceZoneForHitter(acc: TeamEventAcc, bounce: CourtPointEvent): void {
  if (bounce.call !== 'IN') return;
  const targetSide = bounce.side;
  if (targetSide === 'near') {
    if (bounce.y < ITF_COURT.nearServiceYM) acc.targetShort += 1;
    else if (bounce.y < 0.5 * (ITF_COURT.nearServiceYM + ITF_COURT.lengthM)) acc.targetMid += 1;
    else acc.targetDeep += 1;
  } else {
    if (bounce.y > ITF_COURT.farServiceYM) acc.targetShort += 1;
    else if (bounce.y > 0.5 * ITF_COURT.farServiceYM) acc.targetMid += 1;
    else acc.targetDeep += 1;
  }
}

function recordServePlacement(
  acc: TeamEventAcc,
  srvSide: CourtSide,
  serveHit: CourtPointEvent | null,
  bounce: CourtPointEvent
): void {
  const isDeuce = serveHit
    ? srvSide === 'near'
      ? serveHit.x >= ITF_COURT.centerXM
      : serveHit.x < ITF_COURT.centerXM
    : srvSide === 'near'
    ? bounce.x < ITF_COURT.centerXM
    : bounce.x >= ITF_COURT.centerXM;

  if (isDeuce) {
    acc.deuceServesTotal += 1;
    if (bounce.call === 'IN') acc.deuceServesIn += 1;
  } else {
    acc.adServesTotal += 1;
    if (bounce.call === 'IN') acc.adServesIn += 1;
  }

  const singlesLeft = ITF_COURT.alleyWidthM;
  const halfBoxW = (ITF_COURT.centerXM - singlesLeft) / 3;
  const distFromCenter = Math.abs(bounce.x - ITF_COURT.centerXM);
  if (distFromCenter <= halfBoxW) acc.serveT += 1;
  else if (distFromCenter <= 2 * halfBoxW) acc.serveBody += 1;
  else acc.serveWide += 1;
}

function inferRallyTeams(
  rally: CourtSightRallySummary,
  points: readonly CourtPointEvent[],
  nearSideTeam: 'A' | 'B',
  changeoverTimesSec?: readonly number[]
): { serverTeam: 'A' | 'B' | null; lastHitTeam: 'A' | 'B' | null } {
  const tRef = rally.endSec > 0 ? rally.endSec : rally.startSec;
  let serverTeam: 'A' | 'B' | null = rally.serverSide
    ? resolveTeamAtTime(rally.serverSide, rally.startSec, nearSideTeam, changeoverTimesSec)
    : null;
  let lastHitTeam: 'A' | 'B' | null = rally.lastHitSide
    ? resolveTeamAtTime(rally.lastHitSide, tRef, nearSideTeam, changeoverTimesSec)
    : null;

  if (!serverTeam || !lastHitTeam) {
    const windowPts = points.filter(
      (p) => p.t >= rally.startSec - 0.15 && p.t <= rally.endSec + 0.15
    );
    const hits = windowPts.filter((p) => p.type === 'HIT');
    const serveHits = hits.filter((h) => h.isServe || h.stroke === 'Serve');
    const serveBounces = windowPts.filter((p) => p.type === 'BOUNCE' && p.isServe);

    if (!serverTeam) {
      if (serveHits.length > 0) {
        serverTeam = resolveTeamAtTime(
          serveHits[0].side,
          serveHits[0].t,
          nearSideTeam,
          changeoverTimesSec
        );
      } else if (serveBounces.length > 0) {
        serverTeam = resolveTeamAtTime(
          oppositeSide(serveBounces[0].side),
          serveBounces[0].t,
          nearSideTeam,
          changeoverTimesSec
        );
      }
    }
    if (!lastHitTeam && hits.length > 0) {
      const last = hits[hits.length - 1];
      lastHitTeam = resolveTeamAtTime(last.side, last.t, nearSideTeam, changeoverTimesSec);
    }
  }

  return { serverTeam, lastHitTeam };
}

function accumulateEventsAndRallies(
  points: readonly CourtPointEvent[],
  rallies: readonly CourtSightRallySummary[],
  nearSideTeam: 'A' | 'B',
  changeoverTimesSec?: readonly number[]
): { A: TeamEventAcc; B: TeamEventAcc } {
  const acc = { A: createTeamEventAcc(), B: createTeamEventAcc() };
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const pairedBounceIndices = new Set<number>();

  for (let i = 0; i < sorted.length; i += 1) {
    const pt = sorted[i];
    if (pt.type !== 'HIT') continue;

    const team = resolveTeamAtTime(pt.side, pt.t, nearSideTeam, changeoverTimesSec);
    const d = acc[team];
    const stroke = pt.stroke ?? '';
    const isSrv = Boolean(pt.isServe) || stroke === 'Serve';
    const spd = pt.speedKmh ?? 0;

    d.totalShots += 1;
    if (stroke) {
      d.strokeBreakdown[stroke] = (d.strokeBreakdown[stroke] ?? 0) + 1;
    }
    if (spd > 0) {
      d.shotSpeedSum += spd;
      d.shotSpeedCount += 1;
      if (spd > d.maxShotSpeedKmh) d.maxShotSpeedKmh = spd;
    }

    if (isSrv) {
      d.servesHits += 1;
      if (spd > 0) {
        d.serveSpeedSum += spd;
        d.serveSpeedCount += 1;
        if (spd > d.maxServeSpeedKmh) d.maxServeSpeedKmh = spd;
      }
    } else if (spd > 0) {
      if (stroke === 'Forehand') {
        d.fhSpeedSum += spd;
        d.fhSpeedCount += 1;
      } else if (stroke === 'Backhand') {
        d.bhSpeedSum += spd;
        d.bhSpeedCount += 1;
      }
    }

    // Crosscourt vs down-the-line check against next cross-net event
    if (!isSrv) {
      for (let j = i + 1; j < Math.min(sorted.length, i + 4); j += 1) {
        const nxt = sorted[j];
        const dt = nxt.t - pt.t;
        if (dt < 0.18) continue;
        if (dt > 2.8) break;
        if ((pt.y - ITF_COURT.netYM) * (nxt.y - ITF_COURT.netYM) < 0) {
          const dx1 = pt.x - ITF_COURT.centerXM;
          const dx2 = nxt.x - ITF_COURT.centerXM;
          if (Math.abs(dx1) >= 0.4 && Math.abs(dx2) >= 0.4) {
            if (dx1 * dx2 < 0) d.crosscourtShots += 1;
            else d.downTheLineShots += 1;
          }
          break;
        }
      }
    }

    // Pair with next cross-net bounce before the next hit
    for (let j = i + 1; j < Math.min(sorted.length, i + 5); j += 1) {
      const nxt = sorted[j];
      const dt = nxt.t - pt.t;
      if (dt < 0.08) continue;
      if (dt > 2.8 || nxt.type === 'HIT') break;
      if (nxt.type === 'BOUNCE' && nxt.side !== pt.side) {
        pairedBounceIndices.add(j);
        if (isSrv || nxt.isServe) {
          if (nxt.call === 'IN') d.servesIn += 1;
          else if (nxt.call === 'FAULT') d.servesFault += 1;
          recordServePlacement(d, pt.side, pt, nxt);
        } else {
          if (nxt.call === 'IN') {
            d.shotsIn += 1;
            recordBounceZoneForHitter(d, nxt);
          } else if (nxt.call === 'OUT') {
            d.shotsOut += 1;
          }
        }
        break;
      }
    }
  }

  // Handle unpaired serve bounces (missed serve hit)
  for (let j = 0; j < sorted.length; j += 1) {
    if (pairedBounceIndices.has(j)) continue;
    const ev = sorted[j];
    if (ev.type === 'BOUNCE' && ev.isServe) {
      const srvSide = oppositeSide(ev.side);
      const srvTeam = resolveTeamAtTime(srvSide, ev.t, nearSideTeam, changeoverTimesSec);
      const d = acc[srvTeam];
      if (ev.call === 'IN') d.servesIn += 1;
      else if (ev.call === 'FAULT') d.servesFault += 1;
      recordServePlacement(d, srvSide, null, ev);
    }
  }

  // Rally outcomes & double faults
  let prevFaultServer: 'A' | 'B' | null = null;
  for (const r of rallies) {
    const { serverTeam, lastHitTeam } = inferRallyTeams(
      r,
      sorted,
      nearSideTeam,
      changeoverTimesSec
    );
    if (r.outcome === 'Ace' && serverTeam) {
      acc[serverTeam].aces += 1;
      acc[serverTeam].winners += 1;
      acc[serverTeam].ralliesWon += 1;
      prevFaultServer = null;
    } else if (r.outcome === 'Winner / Point' && lastHitTeam) {
      acc[lastHitTeam].winners += 1;
      acc[lastHitTeam].ralliesWon += 1;
      prevFaultServer = null;
    } else if (r.outcome === 'Out / Error' && lastHitTeam) {
      acc[lastHitTeam].errorsOut += 1;
      acc[oppositeTeam(lastHitTeam)].ralliesWon += 1;
      prevFaultServer = null;
    } else if (r.outcome === 'Serve Fault' && serverTeam) {
      if (prevFaultServer === serverTeam) {
        acc[serverTeam].doubleFaults += 1;
        acc[oppositeTeam(serverTeam)].ralliesWon += 1;
        prevFaultServer = null;
      } else {
        prevFaultServer = serverTeam;
      }
    } else {
      prevFaultServer = null;
    }
  }

  return acc;
}

function buildFromEventAcc(d: TeamEventAcc): PlayerMatchProStats {
  const servesCalled = d.servesIn + d.servesFault;
  const servesTotal = Math.max(d.servesHits, servesCalled);
  const shotsCalled = d.shotsIn + d.shotsOut;
  return {
    framesTracked: 0,
    distanceRunM: 0,
    maxSprintKmh: 0,
    netApproachPct: 0,
    avgDepthFromBaselineM: 0,
    totalShots: d.totalShots,
    avgShotSpeedKmh: d.shotSpeedCount > 0 ? roundTo(d.shotSpeedSum / d.shotSpeedCount, 1) : 0,
    maxShotSpeedKmh: roundTo(d.maxShotSpeedKmh, 1),
    ...(d.fhSpeedCount > 0 ? { avgForehandSpeedKmh: roundTo(d.fhSpeedSum / d.fhSpeedCount, 1) } : {}),
    ...(d.bhSpeedCount > 0 ? { avgBackhandSpeedKmh: roundTo(d.bhSpeedSum / d.bhSpeedCount, 1) } : {}),
    shotsIn: d.shotsIn,
    shotsOut: d.shotsOut,
    shotInPct: shotsCalled > 0 ? roundTo((100 * d.shotsIn) / shotsCalled, 1) : 0,
    winners: d.winners,
    errorsOut: d.errorsOut,
    ralliesWon: d.ralliesWon,
    servesTotal,
    servesIn: d.servesIn,
    servesFault: d.servesFault,
    serveInPct: servesCalled > 0 ? roundTo((100 * d.servesIn) / servesCalled, 1) : 0,
    avgServeSpeedKmh: d.serveSpeedCount > 0 ? roundTo(d.serveSpeedSum / d.serveSpeedCount, 1) : 0,
    maxServeSpeedKmh: roundTo(d.maxServeSpeedKmh, 1),
    aces: d.aces,
    doubleFaults: d.doubleFaults,
    deuceServesTotal: d.deuceServesTotal,
    deuceServesIn: d.deuceServesIn,
    adServesTotal: d.adServesTotal,
    adServesIn: d.adServesIn,
    serveWide: d.serveWide,
    serveBody: d.serveBody,
    serveT: d.serveT,
    strokeBreakdown: { ...d.strokeBreakdown },
    crosscourtShots: d.crosscourtShots,
    downTheLineShots: d.downTheLineShots,
    targetShort: d.targetShort,
    targetMid: d.targetMid,
    targetDeep: d.targetDeep,
  };
}

function mergeStaticSideStats(
  base: PlayerMatchProStats,
  side: CourtSide,
  sideStats: CourtSightSideStats,
  analytics: Pick<CourtSightMatchAnalytics, 'tactical'>
): PlayerMatchProStats {
  const oppSide = oppositeSide(side);
  const srvPlace = analytics.tactical?.servePlacement[side];
  const shotDir = analytics.tactical?.shotDirections[side];
  const oppBounce = analytics.tactical?.bounceZones[oppSide];

  const servesIn = sideStats.servesIn ?? base.servesIn;
  const servesFault = sideStats.servesFault ?? base.servesFault;
  const servesCalled = servesIn + servesFault;
  const servesTotal = sideStats.servesTotal ?? Math.max(base.servesTotal, servesCalled);

  const shotsIn = sideStats.shotsIn ?? base.shotsIn;
  const shotsOut = sideStats.shotsOut ?? base.shotsOut;
  const shotsCalled = shotsIn + shotsOut;

  return {
    ...base,
    framesTracked: sideStats.framesTracked,
    distanceRunM: sideStats.distanceRunM,
    maxSprintKmh: sideStats.maxSprintKmh,
    netApproachPct: sideStats.netApproachPct,
    avgDepthFromBaselineM: sideStats.avgDepthFromBaselineM,
    totalShots: sideStats.totalShots || base.totalShots,
    avgShotSpeedKmh: sideStats.avgShotSpeedKmh || base.avgShotSpeedKmh,
    maxShotSpeedKmh: Math.max(sideStats.maxShotSpeedKmh, base.maxShotSpeedKmh),
    ...(sideStats.avgForehandSpeedKmh !== undefined
      ? { avgForehandSpeedKmh: sideStats.avgForehandSpeedKmh }
      : {}),
    ...(sideStats.avgBackhandSpeedKmh !== undefined
      ? { avgBackhandSpeedKmh: sideStats.avgBackhandSpeedKmh }
      : {}),
    shotsIn,
    shotsOut,
    shotInPct:
      sideStats.shotInPct ?? (shotsCalled > 0 ? roundTo((100 * shotsIn) / shotsCalled, 1) : base.shotInPct),
    winners: sideStats.winners ?? base.winners,
    errorsOut: sideStats.errorsOut ?? base.errorsOut,
    ralliesWon: sideStats.ralliesWon ?? base.ralliesWon,
    servesTotal,
    servesIn,
    servesFault,
    serveInPct:
      sideStats.serveInPct ??
      (servesCalled > 0 ? roundTo((100 * servesIn) / servesCalled, 1) : base.serveInPct),
    avgServeSpeedKmh: sideStats.avgServeSpeedKmh ?? base.avgServeSpeedKmh,
    maxServeSpeedKmh: sideStats.maxServeSpeedKmh ?? base.maxServeSpeedKmh,
    aces: sideStats.aces ?? base.aces,
    doubleFaults: sideStats.doubleFaults ?? base.doubleFaults,
    deuceServesTotal: srvPlace?.deuceTotal ?? base.deuceServesTotal,
    deuceServesIn: srvPlace?.deuceIn ?? base.deuceServesIn,
    adServesTotal: srvPlace?.adTotal ?? base.adServesTotal,
    adServesIn: srvPlace?.adIn ?? base.adServesIn,
    serveWide: srvPlace?.wide ?? base.serveWide,
    serveBody: srvPlace?.body ?? base.serveBody,
    serveT: srvPlace?.t ?? base.serveT,
    strokeBreakdown:
      Object.keys(sideStats.strokeBreakdown ?? {}).length > 0
        ? { ...sideStats.strokeBreakdown }
        : base.strokeBreakdown,
    crosscourtShots: shotDir?.crosscourt ?? base.crosscourtShots,
    downTheLineShots: shotDir?.downTheLine ?? base.downTheLineShots,
    targetShort: oppBounce?.short ?? base.targetShort,
    targetMid: oppBounce?.mid ?? base.targetMid,
    targetDeep: oppBounce?.deep ?? base.targetDeep,
  };
}

/**
 * Computes changeover-aware Team A & Team B individual/team pro stats from CourtSight analytics.
 * Works across both v2 payloads (with movementBuckets + enriched sides) and legacy v1 imports.
 */
export function computeTeamProStatsFromAnalytics(
  analytics: Pick<
    CourtSightMatchAnalytics,
    | 'nearSideTeam'
    | 'changeoverTimesSec'
    | 'sides'
    | 'tactical'
    | 'courtPoints'
    | 'rallies'
    | 'movementBuckets'
  >
): { A: PlayerMatchProStats; B: PlayerMatchProStats } {
  const hasChangeovers = Boolean(
    analytics.changeoverTimesSec && analytics.changeoverTimesSec.length > 0
  );
  const evAcc = accumulateEventsAndRallies(
    analytics.courtPoints ?? [],
    analytics.rallies ?? [],
    analytics.nearSideTeam,
    analytics.changeoverTimesSec
  );

  let teamA = buildFromEventAcc(evAcc.A);
  let teamB = buildFromEventAcc(evAcc.B);

  if (!hasChangeovers) {
    const teamASide: CourtSide = analytics.nearSideTeam === 'A' ? 'near' : 'far';
    const teamBSide: CourtSide = analytics.nearSideTeam === 'A' ? 'far' : 'near';
    teamA = mergeStaticSideStats(teamA, teamASide, analytics.sides[teamASide], analytics);
    teamB = mergeStaticSideStats(teamB, teamBSide, analytics.sides[teamBSide], analytics);
    return { A: teamA, B: teamB };
  }

  // With changeovers: aggregate movement from time-bucketed telemetry if available
  const buckets = analytics.movementBuckets;
  if (buckets && buckets.length > 0) {
    const mov = {
      A: { frames: 0, distM: 0, netFrames: 0, depthSumM: 0, maxSprintKmh: 0 },
      B: { frames: 0, distM: 0, netFrames: 0, depthSumM: 0, maxSprintKmh: 0 },
    };
    for (const b of buckets) {
      const midT = 0.5 * (b.t0 + b.t1);
      for (const side of ['near', 'far'] as const) {
        const team = resolveTeamAtTime(
          side,
          midT,
          analytics.nearSideTeam,
          analytics.changeoverTimesSec
        );
        const s = b[side];
        const m = mov[team];
        m.frames += s.frames;
        m.distM += s.distM;
        m.netFrames += s.netFrames;
        m.depthSumM += s.depthSumM;
        if (s.maxSprintKmh > m.maxSprintKmh) m.maxSprintKmh = s.maxSprintKmh;
      }
    }

    const applyMovement = (target: PlayerMatchProStats, m: typeof mov.A) => ({
      ...target,
      framesTracked: m.frames,
      distanceRunM: roundTo(m.distM, 1),
      maxSprintKmh: roundTo(m.maxSprintKmh, 1),
      netApproachPct: m.frames > 0 ? roundTo((100 * m.netFrames) / m.frames, 1) : 0,
      avgDepthFromBaselineM: m.frames > 0 ? roundTo(m.depthSumM / m.frames, 2) : 0,
    });
    teamA = applyMovement(teamA, mov.A);
    teamB = applyMovement(teamB, mov.B);
  }

  return { A: teamA, B: teamB };
}
