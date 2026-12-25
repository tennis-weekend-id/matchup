import { describe, expect, it } from 'vitest';
import {
  createVirtualDeck,
  getBonusTileTooltip,
  getDeadWallReserveCount,
  isBonusTileCode,
  isFlowerTileCode,
  isSeasonTileCode,
  isSeatMatchedBonusTile,
  orderHandForDisplay,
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

  it('orders hand with newly drawn tile separated by default and merged when Sort is toggled', () => {
    const hand = [
      { uid: 10, code: 'p5' as const },
      { uid: 11, code: 'm2' as const },
      { uid: 12, code: 's8' as const },
      { uid: 13, code: 'm4' as const }, // newly drawn tile
    ];

    // Default: drawn tile (m4) stays at far right while rest are sorted
    const separated = orderHandForDisplay(hand, 13, false);
    expect(separated.map((t) => t.code)).toEqual(['m2', 'p5', 's8', 'm4']);

    // Sorted: drawn tile (m4) slots cleanly into its sorted position
    const merged = orderHandForDisplay(hand, 13, true);
    expect(merged.map((t) => t.code)).toEqual(['m2', 'm4', 'p5', 's8']);

    // No drawn tile -> always sorted
    const noDraw = orderHandForDisplay(hand, null, false);
    expect(noDraw.map((t) => t.code)).toEqual(['m2', 'm4', 'p5', 's8']);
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

  it('detects seat-matched flowers and seasons for SG/HK and disables seat matching in MCR', () => {
    // East (#1), South (#2), West (#3), North (#4)
    expect(isSeatMatchedBonusTile('f1', 'east', 'singapore')).toBe(true);
    expect(isSeatMatchedBonusTile('q1', 'east', 'singapore')).toBe(true);
    expect(isSeatMatchedBonusTile('f2', 'south', 'hongkong')).toBe(true);
    expect(isSeatMatchedBonusTile('q2', 'south', 'hongkong')).toBe(true);
    expect(isSeatMatchedBonusTile('f3', 'west', 'singapore')).toBe(true);
    expect(isSeatMatchedBonusTile('q3', 'west', 'hongkong')).toBe(true);
    expect(isSeatMatchedBonusTile('f4', 'north', 'singapore')).toBe(true);
    expect(isSeatMatchedBonusTile('q4', 'north', 'hongkong')).toBe(true);

    // Off-seat bonus tiles
    expect(isSeatMatchedBonusTile('f2', 'east', 'singapore')).toBe(false);
    expect(isSeatMatchedBonusTile('q4', 'south', 'hongkong')).toBe(false);

    // Non-bonus tiles never match
    expect(isSeatMatchedBonusTile('m1', 'east', 'singapore')).toBe(false);
    expect(isSeatMatchedBonusTile('w1', 'east', 'hongkong')).toBe(false);

    // MCR scores all flowers equally (+1 Pt each), so seat-only matching is disabled
    expect(isSeatMatchedBonusTile('f1', 'east', 'mcr')).toBe(false);
    expect(isSeatMatchedBonusTile('q2', 'south', 'mcr')).toBe(false);
  });

  it('formats clear bonus tile tooltips for matched, off-seat, and MCR tiles', () => {
    expect(getBonusTileTooltip('f1', 'east', 'singapore', 'Tai')).toBe(
      '梅 Plum (#1) — Matched East Seat Flower (+1 Tai)'
    );
    expect(getBonusTileTooltip('q3', 'west', 'hongkong', 'Fan')).toBe(
      '秋 Autumn (#3) — Matched West Seat Season (+1 Fan)'
    );
    expect(getBonusTileTooltip('f2', 'east', 'singapore', 'Tai')).toBe(
      '兰 Orchid (#2) — Off-seat flower (East = #1)'
    );
    expect(getBonusTileTooltip('f1', 'east', 'mcr', 'Pts')).toBe(
      '梅 Plum (#1) — Bonus Flower (+1 Pts)'
    );
  });
});
