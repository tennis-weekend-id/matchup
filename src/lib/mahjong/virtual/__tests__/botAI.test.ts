import { describe, expect, it } from 'vitest';
import { getDefaultMahjongConfig } from '../../catalog';
import { isZeroSumDeltas } from '../../scoring';
import {
  chooseBotClaimAction,
  chooseBotDiscardTile,
  chooseBotTurnAction,
} from '../botAI';
import {
  applyVirtualAction,
  createInitialVirtualRoomState,
  dealNewHand,
  hasBotSeats,
  hasPendingBotAction,
  stepNextBotAction,
} from '../engine';
import type { MahjongVariant, VirtualTile, VirtualTileCode } from '../../../../types';

function makeTiles(codes: VirtualTileCode[], startUid = 100): VirtualTile[] {
  return codes.map((code, i) => ({ uid: startUid + i, code }));
}

describe('virtual mahjong botAI', () => {
  it('discards isolated non-value honors before connected numbered tiles and pairs', () => {
    const hand = makeTiles([
      'm2',
      'm3',
      'm4',
      'p5',
      'p6',
      's7',
      's7',
      'w4', // North wind (isolated non-value honor when East/East)
      'd1',
      'd1',
    ]);
    const chosen = chooseBotDiscardTile({
      hand,
      seatWind: 'east',
      tableWind: 'east',
    });
    expect(chosen.code).toBe('w4');
  });

  it('always declares self_draw_hu when available on its turn', () => {
    const hand = makeTiles(['m1', 'm2', 'm3', 'p1', 'p2']);
    const action = chooseBotTurnAction({
      hand,
      seatWind: 'east',
      tableWind: 'east',
      selfActions: {
        canSelfDrawHu: true,
        huScorePreview: 2,
        concealedKongCodes: ['m9'],
        addedKongCodes: [],
      },
      wallRemaining: 40,
    });
    expect(action).toEqual({ type: 'self_draw_hu' });
  });

  it('always claims Hu during claim windows and pongs value honors', () => {
    const hand = makeTiles(['d1', 'd1', 'm2', 'm3', 'p5', 's8']);

    const huDecision = chooseBotClaimAction({
      hand,
      melds: [],
      seatWind: 'south',
      tableWind: 'east',
      discardCode: 'd1',
      options: {
        canHu: true,
        canKong: false,
        canPong: true,
        chowOptions: [],
      },
      wallRemaining: 35,
    });
    expect(huDecision.claimType).toBe('hu');

    const pongDecision = chooseBotClaimAction({
      hand,
      melds: [],
      seatWind: 'south',
      tableWind: 'east',
      discardCode: 'd1',
      options: {
        canHu: false,
        canKong: false,
        canPong: true,
        chowOptions: [],
      },
      wallRemaining: 35,
    });
    expect(pongDecision.claimType).toBe('pong');
  });

  it('supports add_bot, remove_bot, fill_bots and auto-readies bots for lobby & next hand', () => {
    const host = { uid: 'host-1', displayName: 'Host' };
    let state = createInitialVirtualRoomState({
      roomId: 'bot-room',
      roomCode: 'BOT123',
      title: 'Bot Room',
      meetId: null,
      tableId: 't1',
      hostId: host.uid,
      hostName: host.displayName,
      config: getDefaultMahjongConfig('singapore'),
      now: 1000,
    });

    expect(hasBotSeats(state)).toBe(false);

    // Add single bot
    state = applyVirtualAction(
      state,
      host,
      { type: 'add_bot', seatIndex: 2 },
      1001
    ).state;
    expect(state.seats[2].player?.isBot).toBe(true);
    expect(state.seats[2].player?.ready).toBe(true);
    expect(hasBotSeats(state)).toBe(true);

    // Remove bot
    state = applyVirtualAction(
      state,
      host,
      { type: 'remove_bot', seatIndex: 2 },
      1002
    ).state;
    expect(state.seats[2].player).toBeNull();
    expect(hasBotSeats(state)).toBe(false);

    // Fill all remaining seats with bots
    state = applyVirtualAction(state, host, { type: 'fill_bots' }, 1003).state;
    expect(state.seats[0].player?.isBot).toBeFalsy();
    expect(state.seats[1].player?.isBot).toBe(true);
    expect(state.seats[2].player?.isBot).toBe(true);
    expect(state.seats[3].player?.isBot).toBe(true);
    expect(state.seats[1].player?.ready).toBe(true);
  });

  it.each<MahjongVariant>(['singapore', 'hongkong', 'mcr'])(
    'completes a full simulated 4-bot %s hand cleanly without deadlocks and with zero-sum deltas',
    (variant) => {
      const host = { uid: 'host-sim', displayName: 'Host' };
      let state = createInitialVirtualRoomState({
        roomId: `sim-${variant}`,
        roomCode: 'SIM123',
        title: `Sim ${variant}`,
        meetId: null,
        tableId: 't1',
        hostId: host.uid,
        hostName: host.displayName,
        config: getDefaultMahjongConfig(variant),
        autoSitHost: false,
        now: 1000,
      });

      state = applyVirtualAction(state, host, { type: 'fill_bots' }, 1001).state;
      expect(state.seats.every((s) => s.player?.isBot)).toBe(true);

      let seed = 1337;
      const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0x100000000;
      };

      state = dealNewHand(state, 2000, nextRand).state;
      expect(state.status).toBe('playing');

      let steps = 0;
      let now = 2100;
      while (state.status === 'playing' && steps < 500) {
        expect(hasPendingBotAction(state)).toBe(true);
        const res = stepNextBotAction(state, now, nextRand);
        expect(res.error).toBeUndefined();
        expect(res.state).not.toBe(state);
        state = res.state;
        now += 100;
        steps += 1;
      }

      expect(state.status).toBe('hand_result');
      expect(state.lastHandResult).not.toBeNull();
      expect(isZeroSumDeltas(state.lastHandResult!.deltas)).toBe(true);
      // All bots stay automatically ready for the next hand
      expect(state.seats.every((s) => s.player?.ready)).toBe(true);
    }
  );
});
