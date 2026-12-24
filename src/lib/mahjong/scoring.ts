import {
  MCR_KNITTED_HAND_IDS,
  canCombineWithAllChow,
  getPatternById,
  getScoreUnitLabel,
  normalizeWinSelection,
} from './catalog';
import type {
  MahjongBreakdownItem,
  MahjongConfig,
  MahjongEvent,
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
  const mult = Math.max(1, Math.trunc(config.pointMultiplier || 1));

  if (config.variant === 'mcr') {
    const rawCap = Math.max(0, Math.trunc(config.maxCap || 0));
    const fan =
      rawCap > 0
        ? Math.max(0, Math.min(rawCap, Math.floor(effectiveScore)))
        : Math.max(0, Math.floor(effectiveScore));
    // Official MCR base payment = Fan + 8
    return (fan + 8) * mult;
  }

  const cap = Math.max(0, Math.min(13, Math.trunc(config.maxCap)));
  const clamped = Math.max(0, Math.min(cap, Math.floor(effectiveScore)));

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

const MCR_UNRELATED_KNITTED_IDS = new Set([
  'lesserHonorsKnitted',
  'greaterHonorsKnitted',
]);

const MCR_IMPLIED_CONCEALED_IDS = new Set([
  'lesserHonorsKnitted',
  'greaterHonorsKnitted',
  'sevenPairs',
  'sevenShiftedPairs',
  'thirteen',
  'nineGates',
  'fourConcealed',
]);

const MCR_IMPLIED_NO_HONORS_PRIMARY_IDS = new Set([
  'allEvenPungs',
  'lowerTiles',
  'middleTiles',
  'upperTiles',
  'allTerminals',
  'pureTerminalChows',
  'nineGates',
  'sevenShiftedPairs',
]);

const GENERIC_PLACEHOLDER_BREAKDOWN_IDS = new Set(['chicken', 'standardMcr']);

const GENERIC_HAND_NAME_PATTERNS = new Set([
  'chicken hand',
  'base hand',
  'base hand / chicken hand',
  'basehand / chicken hand',
  'basehand/chicken hand',
  'base hand/chicken hand',
  'none / standard hand',
  'standard hand',
  'standard / composite hand',
  'winning hand',
  'win',
  'hand',
]);

function isGenericMahjongHandName(name?: string | null): boolean {
  if (!name) return true;
  const normalized = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return true;
  return (
    GENERIC_HAND_NAME_PATTERNS.has(normalized) ||
    normalized.includes('base hand') ||
    normalized.includes('basehand')
  );
}

/**
 * Returns the scoring breakdown items for a winning hand while omitting
 * redundant +0 placeholder entries (e.g. legacy Chicken Hand +0) whenever
 * positive-value scoring items are present.
 */
export function getEffectiveMahjongBreakdown(
  source:
    | Pick<MahjongEvent, 'breakdown'>
    | readonly MahjongBreakdownItem[]
    | null
    | undefined
): MahjongBreakdownItem[] {
  const raw: readonly MahjongBreakdownItem[] = Array.isArray(source)
    ? source
    : (source as Pick<MahjongEvent, 'breakdown'> | null | undefined)
        ?.breakdown ?? [];
  if (raw.length === 0) return [];
  const hasPositive = raw.some((item) => item.value > 0);
  if (!hasPositive) return [...raw];
  return raw.filter(
    (item) =>
      !(item.value === 0 && GENERIC_PLACEHOLDER_BREAKDOWN_IDS.has(item.id))
  );
}

/**
 * Normalizes verbose pattern labels (such as romanized flush names) for concise
 * display in standings, PDFs, and WhatsApp exports.
 */
export function formatMahjongBreakdownItemLabel(
  item: Pick<MahjongBreakdownItem, 'id' | 'label'>
): string {
  if (item.id === 'halfColour') return 'Half Flush';
  if (item.id === 'fullColour') return 'Full Flush';
  return item.label;
}

/**
 * Formats a winning hand's effective breakdown/bonuses into a readable summary
 * string (e.g. "Half Flush +2, Dragon Pong / Kong +1, Matched Seat Flower +1").
 */
export function formatMahjongBreakdownSummary(
  source:
    | Pick<MahjongEvent, 'breakdown'>
    | readonly MahjongBreakdownItem[]
    | null
    | undefined,
  separator = ', '
): string {
  const items = getEffectiveMahjongBreakdown(source);
  if (items.length === 0) return '';
  return items
    .map((item) => `${formatMahjongBreakdownItemLabel(item)} +${item.value}`)
    .join(separator);
}

/**
 * Resolves the true winning hand display name for both newly recorded and
 * legacy saved events (upgrading generic names like "Base Hand / Chicken Hand"
 * or "Chicken Hand" when Flush, All Chow, or bonuses were scored).
 */
export function resolveMahjongWinHandName(
  event: Pick<
    MahjongEvent,
    | 'primaryHandName'
    | 'breakdown'
    | 'selection'
    | 'effectiveScore'
    | 'calculatedScore'
  >
): string {
  const effectiveBreakdown = getEffectiveMahjongBreakdown(event);
  const hasPositiveBreakdown = effectiveBreakdown.some((b) => b.value > 0);
  const storedName = event.primaryHandName?.trim() || '';

  const suitFromBreakdown = effectiveBreakdown.find(
    (b) => b.id === 'halfColour' || b.id === 'fullColour'
  );
  const suitLabel =
    getShortSuitLabel(event.selection?.suitId ?? 'none') ??
    (suitFromBreakdown
      ? formatMahjongBreakdownItemLabel(suitFromBreakdown)
      : null);

  const allChowFromBreakdown = effectiveBreakdown.find(
    (b) => b.id === 'allChow' || b.id === 'allChowsBonus'
  );
  const hasAllChow = Boolean(allChowFromBreakdown || event.selection?.allChow);
  const allChowStandaloneLabel = allChowFromBreakdown?.label ?? 'All Chow';
  const allChowCombinedLabel =
    allChowFromBreakdown?.label === 'All Chows' ? 'All Chows' : 'All Chow';

  if (storedName && !isGenericMahjongHandName(storedName)) {
    if (
      suitLabel &&
      !storedName.toLowerCase().includes('flush') &&
      !storedName.toLowerCase().includes(suitLabel.toLowerCase())
    ) {
      return `${suitLabel} · ${storedName}`;
    }
    return storedName;
  }

  if (suitLabel && hasAllChow) {
    return `${suitLabel} · ${allChowCombinedLabel}`;
  }
  if (suitLabel) {
    return suitLabel;
  }
  if (hasAllChow) {
    return allChowStandaloneLabel;
  }
  if (hasPositiveBreakdown) {
    const topItem = [...effectiveBreakdown].sort((a, b) => b.value - a.value)[0];
    if (topItem) {
      return formatMahjongBreakdownItemLabel(topItem);
    }
  }

  const score = event.effectiveScore ?? event.calculatedScore ?? 0;
  if (score === 0) return 'Chicken Hand';
  return storedName || 'Winning Hand';
}

function getShortSuitLabel(
  suitId: 'none' | 'halfColour' | 'fullColour'
): string | null {
  if (suitId === 'halfColour') return 'Half Flush';
  if (suitId === 'fullColour') return 'Full Flush';
  return null;
}

function evaluateMcrHand(
  rawSelection: MahjongWinSelection,
  config: MahjongConfig,
  context: {
    winMethod: MahjongWinMethod;
    winnerSeatWind: MahjongWind;
    tableWind: MahjongWind;
  }
): HandEvaluationResult {
  const selection = normalizeWinSelection('mcr', rawSelection);
  const errors: string[] = [];
  const warnings: string[] = [];
  const breakdown: MahjongBreakdownItem[] = [];

  const primary = getPatternById('mcr', selection.primaryHandId);
  if (!primary || (primary.category !== 'base' && primary.category !== 'limit')) {
    return {
      valid: false,
      errors: ['Select a valid MCR winning hand.'],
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
  const isKnitted = MCR_KNITTED_HAND_IDS.has(primary.id);
  const isUnrelatedKnitted = MCR_UNRELATED_KNITTED_IDS.has(primary.id);
  const hasAllChow = Boolean(selection.allChow);
  const allChowAllowed = canCombineWithAllChow('mcr', primary.id);
  const flowerPoints = Math.max(0, Math.min(8, Math.trunc(selection.flowersCount ?? 0)));
  const extraIds = Array.from(new Set(selection.mcrExtraFans ?? []));

  // Official MCR Chicken Hand (无番和 — 8 Pts): valid ONLY when 0 points from all other fans (flowers allowed)
  if (primary.id === 'chicken') {
    const hasOtherFans =
      isSelfDraw ||
      hasAllChow ||
      selection.suitId !== 'none' ||
      selection.dragonPongs > 0 ||
      selection.seatWindPong ||
      selection.roundWindPong ||
      selection.concealedHand ||
      selection.pureStraight ||
      selection.kongWin ||
      selection.lastTile ||
      selection.robKong ||
      extraIds.length > 0;

    if (isSelfDraw) {
      errors.push(
        'Chicken Hand (无番和) cannot be won by Self-Draw — Self-Draw itself scores 1 Pt. Select Standard / Composite Hand instead.'
      );
    } else if (hasOtherFans) {
      errors.push(
        'Chicken Hand (无番和) applies only when no other fans (except flowers) are present — select Standard / Composite Hand instead.'
      );
    }

    breakdown.push({
      id: primary.id,
      label: primary.name,
      zh: primary.zh,
      value: primary.value,
    });
  } else {
    if (primary.value > 0) {
      breakdown.push({
        id: primary.id,
        label: primary.name,
        zh: primary.zh,
        value: primary.value,
      });
    }

    // Suit stacking (disallowed for knitted hands and 64-88 Pt limit hands)
    if (!primaryIsLimit && !isKnitted && selection.suitId !== 'none') {
      const suitDef = getPatternById('mcr', selection.suitId);
      if (suitDef) {
        breakdown.push({
          id: suitDef.id,
          label: suitDef.name,
          zh: suitDef.zh,
          value: suitDef.value,
        });
      }
    } else if (selection.suitId !== 'none') {
      warnings.push(
        isKnitted
          ? 'Knitted hands use all 3 suits and cannot combine with Half/Full Flush.'
          : 'Suit bonus does not stack with this special hand.'
      );
    }

    // Additive All Chows (+2 Pts)
    if (hasAllChow) {
      if (allChowAllowed) {
        const allChowDef = getPatternById('mcr', 'allChow');
        if (allChowDef) {
          breakdown.push({
            id: allChowDef.id,
            label: allChowDef.name,
            zh: allChowDef.zh,
            value: allChowDef.value,
          });
        }
      } else {
        warnings.push('All Chows does not stack with this winning hand.');
      }
    }

    // Concealed / Fully Concealed / Self-Draw (official MCR implication rules)
    const impliesSelfDrawViaCircumstance =
      isSelfDraw && (selection.kongWin || selection.lastTile);
    const impliesConcealed = MCR_IMPLIED_CONCEALED_IDS.has(primary.id);

    if (impliesConcealed) {
      if (isSelfDraw && !impliesSelfDrawViaCircumstance) {
        const zimo = getPatternById('mcr', 'selfDraw');
        if (zimo) {
          breakdown.push({
            id: zimo.id,
            label: zimo.name,
            zh: zimo.zh,
            value: zimo.value,
          });
        }
      }
    } else if (selection.concealedHand && isSelfDraw && !impliesSelfDrawViaCircumstance) {
      const fully = getPatternById('mcr', 'fullyConcealed');
      if (fully) {
        breakdown.push({
          id: fully.id,
          label: fully.name,
          zh: fully.zh,
          value: fully.value,
        });
      }
    } else if (selection.concealedHand && !isSelfDraw) {
      const conc = getPatternById('mcr', 'concealed');
      if (conc) {
        breakdown.push({
          id: conc.id,
          label: conc.name,
          zh: conc.zh,
          value: conc.value,
        });
      }
    } else if (isSelfDraw && !impliesSelfDrawViaCircumstance) {
      const zimo = getPatternById('mcr', 'selfDraw');
      if (zimo) {
        breakdown.push({
          id: zimo.id,
          label: zimo.name,
          zh: zimo.zh,
          value: zimo.value,
        });
      }
    }

    // Dragon pungs (1 = +2 Dragon Pung, 2 = +6 Two Dragon Pungs)
    if (
      !isUnrelatedKnitted &&
      primary.id !== 'bigDragons' &&
      primary.id !== 'littleThreeDragons'
    ) {
      const dCount = Math.max(0, Math.min(3, Math.trunc(selection.dragonPongs || 0)));
      if (dCount === 1) {
        const def = getPatternById('mcr', 'dragonPung');
        if (def) {
          breakdown.push({ id: def.id, label: def.name, zh: def.zh, value: def.value });
        }
      } else if (dCount >= 2) {
        const def = getPatternById('mcr', 'twoDragonPungs');
        if (def) {
          breakdown.push({ id: def.id, label: def.name, zh: def.zh, value: def.value });
        }
        if (dCount === 3) {
          warnings.push('3 Dragon Pungs qualifies for Big Three Dragons (88 Pts).');
        }
      }
    }

    // Seat Wind (+2) & Prevalent Wind (+2) — always stack in 100% MCR (except Big Four Winds)
    if (!isUnrelatedKnitted && primary.id !== 'bigWinds') {
      if (selection.seatWindPong) {
        const seatDef = getPatternById('mcr', 'seatWind');
        if (seatDef) {
          breakdown.push({
            id: seatDef.id,
            label: seatDef.name,
            zh: seatDef.zh,
            value: seatDef.value,
          });
        }
      }
      if (selection.roundWindPong) {
        const roundDef = getPatternById('mcr', 'roundWind');
        if (roundDef) {
          breakdown.push({
            id: roundDef.id,
            label: roundDef.name,
            zh: roundDef.zh,
            value: roundDef.value,
          });
        }
      }
    }

    // Pure Straight (+16) — only valid with standard meld hands
    if (
      selection.pureStraight &&
      !isKnitted &&
      primary.id !== 'allPong' &&
      primary.id !== 'sevenPairs' &&
      primary.id !== 'thirteen'
    ) {
      const ps = getPatternById('mcr', 'pureStraight');
      if (ps) {
        breakdown.push({ id: ps.id, label: ps.name, zh: ps.zh, value: ps.value });
      }
    }

    // Additional selectable official MCR fans (with non-overlap exclusions)
    const impliesNoHonors =
      MCR_IMPLIED_NO_HONORS_PRIMARY_IDS.has(primary.id) ||
      (hasAllChow && allChowAllowed) ||
      selection.suitId === 'fullColour' ||
      extraIds.includes('allSimples') ||
      extraIds.includes('upperFour') ||
      extraIds.includes('lowerFour') ||
      extraIds.includes('allFives') ||
      extraIds.includes('threeSuitedTerminalChows');

    const excludesVoidedSuit =
      isKnitted ||
      selection.suitId !== 'none' ||
      primary.id === 'allHonours' ||
      primary.id === 'nineGates' ||
      primary.id === 'sevenShiftedPairs' ||
      primary.id === 'pureTerminalChows' ||
      primary.id === 'thirteen' ||
      extraIds.includes('allTypes');

    for (const id of extraIds) {
      const def = getPatternById('mcr', id);
      if (!def || !def.mcrExtra) continue;
      if (isUnrelatedKnitted) {
        // Unrelated knitted hands have no melds/pair and imply All Types & Single Wait
        continue;
      }
      if (id === 'noHonors' && impliesNoHonors) continue;
      if (id === 'oneVoidedSuit' && excludesVoidedSuit) continue;
      if (id === 'allChowsBonus' && primary.id !== 'knittedStraight') continue;
      if (id === 'meldedHand' && (selection.concealedHand || isSelfDraw)) continue;
      breakdown.push({
        id: def.id,
        label: def.name,
        zh: def.zh,
        value: def.value,
      });
    }

    // Win circumstances (+8 Pts each in MCR)
    const pushSpecial = (id: string, active: boolean) => {
      if (!active) return;
      const def = getPatternById('mcr', id);
      if (!def) return;
      breakdown.push({ id: def.id, label: def.name, zh: def.zh, value: def.value });
    };
    pushSpecial('kongWin', selection.kongWin);
    pushSpecial('lastTile', selection.lastTile);
    pushSpecial('robKong', selection.robKong);
  }

  // Flower / Season tiles (+1 Pt each, excluded from 8-point minimum)
  if (flowerPoints > 0) {
    breakdown.push({
      id: 'flowerTile',
      label: flowerPoints > 1 ? `Flower Tiles ×${flowerPoints}` : 'Flower Tile',
      zh: flowerPoints > 1 ? `花牌 ×${flowerPoints}` : '花牌',
      value: flowerPoints,
    });
  }

  const calculatedScore = breakdown.reduce((sum, item) => sum + item.value, 0);
  const nonFlowerScore = calculatedScore - flowerPoints;
  const rawCap = Math.max(0, Math.trunc(config.maxCap || 0));
  const effectiveScore = rawCap > 0 ? Math.min(calculatedScore, rawCap) : calculatedScore;
  const capped = rawCap > 0 && calculatedScore > rawCap;

  const minReq = Math.max(0, Math.trunc(config.minScore));
  if (nonFlowerScore < minReq) {
    errors.push(
      `Minimum ${minReq} Pts required excluding flowers (current hand is ${nonFlowerScore} Pts${
        flowerPoints > 0 ? ` + ${flowerPoints} flower bonus` : ''
      }).`
    );
  }

  const suitLabel =
    !primaryIsLimit && !isKnitted ? getShortSuitLabel(selection.suitId) : null;
  let primaryHandName = primary.name;
  if (primary.id === 'standardMcr') {
    const activeAllChow = hasAllChow && allChowAllowed;
    if (suitLabel && activeAllChow) {
      primaryHandName = `${suitLabel} · All Chows`;
    } else if (suitLabel) {
      primaryHandName = suitLabel;
    } else if (activeAllChow) {
      primaryHandName = 'All Chows';
    } else if (calculatedScore > 0) {
      const topItem = [...breakdown].sort((a, b) => b.value - a.value)[0];
      primaryHandName = topItem
        ? formatMahjongBreakdownItemLabel(topItem)
        : primary.name;
    }
  } else if (suitLabel && primary.id !== 'chicken') {
    primaryHandName = `${suitLabel} · ${primary.name}`;
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    breakdown,
    primaryHandName,
    primaryIsLimit,
    calculatedScore,
    effectiveScore,
    capped,
  };
}

export function evaluateMahjongHand(
  rawSelection: MahjongWinSelection,
  config: MahjongConfig,
  context: {
    winMethod: MahjongWinMethod;
    winnerSeatWind: MahjongWind;
    tableWind: MahjongWind;
  }
): HandEvaluationResult {
  if (config.variant === 'mcr') {
    return evaluateMcrHand(rawSelection, config, context);
  }

  const variant = config.variant;
  const selection = normalizeWinSelection(variant, rawSelection);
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
  const hasAllChow = Boolean(selection.allChow);
  const allChowAllowed = canCombineWithAllChow(variant, primary.id);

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

  if (primaryValue > 0) {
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

  // Additive All Chow / Common Hand (+1 Tai SG / +1 Fan HK)
  if (hasAllChow) {
    if (allChowAllowed) {
      const allChowDef = getPatternById(variant, 'allChow');
      if (allChowDef) {
        breakdown.push({
          id: allChowDef.id,
          label: allChowDef.name,
          zh: allChowDef.zh,
          value: allChowDef.value,
        });
      }
    } else {
      warnings.push('All Chow does not stack with this winning hand.');
    }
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

  if (primary.id === 'chicken' && breakdown.length === 0) {
    breakdown.push({
      id: primary.id,
      label: 'Chicken Hand',
      zh: variant === 'hongkong' ? '雞糊' : '鸡糊',
      value: 0,
    });
  }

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

  const suitLabel = !primaryIsLimit ? getShortSuitLabel(selection.suitId) : null;
  let primaryHandName = primaryLabel;
  if (primary.id === 'chicken') {
    const activeAllChow = hasAllChow && allChowAllowed;
    const allChowDef = getPatternById(variant, 'allChow');
    if (suitLabel && activeAllChow) {
      primaryHandName = `${suitLabel} · All Chow`;
    } else if (suitLabel) {
      primaryHandName = suitLabel;
    } else if (activeAllChow) {
      primaryHandName = allChowDef?.name ?? 'All Chow';
    } else if (calculatedScore > 0) {
      const topItem = [...breakdown].sort((a, b) => b.value - a.value)[0];
      primaryHandName = topItem
        ? formatMahjongBreakdownItemLabel(topItem)
        : 'Chicken Hand';
    } else {
      primaryHandName = 'Chicken Hand';
    }
  } else if (suitLabel) {
    primaryHandName = `${suitLabel} · ${primaryLabel}`;
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    breakdown,
    primaryHandName,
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

  if (config.variant === 'mcr') {
    const mult = Math.max(1, Math.trunc(config.pointMultiplier || 1));
    const mainPay = base; // (Fan + 8) * mult
    const sidePay = 8 * mult;

    if (winMethod === 'bao') {
      if (baoSeat === undefined || baoSeat === null || baoSeat === winnerSeat) {
        throw new Error('Select a responsible player (other than winner) for Pay-All.');
      }
      const total = mainPay * 3;
      deltas[baoSeat] = -total;
      deltas[winnerSeat] = total;
      return { deltas, basePoints: mainPay };
    }

    if (winMethod === 'self_draw') {
      for (let i = 0; i < 4; i++) {
        if (i === winnerSeat) continue;
        deltas[i] = -mainPay;
      }
      deltas[winnerSeat] = mainPay * 3;
      return { deltas, basePoints: mainPay };
    }

    // MCR Discard win: discarder pays (Fan + 8) * mult, other two pay 8 * mult each
    if (
      shooterSeat === undefined ||
      shooterSeat === null ||
      shooterSeat === winnerSeat
    ) {
      throw new Error('Select the discarder (other than winner) for a discard win.');
    }
    for (let i = 0; i < 4; i++) {
      if (i === winnerSeat) continue;
      deltas[i] = i === shooterSeat ? -mainPay : -sidePay;
    }
    deltas[winnerSeat] = mainPay + sidePay * 2;
    return { deltas, basePoints: mainPay };
  }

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
