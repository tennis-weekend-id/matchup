import { evaluateMahjongHand, type HandEvaluationResult } from '../scoring';
import {
  buildKnittedStraightTiles,
  detectSelectionFromComposition,
  TILE_META_BY_CODE,
  type NumberedSuit,
} from '../tileDetector';
import {
  isStandardTileCode,
  splitBonusTiles,
  STANDARD_TILE_CODES,
  TILE_INDEX_BY_CODE,
} from './tiles';
import type {
  MahjongConfig,
  MahjongHandComposition,
  MahjongMeld,
  MahjongTileCode,
  MahjongWinMethod,
  MahjongWinSelection,
  MahjongWind,
  VirtualMeld,
  VirtualTile,
} from '../../../types';

export interface VirtualWinContext {
  config: MahjongConfig;
  winnerSeatWind: MahjongWind;
  tableWind: MahjongWind;
  winMethod: MahjongWinMethod;
  winningTile?: MahjongTileCode | null;
  kongWin?: boolean;
  lastTile?: boolean;
  robKong?: boolean;
  heavenly?: boolean;
  earthly?: boolean;
}

export interface VirtualHandEvaluationOutcome {
  canWin: boolean;
  /** True if the tiles form a complete winning shape (4 melds + pair, 7 pairs, 13 orphans, etc.) even if below minScore */
  isStructurallyComplete: boolean;
  blockedReason: string | null;
  evaluation: HandEvaluationResult | null;
  selection: MahjongWinSelection | null;
  composition: MahjongHandComposition | null;
}

export interface WaitingTileInfo {
  code: MahjongTileCode;
  maxScore: number;
  primaryHandName: string;
}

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

function toCounts(codes: readonly MahjongTileCode[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const code of codes) {
    const idx = TILE_INDEX_BY_CODE[code];
    if (idx !== undefined) counts[idx] += 1;
  }
  return counts;
}

/**
 * Recursively enumerates all distinct standard decompositions of `counts`
 * into `meldsNeeded` melds (triplets/sequences) assuming the pair has already been removed.
 */
function findMeldDecompositions(
  counts: number[],
  meldsNeeded: number,
  startIdx: number,
  current: MahjongMeld[],
  results: MahjongMeld[][],
  maxResults = 24
): void {
  if (results.length >= maxResults) return;

  if (meldsNeeded === 0) {
    results.push(current.map((m) => ({ ...m, tiles: [...m.tiles] })));
    return;
  }

  let idx = startIdx;
  while (idx < 34 && counts[idx] === 0) idx++;
  if (idx >= 34) return;

  const code = STANDARD_TILE_CODES[idx];

  // Option 1: Triplet (Pong)
  if (counts[idx] >= 3) {
    counts[idx] -= 3;
    current.push({ kind: 'pong', tiles: [code, code, code], concealed: true });
    findMeldDecompositions(counts, meldsNeeded - 1, idx, current, results, maxResults);
    current.pop();
    counts[idx] += 3;
  }

  // Option 2: Sequence (Chow) — only for numbered suits (indices 0..26) with rank <= 7
  if (idx < 27 && idx % 9 <= 6 && counts[idx + 1] > 0 && counts[idx + 2] > 0) {
    const c2 = STANDARD_TILE_CODES[idx + 1];
    const c3 = STANDARD_TILE_CODES[idx + 2];
    counts[idx] -= 1;
    counts[idx + 1] -= 1;
    counts[idx + 2] -= 1;
    current.push({ kind: 'chow', tiles: [code, c2, c3], concealed: true });
    findMeldDecompositions(counts, meldsNeeded - 1, idx, current, results, maxResults);
    current.pop();
    counts[idx] += 1;
    counts[idx + 1] += 1;
    counts[idx + 2] += 1;
  }
}

export interface StandardDecomposition {
  concealedMelds: MahjongMeld[];
  pair: MahjongTileCode;
}

/**
 * Returns all valid ways to decompose `concealedCodes` into `(4 - exposedMeldsCount)`
 * concealed melds + 1 pair.
 */
export function decomposeStandardConcealedHand(
  concealedCodes: readonly MahjongTileCode[],
  exposedMeldsCount: number
): StandardDecomposition[] {
  const meldsNeeded = 4 - exposedMeldsCount;
  if (meldsNeeded < 0) return [];
  if (concealedCodes.length !== meldsNeeded * 3 + 2) return [];

  const counts = toCounts(concealedCodes);
  const decompositions: StandardDecomposition[] = [];
  const seenKeys = new Set<string>();

  for (let pairIdx = 0; pairIdx < 34; pairIdx++) {
    if (counts[pairIdx] < 2) continue;
    counts[pairIdx] -= 2;
    const meldSets: MahjongMeld[][] = [];
    findMeldDecompositions(counts, meldsNeeded, 0, [], meldSets);
    counts[pairIdx] += 2;

    const pairCode = STANDARD_TILE_CODES[pairIdx];
    for (const meldSet of meldSets) {
      const key =
        pairCode +
        '|' +
        meldSet
          .map((m) => `${m.kind}:${m.tiles[0]}`)
          .sort()
          .join(',');
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      decompositions.push({ concealedMelds: meldSet, pair: pairCode });
    }
  }

  return decompositions;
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
  concealedCodes: readonly MahjongTileCode[],
  exposedMelds: readonly MahjongMeld[],
  flowers: number[],
  seasons: number[]
): MahjongHandComposition[] {
  if (exposedMelds.length > 1) return [];
  const totalConcealed = concealedCodes.length;
  const expectedConcealed = exposedMelds.length === 1 ? 11 : 14;
  if (totalConcealed !== expectedConcealed) return [];

  const counts = new Map<MahjongTileCode, number>();
  for (const c of concealedCodes) {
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
      // Decompose remaining 5 tiles into 1 meld + 1 pair via standard decomposer (exposedMeldsCount = 3)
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

function toCoreMahjongMelds(exposedMelds: readonly VirtualMeld[]): MahjongMeld[] {
  return exposedMelds.map((m) => ({
    kind: m.kind,
    tiles: m.tiles
      .map((t) => t.code)
      .filter((c): c is MahjongTileCode => isStandardTileCode(c)),
    concealed: m.concealed,
  }));
}

/**
 * Evaluates a candidate winning hand (concealed tiles including the winning tile
 * + exposed melds + exposed bonus flowers/seasons) against MatchUp's exact
 * SG / HK / MCR rules, Chicken Hand / Min Tai, and Max Cap.
 */
export function evaluateVirtualWinningHand(params: {
  concealedTiles: readonly VirtualTile[];
  exposedMelds: readonly VirtualMeld[];
  bonuses: readonly VirtualTile[];
  context: VirtualWinContext;
}): VirtualHandEvaluationOutcome {
  const { concealedTiles, exposedMelds, bonuses, context } = params;
  const { config, winnerSeatWind, tableWind, winMethod } = context;
  const variant = config.variant;

  const concealedCodes = concealedTiles
    .map((t) => t.code)
    .filter((c): c is MahjongTileCode => isStandardTileCode(c));

  const coreExposedMelds = toCoreMahjongMelds(exposedMelds);
  const { flowers, seasons } = splitBonusTiles(bonuses);
  const totalFlowerSeason = flowers.length + seasons.length;

  // Concealed hand means no claimed open chow, pong, or exposed kong
  const isConcealedHand = exposedMelds.every((m) => m.concealed);
  const isSelfDraw = winMethod === 'self_draw';

  const candidateCompositions: MahjongHandComposition[] = [];

  // 1. SG/HK Flower-only instant win (8 Flowers or 7 Flowers on self-draw)
  if (
    variant !== 'mcr' &&
    (totalFlowerSeason === 8 || (totalFlowerSeason === 7 && isSelfDraw))
  ) {
    candidateCompositions.push({
      melds: [],
      pair: null,
      freeTiles: [],
      flowers,
      seasons,
    });
  }

  // 2. Non-standard 14-tile concealed hands
  if (exposedMelds.length === 0 && concealedCodes.length === 14) {
    const counts = toCounts(concealedCodes);
    if (isThirteenOrphans(counts, concealedCodes.length)) {
      candidateCompositions.push({
        melds: [],
        pair: null,
        freeTiles: [...concealedCodes],
        flowers,
        seasons,
      });
    }
    if (isSevenPairs(counts, concealedCodes.length)) {
      candidateCompositions.push({
        melds: [],
        pair: null,
        freeTiles: [...concealedCodes],
        flowers,
        seasons,
      });
    }
    if (variant === 'mcr' && isMcrHonorsAndKnitted(concealedCodes, 0)) {
      candidateCompositions.push({
        melds: [],
        pair: null,
        freeTiles: [...concealedCodes],
        flowers,
        seasons,
      });
    }
  }

  // 3. MCR Knitted Straight
  if (variant === 'mcr') {
    const knittedComps = findMcrKnittedStraightCompositions(
      concealedCodes,
      coreExposedMelds,
      flowers,
      seasons
    );
    candidateCompositions.push(...knittedComps);
  }

  // 4. Standard 4-meld + 1-pair decompositions
  const stdDecomps = decomposeStandardConcealedHand(
    concealedCodes,
    exposedMelds.length
  );
  for (const d of stdDecomps) {
    candidateCompositions.push({
      melds: [...coreExposedMelds, ...d.concealedMelds],
      pair: d.pair,
      freeTiles: [],
      flowers,
      seasons,
    });
  }

  if (candidateCompositions.length === 0) {
    return {
      canWin: false,
      isStructurallyComplete: false,
      blockedReason: null,
      evaluation: null,
      selection: null,
      composition: null,
    };
  }

  // Evaluate each candidate composition and choose the highest valid score
  let bestValid: {
    evaluation: HandEvaluationResult;
    selection: MahjongWinSelection;
    composition: MahjongHandComposition;
  } | null = null;

  let bestInvalid: {
    evaluation: HandEvaluationResult;
    selection: MahjongWinSelection;
    composition: MahjongHandComposition;
  } | null = null;

  for (const comp of candidateCompositions) {
    const detected = detectSelectionFromComposition(comp, {
      variant,
      winnerSeatWind,
      tableWind,
      selfDraw: isSelfDraw,
      concealedHand: isConcealedHand,
    });

    const sel: MahjongWinSelection = {
      ...detected.selection,
      kongWin: Boolean(context.kongWin),
      lastTile: Boolean(context.lastTile),
      robKong: Boolean(context.robKong),
    };

    // Heavenly / Earthly hand overrides for SG & HK
    if (variant !== 'mcr') {
      if (context.heavenly) {
        sel.primaryHandId = 'heavenly';
        sel.suitId = 'none';
      } else if (context.earthly) {
        sel.primaryHandId = 'earthly';
        sel.suitId = 'none';
      }
      // Inherently concealed SG/HK limit hands do not stack extra +1 Concealed bonus
      if (
        sel.primaryHandId === 'thirteen' ||
        sel.primaryHandId === 'nineGates' ||
        sel.primaryHandId === 'fourConcealed' ||
        sel.primaryHandId === 'heavenly' ||
        sel.primaryHandId === 'earthly'
      ) {
        sel.concealedHand = false;
      }
    }

    // MCR special check: if composite hand scores 0 non-flower fans on discard win,
    // check official MCR Chicken Hand (无番和 — 8 Pts)!
    const evalResult = evaluateMahjongHand(sel, config, {
      winMethod,
      winnerSeatWind,
      tableWind,
    });

    let chosenSel = sel;
    let chosenEval = evalResult;

    if (
      variant === 'mcr' &&
      !isSelfDraw &&
      sel.primaryHandId === 'standardMcr' &&
      !evalResult.valid
    ) {
      const nonFlowerPts =
        evalResult.calculatedScore - (sel.flowersCount ?? 0);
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

    if (chosenEval.valid) {
      if (
        !bestValid ||
        chosenEval.effectiveScore > bestValid.evaluation.effectiveScore ||
        (chosenEval.effectiveScore === bestValid.evaluation.effectiveScore &&
          chosenEval.calculatedScore > bestValid.evaluation.calculatedScore)
      ) {
        bestValid = {
          evaluation: chosenEval,
          selection: chosenSel,
          composition: comp,
        };
      }
    } else if (
      !bestInvalid ||
      chosenEval.calculatedScore > bestInvalid.evaluation.calculatedScore
    ) {
      bestInvalid = {
        evaluation: chosenEval,
        selection: chosenSel,
        composition: comp,
      };
    }
  }

  if (bestValid) {
    return {
      canWin: true,
      isStructurallyComplete: true,
      blockedReason: null,
      evaluation: bestValid.evaluation,
      selection: bestValid.selection,
      composition: bestValid.composition,
    };
  }

  return {
    canWin: false,
    isStructurallyComplete: true,
    blockedReason:
      bestInvalid?.evaluation.errors[0] ?? 'Hand does not meet minimum score.',
    evaluation: bestInvalid?.evaluation ?? null,
    selection: bestInvalid?.selection ?? null,
    composition: bestInvalid?.composition ?? null,
  };
}

/**
 * Computes all tile codes that would complete a legal winning hand (respecting
 * config.minScore) from a player's 13-tile (or 13 - 3*melds) concealed hand.
 */
export function computeWaitingTiles(params: {
  concealedTiles: readonly VirtualTile[];
  exposedMelds: readonly VirtualMeld[];
  bonuses: readonly VirtualTile[];
  config: MahjongConfig;
  seatWind: MahjongWind;
  tableWind: MahjongWind;
}): WaitingTileInfo[] {
  const expectedConcealed = 13 - params.exposedMelds.length * 3;
  if (params.concealedTiles.length !== expectedConcealed) return [];

  const waiting: WaitingTileInfo[] = [];

  for (const code of STANDARD_TILE_CODES) {
    // Check if adding this tile exceeds 4 copies across player's own hand + melds
    let owned = 0;
    for (const t of params.concealedTiles) {
      if (t.code === code) owned += 1;
    }
    for (const m of params.exposedMelds) {
      for (const t of m.tiles) {
        if (t.code === code) owned += 1;
      }
    }
    if (owned >= 4) continue;

    const testHand: VirtualTile[] = [
      ...params.concealedTiles,
      { uid: -1, code },
    ];

    // Check discard win first, then self-draw (in HK/MCR self-draw adds +1)
    const discardEval = evaluateVirtualWinningHand({
      concealedTiles: testHand,
      exposedMelds: params.exposedMelds,
      bonuses: params.bonuses,
      context: {
        config: params.config,
        winnerSeatWind: params.seatWind,
        tableWind: params.tableWind,
        winMethod: 'discard',
        winningTile: code,
      },
    });

    if (discardEval.canWin && discardEval.evaluation) {
      waiting.push({
        code,
        maxScore: discardEval.evaluation.effectiveScore,
        primaryHandName: discardEval.evaluation.primaryHandName,
      });
      continue;
    }

    const zimoEval = evaluateVirtualWinningHand({
      concealedTiles: testHand,
      exposedMelds: params.exposedMelds,
      bonuses: params.bonuses,
      context: {
        config: params.config,
        winnerSeatWind: params.seatWind,
        tableWind: params.tableWind,
        winMethod: 'self_draw',
        winningTile: code,
      },
    });

    if (zimoEval.canWin && zimoEval.evaluation) {
      waiting.push({
        code,
        maxScore: zimoEval.evaluation.effectiveScore,
        primaryHandName: `${zimoEval.evaluation.primaryHandName} (Zimo)`,
      });
    }
  }

  return waiting;
}

/**
 * Given a 14-tile (or `14 - 3 * exposedMelds.length`) concealed hand on the
 * player's turn, returns a map of every unique standard tile code whose discard
 * puts the player into a valid Tenpai (ready) state, along with its waiting tiles.
 */
export function computeTenpaiDiscards(params: {
  concealedTiles: readonly VirtualTile[];
  exposedMelds: readonly VirtualMeld[];
  bonuses: readonly VirtualTile[];
  config: MahjongConfig;
  seatWind: MahjongWind;
  tableWind: MahjongWind;
}): Map<MahjongTileCode, WaitingTileInfo[]> {
  const expectedConcealed = 14 - params.exposedMelds.length * 3;
  if (params.concealedTiles.length !== expectedConcealed) {
    return new Map();
  }

  const seenCodes = new Set<MahjongTileCode>();
  const results = new Map<MahjongTileCode, WaitingTileInfo[]>();

  for (let i = 0; i < params.concealedTiles.length; i++) {
    const tile = params.concealedTiles[i];
    if (!isStandardTileCode(tile.code) || seenCodes.has(tile.code)) continue;
    seenCodes.add(tile.code);

    const remaining = [
      ...params.concealedTiles.slice(0, i),
      ...params.concealedTiles.slice(i + 1),
    ];
    const waits = computeWaitingTiles({
      ...params,
      concealedTiles: remaining,
    });
    if (waits.length > 0) {
      results.set(tile.code, waits);
    }
  }

  return results;
}
