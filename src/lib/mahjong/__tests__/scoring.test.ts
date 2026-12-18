import { describe, expect, it } from 'vitest';
import {
  computeBasePoints,
  computeInstantDeltas,
  computeWinDeltas,
  createEmptyWinSelection,
  evaluateMahjongHand,
  getDefaultMahjongConfig,
  isZeroSumDeltas,
} from '../index';

describe('Singapore Mahjong scoring', () => {
  const sgCfg = getDefaultMahjongConfig('singapore');

  it('computes 2^Tai base points clamped to taiCap', () => {
    expect(computeBasePoints(0, sgCfg)).toBe(1);
    expect(computeBasePoints(1, sgCfg)).toBe(2);
    expect(computeBasePoints(3, sgCfg)).toBe(8);
    expect(computeBasePoints(5, sgCfg)).toBe(32);
    expect(computeBasePoints(10, sgCfg)).toBe(32); // capped at 5
  });

  it('computes SG discard (2x/1x/1x), self-draw (2x each), and pay-all (6x) zero-sum deltas', () => {
    // 3 Tai => base = 8
    const discard = computeWinDeltas({
      winnerSeat: 0,
      winMethod: 'discard',
      shooterSeat: 2,
      effectiveScore: 3,
      config: sgCfg,
    });
    expect(discard.basePoints).toBe(8);
    expect(discard.deltas).toEqual([32, -8, -16, -8]);
    expect(isZeroSumDeltas(discard.deltas)).toBe(true);

    const selfDraw = computeWinDeltas({
      winnerSeat: 1,
      winMethod: 'self_draw',
      effectiveScore: 3,
      config: sgCfg,
    });
    expect(selfDraw.deltas).toEqual([-16, 48, -16, -16]);
    expect(isZeroSumDeltas(selfDraw.deltas)).toBe(true);

    const bao = computeWinDeltas({
      winnerSeat: 0,
      winMethod: 'bao',
      baoSeat: 3,
      effectiveScore: 5,
      config: sgCfg,
    });
    expect(bao.deltas).toEqual([192, 0, 0, -192]);
    expect(isZeroSumDeltas(bao.deltas)).toBe(true);
  });

  it('enforces min Tai vs Chicken Hand (0 min)', () => {
    const chicken = {
      ...createEmptyWinSelection('singapore'),
      primaryHandId: 'chicken',
    };
    const strict = evaluateMahjongHand(chicken, sgCfg, {
      winMethod: 'discard',
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    expect(strict.valid).toBe(false);

    const chickenCfg = { ...sgCfg, minScore: 0 };
    const allowed = evaluateMahjongHand(chicken, chickenCfg, {
      winMethod: 'discard',
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    expect(allowed.valid).toBe(true);
    expect(allowed.effectiveScore).toBe(0);
  });

  it('enforces Ping Hu zero-flower rule, Seven Pairs self-draw upgrade, and Double Wind', () => {
    const badPingHu = {
      ...createEmptyWinSelection('singapore'),
      primaryHandId: 'pingHu',
      seatFlower: true,
    };
    expect(
      evaluateMahjongHand(badPingHu, sgCfg, {
        winMethod: 'discard',
        winnerSeatWind: 'south',
        tableWind: 'east',
      }).valid
    ).toBe(false);

    const sevenPairsZimo = {
      ...createEmptyWinSelection('singapore'),
      primaryHandId: 'sevenPairs',
    };
    const res7p = evaluateMahjongHand(sevenPairsZimo, sgCfg, {
      winMethod: 'self_draw',
      winnerSeatWind: 'south',
      tableWind: 'east',
    });
    expect(res7p.valid).toBe(true);
    expect(res7p.calculatedScore).toBe(4);

    const doubleWindHand = {
      ...createEmptyWinSelection('singapore'),
      primaryHandId: 'allPong',
      seatWindPong: true,
      roundWindPong: true,
    };
    const dw2x = evaluateMahjongHand(doubleWindHand, sgCfg, {
      winMethod: 'discard',
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    expect(dw2x.calculatedScore).toBe(4); // All Pong (2) + Seat (1) + Table (1)

    const dw1x = evaluateMahjongHand(
      doubleWindHand,
      { ...sgCfg, doubleWindMode: '1x' },
      { winMethod: 'discard', winnerSeatWind: 'east', tableWind: 'east' }
    );
    expect(dw1x.calculatedScore).toBe(3);
  });
});

describe('Hong Kong Mahjong scoring', () => {
  const hkFull = getDefaultMahjongConfig('hongkong'); // full_shooter + half_spicy + min 3 + cap 8
  const hkHalf = {
    ...hkFull,
    hkPayoutMode: 'half_shooter' as const,
    hkScaleMode: 'full_spicy' as const,
  };

  it('computes half-spicy (半辣上) and full-spicy (2^Fan) base units', () => {
    expect(computeBasePoints(3, hkFull)).toBe(8);
    expect(computeBasePoints(4, hkFull)).toBe(16);
    expect(computeBasePoints(5, hkFull)).toBe(24);
    expect(computeBasePoints(6, hkFull)).toBe(32);
    expect(computeBasePoints(7, hkFull)).toBe(48);
    expect(computeBasePoints(8, hkFull)).toBe(64);
    expect(computeBasePoints(10, { ...hkFull, maxCap: 10 })).toBe(128);

    expect(computeBasePoints(5, hkHalf)).toBe(32);
    expect(computeBasePoints(8, hkHalf)).toBe(256);
  });

  it('computes HK Full-Shooter (全銃) vs Half-Shooter (半銃) payouts', () => {
    // 3 Fan => unit 8; Full-Shooter: discarder -16, others 0; Self-draw: each -8 (+24)
    const fullDiscard = computeWinDeltas({
      winnerSeat: 0,
      winMethod: 'discard',
      shooterSeat: 1,
      effectiveScore: 3,
      config: hkFull,
    });
    expect(fullDiscard.deltas).toEqual([16, -16, 0, 0]);
    expect(isZeroSumDeltas(fullDiscard.deltas)).toBe(true);

    const fullZimo = computeWinDeltas({
      winnerSeat: 0,
      winMethod: 'self_draw',
      effectiveScore: 3,
      config: hkFull,
    });
    expect(fullZimo.deltas).toEqual([24, -8, -8, -8]);
    expect(isZeroSumDeltas(fullZimo.deltas)).toBe(true);

    // Half-Shooter: 3 Fan => unit 8; discard -16/-8/-8 (+32); zimo -16 each (+48)
    const halfDiscard = computeWinDeltas({
      winnerSeat: 2,
      winMethod: 'discard',
      shooterSeat: 0,
      effectiveScore: 3,
      config: hkHalf,
    });
    expect(halfDiscard.deltas).toEqual([-16, -8, 32, -8]);
    expect(isZeroSumDeltas(halfDiscard.deltas)).toBe(true);
  });

  it('auto-adds +1 Fan Self-Draw in HK and respects Chicken Hand mode', () => {
    const allChow = {
      ...createEmptyWinSelection('hongkong'),
      primaryHandId: 'allChow',
      dragonPongs: 1,
    };
    // Discard: All Chow (1) + Dragon (1) = 2 Fan -> below 3 Fan min
    expect(
      evaluateMahjongHand(allChow, hkFull, {
        winMethod: 'discard',
        winnerSeatWind: 'south',
        tableWind: 'east',
      }).valid
    ).toBe(false);

    // Self-draw: All Chow (1) + Dragon (1) + Self-Draw (1) = 3 Fan -> valid!
    const zimoRes = evaluateMahjongHand(allChow, hkFull, {
      winMethod: 'self_draw',
      winnerSeatWind: 'south',
      tableWind: 'east',
    });
    expect(zimoRes.valid).toBe(true);
    expect(zimoRes.effectiveScore).toBe(3);

    // Chicken hand allowed (minScore = 0)
    const chickenRes = evaluateMahjongHand(
      { ...createEmptyWinSelection('hongkong'), primaryHandId: 'chicken' },
      { ...hkFull, minScore: 0 },
      { winMethod: 'discard', winnerSeatWind: 'east', tableWind: 'east' }
    );
    expect(chickenRes.valid).toBe(true);
    expect(chickenRes.effectiveScore).toBe(0);
  });
});

describe('Instant Kong & Bonus payouts', () => {
  const cfg = getDefaultMahjongConfig('singapore');

  it('settles exposed kong (+6), concealed kong (+12), and from-deal flower pair (+12) zero-sum', () => {
    const exp = computeInstantDeltas({
      kind: 'exposedKong',
      receiverSeat: 0,
      config: cfg,
    });
    expect(exp.deltas).toEqual([6, -2, -2, -2]);
    expect(isZeroSumDeltas(exp.deltas)).toBe(true);

    const expSinglePayer = computeInstantDeltas({
      kind: 'exposedKong',
      receiverSeat: 0,
      payerSeat: 2,
      config: cfg,
    });
    expect(expSinglePayer.deltas).toEqual([6, 0, -6, 0]);
    expect(isZeroSumDeltas(expSinglePayer.deltas)).toBe(true);

    const conc = computeInstantDeltas({
      kind: 'concealedKong',
      receiverSeat: 3,
      config: cfg,
    });
    expect(conc.deltas).toEqual([-4, -4, -4, 12]);
    expect(isZeroSumDeltas(conc.deltas)).toBe(true);

    const dealFlower = computeInstantDeltas({
      kind: 'flowerPair',
      receiverSeat: 1,
      fromDeal: true,
      config: cfg,
    });
    expect(dealFlower.deltas).toEqual([-4, 12, -4, -4]);
    expect(isZeroSumDeltas(dealFlower.deltas)).toBe(true);
  });
});
