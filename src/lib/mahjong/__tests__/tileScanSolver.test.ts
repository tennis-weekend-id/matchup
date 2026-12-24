import { describe, expect, it } from 'vitest';
import {
  autoSolveComposition,
  getDefaultMahjongConfig,
  normalizeTileCode,
  parseTileVisionResponse,
  solveScannedTilesToHand,
} from '../index';
import type { MahjongHandComposition } from '../../../types';

describe('tileScanSolver: normalization & JSON parsing', () => {
  it('normalizes canonical and aliased Mahjong tile tokens', () => {
    expect(normalizeTileCode('m1')).toBe('m1');
    expect(normalizeTileCode(' 9M ')).toBe('m9');
    expect(normalizeTileCode('3wan')).toBe('m3');
    expect(normalizeTileCode('五萬')).toBe('m5');
    expect(normalizeTileCode('7dot')).toBe('p7');
    expect(normalizeTileCode('2筒')).toBe('p2');
    expect(normalizeTileCode('1bam')).toBe('s1');
    expect(normalizeTileCode('八索')).toBe('s8');
    expect(normalizeTileCode('East')).toBe('w1');
    expect(normalizeTileCode('北')).toBe('w4');
    expect(normalizeTileCode('Red Dragon')).toBe('d1');
    expect(normalizeTileCode('發')).toBe('d2');
    expect(normalizeTileCode('白板')).toBe('d3');
    expect(normalizeTileCode('not-a-tile')).toBeNull();
  });

  it('strips markdown fences, recovers tiles from malformed melds, and filters SG-only animals', () => {
    const raw = [
      '```json',
      JSON.stringify({
        exposedMelds: [
          { kind: 'pong', tiles: ['d1', 'd1', 'd1'], concealed: false },
          // Malformed chow (only 2 tiles) -> should recover valid tiles into handTiles
          { kind: 'chow', tiles: ['p2', 'p3'], concealed: false },
        ],
        handTiles: ['p1', 'p4', '5p', 'bad_token'],
        flowers: [1, 1, 9, '梅'],
        seasons: ['2', 3],
        animals: ['cat', 'mouse', 'centipede'],
        isLikelyConcealed: true, // Should become false due to open exposed pong
        confidence: 'high',
        notes: 'Slight glare on 5 dots',
      }),
      '```',
    ].join('\n');

    const sgParsed = parseTileVisionResponse(raw, 'singapore');
    expect(sgParsed.exposedMelds).toHaveLength(1);
    expect(sgParsed.exposedMelds[0]).toEqual({
      kind: 'pong',
      tiles: ['d1', 'd1', 'd1'],
      concealed: false,
    });
    expect(sgParsed.handTiles).toEqual(['p2', 'p3', 'p1', 'p4', 'p5']);
    expect(sgParsed.flowers).toEqual([1]);
    expect(sgParsed.seasons).toEqual([2, 3]);
    expect(sgParsed.animals).toEqual(['cat', 'mouse', 'centipede']);
    expect(sgParsed.isLikelyConcealed).toBe(false);
    expect(sgParsed.discardedTokens).toEqual(['bad_token']);
    expect(sgParsed.notes).toBe('Slight glare on 5 dots');

    // HK & MCR should drop animal tiles
    const hkParsed = parseTileVisionResponse(raw, 'hongkong');
    expect(hkParsed.animals).toEqual([]);
  });
});

describe('tileScanSolver: deterministic hand solving across SG / HK / MCR', () => {
  it('decomposes 14 ungrouped Singapore tiles into Half Flush + Pure Straight + Seat Wind + Seat Flower + Animal Pair', () => {
    const raw = JSON.stringify({
      exposedMelds: [
        { kind: 'pong', tiles: ['w1', 'w1', 'w1'], concealed: false },
      ],
      handTiles: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p2', 'p2'],
      flowers: [1],
      seasons: [],
      animals: ['cat', 'mouse'],
      isLikelyConcealed: false,
      confidence: 'high',
      notes: '',
    });

    const scan = parseTileVisionResponse(raw, 'singapore');
    const solved = solveScannedTilesToHand(scan, {
      config: getDefaultMahjongConfig('singapore'),
      winnerSeatWind: 'east',
      tableWind: 'south',
      winMethod: 'discard',
    });

    expect(solved.status).toBe('complete');
    expect(solved.composition.melds).toHaveLength(4);
    expect(solved.composition.pair).toBe('p2');
    expect(solved.selection.suitId).toBe('halfColour');
    expect(solved.selection.pureStraight).toBe(true);
    expect(solved.selection.seatWindPong).toBe(true);
    expect(solved.selection.seatFlower).toBe(true);
    expect(solved.selection.animalPairs).toBe(1);
    // Half Flush (2) + Pure Straight (2) + Seat Wind (1) + Seat Flower (1) + Animal Pair (2) = 8 Tai -> capped at 5
    expect(solved.evaluation.valid).toBe(true);
    expect(solved.evaluation.calculatedScore).toBe(8);
    expect(solved.evaluation.effectiveScore).toBe(5);
  });

  it('picks the highest-scoring meld grouping when 14 tiles have ambiguous decompositions', () => {
    // 111 222 333 Wan + 999 Wan + 55 Wan -> could be 3 chows + 1 pong OR All Pong (4 pongs)!
    // Full Flush (4) + All Pong (2) = 6 Tai beats Full Flush (4) = 4 Tai!
    const raw = JSON.stringify({
      exposedMelds: [],
      handTiles: [
        'm1', 'm1', 'm1',
        'm2', 'm2', 'm2',
        'm3', 'm3', 'm3',
        'm9', 'm9', 'm9',
        'm5', 'm5',
      ],
      flowers: [],
      seasons: [],
      animals: [],
      isLikelyConcealed: false,
      confidence: 'high',
      notes: '',
    });

    const scan = parseTileVisionResponse(raw, 'singapore');
    const solved = solveScannedTilesToHand(scan, {
      config: { ...getDefaultMahjongConfig('singapore'), maxCap: 10 },
      winnerSeatWind: 'south',
      tableWind: 'east',
      winMethod: 'discard',
    });

    expect(solved.status).toBe('complete');
    expect(solved.selection.primaryHandId).toBe('allPong');
    expect(solved.selection.suitId).toBe('fullColour');
    expect(solved.evaluation.effectiveScore).toBe(6);
  });

  it('solves Hong Kong Full Flush + Self-Draw + No Flowers and supports zero-cost re-scoring on winner/method change', () => {
    const raw = JSON.stringify({
      exposedMelds: [],
      handTiles: [
        's1', 's2', 's3',
        's4', 's5', 's6',
        's7', 's8', 's9',
        's2', 's2', 's2',
        's5', 's5',
      ],
      flowers: [],
      seasons: [],
      animals: [],
      isLikelyConcealed: true,
      confidence: 'high',
      notes: '',
    });

    const scan = parseTileVisionResponse(raw, 'hongkong');
    const hkConfig = { ...getDefaultMahjongConfig('hongkong'), maxCap: 10 };
    const selfDrawSolved = solveScannedTilesToHand(scan, {
      config: hkConfig,
      winnerSeatWind: 'east',
      tableWind: 'east',
      winMethod: 'self_draw',
    });

    expect(selfDrawSolved.status).toBe('complete');
    expect(selfDrawSolved.selection.suitId).toBe('fullColour');
    expect(selfDrawSolved.selection.noFlowers).toBe(true);
    expect(selfDrawSolved.selection.concealedHand).toBe(true);
    // Full Flush (7) + Self-Draw (1) + Concealed (1) + No Flowers (1) = 10 Fan
    expect(selfDrawSolved.evaluation.calculatedScore).toBe(10);
    expect(selfDrawSolved.evaluation.effectiveScore).toBe(10);

    // Re-score exact same scan on discard without re-calling Gemini
    const discardSolved = solveScannedTilesToHand(scan, {
      config: hkConfig,
      winnerSeatWind: 'south',
      tableWind: 'east',
      winMethod: 'discard',
    });
    expect(discardSolved.status).toBe('complete');
    // Full Flush (7) + Concealed (1) + No Flowers (1) = 9 Fan
    expect(discardSolved.evaluation.calculatedScore).toBe(9);
    expect(discardSolved.evaluation.effectiveScore).toBe(9);
  });

  it('solves MCR Greater Honors & Knitted Tiles and MCR Knitted Straight', () => {
    const greaterRaw = JSON.stringify({
      exposedMelds: [],
      handTiles: [
        'w1', 'w2', 'w3', 'w4', 'd1', 'd2', 'd3',
        'm1', 'm4', 'm7', 'p2', 'p5', 's3', 's9',
      ],
      flowers: [1, 2],
      seasons: [],
      animals: [],
      isLikelyConcealed: false,
      confidence: 'high',
      notes: '',
    });
    const greaterSolved = solveScannedTilesToHand(
      parseTileVisionResponse(greaterRaw, 'mcr'),
      {
        config: getDefaultMahjongConfig('mcr'),
        winnerSeatWind: 'east',
        tableWind: 'east',
        winMethod: 'discard',
      }
    );
    expect(greaterSolved.status).toBe('complete');
    expect(greaterSolved.selection.primaryHandId).toBe('greaterHonorsKnitted');
    // 24 Pts + 2 flowers = 26 Pts
    expect(greaterSolved.evaluation.effectiveScore).toBe(26);

    const knittedRaw = JSON.stringify({
      exposedMelds: [{ kind: 'pong', tiles: ['d1', 'd1', 'd1'], concealed: false }],
      handTiles: ['m1', 'm4', 'm7', 'p2', 'p5', 'p8', 's3', 's6', 's9', 'w2', 'w2'],
      flowers: [],
      seasons: [1],
      animals: [],
      isLikelyConcealed: false,
      confidence: 'medium',
      notes: '',
    });
    const knittedSolved = solveScannedTilesToHand(
      parseTileVisionResponse(knittedRaw, 'mcr'),
      {
        config: getDefaultMahjongConfig('mcr'),
        winnerSeatWind: 'east',
        tableWind: 'south',
        winMethod: 'discard',
      }
    );
    expect(knittedSolved.status).toBe('complete');
    expect(knittedSolved.selection.primaryHandId).toBe('knittedStraight');
    // Knitted Straight (12) + Dragon Pung (2) + All Types (6) + 1 Flower (1) = 21 Pts
    expect(knittedSolved.evaluation.effectiveScore).toBe(21);
  });

  it('handles partial scans gracefully and re-solves cleanly once the user fixes the missing tile', () => {
    // Only 13 tiles detected (missing one p2)
    const partialRaw = JSON.stringify({
      exposedMelds: [{ kind: 'pong', tiles: ['d2', 'd2', 'd2'], concealed: false }],
      handTiles: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p2'],
      flowers: [1],
      seasons: [],
      animals: [],
      isLikelyConcealed: false,
      confidence: 'medium',
      notes: 'Rightmost tile partially cut off',
    });

    const scan = parseTileVisionResponse(partialRaw, 'singapore');
    const partial = solveScannedTilesToHand(scan, {
      config: getDefaultMahjongConfig('singapore'),
      winnerSeatWind: 'east',
      tableWind: 'east',
      winMethod: 'discard',
    });

    expect(partial.status).toBe('partial');
    expect(partial.totalTileSlots).toBe(13);
    expect(partial.composition.melds).toHaveLength(1);
    expect(partial.composition.freeTiles).toHaveLength(10);
    expect(partial.composition.flowers).toEqual([1]);
    // Exposed Green Dragon & Seat Flower still detected even on partial scan
    expect(partial.selection.dragonPongs).toBe(1);
    expect(partial.selection.seatFlower).toBe(true);

    // User adds the 1 missing `p2` in the editor and taps Auto-Detect
    const fixedComp: MahjongHandComposition = {
      ...partial.composition,
      freeTiles: [...(partial.composition.freeTiles ?? []), 'p2'],
    };

    const resolved = autoSolveComposition(fixedComp, {
      config: getDefaultMahjongConfig('singapore'),
      winnerSeatWind: 'east',
      tableWind: 'east',
      winMethod: 'discard',
    });

    expect(resolved.problems).toHaveLength(0);
    expect(resolved.rearranged).toBe(true);
    expect(resolved.composition.melds).toHaveLength(4);
    expect(resolved.composition.pair).toBe('p2');
    expect(resolved.selection.suitId).toBe('halfColour');
    expect(resolved.selection.pureStraight).toBe(true);
    expect(resolved.selection.dragonPongs).toBe(1);
    expect(resolved.selection.seatFlower).toBe(true);
  });

  it('returns empty status cleanly when no tiles are detected', () => {
    const emptyRaw = JSON.stringify({
      exposedMelds: [],
      handTiles: [],
      flowers: [],
      seasons: [],
      animals: [],
      isLikelyConcealed: false,
      confidence: 'low',
      notes: 'No Mahjong tiles visible in photo.',
    });

    const solved = solveScannedTilesToHand(
      parseTileVisionResponse(emptyRaw, 'singapore'),
      {
        config: getDefaultMahjongConfig('singapore'),
        winnerSeatWind: 'east',
        tableWind: 'east',
        winMethod: 'discard',
      }
    );

    expect(solved.status).toBe('empty');
    expect(solved.totalTileSlots).toBe(0);
  });

  it('flags below_min hands cleanly when a complete 14-tile hand does not meet minScore', () => {
    // Valid 4 melds + pair chicken hand (0 Tai) with minScore = 1
    const raw = JSON.stringify({
      exposedMelds: [{ kind: 'pong', tiles: ['m5', 'm5', 'm5'], concealed: false }],
      handTiles: ['p1', 'p2', 'p3', 's4', 's5', 's6', 'm2', 'm3', 'm4', 'p8', 'p8'],
      flowers: [],
      seasons: [],
      animals: [],
      isLikelyConcealed: false,
      confidence: 'high',
      notes: '',
    });

    const solved = solveScannedTilesToHand(
      parseTileVisionResponse(raw, 'singapore'),
      {
        config: { ...getDefaultMahjongConfig('singapore'), minScore: 1 },
        winnerSeatWind: 'east',
        tableWind: 'east',
        winMethod: 'discard',
      }
    );

    expect(solved.status).toBe('below_min');
    expect(solved.composition.melds).toHaveLength(4);
    expect(solved.composition.pair).toBe('p8');
    expect(solved.evaluation.valid).toBe(false);
  });
});
