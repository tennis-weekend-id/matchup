import { createEmptyWinSelection, normalizeWinSelection } from './catalog';
import { sortEventsChronologically } from './rotation';
import { isZeroSumDeltas } from './scoring';
import type {
  MahjongAnimalTile,
  MahjongBaoReason,
  MahjongBreakdownItem,
  MahjongConfig,
  MahjongEvent,
  MahjongHandComposition,
  MahjongMeld,
  MahjongSeatIndex,
  MahjongTileCode,
  MahjongVariant,
  MahjongWinMethod,
  MahjongWinSelection,
} from '../../types';

export interface MahjongWinEditPayload {
  winnerSeat: MahjongSeatIndex;
  winMethod: MahjongWinMethod;
  shooterSeat: MahjongSeatIndex | null;
  baoSeat: MahjongSeatIndex | null;
  baoReason: MahjongBaoReason | null;
  selection: MahjongWinSelection;
  composition: MahjongHandComposition | null;
  breakdown: MahjongBreakdownItem[];
  primaryHandName: string;
  calculatedScore: number;
  effectiveScore: number;
  overrideScore: number | null;
  overrideNote: string | null;
  basePoints: number;
  deltas: [number, number, number, number];
}

export interface MahjongWinEventPatch extends MahjongWinEditPayload {
  editedAt: number;
  editedBy: string;
  editedByName: string;
}

export interface MahjongWinModalInitialState {
  winnerSeat: MahjongSeatIndex;
  winMethod: MahjongWinMethod;
  shooterSeat: MahjongSeatIndex;
  baoReason: MahjongBaoReason;
  selection: MahjongWinSelection;
  melds: MahjongMeld[];
  pairTile: MahjongTileCode | null;
  freeTiles: MahjongTileCode[];
  flowers: number[];
  seasons: number[];
  animals: MahjongAnimalTile[];
  useOverride: boolean;
  overrideScore: number;
  overrideNote: string;
  isLegacyMissingSelection: boolean;
}

/**
 * Hydrates MahjongWinModal form state either for a brand-new win (when
 * `event` is null/undefined) or from an existing winning-hand event for editing.
 */
export function buildWinModalInitialState(
  event: MahjongEvent | null | undefined,
  config: MahjongConfig,
  fallbackDealerSeat: MahjongSeatIndex
): MahjongWinModalInitialState {
  if (!event) {
    return {
      winnerSeat: fallbackDealerSeat,
      winMethod: 'discard',
      shooterSeat: ((fallbackDealerSeat + 1) % 4) as MahjongSeatIndex,
      baoReason: 'toCap',
      selection: createEmptyWinSelection(config.variant),
      melds: [],
      pairTile: null,
      freeTiles: [],
      flowers: [],
      seasons: [],
      animals: [],
      useOverride: false,
      overrideScore: config.minScore || 1,
      overrideNote: '',
      isLegacyMissingSelection: false,
    };
  }

  const winnerSeat: MahjongSeatIndex = event.winnerSeat ?? fallbackDealerSeat;
  const winMethod: MahjongWinMethod = event.winMethod ?? 'discard';
  const rawPayer = winMethod === 'bao' ? event.baoSeat : event.shooterSeat;
  const shooterSeat: MahjongSeatIndex =
    rawPayer !== undefined && rawPayer !== null && rawPayer !== winnerSeat
      ? rawPayer
      : (((winnerSeat + 1) % 4) as MahjongSeatIndex);

  const baseEmpty = createEmptyWinSelection(config.variant);
  const isLegacyMissingSelection = !event.selection;
  const rawSelection: MahjongWinSelection = {
    ...baseEmpty,
    ...(event.selection ?? {}),
    ...(config.variant === 'mcr'
      ? {
          flowersCount: event.selection?.flowersCount ?? 0,
          mcrExtraFans: [...(event.selection?.mcrExtraFans ?? [])],
        }
      : {}),
  };
  const selection: MahjongWinSelection = normalizeWinSelection(
    config.variant,
    rawSelection
  );

  const melds: MahjongMeld[] = (event.composition?.melds ?? []).map((m) => ({
    ...m,
    tiles: [...m.tiles],
  }));
  const pairTile: MahjongTileCode | null = event.composition?.pair ?? null;
  const freeTiles: MahjongTileCode[] = [...(event.composition?.freeTiles ?? [])];
  const flowers: number[] = [...(event.composition?.flowers ?? [])];
  const seasons: number[] = [...(event.composition?.seasons ?? [])];
  const animals: MahjongAnimalTile[] = [...(event.composition?.animals ?? [])];

  const hasExplicitOverride =
    event.overrideScore !== null && event.overrideScore !== undefined;
  const useOverride = hasExplicitOverride || isLegacyMissingSelection;
  const overrideScore = hasExplicitOverride
    ? event.overrideScore!
    : (event.effectiveScore ?? event.calculatedScore ?? (config.minScore || 1));

  return {
    winnerSeat,
    winMethod,
    shooterSeat,
    baoReason: event.baoReason ?? 'toCap',
    selection,
    melds,
    pairTile,
    freeTiles,
    flowers,
    seasons,
    animals,
    useOverride,
    overrideScore,
    overrideNote: event.overrideNote ?? '',
    isLegacyMissingSelection,
  };
}

/**
 * Returns true if any active hand event (win or draw) occurred on the same
 * table chronologically after `eventId`.
 */
export function hasLaterActiveHandEventsOnTable(
  tableEvents: readonly MahjongEvent[],
  eventId: string
): boolean {
  const ordered = sortEventsChronologically(tableEvents);
  const idx = ordered.findIndex((e) => e.id === eventId);
  if (idx < 0) return false;
  return ordered
    .slice(idx + 1)
    .some((e) => !e.voided && (e.type === 'win' || e.type === 'draw'));
}

/**
 * Returns true when editing an earlier SG/HK winning hand flips whether the
 * dealer won, which shifts subsequent dealer/table-wind rotation on the table.
 * In MCR, dealer always rotates after every hand regardless of winner.
 */
export function doesWinEditShiftSubsequentRotation(params: {
  variant: MahjongVariant;
  dealerSeat: MahjongSeatIndex;
  originalWinnerSeat: MahjongSeatIndex;
  nextWinnerSeat: MahjongSeatIndex;
  hasLaterHandEvents: boolean;
}): boolean {
  if (params.variant === 'mcr') return false;
  if (!params.hasLaterHandEvents) return false;
  const wasDealerWin = params.originalWinnerSeat === params.dealerSeat;
  const isDealerWin = params.nextWinnerSeat === params.dealerSeat;
  return wasDealerWin !== isDealerWin;
}

/**
 * Validates and applies an in-place edit to an active winning-hand event,
 * returning the Firestore patch payload and updated event list.
 */
export function applyMahjongWinEditToEvents(
  existingEvents: readonly MahjongEvent[],
  eventId: string,
  input: MahjongWinEditPayload & {
    editedBy: string;
    editedByName: string;
  },
  now = Date.now()
): {
  target: MahjongEvent;
  eventPatch: MahjongWinEventPatch;
  updatedEvents: MahjongEvent[];
} {
  const target = existingEvents.find((e) => e.id === eventId);
  if (!target) {
    throw new Error('Winning hand event not found.');
  }
  if (target.type !== 'win') {
    throw new Error('Only winning hand entries can be edited.');
  }
  if (target.voided) {
    throw new Error('Cannot edit a voided winning hand.');
  }
  if (!isZeroSumDeltas(input.deltas)) {
    throw new Error('Transaction deltas must be 4 integers summing to 0.');
  }

  const eventPatch: MahjongWinEventPatch = {
    deltas: [...input.deltas] as [number, number, number, number],
    winnerSeat: input.winnerSeat,
    winMethod: input.winMethod,
    shooterSeat: input.winMethod === 'discard' ? input.shooterSeat : null,
    baoSeat: input.winMethod === 'bao' ? input.baoSeat : null,
    baoReason: input.winMethod === 'bao' ? input.baoReason : null,
    selection: input.selection,
    composition: input.composition ?? null,
    breakdown: input.breakdown,
    primaryHandName: input.primaryHandName,
    calculatedScore: input.calculatedScore,
    effectiveScore: input.effectiveScore,
    overrideScore: input.overrideScore ?? null,
    overrideNote: input.overrideNote ?? null,
    basePoints: input.basePoints,
    editedAt: now,
    editedBy: input.editedBy,
    editedByName: input.editedByName,
  };

  const updatedEvents = existingEvents.map((ev) =>
    ev.id === eventId ? { ...ev, ...eventPatch } : ev
  );

  return { target, eventPatch, updatedEvents };
}
