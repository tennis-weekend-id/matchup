import { describe, expect, it } from 'vitest';
import { getDefaultMahjongConfig } from '../../catalog';
import {
  computeTenpaiDiscards,
  computeWaitingTiles,
  decomposeStandardConcealedHand,
  evaluateVirtualWinningHand,
} from '../handEvaluator';
import type { VirtualMeld, VirtualTile, VirtualTileCode } from '../../../../types';

function makeTiles(codes: VirtualTileCode[], startUid = 1): VirtualTile[] {
  return codes.map((code, i) => ({ uid: startUid + i, code }));
}

describe('virtual mahjong handEvaluator', () => {
  it('decomposes standard 14-tile hands into 4 melds + 1 pair', () => {
    const decomps = decomposeStandardConcealedHand(
      ['m1', 'm2', 'm3', 'p2', 'p3', 'p4', 's7', 's8', 's9', 'd1', 'd1', 'd1', 'p5', 'p5'],
      0
    );
    expect(decomps.length).toBeGreaterThanOrEqual(1);
    expect(decomps[0].pair).toBe('p5');
    expect(decomps[0].concealedMelds).toHaveLength(4);
  });

  it('enforces SG min Tai vs Chicken Hand (minScore: 0)', () => {
    // Exposed mixed chow+pong hand with 0 Tai: m1-m2-m3 (open), p2-p3-p4 (open), s5-s6-s7, m5-m5-m5, p9-p9
    const openMelds: VirtualMeld[] = [
      { kind: 'chow', tiles: makeTiles(['m1', 'm2', 'm3'], 1), concealed: false },
      { kind: 'chow', tiles: makeTiles(['p2', 'p3', 'p4'], 10), concealed: false },
    ];
    const concealed = makeTiles(['s5', 's6', 's7', 'm5', 'm5', 'm5', 'p9', 'p9'], 20);

    const sgDefault = getDefaultMahjongConfig('singapore'); // minScore = 2
    const resMin = evaluateVirtualWinningHand({
      concealedTiles: concealed,
      exposedMelds: openMelds,
      bonuses: [],
      context: {
        config: sgDefault,
        winnerSeatWind: 'south',
        tableWind: 'east',
        winMethod: 'discard',
      },
    });
    expect(resMin.isStructurallyComplete).toBe(true);
    expect(resMin.canWin).toBe(false);
    expect(resMin.blockedReason).toMatch(/Minimum 2 Tai/i);

    const sgChicken = { ...sgDefault, minScore: 0 };
    const resChicken = evaluateVirtualWinningHand({
      concealedTiles: concealed,
      exposedMelds: openMelds,
      bonuses: [],
      context: {
        config: sgChicken,
        winnerSeatWind: 'south',
        tableWind: 'east',
        winMethod: 'discard',
      },
    });
    expect(resChicken.canWin).toBe(true);
    expect(resChicken.evaluation?.effectiveScore).toBe(0);
  });

  it('clamps SG high hands to configured maxCap (5 Tai default vs 8 Tai custom)', () => {
    // Full Flush (4) + All Pong (2) + Concealed (1) = 7 Tai
    const hand = makeTiles([
      'm1', 'm1', 'm1',
      'm3', 'm3', 'm3',
      'm5', 'm5', 'm5',
      'm7', 'm7', 'm7',
      'm9', 'm9',
    ]);

    const sgCap5 = getDefaultMahjongConfig('singapore'); // maxCap = 5
    const r5 = evaluateVirtualWinningHand({
      concealedTiles: hand,
      exposedMelds: [],
      bonuses: [],
      context: {
        config: sgCap5,
        winnerSeatWind: 'east',
        tableWind: 'east',
        winMethod: 'discard',
      },
    });
    expect(r5.canWin).toBe(true);
    expect(r5.evaluation?.effectiveScore).toBe(5);
    expect(r5.evaluation?.capped).toBe(true);

    const sgCap8 = { ...sgCap5, maxCap: 8 };
    const r8 = evaluateVirtualWinningHand({
      concealedTiles: hand,
      exposedMelds: [],
      bonuses: [],
      context: {
        config: sgCap8,
        winnerSeatWind: 'east',
        tableWind: 'east',
        winMethod: 'discard',
      },
    });
    expect(r8.canWin).toBe(true);
    expect(r8.evaluation?.effectiveScore).toBe(7);
    expect(r8.evaluation?.capped).toBe(false);
  });

  it('evaluates Hong Kong 3-Fan minimum and auto Self-Draw (+1 Fan)', () => {
    // Concealed All Chow with no flowers = All Chow (1) + Concealed (1) + No Flowers (1) = 3 Fan on discard
    const hand = makeTiles([
      'm1', 'm2', 'm3',
      'p4', 'p5', 'p6',
      's7', 's8', 's9',
      'm4', 'm5', 'm6',
      'p2', 'p2',
    ]);
    const hk = getDefaultMahjongConfig('hongkong'); // minScore = 3
    const res = evaluateVirtualWinningHand({
      concealedTiles: hand,
      exposedMelds: [],
      bonuses: [],
      context: {
        config: hk,
        winnerSeatWind: 'south',
        tableWind: 'east',
        winMethod: 'self_draw',
      },
    });
    expect(res.canWin).toBe(true);
    expect(res.evaluation?.effectiveScore).toBeGreaterThanOrEqual(4);
  });

  it('detects Seven Pairs and Thirteen Wonders', () => {
    const sg = getDefaultMahjongConfig('singapore');
    const sevenPairs = makeTiles([
      'm1', 'm1', 'm4', 'm4', 'p2', 'p2', 'p8', 'p8',
      's3', 's3', 'w1', 'w1', 'd2', 'd2',
    ]);
    const spRes = evaluateVirtualWinningHand({
      concealedTiles: sevenPairs,
      exposedMelds: [],
      bonuses: [],
      context: {
        config: sg,
        winnerSeatWind: 'east',
        tableWind: 'east',
        winMethod: 'self_draw',
      },
    });
    expect(spRes.canWin).toBe(true);
    expect(spRes.selection?.primaryHandId).toBe('sevenPairs');

    const thirteen = makeTiles([
      'm1', 'm9', 'p1', 'p9', 's1', 's9',
      'w1', 'w2', 'w3', 'w4', 'd1', 'd2', 'd3', 'd3',
    ]);
    const thRes = evaluateVirtualWinningHand({
      concealedTiles: thirteen,
      exposedMelds: [],
      bonuses: [],
      context: {
        config: { ...sg, maxCap: 10 },
        winnerSeatWind: 'east',
        tableWind: 'east',
        winMethod: 'discard',
      },
    });
    expect(thRes.canWin).toBe(true);
    expect(thRes.selection?.primaryHandId).toBe('thirteen');
    expect(thRes.evaluation?.effectiveScore).toBe(8);
  });

  it('computes waiting tiles (Tenpai) accurately for a 13-tile hand', () => {
    const sg = getDefaultMahjongConfig('singapore');
    // Waiting on m1 or m4 (open ended 2-3m wait)
    const hand13 = makeTiles([
      'm2', 'm3',
      'p1', 'p2', 'p3',
      's4', 's5', 's6',
      'd1', 'd1', 'd1',
      'p9', 'p9',
    ]);
    const waits = computeWaitingTiles({
      concealedTiles: hand13,
      exposedMelds: [],
      bonuses: [],
      config: sg,
      seatWind: 'south',
      tableWind: 'east',
    });
    const waitCodes = waits.map((w) => w.code);
    expect(waitCodes).toContain('m1');
    expect(waitCodes).toContain('m4');
    expect(waitCodes).toHaveLength(2);
  });

  it('computes all Tenpai-leading discards for a 14-tile hand and ignores wrong hand sizes', () => {
    const sg = getDefaultMahjongConfig('singapore');
    // 14 tiles: throwing w4 leaves m2-m3 waiting on m1/m4
    const hand14 = makeTiles([
      'm2', 'm3',
      'p1', 'p2', 'p3',
      's4', 's5', 's6',
      'd1', 'd1', 'd1',
      'p9', 'p9',
      'w4',
    ]);

    const discardMap = computeTenpaiDiscards({
      concealedTiles: hand14,
      exposedMelds: [],
      bonuses: [],
      config: sg,
      seatWind: 'south',
      tableWind: 'east',
    });

    expect(discardMap.has('w4')).toBe(true);
    expect(discardMap.get('w4')?.map((w) => w.code).sort()).toEqual(['m1', 'm4']);
    expect(discardMap.has('d1')).toBe(false);
    expect(discardMap.has('p9')).toBe(false);

    // Wrong tile count (13 tiles) returns empty map
    const emptyMap = computeTenpaiDiscards({
      concealedTiles: hand14.slice(0, 13),
      exposedMelds: [],
      bonuses: [],
      config: sg,
      seatWind: 'south',
      tableWind: 'east',
    });
    expect(emptyMap.size).toBe(0);
  });
});
