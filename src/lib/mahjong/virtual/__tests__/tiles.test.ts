import { describe, expect, it } from 'vitest';
import {
  createVirtualDeck,
  getDeadWallReserveCount,
  isBonusTileCode,
  isFlowerTileCode,
  isSeasonTileCode,
  shuffleVirtualTiles,
  sortVirtualTiles,
  splitBonusTiles,
} from '../tiles';

describe('virtual mahjong tiles (144-tile deck)', () => {
  it('creates an exact 144-tile deck with 136 base tiles + 4 flowers + 4 seasons and no animals', () => {
    const deck = createVirtualDeck();
    expect(deck).toHaveLength(144);

    const uids = new Set(deck.map((t) => t.uid));
    expect(uids.size).toBe(144);

    const flowers = deck.filter((t) => isFlowerTileCode(t.code));
    const seasons = deck.filter((t) => isSeasonTileCode(t.code));
    const standard = deck.filter((t) => !isBonusTileCode(t.code));

    expect(flowers).toHaveLength(4);
    expect(seasons).toHaveLength(4);
    expect(standard).toHaveLength(136);
  });

  it('shuffles without losing or duplicating tiles', () => {
    const deck = createVirtualDeck();
    let seed = 123456;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };
    const shuffled = shuffleVirtualTiles(deck, rng);
    expect(shuffled).toHaveLength(144);
    expect(new Set(shuffled.map((t) => t.uid)).size).toBe(144);
    expect(shuffled.map((t) => t.uid)).not.toEqual(deck.map((t) => t.uid));
  });

  it('sorts tiles in standard Wan -> Dot -> Bam -> Wind -> Dragon -> Bonus order', () => {
    const unsorted = [
      { uid: 1, code: 'd1' as const },
      { uid: 2, code: 's3' as const },
      { uid: 3, code: 'm1' as const },
      { uid: 4, code: 'p9' as const },
      { uid: 5, code: 'w1' as const },
    ];
    const sorted = sortVirtualTiles(unsorted);
    expect(sorted.map((t) => t.code)).toEqual(['m1', 'p9', 's3', 'w1', 'd1']);
  });

  it('splits bonus tiles into sorted flower and season numbers', () => {
    const { flowers, seasons } = splitBonusTiles([
      { uid: 1, code: 'f4' },
      { uid: 2, code: 'q2' },
      { uid: 3, code: 'f1' },
      { uid: 4, code: 'q4' },
    ]);
    expect(flowers).toEqual([1, 4]);
    expect(seasons).toEqual([2, 4]);
  });

  it('returns variant-specific dead wall reserves', () => {
    expect(getDeadWallReserveCount('singapore')).toBe(15);
    expect(getDeadWallReserveCount('hongkong')).toBe(14);
    expect(getDeadWallReserveCount('mcr')).toBe(0);
  });
});
