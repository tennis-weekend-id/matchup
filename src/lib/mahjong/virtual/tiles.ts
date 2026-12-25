import { WIND_BY_ID } from '../catalog';
import { TILE_META_BY_CODE } from '../tileDetector';
import type {
  MahjongTileCode,
  MahjongVariant,
  MahjongWind,
  VirtualBonusTileCode,
  VirtualTile,
  VirtualTileCode,
} from '../../../types';

export const STANDARD_TILE_CODES: readonly MahjongTileCode[] = [
  'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9',
  'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9',
  's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9',
  'w1', 'w2', 'w3', 'w4',
  'd1', 'd2', 'd3',
] as const;

export const FLOWER_TILE_CODES: readonly VirtualBonusTileCode[] = [
  'f1', 'f2', 'f3', 'f4',
] as const;

export const SEASON_TILE_CODES: readonly VirtualBonusTileCode[] = [
  'q1', 'q2', 'q3', 'q4',
] as const;

export const ALL_BONUS_TILE_CODES: readonly VirtualBonusTileCode[] = [
  ...FLOWER_TILE_CODES,
  ...SEASON_TILE_CODES,
] as const;

export const TILE_INDEX_BY_CODE: Record<MahjongTileCode, number> =
  Object.fromEntries(
    STANDARD_TILE_CODES.map((code, idx) => [code, idx])
  ) as Record<MahjongTileCode, number>;

export interface BonusTileMeta {
  code: VirtualBonusTileCode;
  kind: 'flower' | 'season';
  number: 1 | 2 | 3 | 4;
  zh: string;
  label: string;
  shortLabel: string;
}

export const BONUS_TILE_META: Record<VirtualBonusTileCode, BonusTileMeta> = {
  f1: { code: 'f1', kind: 'flower', number: 1, zh: '梅', label: 'Plum (#1)', shortLabel: 'F1' },
  f2: { code: 'f2', kind: 'flower', number: 2, zh: '兰', label: 'Orchid (#2)', shortLabel: 'F2' },
  f3: { code: 'f3', kind: 'flower', number: 3, zh: '菊', label: 'Chrysanthemum (#3)', shortLabel: 'F3' },
  f4: { code: 'f4', kind: 'flower', number: 4, zh: '竹', label: 'Bamboo (#4)', shortLabel: 'F4' },
  q1: { code: 'q1', kind: 'season', number: 1, zh: '春', label: 'Spring (#1)', shortLabel: 'S1' },
  q2: { code: 'q2', kind: 'season', number: 2, zh: '夏', label: 'Summer (#2)', shortLabel: 'S2' },
  q3: { code: 'q3', kind: 'season', number: 3, zh: '秋', label: 'Autumn (#3)', shortLabel: 'S3' },
  q4: { code: 'q4', kind: 'season', number: 4, zh: '冬', label: 'Winter (#4)', shortLabel: 'S4' },
};

const SORT_ORDER_MAP: Record<VirtualTileCode, number> = {
  m1: 101, m2: 102, m3: 103, m4: 104, m5: 105, m6: 106, m7: 107, m8: 108, m9: 109,
  p1: 201, p2: 202, p3: 203, p4: 204, p5: 205, p6: 206, p7: 207, p8: 208, p9: 209,
  s1: 301, s2: 302, s3: 303, s4: 304, s5: 305, s6: 306, s7: 307, s8: 308, s9: 309,
  w1: 401, w2: 402, w3: 403, w4: 404,
  d1: 501, d2: 502, d3: 503,
  f1: 601, f2: 602, f3: 603, f4: 604,
  q1: 701, q2: 702, q3: 703, q4: 704,
};

export function isFlowerTileCode(code: VirtualTileCode): code is 'f1' | 'f2' | 'f3' | 'f4' {
  return code === 'f1' || code === 'f2' || code === 'f3' || code === 'f4';
}

export function isSeasonTileCode(code: VirtualTileCode): code is 'q1' | 'q2' | 'q3' | 'q4' {
  return code === 'q1' || code === 'q2' || code === 'q3' || code === 'q4';
}

export function isBonusTileCode(code: VirtualTileCode): code is VirtualBonusTileCode {
  return isFlowerTileCode(code) || isSeasonTileCode(code);
}

export function isStandardTileCode(code: VirtualTileCode): code is MahjongTileCode {
  return !isBonusTileCode(code);
}

export function getVirtualTileOrder(code: VirtualTileCode): number {
  return SORT_ORDER_MAP[code] ?? 999;
}

export function sortVirtualTiles(tiles: readonly VirtualTile[]): VirtualTile[] {
  return [...tiles].sort(
    (a, b) =>
      getVirtualTileOrder(a.code) - getVirtualTileOrder(b.code) || a.uid - b.uid
  );
}

/**
 * Orders a player's concealed hand for display:
 * - When `mergeDrawnIntoSort` is false (default on draw), sorts the existing tiles
 *   and keeps the newly drawn tile separated at the far right.
 * - When `mergeDrawnIntoSort` is true (user clicked Sort), slots the newly drawn
 *   tile directly into its sorted position for easier hand planning.
 */
export function orderHandForDisplay(
  hand: readonly VirtualTile[],
  drawnTileUid: number | null,
  mergeDrawnIntoSort: boolean
): VirtualTile[] {
  if (mergeDrawnIntoSort || drawnTileUid === null) {
    return sortVirtualTiles(hand);
  }
  const drawn = hand.find((t) => t.uid === drawnTileUid);
  if (!drawn) {
    return sortVirtualTiles(hand);
  }
  const rest = hand.filter((t) => t.uid !== drawn.uid);
  return [...sortVirtualTiles(rest), drawn];
}

export function formatVirtualTileLabel(code: VirtualTileCode): string {
  if (isBonusTileCode(code)) {
    return BONUS_TILE_META[code].zh;
  }
  return TILE_META_BY_CODE[code]?.zh ?? code;
}

export function formatVirtualTileShortIndex(code: VirtualTileCode): string {
  if (isBonusTileCode(code)) {
    return BONUS_TILE_META[code].shortLabel;
  }
  const meta = TILE_META_BY_CODE[code];
  if (!meta) return code.toUpperCase();
  if (meta.suit === 'm') return `${meta.rank}W`;
  if (meta.suit === 'p') return `${meta.rank}D`;
  if (meta.suit === 's') return `${meta.rank}B`;
  if (meta.suit === 'w') return ['E', 'S', 'W', 'N'][meta.rank - 1] ?? 'W';
  return ['R', 'G', 'Wh'][meta.rank - 1] ?? 'D';
}

/**
 * Creates the standard 144-tile Mahjong deck used across SG, HK, and MCR
 * virtual games (136 base tiles + 4 Flowers + 4 Seasons; no Animal tiles).
 */
export function createVirtualDeck(): VirtualTile[] {
  const deck: VirtualTile[] = [];
  let uid = 0;

  for (const code of STANDARD_TILE_CODES) {
    for (let copy = 0; copy < 4; copy++) {
      deck.push({ uid: uid++, code });
    }
  }

  for (const bonusCode of ALL_BONUS_TILE_CODES) {
    deck.push({ uid: uid++, code: bonusCode });
  }

  return deck;
}

/**
 * Standard dead-wall reserve count by variant:
 * - Singapore: 15 tiles reserved at the tail of the wall
 * - Hong Kong: 14 tiles reserved
 * - Chinese Official MCR: 0 tiles reserved (play until the final tile)
 */
export function getDeadWallReserveCount(variant: MahjongVariant): number {
  if (variant === 'mcr') return 0;
  if (variant === 'hongkong') return 14;
  return 15;
}

function defaultRandomUint32(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0];
  }
  return Math.floor(Math.random() * 0x100000000);
}

/**
 * Unbiased Fisher-Yates shuffle. Accepts an optional deterministic RNG
 * returning an unsigned 32-bit integer (or float in [0,1)) for unit testing.
 */
export function shuffleVirtualTiles(
  tiles: readonly VirtualTile[],
  nextRand: () => number = defaultRandomUint32
): VirtualTile[] {
  const result = tiles.map((t) => ({ ...t }));
  for (let i = result.length - 1; i > 0; i--) {
    const raw = nextRand();
    const j =
      raw >= 0 && raw < 1
        ? Math.floor(raw * (i + 1))
        : Math.abs(Math.trunc(raw)) % (i + 1);
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Extracts numeric flower (1..4) and season (1..4) arrays from exposed bonus tiles.
 */
export function splitBonusTiles(bonuses: readonly VirtualTile[]): {
  flowers: number[];
  seasons: number[];
} {
  const flowers: number[] = [];
  const seasons: number[] = [];
  for (const tile of bonuses) {
    if (!isBonusTileCode(tile.code)) continue;
    const meta = BONUS_TILE_META[tile.code];
    if (meta.kind === 'flower') flowers.push(meta.number);
    else seasons.push(meta.number);
  }
  flowers.sort((a, b) => a - b);
  seasons.sort((a, b) => a - b);
  return { flowers, seasons };
}

/**
 * Returns true when `code` is a flower or season tile whose number (1–4) matches
 * the player's seat wind (East=#1, South=#2, West=#3, North=#4) under SG/HK rules.
 * Always returns false for MCR, where every flower/season scores +1 Pt regardless of seat.
 */
export function isSeatMatchedBonusTile(
  code: VirtualTileCode,
  seatWind: MahjongWind,
  variant: MahjongVariant = 'singapore'
): boolean {
  if (variant === 'mcr' || !isBonusTileCode(code)) return false;
  return BONUS_TILE_META[code].number === WIND_BY_ID[seatWind].flowerNum;
}

/**
 * Formats a concise human-readable tooltip explaining whether a bonus flower/season
 * tile matches the owning player's seat wind.
 */
export function getBonusTileTooltip(
  code: VirtualTileCode,
  seatWind: MahjongWind,
  variant: MahjongVariant,
  unitLabel: string
): string {
  if (!isBonusTileCode(code)) {
    return formatVirtualTileLabel(code);
  }
  const meta = BONUS_TILE_META[code];
  const kindLabel = meta.kind === 'flower' ? 'Flower' : 'Season';
  if (variant === 'mcr') {
    return `${meta.zh} ${meta.label} — Bonus ${kindLabel} (+1 ${unitLabel})`;
  }
  const windMeta = WIND_BY_ID[seatWind];
  if (meta.number === windMeta.flowerNum) {
    return `${meta.zh} ${meta.label} — Matched ${windMeta.label} Seat ${kindLabel} (+1 ${unitLabel})`;
  }
  return `${meta.zh} ${meta.label} — Off-seat ${meta.kind} (${windMeta.label} = #${windMeta.flowerNum})`;
}
