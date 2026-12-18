import { describe, expect, it } from 'vitest';
import {
  computeMahjongMeetSummary,
  computeMahjongTableState,
  getDefaultMahjongConfig,
  getSeatWind,
} from '../index';
import type { MahjongEvent, MahjongSeat } from '../../../types';

const SEATS: MahjongSeat[] = [
  { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
  { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
  { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
  { seatIndex: 3, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
];

function makeEvent(partial: Partial<MahjongEvent> & Pick<MahjongEvent, 'seq' | 'type' | 'deltas'>): MahjongEvent {
  return {
    id: `ev-${partial.seq}`,
    meetId: 'meet-1',
    voided: false,
    roundNumber: 1,
    tableWind: 'east',
    dealerSeat: 0,
    createdAt: partial.seq * 1000,
    createdBy: 'p0',
    createdByName: 'Alice',
    ...partial,
  };
}

describe('Mahjong round & table wind rotation', () => {
  const cfg = getDefaultMahjongConfig('singapore');

  it('starts at Round 1, Table Wind East, Dealer Seat 0', () => {
    const state = computeMahjongTableState([], cfg);
    expect(state.roundNumber).toBe(1);
    expect(state.tableWind).toBe('east');
    expect(state.dealerSeat).toBe(0);
    expect(state.streak).toBe(0);
    expect(getSeatWind(0, state.dealerSeat)).toBe('east');
    expect(getSeatWind(1, state.dealerSeat)).toBe('south');
    expect(getSeatWind(2, state.dealerSeat)).toBe('west');
    expect(getSeatWind(3, state.dealerSeat)).toBe('north');
  });

  it('keeps dealer & Table Wind when dealer wins, and rotates Table Wind when dealer wraps back to starting East player', () => {
    const events: MahjongEvent[] = [
      // Instant Kong in R1 does NOT advance round or dealer
      makeEvent({ seq: 1, type: 'instant', instantKind: 'concealedKong', receiverSeat: 0, deltas: [12, -4, -4, -4] }),
      // R1: Seat 0 (Dealer Alice) wins -> stays dealer (streak=1), Round 2, still East Wind
      makeEvent({ seq: 2, type: 'win', winnerSeat: 0, winMethod: 'self_draw', effectiveScore: 2, deltas: [24, -8, -8, -8] }),
      // R2: Seat 1 (Bob) wins -> Dealer rotates to Seat 1 (Bob), Round 3, still East Wind
      makeEvent({ seq: 3, type: 'win', winnerSeat: 1, winMethod: 'discard', shooterSeat: 0, effectiveScore: 1, deltas: [-4, 8, -2, -2] }),
      // R3: Seat 2 (Carol) wins -> Dealer rotates to Seat 2 (Carol), Round 4, still East Wind
      makeEvent({ seq: 4, type: 'win', winnerSeat: 2, winMethod: 'discard', shooterSeat: 1, effectiveScore: 1, deltas: [-2, -4, 8, -2] }),
      // R4: Seat 3 (Dave) wins -> Dealer rotates to Seat 3 (Dave), Round 5, still East Wind
      makeEvent({ seq: 5, type: 'win', winnerSeat: 3, winMethod: 'discard', shooterSeat: 2, effectiveScore: 1, deltas: [-2, -2, -4, 8] }),
      // R5: Seat 0 (Alice, currently South/North non-dealer) wins -> Dealer rotates 3 -> 0 (back to starting player Alice!)
      // Therefore Table Wind advances East -> South!
      makeEvent({ seq: 6, type: 'win', winnerSeat: 0, winMethod: 'self_draw', effectiveScore: 3, deltas: [48, -16, -16, -16] }),
    ];

    // Check state right before wrap (after seq 5)
    const beforeWrap = computeMahjongTableState(events.slice(0, 5), cfg);
    expect(beforeWrap.roundNumber).toBe(5);
    expect(beforeWrap.dealerSeat).toBe(3);
    expect(beforeWrap.tableWind).toBe('east');
    expect(getSeatWind(3, beforeWrap.dealerSeat)).toBe('east');
    expect(getSeatWind(0, beforeWrap.dealerSeat)).toBe('south');

    // After seq 6: dealer wraps to Seat 0 -> Table Wind becomes South!
    const afterWrap = computeMahjongTableState(events, cfg);
    expect(afterWrap.roundNumber).toBe(6);
    expect(afterWrap.dealerSeat).toBe(0);
    expect(afterWrap.tableWind).toBe('south');
    expect(afterWrap.streak).toBe(0);
    expect(afterWrap.totalInstants).toBe(1);
    expect(afterWrap.totalWins).toBe(5);
    expect(afterWrap.totals.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('respects drawRule stay vs rotate and ignores voided events', () => {
    const drawEv = makeEvent({ seq: 1, type: 'draw', deltas: [0, 0, 0, 0] });
    const stayState = computeMahjongTableState([drawEv], { drawRule: 'stay' });
    expect(stayState.dealerSeat).toBe(0);
    expect(stayState.streak).toBe(1);
    expect(stayState.roundNumber).toBe(2);

    const rotState = computeMahjongTableState([drawEv], { drawRule: 'rotate' });
    expect(rotState.dealerSeat).toBe(1);
    expect(rotState.streak).toBe(0);
    expect(rotState.roundNumber).toBe(2);

    const voidedEv = { ...drawEv, voided: true };
    const afterVoid = computeMahjongTableState([voidedEv], { drawRule: 'rotate' });
    expect(afterVoid.roundNumber).toBe(1);
    expect(afterVoid.dealerSeat).toBe(0);
  });

  it('computes accurate per-player summary stats', () => {
    const events: MahjongEvent[] = [
      makeEvent({ seq: 1, type: 'instant', instantKind: 'exposedKong', receiverSeat: 1, deltas: [-2, 6, -2, -2] }),
      makeEvent({
        seq: 2,
        type: 'win',
        winnerSeat: 0,
        winMethod: 'discard',
        shooterSeat: 2,
        effectiveScore: 4,
        primaryHandName: 'Full Flush',
        deltas: [64, -16, -32, -16],
      }),
    ];
    const summary = computeMahjongMeetSummary(SEATS, events, cfg);
    expect(summary.players[0].netPoints).toBe(62);
    expect(summary.players[0].handsWon).toBe(1);
    expect(summary.players[0].highestHandScore).toBe(4);
    expect(summary.players[0].highestHandName).toBe('Full Flush');
    expect(summary.players[1].kongs).toBe(1);
    expect(summary.players[2].dealIns).toBe(1);
    expect(summary.players.reduce((s, p) => s + p.netPoints, 0)).toBe(0);
  });
});
