import {
  canCombineWithAllChow,
  createEmptyWinSelection,
  getPatternById,
  WIND_BY_ID,
} from './catalog';
import type {
  MahjongHandComposition,
  MahjongMeld,
  MahjongTileCode,
  MahjongVariant,
  MahjongWinSelection,
  MahjongWind,
} from '../../types';

export type NumberedSuit = 'm' | 'p' | 's';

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

const REVERSIBLE_SET = new Set<MahjongTileCode>([
  'p1', 'p2', 'p3', 'p4', 'p5', 'p8', 'p9',
  's2', 's4', 's5', 's6', 's8', 's9',
  'd3',
]);

const KNITTED_SUIT_PERMS: readonly [NumberedSuit, NumberedSuit, NumberedSuit][] = [
  ['m', 'p', 's'],
  ['m', 's', 'p'],
  ['p', 'm', 's'],
  ['p', 's', 'm'],
  ['s', 'm', 'p'],
  ['s', 'p', 'm'],
];

export function buildKnittedStraightTiles(
  suits: readonly [NumberedSuit, NumberedSuit, NumberedSuit] = ['m', 'p', 's']
): MahjongTileCode[] {
  const [s147, s258, s369] = suits;
  return [
    `${s147}1` as MahjongTileCode,
    `${s147}4` as MahjongTileCode,
    `${s147}7` as MahjongTileCode,
    `${s258}2` as MahjongTileCode,
    `${s258}5` as MahjongTileCode,
    `${s258}8` as MahjongTileCode,
    `${s369}3` as MahjongTileCode,
    `${s369}6` as MahjongTileCode,
    `${s369}9` as MahjongTileCode,
  ];
}

function detectHonorsAndKnitted(
  allTiles: readonly MahjongTileCode[],
  meldsCount: number,
  hasPair: boolean
): 'greaterHonorsKnitted' | 'lesserHonorsKnitted' | null {
  if (meldsCount !== 0 || hasPair || allTiles.length !== 14) return null;

  const unique = new Set(allTiles);
  if (unique.size !== 14) return null;

  let honorCount = 0;
  const numbered: MahjongTileCode[] = [];
  for (const code of allTiles) {
    const meta = TILE_META_BY_CODE[code];
    if (!meta) return null;
    if (meta.isHonour) {
      honorCount += 1;
    } else {
      numbered.push(code);
    }
  }

  if (honorCount < 5 || honorCount > 7) return null;

  const matchesKnitted = KNITTED_SUIT_PERMS.some((perm) => {
    const allowed = new Set(buildKnittedStraightTiles(perm));
    return numbered.every((code) => allowed.has(code));
  });

  if (!matchesKnitted) return null;
  return honorCount === 7 ? 'greaterHonorsKnitted' : 'lesserHonorsKnitted';
}

function decomposeFiveTilesIntoMeldAndPair(
  fiveTiles: readonly MahjongTileCode[]
): { extraMeld: MahjongMeld; pair: MahjongTileCode } | null {
  if (fiveTiles.length !== 5) return null;
  const counts = new Map<MahjongTileCode, number>();
  for (const t of fiveTiles) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }

  for (const [pairCandidate, cnt] of counts.entries()) {
    if (cnt < 2) continue;
    const rem: MahjongTileCode[] = [];
    let removedPair = 0;
    for (const t of fiveTiles) {
      if (t === pairCandidate && removedPair < 2) {
        removedPair += 1;
      } else {
        rem.push(t);
      }
    }
    if (rem.length !== 3) continue;

    // Triplet (pung)
    if (rem[0] === rem[1] && rem[1] === rem[2]) {
      return {
        extraMeld: { kind: 'pong', tiles: [rem[0], rem[1], rem[2]] },
        pair: pairCandidate,
      };
    }

    // Sequence (chow)
    const metas = rem.map((c) => TILE_META_BY_CODE[c]);
    if (
      metas.every((m) => m && !m.isHonour) &&
      metas[0].suit === metas[1].suit &&
      metas[1].suit === metas[2].suit
    ) {
      const sorted = [...metas].sort((a, b) => a.rank - b.rank);
      if (
        sorted[1].rank === sorted[0].rank + 1 &&
        sorted[2].rank === sorted[1].rank + 1
      ) {
        return {
          extraMeld: {
            kind: 'chow',
            tiles: [sorted[0].code, sorted[1].code, sorted[2].code],
          },
          pair: pairCandidate,
        };
      }
    }
  }

  return null;
}

function matchesExactNineKnitted(tiles: readonly MahjongTileCode[]): boolean {
  if (tiles.length !== 9) return false;
  const unique = new Set(tiles);
  if (unique.size !== 9) return false;
  return KNITTED_SUIT_PERMS.some((perm) =>
    buildKnittedStraightTiles(perm).every((req) => unique.has(req))
  );
}

function detectKnittedStraight(
  comp: MahjongHandComposition,
  allTiles: readonly MahjongTileCode[]
): { matched: true; extraMeld: MahjongMeld; pair: MahjongTileCode } | null {
  const free = comp.freeTiles ?? [];

  // Case 1: 1 meld + 1 pair + 9 freeTiles forming 147/258/369 across 3 suits
  if (comp.melds.length === 1 && comp.pair && free.length === 9) {
    if (matchesExactNineKnitted(free)) {
      return { matched: true, extraMeld: comp.melds[0], pair: comp.pair };
    }
  }

  // Case 2: 1 meld + 11 freeTiles (9 knitted + 2 identical pair tiles)
  if (comp.melds.length === 1 && !comp.pair && free.length === 11) {
    const freeCounts = new Map<MahjongTileCode, number>();
    for (const t of free) {
      freeCounts.set(t, (freeCounts.get(t) ?? 0) + 1);
    }
    for (const perm of KNITTED_SUIT_PERMS) {
      const knitted = buildKnittedStraightTiles(perm);
      if (!knitted.every((req) => (freeCounts.get(req) ?? 0) >= 1)) continue;
      const temp = new Map(freeCounts);
      for (const req of knitted) {
        temp.set(req, (temp.get(req) ?? 0) - 1);
      }
      const leftover: MahjongTileCode[] = [];
      for (const [code, cnt] of temp.entries()) {
        for (let i = 0; i < cnt; i++) leftover.push(code);
      }
      if (leftover.length === 2 && leftover[0] === leftover[1]) {
        return { matched: true, extraMeld: comp.melds[0], pair: leftover[0] };
      }
    }
  }

  // Case 3: All 14 tiles entered as single freeTiles (no pre-grouped melds/pair)
  if (comp.melds.length === 0 && !comp.pair && allTiles.length === 14) {
    const counts = new Map<MahjongTileCode, number>();
    for (const t of allTiles) {
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    for (const perm of KNITTED_SUIT_PERMS) {
      const knitted = buildKnittedStraightTiles(perm);
      if (!knitted.every((req) => (counts.get(req) ?? 0) >= 1)) continue;
      const temp = new Map(counts);
      for (const req of knitted) {
        temp.set(req, (temp.get(req) ?? 0) - 1);
      }
      const leftover: MahjongTileCode[] = [];
      for (const [code, cnt] of temp.entries()) {
        for (let i = 0; i < cnt; i++) leftover.push(code);
      }
      const decomp = decomposeFiveTilesIntoMeldAndPair(leftover);
      if (decomp) {
        return { matched: true, ...decomp };
      }
    }
  }

  return null;
}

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
  sel.primaryHandId = variant === 'mcr' ? 'standardMcr' : 'chicken';
  sel.concealedHand = Boolean(context.concealedHand);
  if (variant === 'mcr') {
    sel.mcrExtraFans = [];
  }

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

  if (variant === 'mcr') {
    sel.flowersCount = totalFlowerSeason;
  } else {
    if (flowers.includes(seatMeta.flowerNum)) sel.seatFlower = true;
    if (seasons.includes(seatMeta.flowerNum)) sel.seatSeason = true;
    sel.flowerSets = (flowers.length === 4 ? 1 : 0) + (seasons.length === 4 ? 1 : 0);
    if (variant === 'hongkong' && totalFlowerSeason === 0) {
      sel.noFlowers = true;
    }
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

  // Check flower limit hands first (SG / HK only; MCR scores flowers +1 Pt each)
  const limitCandidates: string[] = [];
  if (variant !== 'mcr') {
    if (totalFlowerSeason === 8) {
      limitCandidates.push('eightFlowers');
    } else if (totalFlowerSeason === 7 && selfDraw) {
      limitCandidates.push('sevenFlowers');
    }
  }

  // Tile analysis (when tiles are provided)
  if (allTiles.length > 0) {
    const counts = new Map<MahjongTileCode, number>();
    const numberedSuits = new Set<'m' | 'p' | 's'>();
    let hasHonours = false;
    let hasWinds = false;
    let hasDragons = false;
    let allHonours = true;
    let allTerminals = true;
    let allTerminalsOrHonours = true;
    let allPureGreen = true;
    let allReversible = true;
    let allSimples = true;
    let allEven = true;
    let minRank = 9;
    let maxRank = 1;

    for (const code of allTiles) {
      counts.set(code, (counts.get(code) ?? 0) + 1);
      const m = TILE_META_BY_CODE[code];
      if (!m) continue;
      if (m.isHonour) {
        hasHonours = true;
        if (m.suit === 'w') hasWinds = true;
        if (m.suit === 'd') hasDragons = true;
        allTerminals = false;
        allSimples = false;
        allEven = false;
      } else {
        numberedSuits.add(m.suit as 'm' | 'p' | 's');
        allHonours = false;
        if (m.rank < minRank) minRank = m.rank;
        if (m.rank > maxRank) maxRank = m.rank;
        if (m.rank % 2 !== 0) allEven = false;
        if (m.isTerminal) {
          allSimples = false;
        } else {
          allTerminals = false;
          allTerminalsOrHonours = false;
        }
      }
      if (!PURE_GREEN_SET.has(code)) {
        allPureGreen = false;
      }
      if (!REVERSIBLE_SET.has(code)) {
        allReversible = false;
      }
    }

    // Check Thirteen Wonders / Orphans (14 tiles containing all 13 + 1 duplicate)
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
      (sel.concealedHand || (variant === 'mcr' && comp.melds.length === 0))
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

    // Check Seven Pairs & Seven Shifted Pairs (14 tiles in 7 pairs, no melds)
    const isSevenPairs =
      comp.melds.length === 0 &&
      allTiles.length === 14 &&
      Array.from(counts.values()).every((c) => c === 2 || c === 4);

    if (
      variant === 'mcr' &&
      isSevenPairs &&
      !hasHonours &&
      numberedSuits.size === 1 &&
      counts.size === 7
    ) {
      const ranks = Array.from(counts.keys())
        .map((c) => TILE_META_BY_CODE[c]?.rank ?? 0)
        .sort((a, b) => a - b);
      if (ranks.every((r, idx) => idx === 0 || r === ranks[idx - 1] + 1)) {
        limitCandidates.push('sevenShiftedPairs');
      }
    }

    // Check MCR Knitted Hands (Greater/Lesser Honors & Knitted Tiles, Knitted Straight)
    const honorsKnittedMatch =
      variant === 'mcr'
        ? detectHonorsAndKnitted(allTiles, comp.melds.length, Boolean(comp.pair))
        : null;
    const knittedStraightMatch =
      variant === 'mcr' && !honorsKnittedMatch
        ? detectKnittedStraight(comp, allTiles)
        : null;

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
    if ((variant === 'singapore' || variant === 'mcr') && allPureGreen && allTiles.length >= 14) {
      limitCandidates.push('pureGreen');
    }
    if (
      pongOrKongMelds.length === 4 &&
      comp.pair &&
      sel.concealedHand &&
      (variant === 'mcr' || selfDraw)
    ) {
      limitCandidates.push('fourConcealed');
    }

    // Small Three Dragons / Small Four Winds
    const hasSmallDragons = dragonPongCodes.length === 2 && pairIsDragon;
    const hasSmallWinds = windPongCodes.length === 3 && pairIsWind;
    if (variant === 'singapore') {
      sel.smallDragons = hasSmallDragons;
      sel.smallWinds = hasSmallWinds;
    } else if (variant === 'mcr') {
      if (hasSmallDragons) limitCandidates.push('littleThreeDragons');
      if (hasSmallWinds) limitCandidates.push('littleFourWinds');
      // Pure Terminal Chows (一色双龙会 — 64 Pts): 2x 123, 2x 789, pair of 5 in 1 suit
      if (!hasHonours && numberedSuits.size === 1 && allTiles.length === 14) {
        const s = Array.from(numberedSuits)[0];
        const reqCounts = [2, 2, 2, 0, 2, 0, 2, 2, 2];
        const isPureTerminalChows = reqCounts.every(
          (req, idx) => (counts.get(`${s}${idx + 1}` as MahjongTileCode) ?? 0) === req
        );
        if (isPureTerminalChows) {
          limitCandidates.push('pureTerminalChows');
        }
      }
    }

    // Pure Straight (1-2-3, 4-5-6, 7-8-9 in same suit)
    if (variant === 'singapore' || variant === 'mcr') {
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

    // Choose best limit or base hand by configured Tai/Fan/Pts value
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
    } else if (variant === 'mcr' && honorsKnittedMatch) {
      sel.primaryHandId = honorsKnittedMatch;
      sel.suitId = 'none';
      sel.dragonPongs = 0;
      sel.seatWindPong = false;
      sel.roundWindPong = false;
      sel.pureStraight = false;
    } else if (variant === 'mcr' && knittedStraightMatch) {
      sel.primaryHandId = 'knittedStraight';
      sel.suitId = 'none';
      const extras = new Set<string>();
      const { extraMeld, pair } = knittedStraightMatch;
      const extraFirst = extraMeld.tiles[0];
      const extraMeta = TILE_META_BY_CODE[extraFirst];
      const pairMeta = TILE_META_BY_CODE[pair];

      if (extraMeld.kind === 'pong' || extraMeld.kind === 'kong') {
        if (extraFirst.startsWith('d')) {
          sel.dragonPongs = 1;
        } else if (extraFirst === seatWindCode || extraFirst === tableWindCode) {
          sel.seatWindPong = extraFirst === seatWindCode;
          sel.roundWindPong = extraFirst === tableWindCode;
        } else if (extraMeta && (extraMeta.isTerminal || extraMeta.isHonour)) {
          extras.add('pungOfTerminals');
        }
        if (extraMeld.kind === 'kong') {
          extras.add(extraMeld.concealed ? 'concealedKong' : 'meldedKong');
        }
      } else if (extraMeld.kind === 'chow' && pairMeta && !pairMeta.isHonour) {
        sel.allChow = true;
      }

      if (hasWinds && hasDragons) {
        extras.add('allTypes');
      } else if (!hasHonours && !sel.allChow) {
        extras.add('noHonors');
      }
      sel.mcrExtraFans = Array.from(extras);
    } else {
      const baseCandidates: string[] = [];
      let detectedAllChow = false;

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
            (variant === 'mcr' && !pairIsDragon && !pairIsWind) ||
            (variant === 'singapore' && !pairIsDragon && !pairIsScoringWind)
          ) {
            detectedAllChow = true;
          }
        }

        if (pongOrKongMelds.length === 4) {
          baseCandidates.push('allPong');
          if (variant === 'mcr' && allEven && !hasHonours) {
            baseCandidates.push('allEvenPungs');
          }
        }

        if (allTerminalsOrHonours && hasHonours && !allHonours) {
          baseCandidates.push('halfTerminals');
        }

        if (variant === 'mcr' && !hasHonours) {
          if (maxRank <= 3) baseCandidates.push('lowerTiles');
          else if (minRank >= 4 && maxRank <= 6) baseCandidates.push('middleTiles');
          else if (minRank >= 7) baseCandidates.push('upperTiles');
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
        sel.primaryHandId = variant === 'mcr' ? 'standardMcr' : 'chicken';
      }

      if (detectedAllChow && canCombineWithAllChow(variant, sel.primaryHandId)) {
        sel.allChow = true;
      }

      // Suit / Flush detection
      if (numberedSuits.size === 1) {
        sel.suitId = hasHonours ? 'halfColour' : 'fullColour';
      } else {
        sel.suitId = 'none';
      }

      // Auto-detect common additive MCR fans for standard hands
      if (variant === 'mcr') {
        const extras = new Set<string>();
        if (numberedSuits.size === 3 && hasWinds && hasDragons) {
          extras.add('allTypes');
        }
        if (numberedSuits.size === 2 && sel.suitId === 'none') {
          extras.add('oneVoidedSuit');
        }
        if (!hasHonours && sel.suitId !== 'fullColour' && !sel.allChow) {
          extras.add('noHonors');
        }
        if (allReversible && allTiles.length >= 14) {
          extras.add('reversibleTiles');
        }
        if (!hasHonours) {
          if (minRank >= 6 && sel.primaryHandId !== 'upperTiles') {
            extras.add('upperFour');
          }
          if (maxRank <= 4 && sel.primaryHandId !== 'lowerTiles') {
            extras.add('lowerFour');
          }
        }
        if (
          allSimples &&
          sel.primaryHandId !== 'middleTiles' &&
          sel.primaryHandId !== 'allEvenPungs'
        ) {
          extras.add('allSimples');
        }

        if (melds.length === 4 && comp.pair) {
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
          if (allGroupsHaveTerminalOrHonour && sel.primaryHandId !== 'halfTerminals') {
            extras.add('outsideHand');
          }

          const allGroupsHaveFive =
            melds.every((m) => m.tiles.some((c) => TILE_META_BY_CODE[c]?.rank === 5 && !TILE_META_BY_CODE[c]?.isHonour)) &&
            TILE_META_BY_CODE[comp.pair]?.rank === 5 &&
            !TILE_META_BY_CODE[comp.pair]?.isHonour;
          if (allGroupsHaveFive) {
            extras.add('allFives');
          }

          if (windPongCodes.length === 3) {
            extras.add('bigThreeWinds');
          }

          if (kongMelds.length === 3) extras.add('threeKongs');
          else if (kongMelds.length === 2) extras.add('twoMeldedKongs');
          else if (kongMelds.length === 1) extras.add('meldedKong');

          // Mixed Straight (花龙): 123, 456, 789 across 3 suits
          const hasMixedStraight = KNITTED_SUIT_PERMS.some(
            ([s1, s2, s3]) =>
              chowMelds.some((m) => m.tiles[0] === `${s1}1`) &&
              chowMelds.some((m) => m.tiles[0] === `${s2}4`) &&
              chowMelds.some((m) => m.tiles[0] === `${s3}7`)
          );
          if (hasMixedStraight) extras.add('mixedStraight');

          // Pure Triple Chow / Pure Double Chow / Mixed Triple Chow / Mixed Double Chow
          const chowKeyCounts = new Map<string, number>();
          const chowSuitsByRank = new Map<number, Set<string>>();
          for (const cm of chowMelds) {
            const first = TILE_META_BY_CODE[cm.tiles[0]];
            if (!first) continue;
            const key = `${first.suit}${first.rank}`;
            chowKeyCounts.set(key, (chowKeyCounts.get(key) ?? 0) + 1);
            if (!chowSuitsByRank.has(first.rank)) {
              chowSuitsByRank.set(first.rank, new Set());
            }
            chowSuitsByRank.get(first.rank)!.add(first.suit);
          }
          if (Array.from(chowKeyCounts.values()).some((c) => c >= 3)) {
            extras.add('pureTripleChow');
          } else if (Array.from(chowKeyCounts.values()).some((c) => c === 2)) {
            extras.add('pureDoubleChow');
          }
          if (Array.from(chowSuitsByRank.values()).some((s) => s.size === 3)) {
            extras.add('mixedTripleChow');
          } else if (Array.from(chowSuitsByRank.values()).some((s) => s.size === 2)) {
            extras.add('mixedDoubleChow');
          }

          // Triple Pung (三同刻): same numbered rank across all 3 suits
          const pungSuitsByRank = new Map<number, Set<string>>();
          for (const pm of pongOrKongMelds) {
            const first = TILE_META_BY_CODE[pm.tiles[0]];
            if (!first || first.isHonour) continue;
            if (!pungSuitsByRank.has(first.rank)) {
              pungSuitsByRank.set(first.rank, new Set());
            }
            pungSuitsByRank.get(first.rank)!.add(first.suit);
          }
          if (Array.from(pungSuitsByRank.values()).some((s) => s.size === 3)) {
            extras.add('triplePung');
          }
        }

        sel.mcrExtraFans = Array.from(extras);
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
