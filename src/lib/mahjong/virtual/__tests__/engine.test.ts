import { describe, expect, it } from 'vitest';
import { getDefaultMahjongConfig } from '../../catalog';
import { isZeroSumDeltas } from '../../scoring';
import {
  applyVirtualAction,
  createInitialVirtualRoomState,
  dealNewHand,
  handleTimerExpired,
  projectRoomStateForClient,
  updateClientPresence,
  type VirtualRoomServerState,
} from '../engine';
import type { VirtualTile, VirtualTileCode } from '../../../../types';

const P0 = { uid: 'u0', displayName: 'Alice' };
const P1 = { uid: 'u1', displayName: 'Bob' };
const P2 = { uid: 'u2', displayName: 'Charlie' };
const P3 = { uid: 'u3', displayName: 'Diana' };
const SPEC = { uid: 'spec1', displayName: 'Eve' };

function makeTiles(codes: VirtualTileCode[], startUid = 100): VirtualTile[] {
  return codes.map((code, i) => ({ uid: startUid + i, code }));
}

function createFourPlayerRoom(variant: 'singapore' | 'hongkong' | 'mcr' = 'singapore') {
  let state = createInitialVirtualRoomState({
    roomId: 'room-test',
    roomCode: 'TEST42',
    title: 'Test Room',
    meetId: 'meet-1',
    tableId: 'table-1',
    hostId: P0.uid,
    hostName: P0.displayName,
    config: getDefaultMahjongConfig(variant),
    spectatorOpenHands: false,
    now: 1000,
  });

  state = applyVirtualAction(state, P1, { type: 'sit', seatIndex: 1 }, 1001).state;
  state = applyVirtualAction(state, P2, { type: 'sit', seatIndex: 2 }, 1002).state;
  state = applyVirtualAction(state, P3, { type: 'sit', seatIndex: 3 }, 1003).state;
  state = updateClientPresence(state, SPEC, true, 1004).state;
  return state;
}

describe('virtual mahjong engine', () => {
  it('starts a 3s countdown when all 4 players ready up and deals 14/13/13/13 non-bonus tiles', () => {
    let state = createFourPlayerRoom('singapore');

    state = applyVirtualAction(state, P0, { type: 'toggle_ready', ready: true }, 2000).state;
    state = applyVirtualAction(state, P1, { type: 'toggle_ready', ready: true }, 2001).state;
    state = applyVirtualAction(state, P2, { type: 'toggle_ready', ready: true }, 2002).state;
    expect(state.status).toBe('lobby');

    state = applyVirtualAction(state, P3, { type: 'toggle_ready', ready: true }, 2003).state;
    expect(state.status).toBe('countdown');
    expect(state.countdownEndsAt).toBe(5003);

    const dealt = handleTimerExpired(state, 5003, () => 0.42);
    state = dealt.state;
    expect(state.status).toBe('playing');
    expect(state.seats[0].hand).toHaveLength(14);
    expect(state.seats[1].hand).toHaveLength(13);
    expect(state.seats[2].hand).toHaveLength(13);
    expect(state.seats[3].hand).toHaveLength(13);

    // No bonus tiles left inside concealed hands
    for (const s of state.seats) {
      expect(s.hand.some((t) => t.code.startsWith('f') || t.code.startsWith('q'))).toBe(false);
    }
  });

  it('strictly conceals opponent hands from seated players and respects spectatorOpenHands toggle', () => {
    const lobby = createFourPlayerRoom('singapore');
    let { state } = dealNewHand(lobby, 3000, () => 0.25);

    // Seated player P0 sees ONLY seat 0
    const viewP0 = projectRoomStateForClient(state, P0.uid);
    expect(viewP0.viewerRole).toBe('player');
    expect(viewP0.viewerSeat).toBe(0);
    expect(viewP0.seats[0].hand).toHaveLength(14);
    expect(viewP0.seats[1].hand).toBeNull();
    expect(viewP0.seats[2].hand).toBeNull();
    expect(viewP0.seats[3].hand).toBeNull();

    // Spectator with spectatorOpenHands = false sees NO hands
    const viewSpecHidden = projectRoomStateForClient(state, SPEC.uid);
    expect(viewSpecHidden.viewerRole).toBe('spectator');
    expect(viewSpecHidden.seats.every((s) => s.hand === null)).toBe(true);

    // Host toggles spectatorOpenHands = true
    state = applyVirtualAction(
      state,
      P0,
      { type: 'set_spectator_open_hands', openHands: true },
      3100
    ).state;

    // Spectator now sees ALL 4 hands, while P0 STILL sees only their own!
    const viewSpecOpen = projectRoomStateForClient(state, SPEC.uid);
    expect(viewSpecOpen.seats[0].hand).toHaveLength(14);
    expect(viewSpecOpen.seats[1].hand).toHaveLength(13);
    expect(viewSpecOpen.seats[2].hand).toHaveLength(13);
    expect(viewSpecOpen.seats[3].hand).toHaveLength(13);

    const viewP0After = projectRoomStateForClient(state, P0.uid);
    expect(viewP0After.seats[1].hand).toBeNull();
  });

  it('resolves claim priority: Hu beats Pong and Chow, with zero-sum payouts', () => {
    const lobby = createFourPlayerRoom('singapore');
    const { state } = dealNewHand(lobby, 4000, () => 0.1);

    // Craft exact hands so P0 discards m4:
    // - P1 can Chow (m2, m3)
    // - P2 can Hu (needs m4 to complete concealed hand with Red Dragon pong)
    // - P3 can Pong (m4, m4)
    const crafted: VirtualRoomServerState = structuredClone(state);
    crafted.turnSeat = 0;
    crafted.turnPhase = 'awaiting_action';
    crafted.seats[0].hand = makeTiles(
      ['m4', 'p1', 'p2', 'p3', 's1', 's2', 's3', 'w1', 'w2', 'w3', 'w4', 'd2', 'd3', 'p9'],
      200
    );
    crafted.seats[1].hand = makeTiles(
      ['m2', 'm3', 'p1', 'p5', 'p8', 's1', 's5', 's8', 'w1', 'w2', 'w3', 'd2', 'd3'],
      300
    );
    crafted.seats[2].hand = makeTiles(
      ['m2', 'm3', 'p4', 'p5', 'p6', 's7', 's8', 's9', 'd1', 'd1', 'd1', 'p9', 'p9'],
      400
    );
    crafted.seats[3].hand = makeTiles(
      ['m4', 'm4', 'p1', 'p5', 'p8', 's1', 's5', 's8', 'w1', 'w2', 'w3', 'd2', 'd3'],
      500
    );

    // P0 discards m4 (uid 200)
    const afterDiscard = applyVirtualAction(
      crafted,
      P0,
      { type: 'discard', tileUid: 200 },
      4100
    ).state;
    expect(afterDiscard.turnPhase).toBe('claim_window');
    expect(afterDiscard.pendingClaims[1]?.options.chowOptions.length).toBeGreaterThan(0);
    expect(afterDiscard.pendingClaims[2]?.options.canHu).toBe(true);
    expect(afterDiscard.pendingClaims[3]?.options.canPong).toBe(true);

    // P1 submits Chow first -> must WAIT because P2 (Hu) and P3 (Pong) have higher priority
    const afterChow = applyVirtualAction(
      afterDiscard,
      P1,
      { type: 'claim', claimType: 'chow' },
      4110
    ).state;
    expect(afterChow.status).toBe('playing');
    expect(afterChow.turnPhase).toBe('claim_window');

    // P2 submits Hu -> resolves immediately because no other seat can beat P2's Hu!
    const afterHu = applyVirtualAction(
      afterChow,
      P2,
      { type: 'claim', claimType: 'hu' },
      4120
    );
    expect(afterHu.state.status).toBe('hand_result');
    expect(afterHu.state.lastHandResult?.outcome).toBe('win');
    expect(afterHu.state.lastHandResult?.winnerSeat).toBe(2);
    expect(afterHu.state.lastHandResult?.shooterSeat).toBe(0);
    expect(isZeroSumDeltas(afterHu.state.lastHandResult!.deltas)).toBe(true);
    expect(afterHu.state.lastHandResult!.deltas[2]).toBeGreaterThan(0);
    expect(afterHu.state.lastHandResult!.deltas[0]).toBeLessThan(0);
  });

  it('supports Robbing the Kong (rob_kong_window) when an opponent can win off added kong', () => {
    const lobby = createFourPlayerRoom('singapore');
    const { state } = dealNewHand(lobby, 5000, () => 0.15);

    const crafted: VirtualRoomServerState = structuredClone(state);
    crafted.turnSeat = 0;
    crafted.turnPhase = 'awaiting_action';
    crafted.seats[0].melds = [
      {
        kind: 'pong',
        tiles: makeTiles(['p5', 'p5', 'p5'], 600),
        concealed: false,
        claimedFromSeat: 1,
      },
    ];
    crafted.seats[0].hand = makeTiles(
      ['p5', 'm1', 'm2', 'm3', 's1', 's2', 's3', 'w1', 'w2', 'w3', 'd3'],
      610
    );
    // Seat 1 is waiting on p5 to win
    crafted.seats[1].hand = makeTiles(
      ['p3', 'p4', 'm1', 'm2', 'm3', 's7', 's8', 's9', 'd1', 'd1', 'd1', 'm9', 'm9'],
      650
    );

    const afterAddKong = applyVirtualAction(
      crafted,
      P0,
      { type: 'added_kong', tileCode: 'p5' },
      5100
    ).state;

    expect(afterAddKong.turnPhase).toBe('rob_kong_window');
    expect(afterAddKong.pendingClaims[1]?.options.canHu).toBe(true);

    const afterRob = applyVirtualAction(
      afterAddKong,
      P1,
      { type: 'claim', claimType: 'hu' },
      5110
    ).state;

    expect(afterRob.status).toBe('hand_result');
    expect(afterRob.lastHandResult?.winnerSeat).toBe(1);
    expect(afterRob.lastHandResult?.shooterSeat).toBe(0);
    expect(
      afterRob.lastHandResult?.breakdown?.some((b) => b.id === 'robKong')
    ).toBe(true);
    expect(isZeroSumDeltas(afterRob.lastHandResult!.deltas)).toBe(true);
  });

  it('awards SG concealed kong instant payout with zero-sum ledger entry', () => {
    const lobby = createFourPlayerRoom('singapore');
    const { state } = dealNewHand(lobby, 6000, () => 0.3);

    const crafted: VirtualRoomServerState = structuredClone(state);
    crafted.turnSeat = 0;
    crafted.turnPhase = 'awaiting_action';
    crafted.seats[0].hand = makeTiles(
      ['m9', 'm9', 'm9', 'm9', 'p1', 'p2', 'p3', 's1', 's2', 's3', 'w1', 'w2', 'd1', 'd2'],
      700
    );

    const res = applyVirtualAction(
      crafted,
      P0,
      { type: 'concealed_kong', tileCode: 'm9' },
      6100
    );

    expect(res.error).toBeUndefined();
    expect(res.state.seats[0].melds).toHaveLength(1);
    expect(res.state.seats[0].melds[0].kind).toBe('kong');
    expect(res.state.seats[0].melds[0].concealed).toBe(true);
    expect(res.newLedgerEvents?.some((e) => e.instantKind === 'concealedKong')).toBe(true);
    const kongEv = res.newLedgerEvents!.find((e) => e.instantKind === 'concealedKong')!;
    expect(isZeroSumDeltas(kongEv.deltas)).toBe(true);
    expect(kongEv.deltas[0]).toBe(12); // 4 * 3
  });

  it('records authoritative lastActionEvent on discard and pong claims', () => {
    const lobby = createFourPlayerRoom('singapore');
    const { state } = dealNewHand(lobby, 7000, () => 0.2);

    const crafted: VirtualRoomServerState = structuredClone(state);
    crafted.turnSeat = 0;
    crafted.turnPhase = 'awaiting_action';
    crafted.seats[0].hand = makeTiles(
      ['p3', 'm1', 'm2', 'm3', 's1', 's2', 's3', 'w1', 'w2', 'w3', 'w4', 'd2', 'd3', 'p9'],
      800
    );
    crafted.seats[1].hand = makeTiles(
      ['m5', 'm6', 'm9', 'p1', 'p8', 's1', 's5', 's8', 'w1', 'w2', 'w3', 'd2', 'd3'],
      850
    );
    crafted.seats[2].hand = makeTiles(
      ['p3', 'p3', 'm5', 'm7', 'p9', 's1', 's5', 's8', 'w1', 'w2', 'w3', 'd2', 'd3'],
      900
    );
    crafted.seats[3].hand = makeTiles(
      ['m5', 'm6', 'm9', 'p1', 'p8', 's1', 's5', 's8', 'w1', 'w2', 'w3', 'd2', 'd3'],
      950
    );

    const afterDiscard = applyVirtualAction(
      crafted,
      P0,
      { type: 'discard', tileUid: 800 },
      7100
    ).state;
    expect(afterDiscard.lastActionEvent?.kind).toBe('discard');
    expect(afterDiscard.lastActionEvent?.tileCode).toBe('p3');
    expect(afterDiscard.lastActionEvent?.seat).toBe(0);

    const afterPong = applyVirtualAction(
      afterDiscard,
      P2,
      { type: 'claim', claimType: 'pong' },
      7110
    ).state;
    expect(afterPong.lastActionEvent?.kind).toBe('pong');
    expect(afterPong.lastActionEvent?.tileCode).toBe('p3');
    expect(afterPong.lastActionEvent?.seat).toBe(2);

    const view = projectRoomStateForClient(afterPong, P0.uid);
    expect(view.lastActionEvent?.kind).toBe('pong');
    // Claimed p3 was removed from the central discardPool
    expect(view.discardPool?.some((e) => e.tile.uid === 800)).toBe(false);
  });

  it('maintains chronological discardPool with thrower attribution across turns', () => {
    const lobby = createFourPlayerRoom('singapore');
    const { state } = dealNewHand(lobby, 8000, () => 0.11);

    const crafted: VirtualRoomServerState = structuredClone(state);
    crafted.turnSeat = 0;
    crafted.turnPhase = 'awaiting_action';
    crafted.seats[0].hand = makeTiles(
      ['w4', 'm1', 'm2', 'm3', 'p1', 'p2', 'p3', 's1', 's2', 's3', 'w1', 'w2', 'd2', 'd3'],
      1000
    );
    crafted.seats[1].hand = makeTiles(
      ['w3', 'm4', 'm5', 'm9', 'p4', 'p5', 'p9', 's4', 's5', 's9', 'd1', 'd2', 'd3'],
      1050
    );
    crafted.seats[2].hand = makeTiles(
      ['m1', 'm4', 'm8', 'p1', 'p4', 'p8', 's1', 's4', 's8', 'w1', 'w2', 'd1', 'd2'],
      1100
    );
    crafted.seats[3].hand = makeTiles(
      ['m2', 'm5', 'm9', 'p2', 'p5', 'p9', 's2', 's5', 's9', 'w1', 'w2', 'd1', 'd3'],
      1150
    );

    // P0 discards w4 (unclaimed -> advances to P1 draw)
    const afterP0 = applyVirtualAction(
      crafted,
      P0,
      { type: 'discard', tileUid: 1000 },
      8100
    ).state;
    expect(afterP0.discardPool).toHaveLength(1);
    expect(afterP0.discardPool[0].seat).toBe(0);
    expect(afterP0.discardPool[0].tile.code).toBe('w4');

    // P1 discards w3 (uid 1050)
    const afterP1 = applyVirtualAction(
      afterP0,
      P1,
      { type: 'discard', tileUid: 1050 },
      8200
    ).state;
    expect(afterP1.discardPool).toHaveLength(2);
    expect(afterP1.discardPool[0].seq).toBeLessThan(afterP1.discardPool[1].seq);
    expect(afterP1.discardPool[1].seat).toBe(1);
    expect(afterP1.discardPool[1].tile.code).toBe('w3');

    const view = projectRoomStateForClient(afterP1, P0.uid);
    expect(view.discardPool).toHaveLength(2);
    expect(view.discardPool![1].seat).toBe(1);
  });

  it('propagates isPrivate flag from server state to client view (defaults to false)', () => {
    const publicState = createInitialVirtualRoomState({
      roomId: 'room-pub',
      roomCode: 'PUB123',
      title: 'Public Table',
      meetId: null,
      tableId: 'table-1',
      hostId: P0.uid,
      hostName: P0.displayName,
      config: getDefaultMahjongConfig('singapore'),
      now: 1000,
    });
    expect(publicState.isPrivate).toBe(false);
    expect(projectRoomStateForClient(publicState, P0.uid).isPrivate).toBe(false);

    const privateState = createInitialVirtualRoomState({
      roomId: 'room-priv',
      roomCode: 'PRV123',
      title: 'Private Table',
      isPrivate: true,
      meetId: null,
      tableId: 'table-1',
      hostId: P0.uid,
      hostName: P0.displayName,
      config: getDefaultMahjongConfig('singapore'),
      now: 1000,
    });
    expect(privateState.isPrivate).toBe(true);
    expect(projectRoomStateForClient(privateState, P0.uid).isPrivate).toBe(true);
  });
});
