import type {
  MahjongSeatIndex,
  MahjongTileCode,
  MahjongWind,
  VirtualClaimOptions,
  VirtualClaimType,
  VirtualMeld,
  VirtualTile,
  VirtualTileCode,
  VirtualTurnSelfActions,
} from '../../../types';
import type { VirtualClientAction } from './protocol';
import { isStandardTileCode, TILE_INDEX_BY_CODE } from './tiles';

export const BOT_PRESET_NAMES: readonly [string, string, string, string] = [
  'Mei (Bot)',
  'Ken (Bot)',
  'Lin (Bot)',
  'Kai (Bot)',
];

const WIND_CODE_BY_ID: Record<MahjongWind, MahjongTileCode> = {
  east: 'w1',
  south: 'w2',
  west: 'w3',
  north: 'w4',
};

export function createBotUid(seatIndex: MahjongSeatIndex): string {
  return `bot:seat-${seatIndex}`;
}

export function isBotUid(uid: string): boolean {
  return uid.startsWith('bot:');
}

export function getBotNameForSeat(seatIndex: MahjongSeatIndex): string {
  return BOT_PRESET_NAMES[seatIndex] ?? `Bot ${seatIndex + 1}`;
}

function isValueHonor(
  code: MahjongTileCode,
  seatWind: MahjongWind,
  tableWind: MahjongWind
): boolean {
  if (code.startsWith('d')) return true;
  return code === WIND_CODE_BY_ID[seatWind] || code === WIND_CODE_BY_ID[tableWind];
}

function buildHandCounts(hand: readonly VirtualTile[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const t of hand) {
    if (!isStandardTileCode(t.code)) continue;
    const idx = TILE_INDEX_BY_CODE[t.code];
    if (idx !== undefined) counts[idx] += 1;
  }
  return counts;
}

/**
 * Scores how valuable a tile is to keep in the concealed hand.
 * Lower score = better candidate to discard.
 */
function scoreTileKeepValue(
  code: MahjongTileCode,
  counts: readonly number[],
  seatWind: MahjongWind,
  tableWind: MahjongWind
): number {
  const idx = TILE_INDEX_BY_CODE[code];
  if (idx === undefined) return 0;

  const sameCount = counts[idx];
  const isHonor = idx >= 27;
  const valueHonor = isHonor && isValueHonor(code, seatWind, tableWind);

  let score = 0;

  // Triplet or quad in hand
  if (sameCount >= 3) {
    score += valueHonor ? 36 : 30;
  } else if (sameCount === 2) {
    score += valueHonor ? 22 : 16;
  } else if (valueHonor) {
    // Isolated value honor kept slightly longer than non-value winds
    score += 2;
  }

  // Numbered suit connectivity (indices 0..26, 9 per suit)
  if (!isHonor) {
    const suitBase = Math.floor(idx / 9) * 9;
    const rankOffset = idx - suitBase; // 0..8 representing ranks 1..9

    const hasM2 = rankOffset >= 2 && counts[idx - 2] > 0;
    const hasM1 = rankOffset >= 1 && counts[idx - 1] > 0;
    const hasP1 = rankOffset <= 7 && counts[idx + 1] > 0;
    const hasP2 = rankOffset <= 6 && counts[idx + 2] > 0;

    // Complete sequence involvement
    if ((hasM1 && hasP1) || (hasM2 && hasM1) || (hasP1 && hasP2)) {
      score += 24;
    } else if (hasM1 || hasP1) {
      // Open-ended or edge proto-sequence
      score += 11;
    } else if (hasM2 || hasP2) {
      // Inside/gutshot proto-sequence
      score += 5;
    }

    // Middle tiles (3..7) connect in more directions than terminals (1, 9)
    if (rankOffset >= 2 && rankOffset <= 6) {
      score += 3;
    } else if (rankOffset === 1 || rankOffset === 7) {
      score += 1;
    }
  }

  return score;
}

/**
 * Selects a tile from the bot's concealed hand to discard.
 */
export function chooseBotDiscardTile(params: {
  hand: readonly VirtualTile[];
  seatWind: MahjongWind;
  tableWind: MahjongWind;
}): VirtualTile {
  const { hand, seatWind, tableWind } = params;
  if (hand.length <= 1) return hand[0];

  const counts = buildHandCounts(hand);
  let bestTile = hand[hand.length - 1];
  let lowestScore = Number.POSITIVE_INFINITY;

  for (const tile of hand) {
    const score = isStandardTileCode(tile.code)
      ? scoreTileKeepValue(tile.code, counts, seatWind, tableWind)
      : -10;
    if (score < lowestScore) {
      lowestScore = score;
      bestTile = tile;
    }
  }

  return bestTile;
}

/**
 * Decides what action a bot should take during its own discard turn.
 */
export function chooseBotTurnAction(params: {
  hand: readonly VirtualTile[];
  seatWind: MahjongWind;
  tableWind: MahjongWind;
  selfActions: VirtualTurnSelfActions;
  wallRemaining: number;
}): VirtualClientAction {
  const { hand, seatWind, tableWind, selfActions, wallRemaining } = params;

  if (selfActions.canSelfDrawHu) {
    return { type: 'self_draw_hu' };
  }

  if (wallRemaining > 4 && selfActions.concealedKongCodes.length > 0) {
    return { type: 'concealed_kong', tileCode: selfActions.concealedKongCodes[0] };
  }

  if (wallRemaining > 4 && selfActions.addedKongCodes.length > 0) {
    return { type: 'added_kong', tileCode: selfActions.addedKongCodes[0] };
  }

  const tile = chooseBotDiscardTile({ hand, seatWind, tableWind });
  return { type: 'discard', tileUid: tile.uid };
}

/**
 * Decides whether a bot should claim (Hu / Kong / Pong / Chow) or Pass on a discard / rob-kong.
 */
export function chooseBotClaimAction(params: {
  hand: readonly VirtualTile[];
  melds: readonly VirtualMeld[];
  seatWind: MahjongWind;
  tableWind: MahjongWind;
  discardCode: VirtualTileCode;
  options: VirtualClaimOptions;
  wallRemaining: number;
}): { claimType: VirtualClaimType; chowTileUids?: [number, number] } {
  const {
    hand,
    melds,
    seatWind,
    tableWind,
    discardCode,
    options,
    wallRemaining,
  } = params;

  // Always take a legal win!
  if (options.canHu) {
    return { claimType: 'hu' };
  }

  // Claim exposed Kong when plenty of wall remains
  if (options.canKong && wallRemaining > 4) {
    return { claimType: 'kong' };
  }

  // Claim Pong on value honors always, or on numbered tiles when hand is not over-exposed
  if (options.canPong && isStandardTileCode(discardCode)) {
    if (isValueHonor(discardCode, seatWind, tableWind)) {
      return { claimType: 'pong' };
    }
    if (melds.length < 2) {
      return { claimType: 'pong' };
    }
  }

  // Selectively Chow when bot has < 2 exposed melds and the chow uses non-paired loose tiles
  if (options.chowOptions.length > 0 && melds.length < 2) {
    const counts = buildHandCounts(hand);
    const cleanOpt = options.chowOptions.find((opt) => {
      const i1 = TILE_INDEX_BY_CODE[opt.tiles[0]];
      const i2 = TILE_INDEX_BY_CODE[opt.tiles[1]];
      return (counts[i1] ?? 0) === 1 && (counts[i2] ?? 0) === 1;
    });
    if (cleanOpt) {
      return { claimType: 'chow', chowTileUids: cleanOpt.tileUids };
    }
  }

  return { claimType: 'pass' };
}
