import { describe, expect, it } from 'vitest';
import {
  getDefaultMahjongConfig,
  getMahjongCatalog,
} from '../catalog';
import {
  MAHJONG_VARIANT_GUIDES,
  getMahjongHandGuideEntries,
  getMahjongHandGuideSections,
} from '../handGuide';
import { evaluateVirtualWinningHand } from '../virtual/handEvaluator';
import {
  ALL_BONUS_TILE_CODES,
  STANDARD_TILE_CODES,
  isBonusTileCode,
} from '../virtual/tiles';
import type {
  MahjongVariant,
  VirtualMeld,
  VirtualTile,
  VirtualTileCode,
} from '../../../types';

const VARIANTS: readonly MahjongVariant[] = ['singapore', 'hongkong', 'mcr'];
const VALID_TILE_CODES = new Set<string>([
  ...STANDARD_TILE_CODES,
  ...ALL_BONUS_TILE_CODES,
]);
const SKIPPED_LEGACY_IDS = new Set(['allChowsBonus']);

function toVirtualTiles(codes: readonly VirtualTileCode[]): VirtualTile[] {
  return codes.map((code, uid) => ({ uid, code }));
}

function getExpectedCompleteTileCount(id: string): number | null {
  if (id === 'allKongs') return 18;
  if (id === 'threeKongs') return 17;
  if (id === 'twoConcealedKongs' || id === 'twoMeldedKongs') return 16;
  if (id === 'sevenFlowers') return 7;
  if (id === 'eightFlowers') return 8;
  return 14;
}

describe('mahjong hand guide data integrity', () => {
  it.each(VARIANTS)(
    'covers 100% of %s catalog patterns with matching metadata',
    (variant) => {
      const catalog = getMahjongCatalog(variant).filter(
        (p) => !SKIPPED_LEGACY_IDS.has(p.id)
      );
      const entries = getMahjongHandGuideEntries(variant);

      expect(entries.length).toBe(catalog.length);
      const seenIds = new Set<string>();
      for (const entry of entries) {
        expect(seenIds.has(entry.id)).toBe(false);
        seenIds.add(entry.id);
      }

      for (const pattern of catalog) {
        const entry = entries.find((e) => e.id === pattern.id);
        expect(entry, `Missing guide entry for ${variant}:${pattern.id}`).toBeDefined();
        expect(entry?.name).toBe(pattern.name);
        expect(entry?.zh).toBe(pattern.zh);
        expect(entry?.value).toBe(pattern.value);
        expect(entry?.explanation.trim().length).toBeGreaterThan(10);
      }
    }
  );

  it.each(VARIANTS)(
    'uses valid tile codes and legal copy counts in every %s example',
    (variant) => {
      const entries = getMahjongHandGuideEntries(variant);

      for (const entry of entries) {
        if (!entry.tileGroups || entry.tileGroups.length === 0) continue;

        const flat = entry.tileGroups.flat();
        const counts = new Map<string, number>();

        for (const code of flat) {
          expect(
            VALID_TILE_CODES.has(code),
            `Invalid tile code "${code}" in ${variant}:${entry.id}`
          ).toBe(true);
          counts.set(code, (counts.get(code) ?? 0) + 1);
        }

        for (const [code, cnt] of counts.entries()) {
          const maxAllowed = isBonusTileCode(code as VirtualTileCode) ? 1 : 4;
          expect(
            cnt,
            `Too many copies of "${code}" (${cnt}) in ${variant}:${entry.id}`
          ).toBeLessThanOrEqual(maxAllowed);
        }

        // Complete hand sections must have legal total tile counts
        if (
          entry.section === 'base' ||
          entry.section === 'suit' ||
          entry.section === 'limit'
        ) {
          const expected = getExpectedCompleteTileCount(entry.id);
          if (expected !== null) {
            expect(
              flat.length,
              `Unexpected tile count for ${variant}:${entry.id}`
            ).toBe(expected);
          }
        }
      }
    }
  );

  it.each(VARIANTS)(
    'partitions all %s entries into sections cleanly with valid overview example',
    (variant) => {
      const overview = MAHJONG_VARIANT_GUIDES[variant];
      expect(overview.quickTips.length).toBeGreaterThanOrEqual(3);
      const basicTiles = overview.basicHandExample.groups.flatMap((g) => g.tiles);
      expect(basicTiles).toHaveLength(14);
      for (const code of basicTiles) {
        expect(VALID_TILE_CODES.has(code)).toBe(true);
      }

      const entries = getMahjongHandGuideEntries(variant);
      const sections = getMahjongHandGuideSections(variant);
      const flattened = sections.flatMap((s) => s.entries);
      expect(flattened.length).toBe(entries.length);

      if (variant === 'mcr') {
        const bonus = sections.find((s) => s.id === 'bonus');
        expect(bonus).toBeDefined();
        for (let i = 1; i < bonus!.entries.length; i++) {
          expect(bonus!.entries[i - 1].value).toBeGreaterThanOrEqual(
            bonus!.entries[i].value
          );
        }
      }
    }
  );
});

describe('mahjong hand guide visual example evaluation sanity checks', () => {
  const sgCases: readonly { id: string; expectedPrimaryId: string; winMethod?: 'discard' | 'self_draw' }[] = [
    { id: 'pingHu', expectedPrimaryId: 'pingHu' },
    { id: 'allPong', expectedPrimaryId: 'allPong' },
    { id: 'sevenPairs', expectedPrimaryId: 'sevenPairs' },
    { id: 'fullColour', expectedPrimaryId: 'chicken' },
    { id: 'thirteen', expectedPrimaryId: 'thirteen' },
    { id: 'pureGreen', expectedPrimaryId: 'pureGreen' },
    { id: 'bigDragons', expectedPrimaryId: 'bigDragons' },
    { id: 'bigWinds', expectedPrimaryId: 'bigWinds' },
    { id: 'nineGates', expectedPrimaryId: 'nineGates' },
  ];

  it.each(sgCases)(
    'Singapore example for "$id" evaluates as a legal winning hand',
    ({ id, expectedPrimaryId, winMethod = 'discard' }) => {
      const entry = getMahjongHandGuideEntries('singapore').find((e) => e.id === id);
      expect(entry?.tileGroups).toBeDefined();
      const tiles = toVirtualTiles(entry!.tileGroups!.flat());

      const res = evaluateVirtualWinningHand({
        concealedTiles: tiles,
        exposedMelds: [],
        bonuses: [],
        context: {
          config: getDefaultMahjongConfig('singapore'),
          winnerSeatWind: 'east',
          tableWind: 'east',
          winMethod,
        },
      });

      expect(res.isStructurallyComplete).toBe(true);
      expect(res.canWin, `SG ${id} failed: ${res.blockedReason}`).toBe(true);
      expect(res.selection?.primaryHandId).toBe(expectedPrimaryId);
    }
  );

  const hkCases: readonly { id: string; expectedPrimaryId: string }[] = [
    { id: 'allPong', expectedPrimaryId: 'allPong' },
    { id: 'smallDragons', expectedPrimaryId: 'smallDragons' },
    { id: 'bigWinds', expectedPrimaryId: 'bigWinds' },
    { id: 'fullColour', expectedPrimaryId: 'chicken' },
  ];

  it.each(hkCases)(
    'Hong Kong example for "$id" evaluates as a legal winning hand',
    ({ id, expectedPrimaryId }) => {
      const entry = getMahjongHandGuideEntries('hongkong').find((e) => e.id === id);
      expect(entry?.tileGroups).toBeDefined();
      const tiles = toVirtualTiles(entry!.tileGroups!.flat());

      const res = evaluateVirtualWinningHand({
        concealedTiles: tiles,
        exposedMelds: [],
        bonuses: [],
        context: {
          config: getDefaultMahjongConfig('hongkong'),
          winnerSeatWind: 'east',
          tableWind: 'east',
          winMethod: 'discard',
        },
      });

      expect(res.isStructurallyComplete).toBe(true);
      expect(res.canWin, `HK ${id} failed: ${res.blockedReason}`).toBe(true);
      expect(res.selection?.primaryHandId).toBe(expectedPrimaryId);
    }
  );

  const mcrCases: readonly {
    id: string;
    expectedPrimaryId: string;
    exposedFirstMeld?: boolean;
  }[] = [
    { id: 'chicken', expectedPrimaryId: 'chicken', exposedFirstMeld: true },
    { id: 'knittedStraight', expectedPrimaryId: 'knittedStraight' },
    { id: 'lesserHonorsKnitted', expectedPrimaryId: 'lesserHonorsKnitted' },
    { id: 'greaterHonorsKnitted', expectedPrimaryId: 'greaterHonorsKnitted' },
    { id: 'pureTerminalChows', expectedPrimaryId: 'pureTerminalChows' },
    { id: 'sevenShiftedPairs', expectedPrimaryId: 'sevenShiftedPairs' },
    { id: 'allEvenPungs', expectedPrimaryId: 'allEvenPungs', exposedFirstMeld: true },
    { id: 'lowerTiles', expectedPrimaryId: 'lowerTiles' },
    { id: 'middleTiles', expectedPrimaryId: 'middleTiles' },
    { id: 'upperTiles', expectedPrimaryId: 'upperTiles' },
  ];

  it.each(mcrCases)(
    'MCR example for "$id" evaluates as a legal winning hand',
    ({ id, expectedPrimaryId, exposedFirstMeld = false }) => {
      const entry = getMahjongHandGuideEntries('mcr').find((e) => e.id === id);
      expect(entry?.tileGroups).toBeDefined();

      let concealedCodes: VirtualTileCode[];
      let exposedMelds: VirtualMeld[] = [];

      if (exposedFirstMeld) {
        const [first, ...rest] = entry!.tileGroups!;
        exposedMelds = [
          {
            kind: first[0] === first[1] ? 'pong' : 'chow',
            tiles: toVirtualTiles(first),
            concealed: false,
          },
        ];
        concealedCodes = rest.flat();
      } else {
        concealedCodes = entry!.tileGroups!.flat();
      }

      const res = evaluateVirtualWinningHand({
        concealedTiles: toVirtualTiles(concealedCodes),
        exposedMelds,
        bonuses: [],
        context: {
          config: getDefaultMahjongConfig('mcr'),
          winnerSeatWind: 'east',
          tableWind: 'east',
          winMethod: 'discard',
        },
      });

      expect(res.isStructurallyComplete).toBe(true);
      expect(res.canWin, `MCR ${id} failed: ${res.blockedReason}`).toBe(true);
      expect(res.selection?.primaryHandId).toBe(expectedPrimaryId);
    }
  );
});
