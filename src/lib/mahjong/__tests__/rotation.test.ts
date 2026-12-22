import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAHJONG_TABLE_ID,
  computeMahjongMeetSummary,
  computeMahjongMultiTableMeetSummary,
  computeMahjongTableState,
  computeSeatsAfterVoidingEvent,
  filterMahjongEventsForTable,
  getDefaultMahjongConfig,
  getOtherTablesSeatedPlayerMap,
  getSeatWind,
  resolveMahjongEventSeatTimeline,
  resolveMahjongTables,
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

  it('replaces a retiring player in-place keeping seat position, dealer East wind, and individual ledgers', () => {
    // Rounds 1-5 with A, B, C, D so Round 6 starts with East (Dealer) on Seat 3 (Dave)
    const events: MahjongEvent[] = [
      // R1: Dealer Seat 0 (Alice) wins -> stays dealer (streak=1), R2
      makeEvent({ seq: 1, roundNumber: 1, dealerSeat: 0, type: 'win', winnerSeat: 0, winMethod: 'self_draw', effectiveScore: 2, primaryHandName: 'All Chow', deltas: [24, -8, -8, -8] }),
      // R2: Seat 1 (Bob) wins off Dave -> dealer rotates to Seat 1, R3
      makeEvent({ seq: 2, roundNumber: 2, dealerSeat: 0, type: 'win', winnerSeat: 1, winMethod: 'discard', shooterSeat: 3, effectiveScore: 1, primaryHandName: 'Ping Hu', deltas: [-2, 8, -2, -4] }),
      // R3: Seat 2 (Carol) wins off Alice -> dealer rotates to Seat 2, R4
      makeEvent({ seq: 3, roundNumber: 3, dealerSeat: 1, type: 'win', winnerSeat: 2, winMethod: 'discard', shooterSeat: 0, effectiveScore: 1, primaryHandName: 'Ping Hu', deltas: [-4, -2, 8, -2] }),
      // R4: Seat 3 (Dave) wins off Bob -> dealer rotates to Seat 3 (Dave is now East!), R5
      makeEvent({ seq: 4, roundNumber: 4, dealerSeat: 2, type: 'win', winnerSeat: 3, winMethod: 'discard', shooterSeat: 1, effectiveScore: 2, primaryHandName: 'All Pong', deltas: [-4, -8, -4, 16] }),
      // R5: Seat 3 (Dave, Dealer) wins self-draw -> dealer stays Seat 3 (East, streak=1), R6!
      makeEvent({ seq: 5, roundNumber: 5, dealerSeat: 3, type: 'win', winnerSeat: 3, winMethod: 'self_draw', effectiveScore: 1, primaryHandName: 'All Chow', deltas: [-4, -4, -4, 12] }),
      // Before R6: Dave retires and Eve takes Seat 3
      makeEvent({
        seq: 6,
        roundNumber: 6,
        tableWind: 'east',
        dealerSeat: 3,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        replacedSeat: 3,
        outgoingPlayer: { playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
        incomingPlayer: { playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
        deltas: [0, 0, 0, 0],
      }),
    ];

    const currentSeats: MahjongSeat[] = [
      SEATS[0],
      SEATS[1],
      SEATS[2],
      { seatIndex: 3, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
    ];

    // Right after replacement: Round 6, East Dealer is STILL Seat 3 (now Eve)
    const stateBeforeR6 = computeMahjongTableState(events, cfg);
    expect(stateBeforeR6.roundNumber).toBe(6);
    expect(stateBeforeR6.dealerSeat).toBe(3);
    expect(stateBeforeR6.tableWind).toBe('east');
    expect(getSeatWind(3, stateBeforeR6.dealerSeat)).toBe('east');

    const summaryBeforeR6 = computeMahjongMeetSummary(currentSeats, events, cfg);
    expect(summaryBeforeR6.players).toHaveLength(5);
    const eveBefore = summaryBeforeR6.players.find((p) => p.playerId === 'p4')!;
    const daveBefore = summaryBeforeR6.players.find((p) => p.playerId === 'p3')!;
    expect(eveBefore.seatIndex).toBe(3);
    expect(eveBefore.isSeated).toBe(true);
    expect(eveBefore.netPoints).toBe(0);
    expect(eveBefore.handsPlayed).toBe(0);
    expect(daveBefore.isSeated).toBe(false);
    expect(daveBefore.netPoints).toBe(14); // -8 -4 -2 +16 +12 = +14
    expect(daveBefore.handsWon).toBe(2);
    expect(daveBefore.handsPlayed).toBe(5);
    expect(summaryBeforeR6.players.reduce((s, p) => s + p.netPoints, 0)).toBe(0);

    // Now score Round 6: Eve (Seat 3, East) wins self-draw (+24, others -8)
    const eventsWithR6: MahjongEvent[] = [
      ...events,
      makeEvent({
        seq: 7,
        roundNumber: 6,
        tableWind: 'east',
        dealerSeat: 3,
        type: 'win',
        winnerSeat: 3,
        winMethod: 'self_draw',
        effectiveScore: 2,
        primaryHandName: 'Half Flush',
        deltas: [-8, -8, -8, 24],
      }),
    ];

    const timeline = resolveMahjongEventSeatTimeline(currentSeats, eventsWithR6);
    expect(timeline.seatsAtEventId.get('ev-4')?.[3].displayName).toBe('Dave');
    expect(timeline.seatsAtEventId.get('ev-5')?.[3].displayName).toBe('Dave');
    expect(timeline.seatsAtEventId.get('ev-7')?.[3].displayName).toBe('Eve');

    const summaryAfterR6 = computeMahjongMeetSummary(currentSeats, eventsWithR6, cfg);
    const eveAfter = summaryAfterR6.players.find((p) => p.playerId === 'p4')!;
    const daveAfter = summaryAfterR6.players.find((p) => p.playerId === 'p3')!;
    expect(eveAfter.netPoints).toBe(24);
    expect(eveAfter.handsWon).toBe(1);
    expect(eveAfter.selfDraws).toBe(1);
    expect(eveAfter.handsPlayed).toBe(1);
    expect(eveAfter.highestHandName).toBe('Half Flush');
    // Dave's ledger remains frozen from R1-R5
    expect(daveAfter.netPoints).toBe(14);
    expect(daveAfter.handsWon).toBe(2);
    expect(daveAfter.handsPlayed).toBe(5);
    // Zero-sum across all 5 players
    expect(summaryAfterR6.players.reduce((s, p) => s + p.netPoints, 0)).toBe(0);
  });

  it('unifies a returning player into a single ledger and supports voiding the latest replacement', () => {
    const events: MahjongEvent[] = [
      makeEvent({ seq: 1, roundNumber: 1, dealerSeat: 0, type: 'win', winnerSeat: 3, winMethod: 'self_draw', effectiveScore: 1, deltas: [-4, -4, -4, 12] }),
      makeEvent({
        seq: 2,
        roundNumber: 2,
        dealerSeat: 1,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        replacedSeat: 3,
        outgoingPlayer: { playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
        incomingPlayer: { playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
        deltas: [0, 0, 0, 0],
      }),
      makeEvent({ seq: 3, roundNumber: 2, dealerSeat: 1, type: 'win', winnerSeat: 3, winMethod: 'self_draw', effectiveScore: 1, deltas: [-4, -4, -4, 12] }),
      // Dave returns, replacing Bob in Seat 1
      makeEvent({
        seq: 4,
        roundNumber: 3,
        dealerSeat: 2,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        replacedSeat: 1,
        outgoingPlayer: { playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
        incomingPlayer: { playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
        deltas: [0, 0, 0, 0],
      }),
      makeEvent({ seq: 5, roundNumber: 3, dealerSeat: 2, type: 'win', winnerSeat: 1, winMethod: 'self_draw', effectiveScore: 1, deltas: [-4, 12, -4, -4] }),
    ];

    const finalSeats: MahjongSeat[] = [
      SEATS[0],
      { seatIndex: 1, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
      SEATS[2],
      { seatIndex: 3, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
    ];

    const summary = computeMahjongMeetSummary(finalSeats, events, cfg);
    expect(summary.players).toHaveLength(5);
    const dave = summary.players.find((p) => p.playerId === 'p3')!;
    const bob = summary.players.find((p) => p.playerId === 'p1')!;
    const eve = summary.players.find((p) => p.playerId === 'p4')!;
    expect(dave.isSeated).toBe(true);
    expect(dave.seatIndex).toBe(1);
    expect(dave.netPoints).toBe(24); // +12 (R1) +12 (R3)
    expect(dave.handsWon).toBe(2);
    expect(dave.handsPlayed).toBe(2);
    expect(bob.isSeated).toBe(false);
    expect(bob.netPoints).toBe(-8); // -4 (R1) -4 (R2)
    expect(eve.isSeated).toBe(true);
    expect(eve.netPoints).toBe(8); // +12 (R2) -4 (R3)
    expect(summary.players.reduce((s, p) => s + p.netPoints, 0)).toBe(0);

    // Voiding a latest substitution restores the previous occupant
    const seatsBeforeReturn = computeSeatsAfterVoidingEvent(
      finalSeats,
      events.slice(0, 4),
      'ev-4'
    );
    expect(seatsBeforeReturn[1].playerId).toBe('p1');
    expect(seatsBeforeReturn[3].playerId).toBe('p4');
  });

  it('rotates dealer clockwise after EVERY hand (win or draw) in 100% MCR rules', () => {
    const mcrCfg = getDefaultMahjongConfig('mcr');
    const events: MahjongEvent[] = [
      // R1: Dealer Seat 0 (Alice) wins -> in MCR, dealer STILL rotates to Seat 1 (streak=0)
      makeEvent({ seq: 1, type: 'win', winnerSeat: 0, winMethod: 'self_draw', effectiveScore: 12, deltas: [60, -20, -20, -20] }),
      // R2: Draw -> dealer rotates to Seat 2
      makeEvent({ seq: 2, type: 'draw', deltas: [0, 0, 0, 0] }),
      // R3: Dealer Seat 2 wins -> dealer rotates to Seat 3
      makeEvent({ seq: 3, type: 'win', winnerSeat: 2, winMethod: 'discard', shooterSeat: 0, effectiveScore: 8, deltas: [-16, -8, 32, -8] }),
      // R4: Seat 1 wins -> dealer wraps 3 -> 0 and Table Wind advances East -> South!
      makeEvent({ seq: 4, type: 'win', winnerSeat: 1, winMethod: 'discard', shooterSeat: 3, effectiveScore: 12, deltas: [-8, 36, -8, -20] }),
    ];

    const afterR1 = computeMahjongTableState(events.slice(0, 1), mcrCfg);
    expect(afterR1.roundNumber).toBe(2);
    expect(afterR1.dealerSeat).toBe(1);
    expect(afterR1.streak).toBe(0);
    expect(afterR1.tableWind).toBe('east');

    const afterR4 = computeMahjongTableState(events, mcrCfg);
    expect(afterR4.roundNumber).toBe(5);
    expect(afterR4.dealerSeat).toBe(0);
    expect(afterR4.streak).toBe(0);
    expect(afterR4.tableWind).toBe('south');
  });
});

describe('Multi-table Mahjong resolution, exclusivity, and aggregation', () => {
  const cfg = getDefaultMahjongConfig('singapore');
  const SEATS_T2: MahjongSeat[] = [
    { seatIndex: 0, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
    { seatIndex: 1, playerId: 'p5', displayName: 'Frank', isGuestWalkIn: false },
    { seatIndex: 2, playerId: 'p6', displayName: 'Grace', isGuestWalkIn: false },
    { seatIndex: 3, playerId: 'p7', displayName: 'Hank', isGuestWalkIn: false },
  ];

  it('defaults to a single table when no courtBookings exist and preserves legacy mahjongSeats', () => {
    const tables = resolveMahjongTables({
      mahjongSeats: SEATS,
    });
    expect(tables).toHaveLength(1);
    expect(tables[0].tableId).toBe(DEFAULT_MAHJONG_TABLE_ID);
    expect(tables[0].label).toBe('Table 1');
    expect(tables[0].seats?.map((s) => s.playerId)).toEqual([
      'p0',
      'p1',
      'p2',
      'p3',
    ]);
  });

  it('resolves multiple tables from courtBookings and enforces cross-table seat exclusivity map', () => {
    const tables = resolveMahjongTables({
      courtBookings: [
        { id: 'cb-1', courtLabel: 'Table 1', startHour: 19, durationHours: 3 },
        { id: 'cb-2', courtLabel: 'VIP Table', startHour: 19, durationHours: 3 },
      ],
      mahjongTables: {
        'cb-1': {
          tableId: 'cb-1',
          label: 'Table 1',
          seats: SEATS,
          updatedAt: 1000,
        },
        'cb-2': {
          tableId: 'cb-2',
          label: 'VIP Table',
          seats: SEATS_T2,
          updatedAt: 1000,
        },
      },
    });

    expect(tables).toHaveLength(2);
    expect(tables.map((t) => t.label)).toEqual(['Table 1', 'VIP Table']);

    const busyForT2 = getOtherTablesSeatedPlayerMap(tables, 'cb-2');
    expect(busyForT2.get('p0')).toBe('Table 1');
    expect(busyForT2.get('p3')).toBe('Table 1');
    expect(busyForT2.has('p4')).toBe(false);
  });

  it('smoothly adopts table-1 data when bookings are added later, and preserves archived tables when a booking is removed', () => {
    const upgraded = resolveMahjongTables(
      {
        courtBookings: [
          { id: 'cb-new-1', courtLabel: 'Main Table', startHour: 20, durationHours: 2 },
          { id: 'cb-new-2', courtLabel: 'Side Table', startHour: 20, durationHours: 2 },
        ],
        mahjongTables: {
          'table-1': {
            tableId: 'table-1',
            label: 'Table 1',
            seats: SEATS,
            updatedAt: 1000,
          },
        },
      },
      [
        makeEvent({
          seq: 1,
          tableId: 'table-1',
          type: 'win',
          winnerSeat: 0,
          winMethod: 'self_draw',
          deltas: [12, -4, -4, -4],
        }),
      ]
    );
    expect(upgraded).toHaveLength(2);
    expect(upgraded[0].tableId).toBe('table-1');
    expect(upgraded[0].label).toBe('Main Table');
    expect(upgraded[0].seats?.map((s) => s.playerId)).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(upgraded[1].tableId).toBe('cb-new-2');
    expect(upgraded[1].seats).toBeNull();

    const withRemovedBooking = resolveMahjongTables(
      {
        courtBookings: [
          { id: 'cb-1', courtLabel: 'Table 1', startHour: 20, durationHours: 2 },
        ],
        mahjongTables: {
          'cb-1': { tableId: 'cb-1', label: 'Table 1', seats: SEATS, updatedAt: 1000 },
          'cb-2': { tableId: 'cb-2', label: 'Old Table 2', seats: SEATS_T2, updatedAt: 1000 },
        },
      },
      []
    );
    expect(withRemovedBooking).toHaveLength(2);
    expect(withRemovedBooking[1].tableId).toBe('cb-2');
    expect(withRemovedBooking[1].isArchivedBooking).toBe(true);
  });

  it('tracks independent rotations per table and merges cross-table player stats cleanly with zero-sum balance', () => {
    // Dave (p3) starts on Table 1, wins R1 (+12), gets replaced by Ivan (p8) on Table 1,
    // and then takes a seat on Table 2 where he loses R1 (-8) -> net +4 across both tables!
    const seatsT1Final: MahjongSeat[] = [
      SEATS[0],
      SEATS[1],
      SEATS[2],
      { seatIndex: 3, playerId: 'p8', displayName: 'Ivan', isGuestWalkIn: false },
    ];
    const seatsT2WithDave: MahjongSeat[] = [
      SEATS_T2[0],
      SEATS_T2[1],
      SEATS_T2[2],
      { seatIndex: 3, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
    ];

    const tables = resolveMahjongTables({
      courtBookings: [
        { id: 'cb-1', courtLabel: 'Table 1', startHour: 19, durationHours: 3 },
        { id: 'cb-2', courtLabel: 'Table 2', startHour: 19, durationHours: 3 },
      ],
      mahjongTables: {
        'cb-1': { tableId: 'cb-1', label: 'Table 1', seats: seatsT1Final, updatedAt: 1000 },
        'cb-2': { tableId: 'cb-2', label: 'Table 2', seats: seatsT2WithDave, updatedAt: 1000 },
      },
    });

    const events: MahjongEvent[] = [
      makeEvent({
        seq: 1,
        tableId: 'cb-1',
        type: 'win',
        winnerSeat: 3,
        winMethod: 'self_draw',
        effectiveScore: 1,
        primaryHandName: 'All Chow',
        deltas: [-4, -4, -4, 12],
      }),
      makeEvent({
        seq: 2,
        tableId: 'cb-1',
        roundNumber: 2,
        dealerSeat: 1,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        replacedSeat: 3,
        outgoingPlayer: { playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
        incomingPlayer: { playerId: 'p8', displayName: 'Ivan', isGuestWalkIn: false },
        deltas: [0, 0, 0, 0],
      }),
      makeEvent({
        seq: 3,
        tableId: 'cb-2',
        type: 'win',
        winnerSeat: 0,
        winMethod: 'self_draw',
        effectiveScore: 2,
        primaryHandName: 'Half Flush',
        deltas: [24, -8, -8, -8],
      }),
    ];

    const t1State = computeMahjongTableState(
      filterMahjongEventsForTable(events, 'cb-1', tables),
      cfg
    );
    const t2State = computeMahjongTableState(
      filterMahjongEventsForTable(events, 'cb-2', tables),
      cfg
    );
    // Table 1: non-dealer (Seat 3) won -> dealer rotated to Seat 1
    expect(t1State.roundNumber).toBe(2);
    expect(t1State.dealerSeat).toBe(1);
    // Table 2: dealer (Seat 0) won -> dealer stayed Seat 0 (streak 1)
    expect(t2State.roundNumber).toBe(2);
    expect(t2State.dealerSeat).toBe(0);
    expect(t2State.streak).toBe(1);

    const { meetSummary, perTableSummaries } =
      computeMahjongMultiTableMeetSummary(tables, events, cfg);

    expect(meetSummary).not.toBeNull();
    expect(meetSummary!.tableCount).toBe(2);
    expect(meetSummary!.totalHands).toBe(2);
    expect(perTableSummaries.get('cb-1')?.totalHands).toBe(1);
    expect(perTableSummaries.get('cb-2')?.totalHands).toBe(1);

    const dave = meetSummary!.players.find((p) => p.playerId === 'p3')!;
    expect(dave.netPoints).toBe(4); // +12 on Table 1, -8 on Table 2
    expect(dave.handsPlayed).toBe(2);
    expect(dave.handsWon).toBe(1);
    expect(dave.isSeated).toBe(true);
    expect(dave.activeTableId).toBe('cb-2');
    expect(dave.tableIds).toEqual(['cb-1', 'cb-2']);

    // Strict zero-sum across the whole meet
    const totalNet = meetSummary!.players.reduce((s, p) => s + p.netPoints, 0);
    expect(totalNet).toBe(0);
  });
});
