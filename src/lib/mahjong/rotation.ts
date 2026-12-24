import { MAHJONG_WINDS } from './catalog';
import {
  getEffectiveMahjongBreakdown,
  resolveMahjongWinHandName,
} from './scoring';
import type {
  CourtBooking,
  MahjongConfig,
  MahjongEvent,
  MahjongMeetSummary,
  MahjongPlayerRef,
  MahjongPlayerSummary,
  MahjongSeat,
  MahjongSeatIndex,
  MahjongTableRecord,
  MahjongWind,
  Meet,
} from '../../types';

export const DEFAULT_MAHJONG_TABLE_ID = 'table-1';

export interface ResolvedMahjongTable {
  tableId: string;
  tableIndex: number;
  label: string;
  booking?: CourtBooking;
  seats: MahjongSeat[] | null;
  storedSummary: MahjongMeetSummary | null;
  isArchivedBooking?: boolean;
}

export interface MahjongTableState {
  roundNumber: number;
  tableWindIndex: MahjongSeatIndex;
  tableWind: MahjongWind;
  dealerSeat: MahjongSeatIndex;
  streak: number;
  totalHands: number;
  totalWins: number;
  totalDraws: number;
  totalInstants: number;
  totals: [number, number, number, number];
}

export type MahjongSeatReplaceEvent = MahjongEvent & {
  type: 'adjustment';
  adjustmentKind: 'seat_replace';
  replacedSeat: MahjongSeatIndex;
  outgoingPlayer: MahjongPlayerRef;
  incomingPlayer: MahjongPlayerRef;
};

export function isMahjongSeatReplaceEvent(
  ev: MahjongEvent
): ev is MahjongSeatReplaceEvent {
  return (
    ev.type === 'adjustment' &&
    ev.adjustmentKind === 'seat_replace' &&
    ev.replacedSeat !== undefined &&
    Boolean(ev.outgoingPlayer?.playerId) &&
    Boolean(ev.incomingPlayer?.playerId)
  );
}

export function normalizeMahjongSeats(
  seats: readonly MahjongSeat[]
): [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat] {
  const ordered = ([0, 1, 2, 3] as MahjongSeatIndex[]).map((idx) => {
    const found = seats.find((s) => s.seatIndex === idx);
    return {
      seatIndex: idx,
      playerId: found?.playerId ?? `seat-${idx}`,
      displayName: found?.displayName ?? `Seat ${idx + 1}`,
      isGuestWalkIn: Boolean(found?.isGuestWalkIn),
    };
  });
  return ordered as [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat];
}

export interface MahjongEventSeatTimeline {
  initialSeats: [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat];
  seatsAtEventId: Map<string, MahjongSeat[]>;
  finalSeats: [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat];
}

/**
 * Reconstructs the exact 4 seated players at every event in chronological order.
 *
 * Works backward from `currentSeats` through active `seat_replace` events to recover
 * the initial 4 seats at seq 0 (supporting legacy meets whose earlier events predate
 * player substitutions), then replays forward to snapshot seats for every event.
 */
export function resolveMahjongEventSeatTimeline(
  currentSeats: readonly MahjongSeat[],
  events: readonly MahjongEvent[]
): MahjongEventSeatTimeline {
  const normalizedCurrent = normalizeMahjongSeats(currentSeats);
  const ordered = sortEventsChronologically(events);

  const initialSeats = normalizedCurrent.map((s) => ({ ...s })) as [
    MahjongSeat,
    MahjongSeat,
    MahjongSeat,
    MahjongSeat,
  ];

  for (let i = ordered.length - 1; i >= 0; i--) {
    const ev = ordered[i];
    if (ev.voided || !isMahjongSeatReplaceEvent(ev)) continue;
    const idx = ev.replacedSeat;
    initialSeats[idx] = {
      seatIndex: idx,
      playerId: ev.outgoingPlayer.playerId,
      displayName: ev.outgoingPlayer.displayName,
      isGuestWalkIn: Boolean(ev.outgoingPlayer.isGuestWalkIn),
    };
  }

  const active = initialSeats.map((s) => ({ ...s })) as [
    MahjongSeat,
    MahjongSeat,
    MahjongSeat,
    MahjongSeat,
  ];
  const seatsAtEventId = new Map<string, MahjongSeat[]>();

  for (const ev of ordered) {
    seatsAtEventId.set(
      ev.id,
      active.map((s) => ({ ...s }))
    );
    if (ev.voided) continue;
    if (isMahjongSeatReplaceEvent(ev)) {
      const idx = ev.replacedSeat;
      active[idx] = {
        seatIndex: idx,
        playerId: ev.incomingPlayer.playerId,
        displayName: ev.incomingPlayer.displayName,
        isGuestWalkIn: Boolean(ev.incomingPlayer.isGuestWalkIn),
      };
    }
  }

  return {
    initialSeats,
    seatsAtEventId,
    finalSeats: active,
  };
}

/**
 * Computes the resulting 4 active seats after voiding a specific event
 * (e.g., undoing a player replacement restores the outgoing player to their seat).
 */
export function computeSeatsAfterVoidingEvent(
  currentSeats: readonly MahjongSeat[],
  existingEvents: readonly MahjongEvent[],
  voidEventId: string
): [MahjongSeat, MahjongSeat, MahjongSeat, MahjongSeat] {
  const { initialSeats } = resolveMahjongEventSeatTimeline(
    currentSeats,
    existingEvents
  );
  const next = initialSeats.map((s) => ({ ...s })) as [
    MahjongSeat,
    MahjongSeat,
    MahjongSeat,
    MahjongSeat,
  ];

  for (const ev of sortEventsChronologically(existingEvents)) {
    if (ev.voided || ev.id === voidEventId) continue;
    if (isMahjongSeatReplaceEvent(ev)) {
      const idx = ev.replacedSeat;
      next[idx] = {
        seatIndex: idx,
        playerId: ev.incomingPlayer.playerId,
        displayName: ev.incomingPlayer.displayName,
        isGuestWalkIn: Boolean(ev.incomingPlayer.isGuestWalkIn),
      };
    }
  }

  return next;
}

export function getSeatWind(
  seatIndex: MahjongSeatIndex,
  dealerSeat: MahjongSeatIndex
): MahjongWind {
  const idx = ((seatIndex - dealerSeat + 4) % 4) as MahjongSeatIndex;
  return MAHJONG_WINDS[idx].id;
}

export function getSeatWindIndex(
  seatIndex: MahjongSeatIndex,
  dealerSeat: MahjongSeatIndex
): MahjongSeatIndex {
  return ((seatIndex - dealerSeat + 4) % 4) as MahjongSeatIndex;
}

export function sortEventsChronologically(
  events: readonly MahjongEvent[]
): MahjongEvent[] {
  return [...events].sort(
    (a, b) => a.seq - b.seq || a.createdAt - b.createdAt
  );
}

/**
 * Deterministically derives current round number, table wind, dealer seat,
 * streak, and cumulative net scores from the append-only event ledger.
 *
 * Wind rotation rule:
 * - Starts at Round 1, Table Wind = East (0), Dealer = Seat 0 (starting East player).
 * - Official MCR (variant === 'mcr'): Dealer ALWAYS rotates clockwise after every hand
 *   (win or draw, regardless of who won), advancing Table Wind every 4 hands (16-hand match).
 * - SG / HK:
 *   - If Dealer wins: Dealer stays, streak += 1, roundNumber += 1, Table Wind stays.
 *   - If Non-dealer wins: Dealer rotates clockwise (dealer + 1) % 4, streak = 0, roundNumber += 1.
 *     When Dealer wraps back to Seat 0 (the starting East player), Table Wind advances
 *     East -> South -> West -> North -> East.
 *   - Draw round: increments roundNumber and follows config.drawRule ('stay' or 'rotate').
 * - Instant payout / adjustment (including seat replacements): updates totals only;
 *   does NOT advance round, rotate dealer, or alter seat winds.
 */
export function computeMahjongTableState(
  events: readonly MahjongEvent[],
  config: Pick<MahjongConfig, 'drawRule'> &
    Partial<Pick<MahjongConfig, 'variant'>>
): MahjongTableState {
  let roundNumber = 1;
  let tableWindIndex: MahjongSeatIndex = 0;
  let dealerSeat: MahjongSeatIndex = 0;
  let streak = 0;
  let totalWins = 0;
  let totalDraws = 0;
  let totalInstants = 0;
  const totals: [number, number, number, number] = [0, 0, 0, 0];

  const isMcr = config.variant === 'mcr';
  const ordered = sortEventsChronologically(events);

  for (const ev of ordered) {
    if (ev.voided) continue;

    for (let i = 0; i < 4; i++) {
      totals[i] += ev.deltas[i] ?? 0;
    }

    if (ev.type === 'win') {
      totalWins += 1;
      roundNumber += 1;
      if (!isMcr && ev.winnerSeat === dealerSeat) {
        streak += 1;
      } else {
        const nextDealer = ((dealerSeat + 1) % 4) as MahjongSeatIndex;
        dealerSeat = nextDealer;
        streak = 0;
        if (nextDealer === 0) {
          tableWindIndex = ((tableWindIndex + 1) % 4) as MahjongSeatIndex;
        }
      }
    } else if (ev.type === 'draw') {
      totalDraws += 1;
      roundNumber += 1;
      if (isMcr || config.drawRule === 'rotate') {
        const nextDealer = ((dealerSeat + 1) % 4) as MahjongSeatIndex;
        dealerSeat = nextDealer;
        streak = 0;
        if (nextDealer === 0) {
          tableWindIndex = ((tableWindIndex + 1) % 4) as MahjongSeatIndex;
        }
      } else {
        streak += 1;
      }
    } else if (ev.type === 'instant') {
      totalInstants += 1;
    }
  }

  return {
    roundNumber,
    tableWindIndex,
    tableWind: MAHJONG_WINDS[tableWindIndex].id,
    dealerSeat,
    streak,
    totalHands: totalWins + totalDraws,
    totalWins,
    totalDraws,
    totalInstants,
    totals,
  };
}

export function computeMahjongMeetSummary(
  seats: readonly MahjongSeat[],
  events: readonly MahjongEvent[],
  config: MahjongConfig,
  now = Date.now()
): MahjongMeetSummary {
  const state = computeMahjongTableState(events, config);
  const currentSeats = normalizeMahjongSeats(seats);
  const orderedEvents = sortEventsChronologically(events);
  const timeline = resolveMahjongEventSeatTimeline(currentSeats, orderedEvents);

  const playerMap = new Map<string, MahjongPlayerSummary>();

  function getOrCreatePlayer(seat: MahjongSeat): MahjongPlayerSummary {
    const existing = playerMap.get(seat.playerId);
    if (existing) {
      if (seat.displayName) existing.displayName = seat.displayName;
      existing.isGuestWalkIn = Boolean(seat.isGuestWalkIn);
      existing.seatIndex = seat.seatIndex;
      return existing;
    }
    const created: MahjongPlayerSummary = {
      seatIndex: seat.seatIndex,
      playerId: seat.playerId,
      displayName: seat.displayName,
      isGuestWalkIn: Boolean(seat.isGuestWalkIn),
      isSeated: false,
      handsPlayed: 0,
      netPoints: 0,
      handsWon: 0,
      selfDraws: 0,
      discardWins: 0,
      baoWins: 0,
      dealIns: 0,
      kongs: 0,
      instantPoints: 0,
      highestHandScore: 0,
      highestHandName: null,
      highestHandBreakdown: null,
    };
    playerMap.set(seat.playerId, created);
    return created;
  }

  for (const ev of orderedEvents) {
    if (ev.voided) continue;
    if (isMahjongSeatReplaceEvent(ev)) continue;

    const evSeats = timeline.seatsAtEventId.get(ev.id) ?? currentSeats;
    const isHandEvent = ev.type === 'win' || ev.type === 'draw';
    const hasNonZeroDelta = ev.deltas.some((d) => (d ?? 0) !== 0);

    if (isHandEvent || ev.type === 'instant' || hasNonZeroDelta) {
      for (let i = 0; i < 4; i++) {
        const seatPlayer = evSeats[i];
        if (!seatPlayer) continue;
        const p = getOrCreatePlayer(seatPlayer);
        p.netPoints += ev.deltas[i] ?? 0;
        if (isHandEvent) {
          p.handsPlayed = (p.handsPlayed ?? 0) + 1;
        }
      }
    }

    if (ev.type === 'win' && ev.winnerSeat !== undefined) {
      const winnerSeatObj = evSeats[ev.winnerSeat];
      if (winnerSeatObj) {
        const winner = getOrCreatePlayer(winnerSeatObj);
        winner.handsWon += 1;
        if (ev.winMethod === 'self_draw') {
          winner.selfDraws += 1;
        } else if (ev.winMethod === 'bao') {
          winner.baoWins += 1;
        } else {
          winner.discardWins += 1;
          if (ev.shooterSeat !== undefined && ev.shooterSeat !== null) {
            const shooterSeatObj = evSeats[ev.shooterSeat];
            if (shooterSeatObj) {
              getOrCreatePlayer(shooterSeatObj).dealIns += 1;
            }
          }
        }

        const handScore = ev.effectiveScore ?? ev.calculatedScore ?? 0;
        const resolvedName = resolveMahjongWinHandName(ev);
        const effectiveBreakdown = getEffectiveMahjongBreakdown(ev);
        if (
          handScore > winner.highestHandScore ||
          (handScore === winner.highestHandScore &&
            (!winner.highestHandName ||
              (!winner.highestHandBreakdown?.length &&
                effectiveBreakdown.length > 0)))
        ) {
          winner.highestHandScore = handScore;
          winner.highestHandName = resolvedName;
          winner.highestHandBreakdown =
            effectiveBreakdown.length > 0 ? effectiveBreakdown : null;
        }
      }
    } else if (ev.type === 'instant' && ev.receiverSeat !== undefined) {
      for (let i = 0; i < 4; i++) {
        const seatPlayer = evSeats[i];
        if (!seatPlayer) continue;
        getOrCreatePlayer(seatPlayer).instantPoints += ev.deltas[i] ?? 0;
      }
      if (
        ev.instantKind === 'exposedKong' ||
        ev.instantKind === 'concealedKong'
      ) {
        const receiverSeatObj = evSeats[ev.receiverSeat];
        if (receiverSeatObj) {
          getOrCreatePlayer(receiverSeatObj).kongs += 1;
        }
      }
    }
  }

  // Ensure all 4 currently seated players exist and are marked seated with their current seatIndex
  const seatedIds = new Set<string>();
  const seatedPlayers: MahjongPlayerSummary[] = currentSeats.map((seat) => {
    seatedIds.add(seat.playerId);
    const entry = getOrCreatePlayer(seat);
    entry.seatIndex = seat.seatIndex;
    entry.displayName = seat.displayName;
    entry.isGuestWalkIn = Boolean(seat.isGuestWalkIn);
    entry.isSeated = true;
    return entry;
  });

  // Retired / subbed-out players who participated in at least one hand or payout
  const retiredPlayers: MahjongPlayerSummary[] = [];
  for (const [playerId, entry] of playerMap.entries()) {
    if (seatedIds.has(playerId)) continue;
    entry.isSeated = false;
    retiredPlayers.push(entry);
  }
  retiredPlayers.sort(
    (a, b) =>
      b.netPoints - a.netPoints ||
      b.handsWon - a.handsWon ||
      a.displayName.localeCompare(b.displayName)
  );

  return {
    variant: config.variant,
    totalHands: state.totalHands,
    totalWins: state.totalWins,
    totalDraws: state.totalDraws,
    totalInstants: state.totalInstants,
    currentRound: state.roundNumber,
    currentTableWind: state.tableWind,
    currentDealerSeat: state.dealerSeat,
    dealerStreak: state.streak,
    players: [...seatedPlayers, ...retiredPlayers],
    updatedAt: now,
  };
}

function getValidFourSeats(
  seats?: readonly MahjongSeat[] | null
): MahjongSeat[] | null {
  if (!seats || seats.length !== 4) return null;
  return normalizeMahjongSeats(seats);
}

type MahjongMeetTableSource = Pick<
  Meet,
  'courtBookings' | 'mahjongSeats' | 'mahjongTables' | 'mahjongSummary'
>;

/**
 * Resolves the ordered list of Mahjong tables for a meet based on its booked
 * tables (`courtBookings`), seamlessly supporting legacy single-table meets,
 * zero-booking meets upgraded to multiple booked tables, and archived tables
 * whose booking was removed after play had already begun.
 */
export function resolveMahjongTables(
  meet: MahjongMeetTableSource,
  events?: readonly MahjongEvent[]
): ResolvedMahjongTable[] {
  const bookings = meet.courtBookings ?? [];
  const storedTables: Record<string, MahjongTableRecord> =
    meet.mahjongTables ?? {};
  const hasStoredTables = Object.keys(storedTables).length > 0;
  const legacySeats = getValidFourSeats(meet.mahjongSeats);
  const allEvents = events ?? [];

  const bookingIdSet = new Set(bookings.map((b) => b.id));
  const defaultStored = storedTables[DEFAULT_MAHJONG_TABLE_ID];
  const hasDefaultEvents = allEvents.some(
    (ev) => ev.tableId === DEFAULT_MAHJONG_TABLE_ID
  );
  const hasDefaultData = Boolean(
    getValidFourSeats(defaultStored?.seats) || hasDefaultEvents
  );

  let adoptDefaultIdForFirst = false;
  if (
    bookings.length > 0 &&
    bookings[0].id !== DEFAULT_MAHJONG_TABLE_ID &&
    !bookingIdSet.has(DEFAULT_MAHJONG_TABLE_ID) &&
    hasDefaultData
  ) {
    const firstId = bookings[0].id;
    const firstHasData = Boolean(
      getValidFourSeats(storedTables[firstId]?.seats) ||
        allEvents.some((ev) => ev.tableId === firstId)
    );
    if (!firstHasData) {
      adoptDefaultIdForFirst = true;
    }
  }

  const tables: ResolvedMahjongTable[] = [];
  const seenIds = new Set<string>();

  if (bookings.length === 0) {
    const rec = storedTables[DEFAULT_MAHJONG_TABLE_ID];
    tables.push({
      tableId: DEFAULT_MAHJONG_TABLE_ID,
      tableIndex: 0,
      label: rec?.label?.trim() || 'Table 1',
      seats: getValidFourSeats(rec?.seats) ?? legacySeats,
      storedSummary: rec?.summary ?? meet.mahjongSummary ?? null,
    });
    seenIds.add(DEFAULT_MAHJONG_TABLE_ID);
  } else {
    bookings.forEach((booking, idx) => {
      const tableId =
        idx === 0 && adoptDefaultIdForFirst
          ? DEFAULT_MAHJONG_TABLE_ID
          : booking.id;
      const rec = storedTables[tableId];
      const seats =
        getValidFourSeats(rec?.seats) ??
        (idx === 0 && !hasStoredTables ? legacySeats : null);
      const storedSummary =
        rec?.summary ??
        (idx === 0 && !hasStoredTables ? (meet.mahjongSummary ?? null) : null);
      tables.push({
        tableId,
        tableIndex: idx,
        label: booking.courtLabel.trim() || `Table ${idx + 1}`,
        booking,
        seats,
        storedSummary,
      });
      seenIds.add(tableId);
    });
  }

  // Preserve any tables with saved seats or active events whose booking was later removed
  const extraIds = new Set<string>();
  for (const [id, rec] of Object.entries(storedTables)) {
    if (seenIds.has(id)) continue;
    if (
      getValidFourSeats(rec?.seats) ||
      (rec?.summary &&
        (rec.summary.totalHands > 0 || rec.summary.totalInstants > 0))
    ) {
      extraIds.add(id);
    }
  }
  for (const ev of allEvents) {
    if (ev.voided || !ev.tableId || seenIds.has(ev.tableId)) continue;
    extraIds.add(ev.tableId);
  }

  for (const extraId of extraIds) {
    const rec = storedTables[extraId];
    tables.push({
      tableId: extraId,
      tableIndex: tables.length,
      label: rec?.label?.trim() || `Table ${tables.length + 1}`,
      seats: getValidFourSeats(rec?.seats),
      storedSummary: rec?.summary ?? null,
      isArchivedBooking: true,
    });
    seenIds.add(extraId);
  }

  return tables;
}

/**
 * Maps an event to its owning table ID, binding legacy events without `tableId`
 * to the meet's primary (first) table.
 */
export function getMahjongEventTableId(
  ev: Pick<MahjongEvent, 'tableId'>,
  tables: readonly Pick<ResolvedMahjongTable, 'tableId'>[]
): string {
  const primaryId = tables[0]?.tableId ?? DEFAULT_MAHJONG_TABLE_ID;
  if (!ev.tableId) return primaryId;
  if (tables.some((t) => t.tableId === ev.tableId)) return ev.tableId;
  if (ev.tableId === DEFAULT_MAHJONG_TABLE_ID) return primaryId;
  return ev.tableId;
}

/**
 * Returns only the events belonging to `tableId`.
 */
export function filterMahjongEventsForTable(
  events: readonly MahjongEvent[],
  tableId: string,
  tables: readonly Pick<ResolvedMahjongTable, 'tableId'>[]
): MahjongEvent[] {
  return events.filter((ev) => getMahjongEventTableId(ev, tables) === tableId);
}

/**
 * Returns a map of `playerId -> tableLabel` for every player currently seated
 * on a table other than `activeTableId`.
 */
export function getOtherTablesSeatedPlayerMap(
  tables: readonly Pick<ResolvedMahjongTable, 'tableId' | 'label' | 'seats'>[],
  activeTableId: string
): Map<string, string> {
  const busy = new Map<string, string>();
  for (const table of tables) {
    if (table.tableId === activeTableId || !table.seats) continue;
    for (const seat of table.seats) {
      if (seat.playerId && !busy.has(seat.playerId)) {
        busy.set(seat.playerId, table.label);
      }
    }
  }
  return busy;
}

export interface MahjongMultiTableSummaryResult {
  meetSummary: MahjongMeetSummary | null;
  perTableSummaries: Map<string, MahjongMeetSummary>;
}

/**
 * Computes per-table summaries and a combined, strictly zero-sum meet-wide
 * `MahjongMeetSummary` across all tables. Players who subbed between tables
 * have their net points, wins, hands played, and best hand merged cleanly.
 */
export function computeMahjongMultiTableMeetSummary(
  tables: readonly ResolvedMahjongTable[],
  events: readonly MahjongEvent[],
  config: MahjongConfig,
  now = Date.now()
): MahjongMultiTableSummaryResult {
  const perTableSummaries = new Map<string, MahjongMeetSummary>();

  for (const table of tables) {
    const tableEvents = filterMahjongEventsForTable(
      events,
      table.tableId,
      tables
    );
    if (table.seats && table.seats.length === 4) {
      const ts = computeMahjongMeetSummary(
        table.seats,
        tableEvents,
        config,
        now
      );
      const taggedPlayers: MahjongPlayerSummary[] = ts.players.map((p) => ({
        ...p,
        tableIds: [table.tableId],
        activeTableId: p.isSeated ? table.tableId : null,
        activeTableLabel: p.isSeated ? table.label : null,
      }));
      perTableSummaries.set(table.tableId, {
        ...ts,
        tableCount: 1,
        players: taggedPlayers,
      });
    } else if (table.storedSummary) {
      perTableSummaries.set(table.tableId, table.storedSummary);
    }
  }

  if (perTableSummaries.size === 0) {
    return { meetSummary: null, perTableSummaries };
  }

  if (tables.length === 1 && perTableSummaries.size === 1) {
    const only = Array.from(perTableSummaries.values())[0];
    return {
      meetSummary: {
        ...only,
        tableCount: 1,
      },
      perTableSummaries,
    };
  }

  let totalHands = 0;
  let totalWins = 0;
  let totalDraws = 0;
  let totalInstants = 0;

  const mergedByPlayerId = new Map<string, MahjongPlayerSummary>();

  for (const table of tables) {
    const ts = perTableSummaries.get(table.tableId);
    if (!ts) continue;

    totalHands += ts.totalHands;
    totalWins += ts.totalWins;
    totalDraws += ts.totalDraws;
    totalInstants += ts.totalInstants;

    for (const p of ts.players) {
      const existing = mergedByPlayerId.get(p.playerId);
      const nextTableIds = new Set<string>(existing?.tableIds ?? []);
      nextTableIds.add(table.tableId);

      if (!existing) {
        mergedByPlayerId.set(p.playerId, {
          ...p,
          tableIds: Array.from(nextTableIds),
          activeTableId: p.isSeated ? table.tableId : null,
          activeTableLabel: p.isSeated ? table.label : null,
        });
      } else {
        existing.displayName = p.displayName || existing.displayName;
        existing.isGuestWalkIn =
          Boolean(existing.isGuestWalkIn) && Boolean(p.isGuestWalkIn);
        existing.tableIds = Array.from(nextTableIds);
        if (p.isSeated) {
          existing.isSeated = true;
          existing.seatIndex = p.seatIndex;
          existing.activeTableId = table.tableId;
          existing.activeTableLabel = table.label;
        }
        existing.handsPlayed =
          (existing.handsPlayed ?? 0) + (p.handsPlayed ?? 0);
        existing.netPoints += p.netPoints;
        existing.handsWon += p.handsWon;
        existing.selfDraws += p.selfDraws;
        existing.discardWins += p.discardWins;
        existing.baoWins += p.baoWins;
        existing.dealIns += p.dealIns;
        existing.kongs += p.kongs;
        existing.instantPoints += p.instantPoints;
        if (
          p.highestHandScore > existing.highestHandScore ||
          (p.highestHandScore === existing.highestHandScore &&
            ((!existing.highestHandName && p.highestHandName) ||
              (!existing.highestHandBreakdown?.length &&
                (p.highestHandBreakdown?.length ?? 0) > 0)))
        ) {
          existing.highestHandScore = p.highestHandScore;
          existing.highestHandName = p.highestHandName ?? null;
          existing.highestHandBreakdown = p.highestHandBreakdown ?? null;
        }
      }
    }
  }

  const mergedPlayers = Array.from(mergedByPlayerId.values()).sort(
    (a, b) =>
      b.netPoints - a.netPoints ||
      b.handsWon - a.handsWon ||
      b.selfDraws - a.selfDraws ||
      a.displayName.localeCompare(b.displayName)
  );

  const primarySummary =
    perTableSummaries.get(tables[0].tableId) ??
    Array.from(perTableSummaries.values())[0];

  const meetSummary: MahjongMeetSummary = {
    variant: config.variant,
    tableCount: tables.length,
    totalHands,
    totalWins,
    totalDraws,
    totalInstants,
    currentRound: primarySummary.currentRound,
    currentTableWind: primarySummary.currentTableWind,
    currentDealerSeat: primarySummary.currentDealerSeat,
    dealerStreak: primarySummary.dealerStreak,
    players: mergedPlayers,
    updatedAt: now,
  };

  return { meetSummary, perTableSummaries };
}
