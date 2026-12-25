import { INSTANT_KIND_META, WIND_BY_ID } from '../catalog';
import { computeMahjongTableState, getSeatWind } from '../rotation';
import { computeInstantDeltas, computeWinDeltas } from '../scoring';
import { TILE_META_BY_CODE } from '../tileDetector';
import {
  chooseBotClaimAction,
  chooseBotTurnAction,
  createBotUid,
  getBotNameForSeat,
} from './botAI';
import { evaluateVirtualWinningHand } from './handEvaluator';
import {
  BONUS_TILE_META,
  createVirtualDeck,
  getDeadWallReserveCount,
  isBonusTileCode,
  isStandardTileCode,
  shuffleVirtualTiles,
  sortVirtualTiles,
  splitBonusTiles,
} from './tiles';
import type {
  MahjongBaoReason,
  MahjongConfig,
  MahjongEvent,
  MahjongInstantKind,
  MahjongSeatIndex,
  MahjongTileCode,
  MahjongWinMethod,
  MahjongWind,
  VirtualChowOption,
  VirtualClaimOptions,
  VirtualClaimType,
  VirtualClientViewState,
  VirtualDiscardPoolEntry,
  VirtualHandResult,
  VirtualInstantNotice,
  VirtualLastDiscard,
  VirtualMeld,
  VirtualPendingRobKong,
  VirtualRoomSeat,
  VirtualRoomStatus,
  VirtualSeatPublicView,
  VirtualSpectator,
  VirtualTableActionEvent,
  VirtualTableActionKind,
  VirtualTile,
  VirtualTileCode,
  VirtualTurnPhase,
  VirtualTurnSelfActions,
} from '../../../types';
import type { VirtualClientAction } from './protocol';

export interface VirtualServerSeatState {
  seatIndex: MahjongSeatIndex;
  player: VirtualRoomSeat | null;
  score: number;
  netPoints: number;
  hand: VirtualTile[];
  drawnTileUid: number | null;
  melds: VirtualMeld[];
  bonuses: VirtualTile[];
  discards: VirtualTile[];
  awardedInstantKeys: string[];
}

export interface PendingClaimEntry {
  seatIndex: MahjongSeatIndex;
  options: VirtualClaimOptions;
  submitted?: {
    claimType: VirtualClaimType;
    chowTileUids?: [number, number];
  };
}

export interface VirtualRoomServerState {
  roomId: string;
  roomCode: string;
  title: string;
  isPrivate?: boolean;
  meetId: string | null;
  tableId: string;
  sessionNumber?: number;
  sessionHadBots?: boolean;
  hostId: string;
  hostName: string;
  config: MahjongConfig;
  spectatorOpenHands: boolean;
  turnTimeLimitSec: number; // 0 = unlimited
  claimTimeLimitSec: number;
  status: VirtualRoomStatus;
  countdownEndsAt: number | null;
  roundNumber: number;
  handNumber: number;
  tableWind: MahjongWind;
  dealerSeat: MahjongSeatIndex;
  dealerStreak: number;
  wall: VirtualTile[];
  deadWallCount: number;
  turnSeat: MahjongSeatIndex;
  turnPhase: VirtualTurnPhase;
  phaseDeadlineAt: number | null;
  timerPaused: boolean;
  lastDiscard: VirtualLastDiscard | null;
  discardPool: VirtualDiscardPoolEntry[];
  nextDiscardSeq: number;
  pendingRobKong: VirtualPendingRobKong | null;
  lastDrawWasReplacement: boolean;
  turnCountInHand: number;
  seats: [
    VirtualServerSeatState,
    VirtualServerSeatState,
    VirtualServerSeatState,
    VirtualServerSeatState,
  ];
  spectators: VirtualSpectator[];
  pendingClaims: Partial<Record<MahjongSeatIndex, PendingClaimEntry>>;
  lastInstantNotice: VirtualInstantNotice | null;
  lastActionEvent?: VirtualTableActionEvent | null;
  lastHandResult: VirtualHandResult | null;
  ledgerEvents: Omit<MahjongEvent, 'meetId'>[];
  nextEventSeq: number;
  version: number;
  updatedAt: number;
}

export interface EngineActor {
  uid: string;
  displayName: string;
}

export interface EngineStepResult {
  state: VirtualRoomServerState;
  error?: string;
  /** True when Firestore room directory or Meet ledger should be synced */
  shouldSyncDirectory?: boolean;
  newLedgerEvents?: Omit<MahjongEvent, 'meetId'>[];
}

export interface CreateServerRoomParams {
  roomId: string;
  roomCode: string;
  title: string;
  isPrivate?: boolean;
  meetId: string | null;
  tableId: string;
  sessionNumber?: number;
  sessionHadBots?: boolean;
  hostId: string;
  hostName: string;
  config: MahjongConfig;
  spectatorOpenHands?: boolean;
  turnTimeLimitSec?: number;
  claimTimeLimitSec?: number;
  autoSitHost?: boolean;
  now?: number;
}

function createEmptySeat(
  seatIndex: MahjongSeatIndex,
  startingScore: number
): VirtualServerSeatState {
  return {
    seatIndex,
    player: null,
    score: startingScore,
    netPoints: 0,
    hand: [],
    drawnTileUid: null,
    melds: [],
    bonuses: [],
    discards: [],
    awardedInstantKeys: [],
  };
}

export function createInitialVirtualRoomState(
  params: CreateServerRoomParams
): VirtualRoomServerState {
  const now = params.now ?? Date.now();
  const seats: [
    VirtualServerSeatState,
    VirtualServerSeatState,
    VirtualServerSeatState,
    VirtualServerSeatState,
  ] = [
    createEmptySeat(0, params.config.startingScore),
    createEmptySeat(1, params.config.startingScore),
    createEmptySeat(2, params.config.startingScore),
    createEmptySeat(3, params.config.startingScore),
  ];

  if (params.autoSitHost !== false) {
    seats[0].player = {
      seatIndex: 0,
      uid: params.hostId,
      displayName: params.hostName,
      ready: false,
      connected: true,
      joinedAt: now,
    };
  }

  return {
    roomId: params.roomId,
    roomCode: params.roomCode,
    title: params.title,
    isPrivate: Boolean(params.isPrivate),
    meetId: params.meetId,
    tableId: params.tableId || 'table-1',
    sessionNumber: 1,
    sessionHadBots: false,
    hostId: params.hostId,
    hostName: params.hostName,
    config: params.config,
    spectatorOpenHands: Boolean(params.spectatorOpenHands),
    turnTimeLimitSec: params.turnTimeLimitSec ?? 30,
    claimTimeLimitSec: params.claimTimeLimitSec ?? 10,
    status: 'lobby',
    countdownEndsAt: null,
    roundNumber: 1,
    handNumber: 0,
    tableWind: 'east',
    dealerSeat: 0,
    dealerStreak: 0,
    wall: [],
    deadWallCount: getDeadWallReserveCount(params.config.variant),
    turnSeat: 0,
    turnPhase: 'awaiting_action',
    phaseDeadlineAt: null,
    timerPaused: false,
    lastDiscard: null,
    discardPool: [],
    nextDiscardSeq: 1,
    pendingRobKong: null,
    lastDrawWasReplacement: false,
    turnCountInHand: 0,
    seats,
    spectators: [],
    pendingClaims: {},
    lastInstantNotice: null,
    lastActionEvent: null,
    lastHandResult: null,
    ledgerEvents: [],
    nextEventSeq: 1,
    version: 1,
    updatedAt: now,
  };
}

function cloneState(state: VirtualRoomServerState): VirtualRoomServerState {
  return structuredClone(state);
}

function findPlayerSeatIndex(
  state: VirtualRoomServerState,
  uid: string
): MahjongSeatIndex | null {
  for (const s of state.seats) {
    if (s.player?.uid === uid) return s.seatIndex;
  }
  return null;
}

function drawableWallCount(state: VirtualRoomServerState): number {
  return Math.max(0, state.wall.length - state.deadWallCount);
}

function nextClockwiseSeat(seat: MahjongSeatIndex): MahjongSeatIndex {
  return ((seat + 1) % 4) as MahjongSeatIndex;
}

function computeTurnDeadline(
  state: VirtualRoomServerState,
  now: number
): number | null {
  if (state.timerPaused || state.turnTimeLimitSec <= 0) return null;
  return now + state.turnTimeLimitSec * 1000;
}

function computeClaimDeadline(
  state: VirtualRoomServerState,
  now: number
): number | null {
  if (state.timerPaused || state.claimTimeLimitSec <= 0) return null;
  return now + state.claimTimeLimitSec * 1000;
}

function isHandFinished(state: VirtualRoomServerState): boolean {
  return state.status === 'hand_result';
}

function buildDeterministicEventId(roomId: string, seq: number): string {
  return `vr_${roomId}_e_${seq}`;
}

function recordTableActionEvent(
  state: VirtualRoomServerState,
  seat: MahjongSeatIndex,
  kind: VirtualTableActionKind,
  tileCode: VirtualTileCode | null,
  now: number
): void {
  const actorName =
    state.seats[seat]?.player?.displayName ?? `Seat ${seat + 1}`;
  state.lastActionEvent = {
    id: `${state.version + 1}_${state.handNumber}_${seat}_${kind}_${now}`,
    seat,
    kind,
    tileCode,
    actorName,
    createdAt: now,
  };
}

function appendToDiscardPool(
  state: VirtualRoomServerState,
  seat: MahjongSeatIndex,
  tile: VirtualTile
): void {
  if (!Array.isArray(state.discardPool)) {
    state.discardPool = [];
  }
  const seq = typeof state.nextDiscardSeq === 'number' ? state.nextDiscardSeq : 1;
  state.nextDiscardSeq = seq + 1;
  state.discardPool.push({ tile, seat, seq });
}

function removeFromDiscardPool(
  state: VirtualRoomServerState,
  tileUid: number
): void {
  if (!Array.isArray(state.discardPool)) return;
  const idx = state.discardPool.findIndex((e) => e.tile.uid === tileUid);
  if (idx !== -1) {
    state.discardPool.splice(idx, 1);
  }
}

function applyDeltasToSeats(
  state: VirtualRoomServerState,
  deltas: readonly [number, number, number, number]
): void {
  for (let i = 0; i < 4; i++) {
    state.seats[i].netPoints += deltas[i];
    state.seats[i].score = state.config.startingScore + state.seats[i].netPoints;
  }
}

function recordInstantPayout(
  state: VirtualRoomServerState,
  params: {
    kind: MahjongInstantKind;
    receiverSeat: MahjongSeatIndex;
    payerSeat?: MahjongSeatIndex | null;
    fromDeal?: boolean;
    now: number;
  },
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): void {
  if (state.config.variant === 'mcr') return;

  const { deltas, unitAmount } = computeInstantDeltas({
    kind: params.kind,
    receiverSeat: params.receiverSeat,
    payerSeat: params.payerSeat ?? null,
    fromDeal: params.fromDeal,
    config: state.config,
  });

  applyDeltasToSeats(state, deltas);

  const seq = state.nextEventSeq++;
  const receiver = state.seats[params.receiverSeat].player;
  const meta = INSTANT_KIND_META[params.kind];
  const ev: Omit<MahjongEvent, 'meetId'> = {
    id: buildDeterministicEventId(state.roomId, seq),
    tableId: state.tableId,
    seq,
    type: 'instant',
    deltas,
    voided: false,
    roundNumber: state.roundNumber,
    tableWind: state.tableWind,
    dealerSeat: state.dealerSeat,
    createdAt: params.now,
    createdBy: state.hostId,
    createdByName: state.hostName,
    instantKind: params.kind,
    receiverSeat: params.receiverSeat,
    payerSeat: params.payerSeat ?? null,
    fromDeal: Boolean(params.fromDeal),
    unitAmount,
  };

  state.ledgerEvents.push(ev);
  newLedgerEvents.push(ev);

  const notice: VirtualInstantNotice = {
    id: ev.id,
    kind: params.kind,
    receiverSeat: params.receiverSeat,
    receiverName: receiver?.displayName ?? `Seat ${params.receiverSeat + 1}`,
    deltas,
    label: `${meta.label}${params.fromDeal ? ' (Deal ×2)' : ''}`,
    createdAt: params.now,
  };
  state.lastInstantNotice = notice;
}

function checkAndAwardBonusInstantPayouts(
  state: VirtualRoomServerState,
  seatIndex: MahjongSeatIndex,
  fromDeal: boolean,
  now: number,
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): void {
  if (state.config.variant === 'mcr') return;
  const seat = state.seats[seatIndex];
  const { flowers, seasons } = splitBonusTiles(seat.bonuses);
  const seatWind = getSeatWind(seatIndex, state.dealerSeat);
  const seatNum = WIND_BY_ID[seatWind].flowerNum;

  // Matched seat flower + seat season pair
  if (
    flowers.includes(seatNum) &&
    seasons.includes(seatNum) &&
    !seat.awardedInstantKeys.includes('flowerPair')
  ) {
    seat.awardedInstantKeys.push('flowerPair');
    recordInstantPayout(
      state,
      { kind: 'flowerPair', receiverSeat: seatIndex, fromDeal, now },
      newLedgerEvents
    );
  }

  // Complete 4 flowers set
  if (
    flowers.length === 4 &&
    !seat.awardedInstantKeys.includes('flowerSet_flowers')
  ) {
    seat.awardedInstantKeys.push('flowerSet_flowers');
    recordInstantPayout(
      state,
      { kind: 'flowerSet', receiverSeat: seatIndex, now },
      newLedgerEvents
    );
  }

  // Complete 4 seasons set
  if (
    seasons.length === 4 &&
    !seat.awardedInstantKeys.includes('flowerSet_seasons')
  ) {
    seat.awardedInstantKeys.push('flowerSet_seasons');
    recordInstantPayout(
      state,
      { kind: 'flowerSet', receiverSeat: seatIndex, now },
      newLedgerEvents
    );
  }
}

/**
 * Draws a playable tile for `seatIndex`, automatically exposing any Flowers/Seasons
 * drawn and pulling replacement tiles from the tail of the wall.
 * Returns `{ drawnTile, replacedBonus, exhausted }`.
 */
function drawTileWithBonusReplacements(
  state: VirtualRoomServerState,
  seatIndex: MahjongSeatIndex,
  fromTail: boolean,
  fromDeal: boolean,
  now: number,
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): { drawnTile: VirtualTile | null; replacedBonus: boolean; exhausted: boolean } {
  const seat = state.seats[seatIndex];
  let pullTail = fromTail;
  let replacedBonus = false;

  while (true) {
    if (drawableWallCount(state) <= 0) {
      return { drawnTile: null, replacedBonus, exhausted: true };
    }

    const tile = pullTail ? state.wall.pop() : state.wall.shift();
    if (!tile) {
      return { drawnTile: null, replacedBonus, exhausted: true };
    }

    if (isBonusTileCode(tile.code)) {
      seat.bonuses.push(tile);
      replacedBonus = true;
      if (!fromDeal) {
        recordTableActionEvent(state, seatIndex, 'flower', tile.code, now);
      }
      checkAndAwardBonusInstantPayouts(
        state,
        seatIndex,
        fromDeal,
        now,
        newLedgerEvents
      );
      // Replacement tiles always come from the tail of the wall
      pullTail = true;
      continue;
    }

    seat.hand.push(tile);
    seat.drawnTileUid = tile.uid;
    return { drawnTile: tile, replacedBonus, exhausted: false };
  }
}

function replaceInitialHandBonuses(
  state: VirtualRoomServerState,
  seatIndex: MahjongSeatIndex,
  now: number,
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): void {
  const seat = state.seats[seatIndex];
  const bonusTiles: VirtualTile[] = [];
  const playable: VirtualTile[] = [];

  for (const t of seat.hand) {
    if (isBonusTileCode(t.code)) bonusTiles.push(t);
    else playable.push(t);
  }

  seat.hand = playable;
  for (const bt of bonusTiles) {
    seat.bonuses.push(bt);
  }
  if (bonusTiles.length > 0) {
    checkAndAwardBonusInstantPayouts(
      state,
      seatIndex,
      true,
      now,
      newLedgerEvents
    );
  }

  for (let i = 0; i < bonusTiles.length; i++) {
    drawTileWithBonusReplacements(state, seatIndex, true, true, now, newLedgerEvents);
  }

  seat.hand = sortVirtualTiles(seat.hand);
  seat.drawnTileUid =
    seatIndex === state.dealerSeat && seat.hand.length > 0
      ? seat.hand[seat.hand.length - 1].uid
      : null;
}

function resetTableHandState(state: VirtualRoomServerState): void {
  state.wall = [];
  state.turnPhase = 'awaiting_action';
  state.countdownEndsAt = null;
  state.phaseDeadlineAt = null;
  state.timerPaused = false;
  state.lastDiscard = null;
  state.discardPool = [];
  state.nextDiscardSeq = 1;
  state.pendingRobKong = null;
  state.pendingClaims = {};
  state.lastDrawWasReplacement = false;
  state.turnCountInHand = 0;
  state.lastHandResult = null;
  state.lastInstantNotice = null;
  state.lastActionEvent = null;

  for (const s of state.seats) {
    s.hand = [];
    s.drawnTileUid = null;
    s.melds = [];
    s.bonuses = [];
    s.discards = [];
    s.awardedInstantKeys = [];
  }
}

function resetSessionScoresAndLedger(state: VirtualRoomServerState): void {
  state.roundNumber = 1;
  state.handNumber = 0;
  state.tableWind = 'east';
  state.dealerSeat = 0;
  state.dealerStreak = 0;
  state.ledgerEvents = [];
  state.nextEventSeq = 1;
  state.sessionHadBots = false;

  for (const s of state.seats) {
    s.score = state.config.startingScore;
    s.netPoints = 0;
    s.awardedInstantKeys = [];
  }
}

export function dealNewHand(
  state: VirtualRoomServerState,
  now: number,
  nextRand?: () => number
): { state: VirtualRoomServerState; newLedgerEvents: Omit<MahjongEvent, 'meetId'>[] } {
  const next = cloneState(state);
  const newLedgerEvents: Omit<MahjongEvent, 'meetId'>[] = [];

  if (hasBotSeats(next)) {
    next.sessionHadBots = true;
  } else if (
    next.sessionHadBots &&
    (state.status === 'lobby' || state.status === 'countdown')
  ) {
    // Clean transition from unranked bot warmup back to a 4-human ranked session
    resetSessionScoresAndLedger(next);
  }

  // Recompute round / wind / dealer cleanly from ledger
  const tableState = computeMahjongTableState(
    next.ledgerEvents.map((e) => ({ ...e, meetId: next.meetId ?? next.roomId })),
    next.config
  );
  next.roundNumber = tableState.roundNumber;
  next.tableWind = tableState.tableWind;
  next.dealerSeat = tableState.dealerSeat;
  next.dealerStreak = tableState.streak;

  next.handNumber += 1;
  next.status = 'playing';
  next.countdownEndsAt = null;
  next.deadWallCount = getDeadWallReserveCount(next.config.variant);
  next.wall = shuffleVirtualTiles(createVirtualDeck(), nextRand);
  next.turnSeat = next.dealerSeat;
  next.turnPhase = 'awaiting_action';
  next.lastDiscard = null;
  next.discardPool = [];
  next.nextDiscardSeq = 1;
  next.pendingRobKong = null;
  next.pendingClaims = {};
  next.lastDrawWasReplacement = false;
  next.turnCountInHand = 0;
  next.lastHandResult = null;
  next.lastInstantNotice = null;
  next.lastActionEvent = null;

  for (const s of next.seats) {
    s.hand = [];
    s.drawnTileUid = null;
    s.melds = [];
    s.bonuses = [];
    s.discards = [];
    s.awardedInstantKeys = [];
    if (s.player) s.player.ready = Boolean(s.player.isBot);
  }

  // Deal 13 tiles to every seat (starting from dealer clockwise)
  for (let round = 0; round < 13; round++) {
    for (let offset = 0; offset < 4; offset++) {
      const seatIdx = ((next.dealerSeat + offset) % 4) as MahjongSeatIndex;
      const tile = next.wall.shift();
      if (tile) next.seats[seatIdx].hand.push(tile);
    }
  }
  // Deal 14th tile to dealer
  const dealer14 = next.wall.shift();
  if (dealer14) next.seats[next.dealerSeat].hand.push(dealer14);

  // Expose initial flowers/seasons and draw replacements clockwise from dealer
  for (let offset = 0; offset < 4; offset++) {
    const seatIdx = ((next.dealerSeat + offset) % 4) as MahjongSeatIndex;
    replaceInitialHandBonuses(next, seatIdx, now, newLedgerEvents);
  }

  next.phaseDeadlineAt = computeTurnDeadline(next, now);
  next.version += 1;
  next.updatedAt = now;
  return { state: next, newLedgerEvents };
}

function computeChowOptions(
  hand: readonly VirtualTile[],
  discardCode: MahjongTileCode
): VirtualChowOption[] {
  const meta = TILE_META_BY_CODE[discardCode];
  if (!meta || meta.isHonour) return [];
  const suit = meta.suit;
  const r = meta.rank;

  const findTileUid = (code: MahjongTileCode): number | null => {
    const found = hand.find((t) => t.code === code);
    return found ? found.uid : null;
  };

  const candidates: Array<
    [number, number, [number, number, number]]
  > = [];
  if (r >= 3) candidates.push([r - 2, r - 1, [r - 2, r - 1, r]]);
  if (r >= 2 && r <= 8) candidates.push([r - 1, r + 1, [r - 1, r, r + 1]]);
  if (r <= 7) candidates.push([r + 1, r + 2, [r, r + 1, r + 2]]);

  const options: VirtualChowOption[] = [];
  for (const [rA, rB, seqRanks] of candidates) {
    const cA = `${suit}${rA}` as MahjongTileCode;
    const cB = `${suit}${rB}` as MahjongTileCode;
    const uA = findTileUid(cA);
    const uB = findTileUid(cB);
    if (uA !== null && uB !== null) {
      options.push({
        tiles: [cA, cB],
        tileUids: [uA, uB],
        sequence: [
          `${suit}${seqRanks[0]}` as MahjongTileCode,
          `${suit}${seqRanks[1]}` as MahjongTileCode,
          `${suit}${seqRanks[2]}` as MahjongTileCode,
        ],
      });
    }
  }
  return options;
}

export function computeTurnSelfActions(
  state: VirtualRoomServerState,
  seatIndex: MahjongSeatIndex
): VirtualTurnSelfActions {
  const seat = state.seats[seatIndex];
  const seatWind = getSeatWind(seatIndex, state.dealerSeat);
  const canDrawReplacement = drawableWallCount(state) > 0;

  const isHeavenly =
    state.turnCountInHand === 0 &&
    seatIndex === state.dealerSeat &&
    seat.melds.length === 0;
  const isEarthly =
    state.turnCountInHand === 1 &&
    seatIndex !== state.dealerSeat &&
    seat.melds.length === 0 &&
    seat.discards.length === 0;

  const evalOutcome = evaluateVirtualWinningHand({
    concealedTiles: seat.hand,
    exposedMelds: seat.melds,
    bonuses: seat.bonuses,
    context: {
      config: state.config,
      winnerSeatWind: seatWind,
      tableWind: state.tableWind,
      winMethod: 'self_draw',
      winningTile:
        seat.drawnTileUid !== null
          ? (seat.hand.find((t) => t.uid === seat.drawnTileUid)?.code as
              | MahjongTileCode
              | undefined) ?? null
          : null,
      kongWin: state.lastDrawWasReplacement,
      lastTile: drawableWallCount(state) === 0,
      heavenly: isHeavenly,
      earthly: isEarthly,
    },
  });

  // Concealed kongs (4 of a kind in hand)
  const concealedKongCodes: MahjongTileCode[] = [];
  if (canDrawReplacement) {
    const counts = new Map<MahjongTileCode, number>();
    for (const t of seat.hand) {
      if (!isStandardTileCode(t.code)) continue;
      counts.set(t.code, (counts.get(t.code) ?? 0) + 1);
    }
    for (const [code, cnt] of counts.entries()) {
      if (cnt === 4) concealedKongCodes.push(code);
    }
  }

  // Added kongs (tile in hand matching an exposed pong)
  const addedKongCodes: MahjongTileCode[] = [];
  if (canDrawReplacement) {
    const exposedPongCodes = new Set(
      seat.melds
        .filter((m) => m.kind === 'pong' && !m.concealed)
        .map((m) => m.tiles[0]?.code)
        .filter((c): c is MahjongTileCode => Boolean(c && isStandardTileCode(c)))
    );
    for (const code of exposedPongCodes) {
      if (seat.hand.some((t) => t.code === code)) {
        addedKongCodes.push(code);
      }
    }
  }

  return {
    canSelfDrawHu: evalOutcome.canWin,
    huScorePreview: evalOutcome.evaluation?.effectiveScore ?? null,
    huPrimaryName: evalOutcome.evaluation?.primaryHandName ?? null,
    huBlockedReason:
      !evalOutcome.canWin && evalOutcome.isStructurallyComplete
        ? evalOutcome.blockedReason
        : null,
    concealedKongCodes,
    addedKongCodes,
  };
}

function detectBaoOnWin(
  state: VirtualRoomServerState,
  winnerSeat: MahjongSeatIndex,
  selectionSuitId: 'none' | 'halfColour' | 'fullColour'
): { baoSeat: MahjongSeatIndex; baoReason: MahjongBaoReason } | null {
  if (state.config.variant === 'mcr') return null;
  const winner = state.seats[winnerSeat];
  const openMelds = winner.melds.filter(
    (m) => !m.concealed && m.claimedFromSeat !== null && m.claimedFromSeat !== undefined
  );

  // 3rd exposed Dragon meld
  const dragonMelds = openMelds.filter((m) => m.tiles[0]?.code.startsWith('d'));
  if (dragonMelds.length >= 3) {
    const feeder = dragonMelds[2].claimedFromSeat!;
    if (feeder !== winnerSeat) {
      return { baoSeat: feeder, baoReason: 'thirdDragon' };
    }
  }

  // 4th exposed Wind meld
  const windMelds = openMelds.filter((m) => m.tiles[0]?.code.startsWith('w'));
  if (windMelds.length >= 4) {
    const feeder = windMelds[3].claimedFromSeat!;
    if (feeder !== winnerSeat) {
      return { baoSeat: feeder, baoReason: 'fourthWind' };
    }
  }

  // 4th exposed meld of Full Colour (Qing Yi Se)
  if (selectionSuitId === 'fullColour' && openMelds.length >= 4) {
    const feeder = openMelds[3].claimedFromSeat!;
    if (feeder !== winnerSeat) {
      return { baoSeat: feeder, baoReason: 'fullColour' };
    }
  }

  return null;
}

function finalizeWin(
  state: VirtualRoomServerState,
  params: {
    winnerSeat: MahjongSeatIndex;
    winMethod: MahjongWinMethod;
    shooterSeat: MahjongSeatIndex | null;
    winningTile: VirtualTile | null;
    robKong?: boolean;
    now: number;
  },
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): boolean {
  const winner = state.seats[params.winnerSeat];
  const winnerSeatWind = getSeatWind(params.winnerSeat, state.dealerSeat);
  const candidateHand =
    params.winMethod === 'self_draw'
      ? winner.hand
      : params.winningTile
      ? [...winner.hand, params.winningTile]
      : winner.hand;

  const isHeavenly =
    params.winMethod === 'self_draw' &&
    state.turnCountInHand === 0 &&
    params.winnerSeat === state.dealerSeat &&
    winner.melds.length === 0;
  const isEarthly =
    state.turnCountInHand === 1 &&
    params.winnerSeat !== state.dealerSeat &&
    winner.melds.length === 0 &&
    winner.discards.length === 0;

  const outcome = evaluateVirtualWinningHand({
    concealedTiles: candidateHand,
    exposedMelds: winner.melds,
    bonuses: winner.bonuses,
    context: {
      config: state.config,
      winnerSeatWind,
      tableWind: state.tableWind,
      winMethod: params.winMethod,
      winningTile:
        params.winningTile && isStandardTileCode(params.winningTile.code)
          ? params.winningTile.code
          : null,
      kongWin: params.winMethod === 'self_draw' && state.lastDrawWasReplacement,
      lastTile: drawableWallCount(state) === 0,
      robKong: Boolean(params.robKong),
      heavenly: isHeavenly,
      earthly: isEarthly,
    },
  });

  if (!outcome.canWin || !outcome.evaluation || !outcome.selection) {
    return false;
  }

  let effectiveMethod: MahjongWinMethod = params.winMethod;
  let baoSeat: MahjongSeatIndex | null = null;
  let baoReason: MahjongBaoReason | null = null;

  const detectedBao = detectBaoOnWin(
    state,
    params.winnerSeat,
    outcome.selection.suitId
  );
  if (detectedBao) {
    effectiveMethod = 'bao';
    baoSeat = detectedBao.baoSeat;
    baoReason = detectedBao.baoReason;
  }

  const { deltas, basePoints } = computeWinDeltas({
    winnerSeat: params.winnerSeat,
    winMethod: effectiveMethod,
    shooterSeat: effectiveMethod === 'discard' ? params.shooterSeat : null,
    baoSeat: effectiveMethod === 'bao' ? baoSeat : null,
    effectiveScore: outcome.evaluation.effectiveScore,
    config: state.config,
  });

  applyDeltasToSeats(state, deltas);

  const seq = state.nextEventSeq++;
  const ev: Omit<MahjongEvent, 'meetId'> = {
    id: buildDeterministicEventId(state.roomId, seq),
    tableId: state.tableId,
    seq,
    type: 'win',
    deltas,
    voided: false,
    roundNumber: state.roundNumber,
    tableWind: state.tableWind,
    dealerSeat: state.dealerSeat,
    createdAt: params.now,
    createdBy: state.hostId,
    createdByName: state.hostName,
    winnerSeat: params.winnerSeat,
    winMethod: effectiveMethod,
    shooterSeat: effectiveMethod === 'discard' ? params.shooterSeat : null,
    baoSeat: effectiveMethod === 'bao' ? baoSeat : null,
    baoReason: effectiveMethod === 'bao' ? baoReason : null,
    selection: outcome.selection,
    composition: outcome.composition,
    breakdown: outcome.evaluation.breakdown,
    primaryHandName: outcome.evaluation.primaryHandName,
    calculatedScore: outcome.evaluation.calculatedScore,
    effectiveScore: outcome.evaluation.effectiveScore,
    overrideScore: null,
    overrideNote: null,
    basePoints,
  };

  state.ledgerEvents.push(ev);
  newLedgerEvents.push(ev);

  // Include the winning tile in winner's revealed hand if won off discard/rob-kong
  if (params.winMethod !== 'self_draw' && params.winningTile) {
    winner.hand = [...winner.hand, params.winningTile];
    winner.drawnTileUid = params.winningTile.uid;
  }

  state.lastHandResult = {
    handNumber: state.handNumber,
    roundNumber: state.roundNumber,
    tableWind: state.tableWind,
    dealerSeat: state.dealerSeat,
    outcome: 'win',
    winnerSeat: params.winnerSeat,
    winMethod: effectiveMethod,
    shooterSeat: effectiveMethod === 'discard' ? params.shooterSeat : null,
    baoSeat: effectiveMethod === 'bao' ? baoSeat : null,
    baoReason: effectiveMethod === 'bao' ? baoReason : null,
    winningTile: params.winningTile,
    primaryHandName: outcome.evaluation.primaryHandName,
    breakdown: outcome.evaluation.breakdown,
    calculatedScore: outcome.evaluation.calculatedScore,
    effectiveScore: outcome.evaluation.effectiveScore,
    capped: outcome.evaluation.capped,
    basePoints,
    deltas,
    revealedHands: [
      sortVirtualTiles(state.seats[0].hand),
      sortVirtualTiles(state.seats[1].hand),
      sortVirtualTiles(state.seats[2].hand),
      sortVirtualTiles(state.seats[3].hand),
    ],
    revealedMelds: [
      state.seats[0].melds,
      state.seats[1].melds,
      state.seats[2].melds,
      state.seats[3].melds,
    ],
    revealedBonuses: [
      state.seats[0].bonuses,
      state.seats[1].bonuses,
      state.seats[2].bonuses,
      state.seats[3].bonuses,
    ],
    eventRecord: ev,
  };

  state.status = 'hand_result';
  state.pendingClaims = {};
  state.pendingRobKong = null;
  state.phaseDeadlineAt = null;
  recordTableActionEvent(
    state,
    params.winnerSeat,
    params.robKong
      ? 'rob_kong'
      : params.winMethod === 'self_draw'
      ? 'self_draw_hu'
      : 'hu',
    params.winningTile?.code ?? null,
    params.now
  );
  for (const s of state.seats) {
    if (s.player) s.player.ready = Boolean(s.player.isBot);
  }
  return true;
}

function finalizeDraw(
  state: VirtualRoomServerState,
  now: number,
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): void {
  const seq = state.nextEventSeq++;
  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const ev: Omit<MahjongEvent, 'meetId'> = {
    id: buildDeterministicEventId(state.roomId, seq),
    tableId: state.tableId,
    seq,
    type: 'draw',
    deltas,
    voided: false,
    roundNumber: state.roundNumber,
    tableWind: state.tableWind,
    dealerSeat: state.dealerSeat,
    createdAt: now,
    createdBy: state.hostId,
    createdByName: state.hostName,
    note: 'Wall exhausted (Draw Round)',
  };

  state.ledgerEvents.push(ev);
  newLedgerEvents.push(ev);

  state.lastHandResult = {
    handNumber: state.handNumber,
    roundNumber: state.roundNumber,
    tableWind: state.tableWind,
    dealerSeat: state.dealerSeat,
    outcome: 'draw',
    deltas,
    revealedHands: [
      sortVirtualTiles(state.seats[0].hand),
      sortVirtualTiles(state.seats[1].hand),
      sortVirtualTiles(state.seats[2].hand),
      sortVirtualTiles(state.seats[3].hand),
    ],
    revealedMelds: [
      state.seats[0].melds,
      state.seats[1].melds,
      state.seats[2].melds,
      state.seats[3].melds,
    ],
    revealedBonuses: [
      state.seats[0].bonuses,
      state.seats[1].bonuses,
      state.seats[2].bonuses,
      state.seats[3].bonuses,
    ],
    eventRecord: ev,
  };

  state.status = 'hand_result';
  state.pendingClaims = {};
  state.pendingRobKong = null;
  state.phaseDeadlineAt = null;
  for (const s of state.seats) {
    if (s.player) s.player.ready = Boolean(s.player.isBot);
  }
}

function advanceToNextSeatDraw(
  state: VirtualRoomServerState,
  nextSeat: MahjongSeatIndex,
  now: number,
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): void {
  state.turnSeat = nextSeat;
  state.turnPhase = 'awaiting_action';
  state.pendingClaims = {};
  state.pendingRobKong = null;

  const drawRes = drawTileWithBonusReplacements(
    state,
    nextSeat,
    false,
    false,
    now,
    newLedgerEvents
  );

  if (drawRes.exhausted) {
    finalizeDraw(state, now, newLedgerEvents);
    return;
  }

  state.lastDrawWasReplacement = drawRes.replacedBonus;
  state.turnCountInHand += 1;
  state.phaseDeadlineAt = computeTurnDeadline(state, now);
}

function claimPriority(claimType: VirtualClaimType): number {
  if (claimType === 'hu') return 3;
  if (claimType === 'kong' || claimType === 'pong') return 2;
  if (claimType === 'chow') return 1;
  return 0;
}

function maxPossiblePriority(options: VirtualClaimOptions): number {
  if (options.canHu) return 3;
  if (options.canKong || options.canPong) return 2;
  if (options.chowOptions.length > 0) return 1;
  return 0;
}

function clockwiseDistance(
  fromSeat: MahjongSeatIndex,
  toSeat: MahjongSeatIndex
): number {
  return (toSeat - fromSeat + 4) % 4;
}

function tryResolvePendingClaims(
  state: VirtualRoomServerState,
  now: number,
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[],
  forceResolve = false
): boolean {
  const entries = Object.values(state.pendingClaims).filter(
    (e): e is PendingClaimEntry => Boolean(e)
  );
  if (entries.length === 0) return false;

  const originSeat =
    state.turnPhase === 'rob_kong_window'
      ? state.pendingRobKong?.kongSeat ?? state.turnSeat
      : state.lastDiscard?.seat ?? state.turnSeat;

  // Find best submitted non-pass claim (highest priority, then closest clockwise to origin)
  const submittedActive = entries
    .filter((e) => e.submitted && e.submitted.claimType !== 'pass')
    .sort((a, b) => {
      const pDiff =
        claimPriority(b.submitted!.claimType) -
        claimPriority(a.submitted!.claimType);
      if (pDiff !== 0) return pDiff;
      return (
        clockwiseDistance(originSeat, a.seatIndex) -
        clockwiseDistance(originSeat, b.seatIndex)
      );
    });

  const bestSubmitted = submittedActive[0] ?? null;
  const bestPriority = bestSubmitted
    ? claimPriority(bestSubmitted.submitted!.claimType)
    : 0;

  if (!forceResolve) {
    // Check if any undecided claimant could beat or tie-break ahead of bestSubmitted
    for (const entry of entries) {
      if (entry.submitted) continue;
      const potential = maxPossiblePriority(entry.options);
      if (potential === 0) continue;
      if (potential > bestPriority) return false;
      if (
        potential === bestPriority &&
        bestSubmitted &&
        clockwiseDistance(originSeat, entry.seatIndex) <
          clockwiseDistance(originSeat, bestSubmitted.seatIndex)
      ) {
        return false;
      }
      if (!bestSubmitted && potential > 0) return false;
    }
  }

  // Resolve Robbing the Kong window
  if (state.turnPhase === 'rob_kong_window' && state.pendingRobKong) {
    const { kongSeat, tile } = state.pendingRobKong;
    if (bestSubmitted && bestSubmitted.submitted!.claimType === 'hu') {
      finalizeWin(
        state,
        {
          winnerSeat: bestSubmitted.seatIndex,
          winMethod: 'discard',
          shooterSeat: kongSeat,
          winningTile: tile,
          robKong: true,
          now,
        },
        newLedgerEvents
      );
      return true;
    }

    // No one robbed the kong — complete the added kong!
    const seat = state.seats[kongSeat];
    const pongMeld = seat.melds.find(
      (m) => m.kind === 'pong' && !m.concealed && m.tiles[0]?.code === tile.code
    );
    if (pongMeld) {
      pongMeld.kind = 'kong';
      pongMeld.tiles.push(tile);
      pongMeld.addedFromPong = true;
    }
    state.pendingRobKong = null;
    state.pendingClaims = {};
    state.turnPhase = 'awaiting_action';
    state.turnSeat = kongSeat;

    recordTableActionEvent(state, kongSeat, 'added_kong', tile.code, now);

    recordInstantPayout(
      state,
      {
        kind: 'exposedKong',
        receiverSeat: kongSeat,
        payerSeat: null, // Added kong: all 3 pay
        now,
      },
      newLedgerEvents
    );

    const drawRes = drawTileWithBonusReplacements(
      state,
      kongSeat,
      true,
      false,
      now,
      newLedgerEvents
    );
    if (drawRes.exhausted) {
      finalizeDraw(state, now, newLedgerEvents);
      return true;
    }
    state.lastDrawWasReplacement = true;
    state.phaseDeadlineAt = computeTurnDeadline(state, now);
    return true;
  }

  // Standard Discard Claim Window
  const lastDiscard = state.lastDiscard;
  if (!lastDiscard) return false;

  if (!bestSubmitted) {
    // Everyone passed -> next player draws
    advanceToNextSeatDraw(
      state,
      nextClockwiseSeat(lastDiscard.seat),
      now,
      newLedgerEvents
    );
    return true;
  }

  const claimSeat = bestSubmitted.seatIndex;
  const claim = bestSubmitted.submitted!;
  const discarder = state.seats[lastDiscard.seat];
  const claimer = state.seats[claimSeat];

  if (claim.claimType === 'hu') {
    // Remove claimed tile from discarder's discard pile
    discarder.discards.pop();
    removeFromDiscardPool(state, lastDiscard.tile.uid);
    finalizeWin(
      state,
      {
        winnerSeat: claimSeat,
        winMethod: 'discard',
        shooterSeat: lastDiscard.seat,
        winningTile: lastDiscard.tile,
        now,
      },
      newLedgerEvents
    );
    return true;
  }

  // Remove claimed tile from discarder's discard pile for Pong / Kong / Chow
  const claimedTile = discarder.discards.pop() ?? lastDiscard.tile;
  removeFromDiscardPool(state, claimedTile.uid);
  state.lastDiscard = null;
  state.pendingClaims = {};
  state.turnSeat = claimSeat;
  state.turnPhase = 'awaiting_action';
  state.lastDrawWasReplacement = false;

  if (claim.claimType === 'pong') {
    const removed: VirtualTile[] = [];
    const remaining: VirtualTile[] = [];
    for (const t of claimer.hand) {
      if (t.code === claimedTile.code && removed.length < 2) {
        removed.push(t);
      } else {
        remaining.push(t);
      }
    }
    claimer.hand = sortVirtualTiles(remaining);
    claimer.drawnTileUid = null;
    claimer.melds.push({
      kind: 'pong',
      tiles: [...removed, claimedTile],
      concealed: false,
      claimedFromSeat: lastDiscard.seat,
    });
    recordTableActionEvent(state, claimSeat, 'pong', claimedTile.code, now);
    state.turnCountInHand += 1;
    state.phaseDeadlineAt = computeTurnDeadline(state, now);
    return true;
  }

  if (claim.claimType === 'kong') {
    const removed: VirtualTile[] = [];
    const remaining: VirtualTile[] = [];
    for (const t of claimer.hand) {
      if (t.code === claimedTile.code && removed.length < 3) {
        removed.push(t);
      } else {
        remaining.push(t);
      }
    }
    claimer.hand = sortVirtualTiles(remaining);
    claimer.drawnTileUid = null;
    claimer.melds.push({
      kind: 'kong',
      tiles: [...removed, claimedTile],
      concealed: false,
      claimedFromSeat: lastDiscard.seat,
    });
    recordTableActionEvent(state, claimSeat, 'kong', claimedTile.code, now);

    // SG/HK exposed kong off discard: discarder pays all 3x
    recordInstantPayout(
      state,
      {
        kind: 'exposedKong',
        receiverSeat: claimSeat,
        payerSeat: lastDiscard.seat,
        now,
      },
      newLedgerEvents
    );

    const drawRes = drawTileWithBonusReplacements(
      state,
      claimSeat,
      true,
      false,
      now,
      newLedgerEvents
    );
    if (drawRes.exhausted) {
      finalizeDraw(state, now, newLedgerEvents);
      return true;
    }
    state.lastDrawWasReplacement = true;
    state.turnCountInHand += 1;
    state.phaseDeadlineAt = computeTurnDeadline(state, now);
    return true;
  }

  if (claim.claimType === 'chow') {
    const chosenOpt =
      bestSubmitted.options.chowOptions.find(
        (opt) =>
          claim.chowTileUids &&
          opt.tileUids[0] === claim.chowTileUids[0] &&
          opt.tileUids[1] === claim.chowTileUids[1]
      ) ?? bestSubmitted.options.chowOptions[0];

    if (!chosenOpt) {
      advanceToNextSeatDraw(
        state,
        nextClockwiseSeat(lastDiscard.seat),
        now,
        newLedgerEvents
      );
      return true;
    }

    const uidSet = new Set(chosenOpt.tileUids);
    const removed = claimer.hand.filter((t) => uidSet.has(t.uid));
    claimer.hand = sortVirtualTiles(
      claimer.hand.filter((t) => !uidSet.has(t.uid))
    );
    claimer.drawnTileUid = null;
    const meldTiles = sortVirtualTiles([...removed, claimedTile]);
    claimer.melds.push({
      kind: 'chow',
      tiles: meldTiles,
      concealed: false,
      claimedFromSeat: lastDiscard.seat,
    });
    recordTableActionEvent(state, claimSeat, 'chow', claimedTile.code, now);
    state.turnCountInHand += 1;
    state.phaseDeadlineAt = computeTurnDeadline(state, now);
    return true;
  }

  return false;
}

function startClaimWindowAfterDiscard(
  state: VirtualRoomServerState,
  discardSeat: MahjongSeatIndex,
  tile: VirtualTile,
  now: number,
  newLedgerEvents: Omit<MahjongEvent, 'meetId'>[]
): void {
  const pending: Partial<Record<MahjongSeatIndex, PendingClaimEntry>> = {};
  const nextSeat = nextClockwiseSeat(discardSeat);
  const canDrawForKong = drawableWallCount(state) > 0;
  let anyClaim = false;

  for (let offset = 1; offset <= 3; offset++) {
    const seatIdx = ((discardSeat + offset) % 4) as MahjongSeatIndex;
    const seat = state.seats[seatIdx];
    const seatWind = getSeatWind(seatIdx, state.dealerSeat);

    const huOutcome = evaluateVirtualWinningHand({
      concealedTiles: [...seat.hand, tile],
      exposedMelds: seat.melds,
      bonuses: seat.bonuses,
      context: {
        config: state.config,
        winnerSeatWind: seatWind,
        tableWind: state.tableWind,
        winMethod: 'discard',
        winningTile: isStandardTileCode(tile.code) ? tile.code : null,
        lastTile: drawableWallCount(state) === 0,
      },
    });

    const matchCount = seat.hand.filter((t) => t.code === tile.code).length;
    const canKong = matchCount >= 3 && canDrawForKong;
    const canPong = matchCount >= 2;
    const chowOptions =
      seatIdx === nextSeat && isStandardTileCode(tile.code)
        ? computeChowOptions(seat.hand, tile.code)
        : [];

    if (huOutcome.canWin || canKong || canPong || chowOptions.length > 0) {
      anyClaim = true;
      pending[seatIdx] = {
        seatIndex: seatIdx,
        options: {
          canHu: huOutcome.canWin,
          huScorePreview: huOutcome.evaluation?.effectiveScore ?? null,
          huPrimaryName: huOutcome.evaluation?.primaryHandName ?? null,
          huBlockedReason:
            !huOutcome.canWin && huOutcome.isStructurallyComplete
              ? huOutcome.blockedReason
              : null,
          canKong,
          canPong,
          chowOptions,
        },
      };
    }
  }

  if (!anyClaim) {
    advanceToNextSeatDraw(state, nextSeat, now, newLedgerEvents);
    return;
  }

  state.turnPhase = 'claim_window';
  state.pendingClaims = pending;
  state.phaseDeadlineAt = computeClaimDeadline(state, now);
}

/**
 * Updates connection presence when a client connects or disconnects.
 */
export function updateClientPresence(
  state: VirtualRoomServerState,
  actor: EngineActor,
  connected: boolean,
  now = Date.now()
): { state: VirtualRoomServerState; shouldSyncDirectory: boolean } {
  const next = cloneState(state);
  const seatIdx = findPlayerSeatIndex(next, actor.uid);

  if (seatIdx !== null) {
    const player = next.seats[seatIdx].player!;
    player.connected = connected;
    if (actor.displayName) player.displayName = actor.displayName;
    next.version += 1;
    next.updatedAt = now;
    return { state: next, shouldSyncDirectory: false };
  }

  const existingSpecIdx = next.spectators.findIndex((s) => s.uid === actor.uid);
  let specChanged = false;
  if (connected) {
    if (existingSpecIdx === -1) {
      next.spectators.push({
        uid: actor.uid,
        displayName: actor.displayName || 'Spectator',
        joinedAt: now,
      });
      specChanged = true;
    } else if (actor.displayName) {
      next.spectators[existingSpecIdx].displayName = actor.displayName;
    }
  } else if (existingSpecIdx !== -1) {
    next.spectators.splice(existingSpecIdx, 1);
    specChanged = true;
  }

  next.version += 1;
  next.updatedAt = now;
  return { state: next, shouldSyncDirectory: specChanged };
}

/**
 * Processes an expired Durable Object alarm (countdown finish, claim timeout, or turn timeout).
 */
export function handleTimerExpired(
  state: VirtualRoomServerState,
  now = Date.now(),
  nextRand?: () => number
): EngineStepResult {
  if (state.status === 'countdown') {
    const dealt = dealNewHand(state, now, nextRand);
    return {
      state: dealt.state,
      shouldSyncDirectory: true,
      newLedgerEvents: dealt.newLedgerEvents,
    };
  }

  if (state.status !== 'playing' || state.timerPaused) {
    return { state };
  }

  const next = cloneState(state);
  const newLedgerEvents: Omit<MahjongEvent, 'meetId'>[] = [];

  if (
    next.turnPhase === 'claim_window' ||
    next.turnPhase === 'rob_kong_window'
  ) {
    for (const entry of Object.values(next.pendingClaims)) {
      if (entry && !entry.submitted) {
        entry.submitted = { claimType: 'pass' };
      }
    }
    tryResolvePendingClaims(next, now, newLedgerEvents, true);
    next.version += 1;
    next.updatedAt = now;
    return {
      state: next,
      shouldSyncDirectory: next.status === 'hand_result',
      newLedgerEvents,
    };
  }

  // Turn timeout: auto-discard newly drawn tile (tsumogiri) or last tile in hand
  if (next.turnPhase === 'awaiting_action') {
    const activeSeat = next.seats[next.turnSeat];
    const autoTile =
      (activeSeat.drawnTileUid !== null
        ? activeSeat.hand.find((t) => t.uid === activeSeat.drawnTileUid)
        : null) ?? activeSeat.hand[activeSeat.hand.length - 1];

    if (autoTile) {
      activeSeat.hand = sortVirtualTiles(
        activeSeat.hand.filter((t) => t.uid !== autoTile.uid)
      );
      activeSeat.drawnTileUid = null;
      activeSeat.discards.push(autoTile);
      appendToDiscardPool(next, next.turnSeat, autoTile);
      next.lastDiscard = {
        seat: next.turnSeat,
        tile: autoTile,
        discardIndex: activeSeat.discards.length - 1,
      };
      next.lastDrawWasReplacement = false;
      recordTableActionEvent(next, next.turnSeat, 'discard', autoTile.code, now);
      startClaimWindowAfterDiscard(
        next,
        next.turnSeat,
        autoTile,
        now,
        newLedgerEvents
      );
      next.version += 1;
      next.updatedAt = now;
      return {
        state: next,
        shouldSyncDirectory: isHandFinished(next),
        newLedgerEvents,
      };
    }
  }

  return { state };
}

/**
 * Pure reducer handling all authenticated client actions.
 */
export function applyVirtualAction(
  state: VirtualRoomServerState,
  actor: EngineActor,
  action: VirtualClientAction,
  now = Date.now(),
  nextRand?: () => number
): EngineStepResult {
  if (
    action.type === 'ping' ||
    action.type === 'emote' ||
    action.type === 'chat'
  ) {
    return { state };
  }

  const next = cloneState(state);
  const isHost = actor.uid === next.hostId;
  const actorSeat = findPlayerSeatIndex(next, actor.uid);
  const newLedgerEvents: Omit<MahjongEvent, 'meetId'>[] = [];

  if (
    next.status === 'ended' &&
    action.type !== 'reopen_lobby' &&
    action.type !== 'set_meet_id'
  ) {
    return { state, error: 'This virtual session has already ended.' };
  }

  switch (action.type) {
    case 'sit': {
      if (next.status !== 'lobby') {
        return { state, error: 'Seats can only be changed in the lobby.' };
      }
      const target = next.seats[action.seatIndex];
      if (!target) return { state, error: 'Invalid seat index.' };
      if (target.player && target.player.uid !== actor.uid) {
        return { state, error: 'That seat is already occupied.' };
      }

      // Vacate previous seat if moving
      if (actorSeat !== null && actorSeat !== action.seatIndex) {
        next.seats[actorSeat].player = null;
      }

      target.player = {
        seatIndex: action.seatIndex,
        uid: actor.uid,
        displayName: actor.displayName,
        ready: false,
        connected: true,
        joinedAt: now,
      };
      next.spectators = next.spectators.filter((s) => s.uid !== actor.uid);
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'leave_seat': {
      if (next.status !== 'lobby' && next.status !== 'countdown') {
        return { state, error: 'Cannot leave seat while a hand is active.' };
      }
      if (actorSeat === null) return { state };
      next.seats[actorSeat].player = null;
      if (next.status === 'countdown') {
        next.status = 'lobby';
        next.countdownEndsAt = null;
      }
      if (!next.spectators.some((s) => s.uid === actor.uid)) {
        next.spectators.push({
          uid: actor.uid,
          displayName: actor.displayName,
          joinedAt: now,
        });
      }
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'shuffle_seats': {
      if (!isHost) return { state, error: 'Only the host can shuffle seats.' };
      if (next.status !== 'lobby') {
        return { state, error: 'Seats can only be shuffled in the lobby.' };
      }
      const players = next.seats
        .map((s) => s.player)
        .filter((p): p is VirtualRoomSeat => Boolean(p));
      if (players.length < 2) return { state };

      const indices: MahjongSeatIndex[] = [0, 1, 2, 3];
      for (let i = indices.length - 1; i > 0; i--) {
        const raw = nextRand ? nextRand() : Math.random();
        const j =
          raw >= 0 && raw < 1
            ? Math.floor(raw * (i + 1))
            : Math.abs(Math.trunc(raw)) % (i + 1);
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      for (const s of next.seats) s.player = null;
      players.forEach((p, i) => {
        const seatIdx = indices[i];
        next.seats[seatIdx].player = {
          ...p,
          seatIndex: seatIdx,
          ready: Boolean(p.isBot),
        };
      });
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'add_bot': {
      if (!isHost) return { state, error: 'Only the host can add bots.' };
      if (next.status !== 'lobby' && next.status !== 'countdown') {
        return { state, error: 'Bots can only be added in the lobby.' };
      }

      const targetIdx: MahjongSeatIndex | undefined =
        action.seatIndex !== undefined
          ? action.seatIndex
          : (next.seats.find((s) => s.player === null)?.seatIndex as
              | MahjongSeatIndex
              | undefined);

      if (targetIdx === undefined || !next.seats[targetIdx]) {
        return { state, error: 'All 4 seats are already occupied.' };
      }
      if (next.seats[targetIdx].player !== null) {
        return { state, error: 'That seat is already occupied.' };
      }

      const usedUids = new Set(
        next.seats.map((s) => s.player?.uid).filter((u): u is string => Boolean(u))
      );
      const usedNames = new Set(
        next.seats
          .map((s) => s.player?.displayName)
          .filter((n): n is string => Boolean(n))
      );
      const baseUid = createBotUid(targetIdx);
      const uid = usedUids.has(baseUid) ? `${baseUid}-${now}` : baseUid;
      let displayName = getBotNameForSeat(targetIdx);
      if (usedNames.has(displayName)) {
        for (const candidateIdx of [0, 1, 2, 3] as MahjongSeatIndex[]) {
          const cand = getBotNameForSeat(candidateIdx);
          if (!usedNames.has(cand)) {
            displayName = cand;
            break;
          }
        }
      }

      next.seats[targetIdx].player = {
        seatIndex: targetIdx,
        uid,
        displayName,
        ready: true,
        connected: true,
        joinedAt: now,
        isBot: true,
      };
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'remove_bot': {
      if (!isHost) return { state, error: 'Only the host can remove bots.' };
      if (
        next.status !== 'lobby' &&
        next.status !== 'countdown' &&
        next.status !== 'playing' &&
        next.status !== 'hand_result'
      ) {
        return { state, error: 'Bots cannot be removed right now.' };
      }
      const target = next.seats[action.seatIndex];
      if (!target?.player?.isBot) {
        return { state, error: 'That seat does not contain a bot.' };
      }
      target.player = null;
      if (next.status === 'playing' || next.status === 'hand_result') {
        resetTableHandState(next);
        next.status = 'lobby';
        for (const s of next.seats) {
          if (s.player) s.player.ready = Boolean(s.player.isBot);
        }
      } else if (next.status === 'countdown') {
        next.status = 'lobby';
        next.countdownEndsAt = null;
        next.phaseDeadlineAt = null;
      }
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'take_over_bot': {
      if (
        next.status !== 'lobby' &&
        next.status !== 'countdown' &&
        next.status !== 'playing' &&
        next.status !== 'hand_result'
      ) {
        return { state, error: 'Cannot take over a bot seat right now.' };
      }
      const target = next.seats[action.seatIndex];
      if (!target?.player?.isBot) {
        return { state, error: 'That seat does not contain a bot.' };
      }

      let incomingUid: string;
      let incomingName: string;

      if (action.targetUid) {
        if (!isHost) {
          return {
            state,
            error: 'Only the host can assign another player to a bot seat.',
          };
        }
        if (findPlayerSeatIndex(next, action.targetUid) !== null) {
          return { state, error: 'That player is already seated at this table.' };
        }
        const spec = next.spectators.find((s) => s.uid === action.targetUid);
        if (!spec) {
          return {
            state,
            error: 'Selected spectator is no longer connected to this room.',
          };
        }
        incomingUid = spec.uid;
        incomingName = spec.displayName;
      } else {
        if (actorSeat !== null) {
          return { state, error: 'You are already seated at this table.' };
        }
        incomingUid = actor.uid;
        incomingName = actor.displayName || 'Player';
      }

      const wasMidGame = next.status === 'playing';
      target.player = {
        seatIndex: action.seatIndex,
        uid: incomingUid,
        displayName: incomingName,
        ready: wasMidGame,
        connected: true,
        joinedAt: now,
        isBot: false,
      };
      next.spectators = next.spectators.filter((s) => s.uid !== incomingUid);

      if (next.status === 'countdown') {
        next.status = 'lobby';
        next.countdownEndsAt = null;
        next.phaseDeadlineAt = null;
      } else if (next.status === 'playing') {
        next.sessionHadBots = true;
        if (
          next.turnPhase === 'awaiting_action' &&
          next.turnSeat === action.seatIndex
        ) {
          next.phaseDeadlineAt = computeTurnDeadline(next, now);
        } else if (
          (next.turnPhase === 'claim_window' ||
            next.turnPhase === 'rob_kong_window') &&
          next.pendingClaims[action.seatIndex] &&
          !next.pendingClaims[action.seatIndex]!.submitted
        ) {
          next.phaseDeadlineAt = computeClaimDeadline(next, now);
        }
      }

      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'fill_bots': {
      if (!isHost) return { state, error: 'Only the host can fill seats with bots.' };
      if (next.status !== 'lobby' && next.status !== 'countdown') {
        return { state, error: 'Bots can only be added in the lobby.' };
      }
      let added = false;
      const usedUids = new Set(
        next.seats.map((s) => s.player?.uid).filter((u): u is string => Boolean(u))
      );
      const usedNames = new Set(
        next.seats
          .map((s) => s.player?.displayName)
          .filter((n): n is string => Boolean(n))
      );
      for (const s of next.seats) {
        if (s.player !== null) continue;
        const baseUid = createBotUid(s.seatIndex);
        const uid = usedUids.has(baseUid) ? `${baseUid}-${now}` : baseUid;
        usedUids.add(uid);
        let displayName = getBotNameForSeat(s.seatIndex);
        if (usedNames.has(displayName)) {
          for (const candidateIdx of [0, 1, 2, 3] as MahjongSeatIndex[]) {
            const cand = getBotNameForSeat(candidateIdx);
            if (!usedNames.has(cand)) {
              displayName = cand;
              break;
            }
          }
        }
        usedNames.add(displayName);
        s.player = {
          seatIndex: s.seatIndex,
          uid,
          displayName,
          ready: true,
          connected: true,
          joinedAt: now,
          isBot: true,
        };
        added = true;
      }
      if (!added) return { state };
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'toggle_ready': {
      if (next.status !== 'lobby' && next.status !== 'countdown') {
        return { state, error: 'Ready status only applies in the lobby.' };
      }
      if (actorSeat === null) {
        return { state, error: 'Take a seat before readying up.' };
      }
      const player = next.seats[actorSeat].player!;
      player.ready =
        action.ready !== undefined ? Boolean(action.ready) : !player.ready;

      const allFourReady = next.seats.every(
        (s) => s.player !== null && s.player.ready
      );
      if (allFourReady) {
        next.status = 'countdown';
        next.countdownEndsAt = now + 3000;
        next.phaseDeadlineAt = next.countdownEndsAt;
      } else if (next.status === 'countdown') {
        next.status = 'lobby';
        next.countdownEndsAt = null;
        next.phaseDeadlineAt = null;
      }

      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: false };
    }

    case 'start_game': {
      if (!isHost) return { state, error: 'Only the host can start the game.' };
      if (next.status !== 'lobby' && next.status !== 'countdown') {
        return { state, error: 'Game has already started.' };
      }
      if (!next.seats.every((s) => s.player !== null)) {
        return {
          state,
          error: 'All 4 seats (players or bots) must be filled to start.',
        };
      }
      const dealt = dealNewHand(next, now, nextRand);
      return {
        state: dealt.state,
        shouldSyncDirectory: true,
        newLedgerEvents: dealt.newLedgerEvents,
      };
    }

    case 'update_config': {
      if (!isHost) return { state, error: 'Only the host can change rules.' };
      if (next.status !== 'lobby') {
        return {
          state,
          error: 'Rules can only be changed in the lobby.',
        };
      }
      if (next.ledgerEvents.length > 0 && !next.sessionHadBots) {
        return {
          state,
          error:
            'Rules cannot be changed mid-session after ranked hands are recorded.',
        };
      }
      next.config = action.config;
      next.deadWallCount = getDeadWallReserveCount(action.config.variant);
      for (const s of next.seats) {
        s.score = action.config.startingScore + s.netPoints;
      }
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'set_spectator_open_hands': {
      if (!isHost) {
        return {
          state,
          error: 'Only the host can change spectator visibility.',
        };
      }
      next.spectatorOpenHands = Boolean(action.openHands);
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'set_turn_timer': {
      if (!isHost) {
        return { state, error: 'Only the host can adjust turn timer.' };
      }
      const clamped = Math.max(0, Math.min(120, Math.trunc(action.seconds)));
      next.turnTimeLimitSec = clamped;
      if (next.status === 'playing' && next.turnPhase === 'awaiting_action') {
        next.phaseDeadlineAt = computeTurnDeadline(next, now);
      }
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'toggle_pause_timer': {
      if (!isHost) {
        return { state, error: 'Only the host can pause or resume timers.' };
      }
      next.timerPaused = !next.timerPaused;
      if (next.timerPaused) {
        next.phaseDeadlineAt = null;
      } else if (next.status === 'playing') {
        next.phaseDeadlineAt =
          next.turnPhase === 'awaiting_action'
            ? computeTurnDeadline(next, now)
            : computeClaimDeadline(next, now);
      }
      next.version += 1;
      next.updatedAt = now;
      return { state: next };
    }

    case 'discard': {
      if (next.status !== 'playing' || next.turnPhase !== 'awaiting_action') {
        return { state, error: 'It is not discard phase right now.' };
      }
      if (actorSeat !== next.turnSeat) {
        return { state, error: 'It is not your turn.' };
      }
      const seat = next.seats[actorSeat];
      const tile = seat.hand.find((t) => t.uid === action.tileUid);
      if (!tile) {
        return { state, error: 'Selected tile is not in your hand.' };
      }

      seat.hand = sortVirtualTiles(
        seat.hand.filter((t) => t.uid !== action.tileUid)
      );
      seat.drawnTileUid = null;
      seat.discards.push(tile);
      appendToDiscardPool(next, actorSeat, tile);
      next.lastDiscard = {
        seat: actorSeat,
        tile,
        discardIndex: seat.discards.length - 1,
      };
      next.lastDrawWasReplacement = false;
      recordTableActionEvent(next, actorSeat, 'discard', tile.code, now);

      startClaimWindowAfterDiscard(next, actorSeat, tile, now, newLedgerEvents);
      next.version += 1;
      next.updatedAt = now;
      return {
        state: next,
        shouldSyncDirectory: isHandFinished(next),
        newLedgerEvents,
      };
    }

    case 'self_draw_hu': {
      if (next.status !== 'playing' || next.turnPhase !== 'awaiting_action') {
        return { state, error: 'Cannot declare Self-Draw win right now.' };
      }
      if (actorSeat !== next.turnSeat) {
        return { state, error: 'It is not your turn.' };
      }
      const seat = next.seats[actorSeat];
      const winningTile =
        (seat.drawnTileUid !== null
          ? seat.hand.find((t) => t.uid === seat.drawnTileUid)
          : null) ??
        seat.hand[seat.hand.length - 1] ??
        null;

      const ok = finalizeWin(
        next,
        {
          winnerSeat: actorSeat,
          winMethod: 'self_draw',
          shooterSeat: null,
          winningTile,
          now,
        },
        newLedgerEvents
      );
      if (!ok) {
        return {
          state,
          error: 'Hand is not a valid winning hand under current rules.',
        };
      }
      next.version += 1;
      next.updatedAt = now;
      return {
        state: next,
        shouldSyncDirectory: true,
        newLedgerEvents,
      };
    }

    case 'concealed_kong': {
      if (next.status !== 'playing' || next.turnPhase !== 'awaiting_action') {
        return { state, error: 'Cannot declare Kong right now.' };
      }
      if (actorSeat !== next.turnSeat) {
        return { state, error: 'It is not your turn.' };
      }
      if (drawableWallCount(next) <= 0) {
        return { state, error: 'No wall tiles remaining to draw Kong replacement.' };
      }
      const seat = next.seats[actorSeat];
      const matching = seat.hand.filter((t) => t.code === action.tileCode);
      if (matching.length !== 4) {
        return { state, error: 'You need 4 identical tiles in hand for a Concealed Kong.' };
      }

      seat.hand = sortVirtualTiles(
        seat.hand.filter((t) => t.code !== action.tileCode)
      );
      seat.drawnTileUid = null;
      seat.melds.push({
        kind: 'kong',
        tiles: matching,
        concealed: true,
        claimedFromSeat: null,
      });
      recordTableActionEvent(next, actorSeat, 'concealed_kong', action.tileCode, now);

      recordInstantPayout(
        next,
        {
          kind: 'concealedKong',
          receiverSeat: actorSeat,
          payerSeat: null,
          now,
        },
        newLedgerEvents
      );

      const drawRes = drawTileWithBonusReplacements(
        next,
        actorSeat,
        true,
        false,
        now,
        newLedgerEvents
      );
      if (drawRes.exhausted) {
        finalizeDraw(next, now, newLedgerEvents);
      } else {
        next.lastDrawWasReplacement = true;
        next.phaseDeadlineAt = computeTurnDeadline(next, now);
      }
      next.version += 1;
      next.updatedAt = now;
      return {
        state: next,
        shouldSyncDirectory: isHandFinished(next),
        newLedgerEvents,
      };
    }

    case 'added_kong': {
      if (next.status !== 'playing' || next.turnPhase !== 'awaiting_action') {
        return { state, error: 'Cannot declare Added Kong right now.' };
      }
      if (actorSeat !== next.turnSeat) {
        return { state, error: 'It is not your turn.' };
      }
      if (drawableWallCount(next) <= 0) {
        return { state, error: 'No wall tiles remaining to draw Kong replacement.' };
      }
      const seat = next.seats[actorSeat];
      const pongMeld = seat.melds.find(
        (m) =>
          m.kind === 'pong' && !m.concealed && m.tiles[0]?.code === action.tileCode
      );
      const fourthTile = seat.hand.find((t) => t.code === action.tileCode);
      if (!pongMeld || !fourthTile) {
        return { state, error: 'No matching exposed Pong for Added Kong.' };
      }

      seat.hand = sortVirtualTiles(
        seat.hand.filter((t) => t.uid !== fourthTile.uid)
      );
      seat.drawnTileUid = null;

      // Check if any opponent can Rob the Kong!
      const robPending: Partial<Record<MahjongSeatIndex, PendingClaimEntry>> = {};
      let anyRob = false;
      for (let offset = 1; offset <= 3; offset++) {
        const otherIdx = ((actorSeat + offset) % 4) as MahjongSeatIndex;
        const other = next.seats[otherIdx];
        const otherWind = getSeatWind(otherIdx, next.dealerSeat);
        const robEval = evaluateVirtualWinningHand({
          concealedTiles: [...other.hand, fourthTile],
          exposedMelds: other.melds,
          bonuses: other.bonuses,
          context: {
            config: next.config,
            winnerSeatWind: otherWind,
            tableWind: next.tableWind,
            winMethod: 'discard',
            winningTile: action.tileCode,
            robKong: true,
          },
        });
        if (robEval.canWin) {
          anyRob = true;
          robPending[otherIdx] = {
            seatIndex: otherIdx,
            options: {
              canHu: true,
              huScorePreview: robEval.evaluation?.effectiveScore ?? null,
              huPrimaryName: robEval.evaluation?.primaryHandName ?? null,
              huBlockedReason: null,
              canKong: false,
              canPong: false,
              chowOptions: [],
            },
          };
        }
      }

      if (anyRob) {
        next.pendingRobKong = { kongSeat: actorSeat, tile: fourthTile };
        next.turnPhase = 'rob_kong_window';
        next.pendingClaims = robPending;
        next.phaseDeadlineAt = computeClaimDeadline(next, now);
      } else {
        pongMeld.kind = 'kong';
        pongMeld.tiles.push(fourthTile);
        pongMeld.addedFromPong = true;
        recordTableActionEvent(next, actorSeat, 'added_kong', fourthTile.code, now);
        recordInstantPayout(
          next,
          {
            kind: 'exposedKong',
            receiverSeat: actorSeat,
            payerSeat: null,
            now,
          },
          newLedgerEvents
        );
        const drawRes = drawTileWithBonusReplacements(
          next,
          actorSeat,
          true,
          false,
          now,
          newLedgerEvents
        );
        if (drawRes.exhausted) {
          finalizeDraw(next, now, newLedgerEvents);
        } else {
          next.lastDrawWasReplacement = true;
          next.phaseDeadlineAt = computeTurnDeadline(next, now);
        }
      }

      next.version += 1;
      next.updatedAt = now;
      return {
        state: next,
        shouldSyncDirectory: isHandFinished(next),
        newLedgerEvents,
      };
    }

    case 'claim': {
      if (
        next.status !== 'playing' ||
        (next.turnPhase !== 'claim_window' && next.turnPhase !== 'rob_kong_window')
      ) {
        return { state, error: 'No active claim window.' };
      }
      if (actorSeat === null) {
        return { state, error: 'Only seated players can submit claims.' };
      }
      const entry = next.pendingClaims[actorSeat];
      if (!entry) {
        return { state, error: 'You have no available claim on this tile.' };
      }
      if (entry.submitted) {
        return { state };
      }

      const opts = entry.options;
      if (action.claimType === 'hu' && !opts.canHu) {
        return { state, error: opts.huBlockedReason ?? 'Cannot declare Hu on this tile.' };
      }
      if (action.claimType === 'kong' && !opts.canKong) {
        return { state, error: 'Cannot declare Kong on this tile.' };
      }
      if (action.claimType === 'pong' && !opts.canPong) {
        return { state, error: 'Cannot declare Pong on this tile.' };
      }
      if (action.claimType === 'chow' && opts.chowOptions.length === 0) {
        return { state, error: 'Cannot declare Chow on this tile.' };
      }

      entry.submitted = {
        claimType: action.claimType,
        chowTileUids: action.chowTileUids,
      };

      tryResolvePendingClaims(next, now, newLedgerEvents, false);
      next.version += 1;
      next.updatedAt = now;
      return {
        state: next,
        shouldSyncDirectory: isHandFinished(next),
        newLedgerEvents,
      };
    }

    case 'ready_next_hand': {
      if (next.status !== 'hand_result') {
        return { state, error: 'Not currently between hands.' };
      }
      if (actorSeat === null) {
        return { state, error: 'Only seated players can ready for the next hand.' };
      }
      const player = next.seats[actorSeat].player!;
      player.ready = true;

      const allReady = next.seats.every((s) => s.player?.ready);
      if (allReady) {
        next.status = 'countdown';
        next.countdownEndsAt = now + 2500;
        next.phaseDeadlineAt = next.countdownEndsAt;
      }

      next.version += 1;
      next.updatedAt = now;
      return { state: next };
    }

    case 'return_to_lobby': {
      if (!isHost) {
        return { state, error: 'Only the host can return the table to lobby.' };
      }
      if (next.status === 'lobby') return { state };
      if (
        next.status !== 'countdown' &&
        next.status !== 'playing' &&
        next.status !== 'hand_result'
      ) {
        return { state, error: 'Cannot return to lobby from current state.' };
      }
      resetTableHandState(next);
      if (action.resetSession) {
        resetSessionScoresAndLedger(next);
      }
      next.status = 'lobby';
      for (const s of next.seats) {
        if (s.player) s.player.ready = Boolean(s.player.isBot);
      }
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'end_session': {
      if (!isHost) {
        return { state, error: 'Only the host can end the session.' };
      }
      next.status = 'ended';
      next.phaseDeadlineAt = null;
      next.countdownEndsAt = null;
      next.pendingClaims = {};
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'reopen_lobby': {
      if (!isHost) {
        return { state, error: 'Only the host can reopen this room.' };
      }
      if (next.status !== 'ended') {
        return { state, error: 'Room is already open.' };
      }
      resetTableHandState(next);
      resetSessionScoresAndLedger(next);
      next.sessionNumber = (next.sessionNumber ?? 1) + 1;
      if (action.detachMeet !== false) {
        next.meetId = null;
      }
      next.status = 'lobby';
      for (const s of next.seats) {
        if (s.player) s.player.ready = Boolean(s.player.isBot);
      }
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }

    case 'set_meet_id': {
      if (!isHost) {
        return { state, error: 'Only the host can update the linked meet.' };
      }
      const nextMeetId = action.meetId ? String(action.meetId) : null;
      if (next.meetId === nextMeetId) return { state };
      next.meetId = nextMeetId;
      next.version += 1;
      next.updatedAt = now;
      return { state: next, shouldSyncDirectory: true };
    }
  }
}

/**
 * Projects the authoritative server state into a strictly sanitized view for a
 * specific client UID. Concealed hands of other players are NEVER included
 * unless the hand has ended or the viewer is a spectator with `spectatorOpenHands` ON.
 */
export function projectRoomStateForClient(
  state: VirtualRoomServerState,
  viewerUid: string
): VirtualClientViewState {
  const viewerSeat = findPlayerSeatIndex(state, viewerUid);
  const viewerRole: 'player' | 'spectator' =
    viewerSeat !== null ? 'player' : 'spectator';

  const revealAllHands =
    state.status === 'hand_result' ||
    state.status === 'ended' ||
    (viewerRole === 'spectator' && state.spectatorOpenHands);

  const projectedSeats = state.seats.map((s) => {
    const canSeeHand = revealAllHands || s.seatIndex === viewerSeat;
    const pendingEntry = state.pendingClaims[s.seatIndex];
    const seatView: VirtualSeatPublicView = {
      seatIndex: s.seatIndex,
      player: s.player ? { ...s.player } : null,
      seatWind: getSeatWind(s.seatIndex, state.dealerSeat),
      isDealer: s.seatIndex === state.dealerSeat,
      score: s.score,
      netPoints: s.netPoints,
      handCount: s.hand.length,
      hand: canSeeHand ? s.hand.map((t) => ({ ...t })) : null,
      drawnTileUid: canSeeHand ? s.drawnTileUid : null,
      melds: s.melds.map((m) => ({
        ...m,
        tiles: m.tiles.map((t) => ({ ...t })),
      })),
      bonuses: s.bonuses.map((t) => ({ ...t })),
      discards: s.discards.map((t) => ({ ...t })),
      hasSubmittedClaim: Boolean(pendingEntry?.submitted),
    };
    return seatView;
  }) as [
    VirtualSeatPublicView,
    VirtualSeatPublicView,
    VirtualSeatPublicView,
    VirtualSeatPublicView,
  ];

  let myTurnActions: VirtualTurnSelfActions | null = null;
  if (
    state.status === 'playing' &&
    state.turnPhase === 'awaiting_action' &&
    viewerSeat !== null &&
    viewerSeat === state.turnSeat
  ) {
    myTurnActions = computeTurnSelfActions(state, viewerSeat);
  }

  let myClaimOptions: VirtualClaimOptions | null = null;
  let mySubmittedClaim: VirtualClaimType | null = null;
  if (
    state.status === 'playing' &&
    (state.turnPhase === 'claim_window' || state.turnPhase === 'rob_kong_window') &&
    viewerSeat !== null
  ) {
    const entry = state.pendingClaims[viewerSeat];
    if (entry) {
      myClaimOptions = entry.options;
      mySubmittedClaim = entry.submitted?.claimType ?? null;
    }
  }

  return {
    roomId: state.roomId,
    roomCode: state.roomCode,
    title: state.title,
    isPrivate: Boolean(state.isPrivate),
    meetId: state.meetId,
    tableId: state.tableId,
    sessionNumber: state.sessionNumber ?? 1,
    sessionHadBots: Boolean(state.sessionHadBots),
    hostId: state.hostId,
    hostName: state.hostName,
    config: state.config,
    spectatorOpenHands: state.spectatorOpenHands,
    turnTimeLimitSec: state.turnTimeLimitSec,
    claimTimeLimitSec: state.claimTimeLimitSec,
    status: state.status,
    countdownEndsAt: state.countdownEndsAt,
    roundNumber: state.roundNumber,
    handNumber: state.handNumber,
    tableWind: state.tableWind,
    dealerSeat: state.dealerSeat,
    dealerStreak: state.dealerStreak,
    wallRemaining: drawableWallCount(state),
    deadWallCount: state.deadWallCount,
    turnSeat: state.turnSeat,
    turnPhase: state.turnPhase,
    phaseDeadlineAt: state.phaseDeadlineAt,
    timerPaused: state.timerPaused,
    lastDiscard: state.lastDiscard,
    discardPool: (state.discardPool ?? []).map((entry) => ({
      seat: entry.seat,
      seq: entry.seq,
      tile: { ...entry.tile },
    })),
    pendingRobKong: state.pendingRobKong,
    seats: projectedSeats,
    spectators: state.spectators.map((s) => ({ ...s })),
    viewerRole,
    viewerSeat,
    myTurnActions,
    myClaimOptions,
    mySubmittedClaim,
    lastInstantNotice: state.lastInstantNotice,
    lastActionEvent: state.lastActionEvent ?? null,
    lastHandResult: state.lastHandResult,
    ledgerEvents: state.ledgerEvents,
    version: state.version,
    updatedAt: state.updatedAt,
  };
}

export function getBonusTileLabel(code: VirtualTile['code']): string {
  if (isBonusTileCode(code)) {
    return `${BONUS_TILE_META[code].zh} (${BONUS_TILE_META[code].label})`;
  }
  return TILE_META_BY_CODE[code]?.zh ?? code;
}

export function hasBotSeats(
  state: Pick<VirtualRoomServerState, 'seats'> | Pick<VirtualClientViewState, 'seats'>
): boolean {
  return state.seats.some((s) => Boolean(s.player?.isBot));
}

/**
 * Returns true if the room currently awaits a bot decision (claim response or turn action).
 */
export function hasPendingBotAction(state: VirtualRoomServerState): boolean {
  if (state.status !== 'playing' || state.timerPaused) return false;

  if (
    state.turnPhase === 'claim_window' ||
    state.turnPhase === 'rob_kong_window'
  ) {
    return Object.values(state.pendingClaims).some(
      (entry) =>
        Boolean(entry) &&
        !entry!.submitted &&
        Boolean(state.seats[entry!.seatIndex]?.player?.isBot)
    );
  }

  if (state.turnPhase === 'awaiting_action') {
    return Boolean(state.seats[state.turnSeat]?.player?.isBot);
  }

  return false;
}

/**
 * Executes the next bot decision (either all pending bot claims in a claim/rob-kong window,
 * or the active bot's turn action). Pure reducer suitable for both Cloudflare DO alarms
 * and local browser practice timers.
 */
export function stepNextBotAction(
  state: VirtualRoomServerState,
  now = Date.now(),
  nextRand?: () => number
): EngineStepResult {
  if (!hasPendingBotAction(state)) {
    return { state };
  }

  // 1. Submit all pending bot claims in claim_window / rob_kong_window
  if (
    state.turnPhase === 'claim_window' ||
    state.turnPhase === 'rob_kong_window'
  ) {
    let current = state;
    let shouldSyncDirectory = false;
    const allNewLedgerEvents: Omit<MahjongEvent, 'meetId'>[] = [];

    const pendingBotSeats = Object.values(current.pendingClaims)
      .filter(
        (entry): entry is PendingClaimEntry =>
          Boolean(entry) &&
          !entry!.submitted &&
          Boolean(current.seats[entry!.seatIndex]?.player?.isBot)
      )
      .map((entry) => entry.seatIndex);

    for (const botSeatIdx of pendingBotSeats) {
      if (
        current.status !== 'playing' ||
        (current.turnPhase !== 'claim_window' &&
          current.turnPhase !== 'rob_kong_window')
      ) {
        break;
      }
      const entry = current.pendingClaims[botSeatIdx];
      const seat = current.seats[botSeatIdx];
      if (!entry || entry.submitted || !seat.player?.isBot) continue;

      const targetCode =
        current.turnPhase === 'rob_kong_window'
          ? current.pendingRobKong?.tile.code
          : current.lastDiscard?.tile.code;
      if (!targetCode) continue;

      const decision = chooseBotClaimAction({
        hand: seat.hand,
        melds: seat.melds,
        seatWind: getSeatWind(botSeatIdx, current.dealerSeat),
        tableWind: current.tableWind,
        discardCode: targetCode,
        options: entry.options,
        wallRemaining: drawableWallCount(current),
      });

      const res = applyVirtualAction(
        current,
        { uid: seat.player.uid, displayName: seat.player.displayName },
        {
          type: 'claim',
          claimType: decision.claimType,
          chowTileUids: decision.chowTileUids,
        },
        now,
        nextRand
      );
      if (!res.error) {
        current = res.state;
        if (res.shouldSyncDirectory) shouldSyncDirectory = true;
        if (res.newLedgerEvents?.length) {
          allNewLedgerEvents.push(...res.newLedgerEvents);
        }
      }
    }

    return {
      state: current,
      shouldSyncDirectory,
      newLedgerEvents: allNewLedgerEvents,
    };
  }

  // 2. Active bot turn action
  const seat = state.seats[state.turnSeat];
  if (!seat?.player?.isBot) return { state };

  const selfActions = computeTurnSelfActions(state, state.turnSeat);
  const action = chooseBotTurnAction({
    hand: seat.hand,
    seatWind: getSeatWind(state.turnSeat, state.dealerSeat),
    tableWind: state.tableWind,
    selfActions,
    wallRemaining: drawableWallCount(state),
  });

  return applyVirtualAction(
    state,
    { uid: seat.player.uid, displayName: seat.player.displayName },
    action,
    now,
    nextRand
  );
}
