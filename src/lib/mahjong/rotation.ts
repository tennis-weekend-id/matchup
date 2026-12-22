import { MAHJONG_WINDS } from './catalog';
import type {
  MahjongConfig,
  MahjongEvent,
  MahjongMeetSummary,
  MahjongPlayerRef,
  MahjongPlayerSummary,
  MahjongSeat,
  MahjongSeatIndex,
  MahjongWind,
} from '../../types';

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
        if (
          handScore > winner.highestHandScore ||
          (handScore === winner.highestHandScore &&
            !winner.highestHandName &&
            ev.primaryHandName)
        ) {
          winner.highestHandScore = handScore;
          winner.highestHandName = ev.primaryHandName ?? null;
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
