import { createEmptyWinSelection, getPatternById, WIND_BY_ID } from './catalog';
import type {
  MahjongHandComposition,
  MahjongTileCode,
  MahjongVariant,
  MahjongWinSelection,
  MahjongWind,
} from '../../types';

export interface TileMeta {
  code: MahjongTileCode;
  suit: 'm' | 'p' | 's' | 'w' | 'd';
  rank: number; // 1..9 for suits, 1..4 for winds, 1..3 for dragons
  label: string;
  zh: string;
  isTerminal: boolean;
  isHonour: boolean;
}

const WIND_ZH = ['', '東', '南', '西', '北'] as const;
const WIND_LABEL = ['', 'East', 'South', 'West', 'North'] as const;
const DRAGON_ZH = ['', '中', '發', '白'] as const;
const DRAGON_LABEL = ['', 'Red', 'Green', 'White'] as const;

export const ALL_TILES: readonly TileMeta[] = [
  ...([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((n) => ({
    code: `m${n}` as MahjongTileCode,
    suit: 'm' as const,
    rank: n,
    label: `${n} Wan`,
    zh: `${n}万`,
    isTerminal: n === 1 || n === 9,
    isHonour: false,
  })),
  ...([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((n) => ({
    code: `p${n}` as MahjongTileCode,
    suit: 'p' as const,
    rank: n,
    label: `${n} Dot`,
    zh: `${n}筒`,
    isTerminal: n === 1 || n === 9,
    isHonour: false,
  })),
  ...([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((n) => ({
    code: `s${n}` as MahjongTileCode,
    suit: 's' as const,
    rank: n,
    label: `${n} Bam`,
    zh: `${n}索`,
    isTerminal: n === 1 || n === 9,
    isHonour: false,
  })),
  ...([1, 2, 3, 4] as const).map((n) => ({
    code: `w${n}` as MahjongTileCode,
    suit: 'w' as const,
    rank: n,
    label: WIND_LABEL[n],
    zh: WIND_ZH[n],
    isTerminal: false,
    isHonour: true,
  })),
  ...([1, 2, 3] as const).map((n) => ({
    code: `d${n}` as MahjongTileCode,
    suit: 'd' as const,
    rank: n,
    label: DRAGON_LABEL[n],
    zh: DRAGON_ZH[n],
    isTerminal: false,
    isHonour: true,
  })),
];

export const TILE_META_BY_CODE: Record<MahjongTileCode, TileMeta> =
  Object.fromEntries(ALL_TILES.map((t) => [t.code, t])) as Record<
    MahjongTileCode,
    TileMeta
  >;

export function formatTileLabel(code: MahjongTileCode): string {
  const meta = TILE_META_BY_CODE[code];
  return meta ? meta.zh : code;
}

export function buildChowTiles(startCode: MahjongTileCode): MahjongTileCode[] | null {
  const meta = TILE_META_BY_CODE[startCode];
  if (!meta || meta.isHonour || meta.rank > 7) return null;
  return [
    `${meta.suit}${meta.rank}` as MahjongTileCode,
    `${meta.suit}${meta.rank + 1}` as MahjongTileCode,
    `${meta.suit}${meta.rank + 2}` as MahjongTileCode,
  ];
}

const THIRTEEN_REQUIRED: readonly MahjongTileCode[] = [
  'm1', 'm9', 'p1', 'p9', 's1', 's9',
  'w1', 'w2', 'w3', 'w4',
  'd1', 'd2', 'd3',
];

const PURE_GREEN_SET = new Set<MahjongTileCode>([
  's2', 's3', 's4', 's6', 's8', 'd2',
]);

export interface CompositionDetectionResult {
  selection: MahjongWinSelection;
  notes: string[];
  problems: string[];
}

function getAllCompositionTiles(comp: MahjongHandComposition): MahjongTileCode[] {
  const tiles: MahjongTileCode[] = [];
  for (const m of comp.melds) {
    tiles.push(...m.tiles);
  }
  if (comp.pair) {
    tiles.push(comp.pair, comp.pair);
  }
  if (comp.freeTiles && comp.freeTiles.length > 0) {
    tiles.push(...comp.freeTiles);
  }
  return tiles;
}

export function validateComposition(comp: MahjongHandComposition): string[] {
  const problems: string[] = [];
  const counts = new Map<MahjongTileCode, number>();
  for (const t of getAllCompositionTiles(comp)) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  for (const [code, c] of counts.entries()) {
    if (c > 4) {
      problems.push(`Tile ${formatTileLabel(code)} appears ${c} times (max 4).`);
    }
  }
  return problems;
}

export function hasCompositionData(comp?: MahjongHandComposition | null): boolean {
  if (!comp) return false;
  return (
    comp.melds.length > 0 ||
    Boolean(comp.pair) ||
    (comp.freeTiles?.length ?? 0) > 0 ||
    comp.flowers.length > 0 ||
    comp.seasons.length > 0 ||
    (comp.animals?.length ?? 0) > 0
  );
}

/**
 * Inspects an optional tile/flower composition and infers the best-matching
 * MahjongWinSelection for the active variant (Singapore or Hong Kong).
 */
export function detectSelectionFromComposition(
  comp: MahjongHandComposition,
  context: {
    variant: MahjongVariant;
    winnerSeatWind: MahjongWind;
    tableWind: MahjongWind;
    selfDraw: boolean;
    concealedHand?: boolean;
  }
): CompositionDetectionResult {
  const { variant, winnerSeatWind, tableWind, selfDraw } = context;
  const sel = createEmptyWinSelection(variant);
  sel.primaryHandId = 'chicken';
  sel.concealedHand = Boolean(context.concealedHand);

  const notes: string[] = [];
  const problems = validateComposition(comp);

  const allTiles = getAllCompositionTiles(comp);
  const seatMeta = WIND_BY_ID[winnerSeatWind];
  const tableMeta = WIND_BY_ID[tableWind];
  const seatWindCode = `w${seatMeta.index + 1}` as MahjongTileCode;
  const tableWindCode = `w${tableMeta.index + 1}` as MahjongTileCode;

  // Flowers, seasons, animals
  const flowers = Array.from(new Set(comp.flowers)).filter((n) => n >= 1 && n <= 4);
  const seasons = Array.from(new Set(comp.seasons)).filter((n) => n >= 1 && n <= 4);
  const animals = variant === 'singapore' ? Array.from(new Set(comp.animals ?? [])) : [];

  const totalFlowerSeason = flowers.length + seasons.length;
  const hasAnyBonusTile = totalFlowerSeason > 0 || animals.length > 0;

  if (flowers.includes(seatMeta.flowerNum)) sel.seatFlower = true;
  if (seasons.includes(seatMeta.flowerNum)) sel.seatSeason = true;
  sel.flowerSets = (flowers.length === 4 ? 1 : 0) + (seasons.length === 4 ? 1 : 0);
  if (variant === 'hongkong' && totalFlowerSeason === 0) {
    sel.noFlowers = true;
  }

  if (variant === 'singapore') {
    const hasCatMouse = animals.includes('cat') && animals.includes('mouse');
    const hasRoosterCentipede =
      animals.includes('rooster') && animals.includes('centipede');
    sel.animalPairs = (hasCatMouse ? 1 : 0) + (hasRoosterCentipede ? 1 : 0);
    // Unpaired individual animals count as single animal bonus tiles
    const pairedCount = sel.animalPairs * 2;
    sel.animals = Math.max(0, animals.length - pairedCount);
  }

  // Check flower limit hands first
  const limitCandidates: string[] = [];
  if (totalFlowerSeason === 8) {
    limitCandidates.push('eightFlowers');
  } else if (totalFlowerSeason === 7 && selfDraw) {
    limitCandidates.push('sevenFlowers');
  }

  // Tile analysis (when tiles are provided)
  if (allTiles.length > 0) {
    const counts = new Map<MahjongTileCode, number>();
    const numberedSuits = new Set<'m' | 'p' | 's'>();
    let hasHonours = false;
    let allHonours = true;
    let allTerminals = true;
    let allTerminalsOrHonours = true;
    let allPureGreen = true;

    for (const code of allTiles) {
      counts.set(code, (counts.get(code) ?? 0) + 1);
      const m = TILE_META_BY_CODE[code];
      if (!m) continue;
      if (m.isHonour) {
        hasHonours = true;
        allTerminals = false;
      } else {
        numberedSuits.add(m.suit as 'm' | 'p' | 's');
        allHonours = false;
        if (!m.isTerminal) {
          allTerminals = false;
          allTerminalsOrHonours = false;
        }
      }
      if (!PURE_GREEN_SET.has(code)) {
        allPureGreen = false;
      }
    }

    // Check Thirteen Wonders (14 tiles containing all 13 + 1 duplicate)
    if (
      allTiles.length === 14 &&
      THIRTEEN_REQUIRED.every((c) => (counts.get(c) ?? 0) >= 1) &&
      counts.size === 13
    ) {
      limitCandidates.push('thirteen');
    }

    // Check Nine Gates (14 tiles, concealed, 1 suit, no honours, 1112345678999+x)
    if (
      allTiles.length === 14 &&
      !hasHonours &&
      numberedSuits.size === 1 &&
      sel.concealedHand
    ) {
      const suit = Array.from(numberedSuits)[0];
      const baseReq = [3, 1, 1, 1, 1, 1, 1, 1, 3];
      const matchesNineGates = baseReq.every(
        (req, i) => (counts.get(`${suit}${i + 1}` as MahjongTileCode) ?? 0) >= req
      );
      if (matchesNineGates) {
        limitCandidates.push('nineGates');
      }
    }

    // Check Seven Pairs (14 tiles in 7 pairs, no melds)
    const isSevenPairs =
      comp.melds.length === 0 &&
      allTiles.length === 14 &&
      Array.from(counts.values()).every((c) => c === 2 || c === 4);

    // Meld-based analysis (standard 4 melds + pair)
    const melds = comp.melds;
    const pongOrKongMelds = melds.filter((m) => m.kind === 'pong' || m.kind === 'kong');
    const chowMelds = melds.filter((m) => m.kind === 'chow');
    const kongMelds = melds.filter((m) => m.kind === 'kong');

    const dragonPongCodes = pongOrKongMelds
      .map((m) => m.tiles[0])
      .filter((c) => c?.startsWith('d'));
    const windPongCodes = pongOrKongMelds
      .map((m) => m.tiles[0])
      .filter((c) => c?.startsWith('w'));

    const pairIsDragon = Boolean(comp.pair?.startsWith('d'));
    const pairIsWind = Boolean(comp.pair?.startsWith('w'));

    sel.dragonPongs = Math.min(3, dragonPongCodes.length);
    sel.seatWindPong = windPongCodes.includes(seatWindCode);
    sel.roundWindPong = windPongCodes.includes(tableWindCode);
    sel.kongsInHand = Math.min(4, kongMelds.length);

    if (dragonPongCodes.length === 3) limitCandidates.push('bigDragons');
    if (windPongCodes.length === 4) limitCandidates.push('bigWinds');
    if (allHonours) limitCandidates.push('allHonours');
    if (allTerminals) limitCandidates.push('allTerminals');
    if (kongMelds.length === 4 && comp.pair) limitCandidates.push('allKongs');
    if (variant === 'singapore' && allPureGreen && allTiles.length >= 14) {
      limitCandidates.push('pureGreen');
    }
    if (
      pongOrKongMelds.length === 4 &&
      comp.pair &&
      sel.concealedHand &&
      selfDraw
    ) {
      limitCandidates.push('fourConcealed');
    }

    // Small Three Dragons / Small Four Winds
    const hasSmallDragons = dragonPongCodes.length === 2 && pairIsDragon;
    const hasSmallWinds = windPongCodes.length === 3 && pairIsWind;
    if (variant === 'singapore') {
      sel.smallDragons = hasSmallDragons;
      sel.smallWinds = hasSmallWinds;
    }

    // Pure Straight (1-2-3, 4-5-6, 7-8-9 in same suit)
    if (variant === 'singapore') {
      for (const suit of ['m', 'p', 's'] as const) {
        const has123 = chowMelds.some((m) => m.tiles[0] === `${suit}1`);
        const has456 = chowMelds.some((m) => m.tiles[0] === `${suit}4`);
        const has789 = chowMelds.some((m) => m.tiles[0] === `${suit}7`);
        if (has123 && has456 && has789) {
          sel.pureStraight = true;
          break;
        }
      }
    }

    // Choose best limit or base hand by configured Tai/Fan value
    const validLimits = limitCandidates
      .map((id) => getPatternById(variant, id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.category === 'limit'));

    if (validLimits.length > 0) {
      validLimits.sort((a, b) => b.value - a.value);
      sel.primaryHandId = validLimits[0].id;
      sel.suitId = 'none';
      if (validLimits.length > 1) {
        notes.push(
          `Also qualified for: ${validLimits
            .slice(1)
            .map((p) => p.name)
            .join(', ')}`
        );
      }
    } else {
      const baseCandidates: string[] = [];

      if (isSevenPairs) {
        baseCandidates.push('sevenPairs');
      }

      if (variant === 'hongkong') {
        if (hasSmallWinds) baseCandidates.push('smallWinds');
        if (hasSmallDragons) baseCandidates.push('smallDragons');
      }

      if (melds.length === 4 && comp.pair) {
        const pairIsScoringWind =
          comp.pair === seatWindCode || comp.pair === tableWindCode;

        if (chowMelds.length === 4) {
          if (
            variant === 'singapore' &&
            !hasAnyBonusTile &&
            !pairIsDragon &&
            !pairIsScoringWind
          ) {
            baseCandidates.push('pingHu');
          } else if (
            variant === 'hongkong' ||
            (!pairIsDragon && !pairIsScoringWind)
          ) {
            baseCandidates.push('allChow');
          }
        }

        if (pongOrKongMelds.length === 4) {
          baseCandidates.push('allPong');
        }

        if (allTerminalsOrHonours && hasHonours && !allHonours) {
          baseCandidates.push('halfTerminals');
        }

        if (variant === 'singapore') {
          const allGroupsHaveTerminalOrHonour =
            melds.every((m) =>
              m.tiles.some((c) => {
                const tm = TILE_META_BY_CODE[c];
                return tm?.isTerminal || tm?.isHonour;
              })
            ) &&
            Boolean(
              TILE_META_BY_CODE[comp.pair]?.isTerminal ||
                TILE_META_BY_CODE[comp.pair]?.isHonour
            );

          if (allGroupsHaveTerminalOrHonour) {
            baseCandidates.push(hasHonours ? 'mixedOrphans' : 'pureOrphans');
          }
        }
      }

      const validBases = baseCandidates
        .map((id) => getPatternById(variant, id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p && p.category === 'base'));

      if (validBases.length > 0) {
        const scoreOf = (p: (typeof validBases)[number]) =>
          selfDraw && p.selfDrawValue !== undefined ? p.selfDrawValue : p.value;
        validBases.sort((a, b) => scoreOf(b) - scoreOf(a));
        sel.primaryHandId = validBases[0].id;
        if (validBases.length > 1) {
          notes.push(
            `Also qualified for: ${validBases
              .slice(1)
              .map((p) => p.name)
              .join(', ')}`
          );
        }
      } else {
        sel.primaryHandId = 'chicken';
      }

      // Suit / Flush detection
      if (numberedSuits.size === 1) {
        sel.suitId = hasHonours ? 'halfColour' : 'fullColour';
      } else {
        sel.suitId = 'none';
      }
    }
  } else if (limitCandidates.length > 0) {
    // Flower-only limit hand (7 or 8 flowers)
    const validLimits = limitCandidates
      .map((id) => getPatternById(variant, id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.category === 'limit'));
    if (validLimits.length > 0) {
      validLimits.sort((a, b) => b.value - a.value);
      sel.primaryHandId = validLimits[0].id;
      sel.suitId = 'none';
    }
  }

  return { selection: sel, notes, problems };
}
