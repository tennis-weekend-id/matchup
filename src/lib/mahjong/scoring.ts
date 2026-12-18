import {
  getPatternById,
  getScoreUnitLabel,
} from './catalog';
import type {
  MahjongBreakdownItem,
  MahjongConfig,
  MahjongHkScaleMode,
  MahjongInstantKind,
  MahjongSeatIndex,
  MahjongWinMethod,
  MahjongWinSelection,
  MahjongWind,
} from '../../types';

/**
 * Traditional Hong Kong Old Style half-spicy (半辣上) unit table.
 * Doubles up to 4 Fan, then alternates +50% and x2:
 * 0->1, 1->2, 2->4, 3->8, 4->16, 5->24, 6->32, 7->48, 8->64, 9->96, 10->128, 11->192, 12->256, 13->384
 */
const HK_HALF_SPICY_UNITS: readonly number[] = [
  1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384,
];

export function isZeroSumDeltas(
  deltas: readonly [number, number, number, number]
): boolean {
  return (
    deltas.length === 4 &&
    deltas.every((n) => Number.isInteger(n)) &&
    deltas[0] + deltas[1] + deltas[2] + deltas[3] === 0
  );
}

export function computeBasePoints(
  effectiveScore: number,
  config: Pick<MahjongConfig, 'variant' | 'maxCap' | 'hkScaleMode' | 'pointMultiplier'>
): number {
  const cap = Math.max(0, Math.min(13, Math.trunc(config.maxCap)));
  const clamped = Math.max(0, Math.min(cap, Math.floor(effectiveScore)));
  const mult = Math.max(1, Math.trunc(config.pointMultiplier || 1));

  if (config.variant === 'hongkong') {
    const scale: MahjongHkScaleMode = config.hkScaleMode ?? 'half_spicy';
    const rawUnit =
      scale === 'half_spicy'
        ? HK_HALF_SPICY_UNITS[clamped] ?? Math.pow(2, clamped)
        : Math.pow(2, clamped);
    return rawUnit * mult;
  }

  return Math.pow(2, clamped) * mult;
}

export interface HandEvaluationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  breakdown: MahjongBreakdownItem[];
  primaryHandName: string;
  primaryIsLimit: boolean;
  calculatedScore: number;
  effectiveScore: number;
  capped: boolean;
}

export function evaluateMahjongHand(
  selection: MahjongWinSelection,
  config: MahjongConfig,
  context: {
    winMethod: MahjongWinMethod;
    winnerSeatWind: MahjongWind;
    tableWind: MahjongWind;
  }
): HandEvaluationResult {
  const variant = config.variant;
  const unit = getScoreUnitLabel(variant);
  const errors: string[] = [];
  const warnings: string[] = [];
  const breakdown: MahjongBreakdownItem[] = [];

  const primary = getPatternById(variant, selection.primaryHandId);
  if (!primary || (primary.category !== 'base' && primary.category !== 'limit')) {
    return {
      valid: false,
      errors: ['Select a valid winning hand.'],
      warnings: [],
      breakdown: [],
      primaryHandName: 'Unknown Hand',
      primaryIsLimit: false,
      calculatedScore: 0,
      effectiveScore: 0,
      capped: false,
    };
  }

  const primaryIsLimit = primary.category === 'limit';
  const isSelfDraw = context.winMethod === 'self_draw';

  // SG Ping Hu check: invalid if any bonus tile (flower/season/animal) is present
  const hasBonusTiles =
    selection.seatFlower ||
    selection.seatSeason ||
    selection.flowerSets > 0 ||
    (variant === 'singapore' &&
      (selection.animals > 0 || selection.animalPairs > 0));

  if (variant === 'singapore' && primary.id === 'pingHu' && hasBonusTiles) {
    errors.push(
      'Ping Hu (Zero Flowers) cannot include flowers, seasons, or animals — choose All Chow instead.'
    );
  }

  // Primary hand value (SG Seven Pairs upgrades to 4 Tai on self-draw)
  let primaryValue = primary.value;
  let primaryLabel = primary.name;
  let primaryZh = primary.zh;
  if (
    variant === 'singapore' &&
    primary.id === 'sevenPairs' &&
    isSelfDraw &&
    primary.selfDrawValue !== undefined
  ) {
    primaryValue = primary.selfDrawValue;
    primaryLabel = 'Seven Pairs (Self-Draw)';
    primaryZh = '七对子 自摸';
  }

  if (primaryValue > 0 || primary.id === 'chicken') {
    breakdown.push({
      id: primary.id,
      label: primaryLabel,
      zh: primaryZh,
      value: primaryValue,
    });
  }

  // Suit stacking (only allowed with base hands, never with limit hands)
  if (!primaryIsLimit && selection.suitId !== 'none') {
    const suitDef = getPatternById(variant, selection.suitId);
    if (suitDef) {
      breakdown.push({
        id: suitDef.id,
        label: suitDef.name,
        zh: suitDef.zh,
        value: suitDef.value,
      });
    }
  } else if (primaryIsLimit && selection.suitId !== 'none') {
    warnings.push('Suit bonus does not stack with a Limit hand.');
  }

  // HK automatic Self-Draw (+1 Fan)
  if (variant === 'hongkong' && isSelfDraw && !primaryIsLimit) {
    const zimo = getPatternById('hongkong', 'selfDraw');
    if (zimo) {
      breakdown.push({
        id: zimo.id,
        label: zimo.name,
        zh: zimo.zh,
        value: zimo.value,
      });
    }
  }

  const pushFlag = (id: string, active: boolean) => {
    if (!active) return;
    const def = getPatternById(variant, id);
    if (!def || def.value <= 0) return;
    breakdown.push({
      id: def.id,
      label: def.name,
      zh: def.zh,
      value: def.value,
    });
  };

  const pushCount = (id: string, rawCount: number) => {
    const def = getPatternById(variant, id);
    if (!def || def.value <= 0) return;
    const max = def.maxCount ?? 4;
    const count = Math.max(0, Math.min(max, Math.trunc(rawCount || 0)));
    if (count <= 0) return;
    breakdown.push({
      id: def.id,
      label: count > 1 ? `${def.name} ×${count}` : def.name,
      zh: count > 1 ? `${def.zh} ×${count}` : def.zh,
      value: def.value * count,
    });
  };

  // Additive sets & honors
  // In HK, Small Three Dragons (5 Fan) already includes the 2 dragon pongs.
  if (!(variant === 'hongkong' && primary.id === 'smallDragons')) {
    pushCount('dragonPung', selection.dragonPongs);
  }

  const isDoubleWind = context.winnerSeatWind === context.tableWind;
  if (selection.seatWindPong && selection.roundWindPong && isDoubleWind) {
    const seatDef = getPatternById(variant, 'seatWind');
    const roundDef = getPatternById(variant, 'roundWind');
    if (config.doubleWindMode === '1x') {
      breakdown.push({
        id: 'doubleWind',
        label: 'Double Wind Pong (1× rule)',
        zh: '双风刻',
        value: seatDef?.value ?? 1,
      });
    } else {
      if (seatDef) {
        breakdown.push({
          id: seatDef.id,
          label: seatDef.name,
          zh: seatDef.zh,
          value: seatDef.value,
        });
      }
      if (roundDef) {
        breakdown.push({
          id: roundDef.id,
          label: roundDef.name,
          zh: roundDef.zh,
          value: roundDef.value,
        });
      }
    }
  } else {
    pushFlag('seatWind', selection.seatWindPong);
    pushFlag('roundWind', selection.roundWindPong);
  }

  pushFlag('concealed', selection.concealedHand);
  if (variant === 'singapore') {
    pushFlag('pureStraight', selection.pureStraight);
    pushCount('kong', selection.kongsInHand);
    pushFlag('smallDragons', selection.smallDragons);
    pushFlag('smallWinds', selection.smallWinds);
  }

  // Flowers & Animals
  if (variant === 'hongkong' && selection.noFlowers) {
    if (selection.seatFlower || selection.seatSeason || selection.flowerSets > 0) {
      errors.push('No Flowers bonus cannot be combined with flower/season bonuses.');
    } else {
      pushFlag('noFlowers', true);
    }
  }
  pushFlag('flower', selection.seatFlower);
  pushFlag('season', selection.seatSeason);
  pushCount('flowerSet', selection.flowerSets);
  if (variant === 'singapore') {
    pushCount('animal', selection.animals);
    pushCount('animalPair', selection.animalPairs);
  }

  // Win circumstances
  pushFlag('kongWin', selection.kongWin);
  pushFlag('lastTile', selection.lastTile);
  pushFlag('robKong', selection.robKong);

  const calculatedScore = breakdown.reduce((sum, item) => sum + item.value, 0);
  const cap = Math.max(0, Math.min(13, Math.trunc(config.maxCap)));
  const effectiveScore = Math.min(calculatedScore, cap);
  const capped = calculatedScore > cap;

  const minReq = Math.max(0, Math.trunc(config.minScore));
  if (calculatedScore < minReq) {
    errors.push(
      `Minimum ${minReq} ${unit} required (current hand is ${calculatedScore} ${unit}). Enable Chicken Hand (0 min) in meet rules or override final ${unit}.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    breakdown,
    primaryHandName: primaryLabel,
    primaryIsLimit,
    calculatedScore,
    effectiveScore,
    capped,
  };
}

export function computeWinDeltas(params: {
  winnerSeat: MahjongSeatIndex;
  winMethod: MahjongWinMethod;
  shooterSeat?: MahjongSeatIndex | null;
  baoSeat?: MahjongSeatIndex | null;
  effectiveScore: number;
  config: MahjongConfig;
}): {
  deltas: [number, number, number, number];
  basePoints: number;
} {
  const { winnerSeat, winMethod, shooterSeat, baoSeat, effectiveScore, config } =
    params;
  const base = computeBasePoints(effectiveScore, config);
  const deltas: [number, number, number, number] = [0, 0, 0, 0];

  const isHkFullShooter =
    config.variant === 'hongkong' &&
    (config.hkPayoutMode ?? 'full_shooter') === 'full_shooter';

  if (winMethod === 'bao') {
    if (
      baoSeat === undefined ||
      baoSeat === null ||
      baoSeat === winnerSeat
    ) {
      throw new Error('Select a responsible player (other than winner) for Pay-All.');
    }
    const mult = isHkFullShooter
      ? 3
      : Math.max(1, Math.trunc(config.baoMultiplier || 6));
    const amount = mult * base;
    deltas[baoSeat] = -amount;
    deltas[winnerSeat] = amount;
    return { deltas, basePoints: base };
  }

  if (winMethod === 'self_draw') {
    const eachPays = isHkFullShooter ? base : 2 * base;
    for (let i = 0; i < 4; i++) {
      if (i === winnerSeat) continue;
      deltas[i] = -eachPays;
    }
    deltas[winnerSeat] = eachPays * 3;
    return { deltas, basePoints: base };
  }

  // Discard win
  if (
    shooterSeat === undefined ||
    shooterSeat === null ||
    shooterSeat === winnerSeat
  ) {
    throw new Error('Select the discarder (other than winner) for a discard win.');
  }

  if (isHkFullShooter) {
    // Full-shooter (全銃): only the discarder pays (2x unit)
    const total = 2 * base;
    deltas[shooterSeat] = -total;
    deltas[winnerSeat] = total;
    return { deltas, basePoints: base };
  }

  // Half-shooter (SG standard & HK half-shooter option): shooter 2x, others 1x
  for (let i = 0; i < 4; i++) {
    if (i === winnerSeat) continue;
    deltas[i] = i === shooterSeat ? -2 * base : -base;
  }
  deltas[winnerSeat] = 4 * base;
  return { deltas, basePoints: base };
}

export function computeInstantDeltas(params: {
  kind: MahjongInstantKind;
  receiverSeat: MahjongSeatIndex;
  payerSeat?: MahjongSeatIndex | null;
  fromDeal?: boolean;
  config: MahjongConfig;
}): {
  deltas: [number, number, number, number];
  unitAmount: number;
} {
  const { kind, receiverSeat, payerSeat, fromDeal, config } = params;
  const mult = Math.max(1, Math.trunc(config.pointMultiplier || 1));
  const rawBase = Math.max(1, Math.trunc(config.instantPayouts[kind] || 2));
  const doubled =
    Boolean(fromDeal) && (kind === 'flowerPair' || kind === 'animalPair');
  const unitAmount = rawBase * (doubled ? 2 : 1) * mult;

  const deltas: [number, number, number, number] = [0, 0, 0, 0];

  if (
    kind === 'exposedKong' &&
    payerSeat !== undefined &&
    payerSeat !== null
  ) {
    if (payerSeat === receiverSeat) {
      throw new Error('Payer must be a different player than the Kong receiver.');
    }
    const total = unitAmount * 3;
    deltas[payerSeat] = -total;
    deltas[receiverSeat] = total;
    return { deltas, unitAmount };
  }

  for (let i = 0; i < 4; i++) {
    if (i === receiverSeat) continue;
    deltas[i] = -unitAmount;
  }
  deltas[receiverSeat] = unitAmount * 3;
  return { deltas, unitAmount };
}
