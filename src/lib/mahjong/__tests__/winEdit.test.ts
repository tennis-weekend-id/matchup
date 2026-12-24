import { describe, expect, it } from 'vitest';
import {
  applyMahjongWinEditToEvents,
  buildWinModalInitialState,
  computeMahjongMeetSummary,
  computeMahjongMultiTableMeetSummary,
  computeWinDeltas,
  createEmptyWinSelection,
  doesWinEditShiftSubsequentRotation,
  evaluateMahjongHand,
  getDefaultMahjongConfig,
  hasLaterActiveHandEventsOnTable,
  resolveMahjongTables,
  type MahjongWinEditPayload,
} from '../index';
import type { MahjongEvent, MahjongSeat } from '../../../types';

const SEATS: MahjongSeat[] = [
  { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
  { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
  { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
  { seatIndex: 3, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
];

const SEATS_T2: MahjongSeat[] = [
  { seatIndex: 0, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
  { seatIndex: 1, playerId: 'p5', displayName: 'Frank', isGuestWalkIn: false },
  { seatIndex: 2, playerId: 'p6', displayName: 'Grace', isGuestWalkIn: false },
  { seatIndex: 3, playerId: 'p7', displayName: 'Hank', isGuestWalkIn: false },
];

function makeWinEvent(
  partial: Partial<MahjongEvent> & Pick<MahjongEvent, 'id' | 'seq' | 'deltas'>
): MahjongEvent {
  return {
    meetId: 'meet-1',
    tableId: 'table-1',
    type: 'win',
    voided: false,
    roundNumber: partial.seq,
    tableWind: 'east',
    dealerSeat: 0,
    createdAt: partial.seq * 1000,
    createdBy: 'p0',
    createdByName: 'Alice',
    winnerSeat: 0,
    winMethod: 'discard',
    shooterSeat: 1,
    baoSeat: null,
    baoReason: null,
    selection: createEmptyWinSelection('singapore'),
    composition: null,
    breakdown: [{ id: 'allChow', label: 'All Chow', zh: '吃吃胡', value: 1 }],
    primaryHandName: 'All Chow',
    calculatedScore: 1,
    effectiveScore: 1,
    overrideScore: null,
    overrideNote: null,
    basePoints: 2,
    ...partial,
  };
}

describe('buildWinModalInitialState', () => {
  it('creates clean default state when event is null', () => {
    const cfg = getDefaultMahjongConfig('singapore');
    const state = buildWinModalInitialState(null, cfg, 2);
    expect(state.winnerSeat).toBe(2);
    expect(state.winMethod).toBe('discard');
    expect(state.shooterSeat).toBe(3);
    expect(state.selection.primaryHandId).toBe('chicken');
    expect(state.selection.allChow).toBe(false);
    expect(state.useOverride).toBe(false);
    expect(state.isLegacyMissingSelection).toBe(false);
    expect(state.melds).toEqual([]);

    const hkState = buildWinModalInitialState(
      null,
      getDefaultMahjongConfig('hongkong'),
      0
    );
    expect(hkState.selection.primaryHandId).toBe('chicken');
    expect(hkState.selection.allChow).toBe(false);
  });

  it('hydrates SG discard win with composition, override, and deep-cloned arrays', () => {
    const cfg = getDefaultMahjongConfig('singapore');
    const originalSelection = {
      ...createEmptyWinSelection('singapore'),
      primaryHandId: 'allPong',
      suitId: 'halfColour' as const,
      dragonPongs: 1,
      animals: 2,
    };
    const originalComp = {
      melds: [{ kind: 'pong' as const, tiles: ['m1', 'm1', 'm1'] as ('m1')[] }],
      pair: 'd1' as const,
      freeTiles: ['p2' as const],
      flowers: [1],
      seasons: [2],
      animals: ['cat' as const, 'mouse' as const],
    };
    const ev = makeWinEvent({
      id: 'ev-1',
      seq: 1,
      winnerSeat: 2,
      winMethod: 'discard',
      shooterSeat: 0,
      selection: originalSelection,
      composition: originalComp,
      effectiveScore: 5,
      overrideScore: 5,
      overrideNote: 'House bonus',
      deltas: [-64, -32, 128, -32],
    });

    const state = buildWinModalInitialState(ev, cfg, 1);
    expect(state.winnerSeat).toBe(2);
    expect(state.winMethod).toBe('discard');
    expect(state.shooterSeat).toBe(0);
    expect(state.selection.primaryHandId).toBe('allPong');
    expect(state.selection.suitId).toBe('halfColour');
    expect(state.selection.dragonPongs).toBe(1);
    expect(state.selection.animals).toBe(2);
    expect(state.melds).toEqual(originalComp.melds);
    expect(state.pairTile).toBe('d1');
    expect(state.freeTiles).toEqual(['p2']);
    expect(state.flowers).toEqual([1]);
    expect(state.seasons).toEqual([2]);
    expect(state.animals).toEqual(['cat', 'mouse']);
    expect(state.useOverride).toBe(true);
    expect(state.overrideScore).toBe(5);
    expect(state.overrideNote).toBe('House bonus');
    expect(state.isLegacyMissingSelection).toBe(false);

    // Mutating hydrated arrays must not mutate the source event
    state.flowers.push(3);
    state.melds[0].tiles.push('m1');
    expect(ev.composition!.flowers).toEqual([1]);
    expect(ev.composition!.melds[0].tiles).toHaveLength(3);
  });

  it('hydrates HK bao win using baoSeat and baoReason', () => {
    const cfg = getDefaultMahjongConfig('hongkong');
    const ev = makeWinEvent({
      id: 'ev-hk',
      seq: 1,
      winnerSeat: 1,
      winMethod: 'bao',
      shooterSeat: null,
      baoSeat: 3,
      baoReason: 'thirdDragon',
      selection: {
        ...createEmptyWinSelection('hongkong'),
        primaryHandId: 'bigDragons',
      },
      effectiveScore: 8,
      deltas: [0, 192, 0, -192],
    });

    const state = buildWinModalInitialState(ev, cfg, 0);
    expect(state.winnerSeat).toBe(1);
    expect(state.winMethod).toBe('bao');
    expect(state.shooterSeat).toBe(3);
    expect(state.baoReason).toBe('thirdDragon');
    expect(state.useOverride).toBe(false);
  });

  it('hydrates MCR self-draw with extra fans, flowers, and safe fallback shooterSeat', () => {
    const cfg = getDefaultMahjongConfig('mcr');
    const ev = makeWinEvent({
      id: 'ev-mcr',
      seq: 1,
      winnerSeat: 3,
      winMethod: 'self_draw',
      shooterSeat: null,
      selection: {
        ...createEmptyWinSelection('mcr'),
        primaryHandId: 'allPong',
        flowersCount: 3,
        mcrExtraFans: ['allSimples', 'singleWait'],
      },
      effectiveScore: 13,
      deltas: [-21, -21, -21, 63],
    });

    const state = buildWinModalInitialState(ev, cfg, 0);
    expect(state.winnerSeat).toBe(3);
    expect(state.winMethod).toBe('self_draw');
    expect(state.shooterSeat).toBe(0); // (3 + 1) % 4 !== winnerSeat
    expect(state.selection.flowersCount).toBe(3);
    expect(state.selection.mcrExtraFans).toEqual(['allSimples', 'singleWait']);
  });

  it('falls back to manual override for legacy win events missing selection', () => {
    const cfg = getDefaultMahjongConfig('singapore');
    const ev = makeWinEvent({
      id: 'ev-legacy',
      seq: 1,
      winnerSeat: 1,
      winMethod: 'self_draw',
      shooterSeat: null,
      selection: null,
      effectiveScore: 4,
      calculatedScore: 4,
      overrideScore: null,
      primaryHandName: 'Full Flush',
      deltas: [-32, 96, -32, -32],
    });

    const state = buildWinModalInitialState(ev, cfg, 0);
    expect(state.isLegacyMissingSelection).toBe(true);
    expect(state.useOverride).toBe(true);
    expect(state.overrideScore).toBe(4);
  });

  it('normalizes legacy primaryHandId allChow and MCR allChowsBonus to additive allChow on edit', () => {
    const sgCfg = getDefaultMahjongConfig('singapore');
    const legacySgEv = makeWinEvent({
      id: 'ev-legacy-allchow',
      seq: 1,
      selection: {
        ...createEmptyWinSelection('singapore'),
        primaryHandId: 'allChow',
        suitId: 'halfColour',
      },
      effectiveScore: 3,
      deltas: [32, -16, -8, -8],
    });
    const sgHydrated = buildWinModalInitialState(legacySgEv, sgCfg, 0);
    expect(sgHydrated.selection.primaryHandId).toBe('chicken');
    expect(sgHydrated.selection.allChow).toBe(true);
    expect(sgHydrated.selection.suitId).toBe('halfColour');

    const mcrCfg = getDefaultMahjongConfig('mcr');
    const legacyMcrEv = makeWinEvent({
      id: 'ev-legacy-mcr-knitted',
      seq: 1,
      selection: {
        ...createEmptyWinSelection('mcr'),
        primaryHandId: 'knittedStraight',
        mcrExtraFans: ['allChowsBonus', 'allTypes'],
      },
      effectiveScore: 20,
      deltas: [44, -28, -8, -8],
    });
    const mcrHydrated = buildWinModalInitialState(legacyMcrEv, mcrCfg, 0);
    expect(mcrHydrated.selection.primaryHandId).toBe('knittedStraight');
    expect(mcrHydrated.selection.allChow).toBe(true);
    expect(mcrHydrated.selection.mcrExtraFans).toEqual(['allTypes']);
  });
});

describe('rotation shift detection for win edits', () => {
  it('detects active hand events after a target event while ignoring voided/instant/swap events', () => {
    const events: MahjongEvent[] = [
      makeWinEvent({ id: 'e1', seq: 1, deltas: [8, -4, -2, -2] }),
      {
        id: 'e2',
        meetId: 'meet-1',
        tableId: 'table-1',
        seq: 2,
        type: 'instant',
        instantKind: 'exposedKong',
        receiverSeat: 1,
        deltas: [-2, 6, -2, -2],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 2000,
        createdBy: 'p0',
        createdByName: 'Alice',
      },
      makeWinEvent({
        id: 'e3',
        seq: 3,
        voided: true,
        deltas: [8, -4, -2, -2],
      }),
    ];

    expect(hasLaterActiveHandEventsOnTable(events, 'e1')).toBe(false);

    const withLaterDraw: MahjongEvent[] = [
      ...events,
      {
        id: 'e4',
        meetId: 'meet-1',
        tableId: 'table-1',
        seq: 4,
        type: 'draw',
        deltas: [0, 0, 0, 0],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 4000,
        createdBy: 'p0',
        createdByName: 'Alice',
      },
    ];
    expect(hasLaterActiveHandEventsOnTable(withLaterDraw, 'e1')).toBe(true);
    expect(hasLaterActiveHandEventsOnTable(withLaterDraw, 'e4')).toBe(false);
  });

  it('flags SG/HK earlier edits only when dealer-win retention flips, never for MCR or latest hand', () => {
    // Earlier SG round: dealer (0) -> non-dealer (1) flips retention
    expect(
      doesWinEditShiftSubsequentRotation({
        variant: 'singapore',
        dealerSeat: 0,
        originalWinnerSeat: 0,
        nextWinnerSeat: 1,
        hasLaterHandEvents: true,
      })
    ).toBe(true);

    // Earlier HK round: non-dealer (1) -> other non-dealer (2) does NOT flip retention
    expect(
      doesWinEditShiftSubsequentRotation({
        variant: 'hongkong',
        dealerSeat: 0,
        originalWinnerSeat: 1,
        nextWinnerSeat: 2,
        hasLaterHandEvents: true,
      })
    ).toBe(false);

    // Latest SG round: no later hands
    expect(
      doesWinEditShiftSubsequentRotation({
        variant: 'singapore',
        dealerSeat: 0,
        originalWinnerSeat: 0,
        nextWinnerSeat: 1,
        hasLaterHandEvents: false,
      })
    ).toBe(false);

    // MCR: dealer always rotates regardless of winner
    expect(
      doesWinEditShiftSubsequentRotation({
        variant: 'mcr',
        dealerSeat: 0,
        originalWinnerSeat: 0,
        nextWinnerSeat: 1,
        hasLaterHandEvents: true,
      })
    ).toBe(false);
  });
});

describe('applyMahjongWinEditToEvents and ledger recalculation', () => {
  const sgCfg = getDefaultMahjongConfig('singapore');

  function buildPayload(params: {
    winnerSeat: 0 | 1 | 2 | 3;
    winMethod: 'discard' | 'self_draw' | 'bao';
    shooterSeat?: 0 | 1 | 2 | 3 | null;
    baoSeat?: 0 | 1 | 2 | 3 | null;
    primaryHandId: string;
    suitId?: 'none' | 'halfColour' | 'fullColour';
  }): MahjongWinEditPayload {
    const selection = {
      ...createEmptyWinSelection('singapore'),
      primaryHandId: params.primaryHandId,
      suitId: params.suitId ?? 'none',
    };
    const evalRes = evaluateMahjongHand(selection, sgCfg, {
      winMethod: params.winMethod,
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    const payout = computeWinDeltas({
      winnerSeat: params.winnerSeat,
      winMethod: params.winMethod,
      shooterSeat: params.winMethod === 'discard' ? params.shooterSeat : null,
      baoSeat: params.winMethod === 'bao' ? params.baoSeat : null,
      effectiveScore: evalRes.effectiveScore,
      config: sgCfg,
    });
    return {
      winnerSeat: params.winnerSeat,
      winMethod: params.winMethod,
      shooterSeat: params.winMethod === 'discard' ? (params.shooterSeat ?? null) : null,
      baoSeat: params.winMethod === 'bao' ? (params.baoSeat ?? null) : null,
      baoReason: params.winMethod === 'bao' ? 'toCap' : null,
      selection,
      composition: null,
      breakdown: evalRes.breakdown,
      primaryHandName: evalRes.primaryHandName,
      calculatedScore: evalRes.calculatedScore,
      effectiveScore: evalRes.effectiveScore,
      overrideScore: null,
      overrideNote: null,
      basePoints: payout.basePoints,
      deltas: payout.deltas,
    };
  }

  it('recalculates scores, stats, highest hand, and clears stale method fields on edit', () => {
    // Initially recorded as Bao by Carol (seat 2) for Alice (seat 0), 1 Tai (+12 / -12)
    const initialEvents: MahjongEvent[] = [
      makeWinEvent({
        id: 'ev-1',
        seq: 1,
        winnerSeat: 0,
        winMethod: 'bao',
        shooterSeat: null,
        baoSeat: 2,
        baoReason: 'toCap',
        effectiveScore: 1,
        primaryHandName: 'All Chow',
        deltas: [12, 0, -12, 0],
      }),
    ];

    // Mistake fixed: Bob (seat 1) actually won by discard off Dave (seat 3) with All Pong + Half Flush (4 Tai)
    const editPayload = buildPayload({
      winnerSeat: 1,
      winMethod: 'discard',
      shooterSeat: 3,
      primaryHandId: 'allPong',
      suitId: 'halfColour',
    });

    const { eventPatch, updatedEvents } = applyMahjongWinEditToEvents(
      initialEvents,
      'ev-1',
      {
        ...editPayload,
        editedBy: 'p0',
        editedByName: 'Alice',
      },
      99999
    );

    expect(eventPatch.baoSeat).toBeNull();
    expect(eventPatch.baoReason).toBeNull();
    expect(eventPatch.shooterSeat).toBe(3);
    expect(eventPatch.editedAt).toBe(99999);
    expect(eventPatch.editedBy).toBe('p0');

    const summary = computeMahjongMeetSummary(SEATS, updatedEvents, sgCfg);
    const alice = summary.players.find((p) => p.playerId === 'p0')!;
    const bob = summary.players.find((p) => p.playerId === 'p1')!;
    const carol = summary.players.find((p) => p.playerId === 'p2')!;
    const dave = summary.players.find((p) => p.playerId === 'p3')!;

    expect(alice.handsWon).toBe(0);
    expect(alice.baoWins).toBe(0);
    expect(alice.netPoints).toBe(-16);
    expect(bob.handsWon).toBe(1);
    expect(bob.discardWins).toBe(1);
    expect(bob.netPoints).toBe(64);
    expect(bob.highestHandScore).toBe(4);
    expect(bob.highestHandName).toBe('Half Flush · All Pong');
    expect(bob.highestHandBreakdown?.map((b) => b.id)).toEqual([
      'allPong',
      'halfColour',
    ]);
    expect(carol.netPoints).toBe(-16);
    expect(dave.dealIns).toBe(1);
    expect(dave.netPoints).toBe(-32);
    expect(summary.players.reduce((s, p) => s + p.netPoints, 0)).toBe(0);
  });

  it('credits historical seated players when editing a win from before a player replacement', () => {
    // R1: Dave (seat 3) won self-draw 1 Tai (+12, others -4)
    // Before R2: Dave retired -> Eve took seat 3
    // R2: Eve won self-draw 1 Tai (+12, others -4)
    const events: MahjongEvent[] = [
      makeWinEvent({
        id: 'ev-r1',
        seq: 1,
        roundNumber: 1,
        dealerSeat: 0,
        winnerSeat: 3,
        winMethod: 'self_draw',
        shooterSeat: null,
        effectiveScore: 1,
        deltas: [-4, -4, -4, 12],
      }),
      {
        id: 'ev-swap',
        meetId: 'meet-1',
        tableId: 'table-1',
        seq: 2,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        replacedSeat: 3,
        outgoingPlayer: { playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
        incomingPlayer: { playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
        deltas: [0, 0, 0, 0],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 2000,
        createdBy: 'p0',
        createdByName: 'Alice',
      },
      makeWinEvent({
        id: 'ev-r2',
        seq: 3,
        roundNumber: 2,
        dealerSeat: 1,
        winnerSeat: 3,
        winMethod: 'self_draw',
        shooterSeat: null,
        effectiveScore: 1,
        deltas: [-4, -4, -4, 12],
      }),
    ];

    const currentSeats: MahjongSeat[] = [
      SEATS[0],
      SEATS[1],
      SEATS[2],
      { seatIndex: 3, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
    ];

    // Edit R1: Dave actually scored All Pong (2 Tai self-draw: +24, others -8)
    const r1Edit = buildPayload({
      winnerSeat: 3,
      winMethod: 'self_draw',
      primaryHandId: 'allPong',
    });
    const { updatedEvents } = applyMahjongWinEditToEvents(events, 'ev-r1', {
      ...r1Edit,
      editedBy: 'p0',
      editedByName: 'Alice',
    });

    const summary = computeMahjongMeetSummary(currentSeats, updatedEvents, sgCfg);
    const dave = summary.players.find((p) => p.playerId === 'p3')!;
    const eve = summary.players.find((p) => p.playerId === 'p4')!;

    expect(dave.isSeated).toBe(false);
    expect(dave.netPoints).toBe(24); // Updated from +12 to +24
    expect(eve.isSeated).toBe(true);
    expect(eve.netPoints).toBe(12); // Untouched!
    expect(summary.players.reduce((s, p) => s + p.netPoints, 0)).toBe(0);
  });

  it('updates only the edited table and combined meet summary in multi-table meets', () => {
    const tables = resolveMahjongTables({
      courtBookings: [
        { id: 'cb-1', courtLabel: 'Table 1', startHour: 19, durationHours: 3 },
        { id: 'cb-2', courtLabel: 'Table 2', startHour: 19, durationHours: 3 },
      ],
      mahjongTables: {
        'cb-1': { tableId: 'cb-1', label: 'Table 1', seats: SEATS, updatedAt: 1000 },
        'cb-2': { tableId: 'cb-2', label: 'Table 2', seats: SEATS_T2, updatedAt: 1000 },
      },
    });

    const events: MahjongEvent[] = [
      makeWinEvent({
        id: 't1-ev',
        tableId: 'cb-1',
        seq: 1,
        winnerSeat: 0,
        winMethod: 'self_draw',
        shooterSeat: null,
        effectiveScore: 1,
        deltas: [12, -4, -4, -4],
      }),
      makeWinEvent({
        id: 't2-ev',
        tableId: 'cb-2',
        seq: 2,
        winnerSeat: 0,
        winMethod: 'self_draw',
        shooterSeat: null,
        effectiveScore: 1,
        deltas: [12, -4, -4, -4],
      }),
    ];

    const t1Edit = buildPayload({
      winnerSeat: 0,
      winMethod: 'self_draw',
      primaryHandId: 'allPong', // 2 Tai -> +24 / -8
    });
    const { updatedEvents } = applyMahjongWinEditToEvents(events, 't1-ev', {
      ...t1Edit,
      editedBy: 'p0',
      editedByName: 'Alice',
    });

    const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
      tables,
      updatedEvents,
      sgCfg
    );
    expect(
      perTableSummaries.get('cb-1')!.players.find((p) => p.playerId === 'p0')!.netPoints
    ).toBe(24);
    expect(
      perTableSummaries.get('cb-2')!.players.find((p) => p.playerId === 'p4')!.netPoints
    ).toBe(12);
    expect(meetSummary!.players.reduce((s, p) => s + p.netPoints, 0)).toBe(0);
  });

  it('rejects editing non-win events, voided events, missing events, or non-zero-sum deltas', () => {
    const validPayload = buildPayload({
      winnerSeat: 0,
      winMethod: 'self_draw',
      primaryHandId: 'allChow',
    });
    const events: MahjongEvent[] = [
      makeWinEvent({
        id: 'voided-win',
        seq: 1,
        voided: true,
        deltas: [12, -4, -4, -4],
      }),
      {
        id: 'draw-ev',
        meetId: 'meet-1',
        tableId: 'table-1',
        seq: 2,
        type: 'draw',
        deltas: [0, 0, 0, 0],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 2000,
        createdBy: 'p0',
        createdByName: 'Alice',
      },
      makeWinEvent({
        id: 'active-win',
        seq: 3,
        deltas: [12, -4, -4, -4],
      }),
    ];

    expect(() =>
      applyMahjongWinEditToEvents(events, 'missing', {
        ...validPayload,
        editedBy: 'p0',
        editedByName: 'Alice',
      })
    ).toThrow(/not found/i);

    expect(() =>
      applyMahjongWinEditToEvents(events, 'draw-ev', {
        ...validPayload,
        editedBy: 'p0',
        editedByName: 'Alice',
      })
    ).toThrow(/Only winning hand/i);

    expect(() =>
      applyMahjongWinEditToEvents(events, 'voided-win', {
        ...validPayload,
        editedBy: 'p0',
        editedByName: 'Alice',
      })
    ).toThrow(/voided/i);

    expect(() =>
      applyMahjongWinEditToEvents(events, 'active-win', {
        ...validPayload,
        deltas: [10, -4, -4, -4],
        editedBy: 'p0',
        editedByName: 'Alice',
      })
    ).toThrow(/summing to 0/i);
  });
});
