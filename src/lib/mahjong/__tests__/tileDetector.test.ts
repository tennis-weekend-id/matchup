import { describe, expect, it } from 'vitest';
import {
  buildChowTiles,
  buildKnittedStraightTiles,
  detectSelectionFromComposition,
  evaluateMahjongHand,
  getDefaultMahjongConfig,
} from '../index';
import type { MahjongHandComposition } from '../../../types';

describe('Optional Tile & Flower auto-detection', () => {
  it('detects Pure Straight + Half Flush + Seat Wind + Seat Flower in SG Mahjong', () => {
    const comp: MahjongHandComposition = {
      melds: [
        { kind: 'chow', tiles: buildChowTiles('p1')! },
        { kind: 'chow', tiles: buildChowTiles('p4')! },
        { kind: 'chow', tiles: buildChowTiles('p7')! },
        { kind: 'pong', tiles: ['w1', 'w1', 'w1'] },
      ],
      pair: 'p2',
      flowers: [1], // East matched flower
      seasons: [],
      animals: ['cat', 'mouse'],
    };

    const res = detectSelectionFromComposition(comp, {
      variant: 'singapore',
      winnerSeatWind: 'east',
      tableWind: 'south',
      selfDraw: false,
      concealedHand: false,
    });

    expect(res.problems).toHaveLength(0);
    expect(res.selection.suitId).toBe('halfColour');
    expect(res.selection.pureStraight).toBe(true);
    expect(res.selection.seatWindPong).toBe(true);
    expect(res.selection.roundWindPong).toBe(false);
    expect(res.selection.seatFlower).toBe(true);
    expect(res.selection.animalPairs).toBe(1);
    expect(res.selection.animals).toBe(0);
  });

  it('detects Ping Hu (Zero Flowers) in SG when all 4 melds are chows with no bonus tiles', () => {
    const comp: MahjongHandComposition = {
      melds: [
        { kind: 'chow', tiles: buildChowTiles('m1')! },
        { kind: 'chow', tiles: buildChowTiles('m4')! },
        { kind: 'chow', tiles: buildChowTiles('p2')! },
        { kind: 'chow', tiles: buildChowTiles('s5')! },
      ],
      pair: 's8',
      flowers: [],
      seasons: [],
      animals: [],
    };
    const res = detectSelectionFromComposition(comp, {
      variant: 'singapore',
      winnerSeatWind: 'south',
      tableWind: 'east',
      selfDraw: false,
    });
    expect(res.selection.primaryHandId).toBe('pingHu');
    expect(res.selection.allChow).toBe(false);
    const ev = evaluateMahjongHand(
      res.selection,
      getDefaultMahjongConfig('singapore'),
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(ev.valid).toBe(true);
    expect(ev.calculatedScore).toBe(4);
  });

  it('detects additive All Chow (not Ping Hu) in SG when 4 chows include flowers, and in HK', () => {
    const sgComp: MahjongHandComposition = {
      melds: [
        { kind: 'chow', tiles: buildChowTiles('m1')! },
        { kind: 'chow', tiles: buildChowTiles('m4')! },
        { kind: 'chow', tiles: buildChowTiles('p2')! },
        { kind: 'chow', tiles: buildChowTiles('s5')! },
      ],
      pair: 's8',
      flowers: [2], // South matched flower
      seasons: [],
      animals: [],
    };
    const sgRes = detectSelectionFromComposition(sgComp, {
      variant: 'singapore',
      winnerSeatWind: 'south',
      tableWind: 'east',
      selfDraw: false,
    });
    expect(sgRes.selection.primaryHandId).toBe('chicken');
    expect(sgRes.selection.allChow).toBe(true);
    expect(sgRes.selection.seatFlower).toBe(true);
    const sgEv = evaluateMahjongHand(
      sgRes.selection,
      getDefaultMahjongConfig('singapore'),
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(sgEv.valid).toBe(true);
    expect(sgEv.calculatedScore).toBe(2);
    expect(sgEv.primaryHandName).toBe('All Chow');

    const hkRes = detectSelectionFromComposition(sgComp, {
      variant: 'hongkong',
      winnerSeatWind: 'south',
      tableWind: 'east',
      selfDraw: true,
    });
    expect(hkRes.selection.primaryHandId).toBe('chicken');
    expect(hkRes.selection.allChow).toBe(true);
  });

  it('detects Big Three Dragons limit hand and clears suit bonus in HK Mahjong', () => {
    const comp: MahjongHandComposition = {
      melds: [
        { kind: 'pong', tiles: ['d1', 'd1', 'd1'] },
        { kind: 'pong', tiles: ['d2', 'd2', 'd2'] },
        { kind: 'pong', tiles: ['d3', 'd3', 'd3'] },
        { kind: 'pong', tiles: ['m5', 'm5', 'm5'] },
      ],
      pair: 'm2',
      flowers: [],
      seasons: [],
    };
    const res = detectSelectionFromComposition(comp, {
      variant: 'hongkong',
      winnerSeatWind: 'east',
      tableWind: 'east',
      selfDraw: false,
    });
    expect(res.selection.primaryHandId).toBe('bigDragons');
    expect(res.selection.suitId).toBe('none');
  });

  it('detects MCR Knitted Straight from 9 freeTiles + 1 meld + 1 pair with All Types & Dragon Pung', () => {
    const comp: MahjongHandComposition = {
      melds: [{ kind: 'pong', tiles: ['d1', 'd1', 'd1'] }],
      pair: 'w1',
      freeTiles: buildKnittedStraightTiles(['m', 'p', 's']),
      flowers: [1, 3],
      seasons: [2],
    };
    const res = detectSelectionFromComposition(comp, {
      variant: 'mcr',
      winnerSeatWind: 'east',
      tableWind: 'south',
      selfDraw: false,
      concealedHand: false,
    });
    expect(res.problems).toHaveLength(0);
    expect(res.selection.primaryHandId).toBe('knittedStraight');
    expect(res.selection.suitId).toBe('none');
    expect(res.selection.dragonPongs).toBe(1);
    expect(res.selection.mcrExtraFans).toContain('allTypes');
    expect(res.selection.flowersCount).toBe(3);

    const ev = evaluateMahjongHand(
      res.selection,
      getDefaultMahjongConfig('mcr'),
      { winMethod: 'discard', winnerSeatWind: 'east', tableWind: 'south' }
    );
    expect(ev.valid).toBe(true);
    // Knitted Straight (12) + Dragon Pung (2) + All Types (6) + 3 Flowers (3) = 23 Pts
    expect(ev.effectiveScore).toBe(23);
  });

  it('detects MCR Knitted Straight entered entirely as 14 freeTiles across any suit permutation', () => {
    const comp: MahjongHandComposition = {
      melds: [],
      pair: null,
      freeTiles: [
        ...buildKnittedStraightTiles(['p', 's', 'm']), // 147p, 258s, 369m
        'm4', 'm5', 'm6', // chow
        'p3', 'p3', // numbered pair -> qualifies for All Chows (+2) too!
      ],
      flowers: [],
      seasons: [],
    };
    const res = detectSelectionFromComposition(comp, {
      variant: 'mcr',
      winnerSeatWind: 'west',
      tableWind: 'east',
      selfDraw: true,
      concealedHand: true,
    });
    expect(res.problems).toHaveLength(0);
    expect(res.selection.primaryHandId).toBe('knittedStraight');
    expect(res.selection.allChow).toBe(true);
    expect(res.selection.mcrExtraFans).not.toContain('allChowsBonus');

    const ev = evaluateMahjongHand(
      res.selection,
      getDefaultMahjongConfig('mcr'),
      { winMethod: 'self_draw', winnerSeatWind: 'west', tableWind: 'east' }
    );
    expect(ev.valid).toBe(true);
    // Knitted Straight (12) + Fully Concealed (4) + All Chows (2) = 18 Pts
    expect(ev.effectiveScore).toBe(18);
  });

  it('detects MCR Lesser Honors & Knitted Tiles (12 Pts) and Greater Honors & Knitted Tiles (24 Pts)', () => {
    // Greater: all 7 distinct honors + 7 knitted suit tiles
    const greaterComp: MahjongHandComposition = {
      melds: [],
      pair: null,
      freeTiles: [
        'w1', 'w2', 'w3', 'w4', 'd1', 'd2', 'd3',
        'm1', 'm4', 'm7', 'p2', 'p5', 's3', 's9',
      ],
      flowers: [],
      seasons: [],
    };
    const greaterRes = detectSelectionFromComposition(greaterComp, {
      variant: 'mcr',
      winnerSeatWind: 'east',
      tableWind: 'east',
      selfDraw: false,
    });
    expect(greaterRes.selection.primaryHandId).toBe('greaterHonorsKnitted');
    const greaterEv = evaluateMahjongHand(
      greaterRes.selection,
      getDefaultMahjongConfig('mcr'),
      { winMethod: 'discard', winnerSeatWind: 'east', tableWind: 'east' }
    );
    expect(greaterEv.valid).toBe(true);
    expect(greaterEv.effectiveScore).toBe(24);

    // Lesser: 5 distinct honors + 9 knitted suit tiles
    const lesserComp: MahjongHandComposition = {
      melds: [],
      pair: null,
      freeTiles: [
        'w1', 'w2', 'w3', 'd1', 'd2',
        ...buildKnittedStraightTiles(['s', 'm', 'p']),
      ],
      flowers: [],
      seasons: [],
    };
    const lesserRes = detectSelectionFromComposition(lesserComp, {
      variant: 'mcr',
      winnerSeatWind: 'south',
      tableWind: 'east',
      selfDraw: true,
    });
    expect(lesserRes.selection.primaryHandId).toBe('lesserHonorsKnitted');
    const lesserEv = evaluateMahjongHand(
      lesserRes.selection,
      getDefaultMahjongConfig('mcr'),
      { winMethod: 'self_draw', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(lesserEv.valid).toBe(true);
    // Lesser Honors & Knitted (12) + Self-Draw (1) = 13 Pts
    expect(lesserEv.effectiveScore).toBe(13);

    // Negative: conflicting suit residue (m1 and m2 together) should NOT detect Lesser Honors & Knitted
    const invalidComp: MahjongHandComposition = {
      melds: [],
      pair: null,
      freeTiles: [
        'w1', 'w2', 'w3', 'w4', 'd1', 'd2', 'd3',
        'm1', 'm2', 'm7', 'p2', 'p5', 's3', 's9',
      ],
      flowers: [],
      seasons: [],
    };
    const invalidRes = detectSelectionFromComposition(invalidComp, {
      variant: 'mcr',
      winnerSeatWind: 'east',
      tableWind: 'east',
      selfDraw: false,
    });
    expect(invalidRes.selection.primaryHandId).toBe('standardMcr');
  });
});
