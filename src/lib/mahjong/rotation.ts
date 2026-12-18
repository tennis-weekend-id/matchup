import { MAHJONG_WINDS } from './catalog';
import type {
  MahjongConfig,
  MahjongEvent,
  MahjongMeetSummary,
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
 * - If Dealer wins: Dealer stays, streak += 1, roundNumber += 1, Table Wind stays.
 * - If Non-dealer wins: Dealer rotates clockwise (dealer + 1) % 4, streak = 0, roundNumber += 1.
 *   When Dealer wraps back to Seat 0 (the starting East player), Table Wind advances
 *   East -> South -> West -> North -> East.
 * - Draw round: increments roundNumber and follows config.drawRule ('stay' or 'rotate').
 * - Instant payout / adjustment: updates totals only; does NOT advance round or rotate dealer.
 */
export function computeMahjongTableState(
  events: readonly MahjongEvent[],
  config: Pick<MahjongConfig, 'drawRule'>
): MahjongTableState {
  let roundNumber = 1;
  let tableWindIndex: MahjongSeatIndex = 0;
  let dealerSeat: MahjongSeatIndex = 0;
  let streak = 0;
  let totalWins = 0;
  let totalDraws = 0;
  let totalInstants = 0;
  const totals: [number, number, number, number] = [0, 0, 0, 0];

  const ordered = sortEventsChronologically(events);

  for (const ev of ordered) {
    if (ev.voided) continue;

    for (let i = 0; i < 4; i++) {
      totals[i] += ev.deltas[i] ?? 0;
    }

    if (ev.type === 'win') {
      totalWins += 1;
      roundNumber += 1;
      if (ev.winnerSeat === dealerSeat) {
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
      if (config.drawRule === 'rotate') {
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
  const orderedSeats = [...seats].sort((a, b) => a.seatIndex - b.seatIndex);

  const players: MahjongPlayerSummary[] = ([0, 1, 2, 3] as MahjongSeatIndex[]).map(
    (idx) => {
      const seat = orderedSeats.find((s) => s.seatIndex === idx);
      return {
        seatIndex: idx,
        playerId: seat?.playerId ?? `seat-${idx}`,
        displayName: seat?.displayName ?? `Seat ${idx + 1}`,
        isGuestWalkIn: seat?.isGuestWalkIn ?? false,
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
    }
  );

  for (const ev of sortEventsChronologically(events)) {
    if (ev.voided) continue;

    for (let i = 0; i < 4; i++) {
      players[i].netPoints += ev.deltas[i] ?? 0;
    }

    if (ev.type === 'win' && ev.winnerSeat !== undefined) {
      const winner = players[ev.winnerSeat];
      winner.handsWon += 1;
      if (ev.winMethod === 'self_draw') {
        winner.selfDraws += 1;
      } else if (ev.winMethod === 'bao') {
        winner.baoWins += 1;
      } else {
        winner.discardWins += 1;
        if (ev.shooterSeat !== undefined && ev.shooterSeat !== null) {
          players[ev.shooterSeat].dealIns += 1;
        }
      }

      const handScore = ev.effectiveScore ?? ev.calculatedScore ?? 0;
      if (
        handScore > winner.highestHandScore ||
        (handScore === winner.highestHandScore && !winner.highestHandName && ev.primaryHandName)
      ) {
        winner.highestHandScore = handScore;
        winner.highestHandName = ev.primaryHandName ?? null;
      }
    } else if (ev.type === 'instant' && ev.receiverSeat !== undefined) {
      for (let i = 0; i < 4; i++) {
        players[i].instantPoints += ev.deltas[i] ?? 0;
      }
      if (
        ev.instantKind === 'exposedKong' ||
        ev.instantKind === 'concealedKong'
      ) {
        players[ev.receiverSeat].kongs += 1;
      }
    }
  }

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
    players,
    updatedAt: now,
  };
}
