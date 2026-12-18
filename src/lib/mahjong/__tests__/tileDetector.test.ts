import { describe, expect, it } from 'vitest';
import {
  buildChowTiles,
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
    const ev = evaluateMahjongHand(
      res.selection,
      getDefaultMahjongConfig('singapore'),
      { winMethod: 'discard', winnerSeatWind: 'south', tableWind: 'east' }
    );
    expect(ev.valid).toBe(true);
    expect(ev.calculatedScore).toBe(4);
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
});
