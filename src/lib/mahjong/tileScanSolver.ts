import {
  getScoreUnitLabel,
  WIND_BY_ID,
} from './catalog';
import {
  evaluateMahjongHand,
  type HandEvaluationResult,
} from './scoring';
import {
  buildKnittedStraightTiles,
  detectSelectionFromComposition,
  TILE_META_BY_CODE,
  validateComposition,
  type NumberedSuit,
} from './tileDetector';
import {
  decomposeStandardConcealedHand,
} from './virtual/handEvaluator';
import {
  STANDARD_TILE_CODES,
  TILE_INDEX_BY_CODE,
} from './virtual/tiles';
import type {
  MahjongAnimalTile,
  MahjongConfig,
  MahjongHandComposition,
  MahjongMeld,
  MahjongTileCode,
  MahjongVariant,
  MahjongWinMethod,
  MahjongWinSelection,
  MahjongWind,
} from '../../types';

export type TileScanConfidence = 'high' | 'medium' | 'low';
export type TileScanSolveStatus = 'complete' | 'below_min' | 'partial' | 'empty';

export interface RawGeminiMeld {
  kind?: string;
  tiles?: unknown;
  concealed?: unknown;
}

export interface RawGeminiTileScan {
  exposedMelds?: unknown;
  handTiles?: unknown;
  flowers?: unknown;
  seasons?: unknown;
  animals?: unknown;
  isLikelyConcealed?: unknown;
  confidence?: unknown;
  notes?: unknown;
}

export interface ParsedTileScan {
  exposedMelds: MahjongMeld[];
  handTiles: MahjongTileCode[];
  flowers: number[];
  seasons: number[];
  animals: MahjongAnimalTile[];
  isLikelyConcealed: boolean;
  confidence: TileScanConfidence;
  notes: string | null;
  discardedTokens: string[];
}

export interface TileScanSolveContext {
  config: MahjongConfig;
  winnerSeatWind: MahjongWind;
  tableWind: MahjongWind;
  winMethod: MahjongWinMethod;
  concealedOverride?: boolean;
  circumstances?: {
    kongWin?: boolean;
    lastTile?: boolean;
    robKong?: boolean;
  };
}

export interface TileScanSolveResult {
  status: TileScanSolveStatus;
  composition: MahjongHandComposition;
  selection: MahjongWinSelection;
  evaluation: HandEvaluationResult;
  confidence: TileScanConfidence;
  totalTileSlots: number;
  aiNotes: string | null;
  warnings: string[];
  summaryMessage: string;
}

const VALID_TILE_SET = new Set<string>(STANDARD_TILE_CODES);

const THIRTEEN_INDICES = [
  0, 8, // m1, m9
  9, 17, // p1, p9
  18, 26, // s1, s9
  27, 28, 29, 30, // w1..w4
  31, 32, 33, // d1..d3
] as const;

const KNITTED_SUIT_PERMS: readonly [NumberedSuit, NumberedSuit, NumberedSuit][] = [
  ['m', 'p', 's'],
  ['m', 's', 'p'],
  ['p', 'm', 's'],
  ['p', 's', 'm'],
  ['s', 'm', 'p'],
  ['s', 'p', 'm'],
];

const TILE_ALIAS_MAP: Record<string, MahjongTileCode> = {
  // Winds
  east: 'w1',
  e: 'w1',
  '東': 'w1',
  '东': 'w1',
  '1z': 'w1',
  south: 'w2',
  '南': 'w2',
  '2z': 'w2',
  west: 'w3',
  w: 'w3',
  '西': 'w3',
  '3z': 'w3',
  north: 'w4',
  n: 'w4',
  '北': 'w4',
  '4z': 'w4',
  // Dragons
  red: 'd1',
  reddragon: 'd1',
  zhong: 'd1',
  chun: 'd1',
  '中': 'd1',
  '红中': 'd1',
  '紅中': 'd1',
  '7z': 'd1',
  green: 'd2',
  greendragon: 'd2',
  fa: 'd2',
  hatsu: 'd2',
  '發': 'd2',
  '发': 'd2',
  '發財': 'd2',
  '发财': 'd2',
  '6z': 'd2',
  white: 'd3',
  whitedragon: 'd3',
  bai: 'd3',
  haku: 'd3',
  '白': 'd3',
  '白板': 'd3',
  '白皮': 'd3',
  '5z': 'd3',
};

const ANIMAL_ALIAS_MAP: Record<string, MahjongAnimalTile> = {
  cat: 'cat',
  '猫': 'cat',
  '貓': 'cat',
  mouse: 'mouse',
  rat: 'mouse',
  '鼠': 'mouse',
  '老鼠': 'mouse',
  rooster: 'rooster',
  chicken: 'rooster',
  cock: 'rooster',
  '鸡': 'rooster',
  '雞': 'rooster',
  '公鸡': 'rooster',
  '公雞': 'rooster',
  centipede: 'centipede',
  '蜈蚣': 'centipede',
};

const CHINESE_DIGIT_TO_RANK: Record<string, number> = {
  '一': 1,
  '二': 2,
  '三': 3,
  '四': 4,
  '五': 5,
  '六': 6,
  '七': 7,
  '八': 8,
  '九': 9,
};

/**
 * Normalizes a canonical or aliased Mahjong tile token into MatchUp's strict
 * `MahjongTileCode` (e.g. `m1`..`m9`, `p1`..`p9`, `s1`..`s9`, `w1`..`w4`, `d1`..`d3`).
 */
export function normalizeTileCode(raw: unknown): MahjongTileCode | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase().replace(/[\s_-]+/g, '');
  if (VALID_TILE_SET.has(lower)) {
    return lower as MahjongTileCode;
  }

  if (TILE_ALIAS_MAP[trimmed]) return TILE_ALIAS_MAP[trimmed];
  if (TILE_ALIAS_MAP[lower]) return TILE_ALIAS_MAP[lower];

  // Number-first ASCII forms: 1m, 5p, 9s, 3wan, 4dot, 7bam, 2pin, 6sou, 8crak
  const numFirst = lower.match(
    /^([1-9])(m|man|wan|char|character|characters|crak|p|pin|dot|dots|circle|circles|s|sou|bam|bamboo|stick|sticks)$/
  );
  if (numFirst) {
    const rank = numFirst[1];
    const suitTok = numFirst[2];
    if (suitTok === 'm' || suitTok === 'man' || suitTok === 'wan' || suitTok.startsWith('char') || suitTok === 'crak') {
      return `m${rank}` as MahjongTileCode;
    }
    if (suitTok === 'p' || suitTok === 'pin' || suitTok.startsWith('dot') || suitTok.startsWith('circle')) {
      return `p${rank}` as MahjongTileCode;
    }
    return `s${rank}` as MahjongTileCode;
  }

  // Suit-first word forms: wan3, dot4, bam7, wind1, dragon2
  const suitFirst = lower.match(
    /^(man|wan|pin|dot|circle|sou|bam|bamboo|wind|dragon)([1-9])$/
  );
  if (suitFirst) {
    const suitTok = suitFirst[1];
    const rank = Number(suitFirst[2]);
    if (suitTok === 'man' || suitTok === 'wan') return `m${rank}` as MahjongTileCode;
    if (suitTok === 'pin' || suitTok === 'dot' || suitTok === 'circle') return `p${rank}` as MahjongTileCode;
    if (suitTok === 'sou' || suitTok === 'bam' || suitTok === 'bamboo') return `s${rank}` as MahjongTileCode;
    if (suitTok === 'wind' && rank >= 1 && rank <= 4) return `w${rank}` as MahjongTileCode;
    if (suitTok === 'dragon' && rank >= 1 && rank <= 3) return `d${rank}` as MahjongTileCode;
  }

  // Chinese numeral or Arabic numeral + Chinese suit: 3万 / 三萬 / 5筒 / 五餅 / 7索 / 七條
  const zhMatch = trimmed.match(/^([1-9一二三四五六七八九])\s*([万萬筒餅饼索條条])$/);
  if (zhMatch) {
    const rank = CHINESE_DIGIT_TO_RANK[zhMatch[1]] ?? Number(zhMatch[1]);
    const suitChar = zhMatch[2];
    if (suitChar === '万' || suitChar === '萬') return `m${rank}` as MahjongTileCode;
    if (suitChar === '筒' || suitChar === '餅' || suitChar === '饼') return `p${rank}` as MahjongTileCode;
    return `s${rank}` as MahjongTileCode;
  }

  return null;
}

export function normalizeAnimalTile(raw: unknown): MahjongAnimalTile | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase().replace(/[\s_-]+/g, '');
  return ANIMAL_ALIAS_MAP[trimmed] ?? ANIMAL_ALIAS_MAP[lower] ?? null;
}

function normalizeBonusNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 4) {
    return raw;
  }
  if (typeof raw === 'string') {
    const t = raw.trim().toLowerCase();
    const numMatch = t.match(/([1-4])/);
    if (numMatch) return Number(numMatch[1]);
    if (t.includes('梅') || t.includes('春') || t.includes('plum') || t.includes('spring')) return 1;
    if (t.includes('兰') || t.includes('蘭') || t.includes('夏') || t.includes('orchid') || t.includes('summer')) return 2;
    if (t.includes('菊') || t.includes('秋') || t.includes('chrys') || t.includes('autumn')) return 3;
    if (t.includes('竹') || t.includes('冬') || t.includes('bamboo') || t.includes('winter')) return 4;
  }
  return null;
}

function validateStructuredMeld(
  kindRaw: unknown,
  tiles: MahjongTileCode[],
  concealed: boolean
): MahjongMeld | null {
  const kind = typeof kindRaw === 'string' ? kindRaw.trim().toLowerCase() : '';
  if (kind === 'pong' || kind === 'pung') {
    if (tiles.length === 3 && tiles[0] === tiles[1] && tiles[1] === tiles[2]) {
      return { kind: 'pong', tiles: [tiles[0], tiles[1], tiles[2]], concealed };
    }
    return null;
  }
  if (kind === 'kong' || kind === 'gang') {
    if (
      tiles.length === 4 &&
      tiles[0] === tiles[1] &&
      tiles[1] === tiles[2] &&
      tiles[2] === tiles[3]
    ) {
      return {
        kind: 'kong',
        tiles: [tiles[0], tiles[1], tiles[2], tiles[3]],
        concealed,
      };
    }
    return null;
  }
  if (kind === 'chow' || kind === 'chi' || kind === 'sequence') {
    if (tiles.length !== 3) return null;
    const metas = tiles.map((c) => TILE_META_BY_CODE[c]);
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
          kind: 'chow',
          tiles: [sorted[0].code, sorted[1].code, sorted[2].code],
          concealed,
        };
      }
    }
    return null;
  }
  return null;
}

function stripJsonCodeFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

/**
 * Parses and sanitizes Gemini's structured JSON response into strict MatchUp
 * tile codes, valid melds, flowers, seasons, and (SG-only) animal tiles.
 */
export function parseTileVisionResponse(
  rawJsonText: string,
  variant: MahjongVariant
): ParsedTileScan {
  const cleaned = stripJsonCodeFence(rawJsonText);
  let parsed: RawGeminiTileScan;
  try {
    const value = JSON.parse(cleaned);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Response JSON is not an object.');
    }
    parsed = value as RawGeminiTileScan;
  } catch (err) {
    throw new Error(
      `Could not parse Gemini tile response: ${
        err instanceof Error ? err.message : 'invalid JSON'
      }`
    );
  }

  const exposedMelds: MahjongMeld[] = [];
  const handTiles: MahjongTileCode[] = [];
  const discardedTokens: string[] = [];

  if (Array.isArray(parsed.exposedMelds)) {
    for (const rawMeld of parsed.exposedMelds) {
      if (!rawMeld || typeof rawMeld !== 'object') continue;
      const m = rawMeld as RawGeminiMeld;
      const rawTileArr = Array.isArray(m.tiles) ? m.tiles : [];
      const validTiles: MahjongTileCode[] = [];
      for (const tok of rawTileArr) {
        const code = normalizeTileCode(tok);
        if (code) validTiles.push(code);
        else if (typeof tok === 'string' && tok.trim()) discardedTokens.push(tok.trim());
      }
      const validated = validateStructuredMeld(
        m.kind,
        validTiles,
        Boolean(m.concealed)
      );
      if (validated && exposedMelds.length < 4) {
        exposedMelds.push(validated);
      } else {
        // Recover valid tiles from any malformed meld instead of dropping them
        handTiles.push(...validTiles);
      }
    }
  }

  if (Array.isArray(parsed.handTiles)) {
    for (const tok of parsed.handTiles) {
      const code = normalizeTileCode(tok);
      if (code) handTiles.push(code);
      else if (typeof tok === 'string' && tok.trim()) discardedTokens.push(tok.trim());
    }
  }

  const flowerSet = new Set<number>();
  if (Array.isArray(parsed.flowers)) {
    for (const f of parsed.flowers) {
      const n = normalizeBonusNumber(f);
      if (n !== null) flowerSet.add(n);
    }
  }

  const seasonSet = new Set<number>();
  if (Array.isArray(parsed.seasons)) {
    for (const s of parsed.seasons) {
      const n = normalizeBonusNumber(s);
      if (n !== null) seasonSet.add(n);
    }
  }

  const animalSet = new Set<MahjongAnimalTile>();
  if (variant === 'singapore' && Array.isArray(parsed.animals)) {
    for (const a of parsed.animals) {
      const animal = normalizeAnimalTile(a);
      if (animal) animalSet.add(animal);
    }
  }

  const rawConf =
    typeof parsed.confidence === 'string'
      ? parsed.confidence.trim().toLowerCase()
      : '';
  const confidence: TileScanConfidence =
    rawConf === 'high' || rawConf === 'medium' || rawConf === 'low'
      ? rawConf
      : 'medium';

  const notes =
    typeof parsed.notes === 'string' && parsed.notes.trim()
      ? parsed.notes.trim()
      : null;

  const hasOpenMeld = exposedMelds.some((m) => !m.concealed);
  const isLikelyConcealed =
    !hasOpenMeld && Boolean(parsed.isLikelyConcealed);

  return {
    exposedMelds,
    handTiles,
    flowers: Array.from(flowerSet).sort((a, b) => a - b),
    seasons: Array.from(seasonSet).sort((a, b) => a - b),
    animals: Array.from(animalSet),
    isLikelyConcealed,
    confidence,
    notes,
    discardedTokens,
  };
}

function toCounts(codes: readonly MahjongTileCode[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const code of codes) {
    const idx = TILE_INDEX_BY_CODE[code];
    if (idx !== undefined) counts[idx] += 1;
  }
  return counts;
}

function isThirteenOrphans(counts: readonly number[], totalTiles: number): boolean {
  if (totalTiles !== 14) return false;
  let hasPair = false;
  for (const idx of THIRTEEN_INDICES) {
    if (counts[idx] === 0) return false;
    if (counts[idx] === 2) hasPair = true;
    if (counts[idx] > 2) return false;
  }
  return hasPair;
}

function isSevenPairs(counts: readonly number[], totalTiles: number): boolean {
  if (totalTiles !== 14) return false;
  for (let i = 0; i < 34; i++) {
    if (counts[i] !== 0 && counts[i] !== 2 && counts[i] !== 4) return false;
  }
  return true;
}

function isMcrHonorsAndKnitted(
  concealedCodes: readonly MahjongTileCode[],
  exposedMeldsCount: number
): boolean {
  if (exposedMeldsCount !== 0 || concealedCodes.length !== 14) return false;
  const unique = new Set(concealedCodes);
  if (unique.size !== 14) return false;

  let honorCount = 0;
  const numbered: MahjongTileCode[] = [];
  for (const code of concealedCodes) {
    const meta = TILE_META_BY_CODE[code];
    if (!meta) return false;
    if (meta.isHonour) honorCount += 1;
    else numbered.push(code);
  }
  if (honorCount < 5 || honorCount > 7) return false;

  return KNITTED_SUIT_PERMS.some((perm) => {
    const allowed = new Set(buildKnittedStraightTiles(perm));
    return numbered.every((code) => allowed.has(code));
  });
}

function findMcrKnittedStraightCompositions(
  handTiles: readonly MahjongTileCode[],
  exposedMelds: readonly MahjongMeld[],
  flowers: number[],
  seasons: number[]
): MahjongHandComposition[] {
  if (exposedMelds.length > 1) return [];
  const expected = exposedMelds.length === 1 ? 11 : 14;
  if (handTiles.length !== expected) return [];

  const counts = new Map<MahjongTileCode, number>();
  for (const c of handTiles) {
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }

  const out: MahjongHandComposition[] = [];
  for (const perm of KNITTED_SUIT_PERMS) {
    const knitted = buildKnittedStraightTiles(perm);
    if (!knitted.every((req) => (counts.get(req) ?? 0) >= 1)) continue;

    const rem = new Map(counts);
    for (const req of knitted) {
      rem.set(req, (rem.get(req) ?? 0) - 1);
    }
    const leftover: MahjongTileCode[] = [];
    for (const [code, cnt] of rem.entries()) {
      for (let i = 0; i < cnt; i++) leftover.push(code);
    }

    if (exposedMelds.length === 1) {
      if (leftover.length === 2 && leftover[0] === leftover[1]) {
        out.push({
          melds: exposedMelds.map((m) => ({ ...m, tiles: [...m.tiles] })),
          pair: leftover[0],
          freeTiles: knitted,
          flowers: [...flowers],
          seasons: [...seasons],
        });
      }
    } else if (leftover.length === 5) {
      const fiveDecomps = decomposeStandardConcealedHand(leftover, 3);
      for (const d of fiveDecomps) {
        out.push({
          melds: d.concealedMelds,
          pair: d.pair,
          freeTiles: knitted,
          flowers: [...flowers],
          seasons: [...seasons],
        });
      }
    }
  }

  return out;
}

function makeComposition(
  params: {
    melds: MahjongMeld[];
    pair: MahjongTileCode | null;
    freeTiles?: MahjongTileCode[];
    flowers: number[];
    seasons: number[];
    animals: MahjongAnimalTile[];
  },
  variant: MahjongVariant
): MahjongHandComposition {
  return {
    melds: params.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
    pair: params.pair,
    ...(params.freeTiles && params.freeTiles.length > 0
      ? { freeTiles: [...params.freeTiles] }
      : {}),
    flowers: [...params.flowers],
    seasons: [...params.seasons],
    ...(variant === 'singapore' && params.animals.length > 0
      ? { animals: [...params.animals] }
      : {}),
  };
}

/**
 * Deterministically decomposes and evaluates a parsed Gemini tile scan against
 * MatchUp's exact Singapore / Hong Kong / MCR ruleset, choosing the highest
 * scoring valid hand or falling back gracefully for partial scans.
 */
export function solveScannedTilesToHand(
  scan: ParsedTileScan,
  context: TileScanSolveContext
): TileScanSolveResult {
  const { config, winnerSeatWind, tableWind, winMethod } = context;
  const variant = config.variant;
  const unit = getScoreUnitLabel(variant);
  const isSelfDraw = winMethod === 'self_draw';
  const totalTileSlots = scan.exposedMelds.length * 3 + scan.handTiles.length;
  const totalBonusTiles =
    scan.flowers.length + scan.seasons.length + scan.animals.length;

  const warnings: string[] = [];
  if (scan.discardedTokens.length > 0) {
    warnings.push(
      `Ignored unrecognized token${scan.discardedTokens.length > 1 ? 's' : ''}: ${scan.discardedTokens
        .slice(0, 4)
        .join(', ')}`
    );
  }

  const rawFallbackComp = makeComposition(
    {
      melds: scan.exposedMelds,
      pair: null,
      freeTiles: scan.handTiles,
      flowers: scan.flowers,
      seasons: scan.seasons,
      animals: scan.animals,
    },
    variant
  );

  // Empty scan
  if (totalTileSlots === 0 && totalBonusTiles === 0) {
    const detected = detectSelectionFromComposition(rawFallbackComp, {
      variant,
      winnerSeatWind,
      tableWind,
      selfDraw: isSelfDraw,
      concealedHand: false,
    });
    const evaluation = evaluateMahjongHand(detected.selection, config, {
      winMethod,
      winnerSeatWind,
      tableWind,
    });
    return {
      status: 'empty',
      composition: rawFallbackComp,
      selection: detected.selection,
      evaluation,
      confidence: scan.confidence,
      totalTileSlots: 0,
      aiNotes: scan.notes,
      warnings,
      summaryMessage:
        'No Mahjong tiles detected in this photo. Try a clearer, well-lit overhead shot.',
    };
  }

  const countProblems = validateComposition(rawFallbackComp);
  if (countProblems.length > 0) {
    warnings.push(...countProblems);
  }

  // Generate candidate winning compositions only if no tile exceeds 4 copies
  const candidateEntries: Array<{
    comp: MahjongHandComposition;
    inherentlyConcealed: boolean;
    isStandardShape: boolean;
  }> = [];

  if (countProblems.length === 0) {
    const totalFlowerSeason = scan.flowers.length + scan.seasons.length;

    // 1. SG / HK Flower-only instant limit win
    if (
      variant !== 'mcr' &&
      (totalFlowerSeason === 8 || (totalFlowerSeason === 7 && isSelfDraw))
    ) {
      candidateEntries.push({
        comp: makeComposition(
          {
            melds: scan.exposedMelds,
            pair: null,
            freeTiles: scan.handTiles,
            flowers: scan.flowers,
            seasons: scan.seasons,
            animals: scan.animals,
          },
          variant
        ),
        inherentlyConcealed: false,
        isStandardShape: false,
      });
    }

    // 2. Non-standard 14-tile concealed shapes
    if (scan.exposedMelds.length === 0 && scan.handTiles.length === 14) {
      const counts = toCounts(scan.handTiles);
      if (isThirteenOrphans(counts, scan.handTiles.length)) {
        candidateEntries.push({
          comp: makeComposition(
            {
              melds: [],
              pair: null,
              freeTiles: scan.handTiles,
              flowers: scan.flowers,
              seasons: scan.seasons,
              animals: scan.animals,
            },
            variant
          ),
          inherentlyConcealed: true,
          isStandardShape: false,
        });
      }
      if (isSevenPairs(counts, scan.handTiles.length)) {
        candidateEntries.push({
          comp: makeComposition(
            {
              melds: [],
              pair: null,
              freeTiles: scan.handTiles,
              flowers: scan.flowers,
              seasons: scan.seasons,
              animals: scan.animals,
            },
            variant
          ),
          inherentlyConcealed: true,
          isStandardShape: false,
        });
      }
      if (variant === 'mcr' && isMcrHonorsAndKnitted(scan.handTiles, 0)) {
        candidateEntries.push({
          comp: makeComposition(
            {
              melds: [],
              pair: null,
              freeTiles: scan.handTiles,
              flowers: scan.flowers,
              seasons: scan.seasons,
              animals: scan.animals,
            },
            variant
          ),
          inherentlyConcealed: true,
          isStandardShape: false,
        });
      }
    }

    // 3. MCR Knitted Straight
    if (variant === 'mcr') {
      const knittedComps = findMcrKnittedStraightCompositions(
        scan.handTiles,
        scan.exposedMelds,
        scan.flowers,
        scan.seasons
      );
      for (const kc of knittedComps) {
        candidateEntries.push({
          comp: kc,
          inherentlyConcealed: false,
          isStandardShape: false,
        });
      }
    }

    // 4. Standard 4-melds + 1-pair decompositions
    const stdDecomps = decomposeStandardConcealedHand(
      scan.handTiles,
      scan.exposedMelds.length
    );
    for (const d of stdDecomps) {
      candidateEntries.push({
        comp: makeComposition(
          {
            melds: [...scan.exposedMelds, ...d.concealedMelds],
            pair: d.pair,
            flowers: scan.flowers,
            seasons: scan.seasons,
            animals: scan.animals,
          },
          variant
        ),
        inherentlyConcealed: false,
        isStandardShape: true,
      });
    }
  }

  // Evaluate all structurally valid candidates and select the highest-scoring one
  interface ScoredCandidate {
    comp: MahjongHandComposition;
    selection: MahjongWinSelection;
    evaluation: HandEvaluationResult;
    isStandardShape: boolean;
  }

  let bestValid: ScoredCandidate | null = null;
  let bestInvalid: ScoredCandidate | null = null;

  const hasOpenExposedMeld = scan.exposedMelds.some((m) => !m.concealed);

  for (const entry of candidateEntries) {
    const inferredConcealed =
      context.concealedOverride !== undefined
        ? context.concealedOverride
        : hasOpenExposedMeld
        ? false
        : entry.inherentlyConcealed || scan.isLikelyConcealed;

    const detected = detectSelectionFromComposition(entry.comp, {
      variant,
      winnerSeatWind,
      tableWind,
      selfDraw: isSelfDraw,
      concealedHand: inferredConcealed,
    });

    const sel: MahjongWinSelection = {
      ...detected.selection,
      kongWin: Boolean(context.circumstances?.kongWin),
      lastTile: Boolean(context.circumstances?.lastTile),
      robKong: Boolean(context.circumstances?.robKong),
    };

    // Inherently concealed SG/HK limit hands do not stack extra +1 Concealed bonus
    if (
      variant !== 'mcr' &&
      (sel.primaryHandId === 'thirteen' ||
        sel.primaryHandId === 'nineGates' ||
        sel.primaryHandId === 'fourConcealed')
    ) {
      sel.concealedHand = false;
    }

    let chosenSel = sel;
    let chosenEval = evaluateMahjongHand(sel, config, {
      winMethod,
      winnerSeatWind,
      tableWind,
    });

    // MCR official Chicken Hand (无番和 — 8 Pts) fallback on 0-fan discard win
    if (
      variant === 'mcr' &&
      !isSelfDraw &&
      sel.primaryHandId === 'standardMcr' &&
      !chosenEval.valid
    ) {
      const nonFlowerPts =
        chosenEval.calculatedScore - (sel.flowersCount ?? 0);
      if (nonFlowerPts === 0) {
        const chickenSel: MahjongWinSelection = {
          ...sel,
          primaryHandId: 'chicken',
          suitId: 'none',
          allChow: false,
          mcrExtraFans: [],
        };
        const chickenEval = evaluateMahjongHand(chickenSel, config, {
          winMethod,
          winnerSeatWind,
          tableWind,
        });
        if (chickenEval.valid) {
          chosenSel = chickenSel;
          chosenEval = chickenEval;
        }
      }
    }

    const candidate: ScoredCandidate = {
      comp: entry.comp,
      selection: chosenSel,
      evaluation: chosenEval,
      isStandardShape: entry.isStandardShape,
    };

    if (chosenEval.valid) {
      if (
        !bestValid ||
        chosenEval.effectiveScore > bestValid.evaluation.effectiveScore ||
        (chosenEval.effectiveScore === bestValid.evaluation.effectiveScore &&
          chosenEval.calculatedScore > bestValid.evaluation.calculatedScore) ||
        (chosenEval.effectiveScore === bestValid.evaluation.effectiveScore &&
          chosenEval.calculatedScore === bestValid.evaluation.calculatedScore &&
          candidate.isStandardShape &&
          !bestValid.isStandardShape)
      ) {
        bestValid = candidate;
      }
    } else if (
      !bestInvalid ||
      chosenEval.calculatedScore > bestInvalid.evaluation.calculatedScore ||
      (chosenEval.calculatedScore === bestInvalid.evaluation.calculatedScore &&
        candidate.isStandardShape &&
        !bestInvalid.isStandardShape)
    ) {
      bestInvalid = candidate;
    }
  }

  if (bestValid) {
    const winnerLabel = WIND_BY_ID[winnerSeatWind].label;
    return {
      status: 'complete',
      composition: bestValid.comp,
      selection: bestValid.selection,
      evaluation: bestValid.evaluation,
      confidence: scan.confidence,
      totalTileSlots,
      aiNotes: scan.notes,
      warnings,
      summaryMessage: `Detected ${bestValid.evaluation.primaryHandName} (${bestValid.evaluation.effectiveScore} ${unit}) for ${winnerLabel} seat.`,
    };
  }

  if (bestInvalid) {
    const reason =
      bestInvalid.evaluation.errors[0] ||
      `Below minimum ${config.minScore} ${unit}.`;
    return {
      status: 'below_min',
      composition: bestInvalid.comp,
      selection: bestInvalid.selection,
      evaluation: bestInvalid.evaluation,
      confidence: scan.confidence,
      totalTileSlots,
      aiNotes: scan.notes,
      warnings: [...warnings, reason],
      summaryMessage: `Complete hand shape detected (${bestInvalid.evaluation.calculatedScore} ${unit}), but ${reason}`,
    };
  }

  // Graceful partial fallback: preserve all recognized melds, single tiles, and bonuses
  const fallbackConcealed =
    context.concealedOverride !== undefined
      ? context.concealedOverride
      : !hasOpenExposedMeld && scan.isLikelyConcealed;
  const fallbackDetected = detectSelectionFromComposition(rawFallbackComp, {
    variant,
    winnerSeatWind,
    tableWind,
    selfDraw: isSelfDraw,
    concealedHand: fallbackConcealed,
  });
  const fallbackSel: MahjongWinSelection = {
    ...fallbackDetected.selection,
    kongWin: Boolean(context.circumstances?.kongWin),
    lastTile: Boolean(context.circumstances?.lastTile),
    robKong: Boolean(context.circumstances?.robKong),
  };
  const fallbackEval = evaluateMahjongHand(fallbackSel, config, {
    winMethod,
    winnerSeatWind,
    tableWind,
  });

  const partialHint =
    countProblems.length > 0
      ? countProblems[0]
      : totalTileSlots < 14
      ? `Detected ${totalTileSlots}/14 tile slots — add or fix ${
          14 - totalTileSlots
        } tile${14 - totalTileSlots === 1 ? '' : 's'} below, then tap Auto-Detect.`
      : totalTileSlots > 14
      ? `Detected ${totalTileSlots}/14 tile slots — remove ${
          totalTileSlots - 14
        } extra tile${totalTileSlots - 14 === 1 ? '' : 's'} below, then tap Auto-Detect.`
      : 'Detected 14 tiles, but they do not yet form a valid winning hand — verify any misread tile below, then tap Auto-Detect.';

  return {
    status: 'partial',
    composition: rawFallbackComp,
    selection: fallbackSel,
    evaluation: fallbackEval,
    confidence: scan.confidence,
    totalTileSlots,
    aiNotes: scan.notes,
    warnings,
    summaryMessage: partialHint,
  };
}

/**
 * Smart Auto-Detect helper for the Tile & Flower Composition editor:
 * - If `comp` already has explicit `melds` + `pair` with no `freeTiles`, evaluates
 *   it directly without rearranging the user's chosen melds.
 * - If `comp` contains ungrouped `freeTiles` (e.g., from a partial AI scan or
 *   manual "+ Single" entry), runs full deterministic meld decomposition to find
 *   the highest-scoring grouping and returns the updated composition + selection.
 */
export function autoSolveComposition(
  comp: MahjongHandComposition,
  context: TileScanSolveContext
): {
  composition: MahjongHandComposition;
  selection: MahjongWinSelection;
  problems: string[];
  notes: string[];
  rearranged: boolean;
} {
  const problems = validateComposition(comp);
  if (problems.length > 0) {
    const fallback = detectSelectionFromComposition(comp, {
      variant: context.config.variant,
      winnerSeatWind: context.winnerSeatWind,
      tableWind: context.tableWind,
      selfDraw: context.winMethod === 'self_draw',
      concealedHand: Boolean(context.concealedOverride),
    });
    return {
      composition: comp,
      selection: fallback.selection,
      problems,
      notes: fallback.notes,
      rearranged: false,
    };
  }

  const free = comp.freeTiles ?? [];
  if (free.length === 0) {
    const detected = detectSelectionFromComposition(comp, {
      variant: context.config.variant,
      winnerSeatWind: context.winnerSeatWind,
      tableWind: context.tableWind,
      selfDraw: context.winMethod === 'self_draw',
      concealedHand: Boolean(context.concealedOverride),
    });
    return {
      composition: comp,
      selection: {
        ...detected.selection,
        kongWin: Boolean(context.circumstances?.kongWin),
        lastTile: Boolean(context.circumstances?.lastTile),
        robKong: Boolean(context.circumstances?.robKong),
      },
      problems: detected.problems,
      notes: detected.notes,
      rearranged: false,
    };
  }

  // Decompose ungrouped freeTiles (plus pair if set) alongside existing melds
  const handTiles: MahjongTileCode[] = [
    ...(comp.pair ? [comp.pair, comp.pair] : []),
    ...free,
  ];
  const scan: ParsedTileScan = {
    exposedMelds: comp.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
    handTiles,
    flowers: [...comp.flowers],
    seasons: [...comp.seasons],
    animals: [...(comp.animals ?? [])],
    isLikelyConcealed: Boolean(context.concealedOverride),
    confidence: 'high',
    notes: null,
    discardedTokens: [],
  };

  const solved = solveScannedTilesToHand(scan, context);
  const rearranged =
    solved.status === 'complete' || solved.status === 'below_min';

  return {
    composition: rearranged ? solved.composition : comp,
    selection: solved.selection,
    problems: [],
    notes: [solved.summaryMessage],
    rearranged,
  };
}
