import {
  buildGuestId,
  cleanDisplayName,
  isWalkInGuestId,
} from './guestIdentity';
import {
  computeMahjongMultiTableMeetSummary,
  filterMahjongEventsForTable,
  isMahjongSeatReplaceEvent,
  normalizeMahjongSeats,
  resolveMahjongEventSeatTimeline,
  resolveMahjongTables,
  resolveMeetMahjongConfig,
} from './mahjong';
import type {
  GuestPlayer,
  MahjongEvent,
  MahjongMeetSummary,
  MahjongPlayerRef,
  MahjongPlayerSummary,
  MahjongSeat,
  MahjongTableRecord,
  Match,
  Meet,
  MeetScheduleConfig,
  Participant,
  TeamSlot,
} from '../types';

export interface GuestMigrationTarget {
  uid: string;
  displayName: string;
}

export interface GuestMigrationOptions {
  /**
   * When true (e.g. super admin), also matches legacy random `guest_*` IDs
   * whose normalized player name hashes to `guest.id`.
   */
  matchLegacyByName?: boolean;
}

export interface MatchMigrationPlanItem {
  matchId: string;
  meetId: string;
  teamA: TeamSlot;
  teamB: TeamSlot;
}

export interface MahjongEventMigrationPlanItem {
  meetId: string;
  eventId: string;
  patch: {
    outgoingPlayer: MahjongPlayerRef;
    incomingPlayer: MahjongPlayerRef;
    note: string | null;
  };
}

export interface MeetMigrationPlanItem {
  meetId: string;
  title: string;
  date: string;
  patch: Record<string, unknown>;
  hasMahjongChanges: boolean;
  deduplicatedParticipant: boolean;
}

export interface GuestMigrationConflict {
  kind: 'match' | 'mahjong_meet';
  id: string;
  label: string;
  reason: string;
}

export interface GuestMigrationPlan {
  guestId: string;
  guestName: string;
  targetUserId: string;
  targetUserName: string;
  matchUpdates: MatchMigrationPlanItem[];
  meetUpdates: MeetMigrationPlanItem[];
  mahjongEventUpdates: MahjongEventMigrationPlanItem[];
  conflicts: GuestMigrationConflict[];
  summary: {
    matchesCount: number;
    meetsCount: number;
    mahjongMeetsCount: number;
    mahjongEventsCount: number;
    conflictsCount: number;
  };
}

export type MatchPlanResult =
  | { status: 'unchanged' }
  | { status: 'conflict'; reason: string }
  | { status: 'migrate'; teamA: TeamSlot; teamB: TeamSlot };

export type MeetPlanResult =
  | { status: 'unchanged' }
  | { status: 'conflict'; reason: string }
  | {
      status: 'migrate';
      patch: Record<string, unknown>;
      eventUpdates: MahjongEventMigrationPlanItem[];
      hasMahjongChanges: boolean;
      deduplicatedParticipant: boolean;
    };

export function matchesGuestIdentity(
  playerId: string | null | undefined,
  playerName: string | null | undefined,
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  matchLegacyByName = false
): boolean {
  if (!playerId) return false;
  if (playerId === guest.id) return true;
  if (!matchLegacyByName || !isWalkInGuestId(playerId)) return false;
  const cleaned = cleanDisplayName(playerName ?? '');
  if (!cleaned) return false;
  try {
    return buildGuestId(cleaned) === guest.id;
  } catch {
    return false;
  }
}

export function doesMeetReferenceGuest(
  meet: Pick<
    Meet,
    | 'participants'
    | 'participantUids'
    | 'scheduleConfig'
    | 'mahjongSeats'
    | 'mahjongTables'
    | 'mahjongSummary'
  >,
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  matchLegacyByName = false
): boolean {
  if (meet.participantUids?.includes(guest.id)) return true;
  if (
    meet.participants?.some((p) =>
      matchesGuestIdentity(p.id, p.displayName, guest, matchLegacyByName)
    )
  ) {
    return true;
  }
  if (
    meet.scheduleConfig?.fixedTeamPlayerIds?.some(
      ([a, b]) => a === guest.id || b === guest.id
    )
  ) {
    return true;
  }
  if (
    meet.mahjongSeats?.some((s) =>
      matchesGuestIdentity(s.playerId, s.displayName, guest, matchLegacyByName)
    )
  ) {
    return true;
  }
  if (meet.mahjongTables) {
    for (const table of Object.values(meet.mahjongTables)) {
      if (
        table.seats?.some((s) =>
          matchesGuestIdentity(
            s.playerId,
            s.displayName,
            guest,
            matchLegacyByName
          )
        )
      ) {
        return true;
      }
      if (
        table.summary?.players?.some((p) =>
          matchesGuestIdentity(
            p.playerId,
            p.displayName,
            guest,
            matchLegacyByName
          )
        )
      ) {
        return true;
      }
    }
  }
  if (
    meet.mahjongSummary?.players?.some((p) =>
      matchesGuestIdentity(p.playerId, p.displayName, guest, matchLegacyByName)
    )
  ) {
    return true;
  }
  return false;
}

export function planMatchMigration(
  match: Pick<Match, 'id' | 'meetId' | 'teamA' | 'teamB'>,
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  targetUser: GuestMigrationTarget,
  options?: GuestMigrationOptions
): MatchPlanResult {
  const matchLegacyByName = Boolean(options?.matchLegacyByName);
  const targetName = cleanDisplayName(targetUser.displayName) || 'Player';

  let foundGuest = false;
  let foundTarget = false;

  const inspectTeam = (team: TeamSlot) => {
    team.playerIds.forEach((pid, idx) => {
      if (pid === targetUser.uid) foundTarget = true;
      if (
        matchesGuestIdentity(
          pid,
          team.playerNames[idx],
          guest,
          matchLegacyByName
        )
      ) {
        foundGuest = true;
      }
    });
  };

  inspectTeam(match.teamA);
  inspectTeam(match.teamB);

  if (!foundGuest) return { status: 'unchanged' };
  if (foundTarget) {
    return {
      status: 'conflict',
      reason: `Both "${guest.displayName}" and "${targetName}" appear in this match.`,
    };
  }

  const rewriteTeam = (team: TeamSlot): TeamSlot => {
    const playerIds = [...team.playerIds];
    const playerNames = [...team.playerNames];
    for (let i = 0; i < playerIds.length; i += 1) {
      if (
        matchesGuestIdentity(
          playerIds[i],
          playerNames[i],
          guest,
          matchLegacyByName
        )
      ) {
        playerIds[i] = targetUser.uid;
        playerNames[i] = targetName;
      }
    }
    return { playerIds, playerNames };
  };

  return {
    status: 'migrate',
    teamA: rewriteTeam(match.teamA),
    teamB: rewriteTeam(match.teamB),
  };
}

function mergeFlags(
  existing?: readonly string[],
  incoming?: readonly string[]
): string[] | undefined {
  const combined: string[] = [];
  const seen = new Set<string>();
  for (const list of [existing, incoming]) {
    if (!list) continue;
    for (const flag of list) {
      if (flag && !seen.has(flag)) {
        seen.add(flag);
        combined.push(flag);
      }
    }
  }
  return combined.length > 0 ? combined : undefined;
}

function flagsEqual(a?: readonly string[], b?: readonly string[]): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    if (listA[i] !== listB[i]) return false;
  }
  return true;
}

function migrateSummaryPlayersDirectly(
  summary: MahjongMeetSummary,
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  targetUser: GuestMigrationTarget,
  matchLegacyByName: boolean,
  now: number
): { summary: MahjongMeetSummary; changed: boolean } {
  const targetName = cleanDisplayName(targetUser.displayName) || 'Player';
  let changed = false;
  const merged = new Map<string, MahjongPlayerSummary>();

  for (const p of summary.players) {
    const isGuest = matchesGuestIdentity(
      p.playerId,
      p.displayName,
      guest,
      matchLegacyByName
    );
    const nextPlayer: MahjongPlayerSummary = isGuest
      ? {
          ...p,
          playerId: targetUser.uid,
          displayName: targetName,
          isGuestWalkIn: false,
        }
      : { ...p };
    if (isGuest) changed = true;

    const existing = merged.get(nextPlayer.playerId);
    if (!existing) {
      merged.set(nextPlayer.playerId, nextPlayer);
    } else {
      const tableIds = Array.from(
        new Set([...(existing.tableIds ?? []), ...(nextPlayer.tableIds ?? [])])
      );
      existing.displayName = targetName;
      existing.isGuestWalkIn = false;
      existing.isSeated = Boolean(existing.isSeated || nextPlayer.isSeated);
      if (tableIds.length > 0) existing.tableIds = tableIds;
      if (nextPlayer.isSeated && nextPlayer.activeTableId) {
        existing.activeTableId = nextPlayer.activeTableId;
        existing.activeTableLabel = nextPlayer.activeTableLabel ?? null;
      }
      existing.handsPlayed =
        (existing.handsPlayed ?? 0) + (nextPlayer.handsPlayed ?? 0);
      existing.netPoints += nextPlayer.netPoints;
      existing.handsWon += nextPlayer.handsWon;
      existing.selfDraws += nextPlayer.selfDraws;
      existing.discardWins += nextPlayer.discardWins;
      existing.baoWins += nextPlayer.baoWins;
      existing.dealIns += nextPlayer.dealIns;
      existing.kongs += nextPlayer.kongs;
      existing.instantPoints += nextPlayer.instantPoints;
      if (nextPlayer.highestHandScore > existing.highestHandScore) {
        existing.highestHandScore = nextPlayer.highestHandScore;
        existing.highestHandName = nextPlayer.highestHandName ?? null;
        existing.highestHandBreakdown = nextPlayer.highestHandBreakdown ?? null;
      }
    }
  }

  if (!changed) return { summary, changed: false };
  return {
    summary: {
      ...summary,
      players: Array.from(merged.values()),
      updatedAt: now,
    },
    changed: true,
  };
}

function hasSimultaneousSeatConflict(
  seats: readonly MahjongSeat[],
  tableEvents: readonly MahjongEvent[],
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  targetUid: string,
  matchLegacyByName: boolean
): boolean {
  const checkFour = (four: readonly MahjongSeat[]): boolean => {
    let hasGuest = false;
    let hasTarget = false;
    for (const s of four) {
      if (s.playerId === targetUid) hasTarget = true;
      if (
        matchesGuestIdentity(s.playerId, s.displayName, guest, matchLegacyByName)
      ) {
        hasGuest = true;
      }
    }
    return hasGuest && hasTarget;
  };

  if (checkFour(seats)) return true;

  const timeline = resolveMahjongEventSeatTimeline(seats, tableEvents);
  if (checkFour(timeline.initialSeats)) return true;
  if (checkFour(timeline.finalSeats)) return true;
  for (const snapshot of timeline.seatsAtEventId.values()) {
    if (checkFour(snapshot)) return true;
  }
  return false;
}

export function planMeetMigration(
  meet: Meet,
  mahjongEvents: readonly MahjongEvent[],
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  targetUser: GuestMigrationTarget,
  now = Date.now(),
  options?: GuestMigrationOptions
): MeetPlanResult {
  const matchLegacyByName = Boolean(options?.matchLegacyByName);
  const targetName = cleanDisplayName(targetUser.displayName) || 'Player';
  const patch: Record<string, unknown> = {};
  let changed = false;
  let hasMahjongChanges = false;
  let deduplicatedParticipant = false;
  const eventUpdates: MahjongEventMigrationPlanItem[] = [];

  // 1. Participants & participantUids
  const participants = [...(meet.participants ?? [])];
  const guestParticipantIndices: number[] = [];
  let targetParticipantIndex = -1;

  participants.forEach((p, idx) => {
    if (p.id === targetUser.uid) {
      targetParticipantIndex = idx;
    } else if (
      matchesGuestIdentity(p.id, p.displayName, guest, matchLegacyByName)
    ) {
      guestParticipantIndices.push(idx);
    }
  });

  if (guestParticipantIndices.length > 0) {
    const guestParts = guestParticipantIndices.map((idx) => participants[idx]);
    const earliestGuestJoinedAt = guestParts.reduce(
      (min, p) => Math.min(min, p.joinedAt),
      guestParts[0].joinedAt
    );
    let mergedGuestFlags: string[] | undefined;
    for (const gp of guestParts) {
      mergedGuestFlags = mergeFlags(mergedGuestFlags, gp.flags);
    }

    let nextParticipants: Participant[];
    if (targetParticipantIndex >= 0) {
      deduplicatedParticipant = true;
      const existingTarget = participants[targetParticipantIndex];
      const nextJoinedAt = Math.min(
        existingTarget.joinedAt,
        earliestGuestJoinedAt
      );
      const nextFlags = mergeFlags(existingTarget.flags, mergedGuestFlags);
      const targetChanged =
        nextJoinedAt !== existingTarget.joinedAt ||
        !flagsEqual(existingTarget.flags, nextFlags);

      nextParticipants = participants
        .filter((_, idx) => !guestParticipantIndices.includes(idx))
        .map((p) => {
          if (p.id !== targetUser.uid || !targetChanged) return p;
          const updated: Participant = {
            ...p,
            joinedAt: nextJoinedAt,
            isGuestWalkIn: false,
          };
          if (nextFlags) {
            updated.flags = nextFlags;
          }
          return updated;
        });
    } else {
      const firstGuestIdx = guestParticipantIndices[0];
      const replacement: Participant = {
        id: targetUser.uid,
        displayName: targetName,
        isGuestWalkIn: false,
        joinedAt: earliestGuestJoinedAt,
        ...(mergedGuestFlags ? { flags: mergedGuestFlags } : {}),
      };
      nextParticipants = participants
        .map((p, idx) => (idx === firstGuestIdx ? replacement : p))
        .filter(
          (_, idx) =>
            idx === firstGuestIdx || !guestParticipantIndices.includes(idx)
        );
    }

    patch.participants = nextParticipants;
    patch.participantUids = Array.from(
      new Set(nextParticipants.map((p) => p.id))
    );
    changed = true;
  } else if (meet.participantUids?.includes(guest.id)) {
    const nextUids = Array.from(
      new Set(
        meet.participantUids.map((uid) =>
          uid === guest.id ? targetUser.uid : uid
        )
      )
    );
    patch.participantUids = nextUids;
    changed = true;
  }

  // 2. scheduleConfig.fixedTeamPlayerIds
  if (meet.scheduleConfig?.fixedTeamPlayerIds?.length) {
    let pairsChanged = false;
    const seenPairs = new Set<string>();
    const nextPairs: [string, string][] = [];

    for (const [rawA, rawB] of meet.scheduleConfig.fixedTeamPlayerIds) {
      const a = rawA === guest.id ? targetUser.uid : rawA;
      const b = rawB === guest.id ? targetUser.uid : rawB;
      if (a !== rawA || b !== rawB) pairsChanged = true;
      if (a === b) {
        pairsChanged = true;
        continue;
      }
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seenPairs.has(key)) {
        pairsChanged = true;
        continue;
      }
      seenPairs.add(key);
      nextPairs.push([a, b]);
    }

    if (pairsChanged) {
      const nextConfig: MeetScheduleConfig = {
        courtsCount: meet.scheduleConfig.courtsCount,
        format: meet.scheduleConfig.format,
        generationMode: meet.scheduleConfig.generationMode,
        autoAdjustOop: Boolean(meet.scheduleConfig.autoAdjustOop),
        ...(nextPairs.length > 0 ? { fixedTeamPlayerIds: nextPairs } : {}),
      };
      patch.scheduleConfig = nextConfig;
      changed = true;
    }
  }

  // 3. Mahjong seats, multi-table summaries, meet summary, and seat_replace events
  if (meet.sport === 'mahjong') {
    const resolvedTables = resolveMahjongTables(meet, mahjongEvents);

    // Check for simultaneous-seat conflict on any table
    for (const table of resolvedTables) {
      if (!table.seats || table.seats.length !== 4) continue;
      const tableEvents = filterMahjongEventsForTable(
        mahjongEvents,
        table.tableId,
        resolvedTables
      );
      if (
        hasSimultaneousSeatConflict(
          table.seats,
          tableEvents,
          guest,
          targetUser.uid,
          matchLegacyByName
        )
      ) {
        return {
          status: 'conflict',
          reason: `Both "${guest.displayName}" and "${targetName}" were seated simultaneously at ${table.label} in "${meet.title}".`,
        };
      }
    }

    // Rewrite seat_replace events
    const updatedEvents: MahjongEvent[] = mahjongEvents.map((ev) => {
      if (!isMahjongSeatReplaceEvent(ev)) return ev;
      const outMatches = matchesGuestIdentity(
        ev.outgoingPlayer.playerId,
        ev.outgoingPlayer.displayName,
        guest,
        matchLegacyByName
      );
      const inMatches = matchesGuestIdentity(
        ev.incomingPlayer.playerId,
        ev.incomingPlayer.displayName,
        guest,
        matchLegacyByName
      );
      if (!outMatches && !inMatches) return ev;

      const nextOut: MahjongPlayerRef = outMatches
        ? {
            playerId: targetUser.uid,
            displayName: targetName,
            isGuestWalkIn: false,
          }
        : {
            playerId: ev.outgoingPlayer.playerId,
            displayName: ev.outgoingPlayer.displayName,
            isGuestWalkIn: Boolean(ev.outgoingPlayer.isGuestWalkIn),
          };
      const nextIn: MahjongPlayerRef = inMatches
        ? {
            playerId: targetUser.uid,
            displayName: targetName,
            isGuestWalkIn: false,
          }
        : {
            playerId: ev.incomingPlayer.playerId,
            displayName: ev.incomingPlayer.displayName,
            isGuestWalkIn: Boolean(ev.incomingPlayer.isGuestWalkIn),
          };

      const defaultOldNote = `${ev.outgoingPlayer.displayName} → ${ev.incomingPlayer.displayName}`;
      const nextNote =
        ev.note === defaultOldNote
          ? `${nextOut.displayName} → ${nextIn.displayName}`
          : (ev.note ?? null);

      eventUpdates.push({
        meetId: meet.id,
        eventId: ev.id,
        patch: {
          outgoingPlayer: nextOut,
          incomingPlayer: nextIn,
          note: nextNote,
        },
      });
      hasMahjongChanges = true;

      return {
        ...ev,
        outgoingPlayer: nextOut,
        incomingPlayer: nextIn,
        note: nextNote,
      };
    });

    // Rewrite seats in resolved tables
    let seatsChanged = false;
    const updatedTables = resolvedTables.map((table) => {
      if (!table.seats || table.seats.length !== 4) return table;
      let tableChanged = false;
      const nextSeats: MahjongSeat[] = table.seats.map((s) => {
        if (
          !matchesGuestIdentity(
            s.playerId,
            s.displayName,
            guest,
            matchLegacyByName
          )
        ) {
          return s;
        }
        tableChanged = true;
        seatsChanged = true;
        return {
          seatIndex: s.seatIndex,
          playerId: targetUser.uid,
          displayName: targetName,
          isGuestWalkIn: false,
        };
      });
      return tableChanged ? { ...table, seats: nextSeats } : table;
    });

    const summaryReferencesGuest =
      Boolean(
        meet.mahjongSummary?.players?.some((p) =>
          matchesGuestIdentity(
            p.playerId,
            p.displayName,
            guest,
            matchLegacyByName
          )
        )
      ) ||
      Boolean(
        meet.mahjongTables &&
          Object.values(meet.mahjongTables).some((t) =>
            t.summary?.players?.some((p) =>
              matchesGuestIdentity(
                p.playerId,
                p.displayName,
                guest,
                matchLegacyByName
              )
            )
          )
      );

    if (seatsChanged || eventUpdates.length > 0 || summaryReferencesGuest) {
      hasMahjongChanges = true;
      changed = true;

      const hasAnyValidTableSeats = updatedTables.some(
        (t) => t.seats && t.seats.length === 4
      );

      if (hasAnyValidTableSeats && updatedEvents.length > 0) {
        const config = resolveMeetMahjongConfig(
          meet.scoringPresetId,
          meet.mahjongConfig
        );
        const { meetSummary, perTableSummaries } =
          computeMahjongMultiTableMeetSummary(
            updatedTables,
            updatedEvents,
            config,
            now
          );

        const nextTablesMap: Record<string, MahjongTableRecord> = {};
        for (const t of updatedTables) {
          const existingRec = meet.mahjongTables?.[t.tableId];
          const computedSummary =
            perTableSummaries.get(t.tableId) ?? existingRec?.summary ?? null;
          if (t.seats && t.seats.length === 4) {
            nextTablesMap[t.tableId] = {
              tableId: t.tableId,
              label: t.label,
              seats: normalizeMahjongSeats(t.seats),
              summary: computedSummary,
              updatedAt: now,
            };
          } else if (existingRec && existingRec.seats?.length === 4) {
            nextTablesMap[t.tableId] = existingRec;
          }
        }

        if (Object.keys(nextTablesMap).length > 0) {
          patch.mahjongTables = nextTablesMap;
        }
        if (updatedTables[0]?.seats && updatedTables[0].seats.length === 4) {
          patch.mahjongSeats = normalizeMahjongSeats(updatedTables[0].seats);
        }
        if (meetSummary) {
          patch.mahjongSummary = meetSummary;
        }
      } else {
        // No events recorded yet (seats-only or legacy summary-only meet)
        if (updatedTables[0]?.seats && updatedTables[0].seats.length === 4) {
          patch.mahjongSeats = normalizeMahjongSeats(updatedTables[0].seats);
        }
        if (meet.mahjongTables) {
          const nextTablesMap: Record<string, MahjongTableRecord> = {};
          for (const [tid, rec] of Object.entries(meet.mahjongTables)) {
            const matchedTable = updatedTables.find((t) => t.tableId === tid);
            const nextSeats =
              matchedTable?.seats && matchedTable.seats.length === 4
                ? normalizeMahjongSeats(matchedTable.seats)
                : rec.seats;
            const nextSummary = rec.summary
              ? migrateSummaryPlayersDirectly(
                  rec.summary,
                  guest,
                  targetUser,
                  matchLegacyByName,
                  now
                ).summary
              : rec.summary ?? null;
            nextTablesMap[tid] = {
              ...rec,
              seats: nextSeats,
              summary: nextSummary,
              updatedAt: now,
            };
          }
          patch.mahjongTables = nextTablesMap;
        }
        if (meet.mahjongSummary) {
          patch.mahjongSummary = migrateSummaryPlayersDirectly(
            meet.mahjongSummary,
            guest,
            targetUser,
            matchLegacyByName,
            now
          ).summary;
        }
      }
    }
  }

  if (!changed) return { status: 'unchanged' };

  return {
    status: 'migrate',
    patch,
    eventUpdates,
    hasMahjongChanges,
    deduplicatedParticipant,
  };
}

export function buildGuestMigrationPlan(
  matches: readonly Match[],
  meets: readonly Meet[],
  mahjongEventsByMeetId: ReadonlyMap<string, readonly MahjongEvent[]>,
  guest: Pick<GuestPlayer, 'id' | 'displayName'>,
  targetUser: GuestMigrationTarget,
  now = Date.now(),
  options?: GuestMigrationOptions
): GuestMigrationPlan {
  const targetName = cleanDisplayName(targetUser.displayName) || 'Player';
  const matchUpdates: MatchMigrationPlanItem[] = [];
  const meetUpdates: MeetMigrationPlanItem[] = [];
  const mahjongEventUpdates: MahjongEventMigrationPlanItem[] = [];
  const conflicts: GuestMigrationConflict[] = [];

  for (const match of matches) {
    const result = planMatchMigration(match, guest, targetUser, options);
    if (result.status === 'conflict') {
      conflicts.push({
        kind: 'match',
        id: match.id,
        label: `Match R${match.round} (${match.teamA.playerNames.join(' & ')} vs ${match.teamB.playerNames.join(' & ')})`,
        reason: result.reason,
      });
    } else if (result.status === 'migrate') {
      matchUpdates.push({
        matchId: match.id,
        meetId: match.meetId,
        teamA: result.teamA,
        teamB: result.teamB,
      });
    }
  }

  for (const meet of meets) {
    const events = mahjongEventsByMeetId.get(meet.id) ?? [];
    const result = planMeetMigration(
      meet,
      events,
      guest,
      targetUser,
      now,
      options
    );
    if (result.status === 'conflict') {
      conflicts.push({
        kind: 'mahjong_meet',
        id: meet.id,
        label: meet.title,
        reason: result.reason,
      });
    } else if (result.status === 'migrate') {
      meetUpdates.push({
        meetId: meet.id,
        title: meet.title,
        date: meet.date,
        patch: result.patch,
        hasMahjongChanges: result.hasMahjongChanges,
        deduplicatedParticipant: result.deduplicatedParticipant,
      });
      mahjongEventUpdates.push(...result.eventUpdates);
    }
  }

  const mahjongMeetsCount = meetUpdates.filter(
    (m) => m.hasMahjongChanges
  ).length;

  return {
    guestId: guest.id,
    guestName: guest.displayName,
    targetUserId: targetUser.uid,
    targetUserName: targetName,
    matchUpdates,
    meetUpdates,
    mahjongEventUpdates,
    conflicts,
    summary: {
      matchesCount: matchUpdates.length,
      meetsCount: meetUpdates.length,
      mahjongMeetsCount,
      mahjongEventsCount: mahjongEventUpdates.length,
      conflictsCount: conflicts.length,
    },
  };
}
