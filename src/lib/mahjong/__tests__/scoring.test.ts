import { describe, expect, it } from 'vitest';
import {
  MCR_EXTRA_FANS,
  computeBasePoints,
  computeInstantDeltas,
  computeWinDeltas,
  createEmptyWinSelection,
  evaluateMahjongHand,
  formatMahjongBreakdownSummary,
  getDefaultMahjongConfig,
  getEffectiveMahjongBreakdown,
  getMahjongCatalog,
  getPatternById,
  isZeroSumDeltas,
  resolveMahjongWinHandName,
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

  it('supports additive All Chow, stacking with Flush, compatibility guards, smart hand names, and legacy primaryHandId', () => {
    // Dropdown base hands exclude allChow across all variants
    expect(
      getMahjongCatalog('singapore')
        .filter((p) => p.category === 'base')
        .some((p) => p.id === 'allChow')
    ).toBe(false);
    expect(
      getMahjongCatalog('hongkong')
        .filter((p) => p.category === 'base')
        .some((p) => p.id === 'allChow')
    ).toBe(false);
    expect(
      getMahjongCatalog('mcr')
        .filter((p) => p.category === 'base')
        .some((p) => p.id === 'allChow')
    ).toBe(false);

    // Default SG selection starts at neutral +0 base with allChow off
    const empty = createEmptyWinSelection('singapore');
    expect(empty.primaryHandId).toBe('chicken');
    expect(empty.allChow).toBe(false);

    // Standalone All Chow add-on (+1 Tai, no +0 chicken pill)
    const allChowOnly = evaluateMahjongHand(
      { ...empty, allChow: true },
      { ...sgCfg, minScore: 1 },
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(allChowOnly.valid).toBe(true);
    expect(allChowOnly.effectiveScore).toBe(1);
    expect(allChowOnly.primaryHandName).toBe('All Chow');
    expect(allChowOnly.breakdown.map((b) => b.id)).toEqual(['allChow']);

    // All Chow + Half Flush (+3 Tai)
    const halfFlushAllChow = evaluateMahjongHand(
      { ...empty, suitId: 'halfColour', allChow: true },
      sgCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(halfFlushAllChow.valid).toBe(true);
    expect(halfFlushAllChow.effectiveScore).toBe(3);
    expect(halfFlushAllChow.primaryHandName).toBe('Half Flush · All Chow');

    // Standalone Full Flush (+4 Tai, displays Full Flush rather than Chicken Hand)
    const fullFlushOnly = evaluateMahjongHand(
      { ...empty, suitId: 'fullColour' },
      sgCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(fullFlushOnly.valid).toBe(true);
    expect(fullFlushOnly.effectiveScore).toBe(4);
    expect(fullFlushOnly.primaryHandName).toBe('Full Flush');

    // Incompatible base hands ignore allChow with a warning
    const allPongWithAllChow = evaluateMahjongHand(
      { ...empty, primaryHandId: 'allPong', allChow: true },
      sgCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(allPongWithAllChow.calculatedScore).toBe(2);
    expect(allPongWithAllChow.warnings.length).toBeGreaterThan(0);

    const pingHuWithAllChow = evaluateMahjongHand(
      { ...empty, primaryHandId: 'pingHu', allChow: true },
      sgCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(pingHuWithAllChow.calculatedScore).toBe(4);
    expect(pingHuWithAllChow.warnings.length).toBeGreaterThan(0);

    // Legacy saved selection with primaryHandId: 'allChow' still scores identically
    const legacy = evaluateMahjongHand(
      { ...empty, primaryHandId: 'allChow', suitId: 'halfColour' },
      sgCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(legacy.valid).toBe(true);
    expect(legacy.effectiveScore).toBe(3);
    expect(legacy.primaryHandName).toBe('Half Flush · All Chow');

    // True 0-Tai Chicken Hand still reports Chicken Hand
    const trueChicken = evaluateMahjongHand(
      empty,
      { ...sgCfg, minScore: 0 },
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(trueChicken.primaryHandName).toBe('Chicken Hand');
    expect(trueChicken.breakdown.map((b) => b.id)).toEqual(['chicken']);
  });

  it('keeps Chicken Hand label in SG/HK catalogs, combines Flush with base hands, and resolves legacy generic hand names with bonuses', () => {
    expect(getPatternById('singapore', 'chicken')?.name).toBe('Chicken Hand');
    expect(getPatternById('singapore', 'chicken')?.zh).toBe('鸡糊');
    expect(getPatternById('hongkong', 'chicken')?.name).toBe('Chicken Hand');
    expect(getPatternById('hongkong', 'chicken')?.zh).toBe('雞糊');

    // All Pong + Half Flush + Dragon Pong + Seat Flower
    const combined = evaluateMahjongHand(
      {
        ...createEmptyWinSelection('singapore'),
        primaryHandId: 'allPong',
        suitId: 'halfColour',
        dragonPongs: 1,
        seatFlower: true,
      },
      sgCfg,
      { winMethod: 'discard', winnerSeatWind: 'east', tableWind: 'east' }
    );
    expect(combined.primaryHandName).toBe('Half Flush · All Pong');
    expect(formatMahjongBreakdownSummary(combined.breakdown)).toBe(
      'All Pong +2, Half Flush +2, Dragon Pong / Kong +1, Matched Seat Flower +1'
    );

    // Legacy event stored as "Base Hand / Chicken Hand" with +0 placeholder + Half Flush + bonuses
    const legacyEvent = {
      primaryHandName: 'Base Hand / Chicken Hand',
      effectiveScore: 4,
      calculatedScore: 4,
      breakdown: [
        { id: 'chicken', label: 'Base Hand / Chicken Hand', zh: '鸡糊', value: 0 },
        { id: 'halfColour', label: 'Half Flush (Hun Yi Se)', zh: '混一色', value: 2 },
        { id: 'dragonPung', label: 'Dragon Pong / Kong', zh: '箭刻', value: 1 },
        { id: 'flower', label: 'Matched Seat Flower', zh: '正花', value: 1 },
      ],
    };
    expect(resolveMahjongWinHandName(legacyEvent)).toBe('Half Flush');
    expect(getEffectiveMahjongBreakdown(legacyEvent).map((b) => b.id)).toEqual([
      'halfColour',
      'dragonPung',
      'flower',
    ]);
    expect(formatMahjongBreakdownSummary(legacyEvent)).toBe(
      'Half Flush +2, Dragon Pong / Kong +1, Matched Seat Flower +1'
    );

    // True 0-Tai Chicken Hand still resolves cleanly to Chicken Hand
    const zeroEvent = {
      primaryHandName: 'Chicken Hand',
      effectiveScore: 0,
      calculatedScore: 0,
      breakdown: [{ id: 'chicken', label: 'Chicken Hand', zh: '鸡糊', value: 0 }],
    };
    expect(resolveMahjongWinHandName(zeroEvent)).toBe('Chicken Hand');
    expect(getEffectiveMahjongBreakdown(zeroEvent)).toHaveLength(1);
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
    expect(chickenRes.primaryHandName).toBe('Chicken Hand');

    // Additive All Chow + Half Flush = 4 Fan in HK
    const hkFlushAllChow = evaluateMahjongHand(
      {
        ...createEmptyWinSelection('hongkong'),
        suitId: 'halfColour',
        allChow: true,
      },
      hkFull,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(hkFlushAllChow.valid).toBe(true);
    expect(hkFlushAllChow.effectiveScore).toBe(4);
    expect(hkFlushAllChow.primaryHandName).toBe('Half Flush · All Chow');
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

describe('Chinese Official (MCR) Mahjong scoring', () => {
  const mcrCfg = getDefaultMahjongConfig('mcr'); // min 8 (excl. flowers), uncapped, fixed rotation

  it('computes linear Fan + 8 base payments and zero-sum discard & self-draw deltas', () => {
    // Knitted Straight (12 Pts): Fan + 8 = 20
    expect(computeBasePoints(12, mcrCfg)).toBe(20);
    // Uncapped 88-Pt hand (e.g., Thirteen Orphans): 88 + 8 = 96
    expect(computeBasePoints(88, mcrCfg)).toBe(96);

    // Discard win (12 Pts): shooter pays -20, other two pay -8 each, winner gets +36
    const discard = computeWinDeltas({
      winnerSeat: 0,
      winMethod: 'discard',
      shooterSeat: 2,
      effectiveScore: 12,
      config: mcrCfg,
    });
    expect(discard.basePoints).toBe(20);
    expect(discard.deltas).toEqual([36, -8, -20, -8]);
    expect(isZeroSumDeltas(discard.deltas)).toBe(true);

    // Self-draw (12 Pts): each opponent pays -20, winner gets +60
    const zimo = computeWinDeltas({
      winnerSeat: 1,
      winMethod: 'self_draw',
      effectiveScore: 12,
      config: mcrCfg,
    });
    expect(zimo.deltas).toEqual([-20, 60, -20, -20]);
    expect(isZeroSumDeltas(zimo.deltas)).toBe(true);

    // Multiplier scales all MCR payments linearly
    const multDiscard = computeWinDeltas({
      winnerSeat: 0,
      winMethod: 'discard',
      shooterSeat: 1,
      effectiveScore: 12,
      config: { ...mcrCfg, pointMultiplier: 2 },
    });
    expect(multDiscard.deltas).toEqual([72, -40, -16, -16]);
    expect(isZeroSumDeltas(multDiscard.deltas)).toBe(true);
  });

  it('enforces the official 8-point minimum excluding flowers', () => {
    // All Pungs (6 Pts) + 3 Flowers (3 Pts) = 9 total, but only 6 non-flower -> INVALID
    const belowMin = {
      ...createEmptyWinSelection('mcr'),
      primaryHandId: 'allPong',
      flowersCount: 3,
    };
    const resInvalid = evaluateMahjongHand(belowMin, mcrCfg, {
      winMethod: 'discard',
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    expect(resInvalid.valid).toBe(false);
    expect(resInvalid.calculatedScore).toBe(9);

    // All Pungs (6) + Dragon Pung (2) = 8 non-flower + 3 Flowers = 11 total -> VALID
    const meetsMin = {
      ...belowMin,
      dragonPongs: 1,
    };
    const resValid = evaluateMahjongHand(meetsMin, mcrCfg, {
      winMethod: 'discard',
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    expect(resValid.valid).toBe(true);
    expect(resValid.effectiveScore).toBe(11);
  });

  it('scores official MCR Chicken Hand (8 Pts on discard with 0 other fans) and blocks it with other fans or self-draw', () => {
    const chicken = {
      ...createEmptyWinSelection('mcr'),
      primaryHandId: 'chicken',
      flowersCount: 2,
    };
    const validDiscard = evaluateMahjongHand(chicken, mcrCfg, {
      winMethod: 'discard',
      winnerSeatWind: 'south',
      tableWind: 'east',
    });
    expect(validDiscard.valid).toBe(true);
    expect(validDiscard.effectiveScore).toBe(10); // 8 + 2 flowers

    // Self-draw invalidates Chicken Hand in 100% MCR (Self-Draw itself is 1 Pt)
    const invalidZimo = evaluateMahjongHand(chicken, mcrCfg, {
      winMethod: 'self_draw',
      winnerSeatWind: 'south',
      tableWind: 'east',
    });
    expect(invalidZimo.valid).toBe(false);
  });

  it('handles Knitted Straight, Lesser/Greater Honors & Knitted, Fully Concealed, and Two Dragon Pungs accurately', () => {
    // Knitted Straight (12) + Fully Concealed on self-draw (4, implies Self-Draw) + Dragon Pung (2) = 18 Pts
    const knitted = {
      ...createEmptyWinSelection('mcr'),
      primaryHandId: 'knittedStraight',
      concealedHand: true,
      dragonPongs: 1,
    };
    const knittedRes = evaluateMahjongHand(knitted, mcrCfg, {
      winMethod: 'self_draw',
      winnerSeatWind: 'south',
      tableWind: 'east',
    });
    expect(knittedRes.valid).toBe(true);
    expect(knittedRes.effectiveScore).toBe(18);

    // Greater Honors & Knitted Tiles (24) implies Concealed Hand -> self-draw adds +1 Self-Draw (NOT +4 Fully Concealed)
    const greater = {
      ...createEmptyWinSelection('mcr'),
      primaryHandId: 'greaterHonorsKnitted',
      concealedHand: true,
      suitId: 'halfColour' as const, // ignored with warning
    };
    const greaterRes = evaluateMahjongHand(greater, mcrCfg, {
      winMethod: 'self_draw',
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    expect(greaterRes.valid).toBe(true);
    expect(greaterRes.effectiveScore).toBe(25);
    expect(greaterRes.warnings.length).toBeGreaterThan(0);

    // Two Dragon Pungs upgrades 2 dragon pongs to +6 Pts (双箭刻) + Double Wind (+2 Seat +2 Prevalent)
    const composite = {
      ...createEmptyWinSelection('mcr'),
      primaryHandId: 'standardMcr',
      dragonPongs: 2,
      seatWindPong: true,
      roundWindPong: true,
    };
    const compRes = evaluateMahjongHand(composite, mcrCfg, {
      winMethod: 'discard',
      winnerSeatWind: 'east',
      tableWind: 'east',
    });
    expect(compRes.valid).toBe(true);
    expect(compRes.effectiveScore).toBe(10); // 6 + 2 + 2
  });

  it('supports additive MCR All Chows with Flush, Knitted Straight, Lower Tiles, non-overlap No Honors, and legacy allChowsBonus', () => {
    expect(MCR_EXTRA_FANS.some((f) => f.id === 'allChowsBonus')).toBe(false);

    // Half Flush (6) + All Chows (2) = 8 Pts; No Honors (+1) is excluded by All Chows
    const flushAllChows = evaluateMahjongHand(
      {
        ...createEmptyWinSelection('mcr'),
        suitId: 'halfColour',
        allChow: true,
        mcrExtraFans: ['noHonors'],
      },
      mcrCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(flushAllChows.valid).toBe(true);
    expect(flushAllChows.effectiveScore).toBe(8);
    expect(flushAllChows.primaryHandName).toBe('Half Flush · All Chows');

    // Lower Tiles (24) + All Chows (2) = 26 Pts
    const lowerAllChows = evaluateMahjongHand(
      {
        ...createEmptyWinSelection('mcr'),
        primaryHandId: 'lowerTiles',
        allChow: true,
      },
      mcrCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(lowerAllChows.valid).toBe(true);
    expect(lowerAllChows.effectiveScore).toBe(26);

    // Legacy allChowsBonus in mcrExtraFans normalizes to allChow without double-counting
    const legacyKnitted = evaluateMahjongHand(
      {
        ...createEmptyWinSelection('mcr'),
        primaryHandId: 'knittedStraight',
        allChow: true,
        mcrExtraFans: ['allChowsBonus'],
      },
      mcrCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(legacyKnitted.valid).toBe(true);
    expect(legacyKnitted.effectiveScore).toBe(14); // 12 + 2 (not 16)

    // MCR Chicken Hand rejects allChow
    const badChicken = evaluateMahjongHand(
      {
        ...createEmptyWinSelection('mcr'),
        primaryHandId: 'chicken',
        allChow: true,
      },
      mcrCfg,
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(badChicken.valid).toBe(false);
  });
});
